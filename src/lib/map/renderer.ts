/**
 * MapRenderer: owns the RAF loop, camera, input gestures, terrain bitmaps and
 * per-frame compositing of the living world map. React feeds it state via
 * `setView`; it never triggers React renders itself except through the
 * `onReady` callback.
 */
import type { Player } from "@/types/game";
import { drawCharacterSprite } from "@/utils/map-drawing";
import { getWorld, regionAt, MapRegion, Bounds } from "./geometry";
import { Camera } from "./camera";
import { paintWater, paintLandSteps, runSliced, LandResult, LAND_PAD } from "./terrain-painter";
import { makeNoiseTexture, hash1 } from "./noise";
import {
  HeroSprites, ensureFonts, glowSprite, blobSprite, regionLabel, namePlate, compassRose, titleCartouche,
  clearTextCaches, cssFontFamily,
} from "./sprites";
import { TravelSystem, Token } from "./tokens";
import { drawSea, drawLandFx, drawAtmosphere, drawBirds } from "./effects";
import { roleGlow, rgba, OCEAN } from "./palette";

export interface MapViewState {
  players: Player[] | null;
  localId: string | null;
  turnId: string | null;
  movable: string[];
  currentRegionId: string | null;
  selectedId: string | null;
  teleport: boolean;
  treasureRegion: string | null;
  questRegions: string[];
  playing: boolean;
}

const TAU = Math.PI * 2;
const frac = (v: number) => v - Math.floor(v);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const HINT = "Click a region to travel · Drag to pan · Scroll to zoom · Double-click to reset";

export class MapRenderer {
  readonly world = getWorld();
  readonly cam: Camera;
  readonly travel: TravelSystem;
  private heroes = new HeroSprites();

  private raf = 0;
  private last = 0;
  private t = 0;
  private destroyed = false;
  private reduced = false;

  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private detach: (() => void) | null = null;
  private dpr = 1;

  private noise: HTMLCanvasElement | null = null;
  private water: { canvas: HTMLCanvasElement; rect: Bounds } | null = null;
  private land: LandResult | null = null;
  private landPpu = 0;
  private painting = false;
  private cancelPaint: (() => void) | null = null;
  private wantPpu = 0;
  private wantSince = 0;

  private view: MapViewState = {
    players: null, localId: null, turnId: null, movable: [], currentRegionId: null, selectedId: null,
    teleport: false, treasureRegion: null, questRegions: [], playing: false,
  };
  private movable = new Set<string>();
  hoverId: string | null = null;

  private assetsReady = false;
  private readyFired = false;
  private vignette: HTMLCanvasElement | null = null;
  private vignetteKey = "";
  private compass: HTMLCanvasElement | null = null;
  private cartouche: { c: HTMLCanvasElement; w: number; h: number } | null = null;
  private uiKey = "";
  private cursor = "";

  // gestures
  private pointers = new Map<number, { x: number; y: number }>();
  private dragStart: { x: number; y: number } | null = null;
  private dragging = false;
  private suppressClick = false;
  private pinchDist = 0;
  private pinchMid = { x: 0, y: 0 };
  private followBlocked = false;

  constructor(private getCanvas: () => HTMLCanvasElement | null, private onReady: () => void) {
    this.cam = new Camera(this.world.bounds);
    this.travel = new TravelSystem(this.world);
  }

  /* ───────────── lifecycle ───────────── */

  start() {
    if (typeof window === "undefined") return;
    this.reduced = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.addEventListener("visibilitychange", this.onVisibility);
    this.raf = requestAnimationFrame(this.frame);
    void this.loadAssets();
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.cancelPaint?.();
    this.detach?.();
    this.detach = null;
    document.removeEventListener("visibilitychange", this.onVisibility);
  }

  private async loadAssets() {
    await Promise.all([ensureFonts(), this.heroes.load()]);
    if (this.destroyed) return;
    clearTextCaches();
    this.uiKey = "";
    this.noise = makeNoiseTexture(256, 99);
    this.assetsReady = true;
  }

  private onVisibility = () => {
    if (this.destroyed) return;
    cancelAnimationFrame(this.raf);
    if (!document.hidden) {
      this.last = 0;
      this.raf = requestAnimationFrame(this.frame);
    }
  };

  /* ───────────── React-facing API ───────────── */

  setView(v: MapViewState) {
    this.view = v;
    this.movable = new Set(v.movable);
    this.travel.sync(v.players, this.t, this.reduced);
  }

  setHover(id: string | null) {
    this.hoverId = id;
  }

  regionAtClient(clientX: number, clientY: number): MapRegion | null {
    const c = this.canvas ?? this.getCanvas();
    if (!c) return null;
    const r = c.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    const p = this.cam.toMap(((clientX - r.left) / r.width) * this.cam.vw, ((clientY - r.top) / r.height) * this.cam.vh);
    return regionAt(this.world, p.x, p.y);
  }

  /** True if the click that is about to be handled ended a drag/pinch. */
  consumeClickSuppression(): boolean {
    const s = this.suppressClick;
    this.suppressClick = false;
    return s;
  }

  /* ───────────── canvas + input ───────────── */

  private ensureCanvas() {
    const c = this.getCanvas();
    if (c === this.canvas) return;
    this.detach?.();
    this.detach = null;
    this.canvas = c;
    this.ctx = c ? c.getContext("2d") : null;
    this.cursor = "";
    if (!c) return;
    c.style.touchAction = "none";
    const local = (e: { clientX: number; clientY: number }) => {
      const r = c.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.dragStart = { x: e.clientX, y: e.clientY };
        this.dragging = false;
        this.suppressClick = false;
      } else if (this.pointers.size === 2) {
        this.dragging = true;
        this.suppressClick = true;
        this.pinchDist = 0;
      }
      try { c.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    const move = (e: PointerEvent) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const prev = { x: p.x, y: p.y };
      p.x = e.clientX;
      p.y = e.clientY;
      if (this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const r = c.getBoundingClientRect();
        const mid = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
        if (this.pinchDist > 0 && d > 0) {
          this.cam.zoomAt(mid.x, mid.y, d / this.pinchDist);
          this.cam.panBy(mid.x - this.pinchMid.x, mid.y - this.pinchMid.y);
        }
        this.pinchDist = d;
        this.pinchMid = mid;
        this.followBlocked = true;
        return;
      }
      if (!this.dragging && this.dragStart && Math.hypot(p.x - this.dragStart.x, p.y - this.dragStart.y) > 6) {
        this.dragging = true;
        this.suppressClick = true;
      }
      if (this.dragging) {
        this.cam.panBy(p.x - prev.x, p.y - prev.y);
        this.followBlocked = true;
      }
    };
    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinchDist = 0;
      if (this.pointers.size === 0) {
        this.dragging = false;
        this.dragStart = null;
      }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const p = local(e);
      this.cam.zoomAt(p.x, p.y, Math.exp(-e.deltaY * unit * 0.0016));
    };
    const dbl = (e: MouseEvent) => {
      e.preventDefault();
      this.cam.reset();
    };
    const leave = () => {
      this.hoverId = null;
    };
    c.addEventListener("pointerdown", down);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener("wheel", wheel, { passive: false });
    c.addEventListener("dblclick", dbl);
    c.addEventListener("mouseleave", leave);
    this.detach = () => {
      c.removeEventListener("pointerdown", down);
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up);
      c.removeEventListener("pointercancel", up);
      c.removeEventListener("wheel", wheel);
      c.removeEventListener("dblclick", dbl);
      c.removeEventListener("mouseleave", leave);
      this.pointers.clear();
      this.dragging = false;
    };
  }

  /* ───────────── terrain tiers ───────────── */

  private desiredPpu(): number {
    const b = this.world.bounds;
    const W = b.maxX - b.minX + LAND_PAD * 2, H = b.maxY - b.minY + LAND_PAD * 2;
    const maxPpu = Math.min(4800 / W, 4800 / H, Math.sqrt(16e6 / (W * H)));
    const tiers = [1, 2, 3.5];
    const z = this.cam.tzoom;
    const mult = tiers.find((m) => m >= z * 0.9) ?? tiers[tiers.length - 1];
    return clamp(this.cam.fit * this.dpr * mult, 0.8, maxPpu);
  }

  private updateTerrain() {
    if (!this.assetsReady || !this.noise) return;
    if (!this.water) this.water = paintWater(this.world, clamp(this.cam.fit * this.dpr * 0.75, 0.6, 1.4));
    const want = this.desiredPpu();
    if (!this.land && !this.painting) {
      this.startPaint(want);
      return;
    }
    if (Math.abs(want - this.wantPpu) / Math.max(0.01, this.wantPpu) > 0.05) {
      this.wantPpu = want;
      this.wantSince = this.t;
      return;
    }
    if (this.painting || this.t - this.wantSince < 0.4) return;
    if (Math.abs(want - this.landPpu) / Math.max(0.01, this.landPpu) > 0.2) this.startPaint(want);
  }

  private startPaint(ppu: number) {
    if (!this.noise) return;
    this.cancelPaint?.();
    this.painting = true;
    this.wantPpu = ppu;
    this.wantSince = this.t;
    this.cancelPaint = runSliced(paintLandSteps(this.world, ppu, this.noise), this.land ? 7 : 14, (res) => {
      this.land = res;
      this.landPpu = ppu;
      this.painting = false;
      this.cancelPaint = null;
      if (!this.readyFired) {
        this.readyFired = true;
        this.onReady();
      }
    });
  }

  /* ───────────── frame ───────────── */

  private occluderTick = 0;
  private measureOccluder(c: HTMLCanvasElement, cssW: number) {
    let inset = 0;
    if (cssW >= 900) {
      const el = document.querySelector<HTMLElement>("[data-map-occluder]");
      if (el) {
        const r = el.getBoundingClientRect(), cr = c.getBoundingClientRect();
        if (r.width > 0 && r.left < cr.left + cr.width * 0.4) inset = r.right - cr.left + 8;
      }
    }
    this.cam.setInsetLeft(inset);
  }

  private frame = (ts: number) => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.frame);
    const now = ts / 1000;
    const dt = this.last ? clamp(now - this.last, 0, 0.1) : 1 / 60;
    this.last = now;
    this.t += dt;
    this.travel.step(this.t);
    this.ensureCanvas();
    const c = this.canvas, ctx = this.ctx;
    if (!c || !ctx) return;
    const cssW = c.clientWidth, cssH = c.clientHeight;
    if (cssW < 2 || cssH < 2) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const devW = Math.round(cssW * dpr), devH = Math.round(cssH * dpr);
    if (c.width !== devW || c.height !== devH) {
      c.width = devW;
      c.height = devH;
    }
    if (cssW !== this.cam.vw || cssH !== this.cam.vh || dpr !== this.dpr) {
      this.dpr = dpr;
      this.cam.setViewport(cssW, cssH);
      this.uiKey = "";
    }
    // Keep the continent clear of the HUD side panel (marked data-map-occluder).
    if ((this.occluderTick = (this.occluderTick + 1) % 15) === 0) this.measureOccluder(c, cssW);
    // follow the local walker
    const me = this.view.localId ? this.travel.tokens.get(this.view.localId) : undefined;
    if (me && (me.walk || me.tele)) {
      if (!this.followBlocked && !this.dragging) this.cam.follow(me.pos.x, me.pos.y, 1 - Math.exp(-dt * 2.2));
    } else this.followBlocked = false;
    this.cam.update(dt);
    this.updateTerrain();
    this.updateCursor(c);
    try {
      this.draw(ctx, dt);
    } catch (e) {
      console.error("[map] frame failed", e);
    }
  };

  private updateCursor(c: HTMLCanvasElement) {
    let cur = "grab";
    if (this.dragging) cur = "grabbing";
    else if (this.hoverId) {
      if (this.view.teleport) cur = "crosshair";
      else if (!this.view.playing || this.movable.has(this.hoverId)) cur = "pointer";
      else cur = this.hoverId === this.view.currentRegionId ? "default" : "not-allowed";
    }
    if (cur !== this.cursor) {
      this.cursor = cur;
      c.style.cursor = cur;
    }
  }

  private mapTransform(ctx: CanvasRenderingContext2D) {
    const s = this.cam.scale, d = this.dpr;
    ctx.setTransform(d * s, 0, 0, d * s, d * (this.cam.vw / 2 - this.cam.x * s), d * (this.cam.vh / 2 - this.cam.y * s));
  }

  private draw(ctx: CanvasRenderingContext2D, dt: number) {
    const cam = this.cam, dpr = this.dpr, t = this.t;
    const s = cam.scale;
    const ppx = 1 / s; // map units per CSS px
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = OCEAN.abyss;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    this.mapTransform(ctx);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const tl = cam.toMap(0, 0), br = cam.toMap(cam.vw, cam.vh);
    const view = { minX: tl.x, minY: tl.y, maxX: br.x, maxY: br.y };
    if (this.water) {
      const r = this.water.rect;
      ctx.drawImage(this.water.canvas, r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY);
    }
    drawSea(ctx, this.world, view, t, this.reduced);
    if (this.land) {
      const r = this.land.rect;
      ctx.drawImage(this.land.canvas, r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY);
      drawLandFx(ctx, this.world, this.land.features, t, ppx, this.reduced);
    } else {
      ctx.fillStyle = "#1c2019";
      ctx.fill(this.world.landPath);
      ctx.strokeStyle = "rgba(4,4,8,0.9)";
      ctx.lineWidth = ppx;
      ctx.stroke(this.world.coastPath);
    }
    drawAtmosphere(ctx, this.world.bounds, t, this.reduced);
    this.drawRegionStates(ctx, t);
    this.drawTravelMarks(ctx, t, ppx);

    // screen space
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawLabels(ctx);
    this.drawMarkers(ctx, t);
    this.drawTokens(ctx, t, dt);
    this.mapTransform(ctx);
    this.drawBursts(ctx, t, ppx);
    if (!this.reduced) drawBirds(ctx, this.world.bounds, t, ppx);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawUi(ctx, t);
  }

  /* ───────────── region interaction states ───────────── */

  private innerGlow(ctx: CanvasRenderingContext2D, m: MapRegion, color: string, passes: [number, number][]) {
    const k = 1 / Math.sqrt(this.cam.zoom);
    ctx.save();
    ctx.clip(m.path);
    ctx.lineJoin = "round";
    for (const [w, a] of passes) {
      ctx.strokeStyle = rgba(color, clamp(a, 0, 1));
      ctx.lineWidth = w * k;
      ctx.stroke(m.path);
    }
    ctx.restore();
  }

  private drawRegionStates(ctx: CanvasRenderingContext2D, t: number) {
    const v = this.view;
    const k = 1 / Math.sqrt(this.cam.zoom);
    const pulse = 0.5 + 0.5 * Math.sin(t * 3);
    ctx.save();
    if (v.teleport) {
      ctx.fillStyle = `rgba(124,77,255,${0.1 + 0.05 * pulse})`;
      ctx.fill(this.world.landPath);
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = `rgba(167,139,250,${0.25 + 0.15 * pulse})`;
      ctx.lineWidth = 1.2 * k;
      ctx.setLineDash([3, 2]);
      ctx.lineDashOffset = -t * 6;
      ctx.stroke(this.world.borderPath);
      ctx.setLineDash([]);
      ctx.globalCompositeOperation = "source-over";
    }
    const hover = this.hoverId ? this.world.byId.get(this.hoverId) : undefined;
    const current = v.currentRegionId ? this.world.byId.get(v.currentRegionId) : undefined;
    // not-allowed: desaturate + dim
    if (hover && v.playing && !v.teleport && !this.movable.has(hover.id) && hover.id !== v.currentRegionId) {
      ctx.save();
      ctx.clip(hover.path);
      ctx.globalCompositeOperation = "saturation";
      ctx.fillStyle = "#808080";
      ctx.globalAlpha = 0.8;
      ctx.fillRect(hover.bbox.minX, hover.bbox.minY, hover.bbox.maxX - hover.bbox.minX, hover.bbox.maxY - hover.bbox.minY);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fill(hover.path);
      ctx.restore();
      ctx.strokeStyle = "rgba(200,200,210,0.35)";
      ctx.lineWidth = 0.8 * k;
      ctx.setLineDash([2, 2]);
      ctx.stroke(hover.path);
      ctx.setLineDash([]);
    }
    ctx.globalCompositeOperation = "lighter";
    // reachable neighbours: pulsing verdant/gold edge + travelling shimmer
    for (const id of this.movable) {
      const m = this.world.byId.get(id);
      if (!m || id === v.currentRegionId || v.teleport) continue;
      const hov = hover?.id === id;
      const boost = hov ? 1.6 : 1;
      this.innerGlow(ctx, m, "#5ee08a", [[14, (0.05 + 0.07 * pulse) * boost], [7, (0.1 + 0.1 * pulse) * boost], [2.6, (0.25 + 0.25 * pulse) * boost]]);
      ctx.strokeStyle = `rgba(243,210,122,${0.55 + 0.4 * pulse})`;
      ctx.lineWidth = 1 * k;
      ctx.stroke(m.path);
      // shimmer band sweeping across the region
      const b = m.bbox;
      const w = b.maxX - b.minX;
      const ph = frac(t * 0.35 + hash1(Number(id) || 0, 3));
      const x0 = b.minX - w * 0.5 + ph * w * 2;
      const g = ctx.createLinearGradient(x0 - 14, b.minY, x0 + 14, b.maxY);
      g.addColorStop(0, "rgba(255,240,190,0)");
      g.addColorStop(0.5, `rgba(255,240,190,${hov ? 0.12 : 0.06})`);
      g.addColorStop(1, "rgba(255,240,190,0)");
      ctx.save();
      ctx.clip(m.path);
      ctx.fillStyle = g;
      ctx.fillRect(b.minX, b.minY, w, b.maxY - b.minY);
      ctx.restore();
    }
    if (current) {
      this.innerGlow(ctx, current, "#f3d27a", [[12, 0.1], [6, 0.18], [2, 0.6]]);
      ctx.strokeStyle = "rgba(243,210,122,0.9)";
      ctx.lineWidth = 1.2 * k;
      ctx.stroke(current.path);
    }
    if (hover) {
      if (v.teleport) {
        this.innerGlow(ctx, hover, "#a78bfa", [[16, 0.18 + 0.1 * pulse], [8, 0.25], [2.4, 0.8]]);
      } else if (!v.playing || this.movable.has(hover.id) || hover.id === v.currentRegionId) {
        ctx.fillStyle = "rgba(255,236,200,0.06)";
        ctx.fill(hover.path);
        this.innerGlow(ctx, hover, "#fff4dc", [[14, 0.08], [6, 0.14], [2, 0.5]]);
      }
    }
    ctx.restore();
  }

  /* ───────────── footprints, dust, hover trail ───────────── */

  private drawTravelMarks(ctx: CanvasRenderingContext2D, t: number, ppx: number) {
    ctx.save();
    for (const f of this.travel.footprints) {
      const age = t - f.t;
      const a = 0.55 * (1 - age / 4.5);
      if (a <= 0) continue;
      const nx = -Math.sin(f.ang), ny = Math.cos(f.ang);
      ctx.fillStyle = `rgba(6,4,2,${a})`;
      ctx.beginPath();
      ctx.ellipse(f.x + nx * f.side * 2.2 * ppx, f.y + ny * f.side * 2.2 * ppx, 2.1 * ppx, 1.2 * ppx, f.ang, 0, TAU);
      ctx.fill();
      ctx.fillStyle = `rgba(243,210,122,${a * 0.25})`;
      ctx.beginPath();
      ctx.ellipse(f.x + nx * f.side * 2.2 * ppx, f.y + ny * f.side * 2.2 * ppx, 2.6 * ppx, 1.6 * ppx, f.ang, 0, TAU);
      ctx.fill();
    }
    const dust = blobSprite("#b9a989", 21);
    for (const p of this.travel.puffs) {
      const u = (t - p.t) / 0.9;
      for (let k = 0; k < 4; k++) {
        const a = p.seed * TAU + k * 1.7;
        const r = (3 + u * 10) * ppx;
        const sz = (6 + u * 12) * ppx;
        ctx.globalAlpha = 0.45 * (1 - u);
        ctx.drawImage(dust, p.x + Math.cos(a) * r - sz / 2, p.y + Math.sin(a) * r * 0.5 - sz / 2 - u * 3 * ppx, sz, sz);
      }
    }
    ctx.globalAlpha = 1;

    // hover trail hint toward a reachable region
    const v = this.view;
    const hover = this.hoverId ? this.world.byId.get(this.hoverId) : undefined;
    const me = v.localId ? this.travel.tokens.get(v.localId) : undefined;
    if (hover && me && !v.teleport && this.movable.has(hover.id) && hover.id !== v.currentRegionId) {
      const a = me.pos, b = hover.center;
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      const bend = (me.seed > 0.5 ? 1 : -1) * len * 0.16;
      const c = { x: (a.x + b.x) / 2 - (dy / len) * bend, y: (a.y + b.y) / 2 + (dx / len) * bend };
      const n = Math.max(4, Math.floor((len * this.cam.scale) / 16));
      for (let i = 1; i < n; i++) {
        const u = i / n, w = 1 - u;
        const x = w * w * a.x + 2 * w * u * c.x + u * u * b.x;
        const y = w * w * a.y + 2 * w * u * c.y + u * u * b.y;
        const tx = 2 * w * (c.x - a.x) + 2 * u * (b.x - c.x), ty = 2 * w * (c.y - a.y) + 2 * u * (b.y - c.y);
        const ang = Math.atan2(ty, tx);
        const side = i % 2 ? 1 : -1;
        const nx = -Math.sin(ang), ny = Math.cos(ang);
        const alpha = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(i * 0.8 - t * 7), 2);
        ctx.fillStyle = `rgba(243,210,122,${alpha * 0.9})`;
        ctx.beginPath();
        ctx.ellipse(x + nx * side * 2.4 * ppx, y + ny * side * 2.4 * ppx, 2.4 * ppx, 1.3 * ppx, ang, 0, TAU);
        ctx.fill();
      }
      // arrowhead
      const ang = Math.atan2(b.y - c.y, b.x - c.x);
      const ax = b.x - Math.cos(ang) * 6 * ppx, ay = b.y - Math.sin(ang) * 6 * ppx;
      ctx.strokeStyle = "rgba(243,210,122,0.95)";
      ctx.lineWidth = 2.2 * ppx;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(ax - Math.cos(ang - 0.6) * 8 * ppx, ay - Math.sin(ang - 0.6) * 8 * ppx);
      ctx.lineTo(ax, ay);
      ctx.lineTo(ax - Math.cos(ang + 0.6) * 8 * ppx, ay - Math.sin(ang + 0.6) * 8 * ppx);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ───────────── labels & markers ───────────── */

  private tokenHeight(): number {
    return clamp(this.cam.scale * 27, 40, 124);
  }

  private drawLabels(ctx: CanvasRenderingContext2D) {
    const cam = this.cam, v = this.view;
    const px = Math.round(clamp(9.5 * Math.pow(cam.zoom, 0.35), 9.5, 15) * 2) / 2;
    for (const m of this.world.regions) {
      const p = cam.toScreen(m.center.x, m.center.y);
      if (p.x < -200 || p.y < -50 || p.x > cam.vw + 200 || p.y > cam.vh + 60) continue;
      const state = m.id === v.currentRegionId ? "current" : m.id === this.hoverId ? "hover" : "normal";
      const lab = regionLabel(m.name, m.type, px, this.dpr, state);
      ctx.globalAlpha = state === "normal" ? 0.92 : 1;
      ctx.drawImage(lab.c, Math.round((p.x - lab.w / 2) * this.dpr) / this.dpr, Math.round((p.y + 8) * this.dpr) / this.dpr, lab.w, lab.h);
    }
    ctx.globalAlpha = 1;
  }

  private drawMarkers(ctx: CanvasRenderingContext2D, t: number) {
    const v = this.view, cam = this.cam;
    const sz = clamp(cam.scale * 13, 18, 46);
    if (v.treasureRegion) {
      const m = this.world.byId.get(v.treasureRegion);
      if (m) {
        const p = cam.toScreen(m.center.x, m.center.y);
        this.drawChest(ctx, p.x + sz * 1.5, p.y - sz * 0.2 + Math.sin(t * 2) * 2, sz, t);
      }
    }
    for (const id of v.questRegions) {
      const m = this.world.byId.get(id);
      if (!m) continue;
      const p = cam.toScreen(m.center.x, m.center.y);
      this.drawQuestMarker(ctx, p.x - sz * 1.4, p.y - sz * 1.6 + Math.sin(t * 2.4 + Number(id)) * 3, sz * 0.85, t);
    }
  }

  private drawChest(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    // light rays
    for (let i = 0; i < 8; i++) {
      const a = t * 0.4 + (i / 8) * TAU;
      const len = s * (1.4 + 0.3 * Math.sin(t * 2 + i));
      const g = ctx.createLinearGradient(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.addColorStop(0, "rgba(255,214,120,0.45)");
      g.addColorStop(1, "rgba(255,214,120,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a - 0.12) * len, y + Math.sin(a - 0.12) * len);
      ctx.lineTo(x + Math.cos(a + 0.12) * len, y + Math.sin(a + 0.12) * len);
      ctx.closePath();
      ctx.fill();
    }
    const gs = s * 2.6;
    ctx.globalAlpha = 0.7 + 0.2 * Math.sin(t * 3);
    ctx.drawImage(glowSprite("#f3d27a"), x - gs / 2, y - gs / 2, gs, gs);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    const w = s, h = s * 0.62;
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.ellipse(x, y + h * 0.55, w * 0.6, h * 0.16, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#5a3416";
    ctx.fillRect(x - w / 2, y - h * 0.1, w, h * 0.6);
    ctx.fillStyle = "#7a4a22";
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y - h * 0.1);
    ctx.quadraticCurveTo(x, y - h * 0.8, x + w / 2, y - h * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#d4a24c";
    ctx.fillRect(x - w / 2, y - h * 0.14, w, h * 0.1);
    ctx.fillRect(x - w * 0.32, y - h * 0.55, w * 0.08, h * 1.05);
    ctx.fillRect(x + w * 0.24, y - h * 0.55, w * 0.08, h * 1.05);
    ctx.fillStyle = "#f3d27a";
    ctx.fillRect(x - w * 0.08, y - h * 0.16, w * 0.16, h * 0.24);
    ctx.fillStyle = "#2a1608";
    ctx.fillRect(x - w * 0.02, y - h * 0.08, w * 0.04, h * 0.1);
    ctx.strokeStyle = "rgba(10,6,2,0.9)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x - w / 2, y - h * 0.1, w, h * 0.6);
    ctx.restore();
  }

  private drawQuestMarker(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const gs = s * 2.4;
    ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 3);
    ctx.drawImage(glowSprite("#f3d27a"), x - gs / 2, y - gs / 2, gs, gs);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    // scroll
    const w = s * 0.9, h = s * 0.55;
    ctx.fillStyle = "#ecdfc2";
    ctx.fillRect(x - w / 2, y - h / 2, w, h);
    ctx.fillStyle = "#b9a989";
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(x + sx * w / 2, y, h * 0.18, h * 0.62, 0, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(90,60,30,0.6)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(x - w * 0.32, y - h * 0.22 + i * h * 0.2);
      ctx.lineTo(x + w * 0.3, y - h * 0.22 + i * h * 0.2);
      ctx.stroke();
    }
    ctx.fillStyle = "#c0262d";
    ctx.beginPath();
    ctx.arc(x + w * 0.22, y + h * 0.32, h * 0.18, 0, TAU);
    ctx.fill();
    // exclamation
    const ey = y - h * 0.5 - s * 0.55;
    ctx.fillStyle = "#f3d27a";
    ctx.strokeStyle = "rgba(10,6,2,0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - s * 0.1, ey - s * 0.4);
    ctx.lineTo(x + s * 0.1, ey - s * 0.4);
    ctx.lineTo(x + s * 0.05, ey + s * 0.08);
    ctx.lineTo(x - s * 0.05, ey + s * 0.08);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, ey + s * 0.22, s * 0.07, 0, TAU);
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  /* ───────────── tokens ───────────── */

  private drawTokens(ctx: CanvasRenderingContext2D, t: number, dt: number) {
    const cam = this.cam;
    const H = this.tokenHeight();
    const toks = [...this.travel.tokens.values()];
    // fan-out slots per region
    const groups = new Map<string, Token[]>();
    for (const tok of toks) {
      const g = groups.get(tok.region);
      if (g) g.push(tok); else groups.set(tok.region, [tok]);
    }
    const ease = 1 - Math.exp(-dt * 8);
    const lift = new Map<string, number>();
    for (const g of groups.values()) {
      g.sort((a, b) => (a.id < b.id ? -1 : 1));
      const n = g.length;
      g.forEach((tok, i) => {
        const tx = (i - (n - 1) / 2) * H * 0.52;
        const ty = n > 2 ? (i % 2 ? -H * 0.1 : H * 0.05) : 0;
        tok.slot.x += (tx - tok.slot.x) * ease;
        tok.slot.y += (ty - tok.slot.y) * ease;
        if (n > 1 && i % 2 === 1) lift.set(tok.id, 17);
      });
    }
    const placed = toks.map((tok) => {
      const p = cam.toScreen(tok.pos.x, tok.pos.y);
      return { tok, x: p.x + tok.slot.x, y: p.y + tok.slot.y };
    });
    placed.sort((a, b) => a.y - b.y);
    for (const p of placed) this.drawToken(ctx, p.tok, p.x, p.y, H, t, lift.get(p.tok.id) ?? 0);
  }

  private drawToken(ctx: CanvasRenderingContext2D, tok: Token, x: number, y: number, H: number, t: number, plateLift: number) {
    const v = this.view, dpr = this.dpr;
    if (x < -H || x > this.cam.vw + H || y < -20 || y > this.cam.vh + H * 1.5) return;
    const vis = this.travel.visibility(tok, t);
    if (vis.alpha <= 0.01) return;
    const color = roleGlow(tok.role);
    const self = tok.id === v.localId;
    const isTurn = v.playing && !!v.turnId && tok.id === v.turnId;
    const walking = !!tok.walk;
    const hop = tok.bounce * H * 0.09;
    const breath = Math.sin(t * 2.1 + tok.seed * 10);
    const bob = walking ? 0 : Math.sin(t * 1.5 + tok.seed * 7) * H * 0.014;
    ctx.save();
    ctx.globalAlpha = vis.alpha;
    // ground shadow
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.beginPath();
    ctx.ellipse(x, y, H * 0.24 * (1 - tok.bounce * 0.2), H * 0.07, 0, 0, TAU);
    ctx.fill();
    // base ring + glow
    ctx.globalCompositeOperation = "lighter";
    const gp = self ? 0.5 + 0.5 * Math.sin(t * 3) : 0.5;
    const gsz = H * (self ? 1.05 + 0.1 * gp : 0.85);
    ctx.globalAlpha = vis.alpha * (self ? 0.5 + 0.25 * gp : 0.38);
    ctx.drawImage(glowSprite(color), x - gsz / 2, y - gsz * 0.28, gsz, gsz * 0.56);
    ctx.globalAlpha = vis.alpha;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = rgba(color, 0.18);
    ctx.strokeStyle = color;
    ctx.lineWidth = self ? 2 : 1.4;
    ctx.beginPath();
    ctx.ellipse(x, y, H * 0.27, H * 0.085, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    if (self) {
      ctx.strokeStyle = `rgba(243,210,122,${0.55 + 0.4 * gp})`;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 4]);
      ctx.lineDashOffset = -t * 14;
      ctx.beginPath();
      ctx.ellipse(x, y, H * 0.36, H * 0.115, 0, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // sprite
    const sp = this.heroes.get(tok.role, H * dpr, color);
    const sx = 1 - 0.012 * breath, sy = 1 + 0.02 * breath;
    ctx.save();
    ctx.translate(x, y - hop + bob);
    ctx.scale(tok.facing * sx * vis.scale, sy * vis.scale);
    if (sp) {
      const dw = sp.c.width / dpr, dh = sp.c.height / dpr, pad = sp.pad / dpr;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(sp.c, -dw / 2, -(dh - pad), dw, dh);
    } else {
      const k = H / 48;
      ctx.scale(k, k);
      drawCharacterSprite(ctx, tok.role, color, self);
    }
    ctx.restore();
    this.drawRoleAura(ctx, tok, x, y - hop, H, t, color);
    // name plate + turn chevron
    const top = y - hop + bob - H * vis.scale - plateLift;
    const np = namePlate(tok.name, color, 9.5, dpr, self);
    ctx.drawImage(np.c, Math.round((x - np.w / 2) * dpr) / dpr, top - np.h - 2, np.w, np.h);
    if (isTurn) {
      const cy = top - np.h - 10 - Math.abs(Math.sin(t * 4)) * 6;
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(glowSprite("#f3d27a"), x - 14, cy - 14, 28, 28);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#f3d27a";
      ctx.strokeStyle = "rgba(10,6,2,0.95)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - 7, cy - 5);
      ctx.lineTo(x, cy + 3);
      ctx.lineTo(x + 7, cy - 5);
      ctx.lineTo(x + 3.5, cy - 5);
      ctx.lineTo(x, cy - 1);
      ctx.lineTo(x - 3.5, cy - 5);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawRoleAura(ctx: CanvasRenderingContext2D, tok: Token, x: number, y: number, H: number, t: number, color: string) {
    const seed = tok.seed;
    const n = this.reduced ? 2 : 5;
    ctx.save();
    switch (tok.role) {
      case "MAGE": {
        ctx.globalCompositeOperation = "lighter";
        for (let k = 0; k < n; k++) {
          const a = t * 1.3 + (k / n) * TAU + seed * 5;
          const px = x + Math.cos(a) * H * 0.32, py = y - H * 0.5 + Math.sin(a) * H * 0.14 - Math.sin(t + k) * H * 0.08;
          const tw = 0.4 + 0.6 * Math.max(0, Math.sin(t * 4 + k * 1.9));
          const r = H * 0.05 * tw;
          ctx.fillStyle = `rgba(216,200,255,${0.9 * tw})`;
          ctx.beginPath();
          ctx.moveTo(px, py - r * 2);
          ctx.quadraticCurveTo(px, py, px + r * 2, py);
          ctx.quadraticCurveTo(px, py, px, py + r * 2);
          ctx.quadraticCurveTo(px, py, px - r * 2, py);
          ctx.quadraticCurveTo(px, py, px, py - r * 2);
          ctx.fill();
          ctx.globalAlpha = 0.6 * tw;
          ctx.drawImage(glowSprite("#8b5cf6"), px - r * 4, py - r * 4, r * 8, r * 8);
          ctx.globalAlpha = 1;
        }
        break;
      }
      case "HEALER": {
        ctx.globalCompositeOperation = "lighter";
        const g = glowSprite("#5ee08a", 0.3);
        for (let k = 0; k < n; k++) {
          const h = hash1(k, Math.floor(seed * 1000));
          const ph = frac(t * 0.3 + k / n + seed);
          const px = x + (h - 0.5) * H * 0.6 + Math.sin(t * 1.5 + k) * H * 0.04, py = y - ph * H * 0.95;
          ctx.globalAlpha = (1 - ph) * Math.min(1, ph * 4) * 0.9;
          const r = H * 0.06;
          ctx.drawImage(g, px - r, py - r, r * 2, r * 2);
        }
        break;
      }
      case "ROGUE": {
        const smoke = blobSprite("#2b3d3b", 31);
        for (let k = 0; k < 4; k++) {
          const ph = frac(t * 0.22 + k / 4 + seed);
          const px = x + Math.sin(t * 0.6 + k * 1.7) * H * 0.25, py = y - H * 0.06 - ph * H * 0.25;
          const r = H * (0.22 + ph * 0.18);
          ctx.globalAlpha = 0.5 * (1 - ph) * Math.min(1, ph * 5);
          ctx.drawImage(smoke, px - r, py - r, r * 2, r * 2);
        }
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.25;
        const gr = H * 0.5;
        ctx.drawImage(glowSprite("#5eead4"), x - gr, y - H * 0.55 - gr, gr * 2, gr * 2);
        break;
      }
      case "WARRIOR": {
        ctx.globalCompositeOperation = "lighter";
        const g = glowSprite("#ff8a3d", 0.3);
        for (let k = 0; k < 3; k++) {
          const cyc = t * 0.45 + k / 3 + seed;
          if (hash1(Math.floor(cyc), k + 11) < 0.45) continue;
          const ph = frac(cyc);
          const px = x + (hash1(Math.floor(cyc), k) - 0.5) * H * 0.5 + Math.sin(ph * 8) * H * 0.03, py = y - H * 0.15 - ph * H * 0.8;
          ctx.globalAlpha = (1 - ph) * 0.95;
          const r = H * 0.035;
          ctx.drawImage(g, px - r * 2, py - r * 2, r * 4, r * 4);
        }
        break;
      }
      case "HUNTER": {
        for (let k = 0; k < 3; k++) {
          const ph = frac(t * 0.25 + k / 3 + seed);
          const h = hash1(Math.floor(t * 0.25 + k / 3 + seed), k + 5);
          const px = x + (h - 0.5) * H * 0.8 + Math.sin(ph * 9 + k) * H * 0.06, py = y - H * 0.95 + ph * H * 0.95;
          ctx.globalAlpha = Math.min(1, ph * 5) * (1 - ph) * 0.95;
          ctx.fillStyle = k % 2 ? "#7aa046" : "#d49a3a";
          ctx.beginPath();
          ctx.ellipse(px, py, H * 0.035, H * 0.016, t * 3 + k, 0, TAU);
          ctx.fill();
        }
        break;
      }
      case "NAVIGATOR": {
        ctx.globalCompositeOperation = "lighter";
        for (let k = 0; k < 3; k++) {
          const tw = Math.pow(Math.max(0, Math.sin(t * 2.2 + k * 2.1 + seed * 6)), 4);
          if (tw < 0.02) continue;
          const px = x + (hash1(k, 40) - 0.5) * H * 0.7, py = y - H * (0.35 + hash1(k, 41) * 0.55);
          const r = H * 0.07 * tw;
          ctx.strokeStyle = `rgba(200,225,255,${tw})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(px - r, py);
          ctx.lineTo(px + r, py);
          ctx.moveTo(px, py - r * 1.4);
          ctx.lineTo(px, py + r * 1.4);
          ctx.stroke();
          ctx.globalAlpha = tw * 0.6;
          ctx.drawImage(glowSprite(color), px - r * 2, py - r * 2, r * 4, r * 4);
          ctx.globalAlpha = 1;
        }
        break;
      }
    }
    ctx.restore();
  }

  /* ───────────── bursts (teleport / spawn) ───────────── */

  private drawBursts(ctx: CanvasRenderingContext2D, t: number, ppx: number) {
    if (!this.travel.bursts.length) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const H = this.tokenHeight() * ppx;
    for (const b of this.travel.bursts) {
      const u = (t - b.t) / 1.2;
      if (u < 0 || u > 1) continue;
      const fade = 1 - u;
      const g = glowSprite(b.color);
      // expanding rune ring
      ctx.strokeStyle = rgba(b.color, 0.9 * fade);
      ctx.lineWidth = 2.2 * ppx;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, H * (0.2 + u * 0.9), H * (0.07 + u * 0.3), 0, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([3 * ppx, 4 * ppx]);
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, H * (0.1 + u * 0.6), H * (0.04 + u * 0.2), 0, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      // light pillar
      ctx.globalAlpha = (b.kind === "appear" ? 0.8 : 0.6) * fade;
      ctx.drawImage(g, b.x - H * 0.3, b.y - H * 1.4, H * 0.6, H * 1.5);
      ctx.drawImage(g, b.x - H * 0.6, b.y - H * 0.6, H * 1.2, H * 1.2);
      // sparks
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * TAU + hash1(k, 9) * 0.5;
        const sp = (b.kind === "vanish" ? 1 : 0.7) * H * (0.3 + hash1(k, 10) * 0.8);
        const px = b.x + Math.cos(a) * sp * u, py = b.y - H * 0.4 + Math.sin(a) * sp * u * 0.7 - u * H * 0.3;
        ctx.globalAlpha = fade;
        const r = 4 * ppx * (1 - u * 0.5);
        ctx.drawImage(g, px - r, py - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  /* ───────────── UI chrome ───────────── */

  private drawUi(ctx: CanvasRenderingContext2D, t: number) {
    const cam = this.cam, dpr = this.dpr;
    const W = cam.vw, H = cam.vh;
    const vkey = `${W}x${H}@${dpr}`;
    if (vkey !== this.vignetteKey || !this.vignette) {
      this.vignetteKey = vkey;
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(W * dpr / 2));
      c.height = Math.max(1, Math.round(H * dpr / 2));
      const vctx = c.getContext("2d")!;
      const g = vctx.createRadialGradient(c.width / 2, c.height * 0.52, Math.min(c.width, c.height) * 0.28, c.width / 2, c.height / 2, Math.hypot(c.width, c.height) * 0.6);
      g.addColorStop(0, "rgba(2,2,6,0)");
      g.addColorStop(0.6, "rgba(2,2,6,0.38)");
      g.addColorStop(1, "rgba(2,2,6,0.85)");
      vctx.fillStyle = g;
      vctx.fillRect(0, 0, c.width, c.height);
      const top = vctx.createLinearGradient(0, 0, 0, c.height * 0.16);
      top.addColorStop(0, "rgba(2,2,6,0.55)");
      top.addColorStop(1, "rgba(2,2,6,0)");
      vctx.fillStyle = top;
      vctx.fillRect(0, 0, c.width, c.height * 0.16);
      this.vignette = c;
    }
    ctx.drawImage(this.vignette, 0, 0, W, H);

    const ukey = `${dpr}`;
    if (ukey !== this.uiKey || !this.compass || !this.cartouche) {
      this.uiKey = ukey;
      this.compass = compassRose(112, dpr);
      this.cartouche = titleCartouche(dpr, HINT);
    }
    // compass rose, bottom-right (lifted above the inventory button), faint needle sway
    const cs = W < 700 ? 76 : 104;
    ctx.save();
    ctx.translate(W - cs / 2 - 18, H - cs / 2 - 104);
    ctx.rotate(Math.sin(t * 0.35) * 0.035);
    ctx.globalAlpha = 0.92;
    ctx.drawImage(this.compass, -cs / 2, -cs / 2, cs, cs);
    ctx.restore();
    // Controls hint, bottom-centre of the visible map. (The title cartouche is
    // no longer drawn: the HUD shows the title and the turn banner owns the top.)
    if (W >= 700) {
      const bodyFamily = cssFontFamily("--font-body", "Georgia, serif");
      const midX = this.cam.insetL + (W - this.cam.insetL) / 2;
      ctx.save();
      ctx.font = `italic 14px ${bodyFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(3,3,8,0.85)";
      ctx.strokeText(HINT, midX, H - 18);
      ctx.fillStyle = "rgba(214,196,160,0.62)";
      ctx.fillText(HINT, midX, H - 18);
      ctx.restore();
    }

    if (!this.land) {
      const family = cssFontFamily("--font-display", "Georgia, serif");
      ctx.font = `700 15px ${family}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = `rgba(236,223,194,${0.55 + 0.35 * Math.sin(t * 2.5)})`;
      ctx.fillText("Charting the realm…", W / 2, H / 2);
    }
  }
}
