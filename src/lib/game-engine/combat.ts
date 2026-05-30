import type { Player, CombatResult, WorldEntity } from "@/types/game";
import {
  BOSS_BASE_DAMAGE,
  DICE_SIDES,
  getBossRollBonus,
  getItemBonusDamage,
  ROLES,
} from "@/data/game-rules";
import { getRegionAtPoint, getRegionCenter } from "./movement";

export function rollDice(): number {
  return Math.floor(Math.random() * DICE_SIDES) + 1;
}

export function isPlayerNearBoss(
  player: Player,
  world: WorldEntity
): boolean {
  if (!player.region_id) return false;
  const bossPoint = { x: world.boss_x, y: world.boss_y };
  const bossRegion = getRegionAtPoint(bossPoint);
  if (!bossRegion) return false;

  // Same region
  if (player.region_id === bossRegion.id) return true;

  // Adjacent region (within 200px)
  const playerCenter = getRegionCenter(player.region_id);
  const dx = playerCenter.x - world.boss_x;
  const dy = playerCenter.y - world.boss_y;
  return Math.sqrt(dx * dx + dy * dy) < 250;
}

export function calculatePlayerDamage(player: Player): number {
  if (!player.role) return 0;
  const baseDamage = ROLES[player.role].base_damage;
  const itemBonus = getItemBonusDamage(player.role, player.inventory);
  return baseDamage + itemBonus;
}

export function getBossDefense(_player: Player): number {
  // Base boss has no defense, but could be extended
  return 0;
}

export function executeCombatRound(
  player: Player,
  world: WorldEntity
): CombatResult {
  let heroRoll = rollDice();
  const bossRoll = rollDice();

  // Warrior bonus
  const bossRollBonus = player.role ? getBossRollBonus(player.role) : 0;
  heroRoll = Math.min(DICE_SIDES, heroRoll + bossRollBonus);

  const playerDamage = calculatePlayerDamage(player);
  const bossDefense = getBossDefense(player);

  let damageToBoss = 0;
  let damageToPlayer = 0;

  if (heroRoll >= bossRoll) {
    // Player hits boss
    damageToBoss = Math.abs(heroRoll - bossRoll) + playerDamage - bossDefense;
    damageToBoss = Math.max(1, damageToBoss);
  } else {
    // Boss hits player
    damageToPlayer = Math.abs(bossRoll - heroRoll) + BOSS_BASE_DAMAGE;
    // Apply Ancient Shield
    if (player.inventory.includes("ancient_shield")) {
      damageToPlayer = Math.max(1, damageToPlayer - 5);
    }
  }

  const bossHpRemaining = Math.max(0, world.boss_hp - damageToBoss);
  const playerHpRemaining = Math.max(0, player.hp - damageToPlayer);
  const bossDefeated = bossHpRemaining <= 0;

  return {
    player_id: player.id,
    hero_roll: heroRoll,
    boss_roll: bossRoll,
    damage_to_boss: damageToBoss,
    damage_to_player: damageToPlayer,
    boss_hp_remaining: bossHpRemaining,
    player_hp_remaining: playerHpRemaining,
    boss_defeated: bossDefeated,
  };
}
