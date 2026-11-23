/**
 * Prepared world geometry: region polygons, Path2D caches, shared borders,
 * hit-testing and path-finding. Built once per page load (lazy singleton).
 */
import regionsData from "@/data/regions.json";
import type { Region, Point } from "@/utils/map-drawing";
import { hashString } from "./noise";

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number; }

export interface MapRegion {
  region: Region;
  id: string;
  type: string;
  name: string;
  poly: Point[];
  path: Path2D;
  bbox: Bounds;
  center: Point;
  seed: number;
  /** Rough radius (sqrt(area/pi)) in map units. */
  radius: number;
  /** Whether this region touches open water. */
  coastal: boolean;
}

export interface SharedBorder { a: string; b: string; pts: Point[]; }

export interface WorldGeometry {
  regions: MapRegion[];
  byId: Map<string, MapRegion>;
  bounds: Bounds;
  coastline: Point[][];
  coastPath: Path2D;
  landPath: Path2D;
  borders: SharedBorder[];
  borderPath: Path2D;
}

export function polyPath(pts: Point[], closed = true): Path2D {
  const p = new Path2D();
  if (pts.length === 0) return p;
  p.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) p.lineTo(pts[i].x, pts[i].y);
  if (closed) p.closePath();
  return p;
}

export function polyBounds(pts: Point[]): Bounds {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function pointInPoly(x: number, y: number, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = ax + dx * t - px, cy = ay + dy * t - py;
  return Math.sqrt(cx * cx + cy * cy);
}

export function distToPolyEdge(x: number, y: number, poly: Point[]): number {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const v = distToSegment(x, y, poly[j].x, poly[j].y, poly[i].x, poly[i].y);
    if (v < d) d = v;
  }
  return d;
}

export function distToPolyline(x: number, y: number, pts: Point[]): number {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const v = distToSegment(x, y, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
    if (v < d) d = v;
  }
  return d;
}

function polyArea(pts: Point[]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
  return Math.abs(a / 2);
}

const keyOf = (p: Point) => `${Math.round(p.x * 10)},${Math.round(p.y * 10)}`;

let cached: WorldGeometry | null = null;

export function getWorld(): WorldGeometry {
  if (cached) return cached;
  const raw = regionsData as unknown as {
    regions: Region[];
    coastline: Point[][];
    meta?: { bounds?: Bounds };
  };

  // Which polygon edges are shared (interior) vs coast.
  const edgeOwners = new Map<string, string[]>();
  for (const r of raw.regions) {
    const pts = r.boundings;
    for (let i = 0; i < pts.length; i++) {
      const a = keyOf(pts[i]), b = keyOf(pts[(i + 1) % pts.length]);
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      const arr = edgeOwners.get(k);
      if (arr) arr.push(r.id); else edgeOwners.set(k, [r.id]);
    }
  }

  const regions: MapRegion[] = raw.regions.map((r) => {
    const poly = r.boundings;
    const bbox = polyBounds(poly);
    let coastal = false;
    for (let i = 0; i < poly.length && !coastal; i++) {
      const a = keyOf(poly[i]), b = keyOf(poly[(i + 1) % poly.length]);
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      if ((edgeOwners.get(k)?.length ?? 0) < 2) coastal = true;
    }
    let center = r.center ?? { x: (bbox.minX + bbox.maxX) / 2, y: (bbox.minY + bbox.maxY) / 2 };
    if (!pointInPoly(center.x, center.y, poly)) {
      center = {
        x: poly.reduce((s, p) => s + p.x, 0) / Math.max(1, poly.length),
        y: poly.reduce((s, p) => s + p.y, 0) / Math.max(1, poly.length),
      };
    }
    return {
      region: r,
      id: r.id,
      type: r.type,
      name: r.name,
      poly,
      path: polyPath(poly),
      bbox,
      center,
      seed: hashString(`${r.id}:${r.name}`),
      radius: Math.sqrt(polyArea(poly) / Math.PI),
      coastal,
    };
  });
  const byId = new Map(regions.map((m) => [m.id, m]));

  // Shared borders: chain region A's edges that are also owned by B.
  const borders: SharedBorder[] = [];
  const seenPairs = new Set<string>();
  for (const ra of regions) {
    for (const nbId of ra.region.neighbors ?? []) {
      const pairKey = ra.id < nbId ? `${ra.id}|${nbId}` : `${nbId}|${ra.id}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      const pts = ra.poly;
      let cur: Point[] = [];
      const chains: Point[][] = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        const a = keyOf(p), b = keyOf(q);
        const k = a < b ? `${a}|${b}` : `${b}|${a}`;
        const owners = edgeOwners.get(k);
        if (owners && owners.includes(nbId)) {
          if (cur.length === 0) cur.push(p);
          cur.push(q);
        } else if (cur.length) {
          chains.push(cur);
          cur = [];
        }
      }
      if (cur.length) {
        // Merge wrap-around chain with the first one if contiguous.
        if (chains.length && keyOf(cur[cur.length - 1]) === keyOf(chains[0][0])) chains[0] = cur.concat(chains[0].slice(1));
        else chains.push(cur);
      }
      for (const c of chains) if (c.length >= 2) borders.push({ a: ra.id, b: nbId, pts: c });
    }
  }

  const coastline = raw.coastline ?? [];
  const coastPath = new Path2D();
  for (const loop of coastline) coastPath.addPath(polyPath(loop));
  const landPath = new Path2D();
  for (const m of regions) landPath.addPath(m.path);
  const borderPath = new Path2D();
  for (const b of borders) borderPath.addPath(polyPath(b.pts, false));

  let bounds: Bounds = raw.meta?.bounds ?? polyBounds(regions.flatMap((r) => r.poly));
  if (!Number.isFinite(bounds.minX)) bounds = { minX: 0, minY: 0, maxX: 1000, maxY: 700 };

  cached = { regions, byId, bounds, coastline, coastPath, landPath, borders, borderPath };
  return cached;
}

export function regionAt(world: WorldGeometry, x: number, y: number): MapRegion | null {
  for (let i = world.regions.length - 1; i >= 0; i--) {
    const m = world.regions[i];
    const b = m.bbox;
    if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) continue;
    if (pointInPoly(x, y, m.poly)) return m;
  }
  return null;
}

export function isOnLand(world: WorldGeometry, x: number, y: number): boolean {
  return regionAt(world, x, y) !== null;
}

/** Shortest hop path (inclusive of both ends) over region neighbours. */
export function bfsPath(world: WorldGeometry, from: string, to: string): string[] {
  if (from === to) return [from];
  const prev = new Map<string, string>();
  const q = [from];
  const seen = new Set([from]);
  while (q.length) {
    const cur = q.shift()!;
    for (const n of world.byId.get(cur)?.region.neighbors ?? []) {
      if (seen.has(n)) continue;
      seen.add(n);
      prev.set(n, cur);
      if (n === to) {
        const out = [to];
        let c = to;
        while (prev.has(c)) { c = prev.get(c)!; out.push(c); }
        return out.reverse();
      }
      q.push(n);
    }
  }
  return [from, to];
}

export function areNeighbors(world: WorldGeometry, a: string, b: string): boolean {
  return world.byId.get(a)?.region.neighbors.includes(b) ?? false;
}

/** Catmull-Rom sample of a polyline (uniform), returning a dense smooth polyline. */
export function catmullRom(pts: Point[], samplesPerSeg = 12): Point[] {
  if (pts.length < 3) return pts.slice();
  const out: Point[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Cumulative arc lengths for a polyline. */
export function arcLengths(pts: Point[]): number[] {
  const out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  return out;
}

/** Point + tangent at arc-length fraction u in [0,1]. */
export function sampleAt(pts: Point[], lens: number[], u: number): { x: number; y: number; dx: number; dy: number } {
  const total = lens[lens.length - 1] || 0;
  if (pts.length === 1 || total === 0) return { x: pts[0].x, y: pts[0].y, dx: 0, dy: 0 };
  const d = Math.max(0, Math.min(1, u)) * total;
  let i = 1;
  while (i < lens.length - 1 && lens[i] < d) i++;
  const seg = lens[i] - lens[i - 1] || 1;
  const t = (d - lens[i - 1]) / seg;
  const a = pts[i - 1], b = pts[i];
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx: b.x - a.x, dy: b.y - a.y };
}
