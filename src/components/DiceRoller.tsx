"use client";

import { useEffect, useRef, useState } from "react";

const PIP_LAYOUT: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

function DieFace({ value, size = 96 }: { value: number; size?: number }) {
  const pips = PIP_LAYOUT[value] || PIP_LAYOUT[1];
  const cell = size / 3;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <rect
        x="2"
        y="2"
        width={size - 4}
        height={size - 4}
        rx={size * 0.16}
        fill="#fafaf9"
        stroke="#d6d3d1"
        strokeWidth="2"
      />
      {pips.map(([r, c], i) => (
        <circle
          key={i}
          cx={c * cell + cell / 2}
          cy={r * cell + cell / 2}
          r={size * 0.07}
          fill="#7f1d1d"
        />
      ))}
    </svg>
  );
}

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
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Tumble faces while waiting for the server result.
  useEffect(() => {
    if (rolling) {
      intervalRef.current = setInterval(() => {
        setFace((f) => ((f + Math.floor(Math.random() * 5)) % 6) + 1);
      }, 90);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [rolling]);

  // When the authoritative result lands, keep the die tumbling ~1s longer for
  // suspense, then settle on the result.
  useEffect(() => {
    if (result == null) return;
    const t = setTimeout(() => {
      if (intervalRef.current) clearInterval(intervalRef.current);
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

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-zinc-950/95 text-zinc-100 p-8">
      <h1 className="text-3xl font-bold mb-2 text-amber-400">
        {playerName ? `${playerName}, roll for your start` : "Roll for your start"}
      </h1>
      <p className="text-zinc-400 mb-8 text-center max-w-sm">
        {!revealed
          ? "Click the die to roll. Fate decides where your journey in the Schattenreich begins."
          : `${playerName ?? "You"} rolled a ${result}!`}
      </p>

      <button
        onClick={handleClick}
        disabled={clicked || result != null}
        className={`transition-transform ${
          rolling ? "animate-[spin_0.6s_linear_infinite]" : "hover:scale-105"
        } ${result == null && !clicked ? "cursor-pointer drop-shadow-[0_0_20px_rgba(251,191,36,0.4)]" : "cursor-default"}`}
        aria-label="Roll the die"
      >
        <DieFace value={face} size={120} />
      </button>

      {revealed && regionName && (
        <div className="mt-8 text-center animate-[fadeIn_0.4s_ease]">
          <p className="text-zinc-400 text-sm">Your journey begins at</p>
          <p className="text-2xl font-bold text-amber-300">{regionName}</p>
          <p className="text-zinc-500 text-sm mt-4">Entering the realm…</p>
        </div>
      )}

      {result == null && !clicked && (
        <p className="mt-8 text-zinc-600 text-sm animate-pulse">▲ Click the die ▲</p>
      )}
    </div>
  );
}
