"use client";

import { useState, type ReactNode } from "react";
import { ITEMS } from "@/data/game-rules";
import type { Player, RoleId, ItemId } from "@/types/game";
import { IconGlyph, ITEM_GLYPH, type GlyphName } from "@/components/ui/IconGlyph";
import { Portrait } from "@/components/ui/Portrait";
import { StatBar } from "@/components/ui/StatBar";
import { roleGlow } from "@/components/ui/roles";

/** Drawn glyph + accent for each ability slot (presentation only). */
const ABILITY_GLYPH: Record<string, { glyph: GlyphName; color: string }> = {
  battle_fury: { glyph: "swords", color: "#ef4444" },
  iron_skin: { glyph: "shield", color: "#cbd5e1" },
  teleport: { glyph: "portal", color: "#9b6cff" },
  rewind: { glyph: "rewind", color: "#c4b5fd" },
  "transfer-hp": { glyph: "plus", color: "#5ee08a" },
  revive: { glyph: "ankh", color: "#f3d27a" },
  scout: { glyph: "eye", color: "#5eead4" },
  swift_step: { glyph: "footprints", color: "#5eead4" },
  survey: { glyph: "compass", color: "#4fa8ff" },
  divine: { glyph: "sparkle", color: "#c4b5fd" },
  ranged_shot: { glyph: "bow", color: "#f59e0b" },
  natures_gift: { glyph: "leaf", color: "#5ee08a" },
};

type SlotMode = "self" | "target" | "target-slider";

/** One ability slot shown in the bar. `active` slots are clickable; passive ones are shown but disabled. */
interface AbilitySlot {
  key: string;
  label: string;
  icon: string;
  active: boolean;
  mode: SlotMode;
  hint: string;
}

// Each role exposes two ability slots. Passive (always-on) abilities still appear
// so the player can see them, but are not clickable.
const ROLE_ABILITIES: Record<RoleId, AbilitySlot[]> = {
  WARRIOR: [
    { key: "battle_fury", label: "Battle Fury", icon: "⚔️", active: false, mode: "self", hint: "Always on · +1 to every boss-battle roll" },
    { key: "iron_skin", label: "Iron Skin", icon: "🛡️", active: false, mode: "self", hint: "Always on · toxic-region damage halved" },
  ],
  MAGE: [
    { key: "teleport", label: "Teleport", icon: "✨", active: true, mode: "self", hint: "Move to any region (once per 3 rounds · costs 2 AP)" },
    { key: "rewind", label: "Rewind", icon: "⏪", active: true, mode: "self", hint: "Undo your last move (3 uses per game · costs 1 AP)" },
  ],
  HEALER: [
    { key: "transfer-hp", label: "Mend Ally", icon: "➕", active: true, mode: "target-slider", hint: "Give some of your HP to an ally (drag to choose how much)" },
    { key: "revive", label: "Revive", icon: "✟", active: true, mode: "target", hint: "Bring one fallen ally back to full HP (once per game)" },
  ],
  ROGUE: [
    { key: "scout", label: "Scout", icon: "🔍", active: true, mode: "self", hint: "Pick an unfound item to reveal which region holds it (once per game)" },
    { key: "swift_step", label: "Swift Step", icon: "👟", active: false, mode: "self", hint: "Always on · starts each turn with 5 AP" },
  ],
  NAVIGATOR: [
    { key: "survey", label: "Survey", icon: "🧭", active: true, mode: "self", hint: "Spend your turn to learn any region's effect (no movement)" },
    { key: "divine", label: "Divine", icon: "🔮", active: true, mode: "self", hint: "Get a hint for the boss or treasure, then guess its region (twice per game)" },
  ],
  HUNTER: [
    { key: "ranged_shot", label: "Ranged Shot", icon: "🏹", active: false, mode: "self", hint: "Always on · attack the boss from any adjacent region" },
    { key: "natures_gift", label: "Nature's Gift", icon: "🌲", active: false, mode: "self", hint: "Always on · entering a Forest heals nearby allies" },
  ],
};

// Items with a real, on-demand effect are clickable. Everything else is a passive
// bonus (toxic defense, forest healing, auto toxic-absorb) — shown in the
// bar but applied automatically, never tapped.
const ACTIVE_ITEMS = new Set<ItemId>(["mystic_potion", "divine_amulet", "shadowfang"]);

/** The hover detail for an item, specific to the holder's role when relevant. */
function itemHint(itemId: ItemId, role: RoleId | null): string {
  const item = ITEMS[itemId];
  if (!item) return itemId;
  const roleBonus = role ? item.role_bonuses[role] : undefined;
  const base = roleBonus ? `${item.name} — ${roleBonus} (your role)` : `${item.name} — ${item.universal_effect}`;
  return `${base} · ${ACTIVE_ITEMS.has(itemId) ? "Tap to use" : "Always on"}`;
}

function Slot({
  icon,
  label,
  hint,
  disabled,
  highlight,
  onClick,
  accent = "#d4a24c",
  passive = false,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  disabled: boolean;
  highlight?: boolean;
  onClick?: () => void;
  accent?: string;
  passive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      aria-label={label}
      className={`has-tip group relative flex w-[4.75rem] shrink-0 flex-col items-center gap-1 rounded-xl px-1.5 pb-1.5 pt-2 text-center transition-all duration-200 ${
        disabled ? "cursor-not-allowed" : "hover:-translate-y-1"
      }`}
    >
      <span
        className="relative flex h-12 w-12 items-center justify-center rounded-lg transition-all duration-200"
        style={{
          color: disabled && !passive ? "#6b6375" : accent,
          background: highlight
            ? `radial-gradient(circle, ${accent}55, rgba(10,8,16,0.9) 75%)`
            : `radial-gradient(circle at 50% 35%, ${accent}${disabled ? "12" : "26"}, rgba(10,8,16,0.92) 75%)`,
          boxShadow: highlight
            ? `0 0 0 1px ${accent}, 0 0 18px ${accent}, inset 0 0 12px ${accent}55`
            : `0 0 0 1px ${disabled ? "rgba(212,162,76,0.18)" : "rgba(212,162,76,0.5)"}, inset 0 0 10px rgba(0,0,0,0.8)`,
          opacity: disabled && !passive ? 0.55 : 1,
        }}
      >
        <span className="pointer-events-none absolute inset-[3px] rounded-md border border-white/5" />
        {icon}
        {passive && (
          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-sm border border-gold/30 bg-ink px-1 font-display text-[0.5rem] uppercase tracking-[0.12em] text-gold/80">
            Passive
          </span>
        )}
      </span>
      <span className={`mt-0.5 w-full truncate font-display text-[0.6rem] tracking-[0.04em] ${disabled && !passive ? "text-parchment-dim/50" : "text-parchment"}`}>
        {label}
      </span>
      <span className="tip">
        <span className="mb-0.5 block font-display text-[0.7rem] text-gold-bright">{label}</span>
        {hint}
      </span>
    </button>
  );
}

/** Two stacked HP bars + a slider for the Healer's HP transfer. */
function TransferSlider({
  healer,
  ally,
  onConfirm,
}: {
  healer: Player;
  ally: Player;
  onConfirm: (amount: number) => void;
}) {
  const [amount, setAmount] = useState(Math.min(10, Math.max(1, healer.hp - 1)));
  const tooMuch = amount >= healer.hp; // can't give more than (or all) you have
  const healerAfter = healer.hp - amount;
  const allyAfter = Math.min(100 + (ally.max_hp_bonus ?? 0), ally.hp + amount);

  return (
    <div className="space-y-2.5">
      <StatBar
        value={tooMuch ? 0 : Math.max(0, healerAfter)}
        max={100 + (healer.max_hp_bonus ?? 0)}
        variant="hp"
        label="You"
        size="sm"
        lowThreshold={tooMuch ? 1 : 0.3}
      />
      <StatBar value={allyAfter} max={100 + (ally.max_hp_bonus ?? 0)} variant="verdant" label={ally.username} size="sm" />
      <input
        type="range"
        min={1}
        max={Math.max(1, healer.hp)}
        value={amount}
        onChange={(e) => setAmount(Number(e.target.value))}
        className="w-full accent-[#5ee08a]"
      />
      <div className="flex items-center justify-between">
        <span className={`font-display text-xs font-semibold ${tooMuch ? "text-[#ff8a8a]" : "text-verdant"}`}>
          Give {amount} HP
        </span>
        <button
          type="button"
          disabled={tooMuch || amount <= 0}
          onClick={() => onConfirm(amount)}
          className="rune-tinted rounded-md border border-verdant/50 bg-verdant/15 px-2.5 py-1 font-display text-[0.65rem] uppercase tracking-[0.1em] text-verdant transition-all disabled:cursor-not-allowed disabled:opacity-40"
          style={{ ["--tone" as string]: "#5ee08a" }}
        >
          Confirm
        </button>
      </div>
      {tooMuch && <p className="text-[0.7rem] text-[#ff8a8a]">You can&apos;t give more HP than you have.</p>}
    </div>
  );
}

export function ActionBar({
  player,
  players,
  disabled,
  onUseAbility,
  onUseItem,
  scoutItems,
  onScoutReveal,
  onScoutCancel,
  teleportActive,
  onTeleportToggle,
}: {
  player: Player;
  players: Player[];
  disabled: boolean;
  onUseAbility: (ability: string, targetPlayerId?: string, choice?: string) => void;
  onUseItem: (itemId: ItemId) => void;
  scoutItems: { item_id: string }[] | null;
  onScoutReveal: (itemId: string) => void;
  onScoutCancel: () => void;
  teleportActive: boolean;
  onTeleportToggle: (active: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState<AbilitySlot | null>(null);
  const [sliderAlly, setSliderAlly] = useState<Player | null>(null);

  const abilities = player.role ? ROLE_ABILITIES[player.role] : [];
  const itemCount = player.inventory.length;
  const dead = player.hp <= 0;

  const closePopovers = () => {
    setPicking(null);
    setSliderAlly(null);
    onScoutCancel();
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="medallion has-tip fixed bottom-5 right-5 z-40 !h-16 !w-16"
        title="Open abilities & inventory"
        aria-label="Open abilities & inventory"
      >
        <span className="pointer-events-none absolute -inset-1 rounded-full animate-glow-pulse" style={{ boxShadow: `0 0 18px ${roleGlow(player.role)}88` }} />
        <IconGlyph name="bag" className="h-8 w-8" />
        {itemCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-ink bg-gradient-to-b from-gold-bright to-gold-deep font-display text-xs font-bold text-ink shadow-[0_0_10px_#f0a14a80]">
            {itemCount}
          </span>
        )}
      </button>
    );
  }

  const allies = players.filter((p) => p.id !== player.id);

  const handleSlotClick = (slot: AbilitySlot) => {
    if (disabled || dead || !slot.active) return;
    if (slot.key === "scout") {
      const closing = picking?.key === "scout";
      setSliderAlly(null);
      setPicking(closing ? null : slot);
      if (closing) onScoutCancel();
      else onUseAbility("scout");
      return;
    }
    if (slot.key === "teleport") {
      const next = !teleportActive;
      onTeleportToggle(next);
      setPicking(null);
      setSliderAlly(null);
      return;
    }
    if (slot.mode === "self") {
      onUseAbility(slot.key);
      closePopovers();
    } else {
      setSliderAlly(null);
      setPicking(picking?.key === slot.key ? null : slot);
    }
  };

  return (
    <div className="fixed bottom-0 left-1/2 z-40 mb-4 w-max max-w-[calc(100vw-1rem)] -translate-x-1/2">
      <div style={{ animationDuration: "0.3s" }} className="panel-ornate relative animate-fade-up flex flex-wrap items-end justify-center gap-3 px-4 pb-3 pt-3 sm:flex-nowrap">
        {/* Hero emblem */}
        <div className="hidden flex-col items-center gap-1 self-center pr-1 sm:flex">
          <Portrait role={player.role} size={52} glow={!dead} dead={dead} />
        </div>
        {/* Abilities */}
        <div className="flex flex-col items-start gap-1">
          <span className="flex items-center gap-1.5 px-1 font-display text-[0.6rem] uppercase tracking-[0.18em] text-gold/80">
            <IconGlyph name="sparkle" className="h-3 w-3" /> Abilities
          </span>
          <div className="flex gap-1.5">
            {abilities.map((slot) => (
              <div key={slot.key} className="relative">
                <Slot
                  icon={<IconGlyph name={ABILITY_GLYPH[slot.key]?.glyph ?? "sparkle"} className="h-6 w-6" />}
                  accent={ABILITY_GLYPH[slot.key]?.color}
                  passive={!slot.active}
                  label={slot.label}
                  hint={slot.active ? slot.hint : `${slot.hint}`}
                  disabled={!slot.active || disabled || dead}
                  highlight={
                    (slot.active && picking?.key === slot.key) ||
                    (slot.key === "teleport" && teleportActive)
                  }
                  onClick={() => handleSlotClick(slot)}
                />
                {/* Popover: scout item list, teleport region picker, ally picker, or HP slider */}
                {picking?.key === slot.key && (
                  <div className="absolute bottom-full left-1/2 z-20 mb-3 w-56 -translate-x-1/2">
                  <div className="panel-ornate p-3 animate-fade-up" style={{ animationDuration: "0.2s" }}>
                    {slot.key === "scout" ? (
                      <>
                        <p className="heading-flourish mb-2 !text-[0.6rem]">Locate item</p>
                        {scoutItems === null && <p className="text-sm italic text-parchment-dim">Revealing…</p>}
                        {scoutItems?.length === 0 && <p className="text-sm italic text-parchment-dim">All items found.</p>}
                        {scoutItems?.map((it) => (
                          <button
                            key={it.item_id}
                            type="button"
                            onClick={() => {
                              onScoutReveal(it.item_id);
                              setPicking(null);
                            }}
                            className="flex w-full items-center gap-2 truncate rounded-md px-2 py-1.5 text-left text-sm text-parchment transition-colors hover:bg-gold/10 hover:text-gold-bright"
                          >
                            <IconGlyph
                              name={ITEM_GLYPH[it.item_id as ItemId]?.glyph ?? "sparkle"}
                              className="h-4 w-4"
                              style={{ color: ITEM_GLYPH[it.item_id as ItemId]?.color }}
                            />
                            {ITEMS[it.item_id as ItemId]?.name || it.item_id}
                          </button>
                        ))}
                      </>
                    ) : slot.mode === "target-slider" && sliderAlly ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setSliderAlly(null)}
                          className="mb-2 flex items-center gap-1 font-display text-[0.65rem] uppercase tracking-[0.1em] text-parchment-dim hover:text-gold-bright"
                        >
                          <IconGlyph name="chevronLeft" className="h-3 w-3" /> {sliderAlly.username}
                        </button>
                        <TransferSlider
                          healer={player}
                          ally={sliderAlly}
                          onConfirm={(amt) => {
                            onUseAbility(slot.key, sliderAlly.id, String(amt));
                            closePopovers();
                          }}
                        />
                      </>
                    ) : (
                      <>
                        <p className="heading-flourish mb-2 !text-[0.6rem]">Choose ally</p>
                        {allies.length === 0 && <p className="text-sm italic text-parchment-dim">No allies.</p>}
                        {allies.map((ally) => {
                          const ok = slot.key === "revive" ? ally.hp <= 0 : ally.hp > 0;
                          return (
                            <button
                              key={ally.id}
                              type="button"
                              disabled={!ok}
                              onClick={() => {
                                if (slot.mode === "target-slider") setSliderAlly(ally);
                                else {
                                  onUseAbility(slot.key, ally.id);
                                  closePopovers();
                                }
                              }}
                              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-parchment transition-colors hover:bg-gold/10 disabled:cursor-not-allowed disabled:opacity-30"
                            >
                              <Portrait role={ally.role} size={24} dead={ally.hp <= 0} />
                              <span className="min-w-0 flex-1 truncate">{ally.username}</span>
                              <span className="ml-2 shrink-0 font-display text-xs text-[#ff8a8a]">{ally.hp} HP</span>
                            </button>
                          );
                        })}
                      </>
                    )}
                  </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="mb-2 hidden h-16 w-px self-center bg-gradient-to-b from-transparent via-gold/50 to-transparent sm:block" />

        {/* Items */}
        <div className="flex flex-col items-start gap-1">
          <span className="flex items-center gap-1.5 px-1 font-display text-[0.6rem] uppercase tracking-[0.18em] text-gold/80">
            <IconGlyph name="bag" className="h-3 w-3" /> Items
          </span>
          <div className="flex gap-1.5">
            {itemCount === 0 && (
              <div className="flex h-[74px] w-36 items-center justify-center rounded-xl border border-dashed border-gold/25 px-2 text-center text-sm italic text-parchment-dim/60">
                No items yet
              </div>
            )}
            {player.inventory.map((itemId, i) => {
              const item = ITEMS[itemId];
              const usable = ACTIVE_ITEMS.has(itemId) && !disabled && !dead;
              return (
                <Slot
                  key={`${itemId}-${i}`}
                  icon={<IconGlyph name={ITEM_GLYPH[itemId]?.glyph ?? "potion"} className="h-6 w-6" />}
                  accent={ITEM_GLYPH[itemId]?.color}
                  passive={!ACTIVE_ITEMS.has(itemId)}
                  label={item?.name || itemId}
                  hint={itemHint(itemId, player.role)}
                  disabled={!usable}
                  onClick={() => onUseItem(itemId)}
                />
              );
            })}
          </div>
        </div>

        {/* Close */}
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            closePopovers();
          }}
          className="medallion absolute -right-3 -top-3 !h-8 !w-8"
          title="Close"
          aria-label="Close"
        >
          <IconGlyph name="close" className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
