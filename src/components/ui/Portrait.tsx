"use client";

import type { RoleId } from "@/types/game";
import { ROLES } from "@/data/game-rules";
import { ROLE_THEME } from "./roles";
import { HeroImage } from "./HeroImage";
import { IconGlyph } from "./IconGlyph";

/**
 * Framed pixel-art role portrait: a gilded medallion/arch frame tinted with
 * the role colour, the chibi sprite cropped to head-and-shoulders.
 */
export function Portrait({
  role,
  size = 64,
  shape = "round",
  glow = false,
  dead = false,
  connected,
  active = false,
  className = "",
  crop = "bust",
}: {
  role: RoleId | null;
  size?: number;
  shape?: "round" | "arch";
  /** Animated role-coloured halo. */
  glow?: boolean;
  dead?: boolean;
  /** When defined, shows a small online/offline status dot. */
  connected?: boolean;
  /** Highlight ring (e.g. current turn). */
  active?: boolean;
  className?: string;
  /** "bust" zooms on the head; "full" shows the whole sprite. */
  crop?: "bust" | "full";
}) {
  const color = role ? ROLE_THEME[role].glow : "#d4a24c";
  const radius = shape === "round" ? "9999px" : `${size * 0.5}px ${size * 0.5}px ${size * 0.14}px ${size * 0.14}px`;
  const inner = Math.round(size * 0.1);
  return (
    <div className={`relative shrink-0 ${className}`} style={{ width: size, height: shape === "arch" ? size * 1.2 : size }}>
      {glow && !dead && (
        <div
          className="absolute -inset-2 animate-glow-pulse blur-md"
          style={{ borderRadius: radius, background: `radial-gradient(circle, ${color}55, transparent 70%)` }}
        />
      )}
      {/* gold outer frame */}
      <div
        className="absolute inset-0"
        style={{
          borderRadius: radius,
          background: `linear-gradient(160deg, #c9a45a 0%, #8a5a1c 35%, #3d2508 62%, #a87e3a 100%)`,
          boxShadow: active
            ? `0 0 0 2px ${color}, 0 0 18px ${color}`
            : "0 4px 12px -2px rgba(0,0,0,0.85)",
        }}
      />
      {/* inner well */}
      <div
        className="absolute overflow-hidden"
        style={{
          inset: Math.max(2, Math.round(size * 0.05)),
          borderRadius: radius,
          background: `radial-gradient(circle at 50% 30%, ${color}2e 0%, #120e1a 58%, #050408 100%)`,
          boxShadow: `inset 0 0 ${inner}px rgba(0,0,0,0.9), inset 0 0 0 1px ${color}66`,
        }}
      >
        {role ? (
          <HeroImage
            role={role}
            className="absolute left-1/2 max-w-none"
            style={
              crop === "bust"
                ? { width: "165%", top: "1%", transform: "translateX(-50%)", filter: dead ? "grayscale(1) brightness(0.45)" : "brightness(0.95)" }
                : { height: "94%", bottom: "2%", transform: "translateX(-50%)", filter: dead ? "grayscale(1) brightness(0.45)" : undefined }
            }
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-gold/60">
            <IconGlyph name="users" className="h-1/2 w-1/2" />
          </div>
        )}
        {dead && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40">
            <IconGlyph name="skull" className="h-1/2 w-1/2 text-blood" strokeWidth={2} />
          </div>
        )}
      </div>
      {connected !== undefined && (
        <span
          className="absolute bottom-0 right-0 block rounded-full border-2 border-ink"
          style={{
            width: Math.max(8, size * 0.2),
            height: Math.max(8, size * 0.2),
            background: connected ? "#5ee08a" : "#6b6375",
            boxShadow: connected ? "0 0 8px #5ee08a" : undefined,
          }}
          title={connected ? "Connected" : "Offline"}
        />
      )}
    </div>
  );
}

/** Small role-coloured pill with the class name. */
export function RoleBadge({ role, className = "" }: { role: RoleId | null; className?: string }) {
  if (!role) return <span className={`text-xs text-parchment-dim ${className}`}>No role</span>;
  const c = ROLE_THEME[role].glow;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-display text-[0.62rem] font-semibold uppercase tracking-[0.14em] ${className}`}
      style={{ color: c, borderColor: `${c}66`, background: `${c}14`, textShadow: `0 0 8px ${c}55` }}
    >
      {ROLES[role]?.name ?? role}
    </span>
  );
}
