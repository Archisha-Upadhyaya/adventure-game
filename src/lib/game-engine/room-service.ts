import { supabaseAdmin } from "@/lib/supabase";
import type { Room, RoomMode, Player, WorldEntity, GameStateSnapshot, RoleId, HiddenItem, ToxicRegion, HealingRegion } from "@/types/game";
import { STARTING_HP, BASE_BOSS_HP, getRoleMaxAp } from "@/data/game-rules";
import { generateWorld } from "./world-generator";
import crypto from "crypto";

export function generateRoomCode(): string {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

/* ------------------------------------------------------------------ *
 *  Write-behind cache
 *
 *  All gameplay state lives in server memory and is the source of truth
 *  during a session. Mutations update memory immediately and schedule a
 *  debounced flush to Supabase; reads are served from memory. This keeps
 *  the hot path (every move/attack/heal) off the database entirely.
 *  Flushes also happen on player disconnect and game over for durability.
 * ------------------------------------------------------------------ */

const FLUSH_DEBOUNCE_MS = 4000;

const playerCache = new Map<string, Player>();        // playerId -> Player (full row)
const roomCache = new Map<string, Room>();            // roomId -> room record
const roomPlayerIds = new Map<string, Set<string>>(); // roomId -> playerIds
const worldCache = new Map<string, WorldEntity>();    // roomId -> world entity
const eventCache = new Map<string, any[]>();          // roomId -> events (capped)

const dirtyPlayers = new Set<string>();               // playerIds pending DB write
const dirtyWorlds = new Set<string>();                // roomIds with world changes
const dirtyEvents = new Set<string>();                // roomIds with event changes
const flushTimers = new Map<string, ReturnType<typeof setTimeout>>();

function cachePlayer(p: Player): Player {
  const normalized = {
    ...p,
    ap: p.ap ?? 0,
    max_ap_bonus: p.max_ap_bonus ?? 0,
    base_damage_bonus: p.base_damage_bonus ?? 0,
    max_hp_bonus: p.max_hp_bonus ?? 0,
    boss_roll_bonus: p.boss_roll_bonus ?? 0,
    inventory_slots_bonus: p.inventory_slots_bonus ?? 0,
    quest_states: Array.isArray(p.quest_states) ? p.quest_states : [],
  };
  playerCache.set(p.id, normalized);
  if (!roomPlayerIds.has(p.room_id)) roomPlayerIds.set(p.room_id, new Set());
  roomPlayerIds.get(p.room_id)!.add(p.id);
  return normalized;
}

function getStartingAp(role: RoleId | null, maxApBonus = 0): number {
  if (!role) return 0;
  return getRoleMaxAp(role, maxApBonus);
}

function scheduleFlush(roomId: string): void {
  if (flushTimers.has(roomId)) return;
  flushTimers.set(
    roomId,
    setTimeout(() => {
      flushTimers.delete(roomId);
      void flushRoom(roomId);
    }, FLUSH_DEBOUNCE_MS)
  );
}

/** Persist all pending changes for a room to Supabase. Safe to call anytime. */
export async function flushRoom(roomId: string): Promise<void> {
  const ids = roomPlayerIds.get(roomId);
  if (ids) {
    for (const id of ids) {
      if (!dirtyPlayers.has(id)) continue;
      const p = playerCache.get(id);
      if (!p) continue;
      dirtyPlayers.delete(id);
      await supabaseAdmin
        .from("players")
        .update({
          hp: p.hp,
          ap: p.ap,
          max_ap_bonus: p.max_ap_bonus,
          base_damage_bonus: p.base_damage_bonus,
          max_hp_bonus: p.max_hp_bonus,
          boss_roll_bonus: p.boss_roll_bonus,
          inventory_slots_bonus: p.inventory_slots_bonus,
          quest_states: p.quest_states,
          inventory: p.inventory,
          region_id: p.region_id,
          role: p.role,
          connected: p.connected,
          socket_id: p.socket_id,
          rejoin_token: p.rejoin_token,
        })
        .eq("id", id);
    }
  }

  if (dirtyWorlds.has(roomId)) {
    dirtyWorlds.delete(roomId);
    const w = worldCache.get(roomId);
    if (w) {
      await supabaseAdmin
        .from("world_entities")
        .update({
          hidden_items: w.hidden_items,
          toxic_regions: w.toxic_regions,
          healing_regions: w.healing_regions,
          quests: w.quests ?? [],
          old_lady: w.old_lady ?? null,
          old_lady_last_moved: w.old_lady_last_moved_round ?? 1,
          lore: w.lore ?? null,
        })
        .eq("room_id", roomId);
    }
  }

  if (dirtyEvents.has(roomId)) {
    dirtyEvents.delete(roomId);
    const events = eventCache.get(roomId) ?? [];
    await supabaseAdmin
      .from("game_state")
      .upsert({ room_id: roomId, last_move: JSON.stringify(events) })
      .select();
  }
}

/** Drop a room's cached state (after game over / cleanup). Flushes first. */
export async function evictRoom(roomId: string): Promise<void> {
  await flushRoom(roomId);
  const ids = roomPlayerIds.get(roomId);
  if (ids) for (const id of ids) playerCache.delete(id);
  roomPlayerIds.delete(roomId);
  worldCache.delete(roomId);
  eventCache.delete(roomId);
  roomCache.delete(roomId);
}

/** Insert a fresh room (with the given mode) plus its procedurally generated world. */
async function createRoomAndWorld(mode: RoomMode): Promise<Room> {
  const roomCode = generateRoomCode();

  const { data: room, error: roomErr } = await supabaseAdmin
    .from("rooms")
    .insert({ room_code: roomCode, status: "waiting", mode })
    .select()
    .single();

  if (roomErr || !room) throw new Error("Failed to create room: " + roomErr?.message);

  // Generate world with themed procedural placement
  const world = generateWorld();

  // Store world data in proper columns (schema v2).
  const worldData = {
    room_id: room.id,
    boss: Number(world.boss_region),
    treasure: Number(world.treasure_region),
    hidden_items: world.hidden_items,
    toxic_regions: world.toxic_regions,
    healing_regions: world.healing_regions,
    quests: world.quests,
    old_lady: Number(world.old_lady_region),
    old_lady_last_moved: 1,
    lore: {
      boss_name: world.boss_name,
      boss_lore: world.boss_lore,
      world_lore: world.world_lore,
    },
  };

  const { error: worldErr } = await supabaseAdmin.from("world_entities").insert(worldData);
  if (worldErr) throw new Error("Failed to create world: " + worldErr?.message);

  return room as Room;
}

export async function createRoom(hostUsername: string, hostRole?: RoleId, mode: RoomMode = "online"): Promise<{ room: Room; player: Player }> {
  const room = await createRoomAndWorld(mode);
  const startingAp = getStartingAp(hostRole ?? null);

  // Create host player
  const rejoinToken = crypto.randomUUID();
  const { data: player, error: playerErr } = await supabaseAdmin
    .from("players")
    .insert({
      room_id: room.id,
      username: hostUsername,
      role: hostRole || null,
      hp: STARTING_HP,
      ap: startingAp,
      max_ap_bonus: 0,
      base_damage_bonus: 0,
      max_hp_bonus: 0,
      boss_roll_bonus: 0,
      inventory_slots_bonus: 0,
      quest_states: [],
      inventory: [],
      connected: true,
      socket_id: null,
      rejoin_token: rejoinToken,
      is_host: true,
    })
    .select()
    .single();

  if (playerErr || !player) {
    console.error("Player insert error:", playerErr);
    throw new Error("Failed to create player: " + playerErr?.message);
  }

  const hostPlayer = { ...player, rejoin_token: rejoinToken } as Player;
  cachePlayer(hostPlayer);
  return { room: room as Room, player: hostPlayer };
}

/**
 * Create a local (hotseat) room with every player added up-front from one device.
 * Only the host carries a rejoin token — that's the single token the device stores
 * and uses to resume — so rejoin stays a one-row lookup. The other players have no
 * token; the device controls them all via the host session.
 */
export async function createLocalRoom(
  roster: { username: string; role: RoleId }[]
): Promise<{ room: Room; players: Player[]; hostToken: string }> {
  if (roster.length < 1) throw new Error("At least one player is required");

  const room = await createRoomAndWorld("local");
  const hostToken = crypto.randomUUID();

  const rows = roster.map((p, i) => ({
    room_id: room.id,
    username: p.username,
    role: p.role || null,
    hp: STARTING_HP,
    ap: getStartingAp(p.role || null),
    max_ap_bonus: 0,
    base_damage_bonus: 0,
    max_hp_bonus: 0,
    boss_roll_bonus: 0,
    inventory_slots_bonus: 0,
    quest_states: [],
    inventory: [],
    connected: true,
    socket_id: null,
    // Same device → every local player shares ONE rejoin token (the device's).
    // The device stores just this token; rejoining with it returns the whole team,
    // so the full roster loads even on a fresh server process.
    rejoin_token: hostToken,
    is_host: i === 0,
  }));

  const { data: players, error: playerErr } = await supabaseAdmin
    .from("players")
    .insert(rows)
    .select();

  if (playerErr || !players || players.length === 0) {
    throw new Error("Failed to create local players: " + playerErr?.message);
  }

  // Keep host first so callers can rely on players[0] being the token holder.
  const ordered = (players as Player[]).sort((a, b) => Number(b.is_host) - Number(a.is_host));
  ordered.forEach((p) => cachePlayer(p));
  return { room: room as Room, players: ordered, hostToken };
}

export async function joinRoom(roomCode: string, username: string, role?: RoleId): Promise<{ room: Room; player: Player }> {
  const { data: room, error } = await supabaseAdmin
    .from("rooms")
    .select("*")
    .eq("room_code", roomCode.toUpperCase())
    .single();

  if (error || !room) throw new Error("Room not found");
  if (room.status === "finished") throw new Error("Room is finished");

  const rejoinToken = crypto.randomUUID();
  const startingAp = getStartingAp(role ?? null);
  const { data: player, error: playerErr } = await supabaseAdmin
    .from("players")
    .insert({
      room_id: room.id,
      username,
      role: role || null,
      hp: STARTING_HP,
      ap: startingAp,
      max_ap_bonus: 0,
      base_damage_bonus: 0,
      max_hp_bonus: 0,
      boss_roll_bonus: 0,
      inventory_slots_bonus: 0,
      quest_states: [],
      inventory: [],
      connected: true,
      socket_id: null,
      rejoin_token: rejoinToken,
      is_host: false,
    })
    .select()
    .single();

  if (playerErr || !player) throw new Error("Failed to join room: " + playerErr?.message);

  const joinedPlayer = { ...player, rejoin_token: rejoinToken } as Player;
  cachePlayer(joinedPlayer);
  return { room: room as Room, player: joinedPlayer };
}

export async function rejoinRoom(rejoinToken: string): Promise<{ room: Room; player: Player } | null> {
  if (!rejoinToken) return null;

  // Online rooms have a unique token per player (one row). Local rooms share one
  // token across the whole team, so this returns every player on the device.
  const { data: rows, error } = await supabaseAdmin
    .from("players")
    .select("*, rooms(*)")
    .eq("rejoin_token", rejoinToken);

  if (error || !rows || rows.length === 0) return null;

  // The session/host player is the token holder; for online it's just the one row.
  const sorted = [...rows].sort((a: any, b: any) => Number(b.is_host) - Number(a.is_host));
  const sessionRow: any = sorted[0];
  const room = sessionRow.rooms as any;
  if (!room || room.status === "finished") return null;

  // Resume the roster in memory. CRITICAL: on a warm process the in-memory cache is
  // the source of truth — it holds the latest hp/ap/inventory/region. A reload
  // disconnects then immediately reconnects, and the disconnect's DB flush may not
  // have landed yet, so the DB row can be stale. Therefore prefer the LIVE cached
  // player when present; only fall back to the DB row on a cold process.
  let sessionPlayer: Player | null = null;
  for (const r of sorted as any[]) {
    const { rooms: _rooms, ...playerRow } = r;
    const isSession = playerRow.id === sessionRow.id;
    const live = playerCache.get(playerRow.id);
    const base = live ?? (playerRow as Player);
    const cached = cachePlayer({ ...base, connected: isSession ? true : base.connected ?? true });
    if (isSession) sessionPlayer = cached;
  }

  await supabaseAdmin.from("players").update({ connected: true }).eq("id", sessionRow.id);

  return { room: room as Room, player: sessionPlayer as Player };
}

export async function getRoomByCode(roomCode: string): Promise<Room | null> {
  const { data, error } = await supabaseAdmin
    .from("rooms")
    .select("*")
    .eq("room_code", roomCode.toUpperCase())
    .single();

  if (error || !data) return null;
  return data as Room;
}

export async function getRoomPlayers(roomId: string): Promise<Player[]> {
  // Serve from cache once the room is loaded.
  const ids = roomPlayerIds.get(roomId);
  if (ids && ids.size > 0) {
    return [...ids].map((id) => playerCache.get(id)).filter(Boolean) as Player[];
  }

  const { data, error } = await supabaseAdmin
    .from("players")
    .select("*")
    .eq("room_id", roomId);

  if (error || !data) return [];
  return (data as Player[]).map(cachePlayer);
}

export async function getWorldEntities(roomId: string): Promise<WorldEntity | null> {
  const cached = worldCache.get(roomId);
  if (cached) return cached;

  const { data, error } = await supabaseAdmin
    .from("world_entities")
    .select("*")
    .eq("room_id", roomId)
    .single();

  if (error || !data) return null;

  // Supabase may return JSON columns as strings — parse if needed
  const parsed: any = { ...data };
  if (typeof parsed.hidden_items === "string") {
    try { parsed.hidden_items = JSON.parse(parsed.hidden_items); } catch { parsed.hidden_items = []; }
  }
  if (typeof parsed.toxic_regions === "string") {
    try { parsed.toxic_regions = JSON.parse(parsed.toxic_regions); } catch { parsed.toxic_regions = []; }
  }
  if (typeof parsed.healing_regions === "string") {
    try { parsed.healing_regions = JSON.parse(parsed.healing_regions); } catch { parsed.healing_regions = []; }
  }
  if (typeof parsed.quests === "string") {
    try { parsed.quests = JSON.parse(parsed.quests); } catch { parsed.quests = []; }
  }
  if (typeof parsed.lore === "string") {
    try { parsed.lore = JSON.parse(parsed.lore); } catch { parsed.lore = null; }
  }

  // Boss/treasure region numbers: derive string forms from the integer columns.
  parsed.boss_region = String(parsed.boss ?? "");
  parsed.treasure_region = String(parsed.treasure ?? "");
  parsed.quests = Array.isArray(parsed.quests) ? parsed.quests : [];
  parsed.old_lady_region = parsed.old_lady != null ? String(parsed.old_lady) : null;
  parsed.old_lady_last_moved_round = parsed.old_lady_last_moved ?? 1;

  worldCache.set(roomId, parsed as WorldEntity);
  return parsed as WorldEntity;
}

export async function updateRoomStatus(roomId: string, status: Room["status"]): Promise<void> {
  const cached = roomCache.get(roomId);
  if (cached) roomCache.set(roomId, { ...cached, status });
  await supabaseAdmin.from("rooms").update({ status }).eq("id", roomId);
}

export async function updatePlayer(playerId: string, updates: Partial<Player>): Promise<void> {
  // Only persist columns that exist in the players table
  const safeUpdates: Partial<Player> = {};
  if (updates.username !== undefined) safeUpdates.username = updates.username;
  if (updates.role !== undefined) safeUpdates.role = updates.role;
  if (updates.hp !== undefined) safeUpdates.hp = updates.hp;
  if (updates.ap !== undefined) safeUpdates.ap = updates.ap;
  if (updates.max_ap_bonus !== undefined) safeUpdates.max_ap_bonus = updates.max_ap_bonus;
  if (updates.base_damage_bonus !== undefined) safeUpdates.base_damage_bonus = updates.base_damage_bonus;
  if (updates.max_hp_bonus !== undefined) safeUpdates.max_hp_bonus = updates.max_hp_bonus;
  if (updates.boss_roll_bonus !== undefined) safeUpdates.boss_roll_bonus = updates.boss_roll_bonus;
  if (updates.inventory_slots_bonus !== undefined) safeUpdates.inventory_slots_bonus = updates.inventory_slots_bonus;
  if (updates.quest_states !== undefined) safeUpdates.quest_states = updates.quest_states;
  if (updates.inventory !== undefined) safeUpdates.inventory = updates.inventory;
  if (updates.connected !== undefined) safeUpdates.connected = updates.connected;
  if (updates.region_id !== undefined) safeUpdates.region_id = updates.region_id;
  if (updates.socket_id !== undefined) safeUpdates.socket_id = updates.socket_id;
  if (Object.keys(safeUpdates).length === 0) return;

  // Write through to the in-memory cache; persist later on the debounced flush.
  let player = playerCache.get(playerId);
  if (!player) player = (await getPlayer(playerId)) ?? undefined;
  if (!player) return;

  const merged = { ...player, ...safeUpdates } as Player;
  cachePlayer(merged);
  dirtyPlayers.add(playerId);
  scheduleFlush(merged.room_id);
}

export async function updateWorldEntity(roomId: string, updates: Partial<WorldEntity>): Promise<void> {
  const world = (await getWorldEntities(roomId)) as any;
  if (!world) return;
  if (updates.hidden_items !== undefined) world.hidden_items = updates.hidden_items;
  if (updates.toxic_regions !== undefined) world.toxic_regions = updates.toxic_regions;
  if (updates.healing_regions !== undefined) world.healing_regions = updates.healing_regions;
  if (updates.lore !== undefined) world.lore = updates.lore;
  if (updates.quests !== undefined) world.quests = updates.quests;
  if (updates.old_lady !== undefined) {
    world.old_lady = updates.old_lady;
    world.old_lady_region = updates.old_lady != null ? String(updates.old_lady) : null;
  }
  if (updates.old_lady_region !== undefined) {
    world.old_lady_region = updates.old_lady_region;
    // Also sync the integer column if the region is a numeric string
    if (updates.old_lady_region != null) {
      const num = Number(updates.old_lady_region);
      if (!isNaN(num)) world.old_lady = num;
    }
  }
  if (updates.old_lady_last_moved_round !== undefined) {
    world.old_lady_last_moved_round = updates.old_lady_last_moved_round;
    world.old_lady_last_moved = updates.old_lady_last_moved_round;
  }
  worldCache.set(roomId, world);
  dirtyWorlds.add(roomId);
  scheduleFlush(roomId);
}

async function loadEvents(roomId: string): Promise<any[]> {
  const cached = eventCache.get(roomId);
  if (cached) return cached;

  const { data } = await supabaseAdmin
    .from("game_state")
    .select("last_move")
    .eq("room_id", roomId)
    .maybeSingle();

  let events: any[] = [];
  if (data?.last_move) {
    try {
      events = JSON.parse(data.last_move);
    } catch {
      events = [];
    }
  }
  eventCache.set(roomId, events);
  return events;
}

export async function logEvent(
  roomId: string,
  playerId: string | null,
  actionType: string,
  action: string,
  effect: string | null
): Promise<void> {
  const events = await loadEvents(roomId);
  events.push({
    player_id: playerId,
    action_type: actionType,
    action,
    effect,
    timestamp: new Date().toISOString(),
  });
  // Keep last 50 events in memory
  if (events.length > 50) eventCache.set(roomId, events.slice(-50));

  dirtyEvents.add(roomId);
  scheduleFlush(roomId);
}

export async function getRoomEvents(roomId: string): Promise<any[]> {
  return loadEvents(roomId);
}

export async function clearRoomRejoinTokens(roomId: string): Promise<void> {
  const ids = roomPlayerIds.get(roomId);
  if (ids) for (const id of ids) {
    const p = playerCache.get(id);
    if (p) cachePlayer({ ...p, rejoin_token: "" });
  }
  await supabaseAdmin.from("players").update({ rejoin_token: "" }).eq("room_id", roomId);
}

export async function deleteRoom(roomId: string): Promise<void> {
  await supabaseAdmin.from("rooms").delete().eq("id", roomId);
}

export async function getPlayer(playerId: string): Promise<Player | null> {
  const cached = playerCache.get(playerId);
  if (cached) return cached;

  const { data, error } = await supabaseAdmin
    .from("players")
    .select("*")
    .eq("id", playerId)
    .single();

  if (error || !data) return null;
  return cachePlayer(data as Player);
}

export async function getWorldEntity(roomId: string): Promise<WorldEntity | null> {
  return getWorldEntities(roomId);
}

export async function addRoomEvent(
  roomId: string,
  playerId: string | null,
  actionType: string,
  action: string,
  effect: string | null
): Promise<void> {
  return logEvent(roomId, playerId, actionType, action, effect);
}

export async function getRoomState(roomId: string): Promise<GameStateSnapshot> {
  let room = roomCache.get(roomId);
  if (!room) {
    const { data } = await supabaseAdmin.from("rooms").select("*").eq("id", roomId).single();
    if (data) { room = data as Room; roomCache.set(roomId, room); }
  }
  const players = await getRoomPlayers(roomId);
  const events = await getRoomEvents(roomId);
  const world = await getWorldEntity(roomId);

  const safePlayers = players.map((p) => ({
    ...p,
    rejoin_token: "",
    socket_id: null,
  }));

  return {
    room: room as Room,
    players: safePlayers,
    events,
    boss_region: world?.boss_region ?? null,
    treasure_region: world?.treasure_region ?? null,
    old_lady_region: world?.old_lady_region ?? null,
    quests: (world?.quests as any) ?? [],
  };
}

export async function selectRole(playerId: string, role: RoleId): Promise<boolean> {
  const { data: player } = await supabaseAdmin.from("players").select("room_id, role, max_ap_bonus").eq("id", playerId).single();
  if (!player) return false;

  // Player already has a role — can't change
  if (player.role) return false;

  const { data: players } = await supabaseAdmin.from("players").select("role").eq("room_id", player.room_id);
  if (!players) return false;

  const selectedRoles = players.filter((p) => p.role !== null).map((p) => p.role);
  const allRoles: RoleId[] = ["WARRIOR", "MAGE", "HEALER", "ROGUE", "NAVIGATOR", "HUNTER"];
  const unselectedRoles = allRoles.filter((r) => !selectedRoles.includes(r));

  if (unselectedRoles.length > 0 && !unselectedRoles.includes(role)) {
    return false;
  }

  const startingAp = getStartingAp(role, player.max_ap_bonus ?? 0);
  const { error } = await supabaseAdmin.from("players").update({ role, ap: startingAp }).eq("id", playerId);
  return !error;
}

export async function updatePlayerSocketId(playerId: string, socketId: string): Promise<void> {
  await updatePlayer(playerId, { socket_id: socketId, connected: true });
}

export async function setPlayerDisconnected(socketId: string): Promise<void> {
  // Find the cached player by socket id and mark them offline.
  for (const p of playerCache.values()) {
    if (p.socket_id === socketId) {
      await updatePlayer(p.id, { connected: false, socket_id: null });
      return;
    }
  }
  await supabaseAdmin.from("players").update({ connected: false, socket_id: null }).eq("socket_id", socketId);
}
