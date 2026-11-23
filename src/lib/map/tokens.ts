/**
 * Character tokens: logical region tracking, travel animation (walking along
 * a curved path over the BFS route, or a mage's arcane teleport), and the
 * transient effects travel leaves behind (dust puffs, footprints, bursts).
 */
import type { Player } from "@/types/game";
import type { Point } from "@/utils/map-drawing";
import { WorldGeometry, bfsPath, areNeighbors, catmullRom, arcLengths, sampleAt } from "./geometry";
import { hashString } from "./noise";

export const HOP_SECONDS = 0.9;
const STEP_LEN = 6.5; // map units per footstep

export interface Walk {
  pts: Point[];
  lens: number[];
  start: number;
  dur: number;
  hops: number;
  lastStep: number;
}

export interface Teleport {
  from: Point;
  to: Point;
  start: number;
  dur: number;
  arrived: boolean;
}

export interface Token {
  id: string;
  role: string;
  name: string;
  region: string;
  pos: Point;
  slot: Point;
  walk: Walk | null;
  tele: Teleport | null;
  facing: 1 | -1;
  seed: number;
  /** 0..1 spawn-in progress (for appearing tokens). */
  appear: number;
  /** Vertical hop offset in "bounce units" (0..1), set during walks. */
  bounce: number;
}

export interface Footprint { x: number; y: number; t: number; ang: number; side: number }
export interface Puff { x: number; y: number; t: number; seed: number }
export interface Burst { x: number; y: number; t: number; kind: "vanish" | "appear" | "spawn"; color: string }

const smooth = (t: number) => t * t * (3 - 2 * t);

export class TravelSystem {
  tokens = new Map<string, Token>();
  footprints: Footprint[] = [];
  puffs: Puff[] = [];
  bursts: Burst[] = [];
  private primed = false;

  constructor(private world: WorldGeometry) {}

  reset() {
    this.tokens.clear();
    this.footprints = [];
    this.puffs = [];
    this.bursts = [];
    this.primed = false;
  }

  /** Sync with the latest player list. Animates region changes after the first sync. */
  sync(players: Player[] | null, now: number, reduced: boolean) {
    if (!players) {
      this.reset();
      return;
    }
    const seen = new Set<string>();
    for (const p of players) {
      if (!p.region_id || p.hp <= 0) continue;
      const m = this.world.byId.get(p.region_id);
      if (!m) continue;
      seen.add(p.id);
      let tok = this.tokens.get(p.id);
      if (!tok) {
        tok = {
          id: p.id,
          role: p.role ?? "WARRIOR",
          name: p.username,
          region: p.region_id,
          pos: { ...m.center },
          slot: { x: 0, y: 0 },
          walk: null,
          tele: null,
          facing: hashString(p.id) % 2 ? 1 : -1,
          seed: (hashString(p.id) % 1000) / 1000,
          appear: this.primed && !reduced ? 0 : 1,
          bounce: 0,
        };
        this.tokens.set(p.id, tok);
        if (this.primed && !reduced) this.bursts.push({ x: m.center.x, y: m.center.y, t: now, kind: "spawn", color: "#f3d27a" });
        continue;
      }
      tok.role = p.role ?? tok.role;
      tok.name = p.username;
      if (tok.region !== p.region_id) {
        const from = tok.region;
        tok.region = p.region_id;
        if (this.primed) this.startTravel(tok, from, p.region_id, now, reduced);
        else { tok.pos = { ...m.center }; tok.walk = null; tok.tele = null; }
      }
    }
    for (const id of [...this.tokens.keys()]) if (!seen.has(id)) this.tokens.delete(id);
    this.primed = true;
  }

  private startTravel(tok: Token, from: string, to: string, now: number, reduced: boolean) {
    const dest = this.world.byId.get(to)!;
    const src = this.world.byId.get(from);
    if (!src) {
      tok.pos = { ...dest.center };
      tok.walk = null;
      tok.tele = null;
      return;
    }
    const isTeleport = tok.role === "MAGE" && !areNeighbors(this.world, from, to);
    if (isTeleport) {
      const origin = { ...tok.pos };
      tok.walk = null;
      tok.tele = { from: origin, to: { ...dest.center }, start: now, dur: reduced ? 0.5 : 1.1, arrived: false };
      if (!reduced) this.bursts.push({ x: origin.x, y: origin.y, t: now, kind: "vanish", color: "#a78bfa" });
      return;
    }
    const route = bfsPath(this.world, from, to);
    const way: Point[] = [{ ...tok.pos }];
    for (const id of route.slice(1)) {
      const r = this.world.byId.get(id);
      if (r) way.push({ ...r.center });
    }
    if (way.length < 2) {
      tok.pos = { ...dest.center };
      return;
    }
    let pts: Point[];
    if (way.length === 2) {
      const a = way[0], b = way[1];
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      const bend = (tok.seed > 0.5 ? 1 : -1) * len * 0.16;
      const c = { x: (a.x + b.x) / 2 - (dy / len) * bend, y: (a.y + b.y) / 2 + (dx / len) * bend };
      pts = [];
      for (let i = 0; i <= 28; i++) {
        const t = i / 28, u = 1 - t;
        pts.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y });
      }
    } else {
      pts = catmullRom(way, 16);
    }
    const hops = way.length - 1;
    tok.tele = null;
    tok.walk = { pts, lens: arcLengths(pts), start: now, dur: Math.min(3.4, HOP_SECONDS * hops), hops, lastStep: 0 };
  }

  /** Advance animations. `now` in seconds. */
  step(now: number) {
    for (const tok of this.tokens.values()) {
      if (tok.appear < 1) tok.appear = Math.min(1, tok.appear + 0.035);
      const w = tok.walk;
      if (w) {
        const u = (now - w.start) / w.dur;
        if (u >= 1) {
          const end = w.pts[w.pts.length - 1];
          tok.pos = { ...end };
          tok.walk = null;
          tok.bounce = 0;
          this.puffs.push({ x: end.x, y: end.y, t: now, seed: Math.random() });
        } else {
          const hu = Math.max(0, u) * w.hops;
          const i = Math.min(w.hops - 1, Math.floor(hu));
          const f = hu - i;
          const e = (i + 0.4 * f + 0.6 * smooth(f)) / w.hops;
          const s = sampleAt(w.pts, w.lens, e);
          if (Math.abs(s.dx) > 0.05) tok.facing = s.dx < 0 ? -1 : 1;
          tok.pos = { x: s.x, y: s.y };
          const dist = e * (w.lens[w.lens.length - 1] || 0);
          const stepF = dist / STEP_LEN;
          tok.bounce = Math.abs(Math.sin(stepF * Math.PI));
          const stepIdx = Math.floor(stepF);
          if (stepIdx > w.lastStep) {
            w.lastStep = stepIdx;
            const ang = Math.atan2(s.dy, s.dx);
            this.footprints.push({ x: s.x, y: s.y, t: now, ang, side: stepIdx % 2 ? 1 : -1 });
            if (stepIdx % 2 === 0) this.puffs.push({ x: s.x, y: s.y, t: now, seed: Math.random() });
          }
        }
      }
      const tp = tok.tele;
      if (tp) {
        const u = (now - tp.start) / tp.dur;
        if (!tp.arrived && u >= 0.45) {
          tp.arrived = true;
          tok.pos = { ...tp.to };
          if (tp.dur > 0.6) this.bursts.push({ x: tp.to.x, y: tp.to.y, t: now, kind: "appear", color: "#a78bfa" });
        }
        if (u >= 1) tok.tele = null;
      }
    }
    // expire transient effects
    if (this.footprints.length) this.footprints = this.footprints.filter((f) => now - f.t < 4.5).slice(-240);
    if (this.puffs.length) this.puffs = this.puffs.filter((p) => now - p.t < 0.9);
    if (this.bursts.length) this.bursts = this.bursts.filter((b) => now - b.t < 1.4);
  }

  /** Visual scale / alpha multipliers for the teleport + spawn effects. */
  visibility(tok: Token, now: number): { alpha: number; scale: number } {
    let alpha = tok.appear, scale = 0.6 + 0.4 * smooth(tok.appear);
    const tp = tok.tele;
    if (tp) {
      const u = (now - tp.start) / tp.dur;
      if (u < 0.45) {
        const k = smooth(Math.min(1, u / 0.4));
        alpha *= 1 - k;
        scale *= 1 + 0.3 * k;
      } else {
        const k = smooth(Math.min(1, (u - 0.45) / 0.45));
        alpha *= k;
        scale *= 0.5 + 0.5 * k;
      }
    }
    return { alpha, scale };
  }

  isWalking(id: string): boolean {
    const t = this.tokens.get(id);
    return !!(t && (t.walk || t.tele));
  }
}
