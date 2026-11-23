"use client";

import { useEffect } from "react";
import { playChime } from "./blip";

/** Gilded card that flips in to reveal a quest reward. */
export function RewardCard({ label, questTitle }: { label: string; questTitle: string }) {
  useEffect(() => {
    playChime();
  }, []);
  return (
    <div className="dlg-reward flex justify-center py-1">
      <div className="dlg-reward-card relative w-full max-w-[320px] rounded-xl">
        <div className="dlg-reward-face relative rounded-xl p-[3px] bg-[linear-gradient(160deg,#f3d27a,#8a5a1c_35%,#d4a24c_60%,#5a3a10)] shadow-[0_14px_40px_-10px_rgba(0,0,0,0.95),0_0_30px_-8px_rgba(243,210,122,0.45)]">
          <div className="relative overflow-hidden rounded-[10px] bg-[radial-gradient(circle_at_50%_0%,#2a1c0c,#0a0705_75%)] px-5 py-4 text-center">
            <svg viewBox="0 0 48 48" className="mx-auto mb-1 h-9 w-9 text-gold-bright" aria-hidden>
              <path d="M24 4 L29 18 L44 18 L32 27 L36 42 L24 33 L12 42 L16 27 L4 18 L19 18 Z" fill="currentColor" fillOpacity={0.18} stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
              <circle cx={24} cy={23} r={4} fill="currentColor" />
            </svg>
            <div className="font-display text-[10px] uppercase tracking-[0.3em] text-parchment-dim">Reward claimed</div>
            <div className="font-display text-gilded mt-1 text-xl leading-tight">{label}</div>
            <div className="rune-divider my-2" />
            <div className="text-[13px] italic text-parchment-dim">{questTitle}</div>
            <div className="dlg-reward-shine" />
          </div>
        </div>
        <div className="dlg-reward-face dlg-reward-back rounded-xl bg-[repeating-linear-gradient(45deg,#3a2408_0_6px,#24160a_6px_12px)] border-2 border-gold/70" />
      </div>
    </div>
  );
}
