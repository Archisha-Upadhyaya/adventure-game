import type { Player, WorldEntity, HealingEffectResult } from '@/types/game';
import { Role, MAX_HP } from '@/types/game';
import { supabaseAdmin } from '@/lib/supabase';
import { getPlayer, addRoomEvent } from './room-service';
import { getForestHealingBonus, getHealingBonus } from '@/data/game-rules';
import regionsData from '@/data/regions.json';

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

  // Check region type for forest bonus
  const region = await getRegionById(regionId);
  if (region?.type === 'forest') {
    totalHealing += getForestHealingBonus(player.role, player.inventory);
  }

  // Healer bonus with Divine Amulet
  totalHealing += getHealingBonus(player.role, player.inventory);

  const newHp = Math.min(MAX_HP, player.hp + totalHealing);
  const actualHealed = newHp - player.hp;

  if (actualHealed <= 0) return null;

  await supabaseAdmin
    .from('players')
    .update({ hp: newHp })
    .eq('id', playerId);

  await addRoomEvent(
    player.room_id,
    playerId,
    'HEALING',
    `${player.username} healed in region ${regionId}`,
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

  // Check if revive already used this game (track via room event)
  const { data: existingRevives } = await supabaseAdmin
    .from('room_events')
    .select('id')
    .eq('room_id', healer.room_id)
    .eq('player_id', healerId)
    .eq('action_type', 'REVIVE');

  if (existingRevives && existingRevives.length > 0) {
    return { success: false, message: 'Revive already used this game' };
  }

  await supabaseAdmin
    .from('players')
    .update({ hp: MAX_HP })
    .eq('id', targetId);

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

  await supabaseAdmin.from('players').update({ hp: newHealerHp }).eq('id', healerId);
  await supabaseAdmin.from('players').update({ hp: newTargetHp }).eq('id', targetId);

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

export function calculateRegionHealing(
  player: Player,
  region: { id: string; type: string; healing: number },
  healingRegions: { region_id: string; healing: number }[]
): number {
  let healing = region.healing;
  const healingRegion = healingRegions.find((h) => h.region_id === region.id);
  if (healingRegion) healing += healingRegion.healing;
  if (player.role === "HUNTER" && region.type === "forest") healing += 5;
  if (player.inventory.includes("hunters_bow") && region.type === "forest") healing += 5;
  if (player.role === "HEALER" && player.inventory.includes("divine_amulet")) healing += 10;
  return healing;
}

export function applyHealing(player: Player, amount: number): number {
  return Math.min(MAX_HP, player.hp + amount);
}
