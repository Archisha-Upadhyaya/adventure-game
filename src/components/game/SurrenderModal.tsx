"use client";

import type { Player } from "@/types/game";
import { OrnateModal } from "@/components/ui/OrnatePanel";
import { RuneButton } from "@/components/ui/RuneButton";
import { StatBar } from "@/components/ui/StatBar";

interface SurrenderModalProps {
  currentPlayer: Player;
  onConfirm: () => void;
  onCancel: () => void;
}

const surrenderMessages = [
  "The treasure is still out there, waiting to be claimed...",
  "Your comrades are still fighting the darkness.",
  "The Schattenreich will not forgive desertion.",
  "Is this truly the end of your journey?",
  "Others still believe victory is possible.",
  "The villain grows stronger while you falter.",
  "Your blade still has strength. Why rest it now?",
  "The road was long, but the end is not yet written.",
];

export function SurrenderModal({ currentPlayer, onConfirm, onCancel }: SurrenderModalProps) {
  const msg = surrenderMessages[Math.floor(Math.random() * surrenderMessages.length)];
  return (
    <OrnateModal title="Surrender?" subtitle="Lay down your arms and leave the fight" icon="flag" tone="blood" onClose={onCancel} className="max-w-sm">
      <div className="space-y-4 pt-1">
        <StatBar value={currentPlayer.hp} max={100 + (currentPlayer.max_hp_bonus ?? 0)} variant="hp" label="Remaining HP" />
        <p className="text-center text-parchment">
          You have <span className="font-semibold text-[#ff8a8a]">{currentPlayer.hp} HP</span> remaining.
        </p>
        <blockquote className="rounded-lg border border-gold/15 bg-black/40 px-4 py-3 text-center italic text-parchment-dim">
          &ldquo;{msg}&rdquo;
        </blockquote>
        <div className="flex gap-3">
          <RuneButton tone="gold" icon="swords" onClick={onCancel} className="flex-1">
            Fight On
          </RuneButton>
          <RuneButton tone="blood" icon="flag" onClick={onConfirm} className="flex-1">
            Surrender
          </RuneButton>
        </div>
      </div>
    </OrnateModal>
  );
}
