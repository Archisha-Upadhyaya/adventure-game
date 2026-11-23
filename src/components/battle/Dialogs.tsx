"use client";

import { useEffect } from "react";
import type { ReactNode } from "react";
import type { Player } from "@/types/game";
import { MAX_HP } from "@/types/game";
import { battleItemInfo, roleColor, roleNames } from "./constants";
import { Portrait } from "./Hud";

function DialogShell({ title, subtitle, onCancel, children, wide }: { title: string; subtitle?: string; onCancel: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]" onClick={onCancel}>
      <div className={`panel-ornate bt-dialog w-full p-5 ${wide ? "max-w-2xl" : "max-w-md"}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <h3 className="font-display text-gilded text-center text-xl tracking-[0.12em]">{title}</h3>
        {subtitle && <p className="mt-1 text-center text-sm italic text-parchment-dim">{subtitle}</p>}
        <div className="rune-divider my-3" />
        {children}
        <button type="button" onClick={onCancel} className="btn-ghost font-display mt-4 w-full py-2 text-xs uppercase tracking-[0.2em]">
          Cancel
        </button>
      </div>
    </div>
  );
}

export function TargetPicker({ title, targets, onPick, onCancel }: { title: string; targets: Player[]; onPick: (id: string) => void; onCancel: () => void }) {
  return (
    <DialogShell title={title} onCancel={onCancel} wide={targets.length > 3}>
      {targets.length === 0 && <p className="text-center text-sm italic text-parchment-dim">No valid allies.</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {targets.map((h) => {
          const color = roleColor(h.role);
          const max = MAX_HP + (h.max_hp_bonus ?? 0);
          const dead = h.hp <= 0;
          const ratio = Math.max(0, Math.min(1, h.hp / max));
          return (
            <button
              key={h.id}
              type="button"
              onClick={() => onPick(h.id)}
              className="group relative overflow-hidden rounded-xl border bg-[#0b0710] p-2 text-left transition hover:-translate-y-0.5"
              style={{ borderColor: `${color}88`, boxShadow: `0 0 0 1px #000, 0 8px 20px -10px ${color}` }}
            >
              <div className="relative mx-auto h-24 w-20 overflow-hidden rounded-lg" style={{ background: `radial-gradient(circle at 50% 80%, ${color}55, transparent 70%)`, filter: dead ? "grayscale(1) brightness(.6)" : undefined }}>
                <Portrait role={h.role} name={h.username} />
              </div>
              <div className="font-display mt-1.5 truncate text-center text-xs text-parchment group-hover:text-gold-bright">{h.username}</div>
              <div className="text-center text-[10px] uppercase tracking-wider" style={{ color }}>{roleNames[h.role ?? ""] ?? "Hero"}</div>
              <div className="mt-1 h-1.5 rounded-full bg-black/70">
                <div className="h-full rounded-full" style={{ width: `${ratio * 100}%`, background: dead ? "#52525b" : ratio > 0.5 ? "#22c55e" : ratio > 0.25 ? "#f59e0b" : "#ef4444" }} />
              </div>
              <div className="mt-0.5 text-center font-mono text-[10px] text-parchment-dim">{dead ? "Fallen" : `HP ${h.hp}/${max}`}</div>
              <span className="pointer-events-none absolute inset-0 rounded-xl opacity-0 transition group-hover:opacity-100" style={{ boxShadow: `inset 0 0 22px ${color}66` }} />
            </button>
          );
        })}
      </div>
    </DialogShell>
  );
}

function ChoiceButton({ title, desc, accent, onClick }: { title: string; desc: string; accent: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full rounded-xl border bg-[#0b0710]/90 px-4 py-3 text-left transition hover:-translate-y-0.5"
      style={{ borderColor: `${accent}66`, boxShadow: `0 0 0 1px #000` }}
    >
      <span className="font-display block text-sm tracking-wide text-parchment group-hover:text-gold-bright">{title}</span>
      <span className="text-xs text-parchment-dim">{desc}</span>
    </button>
  );
}

export function RogueChoiceDialog({ onChoose, onCancel }: { onChoose: (c: "untargetable" | "crit") => void; onCancel: () => void }) {
  return (
    <DialogShell title="Shadow Veil" subtitle="Choose one" onCancel={onCancel}>
      <div className="flex flex-col gap-3">
        <ChoiceButton title="Become Untargetable" desc="The next boss attack will not hit you." accent="#5eead4" onClick={() => onChoose("untargetable")} />
        <ChoiceButton title="Guaranteed Critical Strike" desc="Next attack deals 1.5x damage." accent="#ef4444" onClick={() => onChoose("crit")} />
      </div>
    </DialogShell>
  );
}

export function ItemPicker({ items, onPick, onCancel }: { items: string[]; onPick: (id: string) => void; onCancel: () => void }) {
  return (
    <DialogShell title="Satchel" subtitle="Use an item" onCancel={onCancel}>
      <div className="flex flex-col gap-2">
        {items.map((id) => {
          const info = battleItemInfo[id];
          if (!info) return null;
          return <ChoiceButton key={id} title={info.name} desc={info.desc} accent="#f59e0b" onClick={() => onPick(id)} />;
        })}
      </div>
    </DialogShell>
  );
}

export function MysticPotionDialog({ onChoose, onCancel }: { onChoose: (c: "damage" | "max_hp" | "boss_roll") => void; onCancel: () => void }) {
  return (
    <DialogShell title="Mystic Potion" subtitle="Choose a permanent bonus" onCancel={onCancel}>
      <div className="flex flex-col gap-3">
        <ChoiceButton title="+2 Damage" desc="Permanently increase your base damage by 2." accent="#ef4444" onClick={() => onChoose("damage")} />
        <ChoiceButton title="+10 Max HP" desc="Permanently increase your max HP by 10." accent="#22c55e" onClick={() => onChoose("max_hp")} />
        <ChoiceButton title="+1 Boss Roll" desc="Permanently increase your boss roll bonus by 1." accent="#8b5cf6" onClick={() => onChoose("boss_roll")} />
      </div>
    </DialogShell>
  );
}
