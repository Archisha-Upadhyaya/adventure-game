import type { Player, Region, Point } from "@/types/game";
import { MOVEMENT_COST_DEFAULT, MOVEMENT_COST_ROGUE } from "@/data/game-rules";
import regionsData from "@/data/regions.json";

export function getRegions(): Region[] {
  return regionsData.regions as Region[];
}

export function getRegionById(regionId: string): Region | undefined {
  return getRegions().find((r) => r.id === regionId);
}

export function getRegionCenter(regionId: string): Point {
  const region = getRegionById(regionId);
  if (!region) return { x: 500, y: 400 };
  const xs = region.boundings.map((p) => p.x);
  const ys = region.boundings.map((p) => p.y);
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
}

export function isPointInPolygon(point: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x,
      yi = polygon[i].y;
    const xj = polygon[j].x,
      yj = polygon[j].y;
    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getRegionAtPoint(point: Point): Region | null {
  for (const region of getRegions()) {
    if (isPointInPolygon(point, region.boundings)) {
      return region;
    }
  }
  return null;
}

export function getMovementCost(player: Player): number {
  return player.role === "ROGUE" ? MOVEMENT_COST_ROGUE : MOVEMENT_COST_DEFAULT;
}

export function canMove(
  player: Player,
  targetRegionId: string
): { allowed: boolean; reason?: string } {
  if (player.hp <= 0) return { allowed: false, reason: "Player is defeated" };
  const cost = getMovementCost(player);
  if (player.hp <= cost) return { allowed: false, reason: "Not enough HP to move" };
  if (player.region_id === targetRegionId)
    return { allowed: false, reason: "Already in this region" };
  const region = getRegionById(targetRegionId);
  if (!region) return { allowed: false, reason: "Invalid region" };
  return { allowed: true };
}

export function getAdjacentRegions(regionId: string): Region[] {
  const region = getRegionById(regionId);
  if (!region) return [];
  const center = getRegionCenter(regionId);
  const threshold = 200; // pixels

  return getRegions().filter((r) => {
    if (r.id === regionId) return false;
    const rCenter = getRegionCenter(r.id);
    const dx = center.x - rCenter.x;
    const dy = center.y - rCenter.y;
    return Math.sqrt(dx * dx + dy * dy) < threshold;
  });
}

export function isAdjacent(regionIdA: string, regionIdB: string): boolean {
  const adjacent = getAdjacentRegions(regionIdA);
  return adjacent.some((r) => r.id === regionIdB);
}
