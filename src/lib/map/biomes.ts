/**
 * Procedural biome painters. Each painter draws one region's features in map
 * units onto a context that is already scaled and clipped to the land mass.
 * Light comes from the top-left; every painter uses a seeded RNG so the
 * result is identical on every client and at every resolution.
 */
import type { Point } from "@/utils/map-drawing";
import { MapRegion, WorldGeometry, pointInPoly, distToPolyEdge, polyPath } from "./geometry";
import { Rng, rand, pick, fbm } from "./noise";
import { BiomePalette, mix, shade, rgba } from "./palette";
import type { SegmentIndex } from "./spatial";

export interface DynamicFeatures {
  lava: Path2D[];
  craters: { x: number; y: number; r: number }[];
  glows: { x: number; y: number; r: number; color: string; kind: "shrine" | "crystal" | "light" | "spore" }[];
  chimneys: Point[];
  mist: { regionId: string; density: number }[];
  snow: string[];
  lighthouse: Point | null;
  ponds: { x: number; y: number; r: number }[];
}

export function emptyFeatures(): DynamicFeatures {
  return { lava: [], craters: [], glows: [], chimneys: [], mist: [], snow: [], lighthouse: null, ponds: [] };
}

export interface PaintEnv {
  ctx: CanvasRenderingContext2D;
  world: WorldGeometry;
  m: MapRegion;
  pal: BiomePalette;
  rng: Rng;
  rivers: SegmentIndex;
  coast: SegmentIndex;
  fx: DynamicFeatures;
  /** Tall props (trees, peaks, houses...) collected for a global back-to-front pass. */
  props: Prop[];
}

export type Prop = { y: number; d: () => void };

const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/* ───────────────────────── primitive helpers ───────────────────────── */

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.01, r), 0, TAU);
  ctx.fill();
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU);
  ctx.fill();
}

function fillPoly(ctx: CanvasRenderingContext2D, pts: Point[]) {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fill();
}

function strokeLine(ctx: CanvasRenderingContext2D, pts: Point[]) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
}

/** Noisy closed blob around (x,y). */
function blob(rng: Rng, x: number, y: number, rx: number, ry: number, n = 12, wobble = 0.28): Point[] {
  const out: Point[] = [];
  const ph = rng() * TAU;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const k = 1 + (rng() - 0.5) * wobble * 2 + Math.sin(a * 2 + ph) * wobble * 0.4;
    out.push({ x: x + Math.cos(a) * rx * k, y: y + Math.sin(a) * ry * k });
  }
  return out;
}

function smoothBlobPath(pts: Point[]): Path2D {
  const p = new Path2D();
  const n = pts.length;
  if (n < 3) return p;
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const m0 = mid(pts[n - 1], pts[0]);
  p.moveTo(m0.x, m0.y);
  for (let i = 0; i < n; i++) {
    const c = pts[i], m = mid(c, pts[(i + 1) % n]);
    p.quadraticCurveTo(c.x, c.y, m.x, m.y);
  }
  p.closePath();
  return p;
}

function inside(m: MapRegion, x: number, y: number, margin = 0): boolean {
  if (!pointInPoly(x, y, m.poly)) return false;
  return margin <= 0 || distToPolyEdge(x, y, m.poly) >= margin;
}

interface ScatterOpts {
  margin?: number;
  jitter?: number;
  keepout?: { x: number; y: number; r: number }[];
  river?: number;
  coastMin?: number;
  coastMax?: number;
}

/** Jittered hex-grid scatter inside the region, sorted back-to-front. */
function scatter(env: PaintEnv, spacing: number, o: ScatterOpts = {}): Point[] {
  const { m, rng } = env;
  const b = m.bbox;
  const jit = o.jitter ?? 0.8;
  const out: Point[] = [];
  let row = 0;
  for (let y = b.minY + spacing * 0.4; y < b.maxY; y += spacing * 0.866, row++) {
    for (let x = b.minX + (row % 2) * spacing * 0.5; x < b.maxX; x += spacing) {
      const px = x + (rng() - 0.5) * spacing * jit;
      const py = y + (rng() - 0.5) * spacing * jit;
      if (!pointInPoly(px, py, m.poly)) continue;
      if (o.margin && distToPolyEdge(px, py, m.poly) < o.margin) continue;
      if (o.keepout && o.keepout.some((k) => (px - k.x) ** 2 + (py - k.y) ** 2 < k.r * k.r)) continue;
      if (o.river && env.rivers.dist(px, py, o.river + 4) < o.river + 2.2) continue;
      if (o.coastMin !== undefined || o.coastMax !== undefined) {
        const lim = Math.max(o.coastMin ?? 0, o.coastMax ?? 0) + 1;
        const d = env.coast.dist(px, py, lim);
        if (o.coastMin !== undefined && d < o.coastMin) continue;
        if (o.coastMax !== undefined && d > o.coastMax) continue;
      }
      out.push({ x: px, y: py });
    }
  }
  out.sort((a, c) => a.y - c.y);
  return out;
}

function randomInside(env: PaintEnv, margin = 4, tries = 40): Point {
  const { m, rng } = env;
  const b = m.bbox;
  for (let i = 0; i < tries; i++) {
    const x = rand(rng, b.minX, b.maxX), y = rand(rng, b.minY, b.maxY);
    if (inside(m, x, y, margin)) return { x, y };
  }
  return { ...m.center };
}

/** A structure anchor offset from the region centre so tokens stand in front of it. */
export function findAnchor(m: MapRegion, minEdge = 14): Point {
  const offs: [number, number][] = [[0, -27], [16, -24], [-16, -24], [26, -12], [-26, -12], [0, -18], [22, 4], [-22, 4], [0, -10]];
  for (const [dx, dy] of offs) {
    const x = m.center.x + dx, y = m.center.y + dy;
    if (inside(m, x, y, minEdge)) return { x, y };
  }
  for (const [dx, dy] of offs) {
    const x = m.center.x + dx, y = m.center.y + dy;
    if (inside(m, x, y, minEdge * 0.5)) return { x, y };
  }
  return { ...m.center };
}

export function drawProps(props: Prop[]) {
  props.sort((a, b) => a.y - b.y);
  for (const p of props) p.d();
}

function speckle(env: PaintEnv, count: number, rMin: number, rMax: number, colors: string[], alpha: number) {
  const { ctx, m, rng } = env;
  const b = m.bbox;
  for (let i = 0; i < count; i++) {
    const x = rand(rng, b.minX, b.maxX), y = rand(rng, b.minY, b.maxY);
    const r = rand(rng, rMin, rMax);
    const c = pick(rng, colors);
    ctx.fillStyle = rgba(c, alpha * rand(rng, 0.5, 1));
    ellipse(ctx, x, y, r, r * rand(rng, 0.55, 1), rng() * TAU);
  }
}

function groundShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a = 0.3) {
  ctx.fillStyle = `rgba(12,10,20,${a})`;
  ellipse(ctx, x, y, rx, ry);
}

/* ───────────────────────── reusable props ───────────────────────── */

interface Canopy { dark: string; mid: string; light: string; hi: string }

function roundTree(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, c: Canopy, rng: Rng) {
  groundShadow(ctx, x + r * 0.7, y + r * 0.05, r * 1.15, r * 0.5, 0.32);
  ctx.fillStyle = "#3a2817";
  ctx.fillRect(x - r * 0.12, y - r * 0.7, r * 0.24, r * 0.75);
  const cy = y - r * 1.05;
  const j = () => (rng() - 0.5) * r * 0.16;
  ctx.fillStyle = c.dark;
  circle(ctx, x + j(), cy, r);
  circle(ctx, x - r * 0.55 + j(), cy + r * 0.25, r * 0.7);
  circle(ctx, x + r * 0.58 + j(), cy + r * 0.28, r * 0.72);
  ctx.fillStyle = c.mid;
  circle(ctx, x - r * 0.16, cy - r * 0.14, r * 0.78);
  circle(ctx, x - r * 0.62, cy + r * 0.12, r * 0.48);
  ctx.fillStyle = c.light;
  circle(ctx, x - r * 0.34, cy - r * 0.36, r * 0.46);
  ctx.fillStyle = c.hi;
  circle(ctx, x - r * 0.46, cy - r * 0.5, r * 0.17);
}

function pineTree(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, w: number, c: Canopy, snow = false) {
  groundShadow(ctx, x + w * 0.9, y + w * 0.05, w * 1.35, w * 0.42, 0.3);
  ctx.fillStyle = "#3a2817";
  ctx.fillRect(x - w * 0.1, y - h * 0.18, w * 0.2, h * 0.2);
  for (let k = 0; k < 3; k++) {
    const base = y - h * 0.12 - k * h * 0.24;
    const tw = w * (1 - k * 0.24);
    const top = base - h * 0.46;
    ctx.fillStyle = c.dark;
    fillPoly(ctx, [{ x, y: top }, { x: x - tw, y: base }, { x: x + tw, y: base }]);
    ctx.fillStyle = c.light;
    fillPoly(ctx, [{ x, y: top }, { x: x - tw, y: base }, { x: x - tw * 0.1, y: base - h * 0.04 }]);
    if (snow) {
      ctx.fillStyle = "#f2f7fb";
      fillPoly(ctx, [{ x, y: top }, { x: x - tw * 0.72, y: base - h * 0.12 }, { x: x - tw * 0.2, y: base - h * 0.16 }, { x: x + tw * 0.35, y: base - h * 0.2 }]);
    }
  }
}

function rock(ctx: CanvasRenderingContext2D, rng: Rng, x: number, y: number, r: number, col: string) {
  groundShadow(ctx, x + r * 0.45, y + r * 0.2, r * 1.1, r * 0.45, 0.28);
  const pts = blob(rng, x, y - r * 0.4, r, r * 0.75, 7, 0.22);
  ctx.fillStyle = shade(col, -0.25);
  fillPoly(ctx, pts);
  ctx.fillStyle = col;
  fillPoly(ctx, pts.map((p) => ({ x: lerp(p.x, x - r * 0.25, 0.25), y: lerp(p.y, y - r * 0.65, 0.25) })));
  ctx.fillStyle = shade(col, 0.3);
  ellipse(ctx, x - r * 0.35, y - r * 0.75, r * 0.32, r * 0.18, -0.4);
}

function palm(ctx: CanvasRenderingContext2D, rng: Rng, x: number, y: number, h: number) {
  const lean = (rng() - 0.5) * h * 0.5;
  groundShadow(ctx, x + h * 0.45, y + h * 0.05, h * 0.55, h * 0.16, 0.25);
  const tx = x + lean, ty = y - h;
  ctx.strokeStyle = "#7a5a34";
  ctx.lineWidth = h * 0.09;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + lean * 0.2, y - h * 0.6, tx, ty);
  ctx.stroke();
  ctx.strokeStyle = "#a07c4c";
  ctx.lineWidth = h * 0.035;
  ctx.beginPath();
  ctx.moveTo(x - h * 0.02, y);
  ctx.quadraticCurveTo(x + lean * 0.2 - h * 0.02, y - h * 0.6, tx - h * 0.02, ty);
  ctx.stroke();
  const fronds = 6;
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * TAU + rng() * 0.4;
    const len = h * rand(rng, 0.45, 0.62);
    const ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len * 0.55 + len * 0.25;
    const cx = tx + Math.cos(a) * len * 0.5, cy = ty + Math.sin(a) * len * 0.3 - len * 0.18;
    ctx.strokeStyle = i % 2 ? "#2f6b2a" : "#3f8a35";
    ctx.lineWidth = h * 0.11;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
    ctx.stroke();
    ctx.strokeStyle = "#6fb24c";
    ctx.lineWidth = h * 0.035;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(cx, cy - h * 0.02, ex, ey);
    ctx.stroke();
  }
  ctx.fillStyle = "#5a3d1f";
  circle(ctx, tx + h * 0.03, ty + h * 0.04, h * 0.05);
}

function pond(env: PaintEnv, x: number, y: number, rx: number, ry: number, colors: { rim: string; deep: string; shallow: string }) {
  const { ctx, rng, fx } = env;
  const pts = blob(rng, x, y, rx, ry, 14, 0.18);
  const path = smoothBlobPath(pts);
  const rimPts = pts.map((p) => ({ x: x + (p.x - x) * 1.18, y: y + (p.y - y) * 1.22 }));
  ctx.fillStyle = colors.rim;
  ctx.fill(smoothBlobPath(rimPts));
  const g = ctx.createRadialGradient(x - rx * 0.2, y - ry * 0.2, 0, x, y, Math.max(rx, ry));
  g.addColorStop(0, colors.deep);
  g.addColorStop(0.7, mix(colors.deep, colors.shallow, 0.6));
  g.addColorStop(1, colors.shallow);
  ctx.fillStyle = g;
  ctx.fill(path);
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 0.35;
  for (let i = 0; i < 3; i++) {
    const yy = y - ry * 0.3 + i * ry * 0.3;
    ctx.beginPath();
    ctx.moveTo(x - rx * 0.4 + rng() * rx * 0.2, yy);
    ctx.lineTo(x + rx * 0.1 + rng() * rx * 0.2, yy);
    ctx.stroke();
  }
  fx.ponds.push({ x, y, r: Math.max(rx, ry) });
}

function grassTuft(ctx: CanvasRenderingContext2D, rng: Rng, x: number, y: number, s: number, col: string) {
  ctx.strokeStyle = col;
  ctx.lineWidth = s * 0.16;
  ctx.lineCap = "round";
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + (i - 1.5) * 0.35 + (rng() - 0.5) * 0.2;
    ctx.beginPath();
    ctx.moveTo(x + (i - 1.5) * s * 0.12, y);
    ctx.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
    ctx.stroke();
  }
}

/* ───────────────────────── mountains ───────────────────────── */

interface RockPal { light: string; mid: string; dark: string; snow: string; snowShade: string; ink: string }

function mountain(ctx: CanvasRenderingContext2D, rng: Rng, x: number, y: number, h: number, w: number, p: RockPal, snowDepth: number) {
  const ax = x + (rng() - 0.5) * w * 0.3, ay = y - h;
  const jx = () => (rng() - 0.5) * w * 0.14, jy = () => (rng() - 0.5) * h * 0.08;
  const L: Point[] = [{ x: x - w, y }];
  for (let i = 1; i < 4; i++) { const t = i / 4; L.push({ x: lerp(x - w, ax, t) + jx(), y: lerp(y, ay, t) + jy() }); }
  const R: Point[] = [];
  for (let i = 1; i < 4; i++) { const t = i / 4; R.push({ x: lerp(ax, x + w, t) + jx(), y: lerp(ay, y, t) + jy() }); }
  R.push({ x: x + w, y });
  const apex = { x: ax, y: ay };
  const sil = [...L, apex, ...R];
  const ridge: Point[] = [];
  for (let i = 1; i < 4; i++) { const t = i / 4; ridge.push({ x: lerp(ax, x + w * 0.1, t) + jx() * 0.8, y: lerp(ay, y, t) }); }
  ridge.push({ x: x + w * 0.1, y });
  const lit = [...L, apex, ...ridge];

  // cast shadow on the ground, down-right
  ctx.fillStyle = "rgba(18,16,30,0.22)";
  fillPoly(ctx, [{ x: x + w * 0.05, y }, apex, { x: x + w + h * 0.5, y: y + h * 0.12 }, { x: x + w * 0.2, y: y + h * 0.16 }]);
  ctx.fillStyle = p.dark;
  fillPoly(ctx, sil);
  const g = ctx.createLinearGradient(ax, ay, x - w, y);
  g.addColorStop(0, p.light);
  g.addColorStop(1, p.mid);
  ctx.fillStyle = g;
  fillPoly(ctx, lit);
  // gullies on the lit face
  ctx.strokeStyle = rgba(p.dark, 0.45);
  ctx.lineWidth = Math.max(0.2, w * 0.035);
  for (let i = 0; i < 3; i++) {
    const t = rand(rng, 0.2, 0.6);
    const sx = lerp(ax, x + w * 0.1, t), sy = lerp(ay, y, t);
    strokeLine(ctx, [{ x: sx, y: sy }, { x: sx - w * rand(rng, 0.15, 0.3), y: sy + h * rand(rng, 0.15, 0.3) }, { x: sx - w * rand(rng, 0.3, 0.5), y: Math.min(y, sy + h * rand(rng, 0.3, 0.5)) }]);
  }
  // snow cap
  const yS = ay + h * snowDepth;
  const band: Point[] = [{ x: x - w - 1, y: ay - 2 }, { x: x + w + 1, y: ay - 2 }, { x: x + w + 1, y: yS }];
  for (let k = 7; k >= 0; k--) band.push({ x: lerp(x - w, x + w, k / 7), y: yS + (k % 2 ? h * 0.1 : -h * 0.05) + (rng() - 0.5) * h * 0.1 });
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(sil[0].x, sil[0].y);
  for (const q of sil) ctx.lineTo(q.x, q.y);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = p.snowShade;
  fillPoly(ctx, band);
  ctx.beginPath();
  ctx.moveTo(lit[0].x, lit[0].y);
  for (const q of lit) ctx.lineTo(q.x, q.y);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = p.snow;
  fillPoly(ctx, band);
  ctx.restore();
  // ink + rim light
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = Math.max(0.18, w * 0.03);
  ctx.lineJoin = "round";
  strokeLine(ctx, sil);
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.lineWidth = Math.max(0.15, w * 0.025);
  strokeLine(ctx, [L[2], L[3], apex]);
}

function paintMountains(env: PaintEnv) {
  const { ctx, m, pal, rng } = env;
  speckle(env, Math.round(m.radius * 6), 0.3, 1.1, [shade(pal.base, -0.3), shade(pal.base, 0.2)], 0.35);
  const twilight = m.name === "Twilight Mountains";
  const p: RockPal = {
    light: shade(pal.tones[2], 0.28),
    mid: pal.tones[1],
    dark: shade(pal.tones[3], -0.22),
    snow: twilight ? "#f3eefc" : "#f4f8fb",
    snowShade: twilight ? "#b3a6d0" : "#b4c4d8",
    ink: "rgba(28,24,34,0.45)",
  };
  const keep = [{ x: m.center.x, y: m.center.y - 4, r: 12 }];
  const props: Prop[] = [];
  for (const q of scatter(env, 12.5, { margin: 4, keepout: keep, river: 2.5, jitter: 0.95 })) {
    const h = rand(rng, 10, 21), w = h * rand(rng, 0.7, 0.98);
    const sd = rand(rng, 0.32, 0.48);
    props.push({ y: q.y, d: () => mountain(ctx, rng, q.x, q.y + h * 0.3, h, w, p, sd) });
  }
  for (const q of scatter(env, 9, { margin: 2, keepout: keep, jitter: 1 })) {
    if (rng() > 0.35) continue;
    const r = rand(rng, 0.8, 1.6);
    props.push({ y: q.y, d: () => rock(ctx, rng, q.x, q.y, r, pal.tones[2]) });
  }
  // Props consume rng while drawing; deterministic because the sort order is fixed.
  env.props.push(...props);
}

/* ───────────────────────── forest ───────────────────────── */

function mushroom(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, cap: string) {
  groundShadow(ctx, x + s * 0.4, y, s * 0.9, s * 0.3, 0.25);
  ctx.fillStyle = "#efe4cc";
  ctx.fillRect(x - s * 0.18, y - s * 0.9, s * 0.36, s * 0.9);
  ctx.fillStyle = shade(cap, -0.25);
  ellipse(ctx, x, y - s * 0.95, s * 0.75, s * 0.45);
  ctx.fillStyle = cap;
  ellipse(ctx, x - s * 0.1, y - s * 1.05, s * 0.62, s * 0.36);
  ctx.fillStyle = "rgba(255,250,235,0.9)";
  circle(ctx, x - s * 0.3, y - s * 1.1, s * 0.1);
  circle(ctx, x + s * 0.15, y - s * 1.18, s * 0.08);
  circle(ctx, x + s * 0.32, y - s * 0.98, s * 0.07);
}

function paintForest(env: PaintEnv) {
  const { ctx, m, pal, rng, fx } = env;
  const name = m.name;
  const glade = name === "Emerald Glade", mush = name === "Mushroom Grove", elder = name === "Elder Elf Forest", whisper = name === "Whispering Woods";
  speckle(env, Math.round(m.radius * 5), 0.6, 1.8, [shade(pal.base, -0.3), shade(pal.base, -0.15)], 0.45);
  const keep = [{ x: m.center.x, y: m.center.y - 3, r: glade ? 20 : 10 }];

  if (glade) {
    const g = ctx.createRadialGradient(m.center.x, m.center.y - 4, 0, m.center.x, m.center.y - 4, 24);
    g.addColorStop(0, "rgba(160,214,110,0.85)");
    g.addColorStop(0.7, "rgba(120,190,90,0.5)");
    g.addColorStop(1, "rgba(120,190,90,0)");
    ctx.fillStyle = g;
    ctx.fillRect(m.center.x - 26, m.center.y - 30, 52, 52);
    for (let i = 0; i < 70; i++) {
      const a = rng() * TAU, r = Math.sqrt(rng()) * 18;
      ctx.fillStyle = pick(rng, ["#fff8e1", "#ffe27a", "#f9a8d4", "#c4b5fd"]);
      circle(ctx, m.center.x + Math.cos(a) * r, m.center.y - 4 + Math.sin(a) * r * 0.8, rand(rng, 0.2, 0.42));
    }
  }

  const tones = pal.tones;
  const canopies: Canopy[] = [
    { dark: shade(tones[3], -0.1), mid: tones[2], light: shade(tones[4], 0.2), hi: mix(pal.accent, "#ffffff", 0.2) },
    { dark: shade(tones[0], -0.15), mid: tones[1], light: shade(tones[2], 0.25), hi: pal.accent },
    { dark: shade(tones[3], -0.2), mid: shade(tones[4], -0.05), light: shade(tones[4], 0.3), hi: mix(pal.accent, "#e9f5a0", 0.4) },
  ];
  if (whisper) canopies.push({ dark: "#16302f", mid: "#22473f", light: "#3c6a58", hi: "#7fb39a" });
  if (elder) canopies.push({ dark: "#24401c", mid: "#3e6b2a", light: "#7aa346", hi: "#f1d77a" });
  if (mush) canopies.push({ dark: "#2a2f2a", mid: "#3d4a37", light: "#5f6d4c", hi: "#c4b5fd" });
  const pineC: Canopy = { dark: whisper ? "#132a28" : shade(tones[3], -0.25), mid: tones[0], light: whisper ? "#2c5249" : shade(tones[1], 0.12), hi: pal.accent };
  const pinePct = whisper ? 0.6 : elder ? 0.15 : mush ? 0.25 : 0.35;

  const props: Prop[] = [];
  for (const q of scatter(env, elder ? 5.4 : 4.3, { margin: 2, keepout: keep, river: 2 })) {
    const r = rand(rng, 2.2, 3.2) * (elder ? 1.35 : 1);
    const c = pick(rng, canopies);
    const isPine = rng() < pinePct;
    if (isPine) props.push({ y: q.y, d: () => pineTree(ctx, q.x, q.y, r * 2.7, r * 0.95, pineC) });
    else props.push({ y: q.y, d: () => roundTree(ctx, q.x, q.y, r, c, rng) });
    if (mush && rng() < 0.1) {
      const mx = q.x + rand(rng, -2, 2), my = q.y + rand(rng, 1, 2.5), ms = rand(rng, 0.8, 1.3);
      const cap = pick(rng, ["#d6453d", "#e8833a", "#b04ad6"]);
      props.push({ y: my, d: () => mushroom(ctx, mx, my, ms, cap) });
    }
  }
  if (mush) {
    for (let i = 0; i < 6; i++) {
      const p = randomInside(env, 8);
      const s = rand(rng, 2.6, 4.2);
      const cap = pick(rng, ["#c03a52", "#8b4ad6", "#d6683a"]);
      props.push({ y: p.y, d: () => mushroom(ctx, p.x, p.y, s, cap) });
      fx.glows.push({ x: p.x, y: p.y - s, r: s * 2.4, color: "#c084fc", kind: "spore" });
    }
  }
  if (elder) {
    for (let i = 0; i < 7; i++) {
      const p = randomInside(env, 8);
      fx.glows.push({ x: p.x, y: p.y - 3, r: 3.5, color: "#ffd27a", kind: "light" });
    }
  }
  env.props.push(...props);
}

/* ───────────────────────── frozen ───────────────────────── */

function crack(ctx: CanvasRenderingContext2D, rng: Rng, x: number, y: number, a: number, len: number, depth: number) {
  const pts: Point[] = [{ x, y }];
  let cx = x, cy = y, ca = a;
  const steps = Math.max(2, Math.round(len / 2));
  for (let i = 0; i < steps; i++) {
    ca += (rng() - 0.5) * 0.8;
    cx += Math.cos(ca) * 2;
    cy += Math.sin(ca) * 2;
    pts.push({ x: cx, y: cy });
    if (depth > 0 && rng() < 0.18) crack(ctx, rng, cx, cy, ca + (rng() < 0.5 ? -1 : 1) * rand(rng, 0.5, 1.1), len * 0.5, depth - 1);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 0.5;
  strokeLine(ctx, pts.map((p) => ({ x: p.x - 0.3, y: p.y - 0.3 })));
  ctx.strokeStyle = "rgba(96,136,176,0.65)";
  ctx.lineWidth = 0.35;
  strokeLine(ctx, pts);
}

function iceSpire(ctx: CanvasRenderingContext2D, x: number, y: number, h: number) {
  const w = h * 0.28;
  groundShadow(ctx, x + h * 0.35, y + 0.2, h * 0.5, h * 0.12, 0.22);
  const top = { x: x + h * 0.05, y: y - h };
  ctx.fillStyle = "#8fbfdc";
  fillPoly(ctx, [top, { x: x + w, y: y - h * 0.3 }, { x: x + w * 0.6, y }, { x: x - w * 0.6, y }, { x: x - w, y: y - h * 0.25 }]);
  ctx.fillStyle = "#e9f7ff";
  fillPoly(ctx, [top, { x: x - w, y: y - h * 0.25 }, { x: x - w * 0.6, y }, { x: x, y }]);
  ctx.fillStyle = "#c3e4f5";
  fillPoly(ctx, [top, { x, y }, { x: x + w * 0.25, y: y - h * 0.4 }]);
  ctx.strokeStyle = "rgba(60,100,140,0.5)";
  ctx.lineWidth = 0.2;
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(x + w, y - h * 0.3);
  ctx.lineTo(x + w * 0.6, y);
  ctx.lineTo(x - w * 0.6, y);
  ctx.lineTo(x - w, y - h * 0.25);
  ctx.closePath();
  ctx.stroke();
}

function paintFrozen(env: PaintEnv) {
  const { ctx, m, rng, fx } = env;
  const b = m.bbox;
  // wind-carved drifts
  for (let i = 0; i < Math.round(m.radius * 1.4); i++) {
    const x = rand(rng, b.minX, b.maxX), y = rand(rng, b.minY, b.maxY);
    const len = rand(rng, 5, 13), bend = rand(rng, -2, 2);
    ctx.strokeStyle = "rgba(150,180,212,0.5)";
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len / 2, y + bend, x + len, y);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y - 0.6);
    ctx.quadraticCurveTo(x + len / 2, y + bend - 0.6, x + len, y - 0.6);
    ctx.stroke();
  }
  speckle(env, Math.round(m.radius * 3), 0.6, 2.2, ["#b9cfe4", "#ffffff"], 0.35);
  for (let i = 0; i < 7; i++) {
    const p = randomInside(env, 6);
    crack(ctx, rng, p.x, p.y, rng() * TAU, rand(rng, 10, 22), 2);
  }
  // frozen pond
  const pp = randomInside(env, 14);
  if (env.rivers.dist(pp.x, pp.y, 12) >= 10 && Math.hypot(pp.x - m.center.x, pp.y - m.center.y) > 14) {
    const rx = rand(rng, 6, 9);
    pond(env, pp.x, pp.y, rx, rx * 0.6, { rim: "rgba(255,255,255,0.8)", deep: "#9cc7e2", shallow: "#d6ecf7" });
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 0.3;
    for (let k = 0; k < 4; k++) {
      const a = rng() * TAU;
      strokeLine(ctx, [{ x: pp.x, y: pp.y }, { x: pp.x + Math.cos(a) * rx * 0.8, y: pp.y + Math.sin(a) * rx * 0.5 }]);
    }
  }
  const keep = [{ x: m.center.x, y: m.center.y - 4, r: 11 }];
  const props: Prop[] = [];
  if (m.name === "Frozen Peaks") {
    const p: RockPal = { light: "#f6fafd", mid: "#cdd9e6", dark: "#8496ad", snow: "#ffffff", snowShade: "#c2d3e6", ink: "rgba(40,60,90,0.4)" };
    for (const q of scatter(env, 12, { margin: 5, keepout: keep, river: 2, jitter: 0.9 })) {
      if (rng() < 0.3) continue;
      const h = rand(rng, 9, 16), w = h * rand(rng, 0.7, 0.95);
      const sd = rand(rng, 0.45, 0.62);
      props.push({ y: q.y, d: () => mountain(ctx, rng, q.x, q.y + h * 0.3, h, w, p, sd) });
    }
  }
  const pineC: Canopy = { dark: "#1f3a40", mid: "#2b4e52", light: "#3d6a6c", hi: "#ffffff" };
  for (let c = 0; c < 6; c++) {
    const cc = randomInside(env, 8);
    if (Math.hypot(cc.x - m.center.x, cc.y - m.center.y) < 14) continue;
    const n = 3 + Math.floor(rng() * 6);
    for (let i = 0; i < n; i++) {
      const x = cc.x + rand(rng, -6, 6), y = cc.y + rand(rng, -4, 4);
      if (!inside(m, x, y, 2)) continue;
      const h = rand(rng, 4.5, 7);
      props.push({ y, d: () => pineTree(ctx, x, y, h, h * 0.36, pineC, true) });
    }
  }
  for (const q of scatter(env, 16, { margin: 5, keepout: keep, river: 2 })) {
    if (rng() > 0.4) continue;
    const h = rand(rng, 5, 10);
    props.push({ y: q.y, d: () => iceSpire(ctx, q.x, q.y, h) });
    if (rng() < 0.5) fx.glows.push({ x: q.x, y: q.y - h * 0.6, r: h * 0.6, color: "#bfe9ff", kind: "crystal" });
  }
  env.props.push(...props);
  fx.snow.push(m.id);
}

/* ───────────────────────── volcano ───────────────────────── */

function cone(ctx: CanvasRenderingContext2D, rng: Rng, x: number, y: number, h: number) {
  const w = h * 1.25, rim = h * 0.22;
  ctx.fillStyle = "rgba(10,6,8,0.35)";
  fillPoly(ctx, [{ x: x + rim, y: y - h }, { x: x + w, y }, { x: x + w + h * 0.6, y: y + h * 0.12 }, { x: x, y: y + h * 0.1 }]);
  const body = new Path2D();
  body.moveTo(x - w, y);
  body.quadraticCurveTo(x - w * 0.35, y - h * 0.3, x - rim, y - h);
  body.lineTo(x + rim, y - h);
  body.quadraticCurveTo(x + w * 0.35, y - h * 0.3, x + w, y);
  body.quadraticCurveTo(x, y + h * 0.12, x - w, y);
  const g = ctx.createLinearGradient(x - w, 0, x + w, 0);
  g.addColorStop(0, "#6a554c");
  g.addColorStop(0.42, "#3a2c2a");
  g.addColorStop(1, "#140e10");
  ctx.fillStyle = g;
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9;
    const sx = lerp(x - rim, x + rim, t);
    const ex = lerp(x - w * 0.95, x + w * 0.95, t) + (rng() - 0.5) * w * 0.12;
    ctx.strokeStyle = "rgba(10,6,8,0.55)";
    ctx.lineWidth = h * 0.025;
    ctx.beginPath();
    ctx.moveTo(sx, y - h);
    ctx.quadraticCurveTo(lerp(sx, ex, 0.4) + (rng() - 0.5) * 2, y - h * 0.45, ex, y + 1);
    ctx.stroke();
    if (t < 0.5) {
      ctx.strokeStyle = "rgba(150,120,105,0.35)";
      ctx.lineWidth = h * 0.015;
      ctx.beginPath();
      ctx.moveTo(sx - 0.4, y - h);
      ctx.quadraticCurveTo(lerp(sx, ex, 0.4) - 0.6, y - h * 0.45, ex - 0.6, y + 1);
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.fillStyle = "#1a0d08";
  ellipse(ctx, x, y - h, rim * 1.15, rim * 0.42);
  const lg = ctx.createRadialGradient(x, y - h, 0, x, y - h, rim);
  lg.addColorStop(0, "#fff0b0");
  lg.addColorStop(0.4, "#ffb347");
  lg.addColorStop(1, "#b8300c");
  ctx.fillStyle = lg;
  ellipse(ctx, x, y - h + 0.2, rim * 0.85, rim * 0.28);
}

function lavaWalk(env: PaintEnv, x: number, y: number, a: number, maxSteps: number, step = 1.5): Point[] {
  const { m, rng } = env;
  const pts: Point[] = [{ x, y }];
  let cx = x, cy = y, ca = a;
  for (let i = 0; i < maxSteps; i++) {
    ca += (rng() - 0.5) * 0.55;
    ca = lerp(ca, Math.PI / 2, 0.06); // lava flows downhill (south on screen)
    cx += Math.cos(ca) * step;
    cy += Math.sin(ca) * step;
    if (!pointInPoly(cx, cy, m.poly) || distToPolyEdge(cx, cy, m.poly) < 2.5) break;
    pts.push({ x: cx, y: cy });
  }
  return pts;
}

function drawLava(ctx: CanvasRenderingContext2D, pts: Point[], w: number) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const passes: [string, number][] = [["#3a0b05", 2.6], ["#9c240b", 1.7], ["#ff6a1f", 1.0], ["#ffd27a", 0.38]];
  for (const [c, k] of passes) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w * k;
    strokeLine(ctx, pts);
  }
}

function paintVolcano(env: PaintEnv) {
  const { ctx, m, rng, fx } = env;
  speckle(env, Math.round(m.radius * 6), 0.5, 1.8, ["#6e625c", "#857771", "#1a1214"], 0.4);
  // basalt hex-ish cracks
  ctx.strokeStyle = "rgba(10,6,8,0.5)";
  ctx.lineWidth = 0.3;
  for (let i = 0; i < 40; i++) {
    const p = randomInside(env, 1);
    const pts = [p];
    let a = rng() * TAU;
    for (let k = 0; k < 4; k++) { a += (rng() - 0.5) * 1.6; pts.push({ x: pts[k].x + Math.cos(a) * 2.5, y: pts[k].y + Math.sin(a) * 2.5 }); }
    strokeLine(ctx, pts);
  }
  // glowing fissures
  for (let i = 0; i < 9; i++) {
    const p = randomInside(env, 6);
    if (Math.hypot(p.x - m.center.x, p.y - m.center.y) < 10) continue;
    const pts = lavaWalk(env, p.x, p.y, rng() * TAU, 6 + Math.floor(rng() * 7), 1.4);
    if (pts.length < 3) continue;
    drawLava(ctx, pts, 0.55);
    fx.lava.push(polyPath(pts, false));
  }
  const a = findAnchor(m, 16);
  const cones: { x: number; y: number; h: number }[] = [{ x: a.x, y: a.y + 8, h: m.name === "Crimson Volcano" ? 30 : 22 }];
  if (m.name === "Volcanic Peaks") {
    for (const [dx, dy] of [[-30, 10], [30, 14], [-24, 34], [26, 36]] as const) {
      const x = m.center.x + dx, y = m.center.y + dy;
      if (inside(m, x, y, 12) && cones.length < 3) cones.push({ x, y, h: rand(rng, 11, 15) });
    }
  }
  cones.sort((p, q) => p.y - q.y);
  for (const c of cones) {
    cone(ctx, rng, c.x, c.y, c.h);
    fx.craters.push({ x: c.x, y: c.y - c.h, r: c.h * 0.22 });
    const flows = c.h > 20 ? 4 : 2;
    for (let k = 0; k < flows; k++) {
      const ang = Math.PI / 2 + (k - (flows - 1) / 2) * 0.55 + (rng() - 0.5) * 0.3;
      const sx = c.x + Math.cos(ang) * c.h * 0.18, sy = c.y - c.h + 0.6;
      const pts = lavaWalk(env, sx, sy, ang, (c.h > 20 ? 16 : 10) + Math.floor(rng() * 8));
      if (pts.length < 3) continue;
      drawLava(ctx, pts, c.h > 20 ? 1.35 : 1.0);
      fx.lava.push(polyPath(pts, false));
    }
  }
  // scattered boulders
  const props: Prop[] = [];
  for (const q of scatter(env, 10, { margin: 3, keepout: [{ x: m.center.x, y: m.center.y, r: 10 }, ...cones.map((c) => ({ x: c.x, y: c.y - c.h * 0.4, r: c.h * 1.1 }))] })) {
    if (rng() > 0.4) continue;
    const r = rand(rng, 0.8, 1.7);
    props.push({ y: q.y, d: () => rock(ctx, rng, q.x, q.y, r, "#4a3c38") });
  }
  env.props.push(...props);
}

/* ───────────────────────── desert ───────────────────────── */

function cactus(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, flip: boolean) {
  groundShadow(ctx, x + h * 0.35, y + 0.1, h * 0.45, h * 0.12, 0.25);
  const w = h * 0.2;
  const draw = (cx: number, top: number, bottom: number, ww: number) => {
    ctx.fillStyle = "#3f6a2a";
    ctx.beginPath();
    ctx.roundRect(cx - ww / 2, top, ww, bottom - top, ww / 2);
    ctx.fill();
    ctx.fillStyle = "#6f9e45";
    ctx.beginPath();
    ctx.roundRect(cx - ww / 2, top, ww * 0.55, bottom - top, ww / 2);
    ctx.fill();
  };
  const s = flip ? -1 : 1;
  draw(x, y - h, y, w);
  draw(x + s * w * 1.1, y - h * 0.75, y - h * 0.38, w * 0.75);
  ctx.fillStyle = "#3f6a2a";
  ctx.fillRect(Math.min(x, x + s * w * 1.1), y - h * 0.45, w * 1.1, w * 0.5);
  draw(x - s * w * 0.95, y - h * 0.6, y - h * 0.3, w * 0.7);
}

function paintDesert(env: PaintEnv) {
  const { ctx, m, pal, rng } = env;
  const scorched = m.name === "Scorched Plains", ashen = m.name === "Ashen Desert", dunes = m.name === "Dune Sea";
  const b = m.bbox;
  const step = dunes ? 9 : 7;
  const amp = dunes ? 3.4 : 2.2;
  const shadowC = shade(pal.base, -0.32), crest = shade(pal.base, 0.42);
  for (let y = b.minY - 4; y < b.maxY + 6; y += step * (0.8 + rng() * 0.45)) {
    const ph = rng() * TAU, f = rand(rng, 0.045, 0.085);
    const ridge: Point[] = [];
    for (let x = b.minX - 6; x <= b.maxX + 6; x += 2) {
      ridge.push({ x, y: y + amp * Math.sin(x * f + ph) + (fbm(x * 0.03, y * 0.05, m.seed) - 0.5) * 7 });
    }
    const lee = step * 0.62;
    const band = ridge.concat(ridge.slice().reverse().map((p) => ({ x: p.x, y: p.y + lee })));
    const g = ctx.createLinearGradient(0, y - amp, 0, y + lee + amp);
    g.addColorStop(0, rgba(shadowC, 0.42));
    g.addColorStop(1, rgba(shadowC, 0));
    ctx.fillStyle = g;
    fillPoly(ctx, band);
    ctx.strokeStyle = rgba(crest, 0.85);
    ctx.lineWidth = 0.55;
    strokeLine(ctx, ridge);
  }
  if (scorched || ashen) {
    ctx.strokeStyle = scorched ? "rgba(110,40,15,0.4)" : "rgba(60,55,50,0.35)";
    ctx.lineWidth = 0.3;
    for (let i = 0; i < 70; i++) {
      const p = randomInside(env, 1);
      const pts = [p];
      let a = rng() * TAU;
      for (let k = 0; k < 3; k++) { a += (rng() - 0.5) * 2; pts.push({ x: pts[k].x + Math.cos(a) * 2.2, y: pts[k].y + Math.sin(a) * 2.2 }); }
      strokeLine(ctx, pts);
    }
  }
  if (ashen) speckle(env, Math.round(m.radius * 4), 0.4, 1.4, ["#6b665f", "#9a948a"], 0.35);
  const keep = [{ x: m.center.x, y: m.center.y - 3, r: 10 }];
  const props: Prop[] = [];
  for (const q of scatter(env, 9, { margin: 3, keepout: keep, river: 2 })) {
    const roll = rng();
    if (!ashen && roll < 0.12) {
      const h = rand(rng, 2.6, 4), f = rng() < 0.5;
      props.push({ y: q.y, d: () => cactus(ctx, q.x, q.y, h, f) });
    } else if (roll < 0.26) {
      const r = rand(rng, 0.7, 1.7);
      props.push({ y: q.y, d: () => rock(ctx, rng, q.x, q.y, r, ashen ? "#7d756c" : scorched ? "#8d5a3a" : "#a7845a") });
    } else if (ashen && roll < 0.33) {
      props.push({ y: q.y, d: () => deadTree(ctx, rng, q.x, q.y, rand(rng, 3, 5), "#3e3833") });
    }
  }
  env.props.push(...props);
}

/* ───────────────────────── beach ───────────────────────── */

function paintBeach(env: PaintEnv) {
  const { ctx, m, pal, rng, world } = env;
  const name = m.name;
  // wet-sand gradient toward the shoreline
  ctx.save();
  ctx.lineJoin = "round";
  const wet = name === "Stormy Cape" ? "#5f6266" : "#a88f66";
  for (const [w, a] of [[26, 0.08], [16, 0.12], [9, 0.18], [4, 0.26]] as const) {
    ctx.strokeStyle = rgba(wet, a);
    ctx.lineWidth = w;
    ctx.stroke(world.coastPath);
  }
  ctx.restore();
  // ripple marks
  ctx.strokeStyle = rgba(shade(pal.base, 0.35), 0.6);
  ctx.lineWidth = 0.35;
  for (let i = 0; i < Math.round(m.radius * 1.2); i++) {
    const p = randomInside(env, 1);
    const len = rand(rng, 2.5, 6);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.quadraticCurveTo(p.x + len / 2, p.y - 0.8, p.x + len, p.y);
    ctx.stroke();
  }
  speckle(env, Math.round(m.radius * 3), 0.25, 0.55, name.includes("Coral") ? ["#f6a6a0", "#ffffff", "#f8d1c4"] : ["#ffffff", "#f3e3d1", "#c9b08a"], 0.85);
  // driftwood
  ctx.strokeStyle = "#8a6c4a";
  ctx.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    const p = randomInside(env, 3);
    const a = rng() * Math.PI, l = rand(rng, 1.5, 3.5);
    ctx.lineWidth = rand(rng, 0.35, 0.6);
    strokeLine(ctx, [{ x: p.x, y: p.y }, { x: p.x + Math.cos(a) * l, y: p.y + Math.sin(a) * l * 0.5 }]);
  }

  const keep = [{ x: m.center.x, y: m.center.y - 3, r: 11 }];
  const props: Prop[] = [];

  if (name === "Oasis Springs") {
    const a = findAnchor(m, 14);
    pond(env, a.x, a.y + 2, 11, 6.5, { rim: "#5d8f3f", deep: "#1d6f7e", shallow: "#58c0b4" });
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * TAU + rng() * 0.3;
      const x = a.x + Math.cos(ang) * rand(rng, 12, 16), y = a.y + 2 + Math.sin(ang) * rand(rng, 7.5, 10);
      if (!inside(m, x, y, 2)) continue;
      const h = rand(rng, 6, 8.5);
      props.push({ y, d: () => palm(ctx, rng, x, y, h) });
    }
    speckle(env, 30, 0.6, 1.2, ["#6f9e45", "#86b356"], 0.6);
  }
  if (name === "Pearl Lagoon") {
    const a = findAnchor(m, 14);
    pond(env, a.x, a.y, 13, 7, { rim: "#f3e4bd", deep: "#1f8f9a", shallow: "#7fd6c9" });
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = "#fffaf0";
      circle(ctx, a.x + rand(rng, -9, 9), a.y + rand(rng, -4, 4), 0.45);
    }
  }
  if (name === "Tide Pools") {
    for (let i = 0; i < 7; i++) {
      const p = randomInside(env, 6);
      if (Math.hypot(p.x - m.center.x, p.y - m.center.y) < 12) continue;
      const r = rand(rng, 2.5, 4.5);
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * TAU;
        const rr = rand(rng, 0.6, 1.1);
        props.push({ y: p.y + Math.sin(ang) * r * 0.7, d: () => rock(ctx, rng, p.x + Math.cos(ang) * r * 1.1, p.y + Math.sin(ang) * r * 0.7, rr, "#6b6a63") });
      }
      pond(env, p.x, p.y, r, r * 0.65, { rim: "#7a7666", deep: "#1f6f7a", shallow: "#6fc8c0" });
    }
  }
  if (name === "Stormy Cape") {
    for (const q of scatter(env, 7, { margin: 2, keepout: keep })) {
      if (rng() > 0.35) continue;
      const r = rand(rng, 0.8, 2.2);
      props.push({ y: q.y, d: () => rock(ctx, rng, q.x, q.y, r, "#5a5e63") });
    }
  }
  if (name === "Coral Reef" || name === "Coral Beach") {
    for (let i = 0; i < 26; i++) {
      const p = randomInside(env, 3);
      const c = pick(rng, ["#f472b6", "#fb7185", "#fdba74", "#f9a8d4"]);
      ctx.strokeStyle = c;
      ctx.lineWidth = 0.45;
      for (let k = 0; k < 4; k++) {
        const a = -Math.PI / 2 + (k - 1.5) * 0.45;
        strokeLine(ctx, [p, { x: p.x + Math.cos(a) * 1.4, y: p.y + Math.sin(a) * 1.4 }]);
      }
    }
  }
  // grass fringe inland + palms
  for (const q of scatter(env, 6, { margin: 1.5, keepout: keep, coastMin: 12 })) {
    if (rng() < 0.45) continue;
    const s = rand(rng, 1, 1.8);
    const c = name === "Stormy Cape" ? "#6e7b52" : pick(rng, ["#7aa04c", "#8fb35a", "#6b8f42"]);
    props.push({ y: q.y, d: () => grassTuft(ctx, rng, q.x, q.y, s, c) });
  }
  if (name !== "Stormy Cape") {
    for (const q of scatter(env, 15, { margin: 4, keepout: keep, river: 2, coastMin: 5 })) {
      if (rng() > 0.4) continue;
      const n = 1 + Math.floor(rng() * 3);
      for (let k = 0; k < n; k++) {
        const x = q.x + rand(rng, -3, 3), y = q.y + rand(rng, -2, 2), h = rand(rng, 5.5, 8);
        props.push({ y, d: () => palm(ctx, rng, x, y, h) });
      }
    }
  }
  env.props.push(...props);
}

/* ───────────────────────── swamp ───────────────────────── */

function deadTree(ctx: CanvasRenderingContext2D, rng: Rng, x: number, y: number, h: number, col = "#2b2620") {
  groundShadow(ctx, x + h * 0.3, y, h * 0.45, h * 0.12, 0.25);
  ctx.strokeStyle = col;
  ctx.lineCap = "round";
  ctx.lineWidth = h * 0.12;
  const tx = x + (rng() - 0.5) * h * 0.2, ty = y - h;
  strokeLine(ctx, [{ x, y }, { x: tx, y: ty }]);
  ctx.lineWidth = h * 0.06;
  for (let i = 0; i < 4; i++) {
    const t = rand(rng, 0.35, 0.85);
    const bx = lerp(x, tx, t), by = lerp(y, ty, t);
    const s = i % 2 ? 1 : -1;
    const ex = bx + s * h * rand(rng, 0.25, 0.45), ey = by - h * rand(rng, 0.15, 0.35);
    strokeLine(ctx, [{ x: bx, y: by }, { x: ex, y: ey }, { x: ex + s * h * 0.12, y: ey - h * 0.12 }]);
  }
}

function reeds(ctx: CanvasRenderingContext2D, rng: Rng, x: number, y: number, s: number) {
  for (let i = 0; i < 6; i++) {
    const bx = x + (rng() - 0.5) * s * 1.6;
    const h = s * rand(rng, 0.8, 1.4);
    const lean = (rng() - 0.5) * s * 0.4;
    ctx.strokeStyle = pick(rng, ["#6b7a3a", "#8a8f4a", "#5a6a30"]);
    ctx.lineWidth = s * 0.08;
    strokeLine(ctx, [{ x: bx, y }, { x: bx + lean, y: y - h }]);
    if (rng() < 0.5) {
      ctx.strokeStyle = "#5a3a20";
      ctx.lineWidth = s * 0.16;
      strokeLine(ctx, [{ x: bx + lean * 0.8, y: y - h * 0.82 }, { x: bx + lean * 0.95, y: y - h * 0.97 }]);
    }
  }
}

function shipwreck(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  groundShadow(ctx, x + s * 0.4, y + s * 0.15, s * 1.3, s * 0.35, 0.3);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.25);
  ctx.fillStyle = "#3b2516";
  ctx.beginPath();
  ctx.moveTo(-s, -s * 0.15);
  ctx.quadraticCurveTo(0, s * 0.55, s * 1.05, -s * 0.25);
  ctx.lineTo(s * 0.7, -s * 0.05);
  ctx.lineTo(-s * 0.6, -s * 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#6b4a2c";
  ctx.lineWidth = s * 0.05;
  for (let i = -3; i <= 3; i++) strokeLine(ctx, [{ x: i * s * 0.25, y: -s * 0.08 }, { x: i * s * 0.22, y: s * 0.28 }]);
  ctx.strokeStyle = "#2a1a10";
  ctx.lineWidth = s * 0.08;
  strokeLine(ctx, [{ x: -s * 0.1, y: -s * 0.05 }, { x: s * 0.5, y: -s * 1.0 }]);
  ctx.fillStyle = "rgba(225,215,190,0.8)";
  fillPoly(ctx, [{ x: s * 0.45, y: -s * 0.9 }, { x: s * 0.15, y: -s * 0.45 }, { x: s * 0.52, y: -s * 0.55 }]);
  ctx.restore();
}

function paintSwamp(env: PaintEnv) {
  const { ctx, m, rng, fx } = env;
  speckle(env, Math.round(m.radius * 5), 0.6, 2, ["#2a3020", "#5a5a32", "#3a4a2c"], 0.4);
  const props: Prop[] = [];
  for (let i = 0; i < 12; i++) {
    const p = randomInside(env, 5);
    if (Math.hypot(p.x - m.center.x, p.y - m.center.y) < 12) continue;
    const rx = rand(rng, 3, 8), ry = rx * rand(rng, 0.5, 0.7);
    pond(env, p.x, p.y, rx, ry, { rim: "rgba(90,105,52,0.85)", deep: "#162420", shallow: "#2f4a3e" });
    for (let k = 0; k < Math.floor(rx / 1.5); k++) {
      const a = rng() * TAU, r = Math.sqrt(rng()) * rx * 0.7;
      const lx = p.x + Math.cos(a) * r, ly = p.y + Math.sin(a) * r * 0.6;
      ctx.fillStyle = "#4f7a33";
      ctx.beginPath();
      ctx.arc(lx, ly, 0.7, 0.4, TAU - 0.1);
      ctx.lineTo(lx, ly);
      ctx.fill();
    }
    for (let k = 0; k < 3; k++) {
      const a = rng() * TAU;
      const x = p.x + Math.cos(a) * rx * 1.1, y = p.y + Math.sin(a) * ry * 1.15;
      props.push({ y, d: () => reeds(ctx, rng, x, y, rand(rng, 1.6, 2.6)) });
    }
  }
  const keep = [{ x: m.center.x, y: m.center.y - 3, r: 10 }];
  for (const q of scatter(env, 9, { margin: 3, keepout: keep, river: 2 })) {
    const roll = rng();
    if (roll < 0.22) { const h = rand(rng, 4, 7); props.push({ y: q.y, d: () => deadTree(ctx, rng, q.x, q.y, h) }); }
    else if (roll < 0.5) { const s = rand(rng, 1.4, 2.4); props.push({ y: q.y, d: () => reeds(ctx, rng, q.x, q.y, s) }); }
    else if (roll < 0.62) {
      const r = rand(rng, 2, 2.8);
      const c: Canopy = { dark: "#1f2a18", mid: "#2f3d22", light: "#4a5a30", hi: "#7a8a4a" };
      const s = rng();
      props.push({ y: q.y, d: () => roundTree(ctx, q.x, q.y, r, c, () => s) });
    }
  }
  if (m.name === "Shipwreck Bay") {
    let best: Point | null = null;
    for (const q of scatter(env, 5, { margin: 0, coastMax: 7, coastMin: 3 })) {
      if (!best || q.y > best.y) best = q;
    }
    if (best) { const bp = best; props.push({ y: bp.y, d: () => shipwreck(ctx, bp.x, bp.y, 6) }); }
  }
  env.props.push(...props);
  fx.mist.push({ regionId: m.id, density: 1 });
}

/* ───────────────────────── plateau ───────────────────────── */

function mesa(ctx: CanvasRenderingContext2D, rng: Rng, x: number, y: number, r: number, h: number, top: string, cliff: string) {
  const pts = blob(rng, x, y, r, r * 0.6, 11, 0.25);
  const shift = (dx: number, dy: number) => smoothBlobPath(pts.map((p) => ({ x: p.x + dx, y: p.y + dy })));
  ctx.fillStyle = "rgba(30,15,5,0.25)";
  ctx.fill(shift(h * 0.7, h * 1.1));
  const base = shift(0, h);
  ctx.fillStyle = cliff;
  ctx.fill(base);
  ctx.save();
  ctx.clip(base);
  ctx.lineWidth = h / 5;
  for (let k = 1; k <= 4; k++) {
    ctx.strokeStyle = k % 2 ? shade(cliff, 0.18) : shade(cliff, -0.2);
    ctx.stroke(shift(0, (h * k) / 5));
  }
  // right side darker
  const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
  g.addColorStop(0, "rgba(255,230,190,0.15)");
  g.addColorStop(1, "rgba(30,10,0,0.35)");
  ctx.fillStyle = g;
  ctx.fillRect(x - r * 1.5, y - r, r * 3, r * 2 + h);
  ctx.restore();
  const tp = shift(0, 0);
  const tg = ctx.createLinearGradient(x - r, y - r * 0.6, x + r, y + r * 0.6);
  tg.addColorStop(0, shade(top, 0.2));
  tg.addColorStop(1, shade(top, -0.08));
  ctx.fillStyle = tg;
  ctx.fill(tp);
  ctx.save();
  ctx.clip(tp);
  for (let i = 0; i < r * 2; i++) {
    ctx.fillStyle = rgba(pick(rng, ["#8a8f4f", "#7a8a45"]), 0.7);
    circle(ctx, x + rand(rng, -r, r), y + rand(rng, -r * 0.6, r * 0.6), rand(rng, 0.25, 0.6));
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(255,240,210,0.45)";
  ctx.lineWidth = 0.35;
  ctx.stroke(tp);
}

function crystalCluster(ctx: CanvasRenderingContext2D, rng: Rng, x: number, y: number, s: number, col: string) {
  groundShadow(ctx, x + s * 0.4, y + 0.2, s * 0.9, s * 0.25, 0.3);
  const n = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.38 + (rng() - 0.5) * 0.2;
    const len = s * rand(rng, 0.8, 1.5), w = s * 0.22;
    const tx = x + Math.cos(a) * len, ty = y + Math.sin(a) * len;
    const nx = -Math.sin(a) * w, ny = Math.cos(a) * w;
    ctx.fillStyle = shade(col, -0.3);
    fillPoly(ctx, [{ x: x + nx, y: y + ny }, { x: tx, y: ty }, { x: x - nx, y: y - ny }]);
    ctx.fillStyle = shade(col, 0.35);
    fillPoly(ctx, [{ x: x + nx * 0.1, y: y + ny * 0.1 }, { x: tx, y: ty }, { x: x - nx, y: y - ny }]);
  }
}

function dragonBones(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const bone = "#e6dcc4", dark = "#9c8f74";
  ctx.lineCap = "round";
  const spine: Point[] = [];
  for (let i = 0; i <= 12; i++) spine.push({ x: x - s + (i / 12) * s * 2, y: y + Math.sin(i * 0.5) * s * 0.12 });
  ctx.strokeStyle = dark;
  ctx.lineWidth = s * 0.08;
  strokeLine(ctx, spine.map((p) => ({ x: p.x + 0.3, y: p.y + 0.3 })));
  ctx.strokeStyle = bone;
  ctx.lineWidth = s * 0.06;
  strokeLine(ctx, spine);
  for (let i = 3; i <= 8; i++) {
    const p = spine[i];
    for (const sgn of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.quadraticCurveTo(p.x + s * 0.12, p.y + sgn * s * 0.35, p.x - s * 0.05, p.y + sgn * s * 0.42);
      ctx.strokeStyle = bone;
      ctx.lineWidth = s * 0.04;
      ctx.stroke();
    }
  }
  const hd = spine[12];
  ctx.fillStyle = bone;
  ellipse(ctx, hd.x + s * 0.12, hd.y, s * 0.16, s * 0.1);
  ctx.fillStyle = "#3a3026";
  circle(ctx, hd.x + s * 0.14, hd.y - s * 0.02, s * 0.03);
  ctx.strokeStyle = bone;
  ctx.lineWidth = s * 0.03;
  strokeLine(ctx, [{ x: hd.x + s * 0.05, y: hd.y - s * 0.08 }, { x: hd.x - s * 0.1, y: hd.y - s * 0.22 }]);
}

function lighthouse(ctx: CanvasRenderingContext2D, rng: Rng, x: number, y: number, h: number) {
  for (let i = 0; i < 5; i++) rock(ctx, rng, x + rand(rng, -2.5, 2.5), y + rand(rng, -0.5, 1.2), rand(rng, 0.8, 1.5), "#6b6a63");
  groundShadow(ctx, x + h * 0.4, y, h * 0.45, h * 0.1, 0.3);
  const w0 = h * 0.16, w1 = h * 0.1;
  const tower = [{ x: x - w0, y }, { x: x - w1, y: y - h }, { x: x + w1, y: y - h }, { x: x + w0, y }];
  ctx.fillStyle = "#f2efe6";
  fillPoly(ctx, tower);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(tower[0].x, tower[0].y);
  for (const p of tower) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = "#b8322c";
  for (let k = 0; k < 3; k++) ctx.fillRect(x - w0, y - h * (0.18 + k * 0.3), w0 * 2, h * 0.13);
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.fillRect(x, y - h, w0, h);
  ctx.restore();
  ctx.fillStyle = "#2f2a26";
  ctx.fillRect(x - w1 * 1.3, y - h - h * 0.04, w1 * 2.6, h * 0.05);
  ctx.fillStyle = "#ffe9a0";
  ctx.fillRect(x - w1 * 0.9, y - h - h * 0.17, w1 * 1.8, h * 0.13);
  ctx.fillStyle = "#3a2f28";
  fillPoly(ctx, [{ x: x - w1 * 1.2, y: y - h - h * 0.17 }, { x, y: y - h - h * 0.3 }, { x: x + w1 * 1.2, y: y - h - h * 0.17 }]);
}

function paintPlateau(env: PaintEnv) {
  const { ctx, m, pal, rng, fx } = env;
  speckle(env, Math.round(m.radius * 4), 0.4, 1.4, [shade(pal.base, -0.25), "#8a8f4f", shade(pal.base, 0.25)], 0.45);
  const crystal = m.name === "Crystal Cavern", lighthouseP = m.name === "Lighthouse Point", dragon = m.name === "Dragon's Plateau";
  const keep = [{ x: m.center.x, y: m.center.y - 3, r: 12 }];
  const props: Prop[] = [];
  for (const q of scatter(env, 17, { margin: 9, keepout: keep, river: 3, jitter: 0.7 })) {
    if (rng() < 0.3) continue;
    const r = rand(rng, 5, 9), h = rand(rng, 2.5, 4.2);
    const top = pal.tones[2], cl = shade(pal.tones[3], -0.1);
    props.push({ y: q.y, d: () => mesa(ctx, rng, q.x, q.y, r, h, top, cl) });
  }
  for (const q of scatter(env, 7, { margin: 2, keepout: keep, river: 1.5 })) {
    const roll = rng();
    if (roll < 0.25) { const s = rand(rng, 1, 1.6); props.push({ y: q.y, d: () => grassTuft(ctx, rng, q.x, q.y, s, "#7f8a45") }); }
    else if (roll < 0.33) { const r = rand(rng, 0.6, 1.3); props.push({ y: q.y, d: () => rock(ctx, rng, q.x, q.y, r, pal.tones[1]) }); }
  }
  if (crystal) {
    const a = findAnchor(m, 12);
    // cave mouth
    props.push({
      y: a.y, d: () => {
        ctx.fillStyle = "#5a4a6a";
        ellipse(ctx, a.x, a.y - 2, 9, 5.5);
        ctx.fillStyle = "#120d1a";
        ctx.beginPath();
        ctx.ellipse(a.x, a.y - 1, 5, 4, 0, Math.PI, TAU);
        ctx.lineTo(a.x + 5, a.y);
        ctx.lineTo(a.x - 5, a.y);
        ctx.fill();
        crystalCluster(ctx, rng, a.x - 1.5, a.y, 2.4, "#a78bfa");
      },
    });
    fx.glows.push({ x: a.x, y: a.y - 2, r: 9, color: "#a78bfa", kind: "crystal" });
    for (let i = 0; i < 12; i++) {
      const p = randomInside(env, 5);
      if (Math.hypot(p.x - m.center.x, p.y - m.center.y) < 10) continue;
      const col = pick(rng, ["#a78bfa", "#67e8f9", "#c4b5fd", "#f0abfc"]);
      const s = rand(rng, 1.6, 3);
      props.push({ y: p.y, d: () => crystalCluster(ctx, rng, p.x, p.y, s, col) });
      fx.glows.push({ x: p.x, y: p.y - s * 0.6, r: s * 2.2, color: col, kind: "crystal" });
    }
  }
  if (dragon) {
    const a = findAnchor(m, 14);
    props.push({ y: a.y, d: () => dragonBones(ctx, a.x, a.y, 13) });
  }
  if (lighthouseP) {
    let best: Point | null = null;
    for (const q of scatter(env, 4, { margin: 0, coastMin: 3, coastMax: 8 })) if (!best || q.y > best.y) best = q;
    if (best) {
      const bp = best;
      props.push({ y: bp.y, d: () => lighthouse(ctx, rng, bp.x, bp.y, 13) });
      fx.lighthouse = { x: bp.x, y: bp.y - 13 - 13 * 0.1 };
    }
  }
  env.props.push(...props);
}

/* ───────────────────────── hilly ───────────────────────── */

function hill(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, base: string) {
  ctx.fillStyle = "rgba(20,30,10,0.18)";
  ellipse(ctx, x + rx * 0.25, y + ry * 0.35, rx * 1.05, ry * 0.95);
  const g = ctx.createRadialGradient(x - rx * 0.35, y - ry * 0.45, 0, x, y, rx * 1.1);
  g.addColorStop(0, shade(base, 0.28));
  g.addColorStop(0.55, base);
  g.addColorStop(1, shade(base, -0.22));
  ctx.fillStyle = g;
  ellipse(ctx, x, y, rx, ry);
  ctx.strokeStyle = rgba(shade(base, -0.4), 0.28);
  ctx.lineWidth = 0.3;
  for (const k of [0.72, 0.45]) {
    ctx.beginPath();
    ctx.ellipse(x - rx * (1 - k) * 0.25, y - ry * (1 - k) * 0.3, rx * k, ry * k, 0, 0, TAU);
    ctx.stroke();
  }
}

function hedgeLine(ctx: CanvasRenderingContext2D, pts: Point[]) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash([0.01, 1.1]);
  ctx.strokeStyle = "#2f4a1f";
  ctx.lineWidth = 1.2;
  strokeLine(ctx, pts);
  ctx.strokeStyle = "#4f7a33";
  ctx.lineWidth = 0.7;
  strokeLine(ctx, pts.map((p) => ({ x: p.x - 0.15, y: p.y - 0.2 })));
  ctx.setLineDash([]);
}

function winding(rng: Rng, a: Point, b: Point, wob: number): Point[] {
  const pts: Point[] = [];
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const ph = rng() * TAU, f = rand(rng, 1.5, 2.5);
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const off = Math.sin(t * Math.PI * f + ph) * wob * Math.sin(t * Math.PI);
    pts.push({ x: a.x + dx * t + nx * off, y: a.y + dy * t + ny * off });
  }
  return pts;
}

function dirtPath(ctx: CanvasRenderingContext2D, pts: Point[], w: number) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(90,70,40,0.45)";
  ctx.lineWidth = w + 0.8;
  strokeLine(ctx, pts);
  ctx.strokeStyle = "#cdb382";
  ctx.lineWidth = w;
  strokeLine(ctx, pts);
  ctx.strokeStyle = "rgba(255,245,215,0.35)";
  ctx.lineWidth = w * 0.3;
  strokeLine(ctx, pts.map((p) => ({ x: p.x - w * 0.12, y: p.y - w * 0.12 })));
}

/** Path from the region centre toward two neighbour directions. */
function neighbourRoutes(env: PaintEnv, count: number): Point[][] {
  const { m, world, rng } = env;
  const out: Point[][] = [];
  const nbs = m.region.neighbors.map((id) => world.byId.get(id)).filter(Boolean) as MapRegion[];
  for (const nb of nbs.slice(0, count)) {
    const dx = nb.center.x - m.center.x, dy = nb.center.y - m.center.y;
    const len = Math.hypot(dx, dy) || 1;
    let end = { x: m.center.x, y: m.center.y };
    for (let t = 0; t < len; t += 1.5) {
      const x = m.center.x + (dx / len) * t, y = m.center.y + (dy / len) * t;
      if (!pointInPoly(x, y, m.poly)) break;
      end = { x, y };
    }
    // continue a little into the neighbour so paths link up across borders
    end = { x: end.x + (dx / len) * 3, y: end.y + (dy / len) * 3 };
    out.push(winding(rng, { x: m.center.x, y: m.center.y + 2 }, end, 4));
  }
  return out;
}

function paintHilly(env: PaintEnv) {
  const { ctx, m, pal, rng, fx } = env;
  speckle(env, Math.round(m.radius * 3), 0.5, 1.6, [shade(pal.base, -0.2), shade(pal.base, 0.2)], 0.4);
  const ravine = m.name === "Misty Ravine", pass = m.name === "Highland Pass";
  const keep = [{ x: m.center.x, y: m.center.y - 3, r: 9 }];
  const props: Prop[] = [];
  for (const q of scatter(env, 13, { margin: 6, keepout: keep, river: 3, jitter: 0.8 })) {
    const rx = rand(rng, 6, 10), ry = rx * rand(rng, 0.55, 0.7);
    const c = pick(rng, pal.tones);
    props.push({ y: q.y, d: () => hill(ctx, q.x, q.y, rx, ry, c) });
  }
  drawProps(props.splice(0));
  if (ravine) {
    const cy = m.center.y + 14;
    const pts = winding(rng, { x: m.bbox.minX - 4, y: cy - 8 }, { x: m.bbox.maxX + 4, y: cy + 10 }, 7).filter((p) => inside(m, p.x, p.y, 4));
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(255,255,230,0.18)";
    ctx.lineWidth = 4.4;
    strokeLine(ctx, pts.map((p) => ({ x: p.x - 0.5, y: p.y - 0.6 })));
    ctx.strokeStyle = "#3a4a36";
    ctx.lineWidth = 3.6;
    strokeLine(ctx, pts);
    ctx.strokeStyle = "#1a231a";
    ctx.lineWidth = 1.6;
    strokeLine(ctx, pts);
    ctx.strokeStyle = "rgba(90,140,150,0.6)";
    ctx.lineWidth = 0.4;
    strokeLine(ctx, pts);
    fx.mist.push({ regionId: m.id, density: 0.7 });
  }
  // hedgerows
  for (let i = 0; i < 4; i++) {
    const a = randomInside(env, 4), b = randomInside(env, 4);
    if (Math.hypot(a.x - b.x, a.y - b.y) < 14) continue;
    hedgeLine(ctx, winding(rng, a, b, 2));
  }
  for (const route of neighbourRoutes(env, pass ? 3 : 2)) dirtPath(ctx, route, pass ? 1.6 : 1.2);
  for (const q of scatter(env, 6, { margin: 2, keepout: keep, river: 1.5 })) {
    const roll = rng();
    if (roll < 0.08) {
      const r = rand(rng, 1.5, 2.3);
      const c: Canopy = { dark: "#2f5a26", mid: "#457a33", light: "#6c9f45", hi: "#b5d77a" };
      const s = rng();
      props.push({ y: q.y, d: () => roundTree(ctx, q.x, q.y, r, c, () => s) });
    } else if (roll < 0.13 && !ravine) {
      props.push({
        y: q.y, d: () => {
          ctx.fillStyle = "#f4f1e6";
          ellipse(ctx, q.x, q.y, 0.7, 0.45);
          ctx.fillStyle = "#2a2622";
          circle(ctx, q.x + 0.6, q.y - 0.1, 0.25);
        },
      });
    } else if (pass && roll < 0.24) {
      const r = rand(rng, 0.8, 1.8);
      props.push({ y: q.y, d: () => rock(ctx, rng, q.x, q.y, r, "#8a8578") });
    }
  }
  env.props.push(...props);
}

/* ───────────────────────── village ───────────────────────── */

function house(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, roof: string, rng: Rng, fx: DynamicFeatures, chimney: boolean) {
  const h = w * 0.45, d = w * 0.55;
  ctx.fillStyle = "rgba(15,12,8,0.3)";
  fillPoly(ctx, [{ x: x - w / 2, y }, { x: x + w / 2, y }, { x: x + w / 2 + d * 0.8, y: y + d * 0.25 }, { x: x - w / 2 + d * 0.6, y: y + d * 0.3 }]);
  ctx.fillStyle = "#e9dcbd";
  ctx.fillRect(x - w / 2, y - h, w, h);
  ctx.fillStyle = "rgba(60,40,20,0.22)";
  ctx.fillRect(x + w * 0.15, y - h, w * 0.35, h);
  ctx.fillStyle = "#4a3020";
  ctx.fillRect(x - w * 0.08, y - h * 0.6, w * 0.16, h * 0.6);
  ctx.fillStyle = "#ffd98a";
  ctx.fillRect(x - w * 0.35, y - h * 0.7, w * 0.12, h * 0.25);
  const ry = y - h;
  ctx.fillStyle = shade(roof, -0.25);
  fillPoly(ctx, [{ x: x - w / 2 - 0.3, y: ry }, { x: x + w / 2 + 0.3, y: ry }, { x: x + w / 2 - w * 0.05, y: ry - d }, { x: x - w / 2 + w * 0.05, y: ry - d }]);
  ctx.fillStyle = roof;
  fillPoly(ctx, [{ x: x - w / 2 - 0.3, y: ry }, { x: x + w * 0.1, y: ry }, { x: x - w * 0.05, y: ry - d }, { x: x - w / 2 + w * 0.05, y: ry - d }]);
  ctx.strokeStyle = shade(roof, -0.45);
  ctx.lineWidth = 0.22;
  strokeLine(ctx, [{ x: x - w / 2 + w * 0.05, y: ry - d }, { x: x + w / 2 - w * 0.05, y: ry - d }]);
  if (chimney) {
    const cx = x + w * 0.28, cy = ry - d * 0.55;
    ctx.fillStyle = "#6b5a4a";
    ctx.fillRect(cx - 0.35, cy - 1.1, 0.7, 1.2);
    fx.chimneys.push({ x: cx, y: cy - 1.2 });
  }
  void rng;
}

function paintVillage(env: PaintEnv) {
  const { ctx, m, pal, rng, fx } = env;
  const outpost = m.name === "Shadowmere Outpost";
  const sq = findAnchor(m, 16);
  // patchwork fields on a rotated grid
  const ang = rand(rng, -0.5, 0.5);
  const cs = 11;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  const fieldCols = ["#d9c06a", "#a3c46c", "#7fa651", "#9a7a4f", "#c7b25a", "#8fb85e"];
  const b = m.bbox;
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.8;
  for (let gx = -span; gx < span; gx += cs) {
    for (let gy = -span; gy < span; gy += cs * 0.8) {
      const wx = m.center.x + gx * cos - gy * sin, wy = m.center.y + gx * sin + gy * cos;
      const dSq = Math.hypot(wx - sq.x, wy - sq.y);
      if (dSq < (outpost ? 19 : 17) || !inside(m, wx, wy, 3) || rng() < 0.12) { rng(); continue; }
      const col = pick(rng, fieldCols);
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(ang);
      const fw = cs - 1.2, fh = cs * 0.8 - 1.2;
      ctx.fillStyle = rgba(col, 0.88);
      ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
      if (col === "#9a7a4f" || col === "#d9c06a" || col === "#c7b25a") {
        ctx.strokeStyle = rgba(shade(col, -0.25), 0.6);
        ctx.lineWidth = 0.25;
        for (let k = -fw / 2 + 0.8; k < fw / 2; k += 1.1) strokeLine(ctx, [{ x: k, y: -fh / 2 + 0.3 }, { x: k, y: fh / 2 - 0.3 }]);
      }
      ctx.strokeStyle = "rgba(255,250,220,0.2)";
      ctx.lineWidth = 0.3;
      ctx.strokeRect(-fw / 2, -fh / 2, fw, fh);
      ctx.restore();
    }
  }
  // hedges along the grid
  ctx.save();
  ctx.translate(m.center.x, m.center.y);
  ctx.rotate(ang);
  ctx.setLineDash([0.01, 1.05]);
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(47,74,31,0.75)";
  ctx.lineWidth = 0.9;
  for (let gx = -span; gx < span; gx += cs) { ctx.beginPath(); ctx.moveTo(gx - cs / 2, -span); ctx.lineTo(gx - cs / 2, span); ctx.stroke(); }
  ctx.setLineDash([]);
  ctx.restore();
  // re-soften around the square
  const sg = ctx.createRadialGradient(sq.x, sq.y, 0, sq.x, sq.y, 20);
  sg.addColorStop(0, rgba(pal.base, 1));
  sg.addColorStop(0.75, rgba(pal.base, 0.9));
  sg.addColorStop(1, rgba(pal.base, 0));
  ctx.fillStyle = sg;
  ctx.fillRect(sq.x - 22, sq.y - 22, 44, 44);
  // roads to neighbours
  const nbs = m.region.neighbors.map((id) => env.world.byId.get(id)).filter(Boolean) as MapRegion[];
  for (const nb of nbs.slice(0, 4)) {
    const dx = nb.center.x - sq.x, dy = nb.center.y - sq.y, len = Math.hypot(dx, dy) || 1;
    let end = sq;
    for (let t = 0; t < len; t += 1.5) {
      const x = sq.x + (dx / len) * t, y = sq.y + (dy / len) * t;
      if (!pointInPoly(x, y, m.poly)) break;
      end = { x, y };
    }
    dirtPath(ctx, winding(rng, sq, { x: end.x + (dx / len) * 3, y: end.y + (dy / len) * 3 }, 3), 1.5);
  }
  // square
  ctx.fillStyle = "#8f7f62";
  circle(ctx, sq.x, sq.y, 6.2);
  ctx.fillStyle = "#cdbf9f";
  circle(ctx, sq.x, sq.y, 5.6);
  ctx.strokeStyle = "rgba(110,95,70,0.5)";
  ctx.lineWidth = 0.2;
  for (const r of [2, 3.6, 5]) { ctx.beginPath(); ctx.arc(sq.x, sq.y, r, 0, TAU); ctx.stroke(); }
  // well
  ctx.fillStyle = "#6b6258";
  circle(ctx, sq.x, sq.y, 1.3);
  ctx.fillStyle = "#1f3b4a";
  circle(ctx, sq.x, sq.y, 0.8);

  const props: Prop[] = [];
  const roofs = outpost ? ["#4a4f5a", "#3f444e", "#5a4a3a"] : ["#a0442f", "#b8582f", "#7a4a2f", "#b8964f", "#8f3a2a"];
  const n = outpost ? 9 : 15;
  for (let i = 0; i < n * 3 && props.length < n; i++) {
    const a = rng() * TAU, r = rand(rng, 8, outpost ? 13 : 17);
    const x = sq.x + Math.cos(a) * r, y = sq.y + Math.sin(a) * r * 0.75;
    if (!inside(m, x, y, 3)) continue;
    if (Math.hypot(x - m.center.x, y - m.center.y) < 6) continue;
    const w = rand(rng, 2.8, 4.2), roof = pick(rng, roofs), ch = rng() < 0.4;
    props.push({ y, d: () => house(ctx, x, y, w, roof, rng, fx, ch) });
  }
  if (outpost) {
    props.push({
      y: sq.y - 9, d: () => {
        const x = sq.x + 6, y = sq.y - 8;
        groundShadow(ctx, x + 2, y, 3, 0.8, 0.3);
        ctx.fillStyle = "#4a3422";
        ctx.fillRect(x - 1.2, y - 9, 2.4, 9);
        ctx.fillStyle = "#6b4a2e";
        ctx.fillRect(x - 1.2, y - 9, 1, 9);
        ctx.fillStyle = "#3a3f4a";
        fillPoly(ctx, [{ x: x - 2.2, y: y - 9 }, { x, y: y - 12.5 }, { x: x + 2.2, y: y - 9 }]);
        ctx.fillStyle = "#c0262d";
        fillPoly(ctx, [{ x, y: y - 12.5 }, { x: x + 2.6, y: y - 11.8 }, { x, y: y - 11 }]);
        fx.glows.push({ x, y: y - 7, r: 3, color: "#ffb347", kind: "light" });
      },
    });
  }
  if (outpost) {
    // palisade ring
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * TAU;
      const x = sq.x + Math.cos(a) * 18, y = sq.y + Math.sin(a) * 13;
      if (!inside(m, x, y, 1) || (a > 1.2 && a < 1.9)) continue;
      props.push({
        y, d: () => {
          ctx.fillStyle = "#3a2818";
          ctx.fillRect(x - 0.45, y - 2.2, 0.9, 2.4);
          ctx.fillStyle = "#7a5a3a";
          ctx.fillRect(x - 0.45, y - 2.2, 0.35, 2.4);
        },
      });
    }
  }
  env.props.push(...props);
  for (let i = 0; i < 4; i++) fx.glows.push({ x: sq.x + rand(rng, -10, 10), y: sq.y + rand(rng, -8, 8), r: 2.2, color: "#ffcf7a", kind: "light" });
}

/* ───────────────────────── shrine ───────────────────────── */

function standingStone(ctx: CanvasRenderingContext2D, x: number, y: number, h: number) {
  const w = h * 0.42;
  groundShadow(ctx, x + h * 0.35, y, w * 1.2, w * 0.35, 0.3);
  ctx.fillStyle = "#6f6c66";
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h, w, h, [w * 0.4, w * 0.4, 0, 0]);
  ctx.fill();
  ctx.fillStyle = "#a9a59a";
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h, w * 0.5, h, [w * 0.4, 0, 0, 0]);
  ctx.fill();
  ctx.fillStyle = "rgba(120,160,80,0.6)";
  ctx.fillRect(x - w / 2, y - h * 0.25, w, h * 0.25);
}

function column(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, r: number, marble: string) {
  groundShadow(ctx, x + h * 0.3, y + 0.2, r * 1.8, r * 0.6, 0.28);
  ctx.fillStyle = shade(marble, -0.28);
  ctx.fillRect(x - r, y - h, r * 2, h);
  ctx.fillStyle = marble;
  ctx.fillRect(x - r, y - h, r * 1.1, h);
  ctx.fillStyle = shade(marble, 0.15);
  ellipse(ctx, x, y - h, r * 1.25, r * 0.45);
}

function paintShrine(env: PaintEnv) {
  const { ctx, m, pal, rng, fx } = env;
  const sky = m.name === "Mystic Skyhall", sunken = m.name === "Sunken Ruins";
  speckle(env, Math.round(m.radius * 3), 0.4, 1.4, [pal.tones[3], shade(pal.base, -0.2), "#f6e9b0"], 0.45);
  const a = findAnchor(m, 15);
  // paved processional paths
  const routes = neighbourRoutes(env, 3).map((r) => r.map((p, i) => (i === 0 ? { x: a.x, y: a.y } : p)));
  for (const route of routes) {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(80,70,55,0.5)";
    ctx.lineWidth = 2.6;
    strokeLine(ctx, route);
    ctx.strokeStyle = sky ? "#e7e3dc" : "#cfc6b0";
    ctx.lineWidth = 2;
    strokeLine(ctx, route);
    ctx.setLineDash([0.9, 0.5]);
    ctx.strokeStyle = "rgba(90,80,60,0.35)";
    ctx.lineWidth = 1.6;
    strokeLine(ctx, route);
    ctx.setLineDash([]);
  }
  if (sunken) {
    for (let i = 0; i < 6; i++) {
      const p = randomInside(env, 7);
      if (Math.hypot(p.x - m.center.x, p.y - m.center.y) < 12) continue;
      const r = rand(rng, 3, 6);
      pond(env, p.x, p.y, r, r * 0.6, { rim: "rgba(80,120,90,0.8)", deep: "#1c5f66", shallow: "#4fa7a0" });
    }
  }
  const props: Prop[] = [];
  const marble = sky ? "#f1f4f8" : sunken ? "#9fb0a2" : "#cfc6b0";
  // central dais
  ctx.fillStyle = "rgba(40,30,20,0.3)";
  ellipse(ctx, a.x + 1.5, a.y + 1.5, 11, 7.5);
  ctx.fillStyle = shade(marble, -0.2);
  ellipse(ctx, a.x, a.y + 0.6, 10.5, 7);
  ctx.fillStyle = marble;
  ellipse(ctx, a.x, a.y, 10, 6.5);
  ctx.strokeStyle = "rgba(212,162,76,0.85)";
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.ellipse(a.x, a.y, 7, 4.5, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([0.6, 0.8]);
  ctx.beginPath();
  ctx.ellipse(a.x, a.y, 5.6, 3.6, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  // rune star
  ctx.beginPath();
  for (let k = 0; k < 5; k++) {
    const t = (k * 2 * TAU) / 5 - Math.PI / 2;
    const px = a.x + Math.cos(t) * 4, py = a.y + Math.sin(t) * 2.6;
    if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();

  if (sky) {
    const n = 10;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * TAU;
      const x = a.x + Math.cos(t) * 8.4, y = a.y + Math.sin(t) * 5.4;
      props.push({ y, d: () => column(ctx, x, y, 5, 0.75, marble) });
    }
    props.push({
      y: a.y + 0.1, d: () => {
        const g = ctx.createRadialGradient(a.x - 2, a.y - 7, 0, a.x, a.y - 5, 7);
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.6, "#cfe0f4");
        g.addColorStop(1, "#7f97b8");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(a.x, a.y - 5, 6.5, 5, 0, Math.PI, TAU);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#f3d27a";
        circle(ctx, a.x, a.y - 10.2, 0.7);
      },
    });
    for (let i = 0; i < 5; i++) {
      const p = randomInside(env, 6);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ellipse(ctx, p.x, p.y, rand(rng, 4, 8), rand(rng, 1.4, 2.4));
    }
  } else if (sunken) {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * TAU;
      const x = a.x + Math.cos(t) * 8.6, y = a.y + Math.sin(t) * 5.6;
      const h = rng() < 0.45 ? rand(rng, 1, 2) : rand(rng, 3.5, 5);
      props.push({ y, d: () => column(ctx, x, y, h, 0.75, marble) });
    }
    for (let i = 0; i < 5; i++) {
      const p = randomInside(env, 6);
      const rot = rng() * Math.PI;
      props.push({
        y: p.y, d: () => {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(rot);
          groundShadow(ctx, 0.8, 0.8, 3, 0.9, 0.25);
          ctx.fillStyle = shade(marble, -0.2);
          ctx.fillRect(-3, -0.8, 6, 1.6);
          ctx.fillStyle = marble;
          ctx.fillRect(-3, -0.8, 6, 0.8);
          ctx.restore();
        },
      });
    }
    speckle(env, 60, 0.4, 1, ["#4f7a33", "#6b8f42"], 0.6);
  } else {
    const n = 11;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * TAU;
      const x = a.x + Math.cos(t) * 13, y = a.y + Math.sin(t) * 8.5;
      if (!inside(m, x, y, 1)) continue;
      const h = rand(rng, 3, 4.4);
      props.push({ y, d: () => standingStone(ctx, x, y, h) });
    }
    props.push({
      y: a.y, d: () => {
        ctx.fillStyle = "#8a857a";
        ctx.fillRect(a.x - 2.4, a.y - 1.6, 4.8, 1.8);
        ctx.fillStyle = "#b8b3a6";
        ctx.fillRect(a.x - 2.4, a.y - 2.2, 4.8, 0.8);
      },
    });
  }
  // sacred groves around the edge
  for (const q of scatter(env, 7, { margin: 2.5, keepout: [{ x: a.x, y: a.y, r: 17 }, { x: m.center.x, y: m.center.y, r: 10 }], river: 2 })) {
    if (rng() > (sunken ? 0.3 : 0.22)) continue;
    const r = rand(rng, 1.8, 2.6);
    const c: Canopy = sky
      ? { dark: "#5d7f54", mid: "#7fa36a", light: "#b5d39a", hi: "#fff6d0" }
      : { dark: "#3d6a2f", mid: "#5a8f3f", light: "#8fbf5a", hi: "#f3e9a0" };
    const s = rng();
    props.push({ y: q.y, d: () => roundTree(ctx, q.x, q.y, r, c, () => s) });
  }
  env.props.push(...props);
  fx.glows.push({ x: a.x, y: a.y - 2, r: 20, color: sky ? "#cfe3ff" : sunken ? "#7fe0d0" : "#f3d27a", kind: "shrine" });
}

/* ───────────────────────── registry ───────────────────────── */

export const PAINTERS: Record<string, (env: PaintEnv) => void> = {
  forest: paintForest,
  mountains: paintMountains,
  frozen: paintFrozen,
  volcano: paintVolcano,
  desert: paintDesert,
  beach: paintBeach,
  swamp: paintSwamp,
  plateau: paintPlateau,
  hilly: paintHilly,
  village: paintVillage,
  shrine: paintShrine,
};

/** Small biome glyph used next to region labels (drawn at ~unit scale, 0..1 box centred at 0). */
export function drawBiomeIcon(ctx: CanvasRenderingContext2D, type: string, s: number) {
  ctx.save();
  ctx.scale(s, s);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  switch (type) {
    case "forest":
      ctx.fillStyle = "#2f5d2a"; fillPoly(ctx, [{ x: 0, y: -0.45 }, { x: -0.32, y: 0.2 }, { x: 0.32, y: 0.2 }]);
      ctx.fillStyle = "#4f8f3a"; fillPoly(ctx, [{ x: 0, y: -0.45 }, { x: -0.32, y: 0.2 }, { x: 0, y: 0.15 }]);
      ctx.fillStyle = "#4a3020"; ctx.fillRect(-0.05, 0.2, 0.1, 0.18);
      break;
    case "mountains":
    case "frozen":
      ctx.fillStyle = type === "frozen" ? "#9fc3e0" : "#5c5b5c"; fillPoly(ctx, [{ x: -0.45, y: 0.32 }, { x: -0.05, y: -0.4 }, { x: 0.45, y: 0.32 }]);
      ctx.fillStyle = "#f4f8fb"; fillPoly(ctx, [{ x: -0.05, y: -0.4 }, { x: -0.2, y: -0.12 }, { x: 0, y: -0.18 }, { x: 0.12, y: -0.1 }]);
      break;
    case "volcano":
      ctx.fillStyle = "#3a2c2a"; fillPoly(ctx, [{ x: -0.45, y: 0.32 }, { x: -0.12, y: -0.3 }, { x: 0.12, y: -0.3 }, { x: 0.45, y: 0.32 }]);
      ctx.fillStyle = "#ff6a1f"; fillPoly(ctx, [{ x: -0.1, y: -0.3 }, { x: 0.1, y: -0.3 }, { x: 0.02, y: 0.1 }]);
      break;
    case "desert":
      ctx.fillStyle = "#c99f5d"; ctx.beginPath(); ctx.moveTo(-0.45, 0.3); ctx.quadraticCurveTo(-0.1, -0.3, 0.45, 0.3); ctx.fill();
      ctx.fillStyle = "#e9c98f"; ctx.beginPath(); ctx.moveTo(-0.45, 0.3); ctx.quadraticCurveTo(-0.2, -0.15, 0.02, 0.0); ctx.lineTo(-0.1, 0.3); ctx.fill();
      break;
    case "beach":
      ctx.strokeStyle = "#7a5a34"; ctx.lineWidth = 0.09; ctx.beginPath(); ctx.moveTo(0, 0.38); ctx.quadraticCurveTo(0.05, 0, -0.05, -0.25); ctx.stroke();
      ctx.strokeStyle = "#3f8a35"; ctx.lineWidth = 0.1;
      for (const a of [-2.6, -1.9, -1.2, -0.5]) { ctx.beginPath(); ctx.moveTo(-0.05, -0.25); ctx.quadraticCurveTo(-0.05 + Math.cos(a) * 0.2, -0.25 + Math.sin(a) * 0.2 - 0.1, -0.05 + Math.cos(a) * 0.38, -0.25 + Math.sin(a) * 0.2 + 0.1); ctx.stroke(); }
      break;
    case "swamp":
      ctx.fillStyle = "#2f4a3e"; ellipse(ctx, 0, 0.2, 0.42, 0.16);
      ctx.strokeStyle = "#8a8f4a"; ctx.lineWidth = 0.07;
      for (const x of [-0.18, 0, 0.16]) { ctx.beginPath(); ctx.moveTo(x, 0.2); ctx.lineTo(x + 0.04, -0.35); ctx.stroke(); }
      ctx.strokeStyle = "#5a3a20"; ctx.lineWidth = 0.13; ctx.beginPath(); ctx.moveTo(0.03, -0.2); ctx.lineTo(0.04, -0.35); ctx.stroke();
      break;
    case "plateau":
      ctx.fillStyle = "#8d6644"; ctx.fillRect(-0.4, -0.05, 0.8, 0.35);
      ctx.fillStyle = "#c49a6b"; ellipse(ctx, 0, -0.05, 0.4, 0.14);
      break;
    case "hilly":
      ctx.fillStyle = "#6b9147"; ellipse(ctx, 0.12, 0.15, 0.34, 0.22);
      ctx.fillStyle = "#91ba64"; ellipse(ctx, -0.15, 0.08, 0.3, 0.24);
      break;
    case "village":
      ctx.fillStyle = "#e9dcbd"; ctx.fillRect(-0.28, -0.02, 0.56, 0.34);
      ctx.fillStyle = "#a0442f"; fillPoly(ctx, [{ x: -0.38, y: -0.02 }, { x: 0, y: -0.38 }, { x: 0.38, y: -0.02 }]);
      ctx.fillStyle = "#4a3020"; ctx.fillRect(-0.06, 0.12, 0.12, 0.2);
      break;
    case "shrine":
    default:
      ctx.strokeStyle = "#d4a24c"; ctx.lineWidth = 0.08;
      ctx.beginPath(); ctx.arc(0, 0, 0.32, 0, TAU); ctx.stroke();
      ctx.fillStyle = "#f3d27a";
      ctx.beginPath();
      for (let k = 0; k < 8; k++) { const r = k % 2 ? 0.1 : 0.26; const t = (k / 8) * TAU - Math.PI / 2; if (k === 0) ctx.moveTo(Math.cos(t) * r, Math.sin(t) * r); else ctx.lineTo(Math.cos(t) * r, Math.sin(t) * r); }
      ctx.closePath(); ctx.fill();
      break;
  }
  ctx.restore();
}
