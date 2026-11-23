"use client";

import { useState } from "react";
import type { Player, GameStateSnapshot, QuestInstance, QuestReward } from "@/types/game";
import { QuestDialogue } from "@/components/dialogue/QuestDialogue";

interface QuestOfferModalProps {
  questOffer: { quest: QuestInstance; reward: QuestReward };
  gameState: GameStateSnapshot;
  currentPlayer: Player | null;
  localMode: boolean;
  questRespondedPlayers: Set<string>;
  questAccepted: boolean;
  emit: (event: any, ...args: any[]) => void;
}

/**
 * Quest offers play out as a conversation with the quest giver
 * (see src/components/dialogue). Accept / decline still emit exactly
 * `quest:accept` / `quest:reject` with `{ quest_id }`.
 */
export function QuestOfferModal(props: QuestOfferModalProps) {
  // Each new offer object gets a fresh conversation; a local "step away"
  // only hides the current offer.
  const [track, setTrack] = useState({ offer: props.questOffer, n: 0, dismissed: false });
  if (track.offer !== props.questOffer) {
    setTrack({ offer: props.questOffer, n: track.n + 1, dismissed: false });
  }
  if (track.dismissed && track.offer === props.questOffer) return null;

  return (
    <QuestDialogue
      key={`${props.questOffer.quest.id}:${track.n}`}
      {...props}
      onDismiss={() => setTrack((t) => ({ ...t, dismissed: true }))}
    />
  );
}
