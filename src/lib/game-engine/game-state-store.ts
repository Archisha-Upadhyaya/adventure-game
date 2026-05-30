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
}

const roomStates = new Map<string, RoomGameState>();

export function initRoomState(roomId: string, bossHp: number): void {
  roomStates.set(roomId, {
    bossHp,
    bossMaxHp: bossHp,
    bossDefeated: false,
    treasureFound: false,
    playerPositions: new Map(),
  });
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

export function removeRoomState(roomId: string): void {
  roomStates.delete(roomId);
}
