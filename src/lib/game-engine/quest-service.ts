import type { ItemId, Player, PlayerQuestState, QuestInstance, QuestReward } from "@/types/game";
import { MAX_HP } from "@/types/game";
import { ITEMS, MAX_INVENTORY_SIZE, getActualMaxHp } from "@/data/game-rules";
import { addRoomEvent, getPlayer, getRoomPlayers, getWorldEntity, updatePlayer } from "./room-service";

function questState(player: Player, questId: string): PlayerQuestState | null {
  return (player.quest_states ?? []).find((state) => state.quest_id === questId) ?? null;
}

function upsertQuestState(player: Player, next: PlayerQuestState): PlayerQuestState[] {
  const states = [...(player.quest_states ?? [])];
  const index = states.findIndex((state) => state.quest_id === next.quest_id);
  if (index === -1) states.push(next);
  else states[index] = next;
  return states;
}

export async function getQuestOfferForRegion(playerId: string, regionId: string): Promise<QuestInstance | null> {
  const player = await getPlayer(playerId);
  if (!player) return null;
  const world = await getWorldEntity(player.room_id);
  const quest = (world?.quests ?? []).find((candidate) => candidate.giver_region_id === regionId);
  if (!quest) return null;
  // If this player already interacted with this quest, don't re-offer
  const myState = questState(player, quest.id);
  if (myState) return null;
  // If any other player in the room already accepted/completed it, don't offer
  const teammates = await getRoomPlayers(player.room_id);
  const anyoneHasIt = teammates.some((t) => {
    const s = questState(t, quest.id);
    return s && (s.status === "accepted" || s.status === "completed");
  });
  if (anyoneHasIt) return null;
  return quest;
}

export async function acceptQuest(playerId: string, questId: string): Promise<PlayerQuestState> {
  const player = await getPlayer(playerId);
  if (!player) throw new Error("Player not found");
  const world = await getWorldEntity(player.room_id);
  const quest = (world?.quests ?? []).find((candidate) => candidate.id === questId);
  if (!quest) throw new Error("Quest not found");
  if (questState(player, questId)) throw new Error("Quest already answered");

  const next: PlayerQuestState = {
    quest_id: questId,
    status: "accepted",
    stage: 1,
    clue_received: false,
    reward_claimed: false,
  };
  await updatePlayer(playerId, { quest_states: upsertQuestState(player, next) });
  await addRoomEvent(player.room_id, playerId, "QUEST_ACCEPTED", `${player.username} accepted ${quest.title}`, null);
  return next;
}

export async function rejectQuest(playerId: string, questId: string): Promise<PlayerQuestState> {
  const player = await getPlayer(playerId);
  if (!player) throw new Error("Player not found");
  const world = await getWorldEntity(player.room_id);
  const quest = (world?.quests ?? []).find((candidate) => candidate.id === questId);
  if (!quest) throw new Error("Quest not found");
  if (questState(player, questId)) throw new Error("Quest already answered");

  const next: PlayerQuestState = {
    quest_id: questId,
    status: "rejected",
    stage: 0,
    clue_received: false,
    reward_claimed: false,
  };
  await updatePlayer(playerId, { quest_states: upsertQuestState(player, next) });
  await addRoomEvent(player.room_id, playerId, "QUEST_REJECTED", `${player.username} rejected ${quest.title}`, null);
  return next;
}

function pickRandomItem(inventory: ItemId[]): ItemId | null {
  const candidates = (Object.keys(ITEMS) as ItemId[]).filter((item) => !inventory.includes(item));
  if (candidates.length === 0) return null;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

async function applyReward(player: Player, reward: QuestReward): Promise<string> {
  const updates: Partial<Player> = {};
  let message = reward.label;

  if (reward.type === "max_ap") updates.max_ap_bonus = (player.max_ap_bonus ?? 0) + (reward.amount ?? 1);
  if (reward.type === "base_damage") updates.base_damage_bonus = (player.base_damage_bonus ?? 0) + (reward.amount ?? 2);
  if (reward.type === "boss_roll") updates.boss_roll_bonus = (player.boss_roll_bonus ?? 0) + (reward.amount ?? 1);
  if (reward.type === "inventory_slot") updates.inventory_slots_bonus = (player.inventory_slots_bonus ?? 0) + (reward.amount ?? 1);
  if (reward.type === "max_hp") {
    updates.max_hp_bonus = (player.max_hp_bonus ?? 0) + (reward.amount ?? 10);
    updates.hp = Math.min(MAX_HP + (updates.max_hp_bonus ?? 0), player.hp + (reward.amount ?? 10));
  }
  if (reward.type === "random_item") {
    const slotLimit = MAX_INVENTORY_SIZE + (player.inventory_slots_bonus ?? 0);
    if (player.inventory.length >= slotLimit) message = "Inventory full; reward item could not be claimed";
    else {
      const item = pickRandomItem(player.inventory as ItemId[]);
      if (item) updates.inventory = [...player.inventory, item];
    }
  }

  await updatePlayer(player.id, updates);
  return message;
}

export async function progressQuestSearch(
  playerId: string,
  regionId: string
): Promise<{ state: PlayerQuestState; quest: QuestInstance; message: string } | null> {
  const player = await getPlayer(playerId);
  if (!player) throw new Error("Player not found");
  const world = await getWorldEntity(player.room_id);
  if (!world) return null;

  for (const quest of world.quests ?? []) {
    const state = questState(player, quest.id);
    if (!state || state.status !== "accepted") continue;
    if (state.stage === 1 && regionId === quest.clue_region_id) {
      const next = { ...state, stage: 2 as const, clue_received: true };
      await updatePlayer(playerId, { quest_states: upsertQuestState(player, next) });
      await addRoomEvent(player.room_id, playerId, "QUEST_CLUE", `${player.username} found a clue for ${quest.title}`, quest.clue_text);
      return { state: next, quest, message: quest.clue_text || `Clue found: ${quest.title}` };
    }
    if (state.stage === 2 && regionId === quest.final_region_id) {
      const rewardMessage = await applyReward(player, quest.reward);
      const fresh = (await getPlayer(playerId)) ?? player;
      const next = { ...state, status: "completed" as const, stage: 3 as const, reward_claimed: true };
      await updatePlayer(playerId, { quest_states: upsertQuestState(fresh, next) });
      await addRoomEvent(player.room_id, playerId, "QUEST_COMPLETE", `${player.username} completed ${quest.title}`, `${quest.final_text} — Reward: ${rewardMessage}`);
      return { state: next, quest, message: `${quest.final_text} — Reward: ${rewardMessage}` };
    }
  }

  return null;
}
