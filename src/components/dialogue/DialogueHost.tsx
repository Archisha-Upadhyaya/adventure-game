"use client";

import { useEffect, useRef, useState } from "react";
import type { GameStateSnapshot, Player, QuestInstance } from "@/types/game";
import {
  CRONE_ARRIVAL,
  CRONE_ARRIVAL_MESSAGE_MARKER,
  CRONE_HINT_INTROS,
  CRONE_OUTROS,
  NPCS,
  fillTokens,
  getQuestDialogue,
  pickRandom,
  type TokenContext,
} from "@/data/npc-dialogues";
import { DialogueScene, type SceneChoice } from "./DialogueScene";
import { useDialogue, type HeroInfo, type QueuedLine } from "./useDialogue";
import { DIALOGUE_EVENT, type DialogueEventDetail } from "./events";
import { RewardCard } from "./RewardCard";
import { fetchNpcReply, historyFromMessages } from "./npcChat";
import { regionInfo, vagueRegionHint } from "./regionInfo";
import { toQueued } from "./QuestDialogue";

type BeatData =
  | { kind: "clue"; quest: QuestInstance; player: Player }
  | { kind: "complete"; quest: QuestInstance; player: Player; rewardText: string }
  | { kind: "crone"; message: string; arrival: boolean; player: Player | null };
type Beat = BeatData & { id: number };

export interface DialogueHostProps {
  gameState: GameStateSnapshot | null;
  currentPlayer: Player | null;
  localMode: boolean;
  /** Called by "Ask for a reading" when meeting the old lady (should emit "old-lady:speak"). */
  onOldLadySpeak?: () => void;
  /** Hold beats while something else (e.g. a quest offer) is on screen. */
  paused?: boolean;
}

/**
 * Turns quest clues, quest completions and the wandering old lady into short
 * dialogue scenes. useGameSocket dispatches a cancelable window event; we
 * preventDefault() when we take it, which suppresses the hook's toast.
 */
export function DialogueHost({ gameState, currentPlayer, localMode, onOldLadySpeak, paused }: DialogueHostProps) {
  const [beats, setBeats] = useState<Beat[]>([]);
  const live = useRef({ gameState, currentPlayer, localMode });
  const nextId = useRef(1);
  useEffect(() => {
    live.current = { gameState, currentPlayer, localMode };
  });

  useEffect(() => {
    const onEvt = (e: Event) => {
      const d = (e as CustomEvent<DialogueEventDetail>).detail;
      if (!d) return;
      const { gameState: gs, currentPlayer: me, localMode: local } = live.current;
      const enqueue = (b: BeatData) => {
        const beat: Beat = { ...b, id: nextId.current++ };
        setBeats((q) => [...q, beat]);
        e.preventDefault();
      };

      if (d.kind === "old-lady") {
        const player = gs?.players.find((p) => p.id === d.player_id) ?? me;
        enqueue({ kind: "crone", message: d.message, arrival: d.message.includes(CRONE_ARRIVAL_MESSAGE_MARKER), player: player ?? null });
        return;
      }

      if (d.kind === "region-action" && gs) {
        const player = gs.players.find((p) => p.id === d.player_id);
        const isLocal = local ? !!player : d.player_id === me?.id;
        if (!player || !isLocal) return;
        for (const q of gs.quests ?? []) {
          if ((q.clue_text && d.message === q.clue_text) || d.message === `Clue found: ${q.title}`) {
            enqueue({ kind: "clue", quest: q, player });
            return;
          }
          const prefix = `${q.final_text} — Reward: `;
          if (q.final_text && d.message.startsWith(prefix)) {
            enqueue({ kind: "complete", quest: q, player, rewardText: d.message.slice(prefix.length) || q.reward.label });
            return;
          }
        }
      }
    };
    window.addEventListener(DIALOGUE_EVENT, onEvt);
    return () => window.removeEventListener(DIALOGUE_EVENT, onEvt);
  }, []);

  const beat = beats[0];
  if (!beat || paused) return null;
  const close = () => setBeats((q) => q.filter((b) => b.id !== beat.id));

  if (beat.kind === "clue") return <ClueBeat key={beat.id} beat={beat} onClose={close} />;
  if (beat.kind === "complete") return <CompleteBeat key={beat.id} beat={beat} onClose={close} />;
  return <CroneBeat key={beat.id} beat={beat} onClose={close} onSpeak={onOldLadySpeak} />;
}

function heroOf(p: Player | null): HeroInfo | null {
  return p ? { name: p.username, role: p.role } : null;
}

function useOpening(push: (l: QueuedLine[]) => void, lines: () => QueuedLine[]) {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    push(lines());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

// ── Clue: the hero's inner monologue ───────────────────────────────────────
function ClueBeat({ beat, onClose }: { beat: Extract<Beat, { kind: "clue" }>; onClose: () => void }) {
  const tree = getQuestDialogue(beat.quest.template_id);
  const region = regionInfo(beat.player.region_id);
  const tokens: TokenContext = { next: vagueRegionHint(beat.quest.final_region_id), title: beat.quest.title, region: region.name };
  const ctl = useDialogue({ pitch: 260 });
  useOpening(ctl.push, () => [
    { speaker: "npc", text: fillTokens(tree.clueIntro, tokens), expr: "grim" },
    { speaker: "narrator", text: beat.quest.clue_text || `A clue for ${beat.quest.title}.` },
    { speaker: "npc", text: fillTokens(tree.clueOutro, tokens), expr: "neutral" },
  ]);
  const choices: SceneChoice[] = [{ id: "on", label: "Press on", onPick: onClose }];
  return (
    <DialogueScene
      speaker={{ kind: "hero", role: beat.player.role }}
      name={beat.player.username}
      title={`${beat.quest.title} · a clue in ${region.name}`}
      regionType={region.type}
      ctl={ctl}
      choices={choices}
      onEscape={onClose}
    />
  );
}

// ── Completion: thanks + reward reveal ─────────────────────────────────────
function CompleteBeat({ beat, onClose }: { beat: Extract<Beat, { kind: "complete" }>; onClose: () => void }) {
  const tree = getQuestDialogue(beat.quest.template_id);
  const npc = NPCS[tree.completion.speaker];
  const region = regionInfo(beat.player.region_id);
  const hero = heroOf(beat.player);
  const tokens: TokenContext = {
    final: beat.quest.final_text,
    region: region.name,
    hero: beat.player.username,
    role: beat.player.role?.toLowerCase(),
    reward: beat.rewardText,
    title: beat.quest.title,
  };
  const ctl = useDialogue({ pitch: npc.pitch });
  useOpening(ctl.push, () => toQueued(tree.completion.lines, tokens, hero));
  return (
    <DialogueScene
      speaker={{ kind: "npc", portrait: npc.portrait, accent: npc.accent }}
      name={npc.name}
      title={`${npc.title} · ${beat.quest.title} complete`}
      regionType={region.type}
      ctl={ctl}
      hero={hero}
      choices={[{ id: "claim", label: "Claim your reward", tone: "accept", onPick: onClose }]}
      footer={<RewardCard label={beat.rewardText} questTitle={beat.quest.title} />}
      onEscape={onClose}
    />
  );
}

// ── Old Mother Wren ────────────────────────────────────────────────────────
function CroneBeat({ beat, onClose, onSpeak }: {
  beat: Extract<Beat, { kind: "crone" }>;
  onClose: () => void;
  onSpeak?: () => void;
}) {
  const npc = NPCS.crone;
  const region = regionInfo(beat.player?.region_id);
  const hero = heroOf(beat.player);
  const ctl = useDialogue({ pitch: npc.pitch });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useOpening(ctl.push, () =>
    beat.arrival
      ? toQueued(CRONE_ARRIVAL, {}, hero)
      : [
          ...toQueued(pickRandom(CRONE_HINT_INTROS), {}, hero),
          { speaker: "npc", text: beat.message, expr: "neutral" },
          ...toQueued([pickRandom(CRONE_OUTROS)], {}, hero),
        ],
  );

  const ask = async (question: string) => {
    const history = historyFromMessages(ctl.messages);
    ctl.push([{ speaker: "hero", text: question, hero: hero ?? undefined }]);
    ctl.setThinking(true);
    const reply = await fetchNpcReply({ npcId: "crone", regionName: region.name, regionType: region.type ?? undefined, heroRole: beat.player?.role }, history, question);
    if (!mounted.current) return;
    ctl.setThinking(false);
    ctl.push([{ speaker: "npc", text: reply, expr: "neutral" }]);
  };

  const choices: SceneChoice[] = beat.arrival
    ? [
        ...(onSpeak
          ? [{ id: "read", label: "Ask her to read the bones", hint: "1 AP", tone: "accept" as const, onPick: () => { onClose(); onSpeak(); } }]
          : []),
        { id: "walk", label: "Walk on", onPick: onClose },
      ]
    : [{ id: "leave", label: "Leave her to her bones", onPick: onClose }];

  return (
    <DialogueScene
      speaker={{ kind: "npc", portrait: npc.portrait, accent: npc.accent }}
      name={npc.name}
      title={`${npc.title} · ${region.name}`}
      regionType={region.type}
      ctl={ctl}
      hero={hero}
      choices={choices}
      onAsk={ask}
      askPlaceholder="Ask the crone something…"
      onEscape={onClose}
    />
  );
}
