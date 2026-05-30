import type { Player, MovementResult, RoomEvent, WorldEntity } from '@/types/game';
import { Role } from '@/types/game';
import {
  getMovementCost,
} from '@/data/game-rules';
import { supabaseAdmin } from '@/lib/supabase';
import { getPlayer, getWorldEntity, addRoomEvent, updatePlayer } from './room-service';
import { resolveToxicRegion } from './toxic-service';
import { resolveHealing } from './healing-service';
import { checkHiddenItems } from './item-service';
import { checkBossProximity } from './combat-service';
import { checkTreasure } from './treasure-service';
import { getPlayerPosition, setPlayerPosition } from './game-state-store';
import regionsData from '@/data/regions.json';

function getRegionCenter(regionId: string): { x: number; y: number } | null {
  const region = regionsData.regions.find((r) => r.id === regionId);
  if (!region) return null;
  const cx = region.boundings.reduce((sum, p) => sum + p.x, 0) / region.boundings.length;
  const cy = region.boundings.reduce((sum, p) => sum + p.y, 0) / region.boundings.length;
  return { x: cx, y: cy };
}

function regionsAdjacent(regionIdA: string, regionIdB: string): boolean {
  const regionA = regionsData.regions.find((r) => r.id === regionIdA);
  const regionB = regionsData.regions.find((r) => r.id === regionIdB);
  if (!regionA || !regionB) return false;

  const getBBox = (boundings: { x: number; y: number }[]) => {
    const xs = boundings.map((p) => p.x);
    const ys = boundings.map((p) => p.y);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  };

  const a = getBBox(regionA.boundings);
  const b = getBBox(regionB.boundings);

  const tolerance = 100;
  const overlapX = a.minX <= b.maxX + tolerance && a.maxX >= b.minX - tolerance;
  const overlapY = a.minY <= b.maxY + tolerance && a.maxY >= b.minY - tolerance;

  return overlapX && overlapY;
}

export async function resolveMovement(
  playerId: string,
  targetRegionId: string
): Promise<MovementResult> {
  const player = await getPlayer(playerId);
  if (!player) throw new Error('Player not found');
  if (!player.role) throw new Error('Player has no role selected');
  if (player.hp <= 0) throw new Error('Player is dead');

  // Get current position from in-memory store
  const currentRegionId = getPlayerPosition(player.room_id, playerId);
  if (!currentRegionId) throw new Error('Player has no current position');

  // Check adjacency (Mage can teleport anywhere)
  if (player.role !== Role.MAGE) {
    if (!regionsAdjacent(currentRegionId, targetRegionId)) {
      throw new Error('Target region is not adjacent');
    }
  }

  // Calculate movement cost
  const hpCost = getMovementCost(player.role);

  if (player.hp < hpCost) throw new Error('Not enough HP to move');

  const hpAfter = player.hp - hpCost;

  // Update player position in memory
  setPlayerPosition(player.room_id, playerId, targetRegionId);

  // Update HP in database
  await updatePlayer(playerId, { hp: hpAfter });

  // Log movement event
  await addRoomEvent(
    player.room_id,
    playerId,
    'MOVE',
    `${player.username} entered region ${targetRegionId}`,
    `Lost ${hpCost} HP`
  );

  // Check region effects in order
  let toxicEffect = null;
  let healingEffect = null;
  let itemFound = null;
  let bossDiscovered = false;

  const worldEntity = await getWorldEntity(player.room_id);
  if (worldEntity) {
    // 1. Toxic region check
    const toxicRegions = Array.isArray(worldEntity.toxic_regions) ? worldEntity.toxic_regions : [];
    const toxicRegion = toxicRegions.find((t: any) => t.region_id === targetRegionId);
    if (toxicRegion) {
      toxicEffect = await resolveToxicRegion(playerId, targetRegionId, worldEntity);
    }

    // 2. Healing region check (if not in toxic no-healing zone)
    if (!toxicEffect?.no_healing) {
      const healingRegions = Array.isArray(worldEntity.healing_regions)
        ? worldEntity.healing_regions
        : (worldEntity.healing_regions as any)?.regions || [];
      const healingRegion = healingRegions.find((h: any) => h.region_id === targetRegionId);
      if (healingRegion) {
        healingEffect = await resolveHealing(playerId, targetRegionId, worldEntity);
      }
    }

    // 3. Hidden item check
    itemFound = await checkHiddenItems(playerId, targetRegionId, worldEntity);

    // 4. Boss proximity check
    bossDiscovered = await checkBossProximity(playerId, targetRegionId, worldEntity);

    // 5. Treasure check
    await checkTreasure(playerId, targetRegionId, worldEntity);
  }

  return {
    player_id: playerId,
    from_region: currentRegionId,
    to_region: targetRegionId,
    hp_cost: hpCost,
    hp_after: hpAfter,
    toxic_effect: toxicEffect,
    healing_effect: healingEffect,
    item_found: itemFound,
    boss_discovered: bossDiscovered,
    events: [],
  };
}
