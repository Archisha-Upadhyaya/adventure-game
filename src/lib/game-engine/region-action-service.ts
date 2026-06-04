import type { RegionActionId } from "@/types/game";
import { MAX_HP } from "@/types/game";
import { addRoomEvent, getPlayer, getWorldEntity, updatePlayer } from "./room-service";
import { checkHiddenItems } from "./item-service";
import { progressQuestSearch } from "./quest-service";
import { getPlayerPosition } from "./game-state-store";
import { getNeighbors } from "./movement";
import { spendAp } from "./action-points";
import regionsData from "@/data/regions.json";

const ACTIONS_BY_REGION_TYPE: Record<string, RegionActionId[]> = {
  forest: ["search", "hunt", "scout"],
  village: ["talk", "trade"],
  shrine: ["pray", "blessing", "search"],
  frozen: ["search", "investigate", "endure"],
  desert: ["search_ruins", "follow_tracks"],
  swamp: ["explore", "gather_herbs"],
  plateau: ["observe", "mine"],
  volcano: ["search_lava_cave", "forge"],
  beach: ["search_shore", "fish"],
  mountains: ["search", "observe"],
  hilly: ["search", "investigate"],
};

function getRegion(regionId: string) {
  return regionsData.regions.find((region) => region.id === regionId);
}

export function getAvailableRegionActions(regionType: string): RegionActionId[] {
  return ACTIONS_BY_REGION_TYPE[regionType] ?? ["search"];
}

function isSearchLike(action: RegionActionId): boolean {
  return ["search", "investigate", "observe", "pray", "search_ruins", "follow_tracks", "explore", "search_lava_cave", "search_shore"].includes(action);
}

export async function resolveRegionAction(
  playerId: string,
  action: RegionActionId
): Promise<{ action: RegionActionId; message: string; item_found: string | null; quest_completed: { title: string; final_text: string; reward_label: string } | null }> {
  const player = await getPlayer(playerId);
  if (!player) throw new Error("Player not found");
  if (player.hp <= 0) throw new Error("Player is dead");

  const regionId = getPlayerPosition(player.room_id, playerId) ?? player.region_id;
  if (!regionId) throw new Error("Player has no current region");
  const region = getRegion(regionId);
  if (!region) throw new Error("Unknown region");

  const allowed = getAvailableRegionActions(region.type);
  if (!allowed.includes(action)) throw new Error(`${action} is not available in ${region.name}`);
  await spendAp(playerId, 1);

  const world = await getWorldEntity(player.room_id);
  let message = `${player.username} used ${action.replaceAll("_", " ")} in ${region.name}.`;
  let itemFound: string | null = null;
  let questCompleted: { title: string; final_text: string; reward_label: string } | null = null;

  if (isSearchLike(action) && world) {
    const quest = await progressQuestSearch(playerId, regionId);
    if (quest) {
      message = quest.message;
      // Check if quest was just completed (stage went to 3)
      if (quest.state.status === "completed") {
        questCompleted = {
          title: quest.quest.title,
          final_text: quest.quest.final_text,
          reward_label: quest.quest.reward.label,
        };
      }
    } else {
      itemFound = await checkHiddenItems(playerId, regionId, world);
      message = itemFound ? `${player.username} found ${itemFound}.` : `${player.username} found no hidden prize here.`;
    }
  } else if (action === "hunt" || action === "fish" || action === "gather_herbs") {
    const heal = 8;
    const maxHp = MAX_HP + (player.max_hp_bonus ?? 0);
    const hp = Math.min(maxHp, player.hp + heal);
    await updatePlayer(playerId, { hp });
    message = `${player.username} recovered ${hp - player.hp} HP in ${region.name}.`;
  } else if (action === "scout") {
    const names = getNeighbors(regionId).map((id) => getRegion(id)?.name ?? `Region ${id}`);
    message = `Adjacent regions revealed: ${names.join(", ")}.`;
  } else if (action === "talk") {
    message = `${player.username} listened for rumors in ${region.name}.`;
  } else if (action === "trade") {
    message = "Trade routes are quiet; no deterministic trade is available right now.";
  } else if (action === "blessing") {
    message = `${player.username} receives a temporary blessing in ${region.name}.`;
  } else if (action === "forge") {
    await updatePlayer(playerId, { base_damage_bonus: (player.base_damage_bonus ?? 0) + 1 });
    message = `${player.username} forged their weapon. +1 base damage.`;
  } else if (action === "endure") {
    message = `${player.username} endures the cold and studies the path ahead.`;
  } else if (action === "mine") {
    message = `${player.username} mines the plateau stone, finding useful ore but no treasure.`;
  }

  await addRoomEvent(player.room_id, playerId, "REGION_ACTION", message, null);
  return { action, message, item_found: itemFound, quest_completed: questCompleted };
}
