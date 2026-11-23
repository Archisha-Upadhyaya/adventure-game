"use client";

import { useEffect, useRef, useState } from "react";
import type { GameStateSnapshot, Player, QuestInstance, QuestReward } from "@/types/game";
import {
  NPCS,
  fillTokens,
  getQuestDialogue,
  pickRandom,
  type DialogueChoice,
  type DialogueLine,
  type TokenContext,
} from "@/data/npc-dialogues";
import { DialogueScene, type SceneChoice } from "./DialogueScene";
import { useDialogue, type HeroInfo, type QueuedLine } from "./useDialogue";
import { fetchNpcReply, historyFromMessages } from "./npcChat";
import { regionInfo } from "./regionInfo";

export interface QuestDialogueProps {
  questOffer: { quest: QuestInstance; reward: QuestReward };
  gameState: GameStateSnapshot;
  currentPlayer: Player | null;
  localMode: boolean;
  questRespondedPlayers: Set<string>;
  questAccepted: boolean;
  emit: (event: any, ...args: any[]) => void;
  /** Hide the conversation locally (hotseat: once the active player has answered). */
  onDismiss: () => void;
}

type Decision = "accept" | "decline";

export function toQueued(lines: DialogueLine[], tokens: TokenContext, hero: HeroInfo | null): QueuedLine[] {
  return lines.map((l) => ({
    speaker: l.speaker ?? "npc",
    text: fillTokens(l.text, tokens),
    expr: l.expr,
    hero: l.speaker === "hero" ? hero ?? undefined : undefined,
  }));
}

export function QuestDialogue({
  questOffer,
  gameState,
  currentPlayer,
  localMode,
  questRespondedPlayers,
  questAccepted,
  emit,
  onDismiss,
}: QuestDialogueProps) {
  const { quest, reward } = questOffer;
  const tree = getQuestDialogue(quest.template_id);
  const npc = NPCS[tree.giver];
  const region = regionInfo(quest.giver_region_id);
  const hero: HeroInfo | null = currentPlayer ? { name: currentPlayer.username, role: currentPlayer.role } : null;
  const tokens: TokenContext = {
    region: region.name,
    giver: quest.giver_text,
    reward: reward.label,
    title: quest.title,
    hero: currentPlayer?.username,
    role: currentPlayer?.role?.toLowerCase(),
  };

  const ctl = useDialogue({ pitch: npc.pitch });
  const [nodeId, setNodeId] = useState<string>("hub");
  const [visited, setVisited] = useState<string[]>([]);
  const [reaction, setReaction] = useState<{ kind: Decision; playerId: string | null } | null>(null);
  const [sent, setSent] = useState<{ kind: Decision; playerId: string | null } | null>(null);
  const [stale, setStale] = useState(false);
  const mounted = useRef(true);

  // Opening lines (guarded against StrictMode's double effect).
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    ctl.push(toQueued(tree.greeting, tokens, hero));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // If the server never answers (error toast), let the player choose again.
  useEffect(() => {
    if (!sent) return;
    const t = setTimeout(() => setStale(true), 5000);
    return () => clearTimeout(t);
  }, [sent]);

  // ── who may answer (mirrors the original QuestOfferModal) ────────────────
  const statusOf = (p: Player) => {
    const hasAccepted = !!p.quest_states?.some((s) => s.quest_id === quest.id && s.status === "accepted");
    const hasRejected = !!p.quest_states?.some((s) => s.quest_id === quest.id && s.status === "rejected");
    const pending = !stale && sent?.playerId === p.id;
    return { hasAccepted, hasRejected, answered: questRespondedPlayers.has(p.id), pending };
  };
  const myStatus = currentPlayer ? statusOf(currentPlayer) : null;
  const canRespond = localMode
    ? !!myStatus && !questAccepted && !myStatus.hasAccepted && !myStatus.hasRejected && !myStatus.answered && !myStatus.pending
    : !sent || stale;
  const awaitingServer = !!sent && !stale && !localMode;

  // ── actions ──────────────────────────────────────────────────────────────
  const topicsLeft = (exclude: string) => tree.hub.filter((c) => !c.decision && !visited.includes(c.id) && c.id !== exclude);

  const pickTopic = (ch: DialogueChoice) => {
    const target = ch.next && ch.next !== "hub" ? tree.nodes[ch.next] : undefined;
    const lines: QueuedLine[] = [{ speaker: "hero", text: fillTokens(ch.say ?? ch.label, tokens), hero: hero ?? undefined }];
    if (target) lines.push(...toQueued(target.lines, tokens, hero));
    const subLeft = target?.choices?.filter((c) => !visited.includes(c.id)) ?? [];
    const nextNode = target && subLeft.length > 0 ? ch.next! : "hub";
    if (nextNode === "hub" && topicsLeft(ch.id).length === 0) lines.push(...toQueued([pickRandom(tree.hubReturn)], tokens, hero));
    setVisited((v) => [...v, ch.id]);
    setNodeId(nextNode);
    ctl.push(lines);
  };

  const decide = (kind: Decision) => {
    const choice = tree.hub.find((c) => c.decision === kind);
    ctl.push([
      { speaker: "hero", text: fillTokens(choice?.say ?? choice?.label ?? (kind === "accept" ? "I'll do it." : "No."), tokens), hero: hero ?? undefined },
      ...toQueued(kind === "accept" ? tree.onAccept : tree.onDecline, tokens, hero),
    ]);
    setNodeId("hub");
    setReaction({ kind, playerId: currentPlayer?.id ?? null });
  };

  const send = (kind: Decision, playerId: string | null) => {
    emit(kind === "accept" ? "quest:accept" : "quest:reject", { quest_id: quest.id });
    setSent({ kind, playerId });
    setStale(false);
    setReaction(null);
  };

  const ask = async (question: string) => {
    const history = historyFromMessages(ctl.messages);
    ctl.push([{ speaker: "hero", text: question, hero: hero ?? undefined }]);
    ctl.setThinking(true);
    const reply = await fetchNpcReply(
      {
        npcId: tree.giver,
        regionName: region.name,
        regionType: region.type ?? undefined,
        heroRole: currentPlayer?.role,
        quest: { title: quest.title, giverText: quest.giver_text, rewardLabel: reward.label },
      },
      history,
      question,
    );
    if (!mounted.current) return;
    ctl.setThinking(false);
    ctl.push([{ speaker: "npc", text: reply, expr: ctl.expression }]);
  };

  // ── choices ──────────────────────────────────────────────────────────────
  const choices: SceneChoice[] = [];
  if (reaction) {
    choices.push({
      id: "seal",
      label: reaction.kind === "accept" ? "Set out (accept the quest)" : "Walk away (decline the quest)",
      tone: reaction.kind === "accept" ? "accept" : "decline",
      onPick: () => send(reaction.kind, reaction.playerId),
    });
  } else {
    const node = nodeId !== "hub" ? tree.nodes[nodeId] : undefined;
    const sub = node?.choices?.filter((c) => !visited.includes(c.id)) ?? [];
    const topics = sub.length > 0 ? sub : tree.hub.filter((c) => !c.decision && !visited.includes(c.id));
    for (const t of topics) choices.push({ id: t.id, label: t.label, onPick: () => pickTopic(t) });
    if (canRespond && sub.length === 0) {
      for (const d of tree.hub.filter((c) => c.decision)) {
        const kind = d.decision as Decision;
        choices.push({
          id: d.id,
          label: d.label,
          tone: kind,
          hint: localMode && currentPlayer ? `as ${currentPlayer.username}` : kind === "accept" ? "Accept quest" : "Decline quest",
          onPick: () => (stale && sent && !localMode ? send(kind, currentPlayer?.id ?? null) : decide(kind)),
        });
      }
    }
    if (localMode && !canRespond && !questAccepted) {
      choices.push({ id: "leave", label: "Step away from the conversation", onPick: onDismiss });
    }
  }

  // ── footer: hotseat party roster / waiting state ─────────────────────────
  let footer: React.ReactNode = null;
  if (localMode) {
    const living = gameState.players.filter((p) => p.hp > 0);
    footer = (
      <div className="rounded-lg border border-gold/20 bg-black/40 px-3 py-2">
        <div className="mb-1 font-display text-[10px] uppercase tracking-[0.22em] text-parchment-dim/70">The party answers</div>
        <div className="grid gap-1">
          {living.map((p) => {
            const st = statusOf(p);
            const isCurrent = p.id === currentPlayer?.id;
            return (
              <div key={p.id} className="flex items-center gap-2 text-[14px]">
                <span className={`w-3 text-gold-bright ${isCurrent ? "" : "opacity-0"}`}>▶</span>
                <span className={`flex-1 truncate ${isCurrent ? "text-gold-bright" : "text-parchment-dim"}`}>{p.username}</span>
                {st.hasAccepted ? (
                  <span className="text-xs text-verdant">✓ accepted</span>
                ) : st.hasRejected ? (
                  <span className="text-xs text-[#f08070]">✗ declined</span>
                ) : st.answered ? (
                  <span className="text-xs text-parchment-dim/60">✓ answered</span>
                ) : st.pending ? (
                  <span className="text-xs text-parchment-dim/60">answering…</span>
                ) : isCurrent && !questAccepted ? (
                  <span className="text-xs text-gold">choosing…</span>
                ) : (
                  <span className="text-xs text-parchment-dim/50">waiting…</span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  } else if (awaitingServer) {
    footer = <div className="text-center text-sm italic text-parchment-dim">Your answer hangs in the cold air…</div>;
  }

  return (
    <DialogueScene
      speaker={{ kind: "npc", portrait: npc.portrait, accent: npc.accent }}
      name={npc.name}
      title={`${npc.title} · ${region.name}`}
      regionType={region.type}
      ctl={ctl}
      hero={hero}
      choices={choices}
      footer={footer}
      onAsk={!reaction && !awaitingServer ? ask : null}
      askPlaceholder={`Ask ${npc.name.split(" ").slice(-1)[0]} something…`}
    />
  );
}
