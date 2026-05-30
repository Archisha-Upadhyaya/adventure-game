import type { Player, WorldEntity, HiddenItem, RoomEvent } from '@/types/game';
import { supabaseAdmin } from '@/lib/supabase';
import { getPlayer, addRoomEvent } from './room-service';
import { ITEMS } from '@/data/game-rules';

export async function checkHiddenItems(
  playerId: string,
  regionId: string,
  worldEntity: WorldEntity
): Promise<string | null> {
  const hiddenItem = worldEntity.hidden_items.find(
    (item) => item.region_id === regionId && !item.collected
  );

  if (!hiddenItem) return null;

  const player = await getPlayer(playerId);
  if (!player) return null;

  // Mark item as collected
  const updatedItems = worldEntity.hidden_items.map((item) =>
    item.item_id === hiddenItem.item_id ? { ...item, collected: true } : item
  );

  await supabaseAdmin
    .from('world_entities')
    .update({ hidden_items: updatedItems })
    .eq('room_id', player.room_id);

  // Add to player inventory
  const newInventory = [...player.inventory, hiddenItem.item_id];
  await supabaseAdmin
    .from('players')
    .update({ inventory: newInventory })
    .eq('id', playerId);

  const itemDef = ITEMS[hiddenItem.item_id];
  const itemName = itemDef?.name ?? hiddenItem.item_id;

  await addRoomEvent(
    player.room_id,
    playerId,
    'ITEM_COLLECTED',
    `${player.username} found ${itemName}`,
    `Added ${itemName} to inventory`
  );

  return hiddenItem.item_id;
}

export async function loseRandomItem(
  playerId: string,
  worldEntity: WorldEntity
): Promise<string | null> {
  const player = await getPlayer(playerId);
  if (!player || player.inventory.length === 0) return null;

  // Check Ancient Shield protection
  if (player.inventory.includes('ancient_shield')) {
    // Remove the shield instead of a random item
    const newInventory = player.inventory.filter((id) => id !== 'ancient_shield');
    await supabaseAdmin
      .from('players')
      .update({ inventory: newInventory })
      .eq('id', playerId);

    await addRoomEvent(
      player.room_id,
      playerId,
      'ITEM_LOST',
      `${player.username}'s Ancient Shield absorbed the toxic effect`,
      'Ancient Shield consumed'
    );
    return 'ancient_shield';
  }

  // Lose random item
  const randomIndex = Math.floor(Math.random() * player.inventory.length);
  const lostItemId = player.inventory[randomIndex];
  const newInventory = player.inventory.filter((_, i) => i !== randomIndex);

  await supabaseAdmin
    .from('players')
    .update({ inventory: newInventory })
    .eq('id', playerId);

  const itemDef = ITEMS[lostItemId];
  const itemName = itemDef?.name ?? lostItemId;

  await addRoomEvent(
    player.room_id,
    playerId,
    'ITEM_LOST',
    `${player.username} lost ${itemName} to the toxic region`,
    `${itemName} removed from inventory`
  );

  return lostItemId;
}

export async function useMysticPotion(
  playerId: string,
  choice: 'heal' | 'damage'
): Promise<{ healed?: number; damage_buff?: boolean }> {
  const player = await getPlayer(playerId);
  if (!player) throw new Error('Player not found');

  const potionIndex = player.inventory.indexOf('mystic_potion');
  if (potionIndex === -1) throw new Error('No Mystic Potion in inventory');

  const newInventory = player.inventory.filter((_, i) => i !== potionIndex);

  if (choice === 'heal') {
    const healAmount = 25;
    const newHp = Math.min(100, player.hp + healAmount);
    await supabaseAdmin
      .from('players')
      .update({ hp: newHp, inventory: newInventory })
      .eq('id', playerId);

    await addRoomEvent(
      player.room_id,
      playerId,
      'ITEM_USED',
      `${player.username} used Mystic Potion`,
      `Healed ${healAmount} HP`
    );

    return { healed: healAmount };
  } else {
    // Damage buff is applied during combat, just remove potion for now
    await supabaseAdmin
      .from('players')
      .update({ inventory: newInventory })
      .eq('id', playerId);

    await addRoomEvent(
      player.room_id,
      playerId,
      'ITEM_USED',
      `${player.username} used Mystic Potion`,
      '+3 damage on next boss attack'
    );

    return { damage_buff: true };
  }
}
