"use client";

import { useEffect, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";

export interface DockAction {
  id: string;
  label: string;
  sub?: string;
  hotkey: string;
  accent: string;
  icon: ReactNode;
  disabled: boolean;
  onClick: () => void;
  /** Rounds left on cooldown (0 = ready). */
  cooldown?: number;
  cooldownMax?: number;
  title?: string;
}

function ActionButton({ a }: { a: DockAction }) {
  const cd = a.cooldown ?? 0;
  const max = Math.max(1, a.cooldownMax ?? cd);
  const C = 2 * Math.PI * 36;
  return (
    <button type="button" className="bt-action" disabled={a.disabled} onClick={a.onClick} title={a.title ?? a.label} style={{ "--accent": a.accent } as CSSProperties}>
      <span className="bt-action-orb">
        <span className={cd > 0 ? "opacity-30" : ""}>{a.icon}</span>
        {cd > 0 && (
          <>
            <svg className="bt-cd-ring" viewBox="0 0 80 80" width="74" height="74" aria-hidden>
              <circle cx="40" cy="40" r="36" fill="none" stroke="rgba(0,0,0,.6)" strokeWidth="5" />
              <circle cx="40" cy="40" r="36" fill="none" stroke="#f3d27a" strokeWidth="4" strokeDasharray={`${C * (cd / max)} ${C}`} strokeLinecap="round" />
            </svg>
            <span className="bt-cd-text font-display">{cd}</span>
          </>
        )}
        <span className="bt-key">{a.hotkey}</span>
      </span>
      <span className="bt-action-label font-display text-[10px] uppercase tracking-[0.14em] text-parchment">{a.label}</span>
      {a.sub && <span className="-mt-1 text-[10px] italic leading-none text-parchment-dim">{a.sub}</span>}
    </button>
  );
}

/**
 * Row of ornate circular action buttons. Number keys trigger them while `keysEnabled`.
 */
export function ActionDock({ actions, keysEnabled }: { actions: DockAction[]; keysEnabled: boolean }) {
  const ref = useRef({ actions, keysEnabled });
  useEffect(() => {
    ref.current = { actions, keysEnabled };
  }, [actions, keysEnabled]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { actions: acts, keysEnabled: on } = ref.current;
      if (!on || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const a = acts.find((x) => x.hotkey === e.key);
      if (a && !a.disabled) {
        e.preventDefault();
        a.onClick();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex flex-wrap items-start justify-center gap-4 sm:gap-6">
      {actions.map((a) => (
        <ActionButton key={a.id} a={a} />
      ))}
    </div>
  );
}

// ─── icons ──────────────────────────────────────────────────────────────────
const S = { width: 30, height: 30, viewBox: "0 0 32 32", fill: "none", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export const Icons = {
  attack: (
    <svg {...S} stroke="#fde2c8">
      <path d="M6 26 L22 10 L25 7 L26 6 L26 9 L23 12 L7 28 Z" fill="#fca5a5" fillOpacity=".25" />
      <path d="M5 21 L11 27 M3.5 28.5 L6 26" />
    </svg>
  ),
  defend: (
    <svg {...S} stroke="#dbeafe">
      <path d="M16 3 L26 7 V15 C26 21 21.5 26 16 29 C10.5 26 6 21 6 15 V7 Z" fill="#7dd3fc" fillOpacity=".22" />
      <path d="M16 8 V24 M10 14 H22" />
    </svg>
  ),
  ability: (
    <svg {...S} stroke="#ede9fe">
      <path d="M16 3 L19 12 L28 12 L21 18 L24 28 L16 22 L8 28 L11 18 L4 12 L13 12 Z" fill="#a78bfa" fillOpacity=".3" />
    </svg>
  ),
  items: (
    <svg {...S} stroke="#fef3c7">
      <path d="M12 4 H20 M13 4 V11 L7 24 C6.3 26 7.3 28 9.5 28 H22.5 C24.7 28 25.7 26 25 24 L19 11 V4" fill="#f59e0b" fillOpacity=".2" />
      <path d="M9 21 H23" />
    </svg>
  ),
  revive: (
    <svg {...S} stroke="#fef9c3">
      <path d="M16 3 V29 M8 11 H24" />
      <circle cx="16" cy="11" r="7" fill="#f3d27a" fillOpacity=".2" />
    </svg>
  ),
};
