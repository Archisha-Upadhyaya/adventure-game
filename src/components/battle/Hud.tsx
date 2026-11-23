"use client";

import { useEffect, useRef, useState } from "react";
import type { Player } from "@/types/game";
import type { BattleLogEntry } from "./types";
import type { CalloutState } from "./director";
import { BOSS_NAME, BOSS_TITLE, heroSprite, heroSpriteFallback, roleColor } from "./constants";

// ─── Boss HP bar ────────────────────────────────────────────────────────────
export function BossHpBar({ hp, maxHp }: { hp: number; maxHp: number }) {
  const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
  // Delayed "damage taken" trail: holds the old value briefly, then drains.
  const [trail, setTrail] = useState(ratio);
  const [healed, setHealed] = useState(false);
  const prev = useRef(ratio);
  useEffect(() => {
    const before = prev.current;
    prev.current = ratio;
    if (ratio >= before) {
      setTrail(ratio);
      if (ratio > before) {
        setHealed(true);
        const t = window.setTimeout(() => setHealed(false), 900);
        return () => window.clearTimeout(t);
      }
      return;
    }
    // CSS transition-delay on the trail does the "hold then drain"
    const raf = requestAnimationFrame(() => setTrail(ratio));
    return () => cancelAnimationFrame(raf);
  }, [ratio]);
  const enraged = ratio <= 0.25 && ratio > 0;

  return (
    <div className="w-[min(680px,calc(100vw-2rem))] select-none">
      <div className="mb-1 flex items-end justify-between px-3">
        <div className="flex flex-col leading-none">
          <span className={`font-display text-base tracking-[0.2em] sm:text-lg ${enraged ? "text-red-400" : "text-gilded"}`}>{BOSS_NAME}</span>
          <span className="mt-0.5 text-[11px] italic text-parchment-dim/80">{enraged ? "Enraged — its fury burns the air" : BOSS_TITLE}</span>
        </div>
        <span className="font-display text-sm tabular-nums text-red-300 drop-shadow-[0_0_6px_rgba(239,68,68,.6)]">
          {Math.max(0, hp)} <span className="text-parchment-dim/60">/ {maxHp}</span>
        </span>
      </div>
      <div className="bt-bar-frame h-[22px]">
        <div className="bt-bar-track">
          <div className="bt-bar-trail" style={{ width: `${Math.max(trail, ratio) * 100}%` }} />
          <div className={`bt-bar-fill is-boss ${enraged ? "is-enraged" : ""}`} style={{ width: `${ratio * 100}%`, boxShadow: healed ? "0 0 14px #5ee08a" : undefined }} />
          {[0.25, 0.5, 0.75].map((m) => (
            <div key={m} className="absolute inset-y-0 w-px bg-black/60" style={{ left: `${m * 100}%` }} />
          ))}
          <div className="bt-bar-shine" />
        </div>
      </div>
    </div>
  );
}

// ─── Turn-order ribbon ──────────────────────────────────────────────────────
export function TurnRibbon({ heroes, order, current, hpOf }: { heroes: Player[]; order: string[]; current: string | null; hpOf: (h: Player) => number }) {
  const list = (order.length ? order : heroes.map((h) => h.id)).map((id) => heroes.find((h) => h.id === id)).filter((h): h is Player => !!h);
  if (!list.length) return null;
  return (
    <div className="flex items-center gap-2 rounded-full border border-gold/30 bg-black/55 px-3 py-1.5 backdrop-blur-sm">
      <span className="font-display mr-1 hidden text-[9px] tracking-[0.25em] text-parchment-dim sm:inline">ORDER</span>
      {list.map((h, i) => {
        const active = h.id === current;
        const dead = hpOf(h) <= 0;
        const color = roleColor(h.role);
        return (
          <div key={h.id} className="flex items-center gap-2">
            {i > 0 && <span className="text-[10px] text-gold/50">›</span>}
            <div
              title={h.username}
              className={`bt-ribbon-portrait relative h-8 w-8 overflow-hidden rounded-full border-2 bg-[#0b0710] ${active ? "is-active" : ""}`}
              style={{ borderColor: color, opacity: dead ? 0.35 : 1, filter: dead ? "grayscale(1)" : undefined }}
            >
              <Portrait role={h.role} name={h.username} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Head-and-shoulders crop of a hero sprite (SVG first, PNG fallback). */
export function Portrait({ role, name }: { role: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  const [gone, setGone] = useState(false);
  const src = failed ? heroSpriteFallback(role) : heroSprite(role);
  if (!src || gone) {
    return <span className="font-display grid h-full w-full place-items-center text-xs text-parchment">{name.slice(0, 1).toUpperCase()}</span>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      draggable={false}
      className={`absolute left-1/2 top-0 max-w-none -translate-x-1/2 ${failed ? "bt-pixel w-[150%]" : "w-[230%]"}`}
      style={{ top: failed ? "-4%" : "-6%" }}
      onError={() => (failed ? setGone(true) : setFailed(true))}
    />
  );
}

// ─── Callout banner ─────────────────────────────────────────────────────────
export function Callout({ callout }: { callout: CalloutState | null }) {
  if (!callout) return null;
  return (
    <div key={callout.id} className="pointer-events-none absolute inset-x-0 top-[30%] z-40 flex flex-col items-center">
      <div className="bt-callout-line h-px w-[min(520px,80vw)]" style={{ background: `linear-gradient(90deg, transparent, ${callout.color}, transparent)` }} />
      <div
        className="bt-callout font-display px-6 py-1 text-center text-3xl uppercase sm:text-5xl"
        style={{ color: callout.color, textShadow: `0 0 24px ${callout.color}, 0 0 4px #000, 0 3px 0 #000` }}
      >
        {callout.title}
      </div>
      {callout.subtitle && (
        <div className="bt-callout text-sm italic text-parchment drop-shadow-[0_1px_3px_#000] sm:text-base">{callout.subtitle}</div>
      )}
      <div className="bt-callout-line mt-1 h-px w-[min(520px,80vw)]" style={{ background: `linear-gradient(90deg, transparent, ${callout.color}, transparent)` }} />
    </div>
  );
}

// ─── Illuminated log scroll ─────────────────────────────────────────────────
const entryStyle: Record<BattleLogEntry["type"], { color: string; icon: string }> = {
  damage: { color: "#8f1d1d", icon: "sword" },
  heal: { color: "#166534", icon: "heart" },
  item: { color: "#8a5a1c", icon: "flask" },
  ability: { color: "#5b21b6", icon: "star" },
  boss: { color: "#7f1d1d", icon: "skull" },
  system: { color: "#57472e", icon: "rune" },
};

function LogIcon({ kind, color }: { kind: string; color: string }) {
  const common = { width: 12, height: 12, viewBox: "0 0 12 12", fill: "none", stroke: color, strokeWidth: 1.4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (kind) {
    case "sword":
      return <svg {...common}><path d="M2 10 L9 3 M7.5 2 L10 2 L10 4.5 M3 7.5 L4.5 9 M1.5 10.5 L2.5 9.5" /></svg>;
    case "heart":
      return <svg {...common}><path d="M6 10 C2 7 1 5 2.5 3.2 C3.8 1.8 5.3 2.6 6 3.8 C6.7 2.6 8.2 1.8 9.5 3.2 C11 5 10 7 6 10 Z" fill={color} fillOpacity={0.25} /></svg>;
    case "flask":
      return <svg {...common}><path d="M4.5 1.5 H7.5 M5 1.5 V4.5 L2.5 9.5 C2.2 10.2 2.6 10.5 3.2 10.5 H8.8 C9.4 10.5 9.8 10.2 9.5 9.5 L7 4.5 V1.5" /></svg>;
    case "star":
      return <svg {...common}><path d="M6 1 L7.3 4.5 L11 4.6 L8 6.9 L9.1 10.5 L6 8.4 L2.9 10.5 L4 6.9 L1 4.6 L4.7 4.5 Z" fill={color} fillOpacity={0.2} /></svg>;
    case "skull":
      return <svg {...common}><path d="M6 1.5 C3.2 1.5 2 3.4 2 5.3 C2 6.8 2.8 7.5 3.5 7.9 V9.8 H8.5 V7.9 C9.2 7.5 10 6.8 10 5.3 C10 3.4 8.8 1.5 6 1.5 Z M4.4 5.4 h.6 M7 5.4 h.6 M5 9.8 V8.6 M7 9.8 V8.6" /></svg>;
    default:
      return <svg {...common}><path d="M6 1 V11 M3 3.5 L9 8.5 M9 3.5 L3 8.5" /></svg>;
  }
}

export function BattleLogScroll({ log }: { log: BattleLogEntry[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [log]);
  return (
    <div className="bt-scroll flex h-full min-h-0 flex-col px-3 pb-2 pt-2">
      <div className="font-display mb-1 text-center text-[10px] tracking-[0.3em] text-[#6b4a1a]">CHRONICLE OF BATTLE</div>
      <div ref={ref} className="min-h-0 flex-1 overflow-y-auto pr-1">
        {log.map((entry, i) => {
          const st = entryStyle[entry.type] ?? entryStyle.system;
          const isRound = entry.type === "system" && /round/i.test(entry.text);
          if (isRound) {
            return (
              <div key={`${entry.timestamp}-${i}`} className="bt-log-entry font-display my-1 flex items-center gap-2 text-[10px] tracking-[0.2em] text-[#6b4a1a]">
                <span className="h-px flex-1 bg-[#8a5a1c]/50" />
                {entry.text.replace(/-/g, "").trim().toUpperCase()}
                <span className="h-px flex-1 bg-[#8a5a1c]/50" />
              </div>
            );
          }
          return (
            <p key={`${entry.timestamp}-${i}`} className="bt-log-entry flex items-start gap-1.5 py-[1px] text-[13px] leading-snug" style={{ color: st.color }}>
              <span className="mt-[3px] shrink-0"><LogIcon kind={st.icon} color={st.color} /></span>
              <span>{entry.text}</span>
            </p>
          );
        })}
        {log.length === 0 && <p className="text-[13px] italic text-[#6b4a1a]">The battlefield awaits...</p>}
      </div>
    </div>
  );
}
