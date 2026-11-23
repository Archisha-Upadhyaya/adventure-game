import type { MovementResult } from '@/types/game';
import { MAX_HP } from '@/types/game';
import { getForestHealingBonus, getActualMaxHp } from '@/data/game-rules';
import { getPlayer, getWorldEntity, addRoomEvent, updatePlayer, getRoomPlayers } from './room-service';
import { resolveToxicRegion } from './toxic-service';
import { resolveHealing } from './healing-service';
import { checkHiddenItems } from './item-service';
import { checkBossProximity } from './combat-service';
import { checkTreasure } from './treasure-service';
import { getPlayerPosition, setPlayerPosition, saveMoveSnapshot, consumeItemEffect } from './game-state-store';
import { getNeighbors } from './movement';
import { spendAp } from './action-points';
import regionsData from '@/data/regions.json';

function getRegionDisplayName(regionId: string): string {
  const region = regionsData.regions.find((r) => r.id === regionId);
  return region?.name || `Region ${regionId}`;
}

function getRegionType(regionId: string): string {
  return regionsData.regions.find((r) => r.id === regionId)?.type || 'unknown';
}

/** Hunter passive: entering a Forest heals allies in the same or adjacent regions. */
async function applyHunterForestHealing(player: { id: string; role: string | null; room_id: string; username: string; inventory: any[] }, regionId: string): Promise<void> {
  if (player.role !== 'HUNTER' || getRegionType(regionId) !== 'forest') return;
  const healAmt = getForestHealingBonus(player.role as any, player.inventory as any);
  if (healAmt <= 0) return;

  const inRange = new Set([regionId, ...getNeighbors(regionId)]);
  const allies = await getRoomPlayers(player.room_id);
  for (const ally of allies) {
    if (ally.id === player.id || ally.hp <= 0) continue;
    const pos = getPlayerPosition(player.room_id, ally.id);
    if (!pos || !inRange.has(pos)) continue;
    const newHp = Math.min(getActualMaxHp(ally), ally.hp + healAmt);
    if (newHp > ally.hp) {
      await updatePlayer(ally.id, { hp: newHp });
      await addRoomEvent(player.room_id, player.id, 'FOREST_HEAL', `${player.username}'s presence in the forest healed ${ally.username} (+${newHp - ally.hp} HP)`, null);
    }
  }
}

export async function resolveMovement(
  playerId: string,
  targetRegionId: string,
  teleport = false
): Promise<MovementResult> {
  const player = await getPlayer(playerId);
  if (!player) throw new Error('Player not found');
  if (!player.role) throw new Error('Player has no role selected');
  if (player.hp <= 0) throw new Error('Player is dead');

  const currentRegionId = getPlayerPosition(player.room_id, playerId);
  if (!currentRegionId) throw new Error('Player has no current position');
  if (currentRegionId === targetRegionId) throw new Error('Already in this region');

  if (!teleport) {
    const neighbors = getNeighbors(currentRegionId);
    if (!neighbors.includes(targetRegionId)) {
      throw new Error('Can only move to adjacent regions');
    }
  }

  let apCost = 1;
  const freeMove = consumeItemEffect(player.room_id, playerId, 'free_move');
  if (freeMove) apCost = 0;
  const apSpend = apCost > 0 ? await spendAp(playerId, apCost) : { ap: player.ap, maxAp: player.ap };

  // Snapshot the pre-move state so the Mage's Rewind can undo this move.
  const worldEntity = await getWorldEntity(player.room_id);
  saveMoveSnapshot(player.room_id, playerId, {
    hp: player.hp,
    ap: player.ap,
    region_id: currentRegionId,
    inventory: [...player.inventory],
    hidden_items: worldEntity ? JSON.parse(JSON.stringify(worldEntity.hidden_items)) : [],
    quest_states: JSON.parse(JSON.stringify(player.quest_states ?? [])),
    wasTeleport: teleport,
  });

  const hpAfter = player.hp;

  // Update position + persist.
  setPlayerPosition(player.room_id, playerId, targetRegionId);
  await updatePlayer(playerId, { region_id: targetRegionId });

  await addRoomEvent(
    player.room_id,
    playerId,
    'MOVE',
    `${player.username} moved to ${getRegionDisplayName(targetRegionId)}`,
    `Spent ${apCost} AP`
  );

  // Destination effects only.
  let toxicEffect = null;
  let healingEffect = null;
  let itemFound = null;
  let bossDiscovered = false;

  if (worldEntity) {
    const toxicRegions = Array.isArray(worldEntity.toxic_regions) ? worldEntity.toxic_regions : [];
    const toxicRegion = toxicRegions.find((t: any) => t.region_id === targetRegionId);
    if (toxicRegion) {
      toxicEffect = await resolveToxicRegion(playerId, targetRegionId, worldEntity);
    }

    if (!toxicEffect?.no_healing) {
      const healingRegions = Array.isArray(worldEntity.healing_regions)
        ? worldEntity.healing_regions
        : (worldEntity.healing_regions as any)?.regions || [];
      const healingRegion = healingRegions.find((h: any) => h.region_id === targetRegionId);
      if (healingRegion) {
        healingEffect = await resolveHealing(playerId, targetRegionId, worldEntity);
      }
    }

    itemFound = await checkHiddenItems(playerId, targetRegionId, worldEntity);
    bossDiscovered = await checkBossProximity(playerId, targetRegionId, worldEntity);
    await checkTreasure(playerId, targetRegionId, worldEntity);
  }

  await applyHunterForestHealing(player, targetRegionId);

  // Fold destination effects into final HP.
  let finalHp = hpAfter;
  if (toxicEffect) finalHp = Math.max(0, finalHp - toxicEffect.damage);
  if (healingEffect) finalHp = healingEffect.hp_after;

  return {
    player_id: playerId,
    from_region: currentRegionId,
    to_region: targetRegionId,
    ap_cost: apCost,
    ap_after: apSpend.ap,
    hp_after: finalHp,
    teleport_hp_cost: 0,
    toxic_effect: toxicEffect,
    healing_effect: healingEffect,
    item_found: itemFound,
    boss_discovered: bossDiscovered,
    events: [],
  };
}
