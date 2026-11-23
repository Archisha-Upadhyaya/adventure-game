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
  // Boss battle state
  bossBattle: {
    active: boolean;           // battle has started
    votes: Set<string>;       // player IDs who accepted the battle
    phase: "idle" | "voting" | "hero_turn" | "boss_turn" | "finished";
    attackOrder: string[];     // player IDs in attack order
    currentAttackerIdx: number; // index in attackOrder for whose turn to attack
    heroDamageThisRound: number; // total damage heroes dealt this round
    bossAbilityUsed: string | null; // name of boss ability used this round
    round: number;            // current battle round
    abilityCooldowns: Map<string, Map<string, number>>; // playerId -> abilityId -> rounds remaining
    teamDamageBuff: { amount: number; roundsRemaining: number } | null; // Warrior Battle Cry
    heroShields: Map<string, number>; // playerId -> damage reduction percent (0-100)
    heroUntargetable: Set<string>; // player IDs untargetable by next boss attack
    heroCritGuaranteed: Set<string>; // player IDs with guaranteed crit on next attack
    deadHeroesRevivedThisBattle: Set<string>; // player IDs already revived this battle
    heroDefendedThisRound: Set<string>; // player IDs who chose defend this round
    heroActionsThisRound: Map<string, string>; // playerId -> action taken ("attack"|"defend"|"ability"|"item")
    // Weapon/item battle tracking
    heroFirstAttackUsed: Set<string>; // player IDs who used their first attack (Hunter's Bow)
    heroItemsUsedThisBattle: Map<string, Set<string>>; // playerId -> set of itemIds used this battle
    heroCompassUsedRound: Map<string, number>; // playerId -> round when compass was last used
    heroEvadeUsed: Set<string>; // player IDs who used shadowfang evade
    heroDivineAmuletUsed: Set<string>; // player IDs who used divine_amulet heal
    heroArcaneStaffBuff: Set<string>; // player IDs with arcane_staff +1 damage buff active
    heroSkippedTurn: Set<string>; // player IDs who were skipped due to 0HP (grace period)
  };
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
    bossBattle: {
      active: false,
      votes: new Set(),
      phase: "idle",
      attackOrder: [],
      currentAttackerIdx: 0,
      heroDamageThisRound: 0,
      bossAbilityUsed: null,
      round: 1,
      abilityCooldowns: new Map(),
      teamDamageBuff: null,
      heroShields: new Map(),
      heroUntargetable: new Set(),
      heroCritGuaranteed: new Set(),
      deadHeroesRevivedThisBattle: new Set(),
      heroDefendedThisRound: new Set(),
      heroActionsThisRound: new Map(),
      heroFirstAttackUsed: new Set(),
      heroItemsUsedThisBattle: new Map(),
      heroCompassUsedRound: new Map(),
      heroEvadeUsed: new Set(),
      heroDivineAmuletUsed: new Set(),
      heroArcaneStaffBuff: new Set(),
      heroSkippedTurn: new Set(),
    },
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

export function getBossMaxHp(roomId: string): number {
  const state = roomStates.get(roomId);
  return state?.bossMaxHp ?? 200;
}

export function setBossMaxHp(roomId: string, maxHp: number): void {
  const state = roomStates.get(roomId);
  if (!state) return;
  state.bossMaxHp = maxHp;
  state.bossHp = maxHp;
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

/* --- Boss Battle State ------------------------------------------------ */

export function getBossBattle(roomId: string): RoomGameState["bossBattle"] | null {
  return roomStates.get(roomId)?.bossBattle ?? null;
}

export function startBossBattleVoting(roomId: string, playerIds: string[]): void {
  const state = roomStates.get(roomId);
  if (!state) return;
  state.bossBattle = {
    active: true,
    votes: new Set(),
    phase: "voting",
    attackOrder: [...playerIds],
    currentAttackerIdx: 0,
    heroDamageThisRound: 0,
    bossAbilityUsed: null,
    round: 1,
    abilityCooldowns: new Map(),
    teamDamageBuff: null,
    heroShields: new Map(),
    heroUntargetable: new Set(),
    heroCritGuaranteed: new Set(),
    deadHeroesRevivedThisBattle: new Set(),
    heroDefendedThisRound: new Set(),
    heroActionsThisRound: new Map(),
    heroFirstAttackUsed: new Set(),
    heroItemsUsedThisBattle: new Map(),
    heroCompassUsedRound: new Map(),
    heroEvadeUsed: new Set(),
    heroDivineAmuletUsed: new Set(),
    heroArcaneStaffBuff: new Set(),
    heroSkippedTurn: new Set(),
  };
}

export function voteBossBattle(roomId: string, playerId: string): boolean {
  const state = roomStates.get(roomId);
  if (!state || state.bossBattle.phase !== "voting") return false;
  state.bossBattle.votes.add(playerId);
  return true;
}

export function allVoted(roomId: string, totalPlayers: number): boolean {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return false;
  return bb.votes.size >= totalPlayers;
}

export function setBossBattlePhase(roomId: string, phase: RoomGameState["bossBattle"]["phase"]): void {
  const state = roomStates.get(roomId);
  if (state) state.bossBattle.phase = phase;
}

export function advanceBossAttacker(roomId: string): string | null {
  const state = roomStates.get(roomId);
  if (!state) return null;
  const bb = state.bossBattle;
  bb.currentAttackerIdx = (bb.currentAttackerIdx + 1) % bb.attackOrder.length;
  return bb.attackOrder[bb.currentAttackerIdx];
}

export function getCurrentBossAttacker(roomId: string): string | null {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb || bb.attackOrder.length === 0) return null;
  return bb.attackOrder[bb.currentAttackerIdx] ?? null;
}

export function resetBossBattleState(roomId: string): void {
  const state = roomStates.get(roomId);
  if (!state) return;
  state.bossBattle = {
    active: false,
    votes: new Set(),
    phase: "idle",
    attackOrder: [],
    currentAttackerIdx: 0,
    heroDamageThisRound: 0,
    bossAbilityUsed: null,
    round: 1,
    abilityCooldowns: new Map(),
    teamDamageBuff: null,
    heroShields: new Map(),
    heroUntargetable: new Set(),
    heroCritGuaranteed: new Set(),
    deadHeroesRevivedThisBattle: new Set(),
    heroDefendedThisRound: new Set(),
    heroActionsThisRound: new Map(),
    heroFirstAttackUsed: new Set(),
    heroItemsUsedThisBattle: new Map(),
    heroCompassUsedRound: new Map(),
    heroEvadeUsed: new Set(),
    heroDivineAmuletUsed: new Set(),
    heroArcaneStaffBuff: new Set(),
    heroSkippedTurn: new Set(),
  };
}

// ─── Boss Battle Ability Helpers ─────────────────────────────────────────────

export function getAbilityCooldown(roomId: string, playerId: string, abilityId: string): number {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return 0;
  return bb.abilityCooldowns.get(playerId)?.get(abilityId) ?? 0;
}

export function setAbilityCooldown(roomId: string, playerId: string, abilityId: string, rounds: number): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  if (!bb.abilityCooldowns.has(playerId)) {
    bb.abilityCooldowns.set(playerId, new Map());
  }
  bb.abilityCooldowns.get(playerId)!.set(abilityId, rounds);
}

export function decrementAllCooldowns(roomId: string): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  for (const [, playerMap] of bb.abilityCooldowns) {
    for (const [abilityId, remaining] of playerMap) {
      if (remaining > 0) {
        playerMap.set(abilityId, remaining - 1);
      }
    }
  }
}

export function setTeamDamageBuff(roomId: string, amount: number, rounds: number): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  bb.teamDamageBuff = { amount, roundsRemaining: rounds };
}

export function getTeamDamageBuff(roomId: string): { amount: number; roundsRemaining: number } | null {
  return roomStates.get(roomId)?.bossBattle.teamDamageBuff ?? null;
}

export function tickTeamDamageBuff(roomId: string): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb || !bb.teamDamageBuff) return;
  bb.teamDamageBuff.roundsRemaining -= 1;
  if (bb.teamDamageBuff.roundsRemaining <= 0) {
    bb.teamDamageBuff = null;
  }
}

export function setHeroShield(roomId: string, playerId: string, reductionPercent: number): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  bb.heroShields.set(playerId, reductionPercent);
}

export function getHeroShield(roomId: string, playerId: string): number {
  return roomStates.get(roomId)?.bossBattle.heroShields.get(playerId) ?? 0;
}

export function clearHeroShield(roomId: string, playerId: string): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  bb.heroShields.delete(playerId);
}

export function markHeroUntargetable(roomId: string, playerId: string): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  bb.heroUntargetable.add(playerId);
}

export function isHeroUntargetable(roomId: string, playerId: string): boolean {
  return roomStates.get(roomId)?.bossBattle.heroUntargetable.has(playerId) ?? false;
}

export function clearUntargetables(roomId: string): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  bb.heroUntargetable.clear();
}

export function markHeroCritGuaranteed(roomId: string, playerId: string): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  bb.heroCritGuaranteed.add(playerId);
}

export function isHeroCritGuaranteed(roomId: string, playerId: string): boolean {
  return roomStates.get(roomId)?.bossBattle.heroCritGuaranteed.has(playerId) ?? false;
}

export function clearHeroCrits(roomId: string): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  bb.heroCritGuaranteed.clear();
}

export function markRevivedThisBattle(roomId: string, playerId: string): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  bb.deadHeroesRevivedThisBattle.add(playerId);
}

export function wasRevivedThisBattle(roomId: string, playerId: string): boolean {
  return roomStates.get(roomId)?.bossBattle.deadHeroesRevivedThisBattle.has(playerId) ?? false;
}

export function setHeroDefended(roomId: string, playerId: string, defended: boolean): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  if (defended) {
    bb.heroDefendedThisRound.add(playerId);
  } else {
    bb.heroDefendedThisRound.delete(playerId);
  }
}

export function didHeroDefend(roomId: string, playerId: string): boolean {
  return roomStates.get(roomId)?.bossBattle.heroDefendedThisRound.has(playerId) ?? false;
}

export function setHeroAction(roomId: string, playerId: string, action: string): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  bb.heroActionsThisRound.set(playerId, action);
}

export function clearHeroActions(roomId: string): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  bb.heroDefendedThisRound.clear();
  bb.heroActionsThisRound.clear();
}

export function incrementBattleRound(roomId: string): number {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return 1;
  bb.round += 1;
  return bb.round;
}

export function getBattleRound(roomId: string): number {
  return roomStates.get(roomId)?.bossBattle.round ?? 1;
}

// ─── Weapon / Item Battle Tracking ──────────────────────────────────────────

export function markFirstAttackUsed(roomId: string, playerId: string): void {
  roomStates.get(roomId)?.bossBattle.heroFirstAttackUsed.add(playerId);
}

export function isFirstAttackUsed(roomId: string, playerId: string): boolean {
  return roomStates.get(roomId)?.bossBattle.heroFirstAttackUsed.has(playerId) ?? false;
}

export function markItemUsedThisBattle(roomId: string, playerId: string, itemId: string): void {
  const bb = roomStates.get(roomId)?.bossBattle;
  if (!bb) return;
  if (!bb.heroItemsUsedThisBattle.has(playerId)) {
    bb.heroItemsUsedThisBattle.set(playerId, new Set());
  }
  bb.heroItemsUsedThisBattle.get(playerId)!.add(itemId);
}

export function wasItemUsedThisBattle(roomId: string, playerId: string, itemId: string): boolean {
  return roomStates.get(roomId)?.bossBattle.heroItemsUsedThisBattle.get(playerId)?.has(itemId) ?? false;
}

export function setCompassUsedRound(roomId: string, playerId: string, round: number): void {
  roomStates.get(roomId)?.bossBattle.heroCompassUsedRound.set(playerId, round);
}

export function getCompassUsedRound(roomId: string, playerId: string): number {
  return roomStates.get(roomId)?.bossBattle.heroCompassUsedRound.get(playerId) ?? 0;
}

export function markEvadeUsed(roomId: string, playerId: string): void {
  roomStates.get(roomId)?.bossBattle.heroEvadeUsed.add(playerId);
}

export function wasEvadeUsed(roomId: string, playerId: string): boolean {
  return roomStates.get(roomId)?.bossBattle.heroEvadeUsed.has(playerId) ?? false;
}

export function markDivineAmuletUsed(roomId: string, playerId: string): void {
  roomStates.get(roomId)?.bossBattle.heroDivineAmuletUsed.add(playerId);
}

export function wasDivineAmuletUsed(roomId: string, playerId: string): boolean {
  return roomStates.get(roomId)?.bossBattle.heroDivineAmuletUsed.has(playerId) ?? false;
}

export function setArcaneStaffBuff(roomId: string, playerId: string): void {
  roomStates.get(roomId)?.bossBattle.heroArcaneStaffBuff.add(playerId);
}

export function hasArcaneStaffBuff(roomId: string, playerId: string): boolean {
  return roomStates.get(roomId)?.bossBattle.heroArcaneStaffBuff.has(playerId) ?? false;
}

export function clearArcaneStaffBuff(roomId: string, playerId: string): void {
  roomStates.get(roomId)?.bossBattle.heroArcaneStaffBuff.delete(playerId);
}

export function markSkippedTurn(roomId: string, playerId: string): void {
  roomStates.get(roomId)?.bossBattle.heroSkippedTurn.add(playerId);
}

export function wasSkippedTurn(roomId: string, playerId: string): boolean {
  return roomStates.get(roomId)?.bossBattle.heroSkippedTurn.has(playerId) ?? false;
}

export function clearSkippedTurn(roomId: string, playerId: string): void {
  roomStates.get(roomId)?.bossBattle.heroSkippedTurn.delete(playerId);
}
