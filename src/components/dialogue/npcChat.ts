import type { NpcId } from "@/data/npc-dialogues";
import { NPCS, pickRandom } from "@/data/npc-dialogues";
import type { ChatMessage } from "./useDialogue";

export const NPC_CHAT_MAX_INPUT = 300;
export const NPC_CHAT_MAX_TURNS = 8;

export interface NpcChatContext {
  npcId: NpcId;
  regionName?: string;
  regionType?: string;
  heroRole?: string | null;
  quest?: { title: string; giverText: string; rewardLabel: string } | null;
}

export interface NpcChatTurn {
  role: "user" | "assistant";
  content: string;
}

/** Last N speaking turns of the visible conversation, oldest first. */
export function historyFromMessages(messages: ChatMessage[]): NpcChatTurn[] {
  return messages
    .filter((m) => m.speaker !== "narrator" && m.text.trim())
    .slice(-NPC_CHAT_MAX_TURNS)
    .map((m) => ({ role: m.speaker === "hero" ? "user" : "assistant", content: m.text.slice(0, NPC_CHAT_MAX_INPUT) }));
}

/** Ask the NPC a free-form question. Always resolves to an in-character line. */
export async function fetchNpcReply(ctx: NpcChatContext, history: NpcChatTurn[], message: string): Promise<string> {
  const fallback = () => pickRandom((NPCS[ctx.npcId] ?? NPCS.elder).fallback);
  try {
    const res = await fetch("/api/npc-chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        npc_id: ctx.npcId,
        region_name: ctx.regionName,
        region_type: ctx.regionType,
        hero_role: ctx.heroRole ?? undefined,
        quest: ctx.quest
          ? { title: ctx.quest.title, giver_text: ctx.quest.giverText, reward_label: ctx.quest.rewardLabel }
          : undefined,
        history,
        message: message.slice(0, NPC_CHAT_MAX_INPUT),
      }),
    });
    if (!res.ok) return fallback();
    const data = (await res.json()) as { reply?: string };
    return (data.reply ?? "").trim() || fallback();
  } catch {
    return fallback();
  }
}
