import type { Player, WorldEntity, ToxicEffectResult } from '@/types/game';
import { Role } from '@/types/game';
import { supabaseAdmin } from '@/lib/supabase';
import { getPlayer, addRoomEvent } from './room-service';
import { getToxicDamageReduction, hasAncientShield } from '@/data/game-rules';
import { loseRandomItem } from './item-service';

export async function resolveToxicRegion(
  playerId: string,
  regionId: string,
  worldEntity: WorldEntity
): Promise<ToxicEffectResult | null> {
  const player = await getPlayer(playerId);
  if (!player || !player.role) return null;

  const toxicRegion = worldEntity.toxic_regions.find((t) => t.region_id === regionId);
  if (!toxicRegion) return null;

  // Check Ancient Shield - ignore one toxic effect entirely
  if (hasAncientShield(player.inventory)) {
    await addRoomEvent(
      player.room_id,
      playerId,
      'TOXIC_RESISTED',
      `${player.username}'s Ancient Shield blocked the toxic effect`,
      'Toxic effect ignored'
    );

    // Remove the shield after use
    const newInventory = player.inventory.filter((id) => id !== 'ancient_shield');
    await supabaseAdmin
      .from('players')
      .update({ inventory: newInventory })
      .eq('id', playerId);

    return null;
  }

  // Calculate damage with role reduction
  let damage = getToxicDamageReduction(player.role, toxicRegion.damage);

  // Titan Blade gives +2 toxic defense (reduces damage by 2)
  if (player.inventory.includes('titan_blade') && player.role !== Role.WARRIOR) {
    damage = Math.max(0, damage - 2);
  }

  const newHp = Math.max(0, player.hp - damage);
  let itemLost: string | null = null;

  // Apply damage
  await supabaseAdmin
    .from('players')
    .update({ hp: newHp })
    .eq('id', playerId);

  // Item loss chance
  if (toxicRegion.item_loss && player.inventory.length > 0) {
    itemLost = await loseRandomItem(playerId, worldEntity);
  }

  await addRoomEvent(
    player.room_id,
    playerId,
    'TOXIC_DAMAGE',
    `${player.username} took toxic damage in region ${regionId}`,
    `Lost ${damage} HP${itemLost ? ` and lost an item` : ''}`
  );

  return {
    damage,
    item_lost: itemLost,
    no_healing: toxicRegion.no_healing,
  };
}
