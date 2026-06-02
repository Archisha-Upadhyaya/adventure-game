import type { Player, WorldEntity, ToxicEffectResult } from '@/types/game';
import { getPlayer, addRoomEvent, updatePlayer } from './room-service';
import { getToxicDamageReduction, getToxicItemDefense, hasAncientShield } from '@/data/game-rules';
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
    await updatePlayer(playerId, { inventory: newInventory });

    return null;
  }

  // Calculate damage with role reduction (Warrior halves toxic damage)
  let damage = getToxicDamageReduction(player.role, toxicRegion.damage);

  // Item-based toxic defense (e.g. Titan Blade gives non-warriors +3 defense)
  damage = Math.max(0, damage - getToxicItemDefense(player.role, player.inventory));

  const newHp = Math.max(0, player.hp - damage);
  let itemLost: string | null = null;

  // Apply damage
  await updatePlayer(playerId, { hp: newHp });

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
