"use client";

import type { Player, GameStateSnapshot } from "@/types/game";
import { OrnateModal } from "@/components/ui/OrnatePanel";
import { RuneButton } from "@/components/ui/RuneButton";
import { Portrait, RoleBadge } from "@/components/ui/Portrait";

interface BattleVotingModalProps {
  gameState: GameStateSnapshot;
  localMode: boolean;
  localBattleVotingIdx: number;
  bossBattleVotes: { votes: number; total: number };
  currentPlayer: Player | null;
  emit: (event: any, ...args: any[]) => void;
  onAcceptLocal: () => void;
  onDeclineLocal: () => void;
}

export function BattleVotingModal({
  gameState, localMode, localBattleVotingIdx, bossBattleVotes,
  currentPlayer, emit, onAcceptLocal, onDeclineLocal,
}: BattleVotingModalProps) {
  const alive = gameState.players.filter((p) => p.hp > 0);
  return (
    <OrnateModal title="Final Battle Approaches" subtitle="Each hero must decide whether to fight." icon="skull" tone="blood" className="max-w-md">
      <div className="space-y-2 pt-1">
        {alive.map((player, i) => {
          let status: "voted" | "deciding" | "waiting" = "waiting";
          if (localMode) {
            if (i < localBattleVotingIdx) status = "voted";
            else if (i === localBattleVotingIdx) status = "deciding";
          } else {
            if (bossBattleVotes.votes > 0) status = "waiting";
          }
          const isVoted = status === "voted";
          const isDeciding = status === "deciding";
          const c = isVoted ? "#5ee08a" : isDeciding ? "#d4a24c" : "rgba(212,162,76,0.18)";
          return (
            <div
              key={player.id}
              className="flex items-center gap-3 rounded-lg border bg-black/40 px-3 py-2 transition-colors"
              style={{ borderColor: c, boxShadow: isDeciding ? "0 0 18px -6px #d4a24c" : undefined }}
            >
              <Portrait role={player.role} size={36} active={isDeciding} />
              <div className="min-w-0 flex-1">
                <p className={`truncate font-display text-sm font-semibold ${isDeciding ? "text-gold-bright" : isVoted ? "text-verdant" : "text-parchment-dim"}`}>
                  {player.username}
                </p>
                <RoleBadge role={player.role} />
              </div>
              {isVoted && <span className="font-display text-[0.65rem] uppercase tracking-[0.12em] text-verdant">Accepted</span>}
              {isDeciding && <span className="font-display text-[0.65rem] uppercase tracking-[0.12em] text-gold-bright animate-glow-pulse">Deciding...</span>}
              {!isVoted && !isDeciding && <span className="font-display text-[0.65rem] uppercase tracking-[0.12em] text-parchment-dim/50">Waiting</span>}
            </div>
          );
        })}
      </div>

      {!localMode && (
        <p className="mt-3 text-center font-display text-xs tracking-[0.1em] text-parchment-dim">
          {bossBattleVotes.votes}/{bossBattleVotes.total} heroes have accepted
        </p>
      )}

      <div className="rune-divider my-4" />

      {localMode ? (
        localBattleVotingIdx < alive.length && (
          <div className="text-center">
            <p className="mb-3 text-parchment">
              <span className="font-display font-semibold text-gold-bright">{alive[localBattleVotingIdx]?.username}</span>, will you fight?
            </p>
            <div className="flex gap-3">
              <RuneButton tone="gold" icon="swords" onClick={onAcceptLocal} className="flex-1">
                Accept Battle
              </RuneButton>
              <RuneButton tone="ghost" onClick={onDeclineLocal} className="flex-1">
                Decline
              </RuneButton>
            </div>
          </div>
        )
      ) : (
        <div className="text-center">
          <p className="mb-3 text-parchment">
            Will you fight, <span className="font-display font-semibold text-gold-bright">{currentPlayer?.username}</span>?
          </p>
          <div className="flex gap-3">
            <RuneButton tone="gold" icon="swords" onClick={() => emit("boss-battle:accept" as any)} className="flex-1">
              Accept Battle
            </RuneButton>
            <RuneButton tone="ghost" onClick={onDeclineLocal} className="flex-1">
              Decline
            </RuneButton>
          </div>
        </div>
      )}
    </OrnateModal>
  );
}
