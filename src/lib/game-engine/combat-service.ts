import type { Player, BossCombatResult, WorldEntity, RoleId } from '@/types/game';
import { DICE_SIDES, getBossRollBonus, getItemBonusDamage, hasRerollAbility } from '@/data/game-rules';
import { getPlayer, getWorldEntity, addRoomEvent, updatePlayer } from './room-service';
import { getPlayerPosition, getBossHp, setBossHp, isBossDefeated } from './game-state-store';
import regionsData from '@/data/regions.json';

function rollDice(): number {
  return Math.floor(Math.random() * DICE_SIDES) + 1;
}

function getRegionCenter(regionId: string): { x: number; y: number } | null {
  const region = regionsData.regions.find((r) => r.id === regionId);
  if (!region) return null;
  return {
    x: region.boundings.reduce((sum, p) => sum + p.x, 0) / region.boundings.length,
    y: region.boundings.reduce((sum, p) => sum + p.y, 0) / region.boundings.length,
  };
}

function distanceBetween(r1: string, r2: string): number {
  const c1 = getRegionCenter(r1);
  const c2 = getRegionCenter(r2);
  if (!c1 || !c2) return Infinity;
  return Math.sqrt((c1.x - c2.x) ** 2 + (c1.y - c2.y) ** 2);
}

function getBossRegion(worldEntity: WorldEntity): string | null {
  for (const region of regionsData.regions) {
    const cx = region.boundings.reduce((sum, p) => sum + p.x, 0) / region.boundings.length;
    const cy = region.boundings.reduce((sum, p) => sum + p.y, 0) / region.boundings.length;
    const dist = Math.sqrt((cx - worldEntity.boss_x) ** 2 + (cy - worldEntity.boss_y) ** 2);
    if (dist < 100) return region.id;
  }
  return null;
}

export async function checkBossProximity(
  playerId: string,
  regionId: string,
  worldEntity: WorldEntity
): Promise<boolean> {
  if (isBossDefeated(worldEntity.room_id)) return false;

  const bossRegion = getBossRegion(worldEntity);
  if (!bossRegion) return false;

  const player = await getPlayer(playerId);
  if (!player) return false;

  if (player.role === "HUNTER") {
    const dist = distanceBetween(regionId, bossRegion);
    if (dist < 200) {
      await addRoomEvent(
        player.room_id,
        playerId,
        'BOSS_DISCOVERED',
        `${player.username} sensed a dark presence nearby`,
        'Boss location revealed'
      );
      return true;
    }
  }

  if (regionId === bossRegion) {
    await addRoomEvent(
      player.room_id,
      playerId,
      'BOSS_DISCOVERED',
      `${player.username} stumbled upon the boss!`,
      'Boss encounter!'
    );
    return true;
  }

  return false;
}

export async function resolveBossCombat(
  playerId: string
): Promise<BossCombatResult> {
  const player = await getPlayer(playerId);
  if (!player) throw new Error('Player not found');
  if (!player.role) throw new Error('Player has no role');
  if (player.hp <= 0) throw new Error('Player is dead');

  const worldEntity = await getWorldEntity(player.room_id);
  if (!worldEntity) throw new Error('World entity not found');
  if (isBossDefeated(player.room_id)) throw new Error('Boss already defeated');

  // Check player is at boss location
  const playerRegion = getPlayerPosition(player.room_id, playerId);
  const bossRegion = getBossRegion(worldEntity);
  if (!bossRegion || playerRegion !== bossRegion) {
    throw new Error('Player is not at boss location');
  }

  const heroModifiers: string[] = [];

  let heroRoll = rollDice();
  const warriorBonus = getBossRollBonus(player.role);
  if (warriorBonus > 0) {
    heroRoll += warriorBonus;
    heroModifiers.push(`Warrior +${warriorBonus}`);
  }

  let bossRoll = rollDice();

  let damage = Math.abs(heroRoll - bossRoll);

  const itemBonus = getItemBonusDamage(player.role, player.inventory as any);
  if (itemBonus > 0) {
    damage += itemBonus;
    heroModifiers.push(`Item +${itemBonus}`);
  }

  const baseDamage = getRoleBaseDamage(player.role);
  damage += baseDamage;
  heroModifiers.push(`Base +${baseDamage}`);

  // Mystic Potion damage buff
  const potionIndex = (player.inventory as any[]).indexOf('mystic_potion');
  if (potionIndex !== -1) {
    damage += 3;
    heroModifiers.push('Mystic Potion +3');
    const newInventory = [...(player.inventory as any[])];
    newInventory.splice(potionIndex, 1);
    await updatePlayer(playerId, { inventory: newInventory as any });
  }

  // Reroll ability
  if (hasRerollAbility(player.role, player.inventory as any)) {
    if (damage < 5) {
      const newHeroRoll = rollDice() + warriorBonus;
      const newDamage = Math.abs(newHeroRoll - bossRoll) + baseDamage + itemBonus;
      if (newDamage > damage) {
        heroRoll = newHeroRoll;
        damage = newDamage;
        heroModifiers.push('Reroll used');
      }
    }
  }

  // Update boss HP in memory
  const currentBossHp = getBossHp(player.room_id);
  const newBossHp = Math.max(0, currentBossHp - damage);
  setBossHp(player.room_id, newBossHp);
  const bossDefeated = newBossHp <= 0;

  await addRoomEvent(
    player.room_id,
    playerId,
    'BOSS_COMBAT',
    `${player.username} attacked the boss (Hero: ${heroRoll} vs Boss: ${bossRoll})`,
    `Dealt ${damage} damage. Boss HP: ${newBossHp}${bossDefeated ? ' - DEFEATED!' : ''}`
  );

  return {
    hero_roll: heroRoll,
    boss_roll: bossRoll,
    raw_damage: Math.abs(heroRoll - bossRoll),
    final_damage: damage,
    hero_modifiers: heroModifiers,
    boss_hp_remaining: newBossHp,
    boss_defeated: bossDefeated,
  };
}

function getRoleBaseDamage(role: RoleId): number {
  const damages: Record<RoleId, number> = {
    WARRIOR: 12,
    MAGE: 8,
    HEALER: 6,
    ROGUE: 10,
    NAVIGATOR: 7,
    HUNTER: 9,
  };
  return damages[role];
}
