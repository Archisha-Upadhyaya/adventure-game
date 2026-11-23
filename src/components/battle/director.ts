/**
 * BattleDirector: turns prop changes (battle log entries, boss HP, hero HP, phase) into a
 * sequenced queue of cinematic effects. Pure presentation: it never touches game state.
 * Every client derives the same animations from the same props, so it works in multiplayer.
 */
import type { Player, RoleId } from "@/types/game";
import type { BattleLogEntry } from "./types";
import type { FxEngine, Vec } from "./fx-engine";
import {
  BOSS_ID,
  BOSS_MOUTHS,
  detectBossAbility,
  detectHeroAbility,
  heroAbilityNames,
  roleColor,
  type BossAbilityKind,
  type HeroAbilityKind,
} from "./constants";

export type BattlePhase = "voting" | "hero_turn" | "boss_turn" | "finished";

export interface DirectorProps {
  heroes: Player[];
  bossHp: number;
  bossMaxHp: number;
  battleLog: BattleLogEntry[];
  phase: BattlePhase;
}

export interface ActorRegistry {
  layer: HTMLDivElement | null;
  /** Element whose rect equals the boss image box. */
  boss: HTMLDivElement | null;
  /** Element that receives one-shot boss animations. */
  bossAct: HTMLDivElement | null;
  /** Hero sprite boxes (for positions). */
  heroes: Map<string, HTMLDivElement>;
  /** Hero act layers (for one-shot animations). */
  heroActs: Map<string, HTMLDivElement>;
}

export interface CalloutState {
  id: number;
  title: string;
  subtitle?: string;
  color: string;
}

export type BossVisualState = "alive" | "dying" | "dead";

export interface DirectorCallbacks {
  setOverrides: (o: Record<string, number>) => void;
  setStatuses: (s: Record<string, string[]>) => void;
  setCallout: (c: CalloutState | null) => void;
  setBossState: (s: BossVisualState) => void;
  bumpLightning: () => void;
}

interface Hit {
  targetId: string;
  amount: number;
  evaded: boolean;
  blocked: boolean;
  after: number;
}

type Fx =
  | { kind: "callout"; title: string; subtitle?: string; color: string; lightning?: boolean }
  | { kind: "attack"; heroId: string; amount: number; bossAfter: number }
  | {
      kind: "ability";
      heroId: string;
      ability: HeroAbilityKind;
      amount?: number;
      bossAfter?: number;
      targetId?: string;
      targetAfter?: number;
      healAmount?: number;
      impacted?: boolean;
    }
  | { kind: "defend"; heroId: string }
  | { kind: "heal"; sourceId?: string | null; targetId: string; amount: number; after: number }
  | { kind: "item"; heroId: string; label: string; compass: boolean }
  | { kind: "boss"; ability: BossAbilityKind; name: string; hits: Hit[]; impacted: boolean; healAmount?: number; bossAfter?: number }
  | { kind: "heroHit"; heroId: string; amount: number; after: number; evaded?: boolean; blocked?: boolean }
  | { kind: "bossDelta"; amount: number; after: number }
  | { kind: "heroDelta"; heroId: string; amount: number; after: number }
  | { kind: "revive"; heroId: string; after: number }
  | { kind: "bossDeath" }
  | { kind: "defeat" };

const MAX_QUEUE = 6;
const SKIP_TO = 3;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class BattleDirector {
  private cb: DirectorCallbacks;
  private engine: FxEngine;
  private actors: ActorRegistry;
  reducedMotion = false;

  private latest: DirectorProps | null = null;
  private initialized = false;
  private processed = 0;
  private firstStamp: number | null = null;
  private expected = new Map<string, number>();
  private lastProps = new Map<string, number>();
  private overrides = new Map<string, number>();
  private statuses = new Map<string, Set<string>>();
  private queue: Fx[] = [];
  private playing = false;
  private current: Fx | null = null;
  private timers = new Set<number>();
  private anims = new Set<Animation>();
  private deathAnim: Animation | null = null;
  private deathQueued = false;
  private defeatQueued = false;
  private bossState: BossVisualState = "alive";
  private calloutId = 0;
  private resyncTimer: number | null = null;

  constructor(cb: DirectorCallbacks, engine: FxEngine, actors: ActorRegistry) {
    this.cb = cb;
    this.engine = engine;
    this.actors = actors;
  }

  // ─── lifecycle ─────────────────────────────────────────────────────────
  dispose() {
    this.timers.forEach((t) => window.clearTimeout(t));
    this.timers.clear();
    this.anims.forEach((a) => a.cancel());
    this.anims.clear();
    this.deathAnim?.cancel();
    this.deathAnim = null;
    this.queue = [];
    this.playing = false;
    this.current = null;
    this.resyncTimer = null;
    // Allow re-use (React StrictMode re-runs effects): re-baseline on next ingest.
    this.initialized = false;
    if (this.bossState === "dying") this.setBossState("alive");
  }

  private after(ms: number, fn: () => void): number {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, Math.max(0, ms));
    this.timers.add(id);
    return id;
  }

  private cancelTimer(id: number | null) {
    if (id == null) return;
    window.clearTimeout(id);
    this.timers.delete(id);
  }

  // ─── ingest props ──────────────────────────────────────────────────────
  ingest(p: DirectorProps) {
    this.latest = p;
    const log = p.battleLog;
    if (!this.initialized) {
      this.initialized = true;
      this.processed = log.length;
      this.firstStamp = log[0]?.timestamp ?? null;
      this.baseline(p);
      // The scene usually mounts together with "The final battle begins!": still play that intro.
      if (log.length === 1 && log[0].type === "system" && Date.now() - log[0].timestamp < 3000) {
        const m = /final battle begins/i.test(log[0].text);
        if (m) {
          this.enqueue([{ kind: "callout", title: "The Battle Begins", subtitle: "Steel yourselves, heroes", color: "#f3d27a", lightning: true }]);
        }
      }
      // Joined after the end: show the outcome directly.
      if (p.phase === "finished" && p.bossHp <= 0) {
        this.deathQueued = true;
        this.setBossState("dead");
      } else if (p.phase === "finished") {
        this.defeatQueued = true;
      }
      return;
    }

    const first = log[0]?.timestamp ?? null;
    if (log.length < this.processed || (this.processed > 0 && log.length > 0 && first !== this.firstStamp)) {
      // Log was cleared / a new battle began.
      this.resetBattle(p);
    }
    this.firstStamp = first;
    const fresh = log.slice(this.processed);
    this.processed = log.length;

    const prePass = new Map(this.lastProps);
    const out: Fx[] = [];
    let passBoss: Extract<Fx, { kind: "boss" }> | null = null;
    const revived = new Set<string>();

    const exp = (id: string) => this.expected.get(id) ?? this.propValue(p, id) ?? 0;
    const hold = (id: string) => {
      if (this.overrides.has(id)) return;
      const v = prePass.get(id);
      if (v === undefined) return;
      this.overrides.set(id, v);
      this.flushOverrides();
    };

    for (const e of fresh) {
      const text = e.text ?? "";
      if (e.type === "system") {
        if (/final battle begins/i.test(text)) {
          out.push({ kind: "callout", title: "The Battle Begins", subtitle: "Steel yourselves, heroes", color: "#f3d27a", lightning: true });
        } else {
          const m = /Round\s+(\d+)/i.exec(text);
          if (m) out.push({ kind: "callout", title: `Round ${m[1]}`, color: "#f3d27a" });
        }
        continue;
      }
      if (e.type === "damage" && e.sourceId) {
        const amount = Math.max(0, e.amount ?? 0);
        const after = Math.max(0, exp(BOSS_ID) - amount);
        this.expected.set(BOSS_ID, after);
        hold(BOSS_ID);
        out.push({ kind: "attack", heroId: e.sourceId, amount, bossAfter: after });
        continue;
      }
      if (e.type === "ability" && e.sourceId) {
        if (/defending/i.test(text)) {
          out.push({ kind: "defend", heroId: e.sourceId });
          continue;
        }
        const role = this.heroById(e.sourceId)?.role ?? null;
        const ability = detectHeroAbility(text, role);
        const fx: Extract<Fx, { kind: "ability" }> = { kind: "ability", heroId: e.sourceId, ability };
        if (ability === "arcane_burst" || ability === "precise_shot") {
          const m = /for\s+(\d+)/i.exec(text);
          if (m) {
            const amount = parseInt(m[1], 10);
            fx.amount = amount;
            fx.bossAfter = Math.max(0, exp(BOSS_ID) - amount);
            this.expected.set(BOSS_ID, fx.bossAfter);
            hold(BOSS_ID);
          }
        }
        if (ability === "guidance") {
          const m = /protects\s+(.+?)\s+[—-]/i.exec(text);
          const target = m ? this.heroByName(m[1]) : undefined;
          if (target) fx.targetId = target.id;
        }
        out.push(fx);
        continue;
      }
      if (e.type === "heal" && e.targetId) {
        const target = e.targetId;
        const hpAfter = e.amount ?? exp(target);
        const healAmount = Math.max(0, hpAfter - exp(target));
        const wasDead = exp(target) <= 0;
        this.expected.set(target, hpAfter);
        hold(target);
        // Attach to the pending heal/revive ability from the same source if there is one.
        const owner = this.findPendingAbility(out, e.sourceId ?? null);
        if (owner) {
          owner.targetId = target;
          owner.targetAfter = hpAfter;
          owner.healAmount = healAmount;
          if (wasDead && hpAfter > 0) {
            owner.ability = "revive";
            revived.add(target);
          }
          if (owner.impacted) {
            // Ability visuals already played: show the number now as a quick follow-up.
            out.push(wasDead ? { kind: "revive", heroId: target, after: hpAfter } : { kind: "heal", sourceId: e.sourceId, targetId: target, amount: healAmount, after: hpAfter });
          }
        } else if (wasDead && hpAfter > 0) {
          revived.add(target);
          out.push({ kind: "revive", heroId: target, after: hpAfter });
        } else {
          out.push({ kind: "heal", sourceId: e.sourceId, targetId: target, amount: healAmount, after: hpAfter });
        }
        continue;
      }
      if (e.type === "item") {
        const heroId = e.sourceId ?? "";
        if (!heroId) continue;
        const compass = /compass/i.test(text);
        const label = compass ? "Foresight" : (/Used\s+(.+)/i.exec(text)?.[1] ?? "Item").slice(0, 28);
        out.push({ kind: "item", heroId, label, compass });
        continue;
      }
      if (e.type === "boss") {
        if (!e.targetId) {
          const { kind, name } = detectBossAbility(text);
          const fx: Extract<Fx, { kind: "boss" }> = { kind: "boss", ability: kind, name, hits: [], impacted: false };
          passBoss = fx;
          out.push(fx);
          continue;
        }
        const target = e.targetId;
        const amount = Math.max(0, e.amount ?? 0);
        const evaded = /untargetable|evade/i.test(text);
        const blocked = /defended|protected|shielded/i.test(text);
        const after = Math.max(0, exp(target) - amount);
        this.expected.set(target, after);
        hold(target);
        const hit: Hit = { targetId: target, amount, evaded, blocked, after };
        const owner = passBoss ?? this.findPendingBoss();
        if (owner && !owner.impacted) owner.hits.push(hit);
        else out.push({ kind: "heroHit", heroId: target, amount, after, evaded, blocked });
        continue;
      }
    }

    // ── residual prop diffs not explained by the log ──
    const current: [string, number][] = [[BOSS_ID, p.bossHp], ...p.heroes.map((h) => [h.id, h.hp] as [string, number])];
    for (const [id, v] of current) {
      const lp = this.lastProps.get(id);
      if (lp === undefined) {
        this.lastProps.set(id, v);
        this.expected.set(id, v);
        continue;
      }
      if (v === lp) continue;
      const e = this.expected.get(id) ?? lp;
      const d = v - e;
      if (d !== 0) {
        hold(id);
        if (id === BOSS_ID) {
          if (d > 0 && passBoss) {
            passBoss.healAmount = d;
            passBoss.bossAfter = v;
          } else {
            out.push({ kind: "bossDelta", amount: d, after: v });
          }
        } else if (e <= 0 && v > 0) {
          if (!revived.has(id)) out.push({ kind: "revive", heroId: id, after: v });
        } else {
          out.push({ kind: "heroDelta", heroId: id, amount: d, after: v });
        }
      }
      this.expected.set(id, v);
      this.lastProps.set(id, v);
    }

    // ── phase-driven cinematics ──
    if (p.phase === "finished" && p.bossHp <= 0 && !this.deathQueued) {
      this.deathQueued = true;
      out.push({ kind: "bossDeath" });
      // Safety net: always reveal the victory state even if animations are skipped.
      this.after(3200, () => {
        if (this.bossState !== "dead") this.setBossState("dead");
      });
    } else if (p.phase === "finished" && p.bossHp > 0 && !this.defeatQueued) {
      this.defeatQueued = true;
      out.push({ kind: "defeat" });
    }

    if (out.length) this.enqueue(out);
    else if (!this.playing && this.queue.length === 0) this.scheduleResync();
  }

  private baseline(p: DirectorProps) {
    this.expected.clear();
    this.lastProps.clear();
    this.expected.set(BOSS_ID, p.bossHp);
    this.lastProps.set(BOSS_ID, p.bossHp);
    for (const h of p.heroes) {
      this.expected.set(h.id, h.hp);
      this.lastProps.set(h.id, h.hp);
    }
  }

  private resetBattle(p: DirectorProps) {
    this.processed = 0;
    this.queue = [];
    this.deathAnim?.cancel();
    this.deathAnim = null;
    this.deathQueued = false;
    this.defeatQueued = false;
    this.statuses.clear();
    this.cb.setStatuses({});
    this.overrides.clear();
    this.flushOverrides();
    this.setBossState("alive");
    this.baseline(p);
  }

  private propValue(p: DirectorProps, id: string): number | undefined {
    if (id === BOSS_ID) return p.bossHp;
    return p.heroes.find((h) => h.id === id)?.hp;
  }

  private heroById(id: string | null | undefined): Player | undefined {
    if (!id) return undefined;
    return this.latest?.heroes.find((h) => h.id === id);
  }

  private heroByName(name: string): Player | undefined {
    const n = name.trim().toLowerCase();
    return this.latest?.heroes.find((h) => h.username.toLowerCase() === n);
  }

  private findPendingAbility(pass: Fx[], sourceId: string | null) {
    const candidates: Fx[] = [...pass].reverse();
    if (this.queue.length) candidates.push(...[...this.queue].reverse());
    if (this.current) candidates.push(this.current);
    for (const f of candidates) {
      if (f.kind === "ability" && (f.ability === "greater_heal" || f.ability === "revive" || f.ability === "unknown") && (!sourceId || f.heroId === sourceId) && f.targetAfter === undefined) {
        return f;
      }
    }
    return null;
  }

  private findPendingBoss() {
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const f = this.queue[i];
      if (f.kind === "boss") return f;
    }
    if (this.current?.kind === "boss") return this.current;
    return null;
  }

  // ─── queue ─────────────────────────────────────────────────────────────
  private enqueue(fxs: Fx[]) {
    this.cancelTimer(this.resyncTimer);
    this.resyncTimer = null;
    for (const f of fxs) {
      if (f.kind === "bossDeath" || f.kind === "defeat") {
        // Finale: skip anything still waiting so the cinematic plays promptly.
        this.queue = this.queue.filter((q) => q.kind === "attack" || q.kind === "ability").slice(-1);
      }
      this.queue.push(f);
    }
    if (this.queue.length > MAX_QUEUE) {
      // Too far behind: skip ahead, keeping finales.
      const keep = this.queue.filter((q) => q.kind === "bossDeath" || q.kind === "defeat");
      const rest = this.queue.filter((q) => q.kind !== "bossDeath" && q.kind !== "defeat");
      this.queue = [...rest.slice(-SKIP_TO), ...keep];
    }
    this.playNext();
  }

  private playNext() {
    if (this.playing) return;
    const fx = this.queue.shift();
    if (!fx) {
      this.current = null;
      this.onDrain();
      return;
    }
    this.playing = true;
    this.current = fx;
    const rate = this.queue.length >= 3 ? 0.55 : this.queue.length >= 1 ? 0.8 : 1;
    let dur = 0;
    try {
      dur = this.play(fx, rate);
    } catch (err) {
      console.error("[battle] effect failed", err);
      dur = 0;
    }
    this.after(dur, () => {
      this.playing = false;
      this.playNext();
    });
  }

  private onDrain() {
    // Show the real values again (keep holds whose props have not caught up yet, briefly).
    const p = this.latest;
    if (p) {
      let changed = false;
      for (const [id, v] of [...this.overrides]) {
        if (this.propValue(p, id) === v) {
          this.overrides.delete(id);
          changed = true;
        }
      }
      if (changed) this.flushOverrides();
    }
    this.scheduleResync();
  }

  private scheduleResync() {
    if (this.resyncTimer != null || (this.overrides.size === 0 && !this.expectedDiffers())) return;
    this.resyncTimer = this.after(1600, () => {
      this.resyncTimer = null;
      if (this.playing || this.queue.length) return;
      this.overrides.clear();
      this.flushOverrides();
      if (this.latest) this.baseline(this.latest);
    });
  }

  private expectedDiffers(): boolean {
    const p = this.latest;
    if (!p) return false;
    for (const [id, v] of this.expected) {
      const pv = this.propValue(p, id);
      if (pv !== undefined && pv !== v) return true;
    }
    return false;
  }

  // ─── state helpers ─────────────────────────────────────────────────────
  private flushOverrides() {
    this.cb.setOverrides(Object.fromEntries(this.overrides));
  }

  private show(id: string, value: number | undefined) {
    if (value === undefined) return;
    this.overrides.set(id, value);
    this.flushOverrides();
  }

  private setStatus(id: string, status: string, on: boolean) {
    let set = this.statuses.get(id);
    if (!set) {
      set = new Set();
      this.statuses.set(id, set);
    }
    if (on === set.has(status)) return;
    if (on) set.add(status);
    else set.delete(status);
    this.flushStatuses();
  }

  private clearStatusEverywhere(statuses: string[]) {
    let changed = false;
    for (const set of this.statuses.values()) {
      for (const s of statuses) if (set.delete(s)) changed = true;
    }
    if (changed) this.flushStatuses();
  }

  private flushStatuses() {
    const o: Record<string, string[]> = {};
    for (const [k, v] of this.statuses) if (v.size) o[k] = [...v];
    this.cb.setStatuses(o);
  }

  private setBossState(s: BossVisualState) {
    this.bossState = s;
    this.cb.setBossState(s);
  }

  private callout(title: string, color: string, subtitle?: string) {
    const id = ++this.calloutId;
    this.cb.setCallout({ id, title, subtitle, color });
    this.after(1900, () => {
      if (this.calloutId === id) this.cb.setCallout(null);
    });
  }

  // ─── geometry ──────────────────────────────────────────────────────────
  private layerRect() {
    const r = this.actors.layer?.getBoundingClientRect();
    return r ?? ({ left: 0, top: 0, width: 1000, height: 600 } as DOMRect);
  }

  private heroBox(id: string) {
    const lr = this.layerRect();
    const el = this.actors.heroes.get(id);
    if (!el) return { x: lr.width * 0.22, y: lr.height * 0.62, top: lr.height * 0.5, feet: lr.height * 0.74, w: 80, h: 110 };
    const r = el.getBoundingClientRect();
    return {
      x: r.left - lr.left + r.width / 2,
      y: r.top - lr.top + r.height * 0.5,
      top: r.top - lr.top,
      feet: r.bottom - lr.top,
      w: r.width,
      h: r.height,
    };
  }

  private bossBox() {
    const lr = this.layerRect();
    const el = this.actors.boss;
    const r = el?.getBoundingClientRect() ?? ({ left: lr.left + lr.width * 0.5, top: lr.top + lr.height * 0.15, width: lr.width * 0.45, height: lr.height * 0.7 } as DOMRect);
    const x = r.left - lr.left;
    const y = r.top - lr.top;
    return {
      x,
      y,
      w: r.width,
      h: r.height,
      pt: (fx: number, fy: number): Vec => ({ x: x + r.width * fx, y: y + r.height * fy }),
    };
  }

  private chest(): Vec {
    return this.bossBox().pt(0.45, 0.48);
  }

  private aliveHeroIds(): string[] {
    return (this.latest?.heroes ?? []).filter((h) => (this.overrides.get(h.id) ?? h.hp) > 0).map((h) => h.id);
  }

  // ─── WAAPI helpers ─────────────────────────────────────────────────────
  private anim(el: Element | null | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions): Animation | null {
    if (!el || typeof (el as HTMLElement).animate !== "function") return null;
    const a = el.animate(frames, opts);
    this.anims.add(a);
    const done = () => this.anims.delete(a);
    a.onfinish = done;
    a.oncancel = done;
    return a;
  }

  private hitStop(ms: number) {
    if (this.reducedMotion) return;
    this.engine.hitStop(ms);
    const paused = [...this.anims].filter((a) => a.playState === "running");
    paused.forEach((a) => a.pause());
    this.after(ms, () => paused.forEach((a) => a.playState === "paused" && a.play()));
  }

  private heroLunge(id: string, dur: number, depth = 0.85) {
    const hb = this.heroBox(id);
    const bb = this.bossBox();
    const dx = this.reducedMotion ? 0 : Math.max(0, (bb.x + bb.w * 0.3 - (hb.x + hb.w * 0.35)) * depth);
    const dy = this.reducedMotion ? 0 : (bb.pt(0, 0.86).y - hb.feet) * 0.35;
    this.anim(this.actors.heroActs.get(id), [
      { transform: "translate(0,0)" },
      { transform: "translate(-14px, 2px) scale(0.97)", offset: 0.14 },
      { transform: `translate(${dx}px, ${dy}px) scale(1.06)`, offset: 0.42, easing: "cubic-bezier(.2,.8,.3,1)" },
      { transform: `translate(${dx}px, ${dy}px) scale(1.06)`, offset: 0.58 },
      { transform: "translate(0,0)" },
    ], { duration: dur, easing: "cubic-bezier(.4,0,.2,1)" });
  }

  private heroCast(id: string, dur: number, color: string) {
    this.anim(this.actors.heroActs.get(id), [
      { transform: "none", filter: "none" },
      { transform: "translateY(-12px) scale(1.07)", filter: `brightness(1.7) drop-shadow(0 0 14px ${color})`, offset: 0.35 },
      { transform: "translateY(-8px) scale(1.05)", filter: `brightness(1.3) drop-shadow(0 0 8px ${color})`, offset: 0.7 },
      { transform: "none", filter: "none" },
    ], { duration: dur, easing: "ease-out" });
  }

  private heroHurt(id: string) {
    this.anim(this.actors.heroActs.get(id), [
      { transform: "translateX(0)", filter: "none" },
      { transform: this.reducedMotion ? "none" : "translateX(-16px) rotate(-4deg)", filter: "brightness(2.2) sepia(1) saturate(7) hue-rotate(-50deg)", offset: 0.18 },
      { transform: this.reducedMotion ? "none" : "translateX(5px)", filter: "brightness(1.3) sepia(.6) saturate(4) hue-rotate(-50deg)", offset: 0.5 },
      { transform: "none", filter: "none" },
    ], { duration: 460, easing: "ease-out" });
  }

  private heroDodge(id: string) {
    this.anim(this.actors.heroActs.get(id), [
      { transform: "none", opacity: 1 },
      { transform: this.reducedMotion ? "none" : "translateX(-26px) skewX(-8deg)", opacity: 0.4, offset: 0.3 },
      { transform: "none", opacity: 1 },
    ], { duration: 420, easing: "ease-out" });
  }

  private bossHurt(big: boolean) {
    this.anim(this.actors.bossAct, [
      { transform: "none", filter: "none" },
      { transform: this.reducedMotion ? "none" : `translateX(${big ? 3.5 : 2}%) rotate(${big ? 2 : 1}deg)`, filter: "brightness(3) saturate(0)", offset: 0.1 },
      { transform: this.reducedMotion ? "none" : "translateX(1%)", filter: "brightness(1.4) sepia(1) saturate(6) hue-rotate(-35deg)", offset: 0.35 },
      { transform: "none", filter: "none" },
    ], { duration: big ? 640 : 480, easing: "ease-out" });
  }

  private bossLunge(dur: number) {
    this.anim(this.actors.bossAct, [
      { transform: "none" },
      { transform: "translateX(2.5%) scale(0.98)", offset: 0.25 },
      { transform: this.reducedMotion ? "scale(1.03)" : "translateX(-10%) scale(1.06)", offset: 0.48, easing: "cubic-bezier(.2,.8,.3,1)" },
      { transform: this.reducedMotion ? "scale(1.03)" : "translateX(-9%) scale(1.05)", offset: 0.7 },
      { transform: "none" },
    ], { duration: dur, easing: "ease-in-out" });
  }

  private bossRoar(dur: number) {
    this.anim(this.actors.bossAct, [
      { transform: "none", filter: "none" },
      { transform: "scale(1.08) translateY(-2%)", filter: "brightness(1.3)", offset: 0.2 },
      { transform: this.reducedMotion ? "scale(1.08)" : "scale(1.06) translateX(-0.8%)", offset: 0.4 },
      { transform: this.reducedMotion ? "scale(1.08)" : "scale(1.08) translateX(0.8%)", offset: 0.6 },
      { transform: "none", filter: "none" },
    ], { duration: dur, easing: "ease-in-out" });
  }

  // ─── impacts ───────────────────────────────────────────────────────────
  private hitBoss(amount: number, after: number | undefined, color: string, label?: string) {
    const p = this.chest();
    const big = amount >= 15;
    this.bossHurt(big);
    this.engine.burst(p.x, p.y, { count: big ? 46 : 26, color: ["#fff7d6", color, "#ff8a3d"], speed: big ? 460 : 320, shape: "spark", life: 0.5, size: 3 });
    this.engine.burst(p.x, p.y, { count: 10, color: [color, "#ffd27a"], speed: 120, size: big ? 10 : 7, life: 0.4 });
    if (amount > 0) {
      this.engine.text(p.x + rnd(-30, 30), p.y - 30, `-${amount}`, {
        color: big ? "#ffd36b" : "#fff1e0",
        size: big ? 54 : 30 + Math.min(12, amount),
        stroke: big ? "#5a0a0a" : undefined,
        life: big ? 1.6 : 1.25,
      });
    }
    if (label) this.engine.text(p.x + 10, p.y - 78, label, { color: "#f3d27a", size: 18, life: 1.3 });
    this.engine.shake(Math.min(20, 3 + amount * 0.7), big ? 0.5 : 0.3);
    if (big) {
      this.hitStop(110);
      this.engine.flash("#ffffff", 0.22, 0.18);
    }
    this.show(BOSS_ID, after);
  }

  private hitHero(id: string, amount: number, after: number | undefined, evaded?: boolean, blocked?: boolean) {
    const hb = this.heroBox(id);
    if (evaded) {
      this.heroDodge(id);
      this.engine.text(hb.x, hb.top, "EVADED", { color: "#5eead4", size: 22 });
      this.engine.burst(hb.x, hb.y, { count: 14, color: ["#5eead4", "#334155"], shape: "smoke", speed: 60, size: 10, grow: 14, additive: false, life: 0.8 });
      this.show(id, after);
      return;
    }
    this.heroHurt(id);
    this.engine.burst(hb.x, hb.y, { count: 22, color: ["#ff4d4d", "#ffb4a2", "#7f1d1d"], shape: "spark", speed: 260, life: 0.45 });
    if (amount > 0) {
      const big = amount >= 18;
      this.engine.text(hb.x + rnd(-14, 14), hb.top + 4, `-${amount}`, { color: "#ff5a5a", size: big ? 40 : 26 + Math.min(8, amount / 2), life: 1.3 });
      this.engine.shake(Math.min(14, 2 + amount * 0.45), 0.3);
      if (big) this.hitStop(80);
    }
    if (blocked) this.engine.text(hb.x, hb.top - 26, "BLOCKED", { color: "#93c5fd", size: 15, delay: 0.08 });
    if (after !== undefined && after <= 0) {
      this.engine.burst(hb.x, hb.feet - 10, { count: 26, color: ["#6b7280", "#1f2937"], shape: "smoke", speed: 70, size: 12, grow: 18, additive: false, life: 1.2 });
      this.after(450, () => {
        const b2 = this.heroBox(id);
        this.engine.text(b2.x, b2.top - 10, "FALLEN", { color: "#9ca3af", size: 18, life: 1.6 });
      });
    }
    this.show(id, after);
  }

  private healHero(id: string, amount: number, after: number | undefined) {
    const hb = this.heroBox(id);
    this.engine.emitter(0.9, 40, (en) => {
      en.burst(hb.x + rnd(-hb.w * 0.4, hb.w * 0.4), hb.feet - rnd(0, hb.h * 0.5), {
        count: 1, color: ["#5ee08a", "#bbf7d0", "#22c55e"], speed: 20, angle: -Math.PI / 2, spread: 0.4, gravity: -90, drag: 0.5, size: 4, life: 1,
      });
    });
    this.engine.ring(hb.x, hb.feet - 4, { r1: hb.w * 0.8, color: "#5ee08a", squash: 0.3, life: 0.7 });
    if (amount > 0) this.engine.text(hb.x, hb.top, `+${amount}`, { color: "#5ee08a", size: 28, life: 1.4 });
    this.show(id, after);
  }

  private reviveHero(id: string, after: number | undefined) {
    const hb = this.heroBox(id);
    this.engine.pillar(hb.x, hb.feet, { width: Math.max(30, hb.w * 0.45), color: "#f3d27a", life: 1.6 });
    this.engine.flash("#fff3c4", 0.18, 0.4);
    this.after(350, () => {
      this.show(id, after);
      this.engine.burst(hb.x, hb.feet - hb.h * 0.4, { count: 40, color: ["#fff3c4", "#f3d27a", "#d4a24c"], shape: "star", speed: 160, gravity: -40, size: 5, life: 1.2 });
      this.engine.text(hb.x, hb.top - 10, "REVIVED", { color: "#f3d27a", size: 24, life: 1.6 });
    });
  }

  // ─── effect players (return duration in ms) ────────────────────────────
  private play(fx: Fx, rate: number): number {
    const T = (ms: number) => ms * rate;
    switch (fx.kind) {
      case "callout": {
        this.callout(fx.title, fx.color, fx.subtitle);
        if (fx.lightning) this.cb.bumpLightning();
        return T(450);
      }
      case "attack":
        return this.playAttack(fx, T);
      case "ability":
        return this.playAbility(fx, T);
      case "defend": {
        const hb = this.heroBox(fx.heroId);
        this.setStatus(fx.heroId, "defend", true);
        this.heroCast(fx.heroId, T(500), "#7dd3fc");
        this.engine.ring(hb.x, hb.y, { r0: hb.w * 0.2, r1: hb.w * 0.9, color: "#7dd3fc", life: 0.5, width: 5 });
        this.engine.text(hb.x, hb.top - 6, "DEFEND", { color: "#7dd3fc", size: 18 });
        return T(600);
      }
      case "heal": {
        if (fx.sourceId && fx.sourceId !== fx.targetId && this.actors.heroes.has(fx.sourceId)) {
          const s = this.heroBox(fx.sourceId);
          const t = this.heroBox(fx.targetId);
          this.engine.beam({ x: s.x, y: s.y }, { x: t.x, y: t.y }, { kind: "heal", color: "#5ee08a", width: 9, life: 0.7 });
        }
        this.after(T(200), () => this.healHero(fx.targetId, fx.amount, fx.after));
        return T(800);
      }
      case "item": {
        const hb = this.heroBox(fx.heroId);
        this.heroCast(fx.heroId, T(600), fx.compass ? "#3b82f6" : "#f3d27a");
        this.engine.burst(hb.x, hb.y, { count: 30, color: fx.compass ? ["#93c5fd", "#3b82f6", "#fff"] : ["#fff3c4", "#f3d27a", "#d4a24c"], shape: "star", speed: 150, size: 4, life: 0.9 });
        if (fx.compass) this.engine.ring(hb.x, hb.y, { r1: 160, color: "#60a5fa", life: 0.9, width: 3 });
        this.engine.text(hb.x, hb.top - 8, fx.label, { color: fx.compass ? "#93c5fd" : "#f3d27a", size: 17, life: 1.5 });
        return T(750);
      }
      case "boss":
        return this.playBoss(fx, T);
      case "heroHit":
        this.hitHero(fx.heroId, fx.amount, fx.after, fx.evaded, fx.blocked);
        return T(350);
      case "bossDelta":
        if (fx.amount < 0) {
          this.hitBoss(-fx.amount, fx.after, "#ffd27a");
        } else {
          this.bossHeal(fx.amount, fx.after);
        }
        return T(400);
      case "heroDelta":
        if (fx.amount < 0) this.hitHero(fx.heroId, -fx.amount, fx.after);
        else this.healHero(fx.heroId, fx.amount, fx.after);
        return T(350);
      case "revive":
        this.reviveHero(fx.heroId, fx.after);
        return T(900);
      case "bossDeath":
        return this.playDeath();
      case "defeat":
        return this.playDefeat();
    }
  }

  private playAttack(fx: Extract<Fx, { kind: "attack" }>, T: (ms: number) => number): number {
    const hero = this.heroById(fx.heroId);
    const role = (hero?.role ?? null) as RoleId | null;
    const color = roleColor(role);
    const crit = this.statuses.get(fx.heroId)?.has("crit");
    if (crit) this.setStatus(fx.heroId, "crit", false);
    const label = crit ? "CRITICAL!" : undefined;
    const s = this.heroBox(fx.heroId);
    const from = { x: s.x + s.w * 0.25, y: s.y };
    const b = this.chest();
    const impact = (at: number) => this.after(at, () => this.hitBoss(fx.amount, fx.bossAfter, color, label));

    switch (role) {
      case "WARRIOR": {
        const dur = T(800);
        this.heroLunge(fx.heroId, dur, 0.8);
        this.after(dur * 0.4, () => {
          const p = this.chest();
          this.engine.slash(p.x - 20, p.y, { radius: 90, start: -2.4, sweep: 2.9, color: "#ffd0a0", width: 16, life: 0.3 });
          this.engine.slash(p.x - 10, p.y + 10, { radius: 70, start: -2.1, sweep: 2.4, color: "#ef4444", width: 10, life: 0.34, delay: 0.04 });
        });
        impact(dur * 0.45);
        return dur + T(150);
      }
      case "ROGUE": {
        const dur = T(820);
        this.heroLunge(fx.heroId, dur, 0.85);
        for (let i = 0; i < 4; i++) {
          this.after(dur * 0.38 + T(70) * i, () => {
            const p = this.chest();
            const a = rnd(-Math.PI, Math.PI);
            this.engine.slash(p.x + rnd(-30, 30), p.y + rnd(-30, 30), { radius: 40 + rnd(0, 20), start: a, sweep: (i % 2 ? -1 : 1) * 2.2, color: "#5eead4", width: 7, life: 0.2 });
            this.engine.burst(p.x, p.y, { count: 5, color: ["#5eead4", "#e2e8f0"], shape: "shard", speed: 220, size: 3, life: 0.35 });
          });
        }
        impact(dur * 0.38 + T(220));
        return dur + T(150);
      }
      case "MAGE": {
        this.heroCast(fx.heroId, T(500), color);
        this.engine.burst(from.x, from.y, { count: 14, color: ["#c4b5fd", "#8b5cf6"], speed: 90, life: 0.4 });
        this.engine.projectile(from, b, { kind: "orb", color: "#8b5cf6", dur: T(450) / 1000, size: 9, arc: 40, delay: T(200) / 1000, burst: { count: 24, color: ["#c4b5fd", "#8b5cf6", "#fff"], speed: 260, life: 0.5 } });
        impact(T(650));
        return T(900);
      }
      case "HUNTER": {
        this.heroCast(fx.heroId, T(350), color);
        this.engine.projectile(from, b, { kind: "arrow", color: "#f59e0b", dur: T(260) / 1000, size: 8, arc: 24, delay: T(150) / 1000, burst: { count: 14, color: ["#fde68a", "#f59e0b"], shape: "spark", speed: 260, life: 0.35 } });
        impact(T(410));
        return T(700);
      }
      case "HEALER": {
        this.heroCast(fx.heroId, T(600), "#fff3b0");
        this.after(T(220), () => {
          const bb = this.bossBox();
          const p = this.chest();
          this.engine.pillar(p.x, bb.pt(0, 0.92).y, { width: bb.w * 0.09, color: "#fff3b0", life: 0.8 });
          this.engine.burst(p.x, p.y, { count: 24, color: ["#fff3c4", "#f3d27a"], shape: "star", speed: 200, size: 4, life: 0.7 });
        });
        impact(T(420));
        return T(850);
      }
      case "NAVIGATOR": {
        this.heroCast(fx.heroId, T(500), color);
        this.after(T(160), () => {
          this.engine.beam(from, this.chest(), { kind: "compass", color: "#3b82f6", width: 8, life: 0.55 });
        });
        impact(T(320));
        return T(800);
      }
      default: {
        this.engine.projectile(from, b, { kind: "orb", color: "#f3d27a", dur: T(400) / 1000, size: 7, arc: 30, burst: { count: 18, color: ["#fff3c4", "#f3d27a"], speed: 220 } });
        impact(T(400));
        return T(700);
      }
    }
  }

  private playAbility(fx: Extract<Fx, { kind: "ability" }>, T: (ms: number) => number): number {
    const hero = this.heroById(fx.heroId);
    const color = roleColor(hero?.role);
    const s = this.heroBox(fx.heroId);
    const name = heroAbilityNames[fx.ability];
    const from = { x: s.x + s.w * 0.25, y: s.y };
    const markImpacted = (at: number) => this.after(at, () => { fx.impacted = true; });

    switch (fx.ability) {
      case "battle_cry": {
        this.callout(name, "#ef4444", "+2 team damage");
        this.heroCast(fx.heroId, T(900), "#ef4444");
        for (let i = 0; i < 3; i++) this.engine.ring(s.x, s.y, { r1: 220 + i * 60, color: i % 2 ? "#f3d27a" : "#ef4444", width: 6, life: 0.8, delay: (T(140) * i) / 1000 });
        this.engine.shake(6, 0.4);
        this.after(T(300), () => {
          for (const id of this.aliveHeroIds()) {
            const hb = this.heroBox(id);
            this.engine.burst(hb.x, hb.feet - 6, { count: 16, color: ["#ef4444", "#f3d27a", "#ff8a3d"], speed: 120, angle: -Math.PI / 2, spread: 1.2, gravity: -60, life: 0.9 });
          }
        });
        markImpacted(T(300));
        return T(1100);
      }
      case "arcane_burst": {
        this.callout(name, "#a78bfa");
        this.heroCast(fx.heroId, T(800), color);
        this.engine.emitter(T(350) / 1000, 60, (en) => {
          const a = rnd(0, Math.PI * 2);
          en.burst(s.x + Math.cos(a) * 60, s.y + Math.sin(a) * 60, { count: 1, color: ["#c4b5fd", "#8b5cf6"], speed: 0, size: 4, life: 0.3 });
        });
        this.engine.projectile(from, this.chest(), {
          kind: "orb", color: "#8b5cf6", dur: T(550) / 1000, size: 16, arc: 70, delay: T(350) / 1000,
          burst: { count: 60, color: ["#ddd6fe", "#8b5cf6", "#6d28d9", "#ffffff"], speed: 420, life: 0.7, size: 4 },
        });
        this.after(T(900), () => {
          const p = this.chest();
          this.engine.ring(p.x, p.y, { r1: 180, color: "#a78bfa", width: 8, life: 0.6 });
          this.engine.flash("#8b5cf6", 0.18, 0.3);
          if (fx.amount !== undefined) this.hitBoss(fx.amount, fx.bossAfter, "#8b5cf6");
          fx.impacted = true;
        });
        return T(1300);
      }
      case "precise_shot": {
        this.callout(name, "#f59e0b", "Ignores defense");
        this.heroCast(fx.heroId, T(700), color);
        this.engine.emitter(T(400) / 1000, 70, (en) => {
          const a = rnd(0, Math.PI * 2);
          en.burst(from.x + Math.cos(a) * 50, from.y + Math.sin(a) * 50, { count: 1, color: ["#fde68a", "#f59e0b"], speed: 0, size: 3, life: 0.25 });
        });
        this.after(T(420), () => {
          const b = this.chest();
          this.engine.beam(from, b, { kind: "pierce", color: "#f59e0b", width: 5, life: 0.35 });
          this.engine.projectile(from, b, { kind: "arrow", color: "#fbbf24", dur: T(160) / 1000, size: 10, burst: { count: 26, color: ["#fff7d6", "#f59e0b"], shape: "spark", speed: 380, life: 0.4 } });
        });
        this.after(T(600), () => {
          if (fx.amount !== undefined) this.hitBoss(fx.amount, fx.bossAfter, "#f59e0b", "PIERCE");
          fx.impacted = true;
        });
        return T(1100);
      }
      case "greater_heal":
      case "revive": {
        this.callout(name, fx.ability === "revive" ? "#f3d27a" : "#5ee08a");
        this.heroCast(fx.heroId, T(800), fx.ability === "revive" ? "#f3d27a" : "#5ee08a");
        this.engine.burst(s.x, s.y, { count: 20, color: ["#bbf7d0", "#5ee08a"], speed: 120, life: 0.6 });
        this.after(T(320), () => {
          fx.impacted = true;
          const targetId = fx.targetId;
          if (!targetId) return;
          const t = this.heroBox(targetId);
          if (fx.ability === "revive") {
            this.reviveHero(targetId, fx.targetAfter);
          } else {
            if (targetId !== fx.heroId) this.engine.beam({ x: s.x, y: s.y }, { x: t.x, y: t.y }, { kind: "heal", color: "#5ee08a", width: 11, life: 0.8 });
            this.after(T(150), () => this.healHero(targetId, fx.healAmount ?? 0, fx.targetAfter));
          }
        });
        return T(fx.ability === "revive" ? 1300 : 1100);
      }
      case "guidance": {
        this.callout(name, "#60a5fa", "50% damage reduction");
        this.heroCast(fx.heroId, T(700), color);
        this.after(T(260), () => {
          fx.impacted = true;
          const targetId = fx.targetId ?? fx.heroId;
          const t = this.heroBox(targetId);
          if (targetId !== fx.heroId) this.engine.beam({ x: s.x, y: s.y }, { x: t.x, y: t.y }, { kind: "compass", color: "#60a5fa", width: 7, life: 0.6 });
          this.engine.ring(t.x, t.y, { r0: t.w * 0.2, r1: t.w * 0.85, color: "#93c5fd", width: 5, life: 0.6 });
          this.setStatus(targetId, "shield", true);
        });
        return T(1000);
      }
      case "veil_untargetable": {
        this.callout(name, "#5eead4", "Untargetable");
        this.engine.burst(s.x, s.y, { count: 36, color: ["#0f172a", "#334155", "#5eead4"], shape: "smoke", speed: 110, size: 14, grow: 20, additive: false, life: 1.1, jitter: 20 });
        this.after(T(200), () => {
          this.setStatus(fx.heroId, "veil", true);
          fx.impacted = true;
        });
        return T(900);
      }
      case "veil_crit": {
        this.callout(name, "#ef4444", "Next strike is critical");
        this.heroCast(fx.heroId, T(700), "#ef4444");
        this.engine.burst(s.x, s.y - s.h * 0.15, { count: 18, color: ["#fecaca", "#ef4444", "#f97316"], shape: "star", speed: 140, size: 5, life: 0.8 });
        this.setStatus(fx.heroId, "crit", true);
        markImpacted(T(200));
        return T(900);
      }
      default: {
        this.callout("Ability", color);
        this.heroCast(fx.heroId, T(700), color);
        this.engine.burst(s.x, s.y, { count: 20, color: [color, "#ffffff"], speed: 150, life: 0.6 });
        markImpacted(T(200));
        return T(800);
      }
    }
  }

  private bossHeal(amount: number, after: number | undefined) {
    const bb = this.bossBox();
    this.anim(this.actors.bossAct, [
      { filter: "none" },
      { filter: "brightness(1.3) sepia(.5) hue-rotate(60deg) saturate(2)", offset: 0.4 },
      { filter: "none" },
    ], { duration: 900 });
    this.engine.emitter(1.1, 45, (en) => {
      en.burst(bb.x + bb.w * rnd(0.2, 0.75), bb.y + bb.h * rnd(0.4, 0.9), {
        count: 1, color: ["#5ee08a", "#86efac", "#14532d"], speed: 20, angle: -Math.PI / 2, spread: 0.3, gravity: -110, drag: 0.4, size: 5, life: 1.1,
      });
    });
    const p = this.chest();
    if (amount > 0) this.engine.text(p.x, p.y - 50, `+${amount}`, { color: "#5ee08a", size: 34, life: 1.5 });
    this.after(300, () => this.show(BOSS_ID, after));
  }

  private playBoss(fx: Extract<Fx, { kind: "boss" }>, T: (ms: number) => number): number {
    this.callout(fx.name, "#ef4444");
    this.setStatus(BOSS_ID, "charging", true);
    const bb = this.bossBox();
    const mouth = (i: number) => bb.pt(BOSS_MOUTHS[i].x, BOSS_MOUTHS[i].y);
    const groundY = bb.pt(0, 0.92).y;
    let impactAt = T(700);
    let total = T(1700);

    const impactAll = (stagger = 70) => {
      fx.impacted = true;
      const hits = fx.hits;
      if (hits.length === 0) {
        this.engine.shake(8, 0.4);
        return;
      }
      hits.forEach((h, i) => this.after(T(stagger) * i, () => this.hitHero(h.targetId, h.amount, h.after, h.evaded, h.blocked)));
    };
    const targetsPos = () => {
      const ids = fx.hits.length ? fx.hits.map((h) => h.targetId) : this.aliveHeroIds();
      return ids.map((id) => this.heroBox(id));
    };

    switch (fx.ability) {
      case "fire": {
        this.bossLunge(T(1300));
        this.after(T(320), () => {
          const ts = targetsPos();
          const m = mouth(0);
          const tx = ts.length ? ts.reduce((a, t) => a + t.x, 0) / ts.length : m.x - 400;
          const ty = ts.length ? ts.reduce((a, t) => a + t.y, 0) / ts.length : m.y + 100;
          const ang = Math.atan2(ty - m.y, tx - m.x);
          const dist = Math.hypot(tx - m.x, ty - m.y);
          this.engine.emitter(T(700) / 1000, 140, (en) => {
            const mm = mouth(0);
            en.burst(mm.x, mm.y, { count: 2, color: ["#fff7c2", "#fbbf24", "#f97316", "#ef4444"], speed: dist * 1.7, angle: ang, spread: 0.42, size: 7, grow: 16, drag: 1.2, life: 0.75 });
            en.burst(mm.x, mm.y, { count: 1, color: ["#3f3f46", "#18181b"], shape: "smoke", additive: false, speed: dist * 1.2, angle: ang, spread: 0.5, size: 8, grow: 26, drag: 1.4, life: 0.9 });
          });
          this.engine.flash("#f97316", 0.12, 0.6);
        });
        impactAt = T(720);
        this.after(impactAt, () => impactAll(60));
        break;
      }
      case "claw": {
        this.bossLunge(T(1000));
        impactAt = T(520);
        this.after(impactAt - T(80), () => {
          for (const t of targetsPos()) {
            for (let i = 0; i < 3; i++) {
              this.engine.slash(t.x + 40 + i * 14, t.y - 20 + i * 12, { radius: 70, start: -2.6, sweep: 1.9, color: i === 1 ? "#a855f7" : "#4c1d95", width: 9, life: 0.32, delay: i * 0.05 });
            }
          }
        });
        this.after(impactAt, () => impactAll(80));
        total = T(1400);
        break;
      }
      case "tail": {
        this.anim(this.actors.bossAct, [
          { transform: "none" },
          { transform: "rotate(-3deg) translateX(2%)", offset: 0.3 },
          { transform: "rotate(4deg) translateX(-5%)", offset: 0.6 },
          { transform: "none" },
        ], { duration: T(1100), easing: "ease-in-out" });
        const startX = bb.pt(0.55, 0).x;
        const sweepDur = T(600);
        this.after(T(380), () => {
          this.engine.emitter(sweepDur / 1000, 90, (en, prog) => {
            const x = startX - prog * (startX + 40);
            en.burst(x, groundY - rnd(0, 30), { count: 2, color: ["#a8a29e", "#78716c", "#fde68a"], shape: "smoke", additive: false, speed: 140, angle: -Math.PI * 0.75, spread: 0.9, size: 7, grow: 18, life: 0.7 });
            en.burst(x, groundY - 10, { count: 1, color: ["#fde68a", "#f97316"], shape: "spark", speed: 260, angle: -Math.PI / 2, spread: 1.4, life: 0.35 });
          });
          this.engine.shake(7, sweepDur / 1000);
        });
        // Each hit lands as the wave passes that hero.
        fx.impacted = false;
        this.after(T(380), () => {
          fx.impacted = true;
          if (!fx.hits.length) return;
          for (const h of fx.hits) {
            const hb = this.heroBox(h.targetId);
            const prog = Math.min(1, Math.max(0, (startX - hb.x) / (startX + 40)));
            this.after(prog * sweepDur, () => this.hitHero(h.targetId, h.amount, h.after, h.evaded, h.blocked));
          }
        });
        impactAt = T(380) + sweepDur;
        total = T(1600);
        break;
      }
      case "miasma": {
        this.bossRoar(T(900));
        this.after(T(250), () => {
          const ts = fx.hits.length ? fx.hits : this.aliveHeroIds().map((id) => ({ targetId: id }));
          ts.forEach((h, i) => {
            const t = this.heroBox(h.targetId);
            const m = mouth(i % 3);
            this.engine.projectile(m, { x: t.x, y: t.y }, { kind: "dark", color: "#7c3aed", dur: T(600) / 1000, size: 11, arc: 50 + i * 15, delay: (T(90) * i) / 1000,
              burst: { count: 26, color: ["#2e1065", "#4c1d95", "#7c3aed"], shape: "smoke", additive: false, speed: 90, size: 10, grow: 22, life: 1 } });
          });
        });
        impactAt = T(900);
        this.after(impactAt, () => impactAll(90));
        this.after(T(1150), () => {
          if (fx.healAmount && fx.healAmount > 0) this.bossHeal(fx.healAmount, fx.bossAfter);
        });
        total = T(1900);
        break;
      }
      case "stomp": {
        this.anim(this.actors.bossAct, [
          { transform: "none" },
          { transform: this.reducedMotion ? "none" : "translateY(-8%) scale(1.03)", offset: 0.45, easing: "ease-in" },
          { transform: "translateY(1%) scale(1.05, 0.95)", offset: 0.58 },
          { transform: "none" },
        ], { duration: T(1000), easing: "ease-out" });
        impactAt = T(580);
        this.after(impactAt, () => {
          const c = bb.pt(0.45, 0.92);
          this.engine.ring(c.x, groundY, { r1: this.layerRect().width * 0.75, color: "#fdba74", width: 10, squash: 0.22, life: 0.8 });
          this.engine.ring(c.x, groundY, { r1: this.layerRect().width * 0.5, color: "#f97316", width: 6, squash: 0.22, life: 0.7, delay: 0.08 });
          this.engine.burst(c.x, groundY, { count: 40, color: ["#78716c", "#a8a29e", "#57534e"], shape: "shard", additive: false, speed: 380, angle: -Math.PI / 2, spread: 2.4, gravity: 600, size: 4, life: 0.9, drag: 0.6 });
          this.engine.shake(20, 0.6);
          this.cb.bumpLightning();
          impactAll(60);
        });
        total = T(1500);
        break;
      }
      case "roar": {
        this.bossRoar(T(1100));
        this.cb.bumpLightning();
        this.after(T(200), () => {
          for (let i = 0; i < 4; i++) {
            const m = mouth(i % 3);
            this.engine.ring(m.x, m.y, { r0: 20, r1: 520, color: i % 2 ? "#fca5a5" : "#fde68a", width: 5, life: 0.9, delay: i * 0.12, squash: 0.85 });
          }
          this.engine.shake(12, 0.8);
          this.engine.flash("#7f1d1d", 0.15, 0.5);
        });
        impactAt = T(600);
        this.after(impactAt, () => impactAll(50));
        total = T(1500);
        break;
      }
      default: {
        this.bossLunge(T(1100));
        this.after(T(300), () => {
          const ts = targetsPos();
          ts.forEach((t, i) => {
            const m = mouth(i % 3);
            this.engine.projectile(m, { x: t.x, y: t.y }, { kind: "dark", color: "#ef4444", dur: T(450) / 1000, size: 9, arc: 40, delay: (T(70) * i) / 1000, burst: { count: 20, color: ["#fca5a5", "#ef4444"], speed: 200 } });
          });
        });
        impactAt = T(780);
        this.after(impactAt, () => impactAll(70));
        break;
      }
    }

    this.after(total, () => {
      this.setStatus(BOSS_ID, "charging", false);
      // Defensive stances resolve once the boss has struck.
      this.clearStatusEverywhere(["defend", "shield", "veil"]);
    });
    return total + T(150);
  }

  private playDeath(): number {
    this.setBossState("dying");
    this.setStatus(BOSS_ID, "charging", false);
    this.clearStatusEverywhere(["defend", "shield", "veil", "crit"]);
    const bb = this.bossBox();
    const D = this.reducedMotion ? 1300 : 2000;
    this.cb.bumpLightning();
    this.callout("The Wyrm Falters", "#f3d27a");
    this.engine.shake(10, D / 1000);
    const frames: Keyframe[] = this.reducedMotion
      ? [{ opacity: 1, filter: "none" }, { opacity: 0, filter: "brightness(3)" }]
      : [
          { transform: "none", filter: "none", opacity: 1 },
          { transform: "translateX(-1%) rotate(-1deg)", filter: "brightness(1.6)", offset: 0.1 },
          { transform: "translateX(1%) rotate(1deg)", filter: "brightness(2.2) saturate(.5)", offset: 0.2 },
          { transform: "translateX(-1%) rotate(-1.5deg)", filter: "brightness(1.4)", offset: 0.3 },
          { transform: "translateX(1.2%) rotate(1.5deg)", filter: "brightness(2.8) saturate(.2)", offset: 0.42 },
          { transform: "translateY(3%) rotate(-2deg) scale(.98)", filter: "brightness(3) sepia(1) hue-rotate(-20deg)", opacity: 0.95, offset: 0.6 },
          { transform: "translateY(14%) rotate(5deg) scale(.92, .86)", filter: "brightness(4) sepia(1) hue-rotate(-25deg) blur(3px)", opacity: 0, offset: 1 },
        ];
    this.deathAnim?.cancel();
    this.deathAnim = this.actors.bossAct?.animate(frames, { duration: D, easing: "ease-in", fill: "forwards" }) ?? null;

    // Dissolve into embers
    this.engine.emitter(D / 1000, 110, (en, prog) => {
      const x = bb.x + bb.w * rnd(0.15, 0.85);
      const y = bb.y + bb.h * rnd(0.1 + prog * 0.4, 0.95);
      en.burst(x, y, { count: 1, color: ["#f97316", "#fbbf24", "#ef4444", "#60a5fa", "#1e3a8a"], speed: 60, angle: -Math.PI / 2, spread: 1.2, gravity: -140, drag: 0.6, size: rnd(2, 5), life: 1.4 });
    });
    for (let i = 0; i < 5; i++) {
      this.after(D * (0.15 + i * 0.15), () => {
        const p = bb.pt(rnd(0.25, 0.7), rnd(0.2, 0.7));
        this.engine.burst(p.x, p.y, { count: 30, color: ["#fff7d6", "#fbbf24", "#f97316"], speed: 300, life: 0.6, shape: "spark" });
        this.engine.flash("#fff7d6", 0.12, 0.15);
      });
    }
    this.after(D * 0.92, () => {
      const p = this.chest();
      this.engine.flash("#ffffff", 0.7, 0.6);
      this.engine.ring(p.x, p.y, { r1: this.layerRect().width * 0.7, color: "#f3d27a", width: 12, life: 0.9 });
      this.engine.burst(p.x, p.y, { count: 120, color: ["#fff3c4", "#f3d27a", "#f97316"], speed: 600, life: 1.1, size: 4 });
      this.hitStop(140);
    });
    this.after(D, () => {
      this.setBossState("dead");
      // Gold victory particles raining down
      const w = this.layerRect().width;
      this.engine.emitter(4, 40, (en) => {
        en.burst(rnd(0, w), -10, { count: 1, color: ["#fff3c4", "#f3d27a", "#d4a24c"], shape: "star", speed: 40, angle: Math.PI / 2, spread: 0.6, gravity: 70, drag: 0.3, size: rnd(3, 6), life: 3.2, additive: true });
      });
    });
    return D + 200;
  }

  private playDefeat(): number {
    this.setStatus(BOSS_ID, "charging", true);
    this.bossRoar(1400);
    this.cb.bumpLightning();
    const bb = this.bossBox();
    for (let i = 0; i < 4; i++) {
      const m = bb.pt(BOSS_MOUTHS[i % 3].x, BOSS_MOUTHS[i % 3].y);
      this.engine.ring(m.x, m.y, { r0: 20, r1: 700, color: "#c0262d", width: 6, life: 1.1, delay: i * 0.15, squash: 0.85 });
    }
    this.engine.shake(14, 1.2);
    this.engine.flash("#7f1d1d", 0.3, 1.2);
    this.after(1500, () => this.setStatus(BOSS_ID, "charging", false));
    return 1500;
  }
}
