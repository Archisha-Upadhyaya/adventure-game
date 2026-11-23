#!/usr/bin/env node
/**
 * Generates the organic continent geometry for src/data/regions.json.
 *
 *   node scripts/generate-map.mjs
 *
 * Each region keeps its id / name / type / healing / damage. This script
 * rewrites `center`, `boundings` (a fluid polygon) and `neighbors`, and the
 * top-level `coastline` loops + `meta` bounds.
 *
 * Method: a Voronoi diagram over hand-placed region sites plus a ring of
 * "water" sites (ocean + an inland bay). Land cells are the region cells; the
 * land/water boundary becomes a natural coastline. Every shared border is then
 * subdivided with seeded midpoint displacement so borders are wobbly but still
 * watertight (both neighbours use the identical polyline).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILE = path.join(ROOT, "src/data/regions.json");

// Hand-placed region sites: north = frozen/peaks, NE volcano + elf forest,
// centre shrine/woods/swamp, SW desert, south + east coasts with a bay
// flanked by Shipwreck Bay and Lighthouse Point.
const SITES = {
  1: [330, 75], 2: [480, 60], 3: [630, 95],
  4: [205, 160], 5: [395, 175], 6: [545, 185], 7: [760, 160],
  12: [895, 215],
  13: [170, 300], 8: [300, 265], 9: [450, 280], 10: [595, 275], 11: [730, 280],
  17: [830, 330], 18: [965, 310], 24: [1050, 400],
  14: [360, 370], 15: [505, 385], 16: [650, 375], 23: [935, 420], 22: [735, 455],
  19: [210, 430], 20: [355, 470], 21: [500, 490],
  25: [235, 550], 26: [400, 565], 27: [630, 545], 28: [785, 575], 29: [950, 545],
  30: [310, 630], 31: [530, 610], 32: [680, 630],
};

// Inland water sites: the bay between Coral Beach / Tide Pools / Lighthouse Point.
const BAY = [[848, 492], [868, 575]];

const BOX = { minX: 0, minY: -80, maxX: 1220, maxY: 800 };

// ---------- seeded rng ----------
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---------- sites ----------
const land = Object.entries(SITES).map(([id, [x, y]]) => ({ id, x, y, land: true }));
const water = BAY.map(([x, y], i) => ({ id: `w${i}`, x, y, land: false }));
{
  const rng = mulberry32(1337);
  let n = 0;
  for (let y = BOX.minY + 20; y < BOX.maxY; y += 46) {
    for (let x = BOX.minX + 20; x < BOX.maxX; x += 46) {
      const px = x + (rng() - 0.5) * 30, py = y + (rng() - 0.5) * 30;
      const d = Math.min(...land.map((s) => Math.hypot(s.x - px, s.y - py)));
      // Vary the coast distance with low-frequency noise so the shoreline has
      // headlands and coves instead of uniform scallops.
      const wobble = Math.sin(px * 0.011 + 1.3) * 14 + Math.sin(py * 0.017 + px * 0.006) * 12 + Math.sin((px + py) * 0.031) * 6;
      if (d > 108 + wobble) water.push({ id: `o${n++}`, x: px, y: py, land: false });
    }
  }
}
const sites = [...land, ...water];

// ---------- voronoi via half-plane clipping (edges labelled by neighbour) ----------
function clip(poly, a, b) {
  // keep points closer to a than b; poly = [{x,y,label}] where label = neighbour of edge v_i -> v_{i+1}
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, nx = b.x - a.x, ny = b.y - a.y;
  const side = (p) => (p.x - mx) * nx + (p.y - my) * ny; // <0 inside
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const sp = side(p), sq = side(q);
    if (sp <= 0) out.push({ x: p.x, y: p.y, label: p.label });
    if ((sp <= 0) !== (sq <= 0)) {
      const t = sp / (sp - sq);
      const ix = p.x + (q.x - p.x) * t, iy = p.y + (q.y - p.y) * t;
      // Entering clip line from inside -> the edge after this point lies on the bisector.
      out.push({ x: ix, y: iy, label: sp <= 0 ? b.id : p.label });
    }
  }
  return out;
}
function cellOf(s) {
  let poly = [
    { x: BOX.minX, y: BOX.minY, label: "box" }, { x: BOX.maxX, y: BOX.minY, label: "box" },
    { x: BOX.maxX, y: BOX.maxY, label: "box" }, { x: BOX.minX, y: BOX.maxY, label: "box" },
  ];
  const others = sites.filter((o) => o !== s).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
  for (const o of others) {
    if (poly.length === 0) break;
    // Skip sites that cannot affect the cell (farther than 2x the max cell radius).
    const r = Math.max(...poly.map((p) => Math.hypot(p.x - s.x, p.y - s.y)));
    if (Math.hypot(o.x - s.x, o.y - s.y) > 2 * r) break;
    poly = clip(poly, s, o);
  }
  return poly;
}

// ---------- vertex snapping ----------
const vkey = (x, y) => `${Math.round(x * 4) / 4},${Math.round(y * 4) / 4}`;
const vertexMap = new Map();
function snap(p) {
  // Merge vertices within 0.75px so shared corners are identical across cells.
  for (const [, v] of vertexMap) if (Math.abs(v.x - p.x) < 0.75 && Math.abs(v.y - p.y) < 0.75) return v;
  const v = { x: p.x, y: p.y, k: vkey(p.x, p.y) };
  vertexMap.set(v.k, v);
  return v;
}

const siteById = new Map(sites.map((s) => [s.id, s]));
const landCells = new Map();
for (const s of land) {
  const poly = cellOf(s).map((p) => ({ ...snap(p), label: p.label }));
  // drop degenerate consecutive duplicates
  const clean = poly.filter((p, i) => p.k !== poly[(i + 1) % poly.length].k);
  landCells.set(s.id, clean);
}

// ---------- displaced shared borders ----------
const edgeCache = new Map();
function displace(a, b, seedKey, coast) {
  const rng = mulberry32(hashStr(seedKey));
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const depth = coast ? (len > 40 ? 5 : len > 15 ? 4 : 2) : len > 90 ? 5 : len > 40 ? 4 : len > 15 ? 3 : 1;
  let pts = [a, b];
  let amp = coast ? 0.3 : 0.17;
  for (let d = 0; d < depth; d++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      const l = Math.hypot(q.x - p.x, q.y - p.y);
      const nx = -(q.y - p.y) / (l || 1), ny = (q.x - p.x) / (l || 1);
      const off = (rng() - 0.5) * 2 * amp * l;
      const t = 0.5 + (rng() - 0.5) * 0.2;
      next.push({ x: p.x + (q.x - p.x) * t + nx * off, y: p.y + (q.y - p.y) * t + ny * off }, q);
    }
    pts = next;
    amp *= coast ? 0.62 : 0.55;
  }
  return pts;
}
function borderPolyline(a, b, owner, other) {
  const coast = !siteById.get(other)?.land;
  const key = coast ? `coast:${a.k}|${b.k}` : `${[owner, other].sort().join("-")}`;
  // Canonical direction: lexicographic on vertex keys so both cells share the exact same points.
  const forward = a.k < b.k;
  const [s, e] = forward ? [a, b] : [b, a];
  const cacheKey = `${key}#${s.k}|${e.k}`;
  let pts = edgeCache.get(cacheKey);
  if (!pts) { pts = displace(s, e, cacheKey, coast); edgeCache.set(cacheKey, pts); }
  return forward ? pts : [...pts].reverse();
}

const round1 = (v) => Math.round(v * 10) / 10;
const out = {};
const neighborSets = new Map(land.map((s) => [s.id, new Set()]));
const coastSegments = [];
for (const [id, cell] of landCells) {
  const boundary = [];
  for (let i = 0; i < cell.length; i++) {
    const a = cell[i], b = cell[(i + 1) % cell.length];
    const other = a.label;
    const pl = borderPolyline(a, b, id, other);
    boundary.push(...pl.slice(0, -1));
    const otherSite = siteById.get(other);
    if (otherSite?.land && Math.hypot(b.x - a.x, b.y - a.y) > 6) neighborSets.get(id).add(other);
    if (!otherSite?.land) coastSegments.push(pl);
  }
  out[id] = boundary.map((p) => ({ x: round1(p.x), y: round1(p.y) }));
}

// Chain coast segments into closed loops.
function chain(segments) {
  const k = (p) => `${round1(p.x)},${round1(p.y)}`;
  const byStart = new Map();
  for (const seg of segments) byStart.set(k(seg[0]), seg);
  const used = new Set();
  const loops = [];
  for (const seg of segments) {
    if (used.has(seg)) continue;
    const loop = [];
    let cur = seg;
    while (cur && !used.has(cur)) {
      used.add(cur);
      loop.push(...cur.slice(0, -1));
      cur = byStart.get(k(cur[cur.length - 1]));
    }
    loops.push(loop.map((p) => ({ x: round1(p.x), y: round1(p.y) })));
  }
  return loops;
}
const coastline = chain(coastSegments);

// Symmetrise neighbours and verify connectivity.
for (const [id, set] of neighborSets) for (const n of set) neighborSets.get(n).add(id);
{
  const seen = new Set(["1"]); const q = ["1"];
  while (q.length) for (const n of neighborSets.get(q.shift())) if (!seen.has(n)) { seen.add(n); q.push(n); }
  if (seen.size !== land.length) throw new Error(`Map graph disconnected: reached ${seen.size}/${land.length}`);
}

const data = JSON.parse(fs.readFileSync(FILE, "utf8"));
let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
for (const loop of coastline) for (const p of loop) {
  minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
}
data.regions = data.regions.map((r) => {
  const [x, y] = SITES[r.id];
  return {
    id: r.id, name: r.name, type: r.type, healing: r.healing, damage: r.damage,
    center: { x, y },
    neighbors: [...neighborSets.get(r.id)].sort((a, b) => Number(a) - Number(b)),
    boundings: out[r.id],
  };
});
data.coastline = coastline;
data.meta = { bounds: { minX: Math.floor(minX), minY: Math.floor(minY), maxX: Math.ceil(maxX), maxY: Math.ceil(maxY) } };
fs.writeFileSync(FILE, JSON.stringify(data) + "\n");

console.log(`regions: ${data.regions.length}, coast loops: ${coastline.length} (${coastline.map((l) => l.length).join(", ")} pts)`);
console.log("bounds", data.meta.bounds);
for (const r of data.regions) console.log(r.id.padStart(2), r.name.padEnd(20), r.type.padEnd(10), "->", r.neighbors.join(","), `(${r.boundings.length} pts)`);
