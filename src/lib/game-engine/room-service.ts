import { supabaseAdmin } from "@/lib/supabase";
import type { Room, Player, WorldEntity, GameStateSnapshot, RoleId, HiddenItem, ToxicRegion, HealingRegion } from "@/types/game";
import { STARTING_HP, STARTING_STAMINA, BASE_BOSS_HP } from "@/data/game-rules";
import { generateWorld } from "./world-generator";
import crypto from "crypto";

export function generateRoomCode(): string {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

export async function createRoom(hostUsername: string, hostRole?: RoleId): Promise<{ room: Room; player: Player }> {
  const roomCode = generateRoomCode();

  // Insert room
  const { data: room, error: roomErr } = await supabaseAdmin
    .from("rooms")
    .insert({ room_code: roomCode, status: "waiting" })
    .select()
    .single();

  if (roomErr || !room) throw new Error("Failed to create room: " + roomErr?.message);

  // Generate world with themed procedural placement
  const world = generateWorld();

  // Store world data - hidden_items as array, boss meta in healing_regions _meta key
  const worldData = {
    room_id: room.id,
    boss_x: Math.round(world.boss_x),
    boss_y: Math.round(world.boss_y),
    treasure_x: Math.round(world.treasure_x),
    treasure_y: Math.round(world.treasure_y),
    hidden_items: world.hidden_items,
    toxic_regions: world.toxic_regions,
    healing_regions: {
      regions: world.healing_regions,
      _meta: {
        boss_name: world.boss_name,
        boss_lore: world.boss_lore,
        world_lore: world.world_lore,
      },
    },
  };

  const { error: worldErr } = await supabaseAdmin
    .from("world_entities")
    .insert(worldData);

  if (worldErr) throw new Error("Failed to create world: " + worldErr?.message);

  // Create host player
  const rejoinToken = crypto.randomUUID();
  const { data: player, error: playerErr } = await supabaseAdmin
    .from("players")
    .insert({
      room_id: room.id,
      username: hostUsername,
      role: hostRole || null,
      hp: STARTING_HP,
      stamina: STARTING_STAMINA,
      inventory: [],
      connected: true,
      socket_id: null,
      rejoin_token: rejoinToken,
      is_host: true,
    })
    .select()
    .single();

  if (playerErr || !player) throw new Error("Failed to create player: " + playerErr?.message);

  return { room: room as Room, player: { ...player, rejoin_token: rejoinToken } as Player };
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
  const { data: player, error: playerErr } = await supabaseAdmin
    .from("players")
    .insert({
      room_id: room.id,
      username,
      role: role || null,
      hp: STARTING_HP,
      stamina: STARTING_STAMINA,
      inventory: [],
      connected: true,
      socket_id: null,
      rejoin_token: rejoinToken,
      is_host: false,
    })
    .select()
    .single();

  if (playerErr || !player) throw new Error("Failed to join room: " + playerErr?.message);

  return { room: room as Room, player: { ...player, rejoin_token: rejoinToken } as Player };
}

export async function rejoinRoom(rejoinToken: string): Promise<{ room: Room; player: Player } | null> {
  const { data: player, error } = await supabaseAdmin
    .from("players")
    .select("*, rooms(*)")
    .eq("rejoin_token", rejoinToken)
    .single();

  if (error || !player) return null;

  await supabaseAdmin
    .from("players")
    .update({ connected: true })
    .eq("id", player.id);

  return {
    room: player.rooms as Room,
    player: player as unknown as Player,
  };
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
  const { data, error } = await supabaseAdmin
    .from("players")
    .select("*")
    .eq("room_id", roomId);

  if (error || !data) return [];
  return data as Player[];
}

export async function getWorldEntities(roomId: string): Promise<WorldEntity | null> {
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

  return parsed as WorldEntity;
}

export async function updateRoomStatus(roomId: string, status: Room["status"]): Promise<void> {
  await supabaseAdmin.from("rooms").update({ status }).eq("id", roomId);
}

export async function updatePlayer(playerId: string, updates: Partial<Player>): Promise<void> {
  // Only update columns that exist in the players table
  const safeUpdates: Record<string, any> = {};
  if (updates.username !== undefined) safeUpdates.username = updates.username;
  if (updates.role !== undefined) safeUpdates.role = updates.role;
  if (updates.hp !== undefined) safeUpdates.hp = updates.hp;
  if (updates.stamina !== undefined) safeUpdates.stamina = updates.stamina;
  if (updates.inventory !== undefined) safeUpdates.inventory = updates.inventory;
  if (updates.connected !== undefined) safeUpdates.connected = updates.connected;
  if (updates.socket_id !== undefined) safeUpdates.socket_id = updates.socket_id;

  if (Object.keys(safeUpdates).length > 0) {
    await supabaseAdmin.from("players").update(safeUpdates).eq("id", playerId);
  }
}

export async function updateWorldEntity(roomId: string, updates: Partial<WorldEntity>): Promise<void> {
  const safeUpdates: Record<string, any> = {};
  if (updates.hidden_items !== undefined) safeUpdates.hidden_items = updates.hidden_items;
  if (updates.toxic_regions !== undefined) safeUpdates.toxic_regions = updates.toxic_regions;
  if (updates.healing_regions !== undefined) safeUpdates.healing_regions = updates.healing_regions;

  if (Object.keys(safeUpdates).length > 0) {
    await supabaseAdmin.from("world_entities").update(safeUpdates).eq("room_id", roomId);
  }
}

export async function logEvent(
  roomId: string,
  playerId: string | null,
  actionType: string,
  action: string,
  effect: string | null
): Promise<void> {
  // Use game_state table (the actual table in this DB)
  // Store as JSON in last_move column
  const entry = JSON.stringify({
    player_id: playerId,
    action_type: actionType,
    action,
    effect,
    timestamp: new Date().toISOString(),
  });

  // Upsert into game_state
  const { data: existing } = await supabaseAdmin
    .from("game_state")
    .select("last_move")
    .eq("room_id", roomId)
    .single();

  let events: any[] = [];
  if (existing?.last_move) {
    try {
      events = JSON.parse(existing.last_move);
    } catch {
      events = [];
    }
  }
  events.push(JSON.parse(entry));

  // Keep last 50 events
  if (events.length > 50) events = events.slice(-50);

  await supabaseAdmin
    .from("game_state")
    .upsert({ room_id: roomId, last_move: JSON.stringify(events), impact: effect || "" })
    .select();
}

export async function getRoomEvents(roomId: string): Promise<any[]> {
  const { data } = await supabaseAdmin
    .from("game_state")
    .select("last_move")
    .eq("room_id", roomId)
    .single();

  if (!data?.last_move) return [];
  try {
    return JSON.parse(data.last_move);
  } catch {
    return [];
  }
}

export async function deleteRoom(roomId: string): Promise<void> {
  await supabaseAdmin.from("rooms").delete().eq("id", roomId);
}

export async function getPlayer(playerId: string): Promise<Player | null> {
  const { data, error } = await supabaseAdmin
    .from("players")
    .select("*")
    .eq("id", playerId)
    .single();

  if (error || !data) return null;
  return data as Player;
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
  const { data: room } = await supabaseAdmin.from("rooms").select("*").eq("id", roomId).single();
  const players = await getRoomPlayers(roomId);
  const events = await getRoomEvents(roomId);

  const safePlayers = players.map((p) => ({
    ...p,
    rejoin_token: "",
    socket_id: null,
  }));

  return {
    room: room as Room,
    players: safePlayers,
    events,
  };
}

export async function selectRole(playerId: string, role: RoleId): Promise<boolean> {
  const { data: player } = await supabaseAdmin.from("players").select("room_id, role").eq("id", playerId).single();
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

  const { error } = await supabaseAdmin.from("players").update({ role }).eq("id", playerId);
  return !error;
}

export async function updatePlayerSocketId(playerId: string, socketId: string): Promise<void> {
  await supabaseAdmin.from("players").update({ socket_id: socketId, connected: true }).eq("id", playerId);
}

export async function setPlayerDisconnected(socketId: string): Promise<void> {
  await supabaseAdmin.from("players").update({ connected: false, socket_id: null }).eq("socket_id", socketId);
}
