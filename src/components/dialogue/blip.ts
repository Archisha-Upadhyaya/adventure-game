/**
 * Tiny WebAudio "voice blip" for the typewriter effect.
 * Very quiet, mutable (persisted per browser), silent under reduced motion.
 */

const MUTE_KEY = "schattenreich:dialogue-muted";

let ctx: AudioContext | null = null;
let muted: boolean | null = null;
const listeners = new Set<(m: boolean) => void>();

function readMuted(): boolean {
  if (muted !== null) return muted;
  try {
    muted = typeof window !== "undefined" && window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    muted = false;
  }
  return muted;
}

export function isBlipMuted(): boolean {
  return readMuted();
}

export function setBlipMuted(next: boolean) {
  muted = next;
  try {
    window.localStorage.setItem(MUTE_KEY, next ? "1" : "0");
  } catch {
    /* storage unavailable */
  }
  listeners.forEach((l) => l(next));
}

export function subscribeBlipMuted(fn: (m: boolean) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

/** Play one soft blip at roughly `pitch` Hz. */
export function playBlip(pitch: number) {
  if (readMuted() || prefersReducedMotion()) return;
  const ac = getCtx();
  if (!ac || ac.state !== "running") return;
  try {
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(pitch * (0.92 + Math.random() * 0.16), t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.022, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  } catch {
    /* ignore */
  }
}

/** A soft two-note chime for reveals (reward card etc). */
export function playChime() {
  if (readMuted() || prefersReducedMotion()) return;
  const ac = getCtx();
  if (!ac || ac.state !== "running") return;
  try {
    const t = ac.currentTime;
    [660, 990].forEach((f, i) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, t + i * 0.12);
      gain.gain.setValueAtTime(0.0001, t + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.03, t + i * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 0.6);
      osc.connect(gain).connect(ac.destination);
      osc.start(t + i * 0.12);
      osc.stop(t + i * 0.12 + 0.65);
    });
  } catch {
    /* ignore */
  }
}
