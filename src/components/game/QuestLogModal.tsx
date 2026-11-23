"use client";

import type { Player, QuestInstance } from "@/types/game";
import regionsData from "@/data/regions.json";
import { OrnateModal } from "@/components/ui/OrnatePanel";
import { IconGlyph } from "@/components/ui/IconGlyph";

interface QuestLogModalProps {
  currentPlayer: Player;
  gameState: { quests: QuestInstance[] };
  onClose: () => void;
}

function compassHint(regionId: string) {
  const region = (regionsData.regions as any[]).find((r: any) => r.id === regionId);
  if (!region) return "";
  const c = region.center;
  const ns = c.y < 305 ? "north" : c.y > 530 ? "south" : "";
  const ew = c.x < 450 ? "west" : c.x > 720 ? "east" : "";
  return `${ns}${ns && ew ? "-" : ""}${ew}` || "central";
}

function vagueHint(regionId: string) {
  const region = (regionsData.regions as any[]).find((r: any) => r.id === regionId);
  if (!region) return "somewhere";
  const dir = compassHint(regionId);
  const typeMap: Record<string, string> = {
    forest: "forest", frozen: "frozen wastes", volcano: "volcanic lands",
    mountains: "mountains", plateau: "high ground", swamp: "boglands",
    desert: "deserts", beach: "coastal lands", hilly: "hills",
    shrine: "ancient site", village: "settlement",
  };
  const terrain = typeMap[region.type] ?? "wilds";
  return `${dir} ${terrain}`;
}

function getRegionName(id: string) {
  return (regionsData.regions as any[]).find((r) => r.id === id)?.name ?? `Region ${id}`;
}

export function QuestLogModal({ currentPlayer, gameState, onClose }: QuestLogModalProps) {
  const quests = gameState.quests.filter((quest) =>
    (currentPlayer.quest_states ?? []).some((s) => s.quest_id === quest.id)
  );
  return (
    <OrnateModal title="Quest Log" subtitle="Deeds sworn, debts owed" icon="scroll" onClose={onClose} className="max-w-lg">
      <div className="space-y-3 pt-1">
        {quests.length === 0 && (
          <p className="py-6 text-center italic text-parchment-dim/70">No quests have been sworn yet.</p>
        )}
        {quests.map((quest, qi) => {
          const state = (currentPlayer.quest_states ?? []).find((s) => s.quest_id === quest.id);
          const isAccepted = state?.status === "accepted";
          const isComplete = state?.status === "completed";
          const isRejected = state?.status === "rejected";
          const stage = state?.stage ?? 0;
          const hasClue = state?.clue_received ?? false;
          const accent = isComplete ? "#5ee08a" : isAccepted ? "#d4a24c" : "#c0262d";
          return (
            <div
              key={quest.id}
              className="relative overflow-hidden rounded-lg border bg-black/40 p-3.5 pl-4 animate-fade-up"
              style={{ borderColor: `${accent}55`, animationDelay: `${qi * 60}ms`, opacity: isRejected ? 0.7 : 1 }}
            >
              <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: accent, boxShadow: `0 0 8px ${accent}88` }} />
              <div className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2 font-display text-sm font-semibold tracking-[0.04em]" style={{ color: isComplete ? "#86efac" : isAccepted ? "#f3d27a" : "#ff8a8a" }}>
                  <IconGlyph name={isComplete ? "check" : isAccepted ? "scroll" : "close"} className="h-4 w-4 shrink-0" />
                  <span className={`truncate ${isRejected ? "line-through" : ""}`}>{quest.title}</span>
                </span>
                {isComplete ? (
                  <span className="shrink-0 font-display text-[0.6rem] uppercase tracking-[0.14em] text-verdant">Done</span>
                ) : isAccepted ? (
                  <span className="flex shrink-0 items-center gap-1" title={`Stage ${stage}/2`}>
                    {[1, 2].map((n) => (
                      <span
                        key={n}
                        className="inline-block h-2 w-2 rotate-45 rounded-[1px]"
                        style={{ background: stage >= n ? "#d4a24c" : "rgba(212,162,76,0.15)", boxShadow: stage >= n ? "0 0 5px #d4a24c88" : undefined }}
                      />
                    ))}
                    <span className="ml-1 font-display text-[0.6rem] text-parchment-dim">Stage {stage}/2</span>
                  </span>
                ) : (
                  <span className="shrink-0 font-display text-[0.6rem] uppercase tracking-[0.14em] text-[#ff8a8a]">Rejected</span>
                )}
              </div>
              {!isRejected && !isComplete && (
                <p className="mt-1.5 text-sm italic text-parchment-dim">&ldquo;{quest.giver_text}&rdquo;</p>
              )}
              {isAccepted && (
                <div className="mt-2 space-y-1 border-t border-gold/10 pt-2 text-sm text-parchment-dim">
                  {stage === 1 && !hasClue && (
                    <>
                      <p>Objective: <span className="text-parchment">{quest.hidden_objective}</span></p>
                      <p>Search <span className="italic text-gold-bright/90">{vagueHint(quest.clue_region_id)}</span> for clues</p>
                    </>
                  )}
                  {stage === 1 && hasClue && (
                    <>
                      <p>Clue found: <span className="text-parchment">{quest.clue_text}</span></p>
                      <p>The trail leads <span className="italic text-gold-bright/90">{vagueHint(quest.final_region_id)}</span> — Search to complete</p>
                    </>
                  )}
                  {stage >= 2 && !isComplete && (
                    <>
                      <p>Clue: <span className="text-parchment">{quest.clue_text}</span></p>
                      <p>Search <span className="italic text-gold-bright/90">{vagueHint(quest.final_region_id)}</span> to complete the quest</p>
                    </>
                  )}
                </div>
              )}
              {isComplete && <p className="mt-1.5 text-sm text-verdant/80">{quest.final_text}</p>}
              {isRejected && <p className="mt-1.5 text-sm text-[#ff8a8a]/70">Quest declined.</p>}
            </div>
          );
        })}
      </div>
      <button onClick={onClose} className="btn-ghost mt-5 w-full py-2.5 font-display text-xs uppercase tracking-[0.14em]">
        Close
      </button>
    </OrnateModal>
  );
}
