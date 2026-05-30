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
} from "./game-engine/room-service";
import { resolveMovement } from "./game-engine/movement-service";
import { resolveBossCombat } from "./game-engine/combat-service";
import { useMysticPotion } from "./game-engine/item-service";
import { healerRevive, healerTransferHP } from "./game-engine/healing-service";
import { checkWinCondition } from "./game-engine/treasure-service";
import { Role, type RoleId, type Player } from "@/types/game";
import { initRoomState, setPlayerPosition, getPlayerPosition } from "./game-engine/game-state-store";
import { BASE_BOSS_HP } from "@/data/game-rules";

const roomSockets = new Map<string, Set<string>>();
const socketPlayers = new Map<string, { playerId: string; roomId: string }>();

/** Strip sensitive fields before broadcasting */
function safePlayer(p: Player) {
  return { ...p, rejoin_token: "", socket_id: null };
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
          }
        }

        if (!player || !room) {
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

        // Set player starting position (Shadowmere Village - region 14)
        if (!getPlayerPosition(room.id, player.id)) {
          setPlayerPosition(room.id, player.id, "14");
        }

        const gameState = await getRoomState(room.id);
        socket.emit("game:state", gameState);

        // Broadcast safe player to room (no rejoin_token)
        socket.to(room.id).emit("game:player-joined", { player: safePlayer(player) });

        socket.emit("rejoin-token", { rejoin_token: player.rejoin_token });
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    // === Select Role ===
    // === Start Game (manual start by host, any number of players) ===
    socket.on("room:start-game", async () => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });

      const state = await getRoomState(info.roomId);
      if (state.room.status !== "waiting") {
        return socket.emit("game:error", { message: "Game already started" });
      }

      await updateRoomStatus(info.roomId, "playing");
      io.to(info.roomId).emit("game:started");

      await addRoomEvent(info.roomId, null, "SYSTEM", "Game started!", null);

      const freshState = await getRoomState(info.roomId);
      io.to(info.roomId).emit("game:state", freshState);
    });

    // === Player Move ===
    socket.on("player-move", async (data: { target_region_id: string }) => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });

      try {
        const result = await resolveMovement(info.playerId, data.target_region_id);

        io.to(info.roomId).emit("game:player-moved", result);

        io.to(info.roomId).emit("game:hp-updated", {
          player_id: info.playerId,
          hp: result.hp_after,
        });

        if (result.item_found) {
          io.to(info.roomId).emit("game:item-found", {
            player_id: info.playerId,
            item_id: result.item_found,
          });
        }

        if (result.boss_discovered) {
          io.to(info.roomId).emit("game:boss-discovered", {
            region_id: data.target_region_id,
          });
        }

        const winner = await checkWinCondition(info.roomId);
        if (winner) {
          await updateRoomStatus(info.roomId, "finished");
          io.to(info.roomId).emit("game:over", { winner });
        }

        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    // === Boss Attack ===
    socket.on("boss-attack", async () => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });

      try {
        io.to(info.roomId).emit("boss-battle-started", {
          player_id: info.playerId,
        });

        const result = await resolveBossCombat(info.playerId);

        io.to(info.roomId).emit("game:combat-result", result);
        io.to(info.roomId).emit("game:hp-updated", {
          player_id: info.playerId,
          hp: result.boss_hp_remaining, // Note: this is boss HP, player HP is in combat result
        });

        if (result.boss_defeated) {
          io.to(info.roomId).emit("game:boss-defeated");
        }

        const winner = await checkWinCondition(info.roomId);
        if (winner) {
          await updateRoomStatus(info.roomId, "finished");
          io.to(info.roomId).emit("game:over", { winner });
        }

        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    // === Stay & Heal ===
    socket.on("game:stay", async () => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });

      try {
        const player = await getPlayer(info.playerId);
        if (!player || !player.region_id) return;

        const worldEntity = await getWorldEntity(info.roomId);
        if (!worldEntity) return;

        const { getRegionById } = await import("./game-engine/movement");
        const { calculateRegionHealing, applyHealing } = await import("./game-engine/healing-service");
        const playerRegionId = getPlayerPosition(info.roomId, info.playerId);
        if (!playerRegionId) return;
        const region = getRegionById(playerRegionId);
        if (!region) return;

        const healingRegions = Array.isArray(worldEntity.healing_regions)
          ? worldEntity.healing_regions
          : (worldEntity.healing_regions as any)?.regions || [];
        const healing = calculateRegionHealing(player, region, healingRegions);
        if (healing <= 0) {
          return socket.emit("game:error", { message: "No healing available here" });
        }

        const newHp = applyHealing(player, healing);
        const { updatePlayer } = await import("./game-engine/room-service");
        await updatePlayer(info.playerId, { hp: newHp });

        io.to(info.roomId).emit("game:hp-updated", {
          player_id: info.playerId,
          hp: newHp,
        });

        await addRoomEvent(
          info.roomId,
          info.playerId,
          "HEAL",
          `${player.username} rested and healed +${healing} HP`,
          null
        );

        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    // === Use Ability ===
    socket.on("use-ability", async (data: { ability: string; target_player_id?: string; choice?: string }) => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });

      const player = await getPlayer(info.playerId);
      if (!player || !player.role) return socket.emit("game:error", { message: "No role selected" });

      try {
        switch (player.role) {
          case Role.HEALER:
            if (data.ability === "revive" && data.target_player_id) {
              const result = await healerRevive(info.playerId, data.target_player_id);
              if (!result.success) {
                socket.emit("game:error", { message: result.message });
              } else {
                io.to(info.roomId).emit("ability-used", {
                  player_id: info.playerId,
                  ability: "revive",
                  target: data.target_player_id,
                  result,
                });
              }
            } else if (data.ability === "transfer-hp" && data.target_player_id) {
              const amount = parseInt(data.choice ?? "10", 10);
              const result = await healerTransferHP(info.playerId, data.target_player_id, amount);
              if (!result.success) {
                socket.emit("game:error", { message: result.message });
              } else {
                io.to(info.roomId).emit("ability-used", {
                  player_id: info.playerId,
                  ability: "transfer-hp",
                  target: data.target_player_id,
                  result,
                });
              }
            }
            break;

          case Role.MAGE:
            if (data.ability === "teleport") {
              socket.emit("ability-used", {
                player_id: info.playerId,
                ability: "teleport",
                result: { message: "Teleport ready - select any region to move to" },
              });
            }
            break;

          case Role.ROGUE:
            if (data.ability === "peek-item") {
              const worldEntity = await getWorldEntity(info.roomId);
              if (worldEntity) {
                const items = Array.isArray(worldEntity.hidden_items)
                  ? worldEntity.hidden_items
                  : [];
                const uncollected = items.filter((i: any) => !i.collected);
                socket.emit("ability-used", {
                  player_id: info.playerId,
                  ability: "peek-item",
                  result: { hidden_items: uncollected.map((i) => ({ region_id: i.region_id, item_id: i.item_id })) },
                });
              }
            }
            break;

          default:
            socket.emit("game:error", { message: "No active ability for this role" });
        }
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
    });

    // === Use Item ===
    socket.on("use-item", async (data: { item_id: string; choice?: string }) => {
      const info = socketPlayers.get(socket.id);
      if (!info) return socket.emit("game:error", { message: "Not in a room" });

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
        }

        const freshState = await getRoomState(info.roomId);
        io.to(info.roomId).emit("game:state", freshState);
      } catch (err: any) {
        socket.emit("game:error", { message: err.message });
      }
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
      }
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });
}
