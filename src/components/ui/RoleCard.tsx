"use client";

import type { RoleId } from "@/types/game";
import { ROLES } from "@/data/game-rules";
import { roleBaseAp } from "@/utils/map-drawing";
import { ROLE_ORDER, ROLE_THEME } from "./roles";
import { HeroImage } from "./HeroImage";
import { IconGlyph } from "./IconGlyph";

/** Arched gilded frame with a full-body pixel-art sprite standing in role-coloured light. */
function SpriteFrame({ role, height, dim = false, float = false }: { role: RoleId; height: number; dim?: boolean; float?: boolean }) {
  const c = ROLE_THEME[role].glow;
  return (
    <div className="relative mx-auto w-full" style={{ height }}>
      <div
        className="absolute inset-0 rounded-t-[999px] rounded-b-lg p-[2px]"
        style={{ background: "linear-gradient(160deg, #b8924c, #7a4f18 35%, #2e1c06 65%, #9c7434)" }}
      >
        <div
          className="relative h-full w-full overflow-hidden rounded-t-[999px] rounded-b-[7px]"
          style={{
            background: `radial-gradient(60% 40% at 50% 92%, ${c}30 0%, ${c}0d 50%, transparent 75%), linear-gradient(180deg, #07060b 0%, #100c17 60%, #060509 100%)`,
            boxShadow: `inset 0 0 18px rgba(0,0,0,0.9), inset 0 0 0 1px ${c}55`,
          }}
        >
          {/* floor glow */}
          <div
            className="absolute bottom-[6%] left-1/2 h-[10%] w-[70%] -translate-x-1/2 rounded-[50%] blur-[3px]"
            style={{ background: `radial-gradient(closest-side, ${c}55, transparent)` }}
          />
          <HeroImage
            role={role}
            className={`absolute bottom-[3%] left-1/2 h-[94%] w-auto max-w-none -translate-x-1/2 transition-transform duration-500 group-hover:scale-[1.04] ${
              float ? "animate-float-slow" : ""
            }`}
            style={{ filter: dim ? "grayscale(1) brightness(0.35)" : `brightness(0.92) drop-shadow(0 0 6px ${c}40) drop-shadow(0 6px 8px rgba(0,0,0,0.9))` }}
          />
          {/* torch-light falloff from below, deep shadow above */}
          <div className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(5,4,8,0.55) 0%, transparent 35%, transparent 70%, rgba(5,4,8,0.5) 100%)" }} />
        </div>
      </div>
    </div>
  );
}

/**
 * Character-select grid. Same contract as the old RoleGrid:
 * `value` / `onPick(role)` / optional `disabledRoles`, plus `takenBy` labels.
 */
export function RoleSelect({
  value,
  onPick,
  disabledRoles,
  takenBy,
}: {
  value: RoleId | null;
  onPick: (r: RoleId) => void;
  disabledRoles?: Set<RoleId>;
  takenBy?: Partial<Record<RoleId, string>>;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {ROLE_ORDER.map((roleId, idx) => {
        const role = ROLES[roleId];
        const theme = ROLE_THEME[roleId];
        const isSelected = value === roleId;
        const isDisabled = disabledRoles?.has(roleId) ?? false;
        const c = theme.glow;
        return (
          <div key={roleId} className="animate-fade-up" style={{ animationDelay: `${idx * 50}ms` }}>
          <button
            type="button"
            disabled={isDisabled}
            onClick={() => onPick(roleId)}
            aria-pressed={isSelected}
            className={`group relative flex h-full w-full flex-col rounded-xl border p-2 text-left transition-all duration-300 ${
              isDisabled ? "cursor-not-allowed opacity-60" : "hover:-translate-y-1"
            }`}
            style={{
              borderColor: isSelected ? c : "rgba(212,162,76,0.25)",
              background: isSelected
                ? `linear-gradient(180deg, ${c}18, rgba(8,6,12,0.96) 55%)`
                : "linear-gradient(180deg, rgba(16,12,22,0.92), rgba(6,5,9,0.96))",
              boxShadow: isSelected
                ? `0 0 0 1px ${c}aa, 0 0 22px -8px ${c}, inset 0 1px 0 ${c}33`
                : "0 8px 20px -10px rgba(0,0,0,0.9)",
            }}
          >
            <SpriteFrame role={roleId} height={170} dim={isDisabled} float={isSelected} />
            <div className="mt-2 flex items-center justify-between gap-1">
              <span className="font-display text-sm font-bold tracking-[0.08em]" style={{ color: isDisabled ? "#8a8296" : c }}>
                {role.name}
              </span>
              <span className="flex items-center gap-0.5" title={`${roleBaseAp[roleId]} AP per turn`}>
                {Array.from({ length: roleBaseAp[roleId] }).map((_, i) => (
                  <span
                    key={i}
                    className="inline-block h-1.5 w-1.5 rotate-45 rounded-[1px]"
                    style={{ background: "linear-gradient(135deg,#e0f7ff,#4fa8ff)", boxShadow: "0 0 4px #7dd3fc" }}
                  />
                ))}
              </span>
            </div>
            <p className="font-display text-[0.6rem] uppercase tracking-[0.14em] text-parchment-dim/80">{theme.title}</p>
            <p className="mt-1 text-[0.8rem] leading-snug text-parchment/85 line-clamp-3">{role.description}</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {theme.abilities.map((a) => (
                <span
                  key={a}
                  className="rounded-sm border px-1.5 py-[1px] font-display text-[0.55rem] uppercase tracking-[0.1em]"
                  style={{ borderColor: `${c}55`, color: `${c}`, background: `${c}10` }}
                >
                  {a}
                </span>
              ))}
            </div>

            {isSelected && (
              <span
                className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full border-2 border-ink animate-gem-pop"
                style={{ background: c, boxShadow: `0 0 14px ${c}`, transform: "none" }}
              >
                <IconGlyph name="check" className="h-4 w-4 -rotate-45 text-ink" strokeWidth={3} />
              </span>
            )}
            {isDisabled && (
              <span className="absolute inset-x-2 top-[52px] -rotate-6 rounded-sm border border-blood/60 bg-[#2a0d10]/90 px-2 py-1 text-center font-display text-[0.62rem] uppercase tracking-[0.14em] text-[#ffb4b4] shadow-lg">
                {takenBy?.[roleId] ? `Taken by ${takenBy[roleId]}` : "Taken"}
              </span>
            )}
          </button>
          </div>
        );
      })}
    </div>
  );
}

/** Title-screen showcase row of the six hero classes. */
export function HeroShowcase() {
  return (
    <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {ROLE_ORDER.map((roleId, i) => {
        const theme = ROLE_THEME[roleId];
        const c = theme.glow;
        return (
          <div key={roleId} className="animate-fade-up" style={{ animationDelay: `${300 + i * 80}ms` }}>
          <div className="group relative h-full rounded-xl border border-gold/20 bg-[linear-gradient(180deg,rgba(14,11,20,0.9),rgba(5,4,8,0.95))] p-2 text-center transition-all duration-300 hover:-translate-y-2">
            <div
              className="pointer-events-none absolute -inset-px rounded-xl opacity-0 transition-opacity duration-300 group-hover:opacity-100"
              style={{ boxShadow: `0 0 0 1px ${c}99, 0 0 24px -8px ${c}` }}
            />
            <SpriteFrame role={roleId} height={210} />
            <p className="mt-2 font-display text-sm font-bold tracking-[0.1em]" style={{ color: c, textShadow: `0 0 10px ${c}33` }}>
              {ROLES[roleId].name}
            </p>
            <p className="font-display text-[0.55rem] uppercase tracking-[0.16em] text-parchment-dim/70">{theme.title}</p>
            <p className="mt-1 text-[0.8rem] italic leading-snug text-parchment/75">{theme.flavor}</p>
          </div>
          </div>
        );
      })}
    </div>
  );
}
