/**
 * Per-frame ambient effects, all stateless functions of time (cheap, no
 * allocation-heavy particle systems): surf + shimmer on the sea, lava glow,
 * embers and smoke, shrine/crystal/window lights, snow, swamp mist, cloud
 * shadows, fog banks, birds and the lighthouse beam.
 * The context is already in map space (camera transform applied).
 */
import type { WorldGeometry, Bounds } from "./geometry";
import type { DynamicFeatures } from "./biomes";
import { hash1 } from "./noise";
import { glowSprite, blobSprite, sparkleTile } from "./sprites";

const TAU = Math.PI * 2;
const frac = (v: number) => v - Math.floor(v);

const patCache = new WeakMap<CanvasRenderingContext2D, CanvasPattern | null>();

function sprite(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, y: number, size: number, alpha: number) {
  if (alpha <= 0.003 || size <= 0) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
}

export function drawSea(ctx: CanvasRenderingContext2D, world: WorldGeometry, view: Bounds, t: number, reduced: boolean) {
  // shimmer
  let pat = patCache.get(ctx);
  if (pat === undefined) {
    pat = ctx.createPattern(sparkleTile(), "repeat");
    patCache.set(ctx, pat);
  }
  if (pat) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let k = 0; k < 2; k++) {
      const dir = k ? -1 : 1;
      pat.setTransform(new DOMMatrix().translate((reduced ? 0 : t * 2.2 * dir) + k * 90, (reduced ? 0 : t * 1.1) + k * 40).scale(0.42 + k * 0.18));
      ctx.globalAlpha = 0.07 + 0.05 * Math.sin(t * 0.9 + k * 2.1);
      ctx.fillStyle = pat;
      ctx.fillRect(view.minX, view.minY, view.maxX - view.minX, view.maxY - view.minY);
    }
    ctx.restore();
  }
  // surf rings rolling out from the coast, broken into foam dashes
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const rings = reduced ? 1 : 3;
  for (let k = 0; k < rings; k++) {
    const p = frac(t * 0.16 + k / rings);
    const a = 0.24 * (1 - p) * Math.min(1, p * 6);
    ctx.strokeStyle = `rgba(190,220,228,${a})`;
    ctx.lineWidth = 1.4 + p * 22;
    ctx.setLineDash([4 + k * 1.3, 3.2, 1.2, 4.5]);
    ctx.lineDashOffset = -t * 1.6 - k * 7;
    ctx.stroke(world.coastPath);
  }
  ctx.setLineDash([]);
  ctx.strokeStyle = `rgba(207,230,234,${0.2 + 0.06 * Math.sin(t * 1.3)})`;
  ctx.lineWidth = 2.4 + 0.7 * Math.sin(t * 1.1);
  ctx.stroke(world.coastPath);
  ctx.restore();
}

export function drawLandFx(
  ctx: CanvasRenderingContext2D,
  world: WorldGeometry,
  fx: DynamicFeatures,
  t: number,
  ppx: number,
  reduced: boolean,
) {
  ctx.save();
  // lava channels breathe
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  fx.lava.forEach((p, i) => {
    const pulse = 0.5 + 0.5 * Math.sin(t * 1.8 + i * 1.3);
    ctx.strokeStyle = `rgba(255,80,20,${0.16 + 0.16 * pulse})`;
    ctx.lineWidth = 3.2;
    ctx.stroke(p);
    ctx.strokeStyle = `rgba(255,200,110,${0.12 + 0.22 * pulse})`;
    ctx.lineWidth = 0.9;
    ctx.stroke(p);
  });
  const orange = glowSprite("#ff6a1f");
  const ember = glowSprite("#ffb347", 0.2);
  for (const [i, c] of fx.craters.entries()) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 1.4 + i);
    sprite(ctx, orange, c.x, c.y, c.r * 12, 0.55 + 0.25 * pulse);
    const n = reduced ? 4 : 12;
    for (let k = 0; k < n; k++) {
      const h = hash1(k, i * 31 + 7);
      const ph = frac(t * (0.22 + h * 0.18) + h);
      const x = c.x + Math.sin(ph * 7 + k) * 4 * ph + (h - 0.5) * c.r * 2;
      const y = c.y - ph * 36;
      sprite(ctx, ember, x, y, 2.2 * (1 - ph * 0.5), (1 - ph) * 0.9);
    }
  }
  // warm & arcane light sources
  fx.glows.forEach((g, i) => {
    const img = glowSprite(g.color);
    if (g.kind === "shrine") {
      const p = 0.5 + 0.5 * Math.sin(t * 1.1 + i);
      sprite(ctx, img, g.x, g.y, g.r * (2.2 + 0.25 * p), 0.32 + 0.18 * p);
      const motes = reduced ? 2 : 7;
      for (let k = 0; k < motes; k++) {
        const h = hash1(k, i * 13 + 3);
        const ph = frac(t * 0.12 + h);
        sprite(ctx, glowSprite(g.color, 0.3), g.x + (h - 0.5) * g.r * 1.2 + Math.sin(t + k) * 1.5, g.y + 4 - ph * 26, 2.2, (1 - ph) * Math.min(1, ph * 4) * 0.9);
      }
    } else if (g.kind === "crystal") {
      const tw = 0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.7);
      sprite(ctx, img, g.x, g.y, g.r * 2.4, 0.22 + 0.35 * tw);
    } else if (g.kind === "spore") {
      const p = 0.5 + 0.5 * Math.sin(t * 0.8 + i * 2);
      sprite(ctx, img, g.x, g.y, g.r * 2, 0.25 + 0.2 * p);
    } else {
      const fl = 0.75 + 0.25 * Math.sin(t * 9 + i * 3.1) * Math.sin(t * 5.3 + i);
      sprite(ctx, img, g.x, g.y, g.r * 2.6, 0.5 * fl);
    }
  });
  // lighthouse beam
  if (fx.lighthouse) {
    const L = fx.lighthouse;
    const ang = t * 0.7;
    for (const off of [0, Math.PI]) {
      const a = ang + off;
      const len = 70;
      const g = ctx.createRadialGradient(L.x, L.y, 0, L.x, L.y, len);
      g.addColorStop(0, "rgba(255,236,170,0.35)");
      g.addColorStop(1, "rgba(255,236,170,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(L.x, L.y);
      ctx.lineTo(L.x + Math.cos(a - 0.12) * len, L.y + Math.sin(a - 0.12) * len * 0.6);
      ctx.lineTo(L.x + Math.cos(a + 0.12) * len, L.y + Math.sin(a + 0.12) * len * 0.6);
      ctx.closePath();
      ctx.fill();
    }
    sprite(ctx, glowSprite("#ffe9a0"), L.x, L.y, 9, 0.9);
  }
  // pond glints
  if (!reduced) {
    const glint = glowSprite("#dff6ff", 0.4);
    fx.ponds.forEach((p, i) => {
      const tw = Math.max(0, Math.sin(t * 1.7 + i * 2.3));
      sprite(ctx, glint, p.x + (hash1(i, 5) - 0.5) * p.r, p.y + (hash1(i, 9) - 0.5) * p.r * 0.5, 2.4, tw * 0.5);
    });
  }
  ctx.globalCompositeOperation = "source-over";

  // smoke: craters (dark ash) and chimneys (pale)
  const ash = blobSprite("#16110f", 3), chimney = blobSprite("#9aa0ad", 5);
  for (const [i, c] of fx.craters.entries()) {
    const n = reduced ? 2 : 5;
    for (let k = 0; k < n; k++) {
      const ph = frac(t * 0.07 + k / n + i * 0.37);
      sprite(ctx, ash, c.x + ph * 22 + Math.sin(ph * 5 + i) * 3, c.y - 4 - ph * 34, 10 + ph * 26, 0.5 * (1 - ph) * Math.min(1, ph * 5));
    }
  }
  fx.chimneys.forEach((c, i) => {
    const n = reduced ? 1 : 3;
    for (let k = 0; k < n; k++) {
      const ph = frac(t * 0.18 + k / n + hash1(i, 2));
      sprite(ctx, chimney, c.x + ph * 5 + Math.sin(ph * 6 + i) * 0.8, c.y - ph * 11, 1.6 + ph * 5, 0.35 * (1 - ph) * Math.min(1, ph * 6));
    }
  });

  // snow over frozen regions
  const flake = glowSprite("#ffffff", 0.5);
  for (const id of fx.snow) {
    const m = world.byId.get(id);
    if (!m) continue;
    ctx.save();
    ctx.clip(m.path);
    const bw = m.bbox.maxX - m.bbox.minX, bh = m.bbox.maxY - m.bbox.minY;
    const n = reduced ? 20 : 70;
    const s = Math.max(1.1, 2.2 * ppx);
    for (let k = 0; k < n; k++) {
      const h1 = hash1(k, m.seed % 1000), h2 = hash1(k + 500, m.seed % 1000);
      const sp = 5 + h2 * 6;
      const y = m.bbox.minY + frac(h2 + (t * sp) / bh) * bh;
      const x = m.bbox.minX + frac(h1 + Math.sin(t * 0.6 + k) * 0.01 + t * 0.004) * bw;
      sprite(ctx, flake, x, y, s, 0.7);
    }
    ctx.restore();
  }

  // swamp / ravine mist
  const mist = blobSprite("#7f9a8c", 7);
  for (const z of fx.mist) {
    const m = world.byId.get(z.regionId);
    if (!m) continue;
    ctx.save();
    ctx.clip(m.path);
    const bw = m.bbox.maxX - m.bbox.minX, bh = m.bbox.maxY - m.bbox.minY;
    for (let k = 0; k < 7; k++) {
      const h = hash1(k, 77);
      const x = m.bbox.minX + frac(h + t * (0.004 + h * 0.004)) * (bw + 60) - 30;
      const y = m.bbox.minY + (0.15 + 0.7 * hash1(k, 78)) * bh + Math.sin(t * 0.3 + k) * 3;
      sprite(ctx, mist, x, y, 46 + h * 30, (0.22 + 0.1 * Math.sin(t * 0.5 + k)) * z.density);
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Cloud shadows + fog banks drifting over the whole world. */
export function drawAtmosphere(ctx: CanvasRenderingContext2D, b: Bounds, t: number, reduced: boolean) {
  ctx.save();
  const W = b.maxX - b.minX + 500, H = b.maxY - b.minY;
  const shadow = blobSprite("#000000", 11);
  for (let k = 0; k < 6; k++) {
    const h = hash1(k, 404);
    const x = b.minX - 250 + frac(h + (reduced ? 0 : t * 0.0045 * (0.7 + h))) * W;
    const y = b.minY + hash1(k, 405) * H;
    sprite(ctx, shadow, x, y, 170 + h * 140, 0.36);
  }
  const fog = blobSprite("#5d6680", 13);
  for (let k = 0; k < 5; k++) {
    const h = hash1(k, 606);
    const x = b.minX - 250 + frac(h + 0.5 + (reduced ? 0 : t * 0.0028 * (0.6 + h))) * W;
    const y = b.minY + hash1(k, 607) * H;
    sprite(ctx, fog, x, y, 220 + h * 160, 0.16);
  }
  ctx.restore();
}

/** An occasional flock crossing the map (screen-sized, map-positioned). */
export function drawBirds(ctx: CanvasRenderingContext2D, b: Bounds, t: number, ppx: number) {
  const period = 26;
  const cycle = Math.floor(t / period);
  const p = (t % period) / 14;
  if (p > 1) return;
  const y0 = b.minY + 60 + hash1(cycle, 808) * (b.maxY - b.minY - 120);
  const dir = hash1(cycle, 809) > 0.5 ? 1 : -1;
  const x0 = dir > 0 ? b.minX - 60 + p * (b.maxX - b.minX + 120) : b.maxX + 60 - p * (b.maxX - b.minX + 120);
  ctx.save();
  ctx.strokeStyle = "rgba(8,8,14,0.85)";
  ctx.lineWidth = 1.3 * ppx;
  ctx.lineCap = "round";
  const s = 4.2 * ppx;
  for (let i = 0; i < 6; i++) {
    const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1;
    const x = x0 - dir * row * 9 * ppx * 1.8, y = y0 + side * row * 6 * ppx * 1.6 - p * 30;
    const flap = Math.sin(t * 9 + i * 1.3) * 0.6;
    ctx.beginPath();
    ctx.moveTo(x - s, y - s * (0.3 + flap));
    ctx.quadraticCurveTo(x - s * 0.4, y - s * 0.1, x, y);
    ctx.quadraticCurveTo(x + s * 0.4, y - s * 0.1, x + s, y - s * (0.3 + flap));
    ctx.stroke();
  }
  ctx.restore();
  void TAU;
}
