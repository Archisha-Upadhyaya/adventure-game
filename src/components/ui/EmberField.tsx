import type { CSSProperties } from "react";

/** Deterministic PRNG so server and client render identical particles (no hydration mismatch). */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Drifting ember particles rising from the bottom of the parent (uses the
 * global `ember-rise` keyframes). Parent must be `relative` + `overflow-hidden`.
 */
export function EmberField({
  count = 28,
  seed = 7,
  colors = ["#f3d27a", "#f0642d", "#ffb36b"],
  className = "",
}: {
  count?: number;
  seed?: number;
  colors?: string[];
  className?: string;
}) {
  const rnd = mulberry32(seed);
  const embers = Array.from({ length: count }, (_, i) => {
    const size = 1.5 + rnd() * 3.5;
    const color = colors[Math.floor(rnd() * colors.length)];
    return {
      i,
      left: rnd() * 100,
      size,
      color,
      duration: 7 + rnd() * 10,
      delay: -rnd() * 16,
      drift: (rnd() - 0.5) * 160,
      blur: rnd() < 0.3 ? 1.5 : 0,
    };
  });
  return (
    <div className={`ember-field pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden>
      {embers.map((e) => (
        <span
          key={e.i}
          className="absolute rounded-full"
          style={
            {
              left: `${e.left}%`,
              bottom: "-12px",
              width: e.size,
              height: e.size,
              background: e.color,
              boxShadow: `0 0 ${e.size * 3}px ${e.color}, 0 0 ${e.size * 6}px ${e.color}66`,
              filter: e.blur ? `blur(${e.blur}px)` : undefined,
              animation: `ember-rise ${e.duration}s linear ${e.delay}s infinite`,
              "--drift": `${e.drift}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Twinkling star field (deterministic). */
export function StarField({ count = 70, seed = 3, className = "" }: { count?: number; seed?: number; className?: string }) {
  const rnd = mulberry32(seed);
  const stars = Array.from({ length: count }, (_, i) => ({
    i,
    left: rnd() * 100,
    top: rnd() * 100,
    size: rnd() < 0.85 ? 1 + rnd() * 1.2 : 2 + rnd() * 1.5,
    delay: -rnd() * 4,
    dur: 2.5 + rnd() * 3,
  }));
  return (
    <div className={`pointer-events-none absolute inset-0 ${className}`} aria-hidden>
      {stars.map((s) => (
        <span
          key={s.i}
          className="animate-twinkle absolute rounded-full bg-[#fff6dc]"
          style={{
            left: `${s.left}%`,
            top: `${s.top}%`,
            width: s.size,
            height: s.size,
            boxShadow: s.size > 2 ? "0 0 6px #fff6dc" : undefined,
            animationDelay: `${s.delay}s`,
            animationDuration: `${s.dur}s`,
          }}
        />
      ))}
    </div>
  );
}
