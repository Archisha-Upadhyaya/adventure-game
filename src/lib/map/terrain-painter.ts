/**
 * Paints the static world into two offscreen bitmaps, once per resolution tier:
 *   - water: ink-black ocean with teal shelves following the coastline
 *   - land:  painted biomes, rivers, night grade, borders and coast ink
 * The per-frame renderer only composites these and animates on top.
 */
import { WorldGeometry, Bounds } from "./geometry";
import { mulberry32 } from "./noise";
import { regionPalette, rgba, OCEAN, NIGHT_GRADE } from "./palette";
import { PAINTERS, DynamicFeatures, emptyFeatures, PaintEnv, Prop } from "./biomes";
import { getRivers, River } from "./rivers";
import { SegmentIndex } from "./spatial";

export interface WorldBitmaps {
  land: HTMLCanvasElement;
  landRect: Bounds;
  water: HTMLCanvasElement;
  waterRect: Bounds;
  ppu: number;
  features: DynamicFeatures;
}

export const LAND_PAD = 6;
export const WATER_PAD = 220;

let riverIdx: SegmentIndex | null = null;
let coastIdx: SegmentIndex | null = null;

export function getIndexes(world: WorldGeometry) {
  if (!riverIdx) {
    riverIdx = new SegmentIndex(12);
    for (const r of getRivers()) riverIdx.addPolyline(r.pts);
  }
  if (!coastIdx) {
    coastIdx = new SegmentIndex(12);
    for (const loop of world.coastline) coastIdx.addPolyline(loop, true);
  }
  return { rivers: riverIdx, coast: coastIdx };
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function drawRiver(ctx: CanvasRenderingContext2D, r: River) {
  const n = r.pts.length;
  if (n < 2) return;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const passes: [string, number][] = [["#2f3a26", 1.0], ["#173f55", 0.78], ["#2c6f8e", 0.5], ["rgba(170,215,235,0.55)", 0.16]];
  for (const [col, k] of passes) {
    ctx.strokeStyle = col;
    for (let i = 1; i < n; i++) {
      const t = i / (n - 1);
      const w = r.w0 + (r.w1 - r.w0) * t;
      ctx.lineWidth = Math.max(0.15, (w + (k === 1 ? 1.4 : 0)) * k);
      ctx.beginPath();
      ctx.moveTo(r.pts[i - 1].x, r.pts[i - 1].y);
      ctx.lineTo(r.pts[i].x, r.pts[i].y);
      ctx.stroke();
    }
  }
}

export function paintWater(world: WorldGeometry, ppu: number): { canvas: HTMLCanvasElement; rect: Bounds } {
  const b = world.bounds;
  const rect = { minX: b.minX - WATER_PAD, minY: b.minY - WATER_PAD, maxX: b.maxX + WATER_PAD, maxY: b.maxY + WATER_PAD };
  const c = makeCanvas((rect.maxX - rect.minX) * ppu, (rect.maxY - rect.minY) * ppu);
  const ctx = c.getContext("2d")!;
  ctx.setTransform(ppu, 0, 0, ppu, -rect.minX * ppu, -rect.minY * ppu);
  ctx.fillStyle = OCEAN.abyss;
  ctx.fillRect(rect.minX, rect.minY, rect.maxX - rect.minX, rect.maxY - rect.minY);
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  const g = ctx.createRadialGradient(cx, cy, 50, cx, cy, Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.85);
  g.addColorStop(0, OCEAN.mid);
  g.addColorStop(0.55, OCEAN.deep);
  g.addColorStop(1, OCEAN.abyss);
  ctx.fillStyle = g;
  ctx.fillRect(rect.minX, rect.minY, rect.maxX - rect.minX, rect.maxY - rect.minY);

  // Continental shelves: stacked coastline strokes, deep -> shallow.
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const shelves: [number, string, number][] = [
    [110, OCEAN.mid, 0.35], [70, OCEAN.shelf, 0.3], [44, OCEAN.shelf, 0.4], [26, OCEAN.shallow, 0.38], [13, OCEAN.shallow, 0.5], [6, OCEAN.lagoon, 0.45],
  ];
  for (const [w, col, a] of shelves) {
    ctx.strokeStyle = rgba(col, a);
    ctx.lineWidth = w;
    ctx.stroke(world.coastPath);
  }

  // Cartographer's wave hatches in the open sea.
  const { coast } = getIndexes(world);
  const rng = mulberry32(4242);
  ctx.strokeStyle = "rgba(120,150,190,0.10)";
  ctx.lineWidth = 0.6;
  for (let i = 0; i < 520; i++) {
    const x = rect.minX + rng() * (rect.maxX - rect.minX);
    const y = rect.minY + rng() * (rect.maxY - rect.minY);
    const len = 4 + rng() * 6;
    if (coast.dist(x, y, 30) < 26) continue;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len * 0.25, y - 1.6, x + len * 0.5, y);
    ctx.quadraticCurveTo(x + len * 0.75, y + 1.6, x + len, y);
    ctx.stroke();
  }

  // Land casts a soft shadow onto the water.
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.75)";
  ctx.shadowBlur = 16 * ppu;
  ctx.shadowOffsetX = 4 * ppu;
  ctx.shadowOffsetY = 6 * ppu;
  ctx.fillStyle = "#000";
  ctx.fill(world.landPath);
  ctx.restore();
  return { canvas: c, rect };
}

export interface LandResult { canvas: HTMLCanvasElement; rect: Bounds; features: DynamicFeatures }

/**
 * Paint the land as a generator that yields between chunks of work, so the
 * caller can time-slice it across frames (see `runSliced`). Running it to
 * completion synchronously gives the identical result.
 */
export function* paintLandSteps(world: WorldGeometry, ppu: number, noiseTex: HTMLCanvasElement): Generator<void, LandResult, void> {
  const b = world.bounds;
  const rect = { minX: b.minX - LAND_PAD, minY: b.minY - LAND_PAD, maxX: b.maxX + LAND_PAD, maxY: b.maxY + LAND_PAD };
  const W = rect.maxX - rect.minX, H = rect.maxY - rect.minY;
  const c = makeCanvas(W * ppu, H * ppu);
  const ctx = c.getContext("2d")!;
  ctx.setTransform(ppu, 0, 0, ppu, -rect.minX * ppu, -rect.minY * ppu);
  const fx = emptyFeatures();
  const idx = getIndexes(world);
  const pals = new Map(world.regions.map((m) => [m.id, regionPalette(m.type, m.name)]));
  const reset = () => {
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  };

  // 0) neutral underpaint so anti-aliased clip seams never show water
  ctx.fillStyle = "#4d5440";
  ctx.fill(world.landPath);

  // 1) base washes
  for (const m of world.regions) {
    const pal = pals.get(m.id)!;
    const rng = mulberry32(m.seed);
    ctx.save();
    ctx.clip(m.path);
    ctx.fillStyle = pal.base;
    ctx.fill(m.path);
    const n = Math.round(m.radius * 0.8);
    for (let i = 0; i < n; i++) {
      const x = m.bbox.minX + rng() * (m.bbox.maxX - m.bbox.minX);
      const y = m.bbox.minY + rng() * (m.bbox.maxY - m.bbox.minY);
      const r = m.radius * (0.15 + rng() * 0.3);
      const col = pal.tones[Math.floor(rng() * pal.tones.length)];
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(col, 0.6));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
  }
  yield;

  // 2) colour bleed across borders so the continent reads as one landmass
  ctx.lineJoin = "round";
  for (const m of world.regions) {
    ctx.save();
    ctx.clip(m.path);
    for (const nbId of m.region.neighbors) {
      const nb = world.byId.get(nbId);
      if (!nb) continue;
      const col = pals.get(nbId)!.base;
      for (const [w, a] of [[20, 0.14], [11, 0.2], [5, 0.28]] as const) {
        ctx.strokeStyle = rgba(col, a);
        ctx.lineWidth = w;
        ctx.stroke(nb.path);
      }
    }
    ctx.restore();
  }
  yield;

  // 3) painterly grain (two scales of tileable noise, soft-light)
  ctx.save();
  ctx.clip(world.landPath);
  const pat = ctx.createPattern(noiseTex, "repeat");
  if (pat) {
    for (const [tile, alpha, ox] of [[220, 0.75, 0], [48, 0.35, 17]] as const) {
      pat.setTransform(new DOMMatrix().translate(ox, ox * 0.6).scale(tile / noiseTex.width));
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = "soft-light";
      ctx.fillStyle = pat;
      ctx.fillRect(rect.minX, rect.minY, W, H);
    }
  }
  reset();
  // 4) rivers
  for (const r of getRivers()) drawRiver(ctx, r);
  ctx.restore();
  yield;

  // 5) biome ground detail (clipped per region), then tall props sorted
  //    back-to-front across the whole continent (clipped only to land, so
  //    peaks and canopies may overlap a border but never spill into the sea).
  const props: Prop[] = [];
  for (const m of world.regions) {
    const painter = PAINTERS[m.type] ?? PAINTERS.hilly;
    const env: PaintEnv = {
      ctx, world, m, pal: pals.get(m.id)!, rng: mulberry32((m.seed ^ 0x9e3779b9) >>> 0),
      rivers: idx.rivers, coast: idx.coast, fx, props,
    };
    ctx.save();
    ctx.clip(m.path);
    try {
      painter(env);
    } catch (e) {
      console.warn("[map] biome painter failed for", m.name, e);
    }
    ctx.restore();
    reset();
    yield;
  }
  props.sort((p, q) => p.y - q.y);
  ctx.save();
  ctx.clip(world.landPath);
  for (let i = 0; i < props.length; i++) {
    try {
      props[i].d();
    } catch (e) {
      console.warn("[map] prop failed", e);
    }
    if (i % 250 === 249) {
      reset();
      yield;
    }
  }
  reset();

  // 6) night grade: drop value, desaturate, cold moonlight from the top-left
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = NIGHT_GRADE.multiply;
  ctx.fillRect(rect.minX, rect.minY, W, H);
  ctx.globalCompositeOperation = "saturation";
  ctx.globalAlpha = NIGHT_GRADE.desaturate;
  ctx.fillStyle = "#808080";
  ctx.fillRect(rect.minX, rect.minY, W, H);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "soft-light";
  const moon = ctx.createLinearGradient(b.minX, b.minY, b.maxX, b.maxY);
  moon.addColorStop(0, "rgba(200,215,255,0.55)");
  moon.addColorStop(0.45, "rgba(120,130,170,0.15)");
  moon.addColorStop(1, "rgba(0,0,20,0.65)");
  ctx.fillStyle = moon;
  ctx.fillRect(rect.minX, rect.minY, W, H);
  reset();
  ctx.restore();
  yield;

  // 7) soft inner shading along every region edge
  for (const m of world.regions) {
    ctx.save();
    ctx.clip(m.path);
    for (const [w, a] of [[12, 0.12], [6, 0.13], [2.5, 0.15]] as const) {
      ctx.strokeStyle = `rgba(4,4,14,${a})`;
      ctx.lineWidth = w;
      ctx.stroke(m.path);
    }
    ctx.restore();
  }

  // 8) hand-inked borders: faint light edge + dark dashed ink
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(230,210,170,0.12)";
  ctx.lineWidth = 1.5;
  ctx.stroke(world.borderPath);
  ctx.strokeStyle = "rgba(6,5,5,0.66)";
  ctx.lineWidth = 0.6;
  ctx.setLineDash([2.6, 1.5, 0.6, 1.5]);
  ctx.stroke(world.borderPath);
  ctx.setLineDash([]);
  ctx.restore();

  // 9) coastline: pale beach/foam rim on the land side, then dark ink
  ctx.save();
  ctx.clip(world.landPath);
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(190,180,150,0.26)";
  ctx.lineWidth = 4.2;
  ctx.stroke(world.coastPath);
  ctx.strokeStyle = "rgba(14,18,22,0.5)";
  ctx.lineWidth = 1.6;
  ctx.stroke(world.coastPath);
  ctx.restore();
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(3,3,6,0.92)";
  ctx.lineWidth = 0.9;
  ctx.stroke(world.coastPath);

  return { canvas: c, rect, features: fx };
}

/** Run a paint generator to completion synchronously. */
export function runToEnd<T>(gen: Generator<void, T, void>): T {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
}

/**
 * Time-slice a paint generator: do up to `budgetMs` of work per animation
 * frame. Returns a cancel function.
 */
export function runSliced<T>(gen: Generator<void, T, void>, budgetMs: number, onDone: (v: T) => void): () => void {
  let cancelled = false;
  let handle = 0;
  const step = () => {
    if (cancelled) return;
    const t0 = performance.now();
    for (;;) {
      const r = gen.next();
      if (r.done) { onDone(r.value); return; }
      if (performance.now() - t0 > budgetMs) break;
    }
    handle = requestAnimationFrame(step);
  };
  handle = requestAnimationFrame(step);
  return () => { cancelled = true; cancelAnimationFrame(handle); };
}
