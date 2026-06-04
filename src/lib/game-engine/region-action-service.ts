import type { RegionActionId } from "@/types/game";
import { MAX_HP } from "@/types/game";
import { HEALER_EXTRA_HEALING } from "@/data/game-rules";
import { addRoomEvent, getPlayer, getWorldEntity, updatePlayer } from "./room-service";
import { checkHiddenItems } from "./item-service";
import { progressQuestSearch } from "./quest-service";
import { getPlayerPosition, addPlayerOre, consumePlayerOre, getPlayerOre } from "./game-state-store";
import { getNeighbors } from "./movement";
import { spendAp } from "./action-points";
import regionsData from "@/data/regions.json";

export type ActionCategory = "get_resources" | "get_information";

export const ACTION_CATEGORIES: Record<RegionActionId, ActionCategory> = {
  // get_resources — healing, items, buffs, materials
  hunt: "get_resources",
  rest: "get_resources",
  blessing: "get_resources",
  endure: "get_resources",
  gather_herbs: "get_resources",
  mine: "get_resources",
  forge: "get_resources",
  fish: "get_resources",
  // get_information — clues, quest progress, region reveals, direction hints
  scout: "get_information",
  talk: "get_information",
  pray: "get_information",
  investigate: "get_information",
  search_ruins: "get_information",
  follow_tracks: "get_information",
  explore: "get_information",
  search_lava_cave: "get_information",
  search_shore: "get_information",
  observe: "get_information",
};

/** Exactly 2 actions per region type. */
const ACTIONS_BY_REGION_TYPE: Record<string, RegionActionId[]> = {
  forest:   ["hunt",             "scout"],
  village:  ["talk",             "rest"],
  shrine:   ["pray",             "blessing"],
  frozen:   ["investigate",      "endure"],
  desert:   ["search_ruins",     "follow_tracks"],
  swamp:    ["explore",          "gather_herbs"],
  plateau:  ["observe",          "mine"],
  volcano:  ["search_lava_cave", "forge"],
  beach:    ["search_shore",     "fish"],
  mountains:["observe",          "investigate"],
  hilly:    ["scout",            "hunt"],
};

function getRegion(regionId: string) {
  return regionsData.regions.find((r) => r.id === regionId);
}

export function getAvailableRegionActions(regionType: string): RegionActionId[] {
  return ACTIONS_BY_REGION_TYPE[regionType] ?? ["scout", "hunt"];
}

function roll(): number {
  return Math.random();
}

const DIRECTION_HINTS = ["northern", "southern", "eastern", "western", "central", "far"];

function randomDirection(): string {
  return DIRECTION_HINTS[Math.floor(Math.random() * DIRECTION_HINTS.length)];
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
  const maxHp = MAX_HP + (player.max_hp_bonus ?? 0);
  let message = "";
  let itemFound: string | null = null;
  let questCompleted: { title: string; final_text: string; reward_label: string } | null = null;

  // ── get_information actions ───────────────────────────────────────────────

  if (action === "scout") {
    // Try quest search first
    if (world) {
      const quest = await progressQuestSearch(playerId, regionId);
      if (quest) {
        message = quest.message;
        if (quest.state.status === "completed") {
          questCompleted = { title: quest.quest.title, final_text: quest.quest.final_text, reward_label: quest.quest.reward.label };
        }
      } else {
        const names = getNeighbors(regionId).map((id) => getRegion(id)?.name ?? `Region ${id}`);
        if (roll() < 0.70) {
          const clueRegion = names[Math.floor(Math.random() * names.length)];
          message = `${player.username} scouts from ${region.name}. Adjacent regions: ${names.join(", ")}. ${clueRegion} shows signs of recent activity.`;
        } else {
          message = `${player.username} scouts ${region.name}. Adjacent regions: ${names.join(", ")}. Nothing unusual spotted.`;
        }
      }
    } else {
      const names = getNeighbors(regionId).map((id) => getRegion(id)?.name ?? `Region ${id}`);
      message = `${player.username} scouts ${region.name}. Adjacent regions: ${names.join(", ")}.`;
    }

  } else if (action === "talk") {
    if (world) {
      const quest = await progressQuestSearch(playerId, regionId);
      if (quest) {
        message = quest.message;
        if (quest.state.status === "completed") {
          questCompleted = { title: quest.quest.title, final_text: quest.quest.final_text, reward_label: quest.quest.reward.label };
        }
      } else if (roll() < 0.70) {
        const rumors = [
          `A traveler warns that danger lurks in the ${randomDirection()} region.`,
          `An elder speaks of a hidden path leading ${randomDirection()} — something valuable may lie there.`,
          `Locals whisper about unusual activity near a ${randomDirection()} landmark.`,
          `A merchant mentions treasure hunters heading ${randomDirection()} recently.`,
        ];
        message = `${player.username} listens in ${region.name}. ${rumors[Math.floor(Math.random() * rumors.length)]}`;
      } else {
        message = `${player.username} asks around ${region.name} but hears only idle talk — no useful leads today.`;
      }
    } else {
      message = `${player.username} speaks with locals in ${region.name}.`;
    }

  } else if (action === "pray") {
    if (world) {
      const quest = await progressQuestSearch(playerId, regionId);
      if (quest) {
        message = quest.message;
        if (quest.state.status === "completed") {
          questCompleted = { title: quest.quest.title, final_text: quest.quest.final_text, reward_label: quest.quest.reward.label };
        }
      } else if (roll() < 0.70) {
        const visions = [
          `The shrine glows. A vision reveals the Boss stirs in a ${randomDirection()} stronghold.`,
          `The shrine pulses. Treasure lies hidden in a ${randomDirection()} region — seek it before others do.`,
          `The shrine whispers of danger: a ${randomDirection()} region grows more perilous.`,
          `The shrine's energy flares. A forgotten path leads ${randomDirection()} toward something ancient.`,
        ];
        message = `${player.username} prays at ${region.name}. ${visions[Math.floor(Math.random() * visions.length)]}`;
      } else {
        message = `${player.username} prays at ${region.name}. The shrine stirs but gives no clear vision today.`;
      }
    } else {
      message = `${player.username} prays at ${region.name}.`;
    }

  } else if (action === "investigate") {
    if (world) {
      const quest = await progressQuestSearch(playerId, regionId);
      if (quest) {
        message = quest.message;
        if (quest.state.status === "completed") {
          questCompleted = { title: quest.quest.title, final_text: quest.quest.final_text, reward_label: quest.quest.reward.label };
        }
      } else {
        itemFound = await checkHiddenItems(playerId, regionId, world);
        if (itemFound) {
          message = `${player.username} investigates ${region.name} and uncovers ${itemFound}!`;
        } else if (roll() < 0.70) {
          const finds = [
            `tracks leading ${randomDirection()} — something passed through recently.`,
            `frost-preserved footprints pointing ${randomDirection()}.`,
            `a cracked marker hinting at a hidden location to the ${randomDirection()}.`,
            `signs of a struggle and a clue pointing ${randomDirection()}.`,
          ];
          message = `${player.username} investigates ${region.name} and finds ${finds[Math.floor(Math.random() * finds.length)]}`;
        } else {
          message = `${player.username} investigates ${region.name} but the trail has gone cold.`;
        }
      }
    } else {
      message = `${player.username} investigates ${region.name}.`;
    }

  } else if (action === "search_ruins") {
    if (world) {
      const quest = await progressQuestSearch(playerId, regionId);
      if (quest) {
        message = quest.message;
        if (quest.state.status === "completed") {
          questCompleted = { title: quest.quest.title, final_text: quest.quest.final_text, reward_label: quest.quest.reward.label };
        }
      } else {
        itemFound = await checkHiddenItems(playerId, regionId, world);
        if (itemFound) {
          // 20% chance ruins extraction is hazardous even when finding an item
          if (roll() < 0.20) {
            const damage = 5;
            const hp = Math.max(1, player.hp - damage);
            await updatePlayer(playerId, { hp });
            message = `${player.username} digs through the ruins, taking ${damage} damage — but finds ${itemFound}!`;
          } else {
            message = `${player.username} searches the ruins and recovers ${itemFound}.`;
          }
        } else if (roll() < 0.70) {
          const r = roll();
          if (r < 0.25) {
            const damage = 5;
            const hp = Math.max(1, player.hp - damage);
            await updatePlayer(playerId, { hp });
            message = `${player.username} searches ${region.name}. A collapsing wall deals ${damage} damage, but leaves behind a clue pointing ${randomDirection()}.`;
          } else {
            const clues = [
              `inscribed directions pointing ${randomDirection()} toward an old landmark.`,
              `a relic fragment bearing a map toward the ${randomDirection()}.`,
              `weathered writing that references treasure to the ${randomDirection()}.`,
            ];
            message = `${player.username} searches the ruins and uncovers ${clues[Math.floor(Math.random() * clues.length)]}`;
          }
        } else {
          message = `${player.username} searches the ruins of ${region.name} but finds only dust and debris.`;
        }
      }
    } else {
      message = `${player.username} searches the ruins in ${region.name}.`;
    }

  } else if (action === "follow_tracks") {
    if (world) {
      const quest = await progressQuestSearch(playerId, regionId);
      if (quest) {
        message = quest.message;
        if (quest.state.status === "completed") {
          questCompleted = { title: quest.quest.title, final_text: quest.quest.final_text, reward_label: quest.quest.reward.label };
        }
      } else if (roll() < 0.70) {
        const targets = [
          `The tracks point ${randomDirection()} — that direction may lead to the Boss.`,
          `The trail curves ${randomDirection()} toward what looks like a hidden cache.`,
          `The prints head ${randomDirection()} — possibly toward the quest objective.`,
          `The tracks wind ${randomDirection()} and end at an unusual landmark.`,
        ];
        message = `${player.username} follows tracks in ${region.name}. ${targets[Math.floor(Math.random() * targets.length)]}`;
      } else {
        message = `${player.username} follows tracks in ${region.name}, but the trail vanishes in the sand.`;
      }
    } else {
      message = `${player.username} follows tracks in ${region.name}.`;
    }

  } else if (action === "explore") {
    if (world) {
      const quest = await progressQuestSearch(playerId, regionId);
      if (quest) {
        message = quest.message;
        if (quest.state.status === "completed") {
          questCompleted = { title: quest.quest.title, final_text: quest.quest.final_text, reward_label: quest.quest.reward.label };
        }
      } else {
        itemFound = await checkHiddenItems(playerId, regionId, world);
        if (itemFound) {
          if (roll() < 0.35) {
            const damage = Math.floor(Math.random() * 8) + 5;
            const hp = Math.max(1, player.hp - damage);
            await updatePlayer(playerId, { hp });
            message = `${player.username} ventures deep into ${region.name}, taking ${damage} toxic damage — but discovers ${itemFound}!`;
          } else {
            message = `${player.username} explores ${region.name} and uncovers ${itemFound}!`;
          }
        } else if (roll() < 0.65) {
          if (roll() < 0.40) {
            const damage = Math.floor(Math.random() * 10) + 5;
            const hp = Math.max(1, player.hp - damage);
            await updatePlayer(playerId, { hp });
            message = `${player.username} pushes through ${region.name}, taking ${damage} damage, and surfaces a clue pointing ${randomDirection()}.`;
          } else {
            const finds = [
              `an ancient marking pointing ${randomDirection()} — possibly toward a rare cache.`,
              `a hidden grove with a clue about the boss lurking ${randomDirection()}.`,
              `evidence of a passage leading ${randomDirection()}.`,
            ];
            message = `${player.username} explores ${region.name} and discovers ${finds[Math.floor(Math.random() * finds.length)]}`;
          }
        } else {
          const damage = Math.floor(Math.random() * 8) + 3;
          const hp = Math.max(1, player.hp - damage);
          await updatePlayer(playerId, { hp });
          message = `${player.username} wanders deep into ${region.name} but finds nothing of value — and takes ${damage} damage for it.`;
        }
      }
    } else {
      message = `${player.username} explores ${region.name}.`;
    }

  } else if (action === "search_lava_cave") {
    if (world) {
      const quest = await progressQuestSearch(playerId, regionId);
      if (quest) {
        message = quest.message;
        if (quest.state.status === "completed") {
          questCompleted = { title: quest.quest.title, final_text: quest.quest.final_text, reward_label: quest.quest.reward.label };
        }
      } else {
        itemFound = await checkHiddenItems(playerId, regionId, world);
        if (itemFound) {
          if (roll() < 0.30) {
            const damage = Math.floor(Math.random() * 10) + 5;
            const hp = Math.max(1, player.hp - damage);
            await updatePlayer(playerId, { hp });
            message = `${player.username} braves the lava cave, taking ${damage} heat damage — and retrieves ${itemFound}!`;
          } else {
            message = `${player.username} searches the lava cave and finds ${itemFound}!`;
          }
        } else if (roll() < 0.65) {
          if (roll() < 0.35) {
            const damage = Math.floor(Math.random() * 12) + 5;
            const hp = Math.max(1, player.hp - damage);
            await updatePlayer(playerId, { hp });
            message = `${player.username} enters the lava cave, sustaining ${damage} heat damage, but uncovers a powerful clue pointing ${randomDirection()}.`;
          } else {
            const reveals = [
              `ancient markings that reveal the Boss resides ${randomDirection()}.`,
              `a scorched map fragment pointing ${randomDirection()}.`,
              `an obsidian tablet with clues about a ${randomDirection()} stronghold.`,
            ];
            message = `${player.username} searches the lava cave and finds ${reveals[Math.floor(Math.random() * reveals.length)]}`;
          }
        } else {
          const damage = Math.floor(Math.random() * 8) + 5;
          const hp = Math.max(1, player.hp - damage);
          await updatePlayer(playerId, { hp });
          message = `${player.username} searches the lava cave but finds nothing useful — and takes ${damage} heat damage.`;
        }
      }
    } else {
      message = `${player.username} searches the lava cave in ${region.name}.`;
    }

  } else if (action === "search_shore") {
    if (world) {
      const quest = await progressQuestSearch(playerId, regionId);
      if (quest) {
        message = quest.message;
        if (quest.state.status === "completed") {
          questCompleted = { title: quest.quest.title, final_text: quest.quest.final_text, reward_label: quest.quest.reward.label };
        }
      } else {
        itemFound = await checkHiddenItems(playerId, regionId, world);
        if (itemFound) {
          message = `${player.username} combs the shore and discovers ${itemFound}!`;
        } else if (roll() < 0.70) {
          const finds = [
            `a washed-up crate with a note pointing ${randomDirection()}.`,
            `debris suggesting a shipwreck ${randomDirection()} of here.`,
            `unusual markings in the sand hinting at buried treasure to the ${randomDirection()}.`,
            `a bottled message with a clue about the ${randomDirection()} coast.`,
          ];
          message = `${player.username} searches the shore of ${region.name} and finds ${finds[Math.floor(Math.random() * finds.length)]}`;
        } else {
          message = `${player.username} searches the shore of ${region.name} but finds only driftwood and empty shells.`;
        }
      }
    } else {
      message = `${player.username} searches the shore in ${region.name}.`;
    }

  } else if (action === "observe") {
    const names = getNeighbors(regionId).map((id) => getRegion(id)?.name ?? `Region ${id}`);
    if (world) {
      const quest = await progressQuestSearch(playerId, regionId);
      if (quest) {
        message = quest.message;
        if (quest.state.status === "completed") {
          questCompleted = { title: quest.quest.title, final_text: quest.quest.final_text, reward_label: quest.quest.reward.label };
        }
      } else if (roll() < 0.70) {
        const obs = [
          `Smoke rises from the ${randomDirection()} — something significant may be there.`,
          `A large silhouette moves ${randomDirection()} — possibly the Boss.`,
          `Light glints ${randomDirection()} — could mark a hidden item or treasure.`,
          `The ${randomDirection()} region appears more dangerous than expected.`,
        ];
        message = `${player.username} observes from ${region.name}. Visible regions: ${names.join(", ")}. ${obs[Math.floor(Math.random() * obs.length)]}`;
      } else {
        message = `${player.username} observes from ${region.name}. Visible regions: ${names.join(", ")}. Nothing unusual in sight.`;
      }
    } else {
      message = `${player.username} observes from ${region.name}. Visible regions: ${names.join(", ")}.`;
    }

  // ── get_resources actions ─────────────────────────────────────────────────

  } else if (action === "hunt") {
    const baseHeal = 12;
    const forestBonus = player.role === "HUNTER" ? 5 : 0;
    const totalHeal = baseHeal + forestBonus;
    const healed = Math.min(maxHp, player.hp + totalHeal) - player.hp;
    await updatePlayer(playerId, { hp: player.hp + healed });
    if (world && roll() < 0.25) {
      itemFound = await checkHiddenItems(playerId, regionId, world);
    }
    if (itemFound) {
      message = `${player.username} hunts in ${region.name}, recovering ${healed} HP — and finds ${itemFound}!`;
    } else {
      message = `${player.username} hunts in ${region.name} and recovers ${healed} HP.`;
    }

  } else if (action === "rest") {
    const baseHeal = 15;
    const healerBonus = player.role === "HEALER" ? HEALER_EXTRA_HEALING : 0;
    const totalHeal = baseHeal + healerBonus;
    const healed = Math.min(maxHp, player.hp + totalHeal) - player.hp;
    await updatePlayer(playerId, { hp: player.hp + healed });
    if (healerBonus > 0) {
      message = `${player.username} rests in ${region.name}, recovering ${healed} HP (healer bonus applied).`;
    } else {
      message = `${player.username} rests in ${region.name} and recovers ${healed} HP.`;
    }

  } else if (action === "blessing") {
    const r = roll();
    if (r < 0.40) {
      await updatePlayer(playerId, { boss_roll_bonus: (player.boss_roll_bonus ?? 0) + 1 });
      message = `${player.username} receives a blessing at ${region.name}. Boss roll +1 for this battle.`;
    } else if (r < 0.75) {
      const blessHeal = 10;
      const healed = Math.min(maxHp, player.hp + blessHeal) - player.hp;
      await updatePlayer(playerId, { hp: player.hp + healed });
      message = `${player.username} receives a blessing at ${region.name}. Recovered ${healed} HP.`;
    } else if (r < 0.90) {
      await updatePlayer(playerId, { base_damage_bonus: (player.base_damage_bonus ?? 0) + 1 });
      message = `${player.username} receives a blessing at ${region.name}. +1 base damage granted.`;
    } else {
      message = `${player.username} prays for a blessing at ${region.name}, but the spirits are silent today.`;
    }

  } else if (action === "endure") {
    const r = roll();
    if (r < 0.70) {
      const blessHeal = 8;
      const healed = Math.min(maxHp, player.hp + blessHeal) - player.hp;
      await updatePlayer(playerId, { hp: player.hp + healed });
      message = `${player.username} endures the cold in ${region.name}, building resistance and recovering ${healed} HP.`;
    } else {
      message = `${player.username} endures the harsh cold of ${region.name}. Resistance fortified — no further effect.`;
    }

  } else if (action === "gather_herbs") {
    const herbHeal = 10;
    const healed = Math.min(maxHp, player.hp + herbHeal) - player.hp;
    await updatePlayer(playerId, { hp: player.hp + healed });
    if (world && roll() < 0.30) {
      itemFound = await checkHiddenItems(playerId, regionId, world);
    }
    if (itemFound) {
      message = `${player.username} gathers healing herbs in ${region.name}, restoring ${healed} HP — and also finds ${itemFound}!`;
    } else {
      message = `${player.username} gathers healing herbs in ${region.name}, restoring ${healed} HP.`;
    }

  } else if (action === "mine") {
    const oreCount = addPlayerOre(player.room_id, playerId);
    message = `${player.username} mines ${region.name} and extracts ore. Total ore: ${oreCount} (use Forge to improve weapon).`;

  } else if (action === "forge") {
    const hasOre = consumePlayerOre(player.room_id, playerId);
    if (hasOre) {
      await updatePlayer(playerId, { base_damage_bonus: (player.base_damage_bonus ?? 0) + 1 });
      const remaining = getPlayerOre(player.room_id, playerId);
      message = `${player.username} forges their weapon at ${region.name}. +1 base damage. Remaining ore: ${remaining}.`;
    } else {
      message = `${player.username} attempts to forge at ${region.name} but has no ore. Mine first to gather crafting materials.`;
    }

  } else if (action === "fish") {
    const baseHeal = 10;
    const healed = Math.min(maxHp, player.hp + baseHeal) - player.hp;
    await updatePlayer(playerId, { hp: player.hp + healed });
    if (world && roll() < 0.20) {
      itemFound = await checkHiddenItems(playerId, regionId, world);
    }
    if (itemFound) {
      message = `${player.username} fishes at ${region.name}, recovering ${healed} HP — and pulls up ${itemFound}!`;
    } else {
      message = `${player.username} fishes at ${region.name} and recovers ${healed} HP.`;
    }

  } else {
    message = `${player.username} used ${(action as string).replaceAll("_", " ")} in ${region.name}.`;
  }

  await addRoomEvent(player.room_id, playerId, "REGION_ACTION", message, null);
  return { action, message, item_found: itemFound, quest_completed: questCompleted };
}
