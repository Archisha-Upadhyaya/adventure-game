/**
 * Lightweight Canvas-2D effects engine for the boss battle.
 * Holds particles, projectiles, beams, rings, slashes, pillars, floating numbers,
 * screen shake and hit-stop. Framework-free: the React layer owns the canvas + RAF.
 */

export interface Vec {
  x: number;
  y: number;
}

type ParticleShape = "glow" | "spark" | "smoke" | "star" | "shard";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  grow: number;
  color: string;
  drag: number;
  gravity: number;
  shape: ParticleShape;
  additive: boolean;
  rot: number;
  vr: number;
}

export interface BurstOpts {
  count?: number;
  color?: string | string[];
  speed?: number;
  spread?: number; // radians, full cone
  angle?: number; // centre direction
  size?: number;
  life?: number;
  gravity?: number;
  drag?: number;
  shape?: ParticleShape;
  additive?: boolean;
  grow?: number;
  jitter?: number; // spawn position jitter radius
}

type ProjectileKind = "orb" | "arrow" | "dagger" | "holy" | "dark";

interface Projectile {
  from: Vec;
  to: Vec;
  t: number;
  dur: number;
  kind: ProjectileKind;
  color: string;
  size: number;
  arc: number;
  trail: Vec[];
  burst?: BurstOpts;
  delay: number;
}

type BeamKind = "heal" | "compass" | "holy" | "pierce" | "shield";

interface Beam {
  from: Vec;
  to: Vec;
  life: number;
  max: number;
  color: string;
  width: number;
  kind: BeamKind;
}

interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  life: number;
  max: number;
  color: string;
  width: number;
  squash: number;
  delay: number;
}

interface Slash {
  x: number;
  y: number;
  radius: number;
  start: number;
  sweep: number;
  life: number;
  max: number;
  color: string;
  width: number;
  delay: number;
}

interface Pillar {
  x: number;
  y: number; // ground
  width: number;
  life: number;
  max: number;
  color: string;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  life: number;
  max: number;
  vx: number;
  stroke: string;
  delay: number;
}

interface Emitter {
  life: number;
  rate: number; // per second
  acc: number;
  spawn: (engine: FxEngine, progress: number) => void;
  max: number;
  delay: number;
}

interface Flash {
  color: string;
  alpha: number;
  life: number;
  max: number;
}

const MAX_PARTICLES = 1100;

export class FxEngine {
  particles: Particle[] = [];
  projectiles: Projectile[] = [];
  beams: Beam[] = [];
  rings: Ring[] = [];
  slashes: Slash[] = [];
  pillars: Pillar[] = [];
  texts: FloatText[] = [];
  emitters: Emitter[] = [];
  flashes: Flash[] = [];

  reducedMotion = false;
  fontFamily = "Georgia, serif";

  private shakeAmp = 0;
  private shakeLife = 0;
  private shakeMax = 1;
  private freeze = 0;
  private time = 0;
  private glowCache = new Map<string, HTMLCanvasElement>();

  shakeOffset: Vec = { x: 0, y: 0 };

  get frozen(): boolean {
    return this.freeze > 0;
  }

  get busy(): boolean {
    return (
      this.particles.length + this.projectiles.length + this.beams.length + this.rings.length +
        this.slashes.length + this.pillars.length + this.texts.length + this.emitters.length + this.flashes.length >
      0
    );
  }

  private scaleCount(n: number): number {
    return Math.max(1, Math.round(this.reducedMotion ? n * 0.35 : n));
  }

  clear() {
    this.particles = [];
    this.projectiles = [];
    this.beams = [];
    this.rings = [];
    this.slashes = [];
    this.pillars = [];
    this.texts = [];
    this.emitters = [];
    this.flashes = [];
    this.shakeAmp = 0;
    this.freeze = 0;
  }

  // ─── spawners ──────────────────────────────────────────────────────────
  burst(x: number, y: number, o: BurstOpts = {}) {
    const count = this.scaleCount(o.count ?? 20);
    const colors = Array.isArray(o.color) ? o.color : [o.color ?? "#ffd27a"];
    const spread = o.spread ?? Math.PI * 2;
    const angle = o.angle ?? 0;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const a = angle + (Math.random() - 0.5) * spread;
      const sp = (o.speed ?? 180) * (0.35 + Math.random() * 0.75);
      const j = o.jitter ?? 0;
      const life = (o.life ?? 0.8) * (0.6 + Math.random() * 0.6);
      this.particles.push({
        x: x + (Math.random() - 0.5) * j * 2,
        y: y + (Math.random() - 0.5) * j * 2,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life,
        max: life,
        size: (o.size ?? 3) * (0.6 + Math.random() * 0.8),
        grow: o.grow ?? 0,
        color: colors[Math.floor(Math.random() * colors.length)],
        drag: o.drag ?? 2.2,
        gravity: o.gravity ?? 0,
        shape: o.shape ?? "glow",
        additive: o.additive ?? true,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 8,
      });
    }
  }

  projectile(from: Vec, to: Vec, o: { kind: ProjectileKind; color: string; dur?: number; size?: number; arc?: number; burst?: BurstOpts; delay?: number }) {
    this.projectiles.push({
      from: { ...from },
      to: { ...to },
      t: 0,
      dur: o.dur ?? 0.45,
      kind: o.kind,
      color: o.color,
      size: o.size ?? 8,
      arc: o.arc ?? 0,
      trail: [],
      burst: o.burst,
      delay: o.delay ?? 0,
    });
  }

  beam(from: Vec, to: Vec, o: { kind: BeamKind; color: string; width?: number; life?: number }) {
    const life = o.life ?? 0.8;
    this.beams.push({ from: { ...from }, to: { ...to }, life, max: life, color: o.color, width: o.width ?? 10, kind: o.kind });
  }

  ring(x: number, y: number, o: { r0?: number; r1: number; color: string; life?: number; width?: number; squash?: number; delay?: number }) {
    const life = o.life ?? 0.6;
    this.rings.push({ x, y, r0: o.r0 ?? 4, r1: o.r1, life, max: life, color: o.color, width: o.width ?? 4, squash: o.squash ?? 1, delay: o.delay ?? 0 });
  }

  slash(x: number, y: number, o: { radius: number; start: number; sweep: number; color: string; life?: number; width?: number; delay?: number }) {
    const life = o.life ?? 0.32;
    this.slashes.push({ x, y, radius: o.radius, start: o.start, sweep: o.sweep, life, max: life, color: o.color, width: o.width ?? 12, delay: o.delay ?? 0 });
  }

  pillar(x: number, y: number, o: { width: number; color: string; life?: number }) {
    const life = o.life ?? 1.4;
    this.pillars.push({ x, y, width: o.width, life, max: life, color: o.color });
  }

  text(x: number, y: number, text: string, o: { color: string; size?: number; life?: number; stroke?: string; delay?: number }) {
    const life = o.life ?? 1.3;
    this.texts.push({
      x,
      y,
      text,
      color: o.color,
      size: o.size ?? 26,
      life,
      max: life,
      vx: (Math.random() - 0.5) * 30,
      stroke: o.stroke ?? "rgba(10,6,4,0.95)",
      delay: o.delay ?? 0,
    });
  }

  emitter(duration: number, rate: number, spawn: (engine: FxEngine, progress: number) => void, delay = 0) {
    this.emitters.push({ life: duration, max: duration, rate: this.reducedMotion ? rate * 0.4 : rate, acc: 0, spawn, delay });
  }

  flash(color: string, alpha = 0.5, life = 0.25) {
    this.flashes.push({ color, alpha: this.reducedMotion ? alpha * 0.4 : alpha, life, max: life });
  }

  shake(amount: number, duration = 0.35) {
    if (this.reducedMotion) return;
    if (amount >= this.shakeAmp * (this.shakeLife / this.shakeMax)) {
      this.shakeAmp = Math.min(28, amount);
      this.shakeLife = duration;
      this.shakeMax = duration;
    }
  }

  hitStop(ms: number) {
    if (this.reducedMotion) return;
    this.freeze = Math.max(this.freeze, ms / 1000);
  }

  // ─── simulation ────────────────────────────────────────────────────────
  update(rawDt: number) {
    const dt = Math.min(0.05, rawDt);
    // shake keeps running through hit-stop so the freeze still feels impactful
    if (this.shakeLife > 0) {
      this.shakeLife -= dt;
      const k = Math.max(0, this.shakeLife / this.shakeMax);
      const a = this.shakeAmp * k * k;
      this.shakeOffset = { x: (Math.random() - 0.5) * 2 * a, y: (Math.random() - 0.5) * 2 * a * 0.7 };
    } else {
      this.shakeOffset = { x: 0, y: 0 };
    }
    if (this.freeze > 0) {
      this.freeze -= dt;
      return;
    }
    this.time += dt;

    for (const e of this.emitters) {
      if (e.delay > 0) { e.delay -= dt; continue; }
      e.life -= dt;
      e.acc += e.rate * dt;
      const progress = 1 - Math.max(0, e.life) / e.max;
      while (e.acc >= 1) {
        e.acc -= 1;
        e.spawn(this, progress);
      }
    }
    this.emitters = this.emitters.filter((e) => e.life > 0);

    for (const p of this.particles) {
      p.life -= dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy = p.vy * d + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size = Math.max(0.1, p.size + p.grow * dt);
      p.rot += p.vr * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const pr of this.projectiles) {
      if (pr.delay > 0) { pr.delay -= dt; continue; }
      pr.t += dt / pr.dur;
      const pos = this.projPos(pr, Math.min(1, pr.t));
      pr.trail.push(pos);
      if (pr.trail.length > 14) pr.trail.shift();
      if (pr.kind === "orb" || pr.kind === "holy" || pr.kind === "dark") {
        if (Math.random() < 0.8) {
          this.burst(pos.x, pos.y, { count: 1, color: pr.color, speed: 30, size: pr.size * 0.4, life: 0.4 });
        }
      }
      if (pr.t >= 1 && pr.burst) {
        this.burst(pr.to.x, pr.to.y, pr.burst);
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.t < 1);

    for (const b of this.beams) b.life -= dt;
    this.beams = this.beams.filter((b) => b.life > 0);
    for (const r of this.rings) {
      if (r.delay > 0) { r.delay -= dt; continue; }
      r.life -= dt;
    }
    this.rings = this.rings.filter((r) => r.life > 0);
    for (const s of this.slashes) {
      if (s.delay > 0) { s.delay -= dt; continue; }
      s.life -= dt;
    }
    this.slashes = this.slashes.filter((s) => s.life > 0);
    for (const p of this.pillars) p.life -= dt;
    this.pillars = this.pillars.filter((p) => p.life > 0);
    for (const t of this.texts) {
      if (t.delay > 0) { t.delay -= dt; continue; }
      t.life -= dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
    for (const f of this.flashes) f.life -= dt;
    this.flashes = this.flashes.filter((f) => f.life > 0);
  }

  private projPos(pr: Projectile, t: number): Vec {
    const ease = pr.kind === "arrow" || pr.kind === "dagger" ? t : t * t * (3 - 2 * t) * 0.35 + t * 0.65;
    const x = pr.from.x + (pr.to.x - pr.from.x) * ease;
    const y = pr.from.y + (pr.to.y - pr.from.y) * ease - Math.sin(Math.PI * ease) * pr.arc;
    return { x, y };
  }

  // ─── rendering ─────────────────────────────────────────────────────────
  private glow(color: string): HTMLCanvasElement {
    let c = this.glowCache.get(color);
    if (c) return c;
    c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.18, color);
    grad.addColorStop(0.5, hexA(color, 0.35));
    grad.addColorStop(1, hexA(color, 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    this.glowCache.set(color, c);
    return c;
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number) {
    ctx.clearRect(0, 0, w, h);

    // pillars (behind everything else)
    for (const p of this.pillars) {
      const k = p.life / p.max;
      const a = Math.sin(Math.PI * (1 - k));
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const grad = ctx.createLinearGradient(p.x - p.width, 0, p.x + p.width, 0);
      grad.addColorStop(0, hexA(p.color, 0));
      grad.addColorStop(0.5, hexA(p.color, 0.75 * a));
      grad.addColorStop(1, hexA(p.color, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(p.x - p.width, 0, p.width * 2, p.y);
      const core = ctx.createLinearGradient(p.x - p.width * 0.25, 0, p.x + p.width * 0.25, 0);
      core.addColorStop(0, "rgba(255,255,240,0)");
      core.addColorStop(0.5, `rgba(255,255,240,${0.85 * a})`);
      core.addColorStop(1, "rgba(255,255,240,0)");
      ctx.fillStyle = core;
      ctx.fillRect(p.x - p.width * 0.25, 0, p.width * 0.5, p.y);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.width * 1.6 * a + 4, p.width * 0.35 * a + 2, 0, 0, Math.PI * 2);
      ctx.fillStyle = hexA(p.color, 0.6 * a);
      ctx.fill();
      ctx.restore();
    }

    // rings
    for (const r of this.rings) {
      if (r.delay > 0) continue;
      const k = 1 - r.life / r.max;
      const rad = r.r0 + (r.r1 - r.r0) * (1 - (1 - k) * (1 - k));
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - k * 0.6);
      ctx.shadowColor = r.color;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, rad, rad * r.squash, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // beams
    for (const b of this.beams) {
      const k = b.life / b.max;
      const a = Math.min(1, k * 3) * Math.min(1, (1 - k) * 8);
      const dx = b.to.x - b.from.x;
      const dy = b.to.y - b.from.y;
      const len = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(b.from.x, b.from.y);
      ctx.rotate(ang);
      ctx.globalCompositeOperation = "lighter";
      const wob = b.kind === "heal" || b.kind === "holy" ? Math.sin(this.time * 30) * 2 : 0;
      const width = b.width + wob;
      const g = ctx.createLinearGradient(0, -width, 0, width);
      g.addColorStop(0, hexA(b.color, 0));
      g.addColorStop(0.5, hexA(b.color, 0.9 * a));
      g.addColorStop(1, hexA(b.color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, -width, len, width * 2);
      ctx.fillStyle = `rgba(255,255,255,${0.8 * a})`;
      ctx.fillRect(0, -width * 0.15, len, width * 0.3);
      if (b.kind === "compass") {
        // rotating compass sigil at the source
        ctx.rotate(this.time * 4);
        ctx.strokeStyle = hexA(b.color, a);
        ctx.lineWidth = 2;
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(22, 0);
          ctx.lineTo(4, 5);
          ctx.closePath();
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // slashes
    for (const s of this.slashes) {
      if (s.delay > 0) continue;
      const k = 1 - s.life / s.max;
      const head = Math.min(1, k * 2.2);
      const tail = Math.max(0, k * 1.6 - 0.5);
      const a0 = s.start + s.sweep * tail;
      const a1 = s.start + s.sweep * head;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 20;
      ctx.lineCap = "round";
      const steps = 10;
      for (let i = 0; i < steps; i++) {
        const t0 = a0 + ((a1 - a0) * i) / steps;
        const t1 = a0 + ((a1 - a0) * (i + 1)) / steps;
        const f = (i + 1) / steps;
        ctx.strokeStyle = hexA(s.color, 0.25 + 0.75 * f);
        ctx.lineWidth = s.width * f * (1 - k * 0.5);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, s.sweep > 0 ? t0 : t1, s.sweep > 0 ? t1 : t0);
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(255,255,255,${0.9 * (1 - k)})`;
      ctx.lineWidth = Math.max(1, s.width * 0.25);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, s.sweep > 0 ? a0 : a1, s.sweep > 0 ? a1 : a0);
      ctx.stroke();
      ctx.restore();
    }

    // particles
    for (const p of this.particles) {
      const k = p.life / p.max;
      ctx.globalCompositeOperation = p.additive ? "lighter" : "source-over";
      if (p.shape === "glow") {
        const s = p.size * 4;
        ctx.globalAlpha = Math.min(1, k * 1.5);
        ctx.drawImage(this.glow(p.color), p.x - s / 2, p.y - s / 2, s, s);
      } else if (p.shape === "spark") {
        ctx.globalAlpha = Math.min(1, k * 1.5);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, p.size * 0.6);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04);
        ctx.stroke();
      } else if (p.shape === "smoke") {
        ctx.globalAlpha = 0.45 * k;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === "star") {
        ctx.globalAlpha = Math.min(1, k * 1.5);
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        const s = p.size;
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.moveTo(0, 0);
          ctx.lineTo(s * 0.3, s * 0.3);
          ctx.lineTo(0, s * 1.6);
          ctx.lineTo(-s * 0.3, s * 0.3);
        }
        ctx.fill();
        ctx.restore();
      } else {
        ctx.globalAlpha = Math.min(1, k * 1.5);
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size, -p.size * 0.4, p.size * 2, p.size * 0.8);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    // projectiles
    for (const pr of this.projectiles) {
      if (pr.delay > 0 || pr.trail.length === 0) continue;
      const pos = pr.trail[pr.trail.length - 1];
      const prev = pr.trail[Math.max(0, pr.trail.length - 3)];
      const ang = Math.atan2(pos.y - prev.y, pos.x - prev.x);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      // trail
      for (let i = 1; i < pr.trail.length; i++) {
        const f = i / pr.trail.length;
        ctx.strokeStyle = hexA(pr.color, f * 0.6);
        ctx.lineWidth = pr.size * f * (pr.kind === "arrow" || pr.kind === "dagger" ? 0.35 : 1.1);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(pr.trail[i - 1].x, pr.trail[i - 1].y);
        ctx.lineTo(pr.trail[i].x, pr.trail[i].y);
        ctx.stroke();
      }
      if (pr.kind === "arrow" || pr.kind === "dagger") {
        ctx.globalCompositeOperation = "source-over";
        ctx.translate(pos.x, pos.y);
        ctx.rotate(ang);
        const L = pr.kind === "arrow" ? pr.size * 4 : pr.size * 2;
        ctx.strokeStyle = pr.kind === "arrow" ? "#e9d5a1" : "#d9e6ee";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-L, 0);
        ctx.lineTo(0, 0);
        ctx.stroke();
        ctx.fillStyle = "#f8fafc";
        ctx.shadowColor = pr.color;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(-3, -4);
        ctx.lineTo(-3, 4);
        ctx.closePath();
        ctx.fill();
        if (pr.kind === "arrow") {
          ctx.fillStyle = pr.color;
          ctx.fillRect(-L, -4, 7, 3);
          ctx.fillRect(-L, 1, 7, 3);
        }
      } else {
        const s = pr.size * 5;
        ctx.drawImage(this.glow(pr.color), pos.x - s / 2, pos.y - s / 2, s, s);
        ctx.drawImage(this.glow("#ffffff"), pos.x - s / 5, pos.y - s / 5, (s * 2) / 5, (s * 2) / 5);
      }
      ctx.restore();
    }

    // floating numbers & callouts
    for (const t of this.texts) {
      if (t.delay > 0) continue;
      const age = t.max - t.life;
      const pop = age < 0.14 ? 1.7 - (age / 0.14) * 0.7 : 1;
      const rise = age * 46 + (1 - Math.exp(-age * 6)) * 18;
      const alpha = t.life < t.max * 0.35 ? t.life / (t.max * 0.35) : 1;
      ctx.save();
      ctx.translate(t.x + t.vx * age, t.y - rise);
      ctx.scale(pop, pop);
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${t.size}px ${this.fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(3, t.size * 0.2);
      ctx.strokeStyle = t.stroke;
      ctx.strokeText(t.text, 0, 0);
      ctx.shadowColor = t.color;
      ctx.shadowBlur = 16;
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }

    // full-screen flashes
    for (const f of this.flashes) {
      const k = f.life / f.max;
      ctx.globalAlpha = f.alpha * k;
      ctx.fillStyle = f.color;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalAlpha = 1;
  }
}

/** Append alpha to a #rrggbb colour (other formats returned untouched). */
export function hexA(color: string, a: number): string {
  if (color.startsWith("#") && color.length === 7) {
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
  }
  return color;
}
