"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { FantasyVista } from "@/components/ui/FantasyVista";
import { IconGlyph } from "@/components/ui/IconGlyph";

const PIP_LAYOUT: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

/** Cube orientation (deg) that brings each face to the front. */
const FACE_ROT: Record<number, { x: number; y: number }> = {
  1: { x: 0, y: 0 },
  6: { x: 0, y: 180 },
  3: { x: 0, y: -90 },
  4: { x: 0, y: 90 },
  2: { x: -90, y: 0 },
  5: { x: 90, y: 0 },
};

/** Where each face sits on the cube. Opposite faces sum to 7. */
const FACE_POS: { value: number; t: string }[] = [
  { value: 1, t: "rotateY(0deg)" },
  { value: 6, t: "rotateY(180deg)" },
  { value: 3, t: "rotateY(90deg)" },
  { value: 4, t: "rotateY(-90deg)" },
  { value: 2, t: "rotateX(90deg)" },
  { value: 5, t: "rotateX(-90deg)" },
];

function DieFace3D({ value, size, glow }: { value: number; size: number; glow: boolean }) {
  const pips = PIP_LAYOUT[value];
  const cell = size / 3;
  return (
    <div
      className="absolute inset-0 rounded-[18%]"
      style={{
        transform: `${FACE_POS.find((f) => f.value === value)!.t} translateZ(${size / 2}px)`,
        background: "radial-gradient(120% 120% at 30% 25%, #e2d4b0 0%, #c4ad80 45%, #8f7650 100%)",
        boxShadow: `inset 0 0 0 2px #6b4413, inset 0 0 0 4px #d8c49a, inset 0 0 ${size * 0.18}px rgba(110,70,25,0.55)${
          glow ? ", 0 0 26px rgba(240,161,74,0.45)" : ""
        }`,
        backfaceVisibility: "hidden",
      }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0">
        {/* corner filigree */}
        {[
          [10, 10, 1, 1],
          [size - 10, 10, -1, 1],
          [10, size - 10, 1, -1],
          [size - 10, size - 10, -1, -1],
        ].map(([x, y, sx, sy], i) => (
          <path
            key={i}
            d={`M${x} ${y + sy * 12} Q${x} ${y} ${x + sx * 12} ${y}`}
            stroke="#a07a3a"
            strokeWidth="1.5"
            fill="none"
            opacity="0.7"
          />
        ))}
        {pips.map(([r, c], i) =>
          value === 1 ? (
            <g key={i}>
              <circle cx={size / 2} cy={size / 2} r={size * 0.14} fill="#7a1016" />
              <circle cx={size / 2} cy={size / 2} r={size * 0.14} fill="url(#pip-gem)" />
              <path
                d={`M${size / 2} ${size / 2 - size * 0.22} L${size / 2 + size * 0.05} ${size / 2} L${size / 2} ${size / 2 + size * 0.22} L${size / 2 - size * 0.05} ${size / 2} Z`}
                fill="#f3d27a"
                opacity="0.6"
              />
            </g>
          ) : (
            <circle
              key={i}
              cx={c * cell + cell / 2}
              cy={r * cell + cell / 2}
              r={size * 0.075}
              fill="url(#pip-gem)"
              stroke="#4a0a0e"
              strokeWidth="1"
            />
          )
        )}
        <defs>
          <radialGradient id="pip-gem" cx="35%" cy="30%" r="70%">
            <stop offset="0" stopColor="#ff8a8a" />
            <stop offset="0.45" stopColor="#c0262d" />
            <stop offset="1" stopColor="#4a0a0e" />
          </radialGradient>
        </defs>
      </svg>
    </div>
  );
}

const easeOutBack = (t: number) => {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/**
 * Starting-position dice roller. The player clicks the die to roll; we animate a
 * tumble and then settle on the authoritative result from the server (`result`).
 */
export function DiceRoller({
  result,
  regionName,
  onRoll,
  playerName,
}: {
  result: number | null;
  regionName: string | null;
  onRoll: () => void;
  // In local hotseat mode, names whose turn it is to roll.
  playerName?: string;
}) {
  const [face, setFace] = useState(1);
  const [rolling, setRolling] = useState(false);
  const [clicked, setClicked] = useState(false);
  const [revealed, setRevealed] = useState(false);

  // 3D orientation is driven imperatively for a smooth tumble -> settle.
  const cubeRef = useRef<HTMLDivElement>(null);
  const angle = useRef({ x: -22, y: 32, z: 0 });
  const rafRef = useRef<number | null>(null);
  const reduced = useRef(false);

  const apply = () => {
    const a = angle.current;
    if (cubeRef.current) cubeRef.current.style.transform = `rotateX(${a.x}deg) rotateY(${a.y}deg) rotateZ(${a.z}deg)`;
  };

  useEffect(() => {
    reduced.current = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    apply();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Idle bob / tumble while waiting for the server result.
  useEffect(() => {
    if (!rolling) return;
    let last = performance.now();
    const spin = (now: number) => {
      const dt = Math.min(48, now - last) / 1000;
      last = now;
      if (!reduced.current) {
        angle.current.x += 620 * dt;
        angle.current.y += 860 * dt;
        angle.current.z += 140 * dt;
        apply();
      }
      rafRef.current = requestAnimationFrame(spin);
    };
    rafRef.current = requestAnimationFrame(spin);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [rolling]);

  // Settle animation onto the revealed face.
  useEffect(() => {
    if (!revealed) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const target = FACE_ROT[face] ?? FACE_ROT[1];
    const from = { ...angle.current };
    const nextTurn = (cur: number, t: number) => {
      let v = t;
      while (v < cur + 360) v += 360;
      return v;
    };
    const to = { x: nextTurn(from.x, target.x), y: nextTurn(from.y, target.y), z: Math.round(from.z / 360 + 1) * 360 };
    if (reduced.current) {
      angle.current = to;
      apply();
      return;
    }
    const start = performance.now();
    const dur = 900;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const e = easeOutBack(t);
      angle.current = {
        x: from.x + (to.x - from.x) * e,
        y: from.y + (to.y - from.y) * e,
        z: from.z + (to.z - from.z) * e,
      };
      apply();
      if (t < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed, face]);

  // When the authoritative result lands, keep the die tumbling ~1s longer for
  // suspense, then settle on the result.
  useEffect(() => {
    if (result == null) return;
    const t = setTimeout(() => {
      setRolling(false);
      setFace(result);
      setRevealed(true);
    }, 1000);
    return () => clearTimeout(t);
  }, [result]);

  // Safety: if the server never answers (dropped socket / rejected roll), don't tumble
  // forever — stop after 7s and let the player click to try again.
  useEffect(() => {
    if (!rolling || result != null) return;
    const t = setTimeout(() => {
      setRolling(false);
      setClicked(false);
    }, 7000);
    return () => clearTimeout(t);
  }, [rolling, result]);

  const handleClick = () => {
    if (clicked || result != null) return;
    setClicked(true);
    setRolling(true);
    onRoll();
  };

  const size = 120;
  const crit = revealed && result === 6;
  const fumble = revealed && result === 1;
  const idle = result == null && !clicked;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-ink p-6 text-parchment">
      <FantasyVista dim={0.6} />

      <div className="relative z-10 flex flex-col items-center text-center animate-fade-up">
        <p className="font-display text-[0.65rem] uppercase tracking-[0.4em] text-gold/80">The Fates Decide</p>
        <h1 className="mt-2 font-display text-3xl font-bold text-gilded sm:text-4xl">
          {playerName ? `${playerName}, roll for your start` : "Roll for your start"}
        </h1>
        <p className="mt-3 max-w-sm italic text-parchment-dim">
          {!revealed
            ? "Click the die to roll. Fate decides where your journey in the Schattenreich begins."
            : `${playerName ?? "You"} rolled a ${result}!`}
        </p>

        {/* stage */}
        <div className="relative mt-10 flex h-56 w-56 items-center justify-center">
          {/* summoning circle */}
          <svg viewBox="0 0 200 200" className={`absolute inset-0 h-full w-full ${rolling ? "animate-spin-slow" : ""}`} style={rolling ? { animationDuration: "4s" } : undefined}>
            <circle cx="100" cy="100" r="92" fill="none" stroke="#d4a24c" strokeOpacity="0.35" strokeWidth="1" />
            <circle cx="100" cy="100" r="80" fill="none" stroke="#d4a24c" strokeOpacity="0.25" strokeDasharray="3 6" />
            <polygon points="100,22 168,140 32,140" fill="none" stroke="#d4a24c" strokeOpacity="0.25" />
            <polygon points="100,178 32,60 168,60" fill="none" stroke="#d4a24c" strokeOpacity="0.25" />
          </svg>
          <div
            className={`absolute h-40 w-40 rounded-full blur-2xl transition-all duration-700 ${idle ? "animate-glow-pulse" : ""}`}
            style={{
              background: crit
                ? "radial-gradient(circle, rgba(240,161,74,0.5), transparent 70%)"
                : fumble
                ? "radial-gradient(circle, rgba(192,38,45,0.7), transparent 70%)"
                : revealed
                ? "radial-gradient(circle, rgba(240,161,74,0.28), transparent 70%)"
                : "radial-gradient(circle, rgba(240,100,45,0.18), transparent 70%)",
            }}
          />
          {(crit || fumble) && (
            <>
              <span
                className="absolute h-40 w-40 rounded-full border-2"
                style={{ borderColor: crit ? "#f3d27a" : "#c0262d", animation: "crit-burst 1s ease-out 0.85s both" }}
              />
              <span
                className="absolute h-40 w-40 rounded-full border"
                style={{ borderColor: crit ? "#fff1bf" : "#ff6b6b", animation: "crit-burst 1.2s ease-out 1s both" }}
              />
            </>
          )}
          {/* floor shadow */}
          <div className="absolute bottom-6 h-4 w-28 rounded-[50%] bg-black/70 blur-md" />

          <button
            onClick={handleClick}
            disabled={clicked || result != null}
            className={`relative ${idle ? "cursor-pointer animate-float-slow" : "cursor-default"}`}
            style={{ width: size, height: size, perspective: 700 }}
            aria-label="Roll the die"
          >
            <div
              ref={cubeRef}
              className="absolute inset-0"
              style={{ transformStyle: "preserve-3d" } as CSSProperties}
            >
              {FACE_POS.map((f) => (
                <DieFace3D key={f.value} value={f.value} size={size} glow={revealed && f.value === face} />
              ))}
            </div>
          </button>
        </div>

        {revealed && (crit || fumble) && (
          <p
            className="mt-2 font-display text-sm font-bold uppercase tracking-[0.3em] animate-fade-up"
            style={{ color: crit ? "#f3d27a" : "#ff6b6b", animationDelay: "0.9s", textShadow: `0 0 12px ${crit ? "#f3d27a" : "#c0262d"}` }}
          >
            {crit ? "Fortune smiles!" : "An ill omen..."}
          </p>
        )}

        {revealed && regionName && (
          <div className="panel-ornate mt-6 px-8 py-4 text-center animate-fade-up" style={{ animationDelay: "0.6s" }}>
            <p className="text-sm italic text-parchment-dim">Your journey begins at</p>
            <p className="mt-1 flex items-center justify-center gap-2 font-display text-2xl font-bold text-gold-bright">
              <IconGlyph name="pin" className="h-5 w-5" />
              {regionName}
            </p>
            <p className="mt-2 text-xs uppercase tracking-[0.2em] text-parchment-dim/70">Entering the realm…</p>
          </div>
        )}

        {idle && (
          <p className="mt-8 flex items-center gap-2 font-display text-xs uppercase tracking-[0.3em] text-gold/80 animate-glow-pulse">
            <IconGlyph name="chevronRight" className="h-3 w-3 -rotate-90" /> Click the die
            <IconGlyph name="chevronRight" className="h-3 w-3 -rotate-90" />
          </p>
        )}
      </div>
    </div>
  );
}
