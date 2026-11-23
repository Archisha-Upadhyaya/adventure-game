"use client";

import { useState } from "react";
import { BOSS_ASPECT, BOSS_NAME, BOSS_SPRITE, BOSS_SPRITE_FALLBACK } from "./constants";

function BossSilhouette() {
  const [fallback, setFallback] = useState(false);
  const [missing, setMissing] = useState(false);
  if (missing) return null;
  return (
    <div className="relative" style={{ height: "min(46vh, 34vw)", aspectRatio: `${BOSS_ASPECT}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={fallback ? BOSS_SPRITE_FALLBACK : BOSS_SPRITE}
        alt=""
        draggable={false}
        className={`bt-silhouette absolute inset-0 h-full w-full ${fallback ? "bt-pixel" : ""}`}
        onError={() => (fallback ? setMissing(true) : setFallback(true))}
      />
      <div className="bt-eye-wash" />
    </div>
  );
}

export function VotingScreen({ votes, disabled, onAccept, onLeave }: { votes: { votes: number; total: number }; disabled: boolean; onAccept: () => void; onLeave: () => void }) {
  const total = Math.max(votes.total, 0);
  return (
    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 overflow-y-auto bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,.2),rgba(0,0,0,.85))] p-4 text-center">
      <BossSilhouette />
      <div className="bt-title-in">
        <div className="font-display text-[11px] tracking-[0.5em] text-red-400/80">THE FINAL BATTLE</div>
        <h2 className="font-display mt-1 text-4xl uppercase tracking-[0.12em] sm:text-6xl" style={{ color: "#e7d3a1", textShadow: "0 0 30px rgba(220,38,38,.6), 0 3px 0 #000" }}>
          The Wyrm Awakens
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm italic text-parchment-dim">
          Deep beneath the ash, {BOSS_NAME} stirs. Three heads rise from the dark. Will you stand together?
        </p>
      </div>

      <div className="flex flex-col items-center gap-2">
        <div className="flex gap-2">
          {Array.from({ length: Math.max(total, 1) }).map((_, i) => {
            const on = i < votes.votes;
            return (
              <span
                key={i}
                className="h-3.5 w-3.5 rotate-45 border transition-all duration-500"
                style={{
                  borderColor: on ? "#f3d27a" : "rgba(243,210,122,.35)",
                  background: on ? "radial-gradient(circle,#fff3c4,#d4a24c)" : "rgba(0,0,0,.5)",
                  boxShadow: on ? "0 0 12px rgba(243,210,122,.8)" : "none",
                }}
              />
            );
          })}
        </div>
        <span className="font-display text-xs tracking-[0.2em] text-parchment-dim">
          {votes.votes}/{votes.total} HEROES READY
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={onAccept} disabled={disabled} className="btn-rune px-7 py-3 text-sm">
          Accept Battle
        </button>
        <button type="button" onClick={onLeave} className="btn-ghost font-display px-6 py-3 text-xs uppercase tracking-[0.18em]">
          Leave
        </button>
      </div>
    </div>
  );
}

export function FinishedOverlay({ victory, revealed }: { victory: boolean; revealed: boolean }) {
  if (victory && !revealed) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center p-4 text-center">
      {victory ? (
        <div className="bt-banner flex flex-col items-center">
          <div className="font-display text-[11px] tracking-[0.6em] text-gold-bright/80">VICTORY</div>
          <div className="my-2 h-px w-[min(520px,80vw)] bg-[linear-gradient(90deg,transparent,#f3d27a,transparent)]" />
          <h2 className="font-display text-gilded text-4xl uppercase tracking-[0.12em] sm:text-6xl">The Wyrm Is Slain</h2>
          <p className="mt-2 text-sm italic text-parchment drop-shadow-[0_1px_3px_#000]">Songs will be sung of this day.</p>
          <div className="my-2 h-px w-[min(520px,80vw)] bg-[linear-gradient(90deg,transparent,#f3d27a,transparent)]" />
        </div>
      ) : (
        <div className="bt-fade-in-late flex flex-col items-center">
          <div className="font-display text-[11px] tracking-[0.6em] text-red-400/70">DEFEAT</div>
          <h2 className="font-display bt-blood mt-2 text-4xl uppercase tracking-[0.12em] sm:text-6xl">The Realm Falls</h2>
          <p className="mt-2 text-sm italic text-parchment-dim drop-shadow-[0_1px_3px_#000]">The last light gutters out beneath the wyrm&apos;s shadow.</p>
        </div>
      )}
    </div>
  );
}
