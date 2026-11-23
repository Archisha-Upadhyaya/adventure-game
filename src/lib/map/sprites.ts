/**
 * Asset loading + offscreen caches for the world map: hero tokens, glow and
 * smoke sprites, region labels, name plates, the compass rose and the title
 * cartouche. Everything expensive is rasterised once and blitted per frame.
 */
import { heroSpriteUrl, HERO_SPRITE_SIZE } from "@/lib/visuals/sprites";
import { drawBiomeIcon } from "./biomes";
import { hexToRgb } from "./palette";

export const ROLES = ["WARRIOR", "MAGE", "HEALER", "ROGUE", "NAVIGATOR", "HUNTER"] as const;

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/* ───────────── fonts ───────────── */

export function cssFontFamily(varName: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return v ? `${v}, ${fallback}` : fallback;
}

export async function ensureFonts(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const display = cssFontFamily("--font-display", "serif");
  const body = cssFontFamily("--font-body", "serif");
  const loads = [`700 16px ${display}`, `900 16px ${display}`, `600 16px ${display}`, `italic 400 16px ${body}`].map((f) =>
    document.fonts.load(f).catch(() => []),
  );
  const timeout = new Promise((r) => setTimeout(r, 2500));
  await Promise.race([Promise.all(loads).then(() => document.fonts.ready), timeout]);
}

/* ───────────── heroes ───────────── */

interface HeroEntry { img: HTMLImageElement; vector: boolean; aspect: number }

export class HeroSprites {
  private imgs = new Map<string, HeroEntry>();
  private cache = new Map<string, HTMLCanvasElement>();

  async load(): Promise<void> {
    await Promise.all(
      ROLES.map(async (role) => {
        const svg = await loadImage(heroSpriteUrl(role));
        if (svg) {
          const nw = svg.naturalWidth || HERO_SPRITE_SIZE.w, nh = svg.naturalHeight || HERO_SPRITE_SIZE.h;
          this.imgs.set(role, { img: svg, vector: true, aspect: nw / nh });
          return;
        }
        const png = await loadImage(`/sprites/characters/${role.toLowerCase()}.png`);
        if (png && png.naturalWidth > 0) this.imgs.set(role, { img: png, vector: false, aspect: png.naturalWidth / png.naturalHeight });
      }),
    );
  }

  aspect(role: string): number {
    return this.imgs.get(role)?.aspect ?? HERO_SPRITE_SIZE.w / HERO_SPRITE_SIZE.h;
  }

  /**
   * Token raster for `role` at `hDev` device pixels tall, with a dark ink
   * outline and a faint role-coloured rim. Returned canvas has `pad` px of
   * margin on every side.
   */
  get(role: string, hDev: number, rim: string): { c: HTMLCanvasElement; pad: number } | null {
    const e = this.imgs.get(role);
    if (!e) return null;
    const h = Math.max(16, Math.round(hDev / 6) * 6);
    const key = `${role}:${h}`;
    const pad = Math.max(3, Math.round(h * 0.03));
    let c = this.cache.get(key);
    if (c) return { c, pad };
    const w = Math.round(h * e.aspect);
    // 1) the sprite at target size
    const base = canvas(w, h);
    const bctx = base.getContext("2d")!;
    bctx.imageSmoothingEnabled = true;
    bctx.imageSmoothingQuality = "high";
    if (e.vector) {
      bctx.drawImage(e.img, 0, 0, w, h);
    } else {
      // step down large raster art for clean minification
      let src: CanvasImageSource = e.img;
      let sw = e.img.naturalWidth, sh = e.img.naturalHeight;
      while (sw / 2 > w * 1.5) {
        const half = canvas(sw / 2, sh / 2);
        const hc = half.getContext("2d")!;
        hc.imageSmoothingQuality = "high";
        hc.drawImage(src, 0, 0, half.width, half.height);
        src = half;
        sw = half.width;
        sh = half.height;
      }
      bctx.drawImage(src, 0, 0, w, h);
    }
    // 2) silhouettes for outline + rim
    const sil = (col: string) => {
      const s = canvas(w, h);
      const sc = s.getContext("2d")!;
      sc.drawImage(base, 0, 0);
      sc.globalCompositeOperation = "source-in";
      sc.fillStyle = col;
      sc.fillRect(0, 0, w, h);
      return s;
    };
    const ink = sil("rgba(4,3,8,0.95)");
    const glow = sil(rim);
    c = canvas(w + pad * 2, h + pad * 2);
    const ctx = c.getContext("2d")!;
    const o = Math.max(1, h / 90);
    ctx.globalAlpha = 0.55;
    for (let a = 0; a < 8; a++) {
      const t = (a / 8) * Math.PI * 2;
      ctx.drawImage(glow, pad + Math.cos(t) * o * 2.2, pad + Math.sin(t) * o * 2.2);
    }
    ctx.globalAlpha = 1;
    for (let a = 0; a < 8; a++) {
      const t = (a / 8) * Math.PI * 2;
      ctx.drawImage(ink, pad + Math.cos(t) * o, pad + Math.sin(t) * o);
    }
    ctx.drawImage(base, pad, pad);
    this.cache.set(key, c);
    if (this.cache.size > 80) this.cache.delete(this.cache.keys().next().value as string);
    return { c, pad };
  }
}

/* ───────────── soft sprites ───────────── */

const glowCache = new Map<string, HTMLCanvasElement>();

/** Radial glow, 128px, colour -> transparent. Draw with "lighter". */
export function glowSprite(color: string, hard = 0.0): HTMLCanvasElement {
  const key = `${color}:${hard}`;
  let c = glowCache.get(key);
  if (c) return c;
  c = canvas(128, 128);
  const ctx = c.getContext("2d")!;
  const [r, g, b] = color.startsWith("#") ? hexToRgb(color) : [255, 255, 255];
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grad.addColorStop(Math.max(0.05, hard), `rgba(${r},${g},${b},0.6)`);
  grad.addColorStop(0.45, `rgba(${r},${g},${b},0.18)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  glowCache.set(key, c);
  return c;
}

/** Lumpy soft blob for smoke / mist / cloud shadows. */
export function blobSprite(color: string, seed = 1): HTMLCanvasElement {
  const key = `blob:${color}:${seed}`;
  let c = glowCache.get(key);
  if (c) return c;
  c = canvas(160, 160);
  const ctx = c.getContext("2d")!;
  const [r, g, b] = hexToRgb(color);
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 9; i++) {
    const x = 50 + rnd() * 60, y = 55 + rnd() * 50, rad = 22 + rnd() * 30;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, `rgba(${r},${g},${b},0.42)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 160, 160);
  }
  glowCache.set(key, c);
  return c;
}

/** Tileable sparkle field for the sea shimmer. */
export function sparkleTile(): HTMLCanvasElement {
  const key = "sparkle";
  let c = glowCache.get(key);
  if (c) return c;
  c = canvas(256, 256);
  const ctx = c.getContext("2d")!;
  let s = 1234;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * 256, y = rnd() * 256, len = 2 + rnd() * 5;
    ctx.strokeStyle = `rgba(190,225,255,${0.25 + rnd() * 0.5})`;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.stroke();
  }
  glowCache.set(key, c);
  return c;
}

/* ───────────── labels & plates ───────────── */

export interface LabelSprite { c: HTMLCanvasElement; w: number; h: number }

const labelCache = new Map<string, LabelSprite>();

export function clearTextCaches() {
  labelCache.clear();
}

/** Region name: parchment Cinzel with a dark halo, plus a biome medallion. */
export function regionLabel(name: string, type: string, px: number, dpr: number, state: "normal" | "hover" | "current"): LabelSprite {
  const key = `${name}|${px}|${dpr}|${state}`;
  const hit = labelCache.get(key);
  if (hit) return hit;
  const family = cssFontFamily("--font-display", "Georgia, serif");
  const font = `700 ${px * dpr}px ${family}`;
  const meas = canvas(4, 4).getContext("2d")!;
  meas.font = font;
  const text = name.toUpperCase();
  const spacing = px * dpr * 0.08;
  let tw = 0;
  for (const ch of text) tw += meas.measureText(ch).width + spacing;
  tw -= spacing;
  const icon = px * dpr * 1.5;
  const padX = px * dpr * 0.9, padY = px * dpr * 0.55;
  const w = Math.ceil(icon + px * dpr * 0.45 + tw + padX * 2);
  const h = Math.ceil(Math.max(icon, px * dpr * 1.2) + padY * 2);
  const c = canvas(w, h);
  const ctx = c.getContext("2d")!;
  const cy = h / 2;
  // dark ribbon behind for legibility
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  const a = state === "normal" ? 0.55 : 0.75;
  grad.addColorStop(0, "rgba(6,5,12,0)");
  grad.addColorStop(0.12, `rgba(6,5,12,${a})`);
  grad.addColorStop(0.88, `rgba(6,5,12,${a})`);
  grad.addColorStop(1, "rgba(6,5,12,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(0, cy - px * dpr * 0.78, w, px * dpr * 1.56, px * dpr * 0.78);
  ctx.fill();
  if (state !== "normal") {
    ctx.strokeStyle = state === "current" ? "rgba(243,210,122,0.55)" : "rgba(236,223,194,0.35)";
    ctx.lineWidth = Math.max(1, dpr * 0.8);
    ctx.beginPath();
    ctx.moveTo(w * 0.14, cy + px * dpr * 0.72);
    ctx.lineTo(w * 0.86, cy + px * dpr * 0.72);
    ctx.stroke();
  }
  // medallion
  const mx = padX + icon / 2;
  ctx.fillStyle = "#0e0c15";
  ctx.beginPath();
  ctx.arc(mx, cy, icon / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = state === "current" ? "#f3d27a" : "#d4a24c";
  ctx.lineWidth = Math.max(1, dpr * 0.9);
  ctx.stroke();
  ctx.save();
  ctx.translate(mx, cy);
  drawBiomeIcon(ctx, type, icon * 0.78);
  ctx.restore();
  // text
  ctx.font = font;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const col = state === "current" ? "#f3d27a" : state === "hover" ? "#fff4dc" : "#ecdfc2";
  let x = padX + icon + px * dpr * 0.45;
  const ty = cy + px * dpr * 0.06;
  for (const ch of text) {
    ctx.strokeStyle = "rgba(4,3,8,0.92)";
    ctx.lineWidth = px * dpr * 0.32;
    ctx.strokeText(ch, x, ty);
    ctx.fillStyle = col;
    ctx.fillText(ch, x, ty);
    x += meas.measureText(ch).width + spacing;
  }
  const out = { c, w: w / dpr, h: h / dpr };
  labelCache.set(key, out);
  if (labelCache.size > 400) labelCache.delete(labelCache.keys().next().value as string);
  return out;
}

export function namePlate(name: string, color: string, px: number, dpr: number, self: boolean): LabelSprite {
  const key = `np|${name}|${color}|${px}|${dpr}|${self}`;
  const hit = labelCache.get(key);
  if (hit) return hit;
  const family = cssFontFamily("--font-display", "Georgia, serif");
  const font = `700 ${px * dpr}px ${family}`;
  const meas = canvas(4, 4).getContext("2d")!;
  meas.font = font;
  const label = name.length > 14 ? name.slice(0, 13) + "…" : name;
  const tw = meas.measureText(label).width;
  const padX = px * dpr * 0.7, h = Math.ceil(px * dpr * 1.7);
  const w = Math.ceil(tw + padX * 2);
  const c = canvas(w + 4 * dpr, h + 4 * dpr);
  const ctx = c.getContext("2d")!;
  ctx.translate(2 * dpr, 2 * dpr);
  ctx.fillStyle = "rgba(8,6,14,0.86)";
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.globalAlpha = self ? 1 : 0.8;
  ctx.lineWidth = Math.max(1, dpr * (self ? 1.4 : 1));
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = self ? "#fff4dc" : color;
  ctx.fillText(label, w / 2, h / 2 + px * dpr * 0.06);
  const out = { c, w: c.width / dpr, h: c.height / dpr };
  labelCache.set(key, out);
  return out;
}

/* ───────────── compass rose & cartouche ───────────── */

export function compassRose(size: number, dpr: number): HTMLCanvasElement {
  const S = size * dpr;
  const c = canvas(S, S);
  const ctx = c.getContext("2d")!;
  const r = S / 2;
  ctx.translate(r, r);
  const ring = (rad: number, w: number, col: string) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.stroke();
  };
  const bg = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.95);
  bg.addColorStop(0, "rgba(14,12,21,0.75)");
  bg.addColorStop(1, "rgba(14,12,21,0)");
  ctx.fillStyle = bg;
  ctx.fillRect(-r, -r, S, S);
  ring(r * 0.78, dpr * 1.2, "rgba(212,162,76,0.8)");
  ring(r * 0.7, dpr * 0.6, "rgba(212,162,76,0.5)");
  for (let i = 0; i < 32; i++) {
    const t = (i / 32) * Math.PI * 2;
    const l = i % 4 === 0 ? 0.1 : 0.05;
    ctx.strokeStyle = "rgba(243,210,122,0.7)";
    ctx.lineWidth = dpr * 0.7;
    ctx.beginPath();
    ctx.moveTo(Math.cos(t) * r * 0.7, Math.sin(t) * r * 0.7);
    ctx.lineTo(Math.cos(t) * r * (0.7 + l), Math.sin(t) * r * (0.7 + l));
    ctx.stroke();
  }
  const star = (len: number, wid: number, rot: number, light: string, dark: string) => {
    for (let k = 0; k < 4; k++) {
      const t = rot + (k * Math.PI) / 2 - Math.PI / 2;
      const tip = { x: Math.cos(t) * len, y: Math.sin(t) * len };
      const l = { x: Math.cos(t - Math.PI / 2) * wid, y: Math.sin(t - Math.PI / 2) * wid };
      const rr = { x: Math.cos(t + Math.PI / 2) * wid, y: Math.sin(t + Math.PI / 2) * wid };
      ctx.fillStyle = light;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(l.x, l.y); ctx.lineTo(tip.x, tip.y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = dark;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(rr.x, rr.y); ctx.lineTo(tip.x, tip.y); ctx.closePath(); ctx.fill();
    }
  };
  star(r * 0.6, r * 0.09, Math.PI / 4, "#b9a989", "#5a4a32");
  star(r * 0.86, r * 0.13, 0, "#f3d27a", "#8a5a1c");
  ctx.fillStyle = "#0e0c15";
  ctx.beginPath(); ctx.arc(0, 0, r * 0.07, 0, Math.PI * 2); ctx.fill();
  ring(r * 0.07, dpr, "#f3d27a");
  ctx.font = `900 ${r * 0.26}px ${cssFontFamily("--font-display", "serif")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = r * 0.06;
  ctx.strokeStyle = "rgba(4,3,8,0.9)";
  ctx.strokeText("N", 0, -r * 0.92 + r * 0.1);
  ctx.fillStyle = "#f3d27a";
  ctx.fillText("N", 0, -r * 0.92 + r * 0.1);
  return c;
}

export function titleCartouche(dpr: number, hint: string): { c: HTMLCanvasElement; w: number; h: number } {
  const display = cssFontFamily("--font-display", "Georgia, serif");
  const body = cssFontFamily("--font-body", "Georgia, serif");
  const W = 460, H = 74;
  const c = canvas(W * dpr, H * dpr);
  const ctx = c.getContext("2d")!;
  ctx.scale(dpr, dpr);
  const cx = W / 2;
  // dark scroll body
  const bodyPath = new Path2D();
  bodyPath.moveTo(70, 10);
  bodyPath.lineTo(W - 70, 10);
  bodyPath.quadraticCurveTo(W - 44, 28, W - 70, 50);
  bodyPath.lineTo(70, 50);
  bodyPath.quadraticCurveTo(44, 28, 70, 10);
  const g = ctx.createLinearGradient(0, 10, 0, 50);
  g.addColorStop(0, "rgba(28,22,40,0.92)");
  g.addColorStop(1, "rgba(10,8,16,0.95)");
  ctx.fillStyle = g;
  ctx.shadowColor = "rgba(0,0,0,0.7)";
  ctx.shadowBlur = 14;
  ctx.fill(bodyPath);
  ctx.shadowBlur = 0;
  const gold = ctx.createLinearGradient(0, 8, 0, 52);
  gold.addColorStop(0, "#f3d27a");
  gold.addColorStop(0.5, "#d4a24c");
  gold.addColorStop(1, "#8a5a1c");
  ctx.strokeStyle = gold;
  ctx.lineWidth = 1.4;
  ctx.stroke(bodyPath);
  // flourishes
  ctx.lineWidth = 1.1;
  for (const s of [-1, 1]) {
    const ex = cx + s * (W / 2 - 58);
    ctx.beginPath();
    ctx.moveTo(ex, 30);
    ctx.bezierCurveTo(ex + s * 20, 14, ex + s * 40, 20, ex + s * 34, 32);
    ctx.bezierCurveTo(ex + s * 30, 40, ex + s * 20, 36, ex + s * 24, 30);
    ctx.stroke();
    ctx.fillStyle = "#f3d27a";
    ctx.beginPath();
    ctx.moveTo(cx + s * 120, 30);
    ctx.lineTo(cx + s * 126, 26);
    ctx.lineTo(cx + s * 132, 30);
    ctx.lineTo(cx + s * 126, 34);
    ctx.closePath();
    ctx.fill();
  }
  ctx.font = `900 22px ${display}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const letters = "SCHATTENREICH";
  const sp = 3.2;
  let tw = 0;
  for (const ch of letters) tw += ctx.measureText(ch).width + sp;
  tw -= sp;
  let x = cx - tw / 2;
  ctx.textAlign = "left";
  for (const ch of letters) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(4,3,8,0.9)";
    ctx.strokeText(ch, x, 31);
    ctx.fillStyle = gold;
    ctx.fillText(ch, x, 31);
    x += ctx.measureText(ch).width + sp;
  }
  ctx.textAlign = "center";
  ctx.font = `italic 400 12.5px ${body}`;
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(4,3,8,0.85)";
  ctx.strokeText(hint, cx, 63);
  ctx.fillStyle = "rgba(236,223,194,0.85)";
  ctx.fillText(hint, cx, 63);
  return { c, w: W, h: H };
}
