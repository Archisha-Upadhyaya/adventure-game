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

/* ------------------------------------------------------------------ *
 *  2D grid layout + shortest-path movement
 *
 *  Every region is placed in a 2D array by its position on the map:
 *      row = (centerY - 80) / 75      col = (centerX - 235) / 65
 *  This yields a clean integer grid (the map is a hex tiling, so a region
 *  sits at every (row, col) whose parity matches the row). A region's
 *  neighbours are the occupied cells one grid-step away — the two
 *  horizontal cells and the four diagonal cells:
 *      (0,±2)  (±1,±1)
 *  Movement cost = (number of regions crossed) × 5  (×3 for the Rogue),
 *  where the regions crossed is the BFS shortest-path hop count. The graph
 *  is built once and cached, so pathfinding is just an O(V+E) BFS.
 * ------------------------------------------------------------------ */

const GRID_ORIGIN_X = 235;
const GRID_ORIGIN_Y = 80;
const GRID_COL_STEP = 65;
const GRID_ROW_STEP = 75;
// Horizontal + diagonal neighbours of a cell, as [rowDelta, colDelta].
const GRID_NEIGHBOR_OFFSETS: [number, number][] = [
  [0, -2], [0, 2], [-1, -1], [-1, 1], [1, -1], [1, 1],
];

interface GridCell { row: number; col: number; }

let gridCoords: Map<string, GridCell> | null = null; // regionId -> {row,col}
let cellToRegion: Map<string, string> | null = null;  // "row,col" -> regionId
let adjacencyGraph: Map<string, Set<string>> | null = null;

function centerOf(region: Region): Point {
  // Prefer the precomputed center; fall back to the bounding-box midpoint.
  const c = (region as unknown as { center?: Point }).center;
  if (c) return c;
  const xs = region.boundings.map((p) => p.x);
  const ys = region.boundings.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

function buildGrid(): void {
  gridCoords = new Map();
  cellToRegion = new Map();
  for (const region of getRegions()) {
    const c = centerOf(region);
    const col = Math.round((c.x - GRID_ORIGIN_X) / GRID_COL_STEP);
    const row = Math.round((c.y - GRID_ORIGIN_Y) / GRID_ROW_STEP);
    gridCoords.set(region.id, { row, col });
    cellToRegion.set(`${row},${col}`, region.id);
  }
}

/** Grid coordinate of a region (row/col in the 2D map array). */
export function getGridCell(regionId: string): GridCell | null {
  if (!gridCoords) buildGrid();
  return gridCoords!.get(regionId) ?? null;
}

export function getAdjacencyGraph(): Map<string, Set<string>> {
  if (adjacencyGraph) return adjacencyGraph;
  if (!gridCoords || !cellToRegion) buildGrid();

  const graph = new Map<string, Set<string>>();
  for (const region of getRegions()) graph.set(region.id, new Set());

  for (const [id, cell] of gridCoords!) {
    for (const [dr, dc] of GRID_NEIGHBOR_OFFSETS) {
      const neighborId = cellToRegion!.get(`${cell.row + dr},${cell.col + dc}`);
      if (neighborId) graph.get(id)!.add(neighborId);
    }
  }
  adjacencyGraph = graph;
  return graph;
}

export function getNeighbors(regionId: string): string[] {
  return [...(getAdjacencyGraph().get(regionId) ?? [])];
}

/**
 * Shortest path between two regions through adjacent neighbours.
 * Returns the ordered list of region ids (including both endpoints), or
 * null if the regions are disconnected. The number of regions *crossed*
 * is `path.length - 1` (the hop count).
 */
export function findPath(fromId: string, toId: string): string[] | null {
  if (fromId === toId) return [fromId];
  const graph = getAdjacencyGraph();
  if (!graph.has(fromId) || !graph.has(toId)) return null;

  const prev = new Map<string, string>();
  const visited = new Set<string>([fromId]);
  const queue: string[] = [fromId];

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of graph.get(current) ?? []) {
      if (visited.has(next)) continue;
      visited.add(next);
      prev.set(next, current);
      if (next === toId) {
        // Reconstruct path
        const path = [toId];
        let step = toId;
        while (prev.has(step)) {
          step = prev.get(step)!;
          path.unshift(step);
        }
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}
