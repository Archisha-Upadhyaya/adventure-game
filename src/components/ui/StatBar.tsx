"use client";

import { useEffect, useRef, useState } from "react";
import { IconGlyph, type GlyphName } from "./IconGlyph";

type Variant = "hp" | "ap" | "boss" | "verdant";

const VARIANT: Record<Variant, { fill: string; trail: string; text: string; glyph: GlyphName }> = {
  hp: {
    fill: "linear-gradient(180deg, #ff6b6b 0%, #c0262d 55%, #7a1016 100%)",
    trail: "linear-gradient(180deg, #ffe0a3, #f0a14a)",
    text: "#ff8a8a",
    glyph: "heartFill",
  },
  ap: {
    fill: "linear-gradient(180deg, #bfe9ff 0%, #4fa8ff 55%, #1d4f9a 100%)",
    trail: "linear-gradient(180deg, #e0f2fe, #93c5fd)",
    text: "#7dd3fc",
    glyph: "bolt",
  },
  boss: {
    fill: "linear-gradient(180deg, #c4a5ff 0%, #7c3aed 55%, #3b1580 100%)",
    trail: "linear-gradient(180deg, #ffe0a3, #f0a14a)",
    text: "#c4b5fd",
    glyph: "skull",
  },
  verdant: {
    fill: "linear-gradient(180deg, #a7f3c4 0%, #22c55e 55%, #0f6b35 100%)",
    trail: "linear-gradient(180deg, #ecfccb, #bef264)",
    text: "#86efac",
    glyph: "leaf",
  },
};

/**
 * Animated resource bar: smooth fill, a lagging "damage trail" when the value
 * drops, a shimmer highlight, flash on hit/heal and a heartbeat at low HP.
 */
export function StatBar({
  value,
  max,
  variant = "hp",
  label,
  showLabel = true,
  size = "md",
  lowThreshold = 0.3,
  className = "",
}: {
  value: number;
  max: number;
  variant?: Variant;
  label?: string;
  showLabel?: boolean;
  size?: "xs" | "sm" | "md" | "lg";
  /** Ratio at or below which the bar pulses (HP only). */
  lowThreshold?: number;
  className?: string;
}) {
  const v = VARIANT[variant];
  const safeMax = Math.max(1, max);
  const pct = Math.max(0, Math.min(100, (value / safeMax) * 100));
  const low = variant === "hp" && value > 0 && pct / 100 <= lowThreshold;

  const prev = useRef(value);
  const [flash, setFlash] = useState<{ kind: "hit" | "heal"; n: number } | null>(null);
  useEffect(() => {
    if (value === prev.current) return;
    const kind = value < prev.current ? "hit" : "heal";
    prev.current = value;
    setFlash((f) => ({ kind, n: (f?.n ?? 0) + 1 }));
    const t = setTimeout(() => setFlash(null), 900);
    return () => clearTimeout(t);
  }, [value]);

  const h = { xs: "h-1.5", sm: "h-2.5", md: "h-3.5", lg: "h-5" }[size];

  return (
    <div className={className}>
      {showLabel && (
        <div className="mb-1 flex items-center justify-between text-sm">
          <span className="flex items-center gap-1.5 font-display text-[0.7rem] uppercase tracking-[0.14em] text-parchment-dim">
            <IconGlyph
              name={v.glyph}
              className={`h-3.5 w-3.5 ${low ? "animate-heartbeat" : ""}`}
              style={{ color: v.text }}
            />
            {label ?? variant.toUpperCase()}
          </span>
          <span className="font-display text-xs tabular-nums" style={{ color: v.text }}>
            {Math.max(0, value)}
            <span className="text-parchment-dim/60">/{max}</span>
          </span>
        </div>
      )}
      <div
        className={`relative overflow-hidden rounded-full ${h} ${low ? "animate-low-hp" : ""}`}
        style={{
          background: "linear-gradient(180deg, rgba(0,0,0,0.75), rgba(30,22,40,0.85))",
          boxShadow: low ? undefined : "inset 0 1px 3px rgba(0,0,0,0.9), 0 0 0 1px rgba(212,162,76,0.35)",
        }}
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-label={label ?? variant}
      >
        {/* damage trail lags behind the real fill */}
        <div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ width: `${pct}%`, background: v.trail, transition: "width 0.8s ease-in 0.45s", opacity: 0.85 }}
        />
        <div
          className="absolute inset-y-0 left-0 overflow-hidden rounded-full"
          style={{ width: `${pct}%`, background: v.fill, transition: "width 0.35s ease-out" }}
        >
          <div className="bar-shimmer" />
          <div className="absolute inset-x-0 top-0 h-1/2 rounded-full bg-white/20" />
        </div>
        {/* one-shot flash overlay on hit / heal */}
        {flash && (
          <div
            key={`${flash.kind}-${flash.n}`}
            className="bar-flash pointer-events-none absolute inset-0 rounded-full"
            style={{ background: flash.kind === "hit" ? "rgba(255,255,255,0.85)" : "rgba(94,224,138,0.75)" }}
          />
        )}
        {/* tick marks every 10% */}
        <div
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{ backgroundImage: "repeating-linear-gradient(90deg, transparent 0 calc(10% - 1px), rgba(0,0,0,0.8) calc(10% - 1px) 10%)" }}
        />
      </div>
    </div>
  );
}

/** Action points as a row of frost-blue gems. */
export function APPips({
  value,
  max,
  size = "md",
  showLabel = true,
  className = "",
}: {
  value: number;
  max: number;
  size?: "sm" | "md";
  showLabel?: boolean;
  className?: string;
}) {
  const count = Math.max(max, value, 0);
  const gem = size === "sm" ? "h-2.5 w-2.5" : "h-3.5 w-3.5";
  return (
    <div className={className}>
      {showLabel && (
        <div className="mb-1 flex items-center justify-between text-sm">
          <span className="flex items-center gap-1.5 font-display text-[0.7rem] uppercase tracking-[0.14em] text-parchment-dim">
            <IconGlyph name="bolt" className="h-3.5 w-3.5 text-frost" />
            Action Points
          </span>
          <span className="font-display text-xs tabular-nums text-frost">
            {value}
            <span className="text-parchment-dim/60">/{max}</span>
          </span>
        </div>
      )}
      <div className={`flex flex-wrap items-center ${size === "sm" ? "gap-1.5" : "gap-2.5"} px-0.5 py-1`}>
        {Array.from({ length: count }).map((_, i) => {
          const filled = i < value;
          return (
            <span
              key={`${i}-${filled ? "on" : "off"}`}
              className={`${gem} ${filled ? "animate-gem-pop" : ""} inline-block rotate-45 rounded-[3px] transition-all duration-300`}
              style={
                filled
                  ? {
                      animationDelay: `${i * 40}ms`,
                      background: "linear-gradient(135deg, #e0f7ff 0%, #7dd3fc 40%, #2563eb 100%)",
                      boxShadow: "0 0 0 1px rgba(224,247,255,0.7), 0 0 10px rgba(125,211,252,0.85)",
                    }
                  : {
                      transform: "rotate(45deg)",
                      background: "rgba(10,14,24,0.85)",
                      boxShadow: "inset 0 0 0 1px rgba(125,211,252,0.3)",
                    }
              }
            />
          );
        })}
      </div>
    </div>
  );
}
