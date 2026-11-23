"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import type { Player } from "@/types/game";
import {
  BOSS_ASPECT,
  BOSS_EYES,
  BOSS_SPRITE,
  BOSS_SPRITE_FALLBACK,
  heroSprite,
  heroSpriteFallback,
  roleColor,
} from "./constants";

/** <img> that tries the new SVG art first and drops to the old pixel PNG if it 404s. */
function SpriteImg({ src, fallback, className, alt }: { src: string | null; fallback: string | null; className: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  const [dead, setDead] = useState(false);
  const url = failed ? fallback : src;
  if (!url || dead) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={alt}
      draggable={false}
      className={`${className} ${failed ? "bt-pixel" : ""}`}
      onError={() => (failed || !fallback ? setDead(true) : setFailed(true))}
      data-fallback={failed ? "1" : undefined}
    />
  );
}

export interface HeroSlot {
  left: number; // %
  bottom: number; // %
  z: number;
  scale: number;
}

export function heroSlot(i: number, n: number): HeroSlot {
  const lo = 7;
  const hi = n <= 2 ? 26 : n <= 4 ? 34 : 39;
  const t = n <= 1 ? 0.5 : i / (n - 1);
  const front = n > 1 && i % 2 === 1;
  return { left: lo + t * (hi - lo), bottom: front ? 7 : 19, z: front ? 30 : 20, scale: front ? 1.06 : 0.94 };
}

interface HeroActorProps {
  hero: Player;
  hp: number;
  maxHp: number;
  slot: HeroSlot;
  index: number;
  active: boolean;
  isYou: boolean;
  statuses: string[];
  buff: boolean;
  registerBox: (id: string, el: HTMLDivElement | null) => void;
  registerAct: (id: string, el: HTMLDivElement | null) => void;
}

export function HeroActor({ hero, hp, maxHp, slot, index, active, isYou, statuses, buff, registerBox, registerAct }: HeroActorProps) {
  const color = roleColor(hero.role);
  const dead = hp <= 0;
  const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
  const defend = statuses.includes("defend");
  const shield = statuses.includes("shield");
  const cls = ["bt-hero", dead && "is-dead", statuses.includes("veil") && "is-veiled", statuses.includes("crit") && "is-crit"].filter(Boolean).join(" ");
  const style = {
    left: `${slot.left}%`,
    bottom: `${slot.bottom}%`,
    zIndex: slot.z + (active ? 5 : 0),
    "--role": color,
    "--hero-w": `calc(var(--hero-base) * ${slot.scale})`,
  } as CSSProperties;

  return (
    <div className={cls} style={style}>
      <div className={`bt-hero-step ${active && !dead ? "is-active" : ""}`}>
        <div ref={(el) => registerAct(hero.id, el)} className="relative">
          <div className="bt-hero-shadow" />
          <div className="bt-base" />
          {buff && !dead && <div className="bt-buff-aura" />}
          <div className="bt-hero-fall">
            <div className="bt-hero-bob" style={{ animationDelay: `${-index * 0.43}s` }}>
              <div ref={(el) => registerBox(hero.id, el)} className="relative">
                <SpriteImg src={heroSprite(hero.role)} fallback={heroSpriteFallback(hero.role)} className="bt-hero-sprite" alt={hero.username} />
                {!hero.role && <div className="aspect-[2/3] w-full rounded-t-full" style={{ background: `linear-gradient(180deg, ${color}, #0b0710)` }} />}
              </div>
            </div>
          </div>
          {(defend || shield) && !dead && <div className={`bt-bubble ${shield && !defend ? "is-shield" : ""}`} />}
        </div>
      </div>

      {active && !dead && (
        <svg className="bt-arrow" width="18" height="14" viewBox="0 0 18 14" aria-hidden>
          <path d="M1 1 L9 13 L17 1 L9 5 Z" fill="#f3d27a" stroke="#5a3a0e" strokeWidth="1" />
        </svg>
      )}

      <div className="bt-plate">
        <div className="flex items-center justify-center gap-1">
          {isYou && <span className="font-display rounded-sm bg-gold/20 px-1 text-[8px] leading-3 text-gold-bright">YOU</span>}
          <span className={`font-display text-[11px] leading-tight drop-shadow-[0_1px_2px_#000] ${active ? "text-gold-bright" : dead ? "text-zinc-500" : "text-parchment"}`}>
            {hero.username}
          </span>
        </div>
        <div className="mx-auto mt-0.5 h-[7px] w-[92px] rounded-full border p-px" style={{ borderColor: `${color}aa`, background: "#0a0608", boxShadow: `0 0 8px -2px ${color}` }}>
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{
              width: `${ratio * 100}%`,
              background: ratio > 0.5 ? "linear-gradient(90deg,#15803d,#5ee08a)" : ratio > 0.25 ? "linear-gradient(90deg,#b45309,#f59e0b)" : "linear-gradient(90deg,#7f1d1d,#ef4444)",
            }}
          />
        </div>
        <div className="font-mono text-[9px] leading-3 text-parchment-dim drop-shadow-[0_1px_1px_#000]">
          {Math.max(0, hp)}/{maxHp}
        </div>
      </div>
    </div>
  );
}

interface BossActorProps {
  ratio: number;
  charging: boolean;
  state: "alive" | "dying" | "dead";
  registerBox: (el: HTMLDivElement | null) => void;
  registerAct: (el: HTMLDivElement | null) => void;
}

export function BossActor({ ratio, charging, state, registerBox, registerAct }: BossActorProps) {
  const [fallback, setFallback] = useState(false);
  const [missing, setMissing] = useState(false);
  const cls = [
    "bt-boss",
    ratio <= 0.5 && "is-wounded",
    ratio <= 0.25 && "is-enraged",
    charging && "is-charging",
    state === "dead" && "is-dead",
  ].filter(Boolean).join(" ");
  return (
    <div className={cls} style={{ right: "1.5%", bottom: "5%", height: "min(74%, 40vw)", aspectRatio: `${BOSS_ASPECT}` }}>
      <div className="bt-boss-shadow" />
      <div className="bt-boss-hover">
        <div ref={registerAct} className="absolute inset-0">
          <div className="bt-aura" />
          <div ref={registerBox} className="bt-boss-breathe">
            {!missing && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={fallback ? BOSS_SPRITE_FALLBACK : BOSS_SPRITE}
                alt="The Dread Wyrm"
                draggable={false}
                className={`bt-boss-img ${fallback ? "bt-pixel" : ""}`}
                onError={() => (fallback ? setMissing(true) : setFallback(true))}
              />
            )}
            {/* Eye flares are calibrated for the pixel fallback; the vector art carries its own glow. */}
            {fallback && BOSS_EYES.map((e, i) => <span key={i} className="bt-eye" style={{ left: `${e.x}%`, top: `${e.y}%`, animationDelay: `${-i * 0.37}s` }} />)}
            {!fallback && <div className="bt-eye-wash" />}
          </div>
        </div>
      </div>
    </div>
  );
}
