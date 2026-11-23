import { Server, Socket } from "socket.io";
import {
  joinRoom,
  rejoinRoom,
  getRoomState,
  updatePlayerSocketId,
  setPlayerDisconnected,
  getPlayer,
  getWorldEntity,
  addRoomEvent,
  updateRoomStatus,
  getRoomPlayers,
  clearRoomRejoinTokens,
  flushRoom,
  updateWorldEntity,
  updatePlayer,
} from "./game-engine/room-service";
import { resolveMovement } from "./game-engine/movement-service";
import { resolveBossCombat } from "./game-engine/combat-service";
import { useMysticPotion, useDivineAmulet, useShadowfang } from "./game-engine/item-service";
import { healerRevive, healerTransferHP } from "./game-engine/healing-service";
import { checkWinCondition } from "./game-engine/treasure-service";
import { Role, type RoleId, type Player, type WorldEntity, type RoomEvent } from "@/types/game";
import {
  initRoomState,
  setPlayerPosition,
  getPlayerPosition,
  popMoveSnapshot,
  isAbilityUsed,
  markAbilityUsed,
  getAbilityUseCount,
  incrementAbilityUseCount,
  getCurrentTurn,
  setCurrentTurn,
  incrementRound,
  getRound,
  getTeleportLastUsedRound,
  setTeleportLastUsedRound,
  incrementTeleportCount,
} from "./game-engine/game-state-store";
import { drainAp, getMaxAp, refreshTurnAp, spendAp } from "./game-engine/action-points";
import { acceptQuest, getQuestOfferForRegion, rejectQuest } from "./game-engine/quest-service";
import { resolveRegionAction } from "./game-engine/region-action-service";
import { maybeMoveOldLady, speakToOldLady } from "./game-engine/old-lady-service";
import { BASE_BOSS_HP, getScaledBossHp } from "@/data/game-rules";
import { generateNarrative, introFallback } from "./ai/narrator";
import {
  initiateBossBattle,
  acceptBossBattle,
  heroBattleAction,
  bossTurn,
  getBattleState,
  cancelBossBattle,
} from "./game-engine/boss-battle";
import {
  getBossBattle,
  getBossHp as getBossHpStore,
  setBossBattlePhase,
  getBossMaxHp,
  setBossMaxHp,
} from "./game-engine/game-state-store";
import regionsData from "@/data/regions.json";

const roomSockets = new Map<string, Set<string>>();
const socketPlayers = new Map<string, { playerId: string; roomId: string }>();
// Per-room narrator switch. When every present player has muted the narrator we
// skip narrative generation entirely, so no requests go to Groq. Defaults to on.
const roomNarrationOff = new Map<string, boolean>();

/** Strip sensitive fields before broadcasting */
function safePlayer(p: Player) {
  return { ...p, rejoin_token: "", socket_id: null };
}

function getRegionName(regionId: string): string {
  const r = (regionsData.regions as any[]).find((r) => r.id === regionId);
  return r?.name || `Region ${regionId}`;
}

function getRegionType(regionId: string): string {
  const r = (regionsData.regions as any[]).find((x) => x.id === regionId);
  return r?.type || "unknown";
}

/** Normalize the healing_regions column — always a plain array in the new schema. */
function getHealingRegionsArray(world: any): any[] {
  return Array.isArray(world?.healing_regions)
    ? world.healing_regions
    : world?.healing_regions?.regions || [];
}

/** Rough compass direction of a region, for the Navigator's location hints. */
function compassDirection(regionId: string): string {
  const r = (regionsData.regions as any[]).find((x) => x.id === regionId);
  const c = r?.center || { x: 580, y: 305 };
  const ns = c.y < 230 ? "north" : c.y > 380 ? "south" : "";
  const ew = c.x < 450 ? "west" : c.x > 720 ? "east" : "";
  const dir = `${ns}${ns && ew ? "-" : ""}${ew}`;
  return dir || "central reaches";
}

/** Human-readable description of a region's effect, for the Navigator's survey. */
function describeRegionEffect(world: any, regionId: string): string {
  const toxic = (Array.isArray(world?.toxic_regions) ? world.toxic_regions : []).find(
    (t: any) => t.region_id === regionId
  );
  if (toxic) {
    if (toxic.effect === "hp_loss") return `Toxic — drains about ${toxic.damage} HP on entry.`;
    if (toxic.effect === "item_loss") return "Toxic — risks losing an item on entry.";
    if (toxic.effect === "no_healing") return "Cursed — healing does not work here.";
    return "Toxic ground.";
  }
  const healing = getHealingRegionsArray(world).find((h: any) => h.region_id === regionId);
  if (healing) return `Restorative — heals about ${healing.healing} HP on entry.`;
  return "Safe — no special effect.";
}

/** Fire-and-forget narrative generation */
function narrateAsync(
  io: Server,
  roomId: string,
  ctx: {
    action: string;
    player: { username: string; role: string | null; hp: number };
    worldEntity: WorldEntity | null;
    recentEvents: RoomEvent[];
    regionName?: string;
    damage?: number;
    healing?: number;
    itemName?: string;
    bossName?: string;
  }
) {
  // Narrator is off for this room — don't touch Groq at all.
  if (roomNarrationOff.get(roomId)) return;
  generateNarrative({ ...ctx, roomId })
    .then((text) => {
      if (text) {
        io.to(roomId).emit("game:narrative", { text });
      }
    })
    .catch(() => {});
}

/**
 * Set the room's current turn and announce it. In local (hotseat) mode the single
 * device also re-points at the active player so its actions route correctly.
 */
function setTurn(
  io: Server,
  info: { playerId: string; roomId: string },
  mode: string | undefined,
  playerId: string
): void {
  setCurrentTurn(info.roomId, playerId);
  if (mode === "local") info.playerId = playerId;
  void refreshTurnAp(playerId).then(({ ap, maxAp }) => {
    io.to(info.roomId).emit("game:ap-updated", { player_id: playerId, ap, max_ap: maxAp });
    io.to(info.roomId).emit("game:turn", { player_id: playerId });
  });
}

/**
 * Turn rotation (both modes). After a turn-consuming action (move / attack / rest),
 * hand the turn to the next living player in roster order and announce it.
 */
function advanceTurn(
  io: Server,
  info: { playerId: string; roomId: string },
  state: { room: { mode?: string }; players: { id: string; hp: number }[] }
): void {
  const order = state.players;
  if (order.length === 0) return;
  const curId = getCurrentTurn(info.roomId) ?? info.playerId;
  const curIdx = order.findIndex((p) => p.id === curId);
  if (curIdx === order.length - 1 || curIdx === -1) {
    incrementRound(info.roomId);
    void maybeMoveOldLady(info.roomId);
  }
  for (let step = 1; step <= order.length; step++) {
    const cand = order[(curIdx + step + order.length) % order.length];
    if (cand.hp > 0) {
      setTurn(io, info, state.room.mode, cand.id);
      return;
    }
  }
}

async function advanceIfOutOfAp(
  io: Server,
  info: { playerId: string; roomId: string },
  state: { room: { mode?: string }; players: Player[] }
): Promise<void> {
  const player = await getPlayer(info.playerId);
  if (!player) return;
  io.to(info.roomId).emit("game:ap-updated", {
    player_id: info.playerId,
    ap: player.ap ?? 0,
    max_ap: getMaxAp(player),
  });
  if ((player.ap ?? 0) <= 0) {
    advanceTurn(io, info, state);
  }
}

/**
 * Guard a turn-restricted action. Returns true (and notifies the socket) if it is
 * NOT this player's turn, so the caller should bail. Allows everything until a turn
 * is set (i.e. before the game starts).
 */
function notYourTurn(socket: Socket, info: { playerId: string; roomId: string }): boolean {
  const turn = getCurrentTurn(info.roomId);
  if (turn && turn !== info.playerId) {
    socket.emit("game:error", { message: "It's not your turn" });
    return true;
  }
  return false;
}

export function setupSocketHandlers(io: Server) {
  io.on("connection", (socket: Socket) => {
    console.log(`Socket connected: ${socket.id}`);

    // === Join Room ===
    socket.on("join-room", async (data: { room_code: string; username: string; rejoin_token?: string }) => {
      try {
        let player;
        let room;

        if (data.rejoin_token) {
          const result = await rejoinRoom(data.rejoin_token);
          if (result) {
            player = result.player;
            room = result.room;
            await updatePlayerSocketId(player.id, socket.id);
          } else {
            // Rejoin failed - token invalid or game finished
            socket.emit("game:rejoin-failed");
            return;
          }
        }

        if (!player || !room) {
          if (!data.room_code || !data.username) {
            socket.emit("game:error", { message: "Room code and username required" });
            return;
          }
          const result = await joinRoom(data.room_code, data.username);
          player = result.player;
          room = result.room;
          await updatePlayerSocketId(player.id, socket.id);
        }

        socketPlayers.set(socket.id, { playerId: player.id, roomId: room.id });
        if (!roomSockets.has(room.id)) {
          roomSockets.set(room.id, new Set());
          // Initialize in-memory game state for this room
          initRoomState(room.id, BASE_BOSS_HP);
        }
        roomSockets.get(room.id)!.add(socket.id);
        socket.join(room.id);

        const gameState = await getRoomState(room.id);
        socket.emit("game:state", gameState);

        if (room.mode === "local") {
          // Hotseat: this one socket controls every player in the room. Restore any
          // known positions on (re)join, then hand the client the full roster with
          // the host as the default active player. The client drives the per-player
          // starting rolls, so we don't emit game:need-roll here.
          const allPlayers = await getRoomPlayers(room.id);
          for (const p of allPlayers) {
            if (p.region_id && !getPlayerPosition(room.id, p.id)) {
              setPlayerPosition(room.id, p.id, p.region_id);
            }
          }
          socket.emit("game:local-control", {
            players: allPlayers.map(safePlayer),
            active_player_id: player.id,
          });
          socket.emit("rejoin-token", { rejoin_token: player.rejoin_token });
        } else {
          // Tell THIS socket which player record is theirs, so the client can render
          // its HUD, inventory and settle the starting-dice roll.
          socket.emit("game:you", { player: safePlayer(player) });

          // Broadcast safe player to room (no rejoin_token)
          socket.to(room.id).emit("game:player-joined", { player: safePlayer(player) });

          socket.emit("rejoin-token", { rejoin_token: player.rejoin_token });

          // Restore in-memory position from DB if player has a region_id
          if (player.region_id && !getPlayerPosition(room.id, player.id)) {
            setPlayerPosition(room.id, player.id, player.region_id);
          }

          // Only prompt for a roll if the game hasn't started AND player has no position
          if (room.status === "waiting" && !getPlayerPosition(room.id, player.id) && !player.region_id) {
            socket.emit("game:need-roll");
          }
        }

        // If the game is already underway, tell this socket whose turn it is.
        const turn = getCurrentTurn(room.id);
        if (turn) socket.emit("game:turn", { player_id: turn });
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    // === Roll dice for starting position ===
    socket.on("roll-start", async () => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });

      try {
        const roomState = await getRoomState(info.roomId);
        // Already rolled? Don't allow re-rolling.
        if (getPlayerPosition(info.roomId, info.playerId)) return;
        // Game already started? No more rolling.
        if (roomState.room.status !== "waiting") return;

        // Six starting regions, one per die face (villages, shrines, outposts).
        const startRegions = ["8", "14", "6", "9", "18", "22"];
        const diceRoll = Math.floor(Math.random() * 6); // 0-5
        const startRegion = startRegions[diceRoll];

        setPlayerPosition(info.roomId, info.playerId, startRegion);
        const { updatePlayer } = await import("./game-engine/room-service");
        await updatePlayer(info.playerId, { region_id: startRegion });

        const player = await getPlayer(info.playerId);
        await addRoomEvent(
          info.roomId,
          info.playerId,
          "MOVE",
          `${player?.username ?? "A hero"} arrived at ${getRegionName(startRegion)}`,
          `Rolled a ${diceRoll + 1}`
        );

        io.to(info.roomId).emit("game:start-roll-result", {
          player_id: info.playerId,
          roll: diceRoll + 1,
          region_id: startRegion,
          region_name: getRegionName(startRegion),
        });

        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    // === Start Game (manual start by host, any number of players) ===
    socket.on("room:start-game", async () => {
      try {
        const info = socketPlayers.get(socket.id);
        if (!info) return socket.emit("game:error", { message: "Not in a room" });

        const state = await getRoomState(info.roomId);
        if (state.room.status !== "waiting") {
          return socket.emit("game:error", { message: "Game already started" });
        }

        // Is this the very first start? (intro flag still true → play the intro.)
        const firstStart = state.room.intro !== false;

        await updateRoomStatus(info.roomId, "playing");
        // Mark the intro as shown so it never replays on rejoin.
        const { supabaseAdmin } = await import("@/lib/supabase");
        await supabaseAdmin.from("rooms").update({ intro: false }).eq("id", state.room.id);

        io.to(info.roomId).emit("game:started");
        await addRoomEvent(info.roomId, null, "SYSTEM", "Game started!", null);

        const worldEntity = await getWorldEntity(info.roomId);
        const freshState = await getRoomState(info.roomId);
        const bossName = (worldEntity as any)?.lore?.boss_name || "the Dark One";

        io.to(info.roomId).emit("game:state", freshState);

        // Opening cinematic: a full, fixed welcome that names the dark lord but reveals
        // NO locations. Read aloud by the TTS; the client parts the clouds when it ends.
        if (firstStart) {
          io.to(info.roomId).emit("game:intro", { text: introFallback(bossName) });
        }

        // Turn-based for both modes — the first player in roster order leads off.
        if (freshState.players.length > 0) {
          setTurn(io, info, freshState.room.mode, freshState.players[0].id);
        }
      } catch (err: any) {
        console.error("Start game error:", err);
        socket.emit("game:error", { message: err.message || "Failed to start game" });
      }
    });

    // === Player Move ===
    socket.on("player-move", async (data: { target_region_id: string }) => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });
      if (notYourTurn(socket, info)) return;

      // Lock movement during boss battle
      const bb = getBossBattle(info.roomId);
      if (bb && bb.phase !== "idle" && bb.phase !== "finished") {
        return socket.emit("game:error", { message: "Cannot leave during the boss battle!" });
      }

      try {
        const result = await resolveMovement(info.playerId, data.target_region_id);
        const player = await getPlayer(info.playerId);
        const worldEntity = await getWorldEntity(info.roomId);
        const events = (await getRoomState(info.roomId)).events;

        io.to(info.roomId).emit("game:player-moved", result);

        io.to(info.roomId).emit("game:hp-updated", {
          player_id: info.playerId,
          hp: result.hp_after,
        });

        io.to(info.roomId).emit("game:ap-updated", {
          player_id: info.playerId,
          ap: result.ap_after,
          max_ap: player ? getMaxAp(player) : result.ap_after,
        });

        if (result.item_found) {
          io.to(info.roomId).emit("game:item-found", {
            player_id: info.playerId,
            item_id: result.item_found,
          });
        }

        if (result.toxic_effect?.item_lost) {
          io.to(info.roomId).emit("game:item-lost", {
            player_id: info.playerId,
            item_id: result.toxic_effect.item_lost as any,
          });
        }

        if (result.toxic_effect?.damage) {
          io.to(info.roomId).emit("game:toxic-narrative", {
            player_id: info.playerId,
            narrative: result.toxic_effect.narrative,
          });
          io.to(info.roomId).emit("game:event", {
            id: `toxic-${Date.now()}`,
            room_id: info.roomId,
            player_id: info.playerId,
            action_type: "TOXIC",
            action: result.toxic_effect.narrative,
            effect: null,
            created_at: new Date().toISOString(),
          });
        }

        if (result.healing_effect?.healed) {
          io.to(info.roomId).emit("game:heal-narrative", {
            player_id: info.playerId,
            narrative: result.healing_effect.narrative,
          });
        }

        if (result.boss_discovered) {
          io.to(info.roomId).emit("game:boss-discovered", {
            region_id: data.target_region_id,
          });
        }

        const offer = await getQuestOfferForRegion(info.playerId, data.target_region_id);
        if (offer) {
          socket.emit("game:quest-offered", { player_id: info.playerId, quest: offer, reward: offer.reward });
        }

        const oldLadyRegion = worldEntity?.old_lady_region;
        if (oldLadyRegion && oldLadyRegion === data.target_region_id) {
          socket.emit("game:old-lady", {
            player_id: info.playerId,
            message: "The Traveling Old Lady is here. Speak or ignore.",
          });
        }

        // Generate narrative for the move
        if (player) {
          const dmg = (result.toxic_effect?.damage || 0) + (result.teleport_hp_cost || 0);
          const heal = result.healing_effect?.healed || 0;
          narrateAsync(io, info.roomId, {
            action: `${player.username} (${player.role}) moved to ${getRegionName(data.target_region_id)}.${dmg ? ` Took ${dmg} damage.` : ""}${heal ? ` Healed ${heal} HP.` : ""}${result.item_found ? ` Found an item!` : ""}${result.boss_discovered ? ` Sensed a dark presence!` : ""}`,
            player: { username: player.username, role: player.role, hp: result.hp_after },
            worldEntity,
            recentEvents: events,
            regionName: getRegionName(data.target_region_id),
            damage: dmg || undefined,
            healing: heal || undefined,
            itemName: result.item_found ? String(result.item_found) : undefined,
          });
        }

        const winner = await checkWinCondition(info.roomId);
        if (winner) {
          await updateRoomStatus(info.roomId, "finished");
          await clearRoomRejoinTokens(info.roomId);
          io.to(info.roomId).emit("game:over", { winner });
          await flushRoom(info.roomId);
        }

        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);
        if (!winner) await advanceIfOutOfAp(io, info, freshState);
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    // === Boss Attack ===
    socket.on("boss-attack", async (data?: { defend?: boolean }) => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });
      if (notYourTurn(socket, info)) return;

      try {
        io.to(info.roomId).emit("boss-battle-started", {
          player_id: info.playerId,
        });

        const player = await getPlayer(info.playerId);
        const worldEntity = await getWorldEntity(info.roomId);
        const events = (await getRoomState(info.roomId)).events;
        const defend = data?.defend === true;
        const result = await resolveBossCombat(info.playerId, defend);

        io.to(info.roomId).emit("game:combat-result", result);
        const afterAttack = await getPlayer(info.playerId);
        if (afterAttack) {
          io.to(info.roomId).emit("game:ap-updated", {
            player_id: info.playerId,
            ap: afterAttack.ap ?? 0,
            max_ap: getMaxAp(afterAttack),
          });
        }

        // Only the hero's HP lives on the player record; emit it when the boss strikes back.
        if (result.damage_target === "hero") {
          io.to(info.roomId).emit("game:hp-updated", {
            player_id: info.playerId,
            hp: result.player_hp_remaining,
          });
        }

        if (result.boss_defeated) {
          io.to(info.roomId).emit("game:boss-defeated");
          if (worldEntity?.treasure_region) {
            io.to(info.roomId).emit("game:treasure-revealed", {
              region_id: worldEntity.treasure_region,
            });
          }
        }

        // Narrative for boss combat
        if (player) {
          const bossName = (worldEntity as any)?.lore?.boss_name || "the Dark One";
          const outcome =
            result.damage_target === "boss"
              ? `${player.username} dealt ${result.final_damage} damage.${result.boss_defeated ? ` ${bossName} has been defeated!` : ` ${bossName} has ${result.boss_hp_remaining} HP remaining.`}`
              : `${bossName} struck back, dealing ${result.final_damage} damage to ${player.username}.`;
          narrateAsync(io, info.roomId, {
            action: `${player.username} attacked ${bossName}! Hero rolled ${result.hero_roll} vs Boss ${result.boss_roll}. ${outcome}`,
            player: { username: player.username, role: player.role, hp: result.player_hp_remaining },
            worldEntity,
            recentEvents: events,
            bossName,
            damage: result.final_damage,
          });
        }

        const winner = await checkWinCondition(info.roomId);
        if (winner) {
          await updateRoomStatus(info.roomId, "finished");
          await clearRoomRejoinTokens(info.roomId);
          io.to(info.roomId).emit("game:over", { winner });
          await flushRoom(info.roomId);
        }

        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);
        if (!winner) await advanceIfOutOfAp(io, info, freshState);
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    // === Use Ability ===
    socket.on("use-ability", async (data: { ability: string; target_player_id?: string; choice?: string }) => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });
      if (notYourTurn(socket, info)) return;

      const player = await getPlayer(info.playerId);
      if (!player || !player.role) return socket.emit("game:error", { message: "No role selected" });

      try {
        const ability = data.ability;
        const chargeableAbilities = new Set([
          "revive",
          "transfer-hp",
          "rewind",
          "teleport",
          "scout-reveal",
          "survey-region",
          "divine-hint",
          "divine-guess",
        ]);
        let apCharged = false;
        const chargeAbilityAp = async () => {
          if (apCharged || !chargeableAbilities.has(ability)) return;
          const spent = await spendAp(info.playerId, 1);
          apCharged = true;
          io.to(info.roomId).emit("game:ap-updated", { player_id: info.playerId, ap: spent.ap, max_ap: spent.maxAp });
        };
        switch (player.role) {
          case Role.HEALER: {
            if (ability === "revive" && data.target_player_id) {
              await chargeAbilityAp();
              const result = await healerRevive(info.playerId, data.target_player_id);
              if (!result.success) {
                socket.emit("game:error", { message: result.message });
              } else {
                const target = await getPlayer(data.target_player_id);
                if (target) io.to(info.roomId).emit("game:hp-updated", { player_id: target.id, hp: target.hp });
                io.to(info.roomId).emit("ability-used", {
                  player_id: info.playerId, ability: "revive", target: data.target_player_id, result,
                });
              }
            } else if (ability === "transfer-hp" && data.target_player_id) {
              const amount = parseInt(data.choice ?? "10", 10);
              if (!Number.isFinite(amount) || amount <= 0) {
                socket.emit("game:error", { message: "Invalid HP amount" });
                break;
              }
              await chargeAbilityAp();
              const result = await healerTransferHP(info.playerId, data.target_player_id, amount);
              if (!result.success) {
                socket.emit("game:error", { message: result.message });
              } else {
                const healer = await getPlayer(info.playerId);
                const target = await getPlayer(data.target_player_id);
                if (healer) io.to(info.roomId).emit("game:hp-updated", { player_id: healer.id, hp: healer.hp });
                if (target) io.to(info.roomId).emit("game:hp-updated", { player_id: target.id, hp: target.hp });
                io.to(info.roomId).emit("ability-used", {
                  player_id: info.playerId, ability: "transfer-hp", target: data.target_player_id, result,
                });
              }
            } else {
              socket.emit("game:error", { message: "Unknown healer action" });
            }
            break;
          }

          case Role.MAGE: {
            // Rewind: undo the player's last move (max 3 per game, costs 1 AP).
            if (ability === "rewind") {
              const rewindCount = getAbilityUseCount(info.roomId, info.playerId, "rewind");
              if (rewindCount >= 3) {
                socket.emit("game:error", { message: "Rewind already used 3 times this game" });
                break;
              }
              await chargeAbilityAp();
              const snap = popMoveSnapshot(info.roomId, info.playerId);
              if (!snap) {
                socket.emit("game:error", { message: "Nothing to rewind" });
                break;
              }
              setPlayerPosition(info.roomId, info.playerId, snap.region_id);
              await updatePlayer(info.playerId, {
                hp: snap.hp,
                ap: snap.ap,
                region_id: snap.region_id,
                inventory: snap.inventory as any,
                quest_states: snap.quest_states as any,
              });
              await updateWorldEntity(info.roomId, { hidden_items: snap.hidden_items as any });

              io.to(info.roomId).emit("game:hp-updated", { player_id: info.playerId, hp: snap.hp });
              io.to(info.roomId).emit("game:ap-updated", { player_id: info.playerId, ap: snap.ap, max_ap: getMaxAp(player) });
              socket.emit("ability-used", {
                player_id: info.playerId,
                ability: "rewind",
                result: { region_name: getRegionName(snap.region_id) },
              });
              await addRoomEvent(info.roomId, info.playerId, "REWIND", `${player.username} rewound time, undoing their last move`, null);
              io.to(info.roomId).emit("game:state", await getRoomState(info.roomId));
              incrementAbilityUseCount(info.roomId, info.playerId, "rewind");
            }

            // Teleport: move to any region (once per 3 rounds, costs 1 AP).
            else if (ability === "teleport") {
              const targetRegionId = data.choice;
              if (!targetRegionId || typeof targetRegionId !== "string") {
                socket.emit("game:error", { message: "Teleport requires a target region" });
                break;
              }
              const currentRound = getRound(info.roomId);
              const lastUsed = getTeleportLastUsedRound(info.roomId, info.playerId);
              if (lastUsed > 0 && currentRound - lastUsed < 3) {
                socket.emit("game:error", { message: `Teleport on cooldown — available in ${3 - (currentRound - lastUsed)} round(s)` });
                break;
              }
              if ((player.ap ?? 0) < 2) {
                socket.emit("game:error", { message: `Teleport costs 2 AP — you have ${player.ap ?? 0}` });
                break;
              }
              await chargeAbilityAp();
              try {
                const result = await resolveMovement(info.playerId, targetRegionId, true);
                setTeleportLastUsedRound(info.roomId, info.playerId, currentRound);
                incrementTeleportCount(info.roomId, info.playerId);

                io.to(info.roomId).emit("game:player-moved", result);
                io.to(info.roomId).emit("game:hp-updated", { player_id: info.playerId, hp: result.hp_after });
                io.to(info.roomId).emit("game:ap-updated", { player_id: info.playerId, ap: result.ap_after, max_ap: getMaxAp(player) });
                if (result.item_found) io.to(info.roomId).emit("game:item-found", { player_id: info.playerId, item_id: result.item_found });
                if (result.boss_discovered) io.to(info.roomId).emit("game:boss-discovered", { region_id: targetRegionId });

                await addRoomEvent(info.roomId, info.playerId, "TELEPORT", `${player.username} teleported to ${getRegionName(targetRegionId)}`, null);
                io.to(info.roomId).emit("game:state", await getRoomState(info.roomId));
                await advanceIfOutOfAp(io, info, await getRoomState(info.roomId));
              } catch (err: any) {
                socket.emit("game:error", { message: err.message });
              }
            } else {
              socket.emit("game:error", { message: "Unknown mage action" });
            }
            break;
          }

          case Role.ROGUE: {
            const worldEntity = await getWorldEntity(info.roomId);
            const uncollected = (worldEntity && Array.isArray(worldEntity.hidden_items)
              ? worldEntity.hidden_items
              : []
            ).filter((i: any) => !i.collected);

            if (ability === "scout-list") {
              // Step 1: send the names of items not yet found, for the player to choose from.
              socket.emit("ability-used", {
                player_id: info.playerId,
                ability: "scout-list",
                result: { items: uncollected.map((i: any) => ({ item_id: i.item_id })) },
              });
            } else if (ability === "scout-reveal") {
              // Step 2: reveal the region NAME of the chosen item (once per game).
              if (isAbilityUsed(info.roomId, info.playerId, "scout")) {
                socket.emit("game:error", { message: "Scout already used this game" });
                break;
              }
              const item = uncollected.find((i: any) => i.item_id === data.choice);
              if (!item) {
                socket.emit("game:error", { message: "That item has already been found" });
                break;
              }
              await chargeAbilityAp();
              markAbilityUsed(info.roomId, info.playerId, "scout");
              socket.emit("ability-used", {
                player_id: info.playerId,
                ability: "scout-reveal",
                result: { item_id: item.item_id, region_name: getRegionName(item.region_id) },
              });
            } else {
              socket.emit("game:error", { message: "Unknown rogue action" });
            }
            break;
          }

          case Role.NAVIGATOR: {
            const worldEntity = await getWorldEntity(info.roomId);
            if (!worldEntity) {
              socket.emit("game:error", { message: "World not ready" });
              break;
            }
            if (ability === "survey-region" && data.choice) {
              await chargeAbilityAp();
              // Spend AP to learn a region's effect — no movement.
              socket.emit("ability-used", {
                player_id: info.playerId,
                ability: "survey-region",
                result: {
                  region_id: data.choice,
                  region_name: getRegionName(data.choice),
                  effect: describeRegionEffect(worldEntity, data.choice),
                },
              });
            } else if (ability === "divine-hint" && (data.choice === "boss" || data.choice === "treasure")) {
              await chargeAbilityAp();
              const targetRegion = data.choice === "boss" ? worldEntity.boss_region : worldEntity.treasure_region;
              socket.emit("ability-used", {
                player_id: info.playerId,
                ability: "divine-hint",
                result: {
                  kind: data.choice,
                  hint: `The ${data.choice} lies in a ${getRegionType(targetRegion)} region, somewhere in the ${compassDirection(targetRegion)}.`,
                },
              });
            } else if (ability === "divine-guess" && data.choice) {
              // choice is "boss:<regionId>" or "treasure:<regionId>". Two guesses per game.
              if (getAbilityUseCount(info.roomId, info.playerId, "divine") >= 2) {
                socket.emit("game:error", { message: "No divinations left" });
                break;
              }
              await chargeAbilityAp();
              incrementAbilityUseCount(info.roomId, info.playerId, "divine");
              const [kind, guess] = data.choice.split(":");
              const actual = kind === "boss" ? worldEntity.boss_region : worldEntity.treasure_region;
              const correct = guess === actual;
              const remaining = 2 - getAbilityUseCount(info.roomId, info.playerId, "divine");
              socket.emit("ability-used", {
                player_id: info.playerId,
                ability: "divine-guess",
                result: { kind, correct, region_name: correct ? getRegionName(actual) : null, remaining },
              });
              if (correct) {
                if (kind === "boss") io.to(info.roomId).emit("game:boss-discovered", { region_id: actual });
                else io.to(info.roomId).emit("game:treasure-revealed", { region_id: actual });
                await addRoomEvent(info.roomId, info.playerId, "DIVINE", `${player.username} divined the ${kind}'s location: ${getRegionName(actual)}`, null);
              }
            } else {
              socket.emit("game:error", { message: "Unknown navigator action" });
            }
            break;
          }

          default:
            // WARRIOR and HUNTER have only passive abilities.
            socket.emit("game:error", { message: "No active ability for this role" });
        }
        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);
        if (apCharged) await advanceIfOutOfAp(io, info, freshState);
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    // === Use Item ===
    socket.on("use-item", async (data: { item_id: string; choice?: string }) => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });
      if (notYourTurn(socket, info)) return;

      try {
        if (data.item_id === "mystic_potion") {
          const choice = data.choice === "damage" ? "damage" : "heal";
          const result = await useMysticPotion(info.playerId, choice);
          io.to(info.roomId).emit("item-used", {
            player_id: info.playerId,
            item_id: "mystic_potion",
            result,
          });

          if (result.healed) {
            const player = await getPlayer(info.playerId);
            if (player) {
              io.to(info.roomId).emit("game:hp-updated", {
                player_id: info.playerId,
                hp: player.hp,
              });
            }
          }
        } else if (data.item_id === "divine_amulet") {
          const result = await useDivineAmulet(info.playerId);
          io.to(info.roomId).emit("item-used", { player_id: info.playerId, item_id: "divine_amulet", result });
          const player = await getPlayer(info.playerId);
          if (player) io.to(info.roomId).emit("game:hp-updated", { player_id: info.playerId, hp: player.hp });
        } else if (data.item_id === "shadowfang") {
          const result = await useShadowfang(info.playerId);
          io.to(info.roomId).emit("item-used", { player_id: info.playerId, item_id: "shadowfang", result });
        }

        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    socket.on("quest:accept", async (data: { quest_id: string }) => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });
      try {
        const state = await acceptQuest(info.playerId, data.quest_id);
        socket.emit("game:quest-updated", { player_id: info.playerId, state, message: "Quest accepted. Objectives are now visible." });
        io.to(info.roomId).emit("game:state", await getRoomState(info.roomId));
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    socket.on("quest:reject", async (data: { quest_id: string }) => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });
      try {
        const state = await rejectQuest(info.playerId, data.quest_id);
        socket.emit("game:quest-updated", { player_id: info.playerId, state, message: "Quest rejected." });
        io.to(info.roomId).emit("game:state", await getRoomState(info.roomId));
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    socket.on("region:action", async (data: { action: any }) => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });
      if (notYourTurn(socket, info)) return;
      try {
        const result = await resolveRegionAction(info.playerId, data.action);
        const player = await getPlayer(info.playerId);
        if (player) io.to(info.roomId).emit("game:ap-updated", { player_id: info.playerId, ap: player.ap ?? 0, max_ap: getMaxAp(player) });
        io.to(info.roomId).emit("game:region-action", { player_id: info.playerId, action: result.action, message: result.message });
        if (result.item_found) io.to(info.roomId).emit("game:item-found", { player_id: info.playerId, item_id: result.item_found as any });
        if (result.quest_completed) {
          io.to(info.roomId).emit("game:quest-completed" as any, {
            player_id: info.playerId,
            quest_title: result.quest_completed.title,
            final_text: result.quest_completed.final_text,
            reward_label: result.quest_completed.reward_label,
          });
        }
        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);
        await advanceIfOutOfAp(io, info, freshState);
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    socket.on("old-lady:speak", async () => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });
      if (notYourTurn(socket, info)) return;
      try {
        const message = await speakToOldLady(info.playerId);
        const player = await getPlayer(info.playerId);
        if (player) io.to(info.roomId).emit("game:ap-updated", { player_id: info.playerId, ap: player.ap ?? 0, max_ap: getMaxAp(player) });
        socket.emit("game:old-lady", { player_id: info.playerId, message });
        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);
        await advanceIfOutOfAp(io, info, freshState);
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    socket.on("game:end-turn", async () => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });
      if (notYourTurn(socket, info)) return;
      try {
        const drained = await drainAp(info.playerId);
        io.to(info.roomId).emit("game:ap-updated", { player_id: info.playerId, ap: drained.ap, max_ap: drained.maxAp });
        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);
        advanceTurn(io, info, freshState);
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    // === Surrender ===
    // The hero gives up: they're marked out (hp 0) and skipped in the turn order.
    // If that leaves nobody standing — i.e. a solo game, or the last hero — the whole
    // game ends in defeat. Otherwise the remaining heroes fight on.
    socket.on("game:surrender", async () => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });

      try {
        const player = await getPlayer(info.playerId);
        if (!player || player.hp <= 0) return;

        await updatePlayer(info.playerId, { hp: 0 });
        await addRoomEvent(info.roomId, info.playerId, "SURRENDER", `${player.username} surrendered`, null);
        io.to(info.roomId).emit("game:hp-updated", { player_id: info.playerId, hp: 0 });

        const players = await getRoomPlayers(info.roomId);
        const anyAlive = players.some((p) => p.hp > 0);

        if (!anyAlive) {
          // No heroes left → defeat for the whole room.
          await updateRoomStatus(info.roomId, "finished");
          await clearRoomRejoinTokens(info.roomId);
          io.to(info.roomId).emit("game:over", { winner: "LOSE" });
          await flushRoom(info.roomId);
          return;
        }

        // Others fight on. Push fresh state, and if it was this hero's turn, pass it.
        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);
        if (getCurrentTurn(info.roomId) === info.playerId) {
          advanceTurn(io, info, freshState);
        }
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    // === Boss Battle: Initiate ===
    socket.on("boss-battle:initiate", async () => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });

      const started = await initiateBossBattle(info.roomId);
      if (!started) {
        return socket.emit("game:error", {
          message: "All heroes must be in the boss region to start the battle",
        });
      }

      const freshState = await getRoomState(info.roomId);
      io.to(info.roomId).emit("game:state", freshState);
      io.to(info.roomId).emit("boss-battle:voting", {
        message: "The final battle approaches! Accept to fight?",
      });
    });

    // === Boss Battle: Accept Vote ===
    socket.on("boss-battle:accept", async () => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });

      const result = await acceptBossBattle(info.roomId, info.playerId);
      if (!result.accepted) {
        return socket.emit("game:error", { message: "Cannot accept battle now" });
      }

      io.to(info.roomId).emit("boss-battle:vote-update", {
        player_id: info.playerId,
        votes: result.votes,
        total: result.totalPlayers,
      });

      if (result.allReady) {
        // All heroes accepted — scale boss HP by player count and start the battle
        const scaledHp = getScaledBossHp(result.totalPlayers);
        setBossMaxHp(info.roomId, scaledHp);
        const bb = getBossBattle(info.roomId);
        const firstAttacker = bb?.attackOrder[0] ?? null;
        io.to(info.roomId).emit("boss-battle:start", {
          attackOrder: bb?.attackOrder ?? [],
          firstAttacker,
          bossHp: scaledHp,
          bossMaxHp: scaledHp,
          round: bb?.round ?? 1,
        });
      }
    });

    // === Boss Battle: Hero Action (attack, defend, ability, or item) ===
    socket.on("boss-battle:action", async (data: { action: "attack" | "defend" | "ability" | "item"; abilityTargetId?: string; shadowVeilChoice?: "untargetable" | "crit"; itemId?: string; mysticPotionChoice?: "damage" | "max_hp" | "boss_roll" }) => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });

      // Handle item use separately
      if (data.action === "item" && data.itemId) {
        const { useBattleItem } = await import("./game-engine/boss-battle");
        const itemResult = await useBattleItem(info.roomId, info.playerId, data.itemId as any, data.mysticPotionChoice);
        if (!itemResult.success) {
          return socket.emit("game:error", { message: itemResult.message });
        }

        // Broadcast the item use
        io.to(info.roomId).emit("boss-battle:hero-action", {
          player_id: info.playerId,
          action: "item",
          itemId: data.itemId,
          damage: 0,
          bossHpRemaining: getBossHpStore(info.roomId),
          playerHpRemaining: (await getPlayer(info.playerId))?.hp ?? 0,
          playerModifiers: itemResult.modifiers ?? [],
          message: itemResult.message,
        });

        // If compass revealed boss attack, emit that
        if (itemResult.bossNextAttack) {
          io.to(info.roomId).emit("boss-battle:compass-reveal", {
            player_id: info.playerId,
            nextAttack: itemResult.bossNextAttack,
          });
        }

        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);

        // Check if we should proceed to boss turn (if item user was last attacker)
        const bb = getBossBattle(info.roomId);
        if (bb?.phase === "boss_turn") {
          const bossResult = await bossTurn(info.roomId);
          io.to(info.roomId).emit("boss-battle:boss-action", {
            ability: bossResult.bossAbility,
            description: bossResult.bossDescription,
            targets: bossResult.targets,
            bossHealed: bossResult.bossHealed,
            bossHpAfter: bossResult.bossHpAfter,
          });
          for (const t of bossResult.targets) {
            io.to(info.roomId).emit("game:hp-updated", { player_id: t.playerId, hp: t.hpAfter });
          }
          const freshState2 = await getRoomState(info.roomId);
          io.to(info.roomId).emit("game:state", freshState2);
          if (bossResult.allHeroesDead) {
            io.to(info.roomId).emit("boss-battle:defeat");
            await updateRoomStatus(info.roomId, "finished");
            await clearRoomRejoinTokens(info.roomId);
            io.to(info.roomId).emit("game:over", { winner: "LOSE" });
            await flushRoom(info.roomId);
          } else {
            const bb2 = getBossBattle(info.roomId);
            const buff = bb2?.teamDamageBuff;
            const firstNextName = bb2?.attackOrder[0]
              ? (freshState2.players.find((p: any) => p.id === bb2.attackOrder[0])?.username ?? "Hero")
              : "Hero";
            io.to(info.roomId).emit("boss-battle:round", {
              attackOrder: bb2?.attackOrder ?? [],
              firstAttacker: bb2?.attackOrder[0] ?? null,
              bossHp: bossResult.bossHpAfter,
              bossMaxHp: getBossMaxHp(info.roomId),
              round: bb2?.round ?? 1,
              teamBuffActive: !!buff && buff.roundsRemaining > 0,
            });
          }
        } else {
          const nextAttacker = bb?.attackOrder[bb.currentAttackerIdx] ?? null;
          io.to(info.roomId).emit("boss-battle:next-hero", { nextAttacker: nextAttacker ?? "" });
        }
        return;
      }

      const result = await heroBattleAction(info.roomId, info.playerId, data.action, data.abilityTargetId, data.shadowVeilChoice);
      if (!result.success) {
        return socket.emit("game:error", { message: result.message ?? "Cannot act now" });
      }

      // Build ability cooldowns for broadcast
      const bb = getBossBattle(info.roomId);
      const abilityCooldowns: Record<string, number> = {};
      if (bb) {
        for (const [pid, cdMap] of bb.abilityCooldowns) {
          for (const [abilityId, remaining] of cdMap) {
            if (remaining > 0) {
              abilityCooldowns[`${pid}:${abilityId}`] = remaining;
            }
          }
        }
      }

      // Broadcast the hero's action to all
      io.to(info.roomId).emit("boss-battle:hero-action", {
        player_id: info.playerId,
        action: data.action,
        abilityUsed: result.abilityUsed,
        damage: result.damage ?? 0,
        damageTarget: result.damageTarget,
        bossHpRemaining: result.bossHpRemaining,
        playerHpRemaining: result.playerHpRemaining,
        targetPlayerId: result.targetPlayerId,
        targetPlayerHp: result.targetPlayerHp,
        playerModifiers: result.playerModifiers ?? [],
        message: result.message,
        abilityCooldowns,
      });

      // If healer healed someone, broadcast heal event
      if (result.targetPlayerId && result.targetPlayerHp !== undefined && data.action === "ability") {
        io.to(info.roomId).emit("boss-battle:hero-heal", {
          player_id: info.playerId,
          target_id: result.targetPlayerId,
          healAmount: result.targetPlayerHp, // this is the HP after heal, not the amount
          targetHp: result.targetPlayerHp,
        });
      }

      const freshState = await getRoomState(info.roomId);
      io.to(info.roomId).emit("game:state", freshState);

      // Emit turn-ended indicator so clients can show a clear transition
      if (result.battleOver) {
        // Heroes won!
        if (result.heroesWin) {
          io.to(info.roomId).emit("boss-battle:victory");
          // Reveal treasure
          const worldEntity = await getWorldEntity(info.roomId);
          if (worldEntity?.treasure_region) {
            io.to(info.roomId).emit("game:treasure-revealed", {
              region_id: worldEntity.treasure_region,
            });
          }
          // Check win condition
          const winner = await checkWinCondition(info.roomId);
          if (winner) {
            await updateRoomStatus(info.roomId, "finished");
            await clearRoomRejoinTokens(info.roomId);
            io.to(info.roomId).emit("game:over", { winner });
            await flushRoom(info.roomId);
          }
        }
        return;
      }

      if (result.nextAttacker === null) {
        // All heroes attacked — boss turn
        const bossResult = await bossTurn(info.roomId);

        io.to(info.roomId).emit("boss-battle:boss-action", {
          ability: bossResult.bossAbility,
          description: bossResult.bossDescription,
          targets: bossResult.targets,
          bossHealed: bossResult.bossHealed,
          bossHpAfter: bossResult.bossHpAfter,
        });

        // Emit HP updates for all damaged heroes
        for (const t of bossResult.targets) {
          io.to(info.roomId).emit("game:hp-updated", {
            player_id: t.playerId,
            hp: t.hpAfter,
          });
        }

        const freshState2 = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState2);

        if (bossResult.allHeroesDead) {
          // Boss wins
          io.to(info.roomId).emit("boss-battle:defeat");
          await updateRoomStatus(info.roomId, "finished");
          await clearRoomRejoinTokens(info.roomId);
          io.to(info.roomId).emit("game:over", { winner: "LOSE" });
          await flushRoom(info.roomId);
        } else {
          // Next round: back to hero turns
          const bb = getBossBattle(info.roomId);
          const buff = bb?.teamDamageBuff;
          const firstNextName = bb?.attackOrder[0]
            ? (freshState2.players.find((p: any) => p.id === bb.attackOrder[0])?.username ?? "Hero")
            : "Hero";
          io.to(info.roomId).emit("boss-battle:round", {
              attackOrder: bb?.attackOrder ?? [],
              firstAttacker: bb?.attackOrder[0] ?? null,
              bossHp: bossResult.bossHpAfter,
              bossMaxHp: getBossMaxHp(info.roomId),
              round: bb?.round ?? 1,
              teamBuffActive: !!buff && buff.roundsRemaining > 0,
            });
          }
        } else {
          // Next hero's turn
          const freshState3 = await getRoomState(info.roomId);
          io.to(info.roomId).emit("boss-battle:next-hero", {
            nextAttacker: result.nextAttacker,
          });
      }
    });

    // === Boss Battle: Cancel (player leaves region) ===
    socket.on("boss-battle:cancel", async () => {
      const info = socketPlayers.get(socket.id);
      if (!info) return;
      cancelBossBattle(info.roomId);
      io.to(info.roomId).emit("boss-battle:cancelled");
    });

    // === Boss Battle: Healer Revive ===
    socket.on("boss-battle:healer-revive", async (data: { target_id: string }) => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });

      const { healerReviveAlly } = await import("./game-engine/boss-battle");
      const result = await healerReviveAlly(info.roomId, info.playerId, data.target_id);
      if (!result.success) {
        return socket.emit("game:error", { message: result.message });
      }

      // Broadcast the revive action
      io.to(info.roomId).emit("boss-battle:hero-action", {
        player_id: info.playerId,
        action: "ability",
        abilityUsed: "revive_ally",
        damage: 0,
        bossHpRemaining: getBossHpStore(info.roomId),
        playerHpRemaining: (await getPlayer(info.playerId))?.hp ?? 0,
        targetPlayerId: data.target_id,
        targetPlayerHp: result.targetPlayerHp,
        playerModifiers: [`Revive: ${result.message}`],
        message: result.message,
      });

      const freshState = await getRoomState(info.roomId);
      io.to(info.roomId).emit("game:state", freshState);

      // Check if we should proceed to boss turn (if healer was last attacker)
      const bb = getBossBattle(info.roomId);
      if (bb?.phase === "boss_turn") {
        const bossResult = await bossTurn(info.roomId);

        io.to(info.roomId).emit("boss-battle:boss-action", {
          ability: bossResult.bossAbility,
          description: bossResult.bossDescription,
          targets: bossResult.targets,
          bossHealed: bossResult.bossHealed,
          bossHpAfter: bossResult.bossHpAfter,
        });

        for (const t of bossResult.targets) {
          io.to(info.roomId).emit("game:hp-updated", {
            player_id: t.playerId,
            hp: t.hpAfter,
          });
        }

        const freshState2 = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState2);

        if (bossResult.allHeroesDead) {
          io.to(info.roomId).emit("boss-battle:defeat");
          await updateRoomStatus(info.roomId, "finished");
          await clearRoomRejoinTokens(info.roomId);
          io.to(info.roomId).emit("game:over", { winner: "LOSE" });
          await flushRoom(info.roomId);
        } else {
          const bb2 = getBossBattle(info.roomId);
          const buff = bb2?.teamDamageBuff;
          const firstNextName = bb2?.attackOrder[0]
            ? (freshState2.players.find((p: any) => p.id === bb2.attackOrder[0])?.username ?? "Hero")
            : "Hero";
          io.to(info.roomId).emit("boss-battle:round", {
              attackOrder: bb2?.attackOrder ?? [],
              firstAttacker: bb2?.attackOrder[0] ?? null,
              bossHp: bossResult.bossHpAfter,
              bossMaxHp: getBossMaxHp(info.roomId),
              round: bb2?.round ?? 1,
              teamBuffActive: !!buff && buff.roundsRemaining > 0,
            });
          }
        } else {
          // Healer was not last, advance to next hero
          const nextAttacker = bb?.attackOrder[bb.currentAttackerIdx] ?? null;
          io.to(info.roomId).emit("boss-battle:next-hero", {
            nextAttacker: nextAttacker ?? "",
          });
      }
    });

    // === Narrator toggle (server-side gate so no Groq calls when muted) ===
    socket.on("narrator:toggle", (data: { enabled: boolean }) => {
      const info = socketPlayers.get(socket.id);
      if (!info) return;
      roomNarrationOff.set(info.roomId, !data?.enabled);
    });

    // === Local (hotseat) active-player switch ===
    // The single device picks which player it's currently controlling; we re-point
    // this socket at that player so every existing action handler routes to them.
    socket.on("local:set-active", async (data: { player_id: string }) => {
      const info = socketPlayers.get(socket.id);
      if (!info || !data?.player_id) return;
      const players = await getRoomPlayers(info.roomId);
      if (!players.some((p) => p.id === data.player_id)) return;
      info.playerId = data.player_id;
    });

    // === Disconnect ===
    socket.on("disconnect", async () => {
      const info = socketPlayers.get(socket.id);
      if (info) {
        await setPlayerDisconnected(socket.id);
        roomSockets.get(info.roomId)?.delete(socket.id);
        socketPlayers.delete(socket.id);

        io.to(info.roomId).emit("game:player-left", {
          player_id: info.playerId,
        });

        // Persist the latest in-memory state (incl. region_id) so a rejoin restores
        // the player's position instead of forcing them to roll again.
        await flushRoom(info.roomId);
      }
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });
}
