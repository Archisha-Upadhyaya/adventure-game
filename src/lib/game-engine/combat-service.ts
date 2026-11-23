import type { Player, BossCombatResult, WorldEntity } from '@/types/game';
import { DICE_SIDES, getBossRollBonus, getItemBonusDamage, getRoleBaseDamage, hasRerollAbility } from '@/data/game-rules';
import { getPlayer, getWorldEntity, addRoomEvent, updatePlayer } from './room-service';
import { getPlayerPosition, getBossHp, setBossHp, isBossDefeated } from './game-state-store';
import { getNeighbors } from './movement';
import { spendAp } from './action-points';
import regionsData from '@/data/regions.json';

function rollDice(): number {
  return Math.floor(Math.random() * DICE_SIDES) + 1;
}

const BOSS_ABILITIES = [
  { name: "Fire Breath", bonus: 2, description: "The boss breathes scorching flames!" },
  { name: "Shadow Claw", bonus: 1, description: "Dark claws rend through defenses!" },
  { name: "Tail Swipe", bonus: 3, description: "A devastating tail strike!" },
  { name: "Dark Breath", bonus: 2, description: "Miasma of darkness engulfs you!" },
  { name: "Crushing Stomp", bonus: 4, description: "The ground shakes beneath you!" },
];

function pickBossAbility(): typeof BOSS_ABILITIES[number] {
  return BOSS_ABILITIES[Math.floor(Math.random() * BOSS_ABILITIES.length)];
}

function getRegionCenter(regionId: string): { x: number; y: number } | null {
  const region = regionsData.regions.find((r) => r.id === regionId);
  if (!region) return null;
  return region.center;
}

function distanceBetween(r1: string, r2: string): number {
  const c1 = getRegionCenter(r1);
  const c2 = getRegionCenter(r2);
  if (!c1 || !c2) return Infinity;
  return Math.sqrt((c1.x - c2.x) ** 2 + (c1.y - c2.y) ** 2);
}

function getBossRegion(worldEntity: WorldEntity): string | null {
  return worldEntity.boss_region || null;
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
  playerId: string,
  defend: boolean = false
): Promise<BossCombatResult> {
  const player = await getPlayer(playerId);
  if (!player) throw new Error('Player not found');
  if (!player.role) throw new Error('Player has no role');
  if (player.hp <= 0) throw new Error('Player is dead');

  const worldEntity = await getWorldEntity(player.room_id);
  if (!worldEntity) throw new Error('World entity not found');
  if (isBossDefeated(player.room_id)) throw new Error('Boss already defeated');

  // Check player is at the boss location. The Hunter is a ranged attacker and may
  // strike the boss from any region adjacent to it.
  const playerRegion = getPlayerPosition(player.room_id, playerId);
  const bossRegion = getBossRegion(worldEntity);
  if (!bossRegion) throw new Error('Boss location unknown');
  const atBoss = playerRegion === bossRegion;
  const hunterInRange =
    player.role === 'HUNTER' && !!playerRegion && getNeighbors(bossRegion).includes(playerRegion);
  if (!atBoss && !hunterInRange) {
    throw new Error('Player is not at boss location');
  }
  await spendAp(playerId, 1);

  const heroModifiers: string[] = [];
  if (defend) heroModifiers.push('Defending');

  // The die itself is always 1-6. The Warrior's +1 is a modifier applied to the
  // *total* used for the clash — it never makes the die face show a 7.
  let heroDie = rollDice();
  const warriorBonus = getBossRollBonus(player.role) + (player.boss_roll_bonus ?? 0);
  if (warriorBonus > 0) heroModifiers.push(`Warrior +${warriorBonus}`);

  // Boss rolls — may use an ability with a bonus
  let bossRoll = rollDice();
  const bossAbility = pickBossAbility();
  const bossTotal = bossRoll + bossAbility.bonus;
  heroModifiers.push(`Boss: ${bossAbility.name} (+${bossAbility.bonus})`);

  // Reroll ability (Mage / Arcane Staff): if the Boss is winning, try one reroll.
  if (heroDie + warriorBonus < bossTotal && hasRerollAbility(player.role, player.inventory as any)) {
    const rerolled = rollDice();
    if (rerolled > heroDie) {
      heroDie = rerolled;
      heroModifiers.push('Reroll used');
    }
  }

  // `heroRoll` is the raw die shown to players; `heroTotal` drives the outcome.
  const heroRoll = heroDie;
  const heroTotal = heroDie + warriorBonus;
  const difference = Math.abs(heroTotal - bossTotal);
  const baseDamage = getRoleBaseDamage(player.role) + (player.base_damage_bonus ?? 0);
  const itemBonus = getItemBonusDamage(player.role, player.inventory as any);

  let damageTarget: 'boss' | 'hero';
  let finalDamage: number;

  const currentBossHp = getBossHp(player.room_id);
  let newBossHp = currentBossHp;
  let newPlayerHp = player.hp;

  if (heroTotal >= bossTotal) {
    // Hero wins (ties go to the hero): Boss takes Difference + Base + Item bonuses.
    damageTarget = 'boss';
    finalDamage = difference + baseDamage + itemBonus;
    heroModifiers.push(`Base +${baseDamage}`);
    if (itemBonus > 0) heroModifiers.push(`Item +${itemBonus}`);

    // Mystic Potion damage buff (consumed on a winning attack)
    const potionIndex = (player.inventory as any[]).indexOf('mystic_potion');
    if (potionIndex !== -1) {
      finalDamage += 3;
      heroModifiers.push('Mystic Potion +3');
      const newInventory = [...(player.inventory as any[])];
      newInventory.splice(potionIndex, 1);
      await updatePlayer(playerId, { inventory: newInventory as any });
    }

    newBossHp = Math.max(0, currentBossHp - finalDamage);
    setBossHp(player.room_id, newBossHp);
  } else {
    // Boss wins: the Hero takes damage equal to the difference.
    damageTarget = 'hero';
    finalDamage = difference;
    // Defend halves incoming damage (rounded down, minimum 1)
    if (defend && finalDamage > 1) {
      finalDamage = Math.max(1, Math.floor(finalDamage / 2));
      heroModifiers.push('Defend halved damage');
    }
    newPlayerHp = Math.max(0, player.hp - finalDamage);
    await updatePlayer(playerId, { hp: newPlayerHp });
  }

  const bossDefeated = newBossHp <= 0;

  await addRoomEvent(
    player.room_id,
    playerId,
    'BOSS_COMBAT',
    `${player.username} clashed with the boss (Hero: ${heroRoll} vs Boss: ${bossRoll} + ${bossAbility.bonus})`,
    damageTarget === 'boss'
      ? `Dealt ${finalDamage} damage. Boss HP: ${newBossHp}${bossDefeated ? ' - DEFEATED!' : ''}`
      : `${bossAbility.description} The boss struck back for ${finalDamage} HP. ${player.username} HP: ${newPlayerHp}`
  );

  return {
    hero_roll: heroRoll,
    boss_roll: bossRoll,
    raw_damage: difference,
    damage_target: damageTarget,
    final_damage: finalDamage,
    hero_modifiers: heroModifiers,
    boss_hp_remaining: newBossHp,
    player_hp_remaining: newPlayerHp,
    boss_defeated: bossDefeated,
  };
}
