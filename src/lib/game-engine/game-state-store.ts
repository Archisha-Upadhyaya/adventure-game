// In-memory game state for data that doesn't fit the DB schema
// Player positions, boss HP, boss defeated status, etc.

interface PlayerPosition {
  regionId: string;
}

interface RoomGameState {
  bossHp: number;
  bossMaxHp: number;
  bossDefeated: boolean;
  treasureFound: boolean;
  playerPositions: Map<string, PlayerPosition>; // playerId -> position
  teleportCounts: Map<string, number>; // playerId -> mage teleports used
  teleportLastUsedRound: Map<string, number>; // playerId -> round when teleport was last used
  // Armed one-shot item effects, e.g. "free_move" from Shadowfang. playerId -> effects.
  pendingItemEffects: Map<string, Set<string>>;
  // Whose turn it is right now (turn-based play, both modes). null until game start.
  currentTurnPlayerId: string | null;
  round: number;
  oldLadyHintRounds: Map<string, number>;
  // Crafting ore mined from Plateau regions; consumed by Forge.
  playerOre: Map<string, number>;
}

const roomStates = new Map<string, RoomGameState>();

export function initRoomState(roomId: string, bossHp: number): void {
  roomStates.set(roomId, {
    bossHp,
    bossMaxHp: bossHp,
    bossDefeated: false,
    treasureFound: false,
    playerPositions: new Map(),
    teleportCounts: new Map(),
    teleportLastUsedRound: new Map(),
    pendingItemEffects: new Map(),
    currentTurnPlayerId: null,
    round: 1,
    oldLadyHintRounds: new Map(),
    playerOre: new Map(),
  });
}

export function getCurrentTurn(roomId: string): string | null {
  return roomStates.get(roomId)?.currentTurnPlayerId ?? null;
}

export function setCurrentTurn(roomId: string, playerId: string | null): void {
  const state = roomStates.get(roomId);
  if (state) state.currentTurnPlayerId = playerId;
}

export function getRound(roomId: string): number {
  return roomStates.get(roomId)?.round ?? 1;
}

export function incrementRound(roomId: string): number {
  const state = roomStates.get(roomId);
  if (!state) return 1;
  state.round += 1;
  return state.round;
}

export function getOldLadyHintRound(roomId: string, playerId: string): number {
  return roomStates.get(roomId)?.oldLadyHintRounds.get(playerId) ?? -Infinity;
}

export function setOldLadyHintRound(roomId: string, playerId: string, round: number): void {
  roomStates.get(roomId)?.oldLadyHintRounds.set(playerId, round);
}

/** Arm a one-shot item effect (e.g. "free_move") for a player. */
export function armItemEffect(roomId: string, playerId: string, effect: string): void {
  const state = roomStates.get(roomId);
  if (!state) return;
  if (!state.pendingItemEffects.has(playerId)) state.pendingItemEffects.set(playerId, new Set());
  state.pendingItemEffects.get(playerId)!.add(effect);
}

export function hasItemEffect(roomId: string, playerId: string, effect: string): boolean {
  return roomStates.get(roomId)?.pendingItemEffects.get(playerId)?.has(effect) ?? false;
}

/** Consume an armed effect; returns true if it was present (and is now cleared). */
export function consumeItemEffect(roomId: string, playerId: string, effect: string): boolean {
  const set = roomStates.get(roomId)?.pendingItemEffects.get(playerId);
  if (!set || !set.has(effect)) return false;
  set.delete(effect);
  return true;
}

// Tracks once-per-game abilities, keyed by `${playerId}:${ability}`.
const usedAbilities = new Map<string, Set<string>>();

export function isAbilityUsed(roomId: string, playerId: string, ability: string): boolean {
  return usedAbilities.get(roomId)?.has(`${playerId}:${ability}`) ?? false;
}

export function markAbilityUsed(roomId: string, playerId: string, ability: string): void {
  if (!usedAbilities.has(roomId)) usedAbilities.set(roomId, new Set());
  usedAbilities.get(roomId)!.add(`${playerId}:${ability}`);
}

export function getTeleportCount(roomId: string, playerId: string): number {
  return roomStates.get(roomId)?.teleportCounts.get(playerId) ?? 0;
}

/* --- Move snapshots (Mage Rewind) ------------------------------------ */

export interface MoveSnapshot {
  hp: number;
  ap: number;
  region_id: string;
  inventory: string[];
  hidden_items: any[];
  quest_states?: any[];
  wasTeleport: boolean;
}

const moveSnapshots = new Map<string, MoveSnapshot>(); // `${roomId}:${playerId}` -> last pre-move state

export function saveMoveSnapshot(roomId: string, playerId: string, snap: MoveSnapshot): void {
  moveSnapshots.set(`${roomId}:${playerId}`, snap);
}

export function popMoveSnapshot(roomId: string, playerId: string): MoveSnapshot | null {
  const key = `${roomId}:${playerId}`;
  const snap = moveSnapshots.get(key) ?? null;
  moveSnapshots.delete(key);
  return snap;
}

/* --- Generic ability-use counters (e.g. Navigator divination, max 2) - */

const abilityUseCounts = new Map<string, number>(); // `${roomId}:${playerId}:${ability}` -> count

export function getAbilityUseCount(roomId: string, playerId: string, ability: string): number {
  return abilityUseCounts.get(`${roomId}:${playerId}:${ability}`) ?? 0;
}

export function incrementAbilityUseCount(roomId: string, playerId: string, ability: string): number {
  const key = `${roomId}:${playerId}:${ability}`;
  const next = (abilityUseCounts.get(key) ?? 0) + 1;
  abilityUseCounts.set(key, next);
  return next;
}

export function incrementTeleportCount(roomId: string, playerId: string): number {
  const state = roomStates.get(roomId);
  if (!state) return 0;
  const next = (state.teleportCounts.get(playerId) ?? 0) + 1;
  state.teleportCounts.set(playerId, next);
  return next;
}

/** Step the Mage's teleport counter back down (used when a move is rewound). */
export function decrementTeleportCount(roomId: string, playerId: string): number {
  const state = roomStates.get(roomId);
  if (!state) return 0;
  const next = Math.max(0, (state.teleportCounts.get(playerId) ?? 0) - 1);
  state.teleportCounts.set(playerId, next);
  return next;
}

/** Get the round when the Mage last teleported. Returns 0 if never used. */
export function getTeleportLastUsedRound(roomId: string, playerId: string): number {
  return roomStates.get(roomId)?.teleportLastUsedRound.get(playerId) ?? 0;
}

/** Record the round when the Mage used teleport. */
export function setTeleportLastUsedRound(roomId: string, playerId: string, round: number): void {
  roomStates.get(roomId)?.teleportLastUsedRound.set(playerId, round);
}

export function getRoomGameState(roomId: string): RoomGameState | null {
  return roomStates.get(roomId) || null;
}

export function setPlayerPosition(roomId: string, playerId: string, regionId: string): void {
  const state = roomStates.get(roomId);
  if (!state) return;
  state.playerPositions.set(playerId, { regionId });
}

export function getPlayerPosition(roomId: string, playerId: string): string | null {
  const state = roomStates.get(roomId);
  if (!state) return null;
  return state.playerPositions.get(playerId)?.regionId || null;
}

export function getBossHp(roomId: string): number {
  const state = roomStates.get(roomId);
  return state?.bossHp ?? 200;
}

export function setBossHp(roomId: string, hp: number): void {
  const state = roomStates.get(roomId);
  if (!state) return;
  state.bossHp = Math.max(0, hp);
  if (state.bossHp <= 0) state.bossDefeated = true;
}

export function isBossDefeated(roomId: string): boolean {
  return roomStates.get(roomId)?.bossDefeated ?? false;
}

export function setTreasureFound(roomId: string): void {
  const state = roomStates.get(roomId);
  if (!state) return;
  state.treasureFound = true;
}

export function isTreasureFound(roomId: string): boolean {
  return roomStates.get(roomId)?.treasureFound ?? false;
}

export function getPlayerOre(roomId: string, playerId: string): number {
  return roomStates.get(roomId)?.playerOre.get(playerId) ?? 0;
}

export function addPlayerOre(roomId: string, playerId: string, amount = 1): number {
  const state = roomStates.get(roomId);
  if (!state) return 0;
  const next = (state.playerOre.get(playerId) ?? 0) + amount;
  state.playerOre.set(playerId, next);
  return next;
}

export function consumePlayerOre(roomId: string, playerId: string): boolean {
  const state = roomStates.get(roomId);
  if (!state) return false;
  const current = state.playerOre.get(playerId) ?? 0;
  if (current <= 0) return false;
  state.playerOre.set(playerId, current - 1);
  return true;
}

export function removeRoomState(roomId: string): void {
  roomStates.delete(roomId);
}
