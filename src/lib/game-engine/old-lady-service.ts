import { addRoomEvent, getPlayer, getWorldEntity, updateWorldEntity } from "./room-service";
import { getOldLadyHintRound, getPlayerPosition, getRound, setOldLadyHintRound } from "./game-state-store";
import { getNeighbors } from "./movement";
import { spendAp } from "./action-points";
import regionsData from "@/data/regions.json";

const MOVE_EVERY_ROUNDS = 3;
const PLAYER_HINT_COOLDOWN = 5;

function getRegionName(regionId: string): string {
  return regionsData.regions.find((region) => region.id === regionId)?.name ?? `Region ${regionId}`;
}

function compassDirection(regionId: string): string {
  const region = regionsData.regions.find((candidate: any) => candidate.id === regionId) as any;
  const center = region?.center ?? {
    x: region?.boundings?.reduce((sum: number, point: any) => sum + point.x, 0) / Math.max(1, region?.boundings?.length ?? 1),
    y: region?.boundings?.reduce((sum: number, point: any) => sum + point.y, 0) / Math.max(1, region?.boundings?.length ?? 1),
  };
  const ns = center.y < 230 ? "north" : center.y > 380 ? "south" : "";
  const ew = center.x < 450 ? "west" : center.x > 720 ? "east" : "";
  return `${ns}${ns && ew ? "-" : ""}${ew}` || "central reaches";
}

export async function maybeMoveOldLady(roomId: string): Promise<string | null> {
  const world = await getWorldEntity(roomId);
  if (!world?.old_lady_region) return null;
  const round = getRound(roomId);
  if (round - (world.old_lady_last_moved_round ?? 1) < MOVE_EVERY_ROUNDS) return world.old_lady_region;

  const neighbors = getNeighbors(world.old_lady_region);
  if (neighbors.length === 0) return world.old_lady_region;
  const next = neighbors[Math.floor(Math.random() * neighbors.length)];
  await updateWorldEntity(roomId, { old_lady_region: next, old_lady_last_moved_round: round });
  await addRoomEvent(roomId, null, "OLD_LADY_MOVED", `The Traveling Old Lady moved to ${getRegionName(next)}`, null);
  return next;
}

function highestRiskRewardRegion(world: any): string | null {
  const dangerous = Array.isArray(world?.toxic_regions) ? world.toxic_regions : [];
  if (dangerous.length === 0) return null;
  const hidden = new Set((world.hidden_items ?? []).filter((item: any) => !item.collected).map((item: any) => item.region_id));
  const scored = dangerous
    .map((region: any) => ({
      id: region.region_id,
      score: (region.damage ?? 0) + (region.item_loss ? 8 : 0) + (region.no_healing ? 5 : 0) + (hidden.has(region.region_id) ? 15 : 0),
    }))
    .sort((a: any, b: any) => b.score - a.score);
  return scored[0]?.id ?? null;
}

export async function speakToOldLady(playerId: string): Promise<string> {
  const player = await getPlayer(playerId);
  if (!player) throw new Error("Player not found");
  const world = await getWorldEntity(player.room_id);
  if (!world?.old_lady_region) throw new Error("The Traveling Old Lady is not in this realm");

  const playerRegion = getPlayerPosition(player.room_id, playerId) ?? player.region_id;
  if (playerRegion !== world.old_lady_region) throw new Error("The Traveling Old Lady is not here");

  const round = getRound(player.room_id);
  const lastHint = getOldLadyHintRound(player.room_id, playerId);
  if (round - lastHint < PLAYER_HINT_COOLDOWN) {
    throw new Error(`The Old Lady has no new hint for you yet (${PLAYER_HINT_COOLDOWN - (round - lastHint)} rounds left)`);
  }

  await spendAp(playerId, 1);
  setOldLadyHintRound(player.room_id, playerId, round);

  // If player has an active quest, give a quest-specific directional clue
  const activeQuests = (player.quest_states ?? []).filter((s) => s.status === "accepted");
  if (activeQuests.length > 0) {
    const questState = activeQuests[Math.floor(Math.random() * activeQuests.length)];
    const quest = (world.quests ?? []).find((q) => q.id === questState.quest_id);
    if (quest) {
      const targetRegionId = questState.stage === 1 ? quest.clue_region_id : quest.final_region_id;
      const targetName = getRegionName(targetRegionId);
      const dir = compassDirection(targetRegionId);
      const questClues: Record<string, string[]> = {
        "missing-daughter": [
          `The old woman leans close. "I saw them take her toward the ${dir}... near ${targetName}. Be careful, child."`,
          `"They took her away, toward the ${dir}. I hear cries from ${targetName} at night."`,
        ],
        "missing-scout": [
          `"Our scout was last seen ${dir}. Look near ${targetName} — if she lives, she'll leave a sign."`,
          `The old woman squints ${dir}. "${targetName}... I saw smoke there. Scout's fire, perhaps."`,
        ],
        "lost-relic": [
          `"The relic's trail leads ${dir}. ${targetName} glows at night — the relic calls to you."`,
          `"Thieves took it ${dir}. You'll find them near ${targetName} if you're swift."`,
        ],
        "goblin-camp": [
          `"Goblins. Always ${dir}. Their stench reaches even here. Find them near ${targetName}."`,
          `"The raids come from the ${dir}. ${targetName} reeks of their campfires."`,
        ],
        "haunted-shrine": [
          `"The lights drift ${dir}. They circle ${targetName} every night at dusk."`,
          `"Something stirs ${dir}, near ${targetName}. The spirits are restless."`,
        ],
      };
      const clues = questClues[quest.template_id];
      const message = clues
        ? clues[Math.floor(Math.random() * clues.length)]
        : `The old woman whispers: what you seek lies ${dir}, near ${targetName}.`;
      await addRoomEvent(player.room_id, playerId, "OLD_LADY_HINT", message, null);
      return message;
    }
  }

  // Fallback: existing behavior (toxic region / boss / treasure hints)
  let message: string;
  if (Math.random() < 0.05) {
    const kind = Math.random() < 0.5 ? "boss" : "treasure";
    const target = kind === "boss" ? world.boss_region : world.treasure_region;
    message = `The old woman whispers: the ${kind} lies somewhere in the ${compassDirection(target)}.`;
  } else {
    const target = highestRiskRewardRegion(world);
    message = target
      ? `The old woman says, "The fires and shadows around ${getRegionName(target)} hide both doom and fortune."`
      : `The old woman says, "Fortune is quiet today, child. Listen to the roads instead."`;
  }

  await addRoomEvent(player.room_id, playerId, "OLD_LADY_HINT", message, null);
  return message;
}
