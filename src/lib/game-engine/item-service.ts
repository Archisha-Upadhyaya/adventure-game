import type { Player, WorldEntity, HiddenItem, RoomEvent } from '@/types/game';
import { MAX_HP } from '@/types/game';
import { getActualMaxHp } from '@/data/game-rules';
import { getPlayer, addRoomEvent, updatePlayer, updateWorldEntity } from './room-service';
import { ITEMS, MAX_INVENTORY_SIZE } from '@/data/game-rules';
import { armItemEffect } from './game-state-store';

/** Remove one copy of an item from a player's inventory, or null if not held. */
function consumeFromInventory(inventory: string[], itemId: string): string[] | null {
  const idx = inventory.indexOf(itemId);
  if (idx === -1) return null;
  return inventory.filter((_, i) => i !== idx);
}

/** Divine Amulet (universal): restore 10 HP once, then the amulet is spent. */
export async function useDivineAmulet(playerId: string): Promise<{ healed: number }> {
  const player = await getPlayer(playerId);
  if (!player) throw new Error('Player not found');
  const newInventory = consumeFromInventory(player.inventory, 'divine_amulet');
  if (!newInventory) throw new Error('No Divine Amulet in inventory');

  const newHp = Math.min(getActualMaxHp(player), player.hp + 10);
  await updatePlayer(playerId, { hp: newHp, inventory: newInventory as any });
  await addRoomEvent(
    player.room_id,
    playerId,
    'ITEM_USED',
    `${player.username} used the Divine Amulet`,
    `Restored ${newHp - player.hp} HP`
  );
  return { healed: newHp - player.hp };
}

/** Shadowfang (universal): arm a single free move — the next move costs no AP. */
export async function useShadowfang(playerId: string): Promise<{ armed: true }> {
  const player = await getPlayer(playerId);
  if (!player) throw new Error('Player not found');
  const newInventory = consumeFromInventory(player.inventory, 'shadowfang');
  if (!newInventory) throw new Error('No Shadowfang in inventory');

  await updatePlayer(playerId, { inventory: newInventory as any });
  armItemEffect(player.room_id, playerId, 'free_move');
  await addRoomEvent(
    player.room_id,
    playerId,
    'ITEM_USED',
    `${player.username} slipped into the shadows`,
    'Next move costs no AP'
  );
  return { armed: true };
}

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

  // Inventory is capped — a full bag cannot pick up the item (it stays hidden).
  const inventoryLimit = MAX_INVENTORY_SIZE + (player.inventory_slots_bonus ?? 0);
  if (player.inventory.length >= inventoryLimit) {
    await addRoomEvent(
      player.room_id,
      playerId,
      'ITEM_FULL',
      `${player.username} found an item but their pack is full`,
      `Inventory full (max ${inventoryLimit})`
    );
    return null;
  }

  // Mark item as collected
  const updatedItems = worldEntity.hidden_items.map((item) =>
    item.item_id === hiddenItem.item_id ? { ...item, collected: true } : item
  );
  await updateWorldEntity(player.room_id, { hidden_items: updatedItems });

  // Add to player inventory
  const newInventory = [...player.inventory, hiddenItem.item_id];
  await updatePlayer(playerId, { inventory: newInventory });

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
    await updatePlayer(playerId, { inventory: newInventory });

    // Reset shield in hidden_items so it can be found again
    const updatedItems = worldEntity.hidden_items.map((item) =>
      item.item_id === 'ancient_shield' ? { ...item, collected: false } : item
    );
    await updateWorldEntity(player.room_id, { hidden_items: updatedItems });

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

  await updatePlayer(playerId, { inventory: newInventory });

  // Reset item in hidden_items so it can be found again by another player
  const updatedItems = worldEntity.hidden_items.map((item) =>
    item.item_id === lostItemId ? { ...item, collected: false } : item
  );
  await updateWorldEntity(player.room_id, { hidden_items: updatedItems });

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
    const newHp = Math.min(getActualMaxHp(player), player.hp + healAmount);
    await updatePlayer(playerId, { hp: newHp, inventory: newInventory });

    await addRoomEvent(
      player.room_id,
      playerId,
      'ITEM_USED',
      `${player.username} used Mystic Potion`,
      `Healed ${newHp - player.hp} HP`
    );

    return { healed: newHp - player.hp };
  } else {
    // Damage buff is applied during combat, just remove potion for now
    await updatePlayer(playerId, { inventory: newInventory });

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
