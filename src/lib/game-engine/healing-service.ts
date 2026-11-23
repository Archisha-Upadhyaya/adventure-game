import type { Player, WorldEntity, HealingEffectResult } from '@/types/game';
import { Role, MAX_HP } from '@/types/game';
import { getActualMaxHp } from '@/data/game-rules';
import { getPlayer, addRoomEvent, updatePlayer } from './room-service';
import { isAbilityUsed, markAbilityUsed } from './game-state-store';
import regionsData from '@/data/regions.json';

function getRegionById(regionId: string) {
  return regionsData.regions.find((r) => r.id === regionId) ?? null;
}

const HEALING_NARRATIVES: Record<string, string[]> = {
  shrine: [
    "Ancient spirits wrap you in warm light",
    "The shrine's blessing flows through your veins",
    "Sacred energy mends your wounds",
  ],
  village: [
    "Village healers tend to your wounds",
    "A warm hearth and kind hands restore your strength",
    "The villagers share food and salves",
  ],
  forest: [
    "The forest's gentle magic soothes your pain",
    "Fresh springs and healing herbs restore you",
    "Nature's embrace mends your body",
  ],
  beach: [
    "Cool sea breeze and tidal pools refresh your body",
    "The ocean's calm restores your spirit",
    "Salt water and sunlight heal your wounds",
  ],
  mountains: [
    "Mountain springs purify your wounds",
    "The thin air carries healing mist",
    "Cave crystals emit a restorative glow",
  ],
  plateau: [
    "Wind spirits carry healing energy to you",
    "The open sky recharges your strength",
    "Highland herbs and fresh air restore you",
  ],
  hilly: [
    "Hidden hot springs ease your aches",
    "Wild herbs from the hillsides heal you",
    "A quiet glade offers rest and recovery",
  ],
  desert: [
    "An oasis spring quenches and heals you",
    "Desert blooms release healing pollen",
    "Ancient healing stones warm your body",
  ],
  frozen: [
    "A warm thermal vent thaws your frozen wounds",
    "Ice crystals dissolve into healing mist",
    "The cold sharpens your senses as warmth returns",
  ],
  volcano: [
    "Mineral-rich hot springs mend your flesh",
    "Volcanic clay soothes your burns",
    "The earth's inner fire restores your vitality",
  ],
  swamp: [
    "Swamp herbs, despite the stench, heal your wounds",
    "Murky waters surprisingly ease your pain",
    "Fungal poultices drawn from the bog restore you",
  ],
};

const FALLBACK_HEAL_NARRATIVES = [
  "A wave of warmth restores your strength",
  "Healing energy flows through you",
  "Your wounds close and your spirit lifts",
];

/**
 * Healing locations (Camp/Village/Temple/Shrine) restore HP on entry.
 * AP refreshes only at turn start; healing never restores AP.
 */
export async function resolveHealing(
  playerId: string,
  regionId: string,
  worldEntity: WorldEntity
): Promise<HealingEffectResult | null> {
  const player = await getPlayer(playerId);
  if (!player || !player.role) return null;
  const playerMaxHp = getActualMaxHp(player);
  if (player.hp >= playerMaxHp) return null;

  const healingRegions = Array.isArray(worldEntity.healing_regions)
    ? worldEntity.healing_regions
    : (worldEntity.healing_regions as any)?.regions || [];
  const healingRegion = healingRegions.find((h: any) => h.region_id === regionId);
  if (!healingRegion) return null;

  let totalHealing = healingRegion.healing;

  // Healer + the right relics top up the heal a little.
  const region = getRegionById(regionId);
  if (player.role === Role.HEALER && region?.type === 'shrine') {
    totalHealing += 10;
  }
  if (player.role === Role.HEALER && player.inventory.includes('divine_amulet')) {
    totalHealing += 10;
  }

  const newHp = Math.min(getActualMaxHp(player), player.hp + totalHealing);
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

  const regionType = region?.type ?? "unknown";
  const pool = HEALING_NARRATIVES[regionType] ?? FALLBACK_HEAL_NARRATIVES;
  const narrative = pool[Math.floor(Math.random() * pool.length)];

  return { healed: actualHealed, hp_after: newHp, narrative: `${narrative}: +${actualHealed} HP` };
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

  await updatePlayer(targetId, { hp: getActualMaxHp(target) });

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
  const newTargetHp = Math.min(getActualMaxHp(target), target.hp + amount);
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

/** HP a player would recover from a healing region. */
export function calculateRegionHealing(
  player: Player,
  region: { id: string; type: string; healing: number },
  healingRegions: { region_id: string; healing: number }[]
): number {
  let restore = region.healing;
  const healingRegion = healingRegions.find((h) => h.region_id === region.id);
  if (healingRegion) restore = healingRegion.healing;
  if (player.role === "HEALER" && region.type === "shrine") restore += 10;
  return restore;
}
