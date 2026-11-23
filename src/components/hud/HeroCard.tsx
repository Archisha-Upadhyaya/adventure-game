"use client";

import type { Player } from "@/types/game";
import { ITEMS } from "@/data/game-rules";
import { roleBaseAp } from "@/utils/map-drawing";
import { Portrait, RoleBadge } from "@/components/ui/Portrait";
import { StatBar, APPips } from "@/components/ui/StatBar";
import { IconGlyph, ITEM_GLYPH } from "@/components/ui/IconGlyph";
import { ROLE_THEME } from "@/components/ui/roles";

/** Hero card: framed portrait, name, role, HP bar, AP gems and (display-only) item slots. */
export function HeroCard({ player }: { player: Player }) {
  const maxHp = 100 + (player.max_hp_bonus ?? 0);
  const maxAp = player.role ? roleBaseAp[player.role] + (player.max_ap_bonus ?? 0) : 0;
  const theme = player.role ? ROLE_THEME[player.role] : null;
  const slots = Math.max(3 + (player.inventory_slots_bonus ?? 0), player.inventory.length);
  const dead = player.hp <= 0;

  return (
    <section
      className="relative rounded-xl border bg-[linear-gradient(180deg,rgba(14,11,20,0.96),rgba(5,4,8,0.98))] p-3.5"
      style={{
        borderColor: theme ? `${theme.glow}44` : "rgba(212,162,76,0.3)",
        boxShadow: theme ? `inset 0 1px 0 ${theme.glow}22, 0 0 26px -14px ${theme.glow}` : undefined,
      }}
    >
      {theme && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
          <div
            className="absolute -left-10 -top-10 h-36 w-36 rounded-full opacity-40 blur-2xl"
            style={{ background: `radial-gradient(circle, ${theme.glow}44, transparent 70%)` }}
          />
        </div>
      )}
      <div className="relative flex items-center gap-3">
        <Portrait role={player.role} size={64} glow={!dead} dead={dead} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-lg font-bold leading-tight text-parchment">{player.username}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <RoleBadge role={player.role} />
          </div>
          {theme && <p className="mt-1 truncate text-xs italic text-parchment-dim/70">{theme.title}</p>}
        </div>
      </div>

      <div className="relative mt-3.5 space-y-2.5">
        <StatBar value={player.hp} max={maxHp} variant="hp" label="Health" />
        <APPips value={player.ap} max={maxAp} />
      </div>

      <div className="relative mt-3">
        <p className="mb-1.5 flex items-center gap-1.5 font-display text-[0.62rem] uppercase tracking-[0.16em] text-parchment-dim">
          <IconGlyph name="bag" className="h-3 w-3 text-gold/80" /> Pack
          <span className="ml-auto tabular-nums text-parchment-dim/60">
            {player.inventory.length}/{slots}
          </span>
        </p>
        <div className="flex gap-1.5">
          {Array.from({ length: slots }).map((_, i) => {
            const itemId = player.inventory[i];
            const item = itemId ? ITEMS[itemId] : null;
            const g = itemId ? ITEM_GLYPH[itemId] : null;
            const roleBonus = item && player.role ? item.role_bonuses[player.role] : undefined;
            return (
              <div
                key={i}
                tabIndex={item ? 0 : -1}
                className="has-tip flex h-10 w-10 items-center justify-center rounded-md outline-none"
                style={{
                  color: g?.color,
                  background: item ? `radial-gradient(circle, ${g?.color}1f, rgba(5,4,8,0.95) 75%)` : "rgba(5,4,8,0.7)",
                  boxShadow: item
                    ? `0 0 0 1px ${g?.color}66, inset 0 0 8px rgba(0,0,0,0.9)`
                    : "inset 0 0 0 1px rgba(212,162,76,0.15), inset 0 0 8px rgba(0,0,0,0.9)",
                }}
              >
                {g ? <IconGlyph name={g.glyph} className="h-5 w-5" /> : <span className="h-1 w-1 rotate-45 bg-gold/20" />}
                {item && (
                  <span className="tip">
                    <span className="block font-display text-[0.72rem] text-gold-bright">{item.name}</span>
                    <span className="block italic text-parchment-dim">{item.description}</span>
                    <span className="mt-1 block">{roleBonus ? `${roleBonus} (your role)` : item.universal_effect}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
