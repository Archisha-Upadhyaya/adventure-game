"use client";

import { useState } from "react";
import { ITEMS } from "@/data/game-rules";
import { MAX_HP } from "@/types/game";
import type { Player, RoleId, ItemId } from "@/types/game";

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
    { key: "teleport", label: "Teleport", icon: "✨", active: true, mode: "self", hint: "Toggle ON, then move any distance for a flat stamina toll. Each teleport used costs more — 5, then 10, then 15… Toggle OFF to move normally." },
    { key: "rewind", label: "Rewind", icon: "⏪", active: true, mode: "self", hint: "Undo your last move — return to the state before it" },
  ],
  HEALER: [
    { key: "transfer-hp", label: "Mend Ally", icon: "➕", active: true, mode: "target-slider", hint: "Give some of your HP to an ally (drag to choose how much)" },
    { key: "revive", label: "Revive", icon: "✟", active: true, mode: "target", hint: "Bring one fallen ally back to full HP (once per game)" },
  ],
  ROGUE: [
    { key: "scout", label: "Scout", icon: "🔍", active: true, mode: "self", hint: "Pick an unfound item to reveal which region holds it (once per game)" },
    { key: "swift_step", label: "Swift Step", icon: "👟", active: false, mode: "self", hint: "Always on · each region crossed costs only 3 stamina" },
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
// bonus (toxic defense, rerolls, forest healing, auto toxic-absorb) — shown in the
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
}: {
  icon: string;
  label: string;
  hint: string;
  disabled: boolean;
  highlight?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      title={hint}
      className={`group relative flex w-20 shrink-0 flex-col items-center gap-1 rounded-lg border px-2 py-2 text-center transition-colors ${
        disabled
          ? "cursor-not-allowed border-zinc-800 bg-zinc-900/50 opacity-50"
          : highlight
          ? "border-amber-500/60 bg-amber-500/10 hover:bg-amber-500/20"
          : "border-zinc-700 bg-zinc-800/70 hover:border-zinc-500 hover:bg-zinc-700/70"
      }`}
    >
      <span className="text-2xl leading-none">{icon}</span>
      <span className="w-full truncate text-[10px] font-medium text-zinc-200">{label}</span>
      <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden w-48 -translate-x-1/2 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[10px] leading-snug text-zinc-300 group-hover:block">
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
  const allyAfter = Math.min(MAX_HP, ally.hp + amount);

  const Bar = ({ value, color }: { value: number; color: string }) => (
    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
      <div className={`h-full ${color}`} style={{ width: `${Math.max(0, Math.min(100, (value / MAX_HP) * 100))}%` }} />
    </div>
  );

  return (
    <div className="space-y-2">
      <div>
        <div className="mb-0.5 flex justify-between text-[10px] text-zinc-400">
          <span>You</span>
          <span className={tooMuch ? "text-red-400" : ""}>{Math.max(0, healerAfter)} HP</span>
        </div>
        <Bar value={tooMuch ? 0 : healerAfter} color={tooMuch ? "bg-red-500" : "bg-rose-400"} />
      </div>
      <div>
        <div className="mb-0.5 flex justify-between text-[10px] text-zinc-400">
          <span>{ally.username}</span>
          <span className="text-emerald-300">{allyAfter} HP</span>
        </div>
        <Bar value={allyAfter} color="bg-emerald-400" />
      </div>
      <input
        type="range"
        min={1}
        max={Math.max(1, healer.hp)}
        value={amount}
        onChange={(e) => setAmount(Number(e.target.value))}
        className="w-full accent-emerald-500"
      />
      <div className="flex items-center justify-between">
        <span className={`text-xs font-semibold ${tooMuch ? "text-red-400" : "text-emerald-300"}`}>
          Give {amount} HP
        </span>
        <button
          type="button"
          disabled={tooMuch || amount <= 0}
          onClick={() => onConfirm(amount)}
          className="rounded bg-emerald-600/30 px-2 py-1 text-xs text-emerald-200 transition-colors hover:bg-emerald-600/50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Confirm
        </button>
      </div>
      {tooMuch && <p className="text-[10px] text-red-400">You can't give more HP than you have.</p>}
    </div>
  );
}

export function ActionBar({
  player,
  players,
  disabled,
  teleportActive,
  onUseAbility,
  onUseItem,
  scoutItems,
  onScoutReveal,
  onScoutCancel,
}: {
  player: Player;
  players: Player[];
  disabled: boolean;
  teleportActive?: boolean;
  onUseAbility: (ability: string, targetPlayerId?: string, choice?: string) => void;
  onUseItem: (itemId: ItemId) => void;
  scoutItems: { item_id: string }[] | null;
  onScoutReveal: (itemId: string) => void;
  onScoutCancel: () => void;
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
        className="fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full border border-zinc-600 bg-zinc-900/90 text-2xl shadow-lg backdrop-blur transition-transform hover:scale-105"
        title="Open abilities & inventory"
      >
        🎒
        {itemCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-xs font-bold text-zinc-950">
            {itemCount}
          </span>
        )}
      </button>
    );
  }

  const allies = players.filter((p) => p.id !== player.id);

  const handleSlotClick = (slot: AbilitySlot) => {
    if (disabled || dead || !slot.active) return;
    // Rogue Scout requests the item list, then shows it in a popover (like the ally list).
    if (slot.key === "scout") {
      const closing = picking?.key === "scout";
      setSliderAlly(null);
      setPicking(closing ? null : slot);
      if (closing) onScoutCancel();
      else onUseAbility("scout");
      return;
    }
    if (slot.mode === "self") {
      onUseAbility(slot.key);
      closePopovers();
    } else {
      // target / target-slider → open the ally popover for this slot
      setSliderAlly(null);
      setPicking(picking?.key === slot.key ? null : slot);
    }
  };

  return (
    <div className="fixed bottom-0 left-1/2 z-40 mb-4 -translate-x-1/2">
      <div className="relative flex items-end gap-3 rounded-2xl border border-zinc-700 bg-zinc-900/90 px-4 py-3 shadow-2xl backdrop-blur-md">
        {/* Abilities */}
        <div className="flex flex-col items-start gap-1">
          <span className="px-1 text-[10px] uppercase tracking-wider text-zinc-500">Abilities</span>
          <div className="flex gap-2">
            {abilities.map((slot) => (
              <div key={slot.key} className="relative">
                <Slot
                  icon={slot.icon}
                  label={slot.label}
                  hint={slot.active ? slot.hint : `${slot.hint}`}
                  disabled={!slot.active || disabled || dead}
                  highlight={
                    (slot.active && picking?.key === slot.key) ||
                    (slot.key === "teleport" && !!teleportActive)
                  }
                  onClick={() => handleSlotClick(slot)}
                />
                {/* Popover: scout item list, ally picker, or HP slider */}
                {picking?.key === slot.key && (
                  <div className="absolute bottom-full left-1/2 z-20 mb-2 w-52 -translate-x-1/2 rounded-lg border border-zinc-700 bg-zinc-950 p-2 shadow-xl">
                    {slot.key === "scout" ? (
                      <>
                        <p className="mb-1 text-[10px] uppercase tracking-wider text-zinc-500">Locate item</p>
                        {scoutItems === null && <p className="text-xs text-zinc-500">Revealing…</p>}
                        {scoutItems?.length === 0 && <p className="text-xs text-zinc-500">All items found.</p>}
                        {scoutItems?.map((it) => (
                          <button
                            key={it.item_id}
                            type="button"
                            onClick={() => {
                              onScoutReveal(it.item_id);
                              setPicking(null);
                            }}
                            className="w-full truncate rounded px-2 py-1 text-left text-xs text-zinc-200 transition-colors hover:bg-zinc-800"
                          >
                            {ITEMS[it.item_id as ItemId]?.name || it.item_id}
                          </button>
                        ))}
                      </>
                    ) : slot.mode === "target-slider" && sliderAlly ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setSliderAlly(null)}
                          className="mb-1 text-[10px] text-zinc-500 hover:text-zinc-300"
                        >
                          ← {sliderAlly.username}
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
                        <p className="mb-1 text-[10px] uppercase tracking-wider text-zinc-500">Choose ally</p>
                        {allies.length === 0 && <p className="text-xs text-zinc-500">No allies.</p>}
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
                              className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs text-zinc-200 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-30"
                            >
                              <span className="truncate">{ally.username}</span>
                              <span className="ml-2 shrink-0 text-zinc-500">{ally.hp} HP</span>
                            </button>
                          );
                        })}
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="mb-1 h-14 w-px bg-zinc-700/70" />

        {/* Items */}
        <div className="flex flex-col items-start gap-1">
          <span className="px-1 text-[10px] uppercase tracking-wider text-zinc-500">Items</span>
          <div className="flex gap-2">
            {itemCount === 0 && (
              <div className="flex h-[58px] w-32 items-center justify-center rounded-lg border border-dashed border-zinc-700 px-2 text-center text-[10px] text-zinc-600">
                No items yet
              </div>
            )}
            {player.inventory.map((itemId, i) => {
              const item = ITEMS[itemId];
              const usable = ACTIVE_ITEMS.has(itemId) && !disabled && !dead;
              return (
                <Slot
                  key={`${itemId}-${i}`}
                  icon="🧪"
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
          className="absolute -top-3 -right-3 flex h-7 w-7 items-center justify-center rounded-full border border-zinc-600 bg-zinc-900 text-sm text-zinc-400 hover:text-white"
          title="Close"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
