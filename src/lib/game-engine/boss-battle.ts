/**
 * Boss Battle System
 *
 * - Battle can only start when ALL living heroes are in the boss region
 * - Once voting starts, players cannot leave the boss region
 * - Every living hero must accept for the battle to begin
 * - No dice rolls — damage is stat-based with role modifiers
 * - Each hero attacks once per round, then the boss counter-attacks
 * - Heroes choose: Attack, Defend, or Use Class Ability
 * - Battle ends when either side's total HP reaches 0
 *
 * Hero Abilities (boss battle only):
 *   Warrior  - Battle Cry: team +2 damage for 2 rounds (3 round CD)
 *   Mage     - Arcane Burst: deal 15 damage (2 round CD)
 *   Healer   - Greater Heal: restore 20 HP to any ally (no CD);
 *              passive: Revive Ally (once per battle, if an ally is dead)
 *   Navigator - Protective Guidance: ally takes 50% reduced damage until their next turn (2 round CD)
 *   Hunter   - Precise Shot: ignore all boss defense (2 round CD)
 *   Rogue    - Shadow Veil: become untargetable by next boss attack OR gain guaranteed crit (3 round CD)
 */

import type { Player, RoleId, ItemId } from "@/types/game";
import { getRoleBaseDamage, getItemBonusDamage, getActualMaxHp, getBattleWeaponBonus } from "@/data/game-rules";
import { ITEMS } from "@/data/game-rules";
import {
  getPlayer,
  getWorldEntity,
  addRoomEvent,
  updatePlayer,
  getRoomPlayers,
} from "./room-service";
import {
  getPlayerPosition,
  getBossHp,
  setBossHp,
  getBossMaxHp,
  isBossDefeated,
  getBossBattle,
  startBossBattleVoting,
  voteBossBattle,
  allVoted,
  setBossBattlePhase,
  advanceBossAttacker,
  getCurrentBossAttacker,
  resetBossBattleState,
  getAbilityCooldown,
  setAbilityCooldown,
  decrementAllCooldowns,
  setTeamDamageBuff,
  getTeamDamageBuff,
  tickTeamDamageBuff,
  setHeroShield,
  getHeroShield,
  clearHeroShield,
  markHeroUntargetable,
  isHeroUntargetable,
  clearUntargetables,
  markHeroCritGuaranteed,
  isHeroCritGuaranteed,
  clearHeroCrits,
  markRevivedThisBattle,
  wasRevivedThisBattle,
  setHeroDefended,
  didHeroDefend,
  setHeroAction,
  clearHeroActions,
  incrementBattleRound,
  getBattleRound,
  markFirstAttackUsed,
  isFirstAttackUsed,
  markItemUsedThisBattle,
  wasItemUsedThisBattle,
  setCompassUsedRound,
  getCompassUsedRound,
  markEvadeUsed,
  wasEvadeUsed,
  markDivineAmuletUsed,
  wasDivineAmuletUsed,
  setArcaneStaffBuff,
  hasArcaneStaffBuff,
  clearArcaneStaffBuff,
  markSkippedTurn,
  wasSkippedTurn,
  clearSkippedTurn,
} from "./game-state-store";
import regionsData from "@/data/regions.json";

// ─── Hero Ability Definitions ───────────────────────────────────────────────

export interface HeroAbility {
  id: string;
  name: string;
  description: string;
  cooldownRounds: number;
  /** If true, the ability can only be used when a condition is met */
  requiresDeadAlly?: boolean;
  /** For Rogue's choice-based ability */
  hasChoice?: boolean;
}

export const HERO_ABILITIES: Record<RoleId, HeroAbility> = {
  WARRIOR: {
    id: "battle_cry",
    name: "Battle Cry",
    description: "Entire team gains +2 damage for next 2 rounds",
    cooldownRounds: 3,
  },
  MAGE: {
    id: "arcane_burst",
    name: "Arcane Burst",
    description: "Deal 15 damage to the boss",
    cooldownRounds: 2,
  },
  HEALER: {
    id: "greater_heal",
    name: "Greater Heal",
    description: "Restore 20 HP to any ally",
    cooldownRounds: 0, // no cooldown
  },
  NAVIGATOR: {
    id: "protective_guidance",
    name: "Protective Guidance",
    description: "Select one ally — ally receives 50% reduced damage until their next turn",
    cooldownRounds: 2,
  },
  HUNTER: {
    id: "precise_shot",
    name: "Precise Shot",
    description: "Ignore all boss defense — cannot be reduced by shields or armor",
    cooldownRounds: 2,
  },
  ROGUE: {
    id: "shadow_veil",
    name: "Shadow Veil",
    description: "Become untargetable by next boss attack OR gain guaranteed critical strike",
    cooldownRounds: 3,
    hasChoice: true,
  },
};

// Healer passive (used internally, not a player-facing ability button)
export const HEALER_REVIVE_ABILITY: HeroAbility = {
  id: "revive_ally",
  name: "Revive Ally",
  description: "Revive a dead ally with 20 HP (once per battle)",
  cooldownRounds: 0,
  requiresDeadAlly: true,
};

// ─── Boss Abilities ─────────────────────────────────────────────────────────

interface BossAbility {
  name: string;
  damageMultiplier: number;
  description: string;
  healAmount?: number;
  targetAll?: boolean;
}

const BOSS_ABILITIES: BossAbility[] = [
  {
    name: "Fire Breath",
    damageMultiplier: 1.2,
    description: "The dragon breathes scorching flames!",
    targetAll: true,
  },
  {
    name: "Shadow Claw",
    damageMultiplier: 1.5,
    description: "Dark claws rend through defenses!",
  },
  {
    name: "Tail Swipe",
    damageMultiplier: 1.0,
    description: "A devastating tail strike!",
    targetAll: true,
  },
  {
    name: "Dark Miasma",
    damageMultiplier: 0.8,
    description: "A cloud of darkness seeps into your wounds.",
    healAmount: 15,
  },
  {
    name: "Crushing Stomp",
    damageMultiplier: 1.8,
    description: "The ground shakes beneath you!",
  },
  {
    name: "Roar of Ruin",
    damageMultiplier: 0.6,
    description: "A deafening roar weakens your resolve.",
    targetAll: true,
  },
];

function pickBossAbility(): BossAbility {
  return BOSS_ABILITIES[Math.floor(Math.random() * BOSS_ABILITIES.length)];
}

// ─── Boss Base Stats ────────────────────────────────────────────────────────

const BOSS_BASE_ATTACK = 25;
const BOSS_BASE_DEFENSE = 10;

// ─── Region Helpers ─────────────────────────────────────────────────────────

function getRegionName(regionId: string): string {
  const r = (regionsData.regions as any[]).find((x) => x.id === regionId);
  return r?.name || `Region ${regionId}`;
}

// ─── Cooldown Helpers ───────────────────────────────────────────────────────

/** Check if a player can use their class ability right now. */
export function canUseAbility(roomId: string, playerId: string, role: RoleId): boolean {
  const bb = getBossBattle(roomId);
  if (!bb || bb.phase !== "hero_turn") return false;
  const currentAttacker = getCurrentBossAttacker(roomId);
  if (currentAttacker !== playerId) return false;

  const ability = HERO_ABILITIES[role];
  if (!ability) return false;

  const cd = getAbilityCooldown(roomId, playerId, ability.id);
  if (cd > 0) return false;

  return true;
}

/** Check if the Healer can revive anyone. */
export async function canReviveAlly(roomId: string, playerId: string): Promise<boolean> {
  const bb = getBossBattle(roomId);
  if (!bb || bb.phase !== "hero_turn") return false;
  const currentAttacker = getCurrentBossAttacker(roomId);
  if (currentAttacker !== playerId) return false;
  if (wasRevivedThisBattle(roomId, playerId)) return false;

  const cd = getAbilityCooldown(roomId, playerId, HEALER_REVIVE_ABILITY.id);
  if (cd > 0) return false;

  // Must have at least one dead ally
  const players = await getRoomPlayers(roomId);
  const hasDeadAlly = players.some((p) => p.hp <= 0 && p.id !== playerId);
  return hasDeadAlly;
}

/** Check if the Healer can use Greater Heal. */
export async function canGreaterHeal(roomId: string, playerId: string): Promise<boolean> {
  const bb = getBossBattle(roomId);
  if (!bb || bb.phase !== "hero_turn") return false;
  const currentAttacker = getCurrentBossAttacker(roomId);
  if (currentAttacker !== playerId) return false;

  const cd = getAbilityCooldown(roomId, playerId, HERO_ABILITIES.HEALER.id);
  if (cd > 0) return false;

  // Must have at least one living ally with less than max HP
  const players = await getRoomPlayers(roomId);
  return players.some((p) => p.hp > 0 && p.id !== playerId && p.hp < getActualMaxHp(p));
}

/** Check if the Rogue can use Shadow Veil. */
export function canUseShadowVeil(roomId: string, playerId: string): boolean {
  const bb = getBossBattle(roomId);
  if (!bb || bb.phase !== "hero_turn") return false;
  const currentAttacker = getCurrentBossAttacker(roomId);
  if (currentAttacker !== playerId) return false;

  const cd = getAbilityCooldown(roomId, playerId, HERO_ABILITIES.ROGUE.id);
  return cd <= 0;
}

/** Get cooldown remaining for a player's ability. */
export function getAbilityCooldownRemaining(roomId: string, playerId: string, role: RoleId): number {
  const ability = HERO_ABILITIES[role];
  if (!ability) return 0;
  return getAbilityCooldown(roomId, playerId, ability.id);
}

// ─── Public API ─────────────────────────────────────────────────────────────

/** Check if all living players are in the boss region. */
export async function areAllHeroesInBossRegion(roomId: string): Promise<boolean> {
  const worldEntity = await getWorldEntity(roomId);
  if (!worldEntity) return false;
  const bossRegion = worldEntity.boss_region;
  if (!bossRegion) return false;

  const players = await getRoomPlayers(roomId);
  const living = players.filter((p) => p.hp > 0);
  if (living.length === 0) return false;

  return living.every((p) => {
    const pos = getPlayerPosition(roomId, p.id);
    return pos === bossRegion;
  });
}

/** Start the voting phase. Returns true if voting was started. */
export async function initiateBossBattle(roomId: string): Promise<boolean> {
  if (isBossDefeated(roomId)) return false;
  const players = await getRoomPlayers(roomId);
  const living = players.filter((p) => p.hp > 0);
  if (living.length === 0) return false;

  const allThere = await areAllHeroesInBossRegion(roomId);
  if (!allThere) return false;

  startBossBattleVoting(roomId, living.map((p) => p.id));
  return true;
}

/** Player votes to accept the boss battle. */
export async function acceptBossBattle(
  roomId: string,
  playerId: string
): Promise<{ accepted: boolean; allReady: boolean; totalPlayers: number; votes: number }> {
  const bb = getBossBattle(roomId);
  if (!bb || bb.phase !== "voting") {
    return { accepted: false, allReady: false, totalPlayers: 0, votes: 0 };
  }

  const players = await getRoomPlayers(roomId);
  const livingCount = players.filter((p) => p.hp > 0).length;

  voteBossBattle(roomId, playerId);
  const updatedBb = getBossBattle(roomId)!;
  const ready = allVoted(roomId, livingCount);

  if (ready) {
    setBossBattlePhase(roomId, "hero_turn");
  }

  return {
    accepted: true,
    allReady: ready,
    totalPlayers: livingCount,
    votes: updatedBb.votes.size,
  };
}

// ─── Hero Actions ───────────────────────────────────────────────────────────

type HeroAction = "attack" | "defend" | "ability" | "item" | "skip";

export interface HeroActionResult {
  success: boolean;
  action?: HeroAction;
  abilityUsed?: string;
  damage?: number;
  damageTarget?: "boss";
  bossHpRemaining?: number;
  playerHpRemaining?: number;
  targetPlayerHp?: number;
  targetPlayerId?: string;
  playerModifiers?: string[];
  message?: string;
  nextAttacker?: string | null;
  battleOver?: boolean;
  heroesWin?: boolean;
}

/** Hero performs a battle action: attack, defend, use ability, or use item. */
export async function heroBattleAction(
  roomId: string,
  playerId: string,
  action: HeroAction,
  abilityTargetId?: string,
  shadowVeilChoice?: "untargetable" | "crit"
): Promise<HeroActionResult> {
  const bb = getBossBattle(roomId);
  if (!bb || bb.phase !== "hero_turn") {
    return { success: false, message: "Not in hero turn phase" };
  }

  const currentAttacker = getCurrentBossAttacker(roomId);
  if (currentAttacker !== playerId) {
    return { success: false, message: "It's not your turn to attack" };
  }

  const player = await getPlayer(playerId);
  if (!player || !player.role) {
    return { success: false, message: "Player not available" };
  }

  // 0HP grace period: skip turn for one round, then must surrender
  if (player.hp <= 0) {
    if (!wasSkippedTurn(roomId, playerId)) {
      // First time at 0HP: skip this turn (grace period)
      markSkippedTurn(roomId, playerId);
      setHeroAction(roomId, playerId, "skip");
      await addRoomEvent(roomId, playerId, "BOSS_BATTLE",
        `${player.username} is incapacitated and skips their turn...`,
        "A healer may still revive them!");

      // Advance to next attacker
      const nextId = advanceBossAttacker(roomId);
      const updatedBb = getBossBattle(roomId)!;
      if (updatedBb.currentAttackerIdx === 0) {
        setBossBattlePhase(roomId, "boss_turn");
        return { success: true, action: "skip", damage: 0, bossHpRemaining: getBossHp(roomId), playerHpRemaining: 0, playerModifiers: [], message: `${player.username} is incapacitated`, nextAttacker: null };
      }
      return { success: true, action: "skip", damage: 0, bossHpRemaining: getBossHp(roomId), playerHpRemaining: 0, playerModifiers: [], message: `${player.username} is incapacitated`, nextAttacker: nextId };
    } else {
      // Already skipped once: must surrender to proceed
      return { success: false, message: "You are incapacitated! You must surrender to proceed." };
    }
  }

  const bossHp = getBossHp(roomId);
  const playerModifiers: string[] = [];
  let damage = 0;
  let abilityUsed: string | undefined;

  if (action === "attack") {
    const result = await performAttack(roomId, player, bossHp, playerModifiers);
    damage = result.damage;
    setHeroAction(roomId, playerId, "attack");
  } else if (action === "defend") {
    setHeroDefended(roomId, playerId, true);
    setHeroAction(roomId, playerId, "defend");
    playerModifiers.push("Defending");
    await addRoomEvent(roomId, playerId, "BOSS_BATTLE", `${player.username} takes a defensive stance`, null);
  } else if (action === "ability") {
    const result = await performAbility(roomId, player, bossHp, abilityTargetId, shadowVeilChoice, playerModifiers);
    damage = result.damage ?? 0;
    abilityUsed = result.abilityUsed;
    setHeroAction(roomId, playerId, "ability");

    // If the ability was Shadow Veil choice, record the choice
    if (player.role === "ROGUE" && shadowVeilChoice) {
      if (shadowVeilChoice === "untargetable") {
        markHeroUntargetable(roomId, playerId);
      } else {
        markHeroCritGuaranteed(roomId, playerId);
      }
    }

    // Check if boss died from ability
    if (result.bossDied) {
      return {
        success: true,
        action: "ability",
        abilityUsed,
        damage,
        damageTarget: "boss",
        bossHpRemaining: 0,
        playerHpRemaining: player.hp,
        playerModifiers,
        message: result.message,
        battleOver: true,
        heroesWin: true,
      };
    }

    // Return early for heal/revive (no next attacker logic needed here)
    if (result.targetPlayerId) {
      return {
        success: true,
        action: "ability",
        abilityUsed,
        damage: 0,
        targetPlayerId: result.targetPlayerId,
        targetPlayerHp: result.targetPlayerHp,
        playerHpRemaining: player.hp,
        playerModifiers,
        message: result.message,
        nextAttacker: result.nextAttacker,
      };
    }
  }

  const newBossHp = getBossHp(roomId);

  // Check if boss is dead
  if (newBossHp <= 0 && action !== "ability") {
    setBossBattlePhase(roomId, "finished");
    await addRoomEvent(roomId, null, "BOSS_BATTLE", "The heroes have defeated the boss!", null);
    return {
      success: true,
      action,
      abilityUsed,
      damage,
      damageTarget: "boss",
      bossHpRemaining: 0,
      playerHpRemaining: player.hp,
      playerModifiers,
      message: "The boss has been defeated!",
      battleOver: true,
      heroesWin: true,
    };
  }

  // Advance to next attacker
  const nextId = advanceBossAttacker(roomId);
  const updatedBb = getBossBattle(roomId)!;

  // If next attacker is back to index 0, all heroes have acted → boss turn
  if (updatedBb.currentAttackerIdx === 0) {
    setBossBattlePhase(roomId, "boss_turn");
    return {
      success: true,
      action,
      abilityUsed,
      damage,
      damageTarget: "boss",
      bossHpRemaining: newBossHp,
      playerHpRemaining: player.hp,
      playerModifiers,
      nextAttacker: null,
    };
  }

  return {
    success: true,
    action,
    abilityUsed,
    damage,
    damageTarget: "boss",
    bossHpRemaining: newBossHp,
    playerHpRemaining: player.hp,
    playerModifiers,
    nextAttacker: nextId,
  };
}

// ─── Attack Logic ───────────────────────────────────────────────────────────

async function performAttack(
  roomId: string,
  player: Player,
  bossHp: number,
  playerModifiers: string[]
): Promise<{ damage: number }> {
  const baseDmg = getRoleBaseDamage(player.role!) + (player.base_damage_bonus ?? 0);
  const itemDmg = getItemBonusDamage(player.role!, player.inventory as any);

  // Weapon battle passives (titan_blade, hunters_bow first attack)
  const firstAttack = !isFirstAttackUsed(roomId, player.id);
  const weaponBonus = getBattleWeaponBonus(player.role!, player.inventory as any, firstAttack);
  if (weaponBonus > 0) {
    playerModifiers.push(`Weapon: +${weaponBonus}`);
  }
  if (firstAttack && (player.inventory as any[]).includes("hunters_bow")) {
    markFirstAttackUsed(roomId, player.id);
  }

  // Arcane Staff buff (+1 damage on next attack, consumed on use)
  const arcaneBuff = hasArcaneStaffBuff(roomId, player.id);
  if (arcaneBuff) {
    clearArcaneStaffBuff(roomId, player.id);
    playerModifiers.push("Arcane Staff +1");
  }

  // Team buff from Battle Cry
  const buff = getTeamDamageBuff(roomId);
  const teamBonus = buff ? buff.amount : 0;

  // Variance: 80-100%
  const variance = 0.8 + Math.random() * 0.2;
  let damage = Math.max(1, Math.floor((baseDmg + itemDmg + weaponBonus + (arcaneBuff ? 1 : 0) + teamBonus) * variance));

  // Guaranteed critical from Rogue's Shadow Veil
  if (player.role === "ROGUE" && isHeroCritGuaranteed(roomId, player.id)) {
    damage = Math.floor(damage * 1.5);
    playerModifiers.push("Critical Strike!");
    clearHeroCrits(roomId);
  }

  const newBossHp = Math.max(0, bossHp - damage);
  setBossHp(roomId, newBossHp);
  playerModifiers.push(`Attack: ${damage}`);

  await addRoomEvent(
    roomId,
    player.id,
    "BOSS_BATTLE",
    `${player.username} attacked the boss for ${damage} damage`,
    `Boss HP: ${newBossHp}`
  );

  return { damage };
}

// ─── Ability Logic ──────────────────────────────────────────────────────────

interface AbilityResult {
  damage?: number;
  abilityUsed?: string;
  bossDied?: boolean;
  targetPlayerId?: string;
  targetPlayerHp?: number;
  nextAttacker?: string | null;
  message?: string;
}

async function performAbility(
  roomId: string,
  player: Player,
  bossHp: number,
  targetPlayerId?: string,
  shadowVeilChoice?: "untargetable" | "crit",
  playerModifiers?: string[]
): Promise<AbilityResult> {
  const role = player.role!;
  const ability = HERO_ABILITIES[role];
  if (!ability) return { message: "No ability available" };

  // Set cooldown (if not zero)
  if (ability.cooldownRounds > 0) {
    setAbilityCooldown(roomId, player.id, ability.id, ability.cooldownRounds + 1);
  }

  switch (role) {
    case "WARRIOR":
      return performBattleCry(roomId, player, playerModifiers!);
    case "MAGE":
      return performArcaneBurst(roomId, player, bossHp, playerModifiers!);
    case "HEALER":
      return performGreaterHeal(roomId, player, targetPlayerId, playerModifiers!);
    case "NAVIGATOR":
      return performProtectiveGuidance(roomId, player, targetPlayerId, playerModifiers!);
    case "HUNTER":
      return performPreciseShot(roomId, player, bossHp, playerModifiers!);
    case "ROGUE":
      return performShadowVeil(roomId, player, bossHp, shadowVeilChoice, playerModifiers!);
    default:
      return { message: "Unknown role" };
  }
}

async function performBattleCry(
  roomId: string,
  player: Player,
  playerModifiers: string[]
): Promise<AbilityResult> {
  setTeamDamageBuff(roomId, 2, 2);
  playerModifiers.push("Battle Cry: +2 team damage for 2 rounds");

  await addRoomEvent(
    roomId,
    player.id,
    "BOSS_BATTLE",
    `${player.username} uses Battle Cry! The team gains +2 damage for 2 rounds!`,
    null
  );

  return { message: `${player.username} uses Battle Cry! Team +2 damage for 2 rounds!` };
}

async function performArcaneBurst(
  roomId: string,
  player: Player,
  bossHp: number,
  playerModifiers: string[]
): Promise<AbilityResult> {
  let damage = 15;
  // Arcane Staff: +5 for Mage, +1 for others
  if ((player.inventory as any[]).includes("arcane_staff")) {
    const staffBonus = player.role === "MAGE" ? 5 : 1;
    damage += staffBonus;
    playerModifiers.push(`Arcane Staff +${staffBonus}`);
  }
  const newBossHp = Math.max(0, bossHp - damage);
  setBossHp(roomId, newBossHp);
  playerModifiers.push(`Arcane Burst: ${damage}`);

  await addRoomEvent(
    roomId,
    player.id,
    "BOSS_BATTLE",
    `${player.username} uses Arcane Burst! ${damage} damage to the boss!`,
    `Boss HP: ${newBossHp}`
  );

  if (newBossHp <= 0) {
    return { damage, bossDied: true, message: `${player.username} uses Arcane Burst for ${damage}! The boss falls!` };
  }

  return { damage, message: `${player.username} uses Arcane Burst for ${damage}!` };
}

async function performGreaterHeal(
  roomId: string,
  player: Player,
  targetPlayerId: string | undefined,
  playerModifiers: string[]
): Promise<AbilityResult> {
  if (!targetPlayerId) return { message: "No target selected for Greater Heal" };

  const target = await getPlayer(targetPlayerId);
  if (!target) return { message: "Invalid target" };

  let healAmount = 20;
  // Divine Amulet: +10 healing for Healer
  if ((player.inventory as any[]).includes("divine_amulet") && player.role === "HEALER") {
    healAmount += 10;
    playerModifiers.push("Divine Amulet +10");
  }
  const maxHp = getActualMaxHp(target);
  const newHp = Math.min(maxHp, target.hp + healAmount);
  const actualHeal = newHp - target.hp;

  if (actualHeal <= 0) {
    return { message: `${target.username} is already at full health!` };
  }

  await updatePlayer(targetPlayerId, { hp: newHp });
  playerModifiers.push(`Greater Heal: +${actualHeal} HP to ${target.username}`);

  await addRoomEvent(
    roomId,
    player.id,
    "BOSS_BATTLE",
    `${player.username} uses Greater Heal on ${target.username}! Restored ${actualHeal} HP!`,
    `${target.username} HP: ${newHp}`
  );

  return {
    targetPlayerId,
    targetPlayerHp: newHp,
    message: `${player.username} heals ${target.username} for ${actualHeal} HP!`,
  };
}

async function performProtectiveGuidance(
  roomId: string,
  player: Player,
  targetPlayerId: string | undefined,
  playerModifiers: string[]
): Promise<AbilityResult> {
  if (!targetPlayerId) return { message: "No target selected for Protective Guidance" };

  const target = await getPlayer(targetPlayerId);
  if (!target) return { message: "Invalid target" };

  setHeroShield(roomId, targetPlayerId, 50);
  playerModifiers.push(`Protective Guidance: ${target.username} takes 50% reduced damage`);

  await addRoomEvent(
    roomId,
    player.id,
    "BOSS_BATTLE",
    `${player.username} uses Protective Guidance on ${target.username}! They take 50% reduced damage until their next turn!`,
    null
  );

  return {
    targetPlayerId,
    message: `${player.username} protects ${target.username} — 50% damage reduction until their next turn!`,
  };
}

async function performPreciseShot(
  roomId: string,
  player: Player,
  bossHp: number,
  playerModifiers: string[]
): Promise<AbilityResult> {
  // Precise Shot: full base damage ignoring boss defense
  const baseDmg = getRoleBaseDamage(player.role!) + (player.base_damage_bonus ?? 0);
  const itemDmg = getItemBonusDamage(player.role!, player.inventory as any);

  // Weapon battle passives
  const firstAttack = !isFirstAttackUsed(roomId, player.id);
  const weaponBonus = getBattleWeaponBonus(player.role!, player.inventory as any, firstAttack);
  if (weaponBonus > 0) {
    playerModifiers.push(`Weapon: +${weaponBonus}`);
  }
  if (firstAttack && (player.inventory as any[]).includes("hunters_bow")) {
    markFirstAttackUsed(roomId, player.id);
  }

  // Arcane Staff buff
  const arcaneBuff = hasArcaneStaffBuff(roomId, player.id);
  if (arcaneBuff) {
    clearArcaneStaffBuff(roomId, player.id);
    playerModifiers.push("Arcane Staff +1");
  }

  const buff = getTeamDamageBuff(roomId);
  const teamBonus = buff ? buff.amount : 0;

  const variance = 0.8 + Math.random() * 0.2;
  let damage = Math.max(1, Math.floor((baseDmg + itemDmg + weaponBonus + (arcaneBuff ? 1 : 0) + teamBonus) * variance));

  // Ignore boss defense: no reduction applied
  const newBossHp = Math.max(0, bossHp - damage);
  setBossHp(roomId, newBossHp);
  playerModifiers.push(`Precise Shot: ${damage} (ignores defense)`);

  await addRoomEvent(
    roomId,
    player.id,
    "BOSS_BATTLE",
    `${player.username} uses Precise Shot! ${damage} damage (ignores all defense)!`,
    `Boss HP: ${newBossHp}`
  );

  if (newBossHp <= 0) {
    return { damage, bossDied: true, message: `${player.username}'s Precise Shot defeats the boss!` };
  }

  return { damage, message: `${player.username} uses Precise Shot for ${damage}!` };
}

async function performShadowVeil(
  roomId: string,
  player: Player,
  bossHp: number,
  choice: "untargetable" | "crit" | undefined,
  playerModifiers: string[]
): Promise<AbilityResult> {
  if (!choice) {
    return { message: "You must choose: untargetable or critical strike" };
  }

  if (choice === "untargetable") {
    markHeroUntargetable(roomId, player.id);
    playerModifiers.push("Shadow Veil: untargetable by next boss attack");

    await addRoomEvent(
      roomId,
      player.id,
      "BOSS_BATTLE",
      `${player.username} uses Shadow Veil — vanishes from the boss's sight!`,
      null
    );

    return { message: `${player.username} becomes untargetable by the next boss attack!` };
  } else {
    markHeroCritGuaranteed(roomId, player.id);
    playerModifiers.push("Shadow Veil: guaranteed critical on next attack");

    await addRoomEvent(
      roomId,
      player.id,
      "BOSS_BATTLE",
      `${player.username} uses Shadow Veil — shadows empower the next strike!`,
      null
    );

    return { message: `${player.username}'s next attack will be a guaranteed critical!` };
  }
}

// ─── Healer Revive ──────────────────────────────────────────────────────────

export async function healerReviveAlly(
  roomId: string,
  healerId: string,
  deadPlayerId: string
): Promise<{ success: boolean; message: string; targetPlayerHp?: number }> {
  const bb = getBossBattle(roomId);
  if (!bb || bb.phase !== "hero_turn") {
    return { success: false, message: "Not in hero turn phase" };
  }

  const currentAttacker = getCurrentBossAttacker(roomId);
  if (currentAttacker !== healerId) {
    return { success: false, message: "It's not your turn" };
  }

  const healer = await getPlayer(healerId);
  if (!healer || healer.role !== "HEALER" || healer.hp <= 0) {
    return { success: false, message: "Invalid healer" };
  }

  if (wasRevivedThisBattle(roomId, healerId)) {
    return { success: false, message: "You can only revive once per battle" };
  }

  const deadPlayer = await getPlayer(deadPlayerId);
  if (!deadPlayer || deadPlayer.hp > 0) {
    return { success: false, message: "Target is not dead" };
  }

  // Revive with 20 HP
  const reviveHp = 20;
  await updatePlayer(deadPlayerId, { hp: reviveHp });
  markRevivedThisBattle(roomId, healerId);

  // Set cooldown on revive
  setAbilityCooldown(roomId, healerId, HEALER_REVIVE_ABILITY.id, 999);

  setHeroAction(roomId, healerId, "ability");

  await addRoomEvent(
    roomId,
    healerId,
    "BOSS_BATTLE",
    `${healer.username} revives ${deadPlayer.username}! They return with ${reviveHp} HP!`,
    `${deadPlayer.username} HP: ${reviveHp}`
  );

  // Advance to next attacker
  const nextId = advanceBossAttacker(roomId);
  const updatedBb = getBossBattle(roomId)!;

  if (updatedBb.currentAttackerIdx === 0) {
    setBossBattlePhase(roomId, "boss_turn");
    return { success: true, message: `${healer.username} revives ${deadPlayer.username}!`, targetPlayerHp: reviveHp };
  }

  return { success: true, message: `${healer.username} revives ${deadPlayer.username}!`, targetPlayerHp: reviveHp };
}

// ─── Use Item in Battle ─────────────────────────────────────────────────────

export type BattleItemId =
  | "ancient_shield"
  | "mystic_potion"
  | "arcane_staff"
  | "divine_amulet"
  | "shadowfang"
  | "compass_of_light";

export interface UseBattleItemResult {
  success: boolean;
  message: string;
  modifiers?: string[];
  // For mystic_potion permanent choice
  needsChoice?: boolean;
  // For compass_of_light boss attack reveal
  bossNextAttack?: string;
  // For shadowfang evade
  evadeActive?: boolean;
}

/** Use an item during boss battle. Consumes turn. */
export async function useBattleItem(
  roomId: string,
  playerId: string,
  itemId: BattleItemId,
  choice?: "damage" | "max_hp" | "boss_roll"
): Promise<UseBattleItemResult> {
  const bb = getBossBattle(roomId);
  if (!bb || bb.phase !== "hero_turn") {
    return { success: false, message: "Not in hero turn phase" };
  }

  const currentAttacker = getCurrentBossAttacker(roomId);
  if (currentAttacker !== playerId) {
    return { success: false, message: "It's not your turn" };
  }

  const player = await getPlayer(playerId);
  if (!player || !player.role || player.hp <= 0) {
    return { success: false, message: "Player not available" };
  }

  const inventory = player.inventory as any[];
  if (!inventory.includes(itemId)) {
    return { success: false, message: `You don't have ${ITEMS[itemId]?.name ?? itemId}` };
  }

  // Check if item was already used this battle (for one-time items)
  if (["ancient_shield", "divine_amulet", "shadowfang", "compass_of_light"].includes(itemId)) {
    if (wasItemUsedThisBattle(roomId, playerId, itemId)) {
      return { success: false, message: `You already used ${ITEMS[itemId]?.name} this battle` };
    }
  }

  const modifiers: string[] = [];
  const itemName = ITEMS[itemId]?.name ?? itemId;

  switch (itemId) {
    case "ancient_shield": {
      // Restore 25 HP (one-time use)
      const maxHp = getActualMaxHp(player);
      const healAmount = 25;
      const newHp = Math.min(maxHp, player.hp + healAmount);
      const actualHeal = newHp - player.hp;
      if (actualHeal <= 0) {
        return { success: false, message: "You're already at full health" };
      }
      await updatePlayer(playerId, { hp: newHp });
      markItemUsedThisBattle(roomId, playerId, "ancient_shield");
      // Remove from inventory
      const newInv = inventory.filter((_, i) => i !== inventory.indexOf("ancient_shield"));
      await updatePlayer(playerId, { inventory: newInv as any });
      modifiers.push(`Ancient Shield: +${actualHeal} HP`);
      await addRoomEvent(roomId, playerId, "BOSS_BATTLE",
        `${player.username} used Ancient Shield! Restored ${actualHeal} HP!`,
        `HP: ${newHp}`);
      break;
    }
    case "mystic_potion": {
      // Permanent choice: +2 Damage, +10 Max HP, or +1 Boss Roll
      if (!choice) {
        return { success: false, needsChoice: true, message: "Choose a permanent bonus" };
      }
      // Remove from inventory
      const newInv = inventory.filter((_, i) => i !== inventory.indexOf("mystic_potion"));
      await updatePlayer(playerId, { inventory: newInv as any });
      let msg = "";
      if (choice === "damage") {
        await updatePlayer(playerId, { base_damage_bonus: (player.base_damage_bonus ?? 0) + 2 });
        msg = "+2 permanent damage";
      } else if (choice === "max_hp") {
        await updatePlayer(playerId, { max_hp_bonus: (player.max_hp_bonus ?? 0) + 10, hp: player.hp + 10 });
        msg = "+10 max HP";
      } else if (choice === "boss_roll") {
        await updatePlayer(playerId, { boss_roll_bonus: (player.boss_roll_bonus ?? 0) + 1 });
        msg = "+1 Boss Roll";
      }
      modifiers.push(`Mystic Potion: ${msg}`);
      await addRoomEvent(roomId, playerId, "BOSS_BATTLE",
        `${player.username} used Mystic Potion! Gained ${msg}!`,
        msg);
      break;
    }
    case "arcane_staff": {
      // Others only: +1 damage on next attack (Mage uses Arcane Burst ability instead)
      if (player.role === "MAGE") {
        return { success: false, message: "Mages use Arcane Staff through Arcane Burst" };
      }
      setArcaneStaffBuff(roomId, playerId);
      markItemUsedThisBattle(roomId, playerId, "arcane_staff");
      modifiers.push("Arcane Staff: +1 damage on next attack");
      await addRoomEvent(roomId, playerId, "BOSS_BATTLE",
        `${player.username} channels the Arcane Staff! +1 damage on next attack!`,
        null);
      break;
    }
    case "divine_amulet": {
      // Others only: Restore 10 HP once during Boss Battle
      if (player.role === "HEALER") {
        return { success: false, message: "Healers use Divine Amulet through Greater Heal" };
      }
      const maxHp = getActualMaxHp(player);
      const healAmount = 10;
      const newHp = Math.min(maxHp, player.hp + healAmount);
      const actualHeal = newHp - player.hp;
      if (actualHeal <= 0) {
        return { success: false, message: "You're already at full health" };
      }
      await updatePlayer(playerId, { hp: newHp });
      markDivineAmuletUsed(roomId, playerId);
      markItemUsedThisBattle(roomId, playerId, "divine_amulet");
      modifiers.push(`Divine Amulet: +${actualHeal} HP`);
      await addRoomEvent(roomId, playerId, "BOSS_BATTLE",
        `${player.username} used Divine Amulet! Restored ${actualHeal} HP!`,
        `HP: ${newHp}`);
      break;
    }
    case "shadowfang": {
      // Others only: Evade next Boss attack once
      if (player.role === "ROGUE") {
        return { success: false, message: "Rogues use Shadowfang through Shadow Veil" };
      }
      markHeroUntargetable(roomId, playerId);
      markEvadeUsed(roomId, playerId);
      markItemUsedThisBattle(roomId, playerId, "shadowfang");
      modifiers.push("Shadowfang: Evade next boss attack");
      await addRoomEvent(roomId, playerId, "BOSS_BATTLE",
        `${player.username} uses Shadowfang to evade the next boss attack!`,
        null);
      break;
    }
    case "compass_of_light": {
      // Navigator: 3 round CD. Others: once per battle.
      if (player.role === "NAVIGATOR") {
        const usedRound = getCompassUsedRound(roomId, playerId);
        const currentRound = getBattleRound(roomId);
        if (usedRound > 0 && currentRound - usedRound < 3) {
          return { success: false, message: `Compass on cooldown (${3 - (currentRound - usedRound)} rounds left)` };
        }
        setCompassUsedRound(roomId, playerId, currentRound);
      } else {
        markItemUsedThisBattle(roomId, playerId, "compass_of_light");
      }
      // Reveal boss's next attack
      const nextAbility = pickBossAbility();
      modifiers.push(`Compass: Boss will use ${nextAbility.name}`);
      await addRoomEvent(roomId, playerId, "BOSS_BATTLE",
        `${player.username} uses Compass of Light! The boss will use ${nextAbility.name}!`,
        nextAbility.description);
      return { success: true, message: `The boss will use ${nextAbility.name}: ${nextAbility.description}`, modifiers, bossNextAttack: `${nextAbility.name}: ${nextAbility.description}` };
    }
  }

  setHeroAction(roomId, playerId, "item");

  // Advance to next attacker
  const nextId = advanceBossAttacker(roomId);
  const updatedBb = getBossBattle(roomId)!;

  if (updatedBb.currentAttackerIdx === 0) {
    setBossBattlePhase(roomId, "boss_turn");
    return { success: true, message: `Used ${itemName}`, modifiers };
  }

  return { success: true, message: `Used ${itemName}`, modifiers, evadeActive: itemId === "shadowfang" };
}

// ─── Boss Turn ──────────────────────────────────────────────────────────────

export interface BossTurnResult {
  bossAbility: string;
  bossDescription: string;
  targets: { playerId: string; damage: number; hpAfter: number; defended: boolean; shielded: boolean; untargetable: boolean }[];
  bossHealed: number;
  bossHpAfter: number;
  heroesAlive: number;
  allHeroesDead: boolean;
  roundComplete: boolean;
}

/** Boss takes its turn: picks an ability, damages heroes, possibly heals. */
export async function bossTurn(roomId: string): Promise<BossTurnResult> {
  const bb = getBossBattle(roomId);
  if (!bb || bb.phase !== "boss_turn") {
    return {
      bossAbility: "None",
      bossDescription: "The boss waits...",
      targets: [],
      bossHealed: 0,
      bossHpAfter: getBossHp(roomId),
      heroesAlive: 0,
      allHeroesDead: true,
      roundComplete: false,
    };
  }

  const ability = pickBossAbility();
  const bossHp = getBossHp(roomId);
  const players = await getRoomPlayers(roomId);
  const living = players.filter((p) => p.hp > 0);

  const targets: { playerId: string; damage: number; hpAfter: number; defended: boolean; shielded: boolean; untargetable: boolean }[] = [];
  let totalDamage = 0;

  for (const hero of living) {
    // Skip untargetable heroes
    if (isHeroUntargetable(roomId, hero.id)) {
      targets.push({ playerId: hero.id, damage: 0, hpAfter: hero.hp, defended: false, shielded: false, untargetable: true });
      continue;
    }

    let baseDmg = Math.floor(BOSS_BASE_ATTACK * ability.damageMultiplier);

    // Check if hero defended
    const defended = didHeroDefend(roomId, hero.id);
    if (defended) {
      baseDmg = Math.max(1, Math.floor(baseDmg / 2));
    }

    // Check shield (Navigator's Protective Guidance)
    const shieldPercent = getHeroShield(roomId, hero.id);
    let shielded = false;
    if (shieldPercent > 0) {
      baseDmg = Math.max(1, Math.floor(baseDmg * (1 - shieldPercent / 100)));
      shielded = true;
    }

    // Base defense reduction
    let dmg = Math.max(1, baseDmg - 2);

    const newHp = Math.max(0, hero.hp - dmg);
    await updatePlayer(hero.id, { hp: newHp });

    targets.push({ playerId: hero.id, damage: dmg, hpAfter: newHp, defended, shielded, untargetable: false });
    totalDamage += dmg;
  }

  // Boss self-heal
  let bossHealed = 0;
  if (ability.healAmount) {
    const maxBossHp = getBossMaxHp(roomId);
    bossHealed = Math.min(ability.healAmount, maxBossHp - bossHp);
    if (bossHealed > 0) {
      setBossHp(roomId, bossHp + bossHealed);
    }
  }

  const newBossHp = getBossHp(roomId);
  const heroesAlive = living.filter((_, i) => targets[i]?.hpAfter !== undefined ? targets[i].hpAfter > 0 : false).length;
  const allHeroesDead = heroesAlive === 0;

  // Log the boss attack
  const targetDesc = ability.targetAll ? "all heroes" : "a hero";
  await addRoomEvent(
    roomId,
    null,
    "BOSS_BATTLE",
    `The boss used ${ability.name}! ${ability.description}`,
    `Dealt ${totalDamage} total damage to ${targetDesc}. Boss healed ${bossHealed} HP.`
  );

  // Clean up state for this round
  clearHeroActions(roomId);
  clearUntargetables(roomId);
  clearHeroCrits(roomId);

  // Clear all shields (they last until target's next turn, which is now over)
  for (const hero of living) {
    clearHeroShield(roomId, hero.id);
  }

  // Tick team buff
  tickTeamDamageBuff(roomId);

  // Decrement ability cooldowns
  decrementAllCooldowns(roomId);

  if (allHeroesDead) {
    setBossBattlePhase(roomId, "finished");
  } else {
    // Start next round
    incrementBattleRound(roomId);
    setBossBattlePhase(roomId, "hero_turn");

    // Rebuild attack order with only living heroes
    const state = getBossBattle(roomId);
    if (state) {
      state.attackOrder = living
        .filter((p) => {
          const t = targets.find((t) => t.playerId === p.id);
          return t ? t.hpAfter > 0 : p.hp > 0;
        })
        .map((p) => p.id);
      state.currentAttackerIdx = 0;
    }
  }

  return {
    bossAbility: ability.name,
    bossDescription: ability.description,
    targets,
    bossHealed,
    bossHpAfter: newBossHp,
    heroesAlive,
    allHeroesDead,
    roundComplete: !allHeroesDead,
  };
}

// ─── State Accessors ────────────────────────────────────────────────────────

/** Get the boss battle state for the client. */
export function getBattleState(roomId: string) {
  return getBossBattle(roomId);
}

/** Cancel boss battle voting (e.g. if a player leaves). */
export function cancelBossBattle(roomId: string): void {
  resetBossBattleState(roomId);
}
