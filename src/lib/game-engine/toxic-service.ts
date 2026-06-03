import type { Player, WorldEntity, ToxicEffectResult } from '@/types/game';
import { getPlayer, addRoomEvent, updatePlayer } from './room-service';
import { getToxicDamageReduction, getToxicItemDefense, hasAncientShield } from '@/data/game-rules';
import { loseRandomItem } from './item-service';
import regionsData from '@/data/regions.json';

function getRegionInfo(regionId: string) {
  const region = (regionsData.regions as any[]).find((r) => r.id === regionId);
  return { name: region?.name ?? `Region ${regionId}`, type: region?.type ?? "unknown" };
}

const TOXIC_NARRATIVES: Record<string, { entry: string[]; itemLoss: string[] }> = {
  frozen: {
    entry: [
      "A biting frost howls through your bones",
      "The bitter cold sears your flesh like knives",
      "Ice crystals form on your armor as the cold drains your strength",
    ],
    itemLoss: [
      "The frost ripped through your pack",
      "Your frozen fingers lost their grip",
    ],
  },
  volcano: {
    entry: [
      "Molten heat scorches your skin",
      "The ground erupts beneath your feet",
      "Superheated air singes your lungs",
    ],
    itemLoss: [
      "Lava sprayed across your backpack",
      "The heat melted your pack straps",
    ],
  },
  swamp: {
    entry: [
      "Fetid bog water seeps into your wounds",
      "Swamp gas chokes the life from you",
      "Disease-laden mire clings to your skin",
    ],
    itemLoss: [
      "Something slithered into your pack",
      "The swamp muck swallowed your belongings",
    ],
  },
  desert: {
    entry: [
      "Scorching sand blasts your exposed skin",
      "The blazing sun and poisoned wind tear at you",
      "Venomous sand storms lash your body",
    ],
    itemLoss: [
      "Sand vipers raided your pack",
      "The desert wind scattered your belongings",
    ],
  },
  forest: {
    entry: [
      "Toxic spores fill your lungs",
      "Venomous thorns rake your flesh",
      "The forest's curse weighs on your spirit",
    ],
    itemLoss: [
      "Thorny brambles tore through your pack",
      "A forest creature snatched from your bag",
    ],
  },
  shrine: {
    entry: [
      "Ancient curses seep into your soul",
      "Spectral energy rips at your life force",
      "The shrine's ward punishes the unworthy",
    ],
    itemLoss: [
      "A spectral hand rifled through your pack",
      "The cursed aura stripped something from you",
    ],
  },
  mountains: {
    entry: [
      "Loose shale and poisoned mist batter you",
      "The mountain's fury knocks the breath from you",
      "Treacherous rock and cursed wind tear at you",
    ],
    itemLoss: [
      "A rockslide scattered your gear",
      "The mountain wind tore items from your pack",
    ],
  },
  plateau: {
    entry: [
      "Howling winds tear at your body",
      "Lightning arcs across the exposed ground",
      "The thin air burns your lungs",
    ],
    itemLoss: [
      "The gale ripped items from your pack",
      "Lightning scorched your belongings",
    ],
  },
  hilly: {
    entry: [
      "Ambush! Ruffians strike from the ridgeline",
      "Treacherous terrain and hidden traps punish you",
      "The hills conceal deadly dangers",
    ],
    itemLoss: [
      "Bandits rifled through your pack",
      "A trap snatched items from your bag",
    ],
  },
  beach: {
    entry: [
      "Riptide and sea monsters drag you under",
      "The ocean's fury batters your body",
      "Venomous sea life lashes out at you",
    ],
    itemLoss: [
      "The current ripped items from your grip",
      "Crabs dragged something from your pack",
    ],
  },
  village: {
    entry: [
      "A coordinated ambush catches you off guard",
      "Shadowy figures strike from the alleys",
      "The village guards turn on you",
    ],
    itemLoss: [
      "Pickpockets slipped away with your gear",
      "The mob grabbed what they could from your pack",
    ],
  },
};

const FALLBACK_NARRATIVES = {
  entry: [
    "A hidden danger strikes without warning",
    "The region's curse bites deep into your flesh",
    "Poisonous energy surges through your body",
  ],
  itemLoss: [
    "Something snatched from your pack",
    "The chaos cost you a precious item",
  ],
};

function getNarrative(regionType: string, isItemLoss: boolean): string {
  const pool = TOXIC_NARRATIVES[regionType] ?? FALLBACK_NARRATIVES;
  const options = isItemLoss ? pool.itemLoss : pool.entry;
  return options[Math.floor(Math.random() * options.length)];
}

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

  // Calculate damage with role reduction (Warriors halve toxic damage)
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

  const region = getRegionInfo(regionId);
  const narrative = getNarrative(region.type, !!itemLost);
  const effectParts = [`−${damage} HP`];
  if (itemLost) effectParts.push("lost an item");
  const effectText = effectParts.join(" and ");

  await addRoomEvent(
    player.room_id,
    playerId,
    'TOXIC_DAMAGE',
    `${narrative} in ${region.name}`,
    effectText
  );

  return {
    damage,
    item_lost: itemLost,
    no_healing: toxicRegion.no_healing,
    narrative: `${narrative} — ${effectText}`,
  };
}
