import type { Player, WorldEntity, HealingEffectResult } from '@/types/game';
import { Role, MAX_HP, MAX_STAMINA } from '@/types/game';
import { getPlayer, addRoomEvent, updatePlayer } from './room-service';
import { isAbilityUsed, markAbilityUsed } from './game-state-store';
import { HEALER_TEMPLE_BONUS_STAMINA } from '@/data/game-rules';
import regionsData from '@/data/regions.json';

/**
 * Healing locations (Camp/Village/Temple/Shrine) restore HP on entry.
 * Stamina is recovered separately by resting in non-toxic regions.
 */
export async function resolveHealing(
  playerId: string,
  regionId: string,
  worldEntity: WorldEntity
): Promise<HealingEffectResult | null> {
  const player = await getPlayer(playerId);
  if (!player || !player.role) return null;
  if (player.hp >= MAX_HP) return null;

  const healingRegions = Array.isArray(worldEntity.healing_regions)
    ? worldEntity.healing_regions
    : (worldEntity.healing_regions as any)?.regions || [];
  const healingRegion = healingRegions.find((h: any) => h.region_id === regionId);
  if (!healingRegion) return null;

  let totalHealing = healingRegion.healing;

  // Healer + the right relics top up the heal a little.
  const region = getRegionById(regionId);
  if (player.role === Role.HEALER && region?.type === 'shrine') {
    totalHealing += HEALER_TEMPLE_BONUS_STAMINA;
  }
  if (player.role === Role.HEALER && player.inventory.includes('divine_amulet')) {
    totalHealing += 10;
  }

  const newHp = Math.min(MAX_HP, player.hp + totalHealing);
  const actualHealed = newHp - player.hp;
  if (actualHealed <= 0) return null;

  await updatePlayer(playerId, { hp: newHp });

  await addRoomEvent(
    player.room_id,
    playerId,
    'HEALING',
    `${player.username} was healed at ${region?.name || regionId}`,
    `Restored ${actualHealed} HP (now ${newHp})`
  );

  return { healed: actualHealed, hp_after: newHp };
}

export async function healerRevive(
  healerId: string,
  targetId: string
): Promise<{ success: boolean; message: string }> {
  const healer = await getPlayer(healerId);
  if (!healer || healer.role !== Role.HEALER) {
    return { success: false, message: 'Only Healers can revive' };
  }

  const target = await getPlayer(targetId);
  if (!target) return { success: false, message: 'Target not found' };
  if (target.hp > 0) return { success: false, message: 'Target is not dead' };

  // Once-per-game gating
  if (isAbilityUsed(healer.room_id, healerId, 'revive')) {
    return { success: false, message: 'Revive already used this game' };
  }
  markAbilityUsed(healer.room_id, healerId, 'revive');

  await updatePlayer(targetId, { hp: MAX_HP });

  await addRoomEvent(
    healer.room_id,
    healerId,
    'REVIVE',
    `${healer.username} revived ${target.username}`,
    `${target.username} restored to full HP`
  );

  return { success: true, message: `${target.username} has been revived!` };
}

export async function healerTransferHP(
  healerId: string,
  targetId: string,
  amount: number
): Promise<{ success: boolean; message: string }> {
  const healer = await getPlayer(healerId);
  if (!healer || healer.role !== Role.HEALER) {
    return { success: false, message: 'Only Healers can transfer HP' };
  }

  const target = await getPlayer(targetId);
  if (!target) return { success: false, message: 'Target not found' };
  if (target.hp <= 0) return { success: false, message: 'Target is dead' };
  if (healer.hp <= amount) return { success: false, message: 'Not enough HP to transfer' };

  const newHealerHp = healer.hp - amount;
  const newTargetHp = Math.min(MAX_HP, target.hp + amount);
  const actualTransfer = newTargetHp - target.hp;

  await updatePlayer(healerId, { hp: newHealerHp });
  await updatePlayer(targetId, { hp: newTargetHp });

  await addRoomEvent(
    healer.room_id,
    healerId,
    'HP_TRANSFER',
    `${healer.username} transferred ${actualTransfer} HP to ${target.username}`,
    `${healer.username}: ${newHealerHp} HP, ${target.username}: ${newTargetHp} HP`
  );

  return { success: true, message: `Transferred ${actualTransfer} HP` };
}

function getRegionById(regionId: string) {
  return regionsData.regions.find((r) => r.id === regionId) ?? null;
}

/** Stamina a player would recover by resting in the given healing region. */
export function calculateRegionHealing(
  player: Player,
  region: { id: string; type: string; healing: number },
  healingRegions: { region_id: string; healing: number }[]
): number {
  let restore = region.healing;
  const healingRegion = healingRegions.find((h) => h.region_id === region.id);
  if (healingRegion) restore = healingRegion.healing;
  if (player.role === "HEALER" && region.type === "shrine") restore += HEALER_TEMPLE_BONUS_STAMINA;
  return restore;
}

/** Clamp restored stamina to the max. */
export function applyStaminaRestore(player: Player, amount: number): number {
  return Math.min(MAX_STAMINA, player.stamina + amount);
}
