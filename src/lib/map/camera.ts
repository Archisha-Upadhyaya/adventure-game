/** Eased 2D camera over map units: pan, zoom-at-point, clamping, follow. */
import type { Bounds } from "./geometry";

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4.5;

export class Camera {
  vw = 1;
  vh = 1;
  /** CSS px per map unit at zoom 1 (whole continent fits). */
  fit = 1;
  x = 0;
  y = 0;
  zoom = 1;
  tx = 0;
  ty = 0;
  tzoom = 1;
  /** CSS px on the left covered by the HUD panel; the continent centres in the remaining area. */
  insetL = 0;
  private inited = false;

  constructor(private bounds: Bounds, private pad = 36) {}

  get scale() { return this.fit * this.zoom; }
  private get tscale() { return this.fit * this.tzoom; }
  get cx() { return (this.bounds.minX + this.bounds.maxX) / 2; }
  get cy() { return (this.bounds.minY + this.bounds.maxY) / 2; }

  setViewport(w: number, h: number) {
    this.vw = Math.max(1, w);
    this.vh = Math.max(1, h);
    const bw = this.bounds.maxX - this.bounds.minX, bh = this.bounds.maxY - this.bounds.minY;
    // leave room for the title cartouche at the top
    this.computeFit();
    if (!this.inited) {
      this.inited = true;
      this.x = this.tx = this.homeX(this.fit);
      this.y = this.ty = this.cy - 28 / this.fit;
    }
    this.clampTarget();
    this.x = this.tx;
    this.y = this.ty;
  }

  private computeFit() {
    const bw = this.bounds.maxX - this.bounds.minX, bh = this.bounds.maxY - this.bounds.minY;
    // leave room for the turn banner at the top and the HUD panel on the left
    this.fit = Math.max(0.05, Math.min((this.vw - this.insetL - this.pad * 2) / bw, (this.vh - this.pad * 2 - 56) / bh));
  }

  /** Map x that centres the continent in the area right of the HUD inset, at scale s. */
  private homeX(s: number) {
    return this.cx - this.insetL / 2 / s;
  }

  /** Update the left HUD inset (eases the view across rather than snapping). */
  setInsetLeft(px: number) {
    const v = Math.max(0, Math.round(px));
    if (Math.abs(v - this.insetL) < 2) return;
    const wasHome = this.tzoom <= 1.02;
    this.insetL = v;
    this.computeFit();
    if (wasHome) this.tx = this.homeX(this.tscale);
    this.clampTarget();
  }

  toScreen(mx: number, my: number): { x: number; y: number } {
    const s = this.scale;
    return { x: (mx - this.x) * s + this.vw / 2, y: (my - this.y) * s + this.vh / 2 };
  }

  toMap(sx: number, sy: number): { x: number; y: number } {
    const s = this.scale;
    return { x: (sx - this.vw / 2) / s + this.x, y: (sy - this.vh / 2) / s + this.y };
  }

  private toMapTarget(sx: number, sy: number) {
    const s = this.tscale;
    return { x: (sx - this.vw / 2) / s + this.tx, y: (sy - this.vh / 2) / s + this.ty };
  }

  clampTarget() {
    const s = this.tscale;
    const hw = this.vw / 2 / s, hh = this.vh / 2 / s;
    const m = 40;
    const b = this.bounds;
    const clampAxis = (v: number, lo: number, hi: number, half: number, centre: number) => {
      if (hi - lo + m * 2 <= half * 2) return centre;
      return Math.max(lo - m + half, Math.min(hi + m - half, v));
    };
    this.tx = clampAxis(this.tx, b.minX - this.insetL / s, b.maxX, hw, this.homeX(s));
    this.ty = clampAxis(this.ty, b.minY - 60 / this.fit, b.maxY, hh, this.cy - 28 / this.fit);
  }

  zoomAt(sx: number, sy: number, factor: number) {
    const p = this.toMapTarget(sx, sy);
    this.tzoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.tzoom * factor));
    const s = this.tscale;
    this.tx = p.x - (sx - this.vw / 2) / s;
    this.ty = p.y - (sy - this.vh / 2) / s;
    this.clampTarget();
  }

  /** Immediate pan (drag): moves both current and target so it tracks the finger. */
  panBy(dx: number, dy: number) {
    const s = this.scale;
    this.tx -= dx / s;
    this.ty -= dy / s;
    this.clampTarget();
    this.x += (this.tx - this.x) * 0.85;
    this.y += (this.ty - this.y) * 0.85;
  }

  /** Gently drift the target toward a map point (used to follow a walking token). */
  follow(mx: number, my: number, strength: number) {
    if (this.tzoom <= 1.02) return;
    this.tx += (mx - this.tx) * strength;
    this.ty += (my - this.ty) * strength;
    this.clampTarget();
  }

  reset() {
    this.tzoom = 1;
    this.tx = this.homeX(this.tscale);
    this.ty = this.cy - 28 / this.fit;
    this.clampTarget();
  }

  update(dt: number, instant = false) {
    const k = instant ? 1 : 1 - Math.exp(-dt * 9);
    this.x += (this.tx - this.x) * k;
    this.y += (this.ty - this.y) * k;
    const lz = Math.log(this.zoom), lt = Math.log(this.tzoom);
    this.zoom = Math.exp(lz + (lt - lz) * k);
    if (Math.abs(this.zoom - this.tzoom) < 1e-4) this.zoom = this.tzoom;
  }

  get moving() {
    return Math.abs(this.zoom - this.tzoom) > 1e-3 || Math.abs(this.x - this.tx) > 0.05 || Math.abs(this.y - this.ty) > 0.05;
  }
}
