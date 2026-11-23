"use client";

import { useState, type ReactNode } from "react";
import type { Player, RoleId } from "@/types/game";
import { ROLES } from "@/data/game-rules";
import type { Region } from "@/utils/map-drawing";
import { Portrait } from "@/components/ui/Portrait";
import { IconGlyph, BIOME_GLYPH, type GlyphName } from "@/components/ui/IconGlyph";
import { roleGlow } from "@/components/ui/roles";

/* ─────────────────────────── shared card shell ─────────────────────────── */

export function HudCard({
  title,
  icon,
  right,
  children,
  className = "",
}: {
  title?: ReactNode;
  icon?: GlyphName;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-xl border border-gold/20 bg-[linear-gradient(180deg,rgba(14,11,20,0.95),rgba(5,4,8,0.97))] p-3.5 shadow-[inset_0_1px_0_rgba(212,162,76,0.08)] ${className}`}
    >
      {title && (
        <header className="mb-2.5 flex items-center gap-2">
          {icon && <IconGlyph name={icon} className="h-3.5 w-3.5 text-gold/80" />}
          <h3 className="font-display text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-gold/90">{title}</h3>
          <span className="h-px flex-1 bg-gradient-to-r from-gold/30 to-transparent" />
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

/* ─────────────────────────── current region ─────────────────────────── */

export function RegionCard({ region }: { region: Region }) {
  const b = BIOME_GLYPH[region.type] ?? { glyph: "pin" as GlyphName, color: "#d4a24c", label: region.type };
  return (
    <section className="relative overflow-hidden rounded-xl border border-gold/20 bg-[linear-gradient(180deg,rgba(14,11,20,0.95),rgba(5,4,8,0.97))] p-3.5">
      <div
        className="pointer-events-none absolute -right-6 -top-6 h-28 w-28 opacity-[0.08]"
        style={{ color: b.color }}
      >
        <IconGlyph name={b.glyph} className="h-full w-full" strokeWidth={1} />
      </div>
      <p className="font-display text-[0.6rem] uppercase tracking-[0.2em] text-parchment-dim/70">You stand in</p>
      <div className="mt-1 flex items-center gap-2.5">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border"
          style={{ color: b.color, borderColor: `${b.color}55`, background: `radial-gradient(circle, ${b.color}1a, transparent 70%)` }}
        >
          <IconGlyph name={b.glyph} className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h3 className="truncate font-display text-base font-bold text-parchment">{region.name}</h3>
          <p className="text-xs italic" style={{ color: `${b.color}cc` }}>
            {b.label}
          </p>
        </div>
      </div>
    </section>
  );
}

/* ─────────────────────────── party roster ─────────────────────────── */

export function PartyList({
  players,
  localMode,
  activePlayerId,
  showConnection = false,
}: {
  players: Player[];
  localMode: boolean;
  activePlayerId: string | null;
  showConnection?: boolean;
}) {
  return (
    <HudCard title="Party" icon="users" right={<span className="font-display text-[0.62rem] text-parchment-dim/60">{players.length}</span>}>
      <ul className="space-y-1.5">
        {players.map((p) => {
          const isActive = localMode && p.id === activePlayerId;
          const dead = p.hp <= 0;
          const maxHp = 100 + (p.max_hp_bonus ?? 0);
          const pct = Math.max(0, Math.min(100, (p.hp / maxHp) * 100));
          const hpColor = p.hp <= 30 ? "#ff6b6b" : p.hp <= 60 ? "#f0a14a" : "#5ee08a";
          return (
            <li
              key={p.id}
              className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors ${dead ? "opacity-45" : ""}`}
              style={
                isActive
                  ? { background: "rgba(212,162,76,0.1)", boxShadow: "inset 0 0 0 1px rgba(212,162,76,0.45)" }
                  : { background: "rgba(0,0,0,0.25)" }
              }
            >
              <Portrait role={p.role} size={34} dead={dead} active={isActive} connected={showConnection ? p.connected : undefined} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-1.5">
                  {isActive && <IconGlyph name="chevronRight" className="h-3 w-3 shrink-0 self-center text-gold-bright" strokeWidth={2.5} />}
                  <span
                    className={`truncate font-display text-[0.8rem] font-semibold ${
                      dead ? "text-[#ff6b6b] line-through" : isActive ? "text-gold-bright" : "text-parchment"
                    }`}
                  >
                    {p.username}
                  </span>
                  <span className="shrink-0 text-[0.68rem]" style={{ color: `${roleGlow(p.role)}bb` }}>
                    {p.role ? ROLES[p.role]?.name : ""}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/70 shadow-[inset_0_0_0_1px_rgba(212,162,76,0.15)]">
                    <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: hpColor }} />
                  </div>
                  <span className="w-7 text-right font-display text-[0.68rem] tabular-nums" style={{ color: hpColor }}>
                    {p.hp}
                  </span>
                  <span className="flex items-center gap-0.5 font-display text-[0.68rem] tabular-nums text-frost/80">
                    <IconGlyph name="bolt" className="h-2.5 w-2.5" strokeWidth={2.2} />
                    {p.ap}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </HudCard>
  );
}

/* ─────────────────────────── lobby / waiting room ─────────────────────────── */

export function RoomCodePlaque({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    try {
      navigator.clipboard?.writeText(code).then(
        () => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        },
        () => {}
      );
    } catch {
      /* clipboard unavailable */
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      className="has-tip group relative flex w-full items-center justify-between gap-3 rounded-lg border border-gold/40 bg-[linear-gradient(180deg,rgba(30,22,12,0.85),rgba(10,7,4,0.95))] px-3 py-2 text-left shadow-[inset_0_1px_0_rgba(212,162,76,0.2),inset_0_0_14px_rgba(0,0,0,0.9)] transition-colors hover:border-gold/70"
    >
      <span>
        <span className="block font-display text-[0.55rem] uppercase tracking-[0.24em] text-parchment-dim/70">Realm code</span>
        <span className="block font-display text-xl font-bold tracking-[0.35em] text-gold-bright [text-shadow:0_0_10px_rgba(240,161,74,0.35)]">{code}</span>
      </span>
      <span className="flex h-8 w-8 items-center justify-center rounded-full border border-gold/30 text-gold transition-colors group-hover:text-gold-bright">
        <IconGlyph name={copied ? "check" : "copy"} className="h-4 w-4" />
      </span>
      <span className="tip">{copied ? "Copied!" : "Copy code to share with your party"}</span>
    </button>
  );
}

export function LobbyCard({
  roomCode,
  players,
  localMode,
  allRolled,
  onStart,
}: {
  roomCode: string;
  players: Player[];
  localMode: boolean;
  allRolled: boolean;
  onStart: () => void;
}) {
  return (
    <HudCard title="Gathering the party" icon="crown">
      {localMode ? (
        !allRolled ? (
          <p className="flex items-center gap-2 text-sm italic text-parchment-dim">
            <IconGlyph name="dice" className="h-4 w-4 animate-glow-pulse text-gold" />
            Each hero rolls for their starting position…
          </p>
        ) : (
          <button onClick={onStart} className="btn-rune animate-cta w-full px-4 py-3.5 text-sm font-bold">
            <IconGlyph name="swords" className="h-5 w-5" /> Start Game
          </button>
        )
      ) : (
        <>
          {players.length < 2 && (
            <p className="mb-3 flex items-center gap-2 text-sm italic text-parchment-dim">
              <IconGlyph name="hourglass" className="h-4 w-4 animate-glow-pulse text-gold" />
              Waiting for other players to join...
            </p>
          )}
          <button onClick={onStart} className="btn-rune animate-cta w-full px-4 py-3.5 text-sm font-bold">
            <IconGlyph name="swords" className="h-5 w-5" />
            {players.length >= 2 ? "Start Game" : "Start Solo"}
          </button>
        </>
      )}
      <div className="mt-3">
        <RoomCodePlaque code={roomCode} />
      </div>
    </HudCard>
  );
}

/* ─────────────────────────── turn banner ─────────────────────────── */

export function TurnBanner({
  name,
  role,
  isMyTurn,
  localMode,
}: {
  name: string;
  role: RoleId | null;
  isMyTurn: boolean;
  localMode: boolean;
}) {
  const c = roleGlow(role);
  const mine = isMyTurn && !localMode;
  return (
    <div
      key={name}
      className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 animate-banner-drop"
    >
      <div className="relative flex items-center gap-3 px-6 py-2">
        {/* banner cloth */}
        <div
          className="absolute inset-0 rounded-md"
          style={{
            background: "linear-gradient(180deg, rgba(20,14,22,0.96), rgba(6,4,8,0.97))",
            boxShadow: `0 0 0 1px rgba(212,162,76,0.5), 0 0 0 3px rgba(5,4,8,0.9), 0 0 0 4px rgba(212,162,76,0.2), 0 10px 30px -8px rgba(0,0,0,0.9)${
              mine ? `, 0 0 26px -6px ${c}` : ""
            }`,
            clipPath: "polygon(0 0, 100% 0, calc(100% - 10px) 50%, 100% 100%, 0 100%, 10px 50%)",
          }}
        />
        <Portrait role={role} size={30} className="relative" active={mine} />
        <div className="relative text-center">
          <p className="font-display text-[0.55rem] uppercase tracking-[0.3em] text-parchment-dim/80">
            {mine ? "Your move" : localMode ? "Pass the device to" : "Now acting"}
          </p>
          <p className="font-display text-sm font-bold tracking-[0.08em] sm:text-base" style={{ color: mine ? "#f3d27a" : c }}>
            {mine ? "It's your turn" : `${name}'s turn`}
          </p>
        </div>
        <IconGlyph name="hourglass" className={`relative h-4 w-4 ${mine ? "text-gold-bright animate-glow-pulse" : "text-parchment-dim/60"}`} />
      </div>
    </div>
  );
}

/* ─────────────────────────── narration subtitle ─────────────────────────── */

export function NarrationBar({ text, narrating }: { text: string; narrating: boolean }) {
  return (
    <div className="pointer-events-none absolute bottom-5 left-1/2 z-30 w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2">
      <div
        key={text}
        className="relative flex items-start gap-3 rounded-lg px-5 py-3 animate-fade-up"
        style={{
          background: "linear-gradient(180deg, rgba(10,8,12,0.9), rgba(4,3,6,0.94))",
          boxShadow: "0 0 0 1px rgba(212,162,76,0.35), 0 18px 40px -14px rgba(0,0,0,0.95)",
          backdropFilter: "blur(6px)",
        }}
      >
        <span className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-gold/60 to-transparent" />
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-gold/40 text-gold">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M4 9h4l5-4v14l-5-4H4z" />
            {narrating && (
              <>
                <path d="M16.5 8.5a5 5 0 0 1 0 7" style={{ animation: "speaker-wave 1s ease-in-out infinite" }} />
                <path d="M19 6a8.5 8.5 0 0 1 0 12" style={{ animation: "speaker-wave 1s ease-in-out 0.3s infinite" }} />
              </>
            )}
          </svg>
        </span>
        <p className="text-[1.02rem] italic leading-relaxed text-parchment">
          <span className="mr-1 font-display text-[0.6rem] not-italic uppercase tracking-[0.24em] text-gold/80">Narrator</span>
          {text}
        </p>
      </div>
    </div>
  );
}

/* ─────────────────────────── round medallion button ─────────────────────────── */

export function MedallionButton({
  icon,
  label,
  onClick,
  active,
  tipSide = "below",
}: {
  icon: GlyphName;
  label: string;
  onClick: () => void;
  active?: boolean;
  tipSide?: "below" | "left";
}) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="medallion has-tip" style={active === false ? { color: "#8a8296" } : undefined}>
      <IconGlyph name={icon} className="h-5 w-5" />
      <span className={`tip ${tipSide === "left" ? "tip-left" : "tip-below"} whitespace-nowrap font-display text-[0.68rem] uppercase tracking-[0.1em]`}>
        {label}
      </span>
    </button>
  );
}

