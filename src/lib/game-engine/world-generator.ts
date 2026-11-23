import type { HiddenItem, ToxicRegion, HealingRegion, ItemId, QuestInstance } from "@/types/game";
import regionsData from "@/data/regions.json";
import { QUEST_REWARDS, QUEST_TEMPLATES } from "./quest-templates";

interface Region {
  id: string;
  name: string;
  type: string;
  healing: number;
  damage: { hp: number; itemLoss: boolean };
  boundings: { x: number; y: number }[];
  center?: { x: number; y: number };
}

interface WorldDetails {
  boss_region: string;
  treasure_region: string;
  hidden_items: HiddenItem[];
  toxic_regions: ToxicRegion[];
  healing_regions: HealingRegion[];
  quests: QuestInstance[];
  old_lady_region: string;
  boss_name: string;
  boss_lore: string;
  world_lore: string;
}

const regions: Region[] = regionsData.regions as Region[];

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function getRegionCenter(regionId: string): { x: number; y: number } {
  const region = regions.find((r) => r.id === regionId);
  if (!region) return { x: 500, y: 400 };
  if (region.center) return region.center;
  const xs = region.boundings.map((p) => p.x);
  const ys = region.boundings.map((p) => p.y);
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
}

const TERRAIN_NAMES: Record<string, string> = {
  forest: "forest", frozen: "frozen wastes", volcano: "volcanic lands",
  mountains: "mountains", plateau: "high ground", swamp: "boglands",
  desert: "deserts", beach: "coastal lands", hilly: "hills",
  shrine: "ancient site", village: "settlement",
};

function vagueHint(regionId: string): string {
  const region = regions.find((r) => r.id === regionId);
  if (!region) return "somewhere";
  const c = getRegionCenter(regionId);
  const ns = c.y < 230 ? "north" : c.y > 380 ? "south" : "";
  const ew = c.x < 450 ? "west" : c.x > 720 ? "east" : "";
  const dir = `${ns}${ns && ew ? "-" : ""}${ew}` || "central";
  const terrain = TERRAIN_NAMES[region.type] ?? "wilds";
  return `${dir} ${terrain}`;
}

// Boss themes based on region type
const BOSS_THEMES: Record<string, { names: string[]; adjectives: string[]; creatures: string[]; lore: string[] }> = {
  volcano: {
    names: ["Ignaroth", "Pyraxis", "Embermaw", "Cinderfang"],
    adjectives: ["blazing", "molten", "scorching", "infernal"],
    creatures: ["fire drake", "lava titan", "flame wraith", "volcanic horror"],
    lore: [
      "Born from the heart of the mountain's fury, this beast commands flame and ash.",
      "The ground cracks beneath its feet, rivers of molten rock flowing in its wake.",
      "Ancient texts speak of a creature that feeds on volcanic rage, growing stronger with each eruption.",
    ],
  },
  mountains: {
    names: ["Stonegraw", "Peakterror", "Graniteclaw", "Summit Horror"],
    adjectives: ["towering", "ancient", "craggy", "immovable"],
    creatures: ["stone golem", "mountain titan", "rock wyrm", "peak guardian"],
    lore: [
      "Carved from the mountain itself, this sentinel has guarded the peaks for millennia.",
      "Avalanches follow in its path, and the very stone obeys its will.",
      "Those who climb too high awaken something that should have remained asleep.",
    ],
  },
  plateau: {
    names: ["Skyreaver", "Windlord", "Stormcaller", "Cloudpiercer"],
    adjectives: ["howling", "windswept", "storm-wreathed", "lightning-touched"],
    creatures: ["storm giant", "wind elemental", "sky serpent", "tempest lord"],
    lore: [
      "Where the air thins and storms gather, a ruler of the skies awaits.",
      "Lightning bends to its command, and thunder is merely its voice.",
      "The plateau's edge is where mortals end and the domain of this entity begins.",
    ],
  },
  swamp: {
    names: ["Bogmire", "Rotmaw", "Murkshade", "Festering One"],
    adjectives: ["fetid", "putrid", "disease-ridden", "corrupted"],
    creatures: ["bog lich", "swamp hydra", "plague bearer", "rot demon"],
    lore: [
      "The swamp's decay is not natural - something ancient feeds on the rot.",
      "Diseases that plague the land originate from this festering horror.",
      "The mist that rolls off the swamp carries whispers of a creature that consumes all life.",
    ],
  },
};

const BOSS_FALLBACK = {
  names: ["Shadowbane", "Dreadlord", "Voidwalker", "Darkness Incarnate"],
  adjectives: ["shadowy", "terrifying", "otherworldly", "malevolent"],
  creatures: ["shadow demon", "dark entity", "void horror", "nightmare beast"],
  lore: [
    "An entity of pure darkness, drawn to this land by ancient magic gone wrong.",
    "It feeds on fear and despair, growing stronger with each soul it consumes.",
    "The Schattenreich itself bends to its will, a puppet master pulling strings of shadow.",
  ],
};

function generateBoss(): { regionId: string; name: string; lore: string } {
  // Pick boss region from dangerous areas
  const bossCandidateTypes = ["volcano", "mountains", "plateau", "swamp"];
  const bossRegions = regions.filter((r) => bossCandidateTypes.includes(r.type));
  const bossRegion = pick(bossRegions.length > 0 ? bossRegions : regions);
  const theme = BOSS_THEMES[bossRegion.type] || BOSS_FALLBACK;

  const name = pick(theme.names);
  const adjective = pick(theme.adjectives);
  const creature = pick(theme.creatures);
  const loreTemplate = pick(theme.lore);

  return {
    regionId: bossRegion.id,
    name,
    lore: `${name}, a ${adjective} ${creature}, lurks in ${bossRegion.name}. ${loreTemplate}`,
  };
}

function generateTreasure(bossRegionId: string): string {
  // Treasure in sacred/hidden regions, not same as boss
  const treasureTypes = ["shrine", "forest", "village"];
  const candidates = regions.filter(
    (r) => treasureTypes.includes(r.type) && r.id !== bossRegionId
  );
  return pick(candidates.length > 0 ? candidates : regions.filter((r) => r.id !== bossRegionId)).id;
}

// Item placement themes
const ITEM_REGION_THEMES: Record<ItemId, string[]> = {
  titan_blade: ["volcano", "mountains"],
  arcane_staff: ["shrine", "plateau"],
  divine_amulet: ["shrine", "village"],
  shadowfang: ["swamp", "hilly"],
  compass_of_light: ["village", "beach"],
  hunters_bow: ["forest"],
  ancient_shield: ["mountains", "plateau"],
  mystic_potion: ["forest", "swamp"],
};

function generateHiddenItems(
  bossRegionId: string,
  treasureRegionId: string
): HiddenItem[] {
  const allItemIds: ItemId[] = [
    "titan_blade", "arcane_staff", "divine_amulet", "shadowfang",
    "compass_of_light", "hunters_bow", "ancient_shield", "mystic_potion",
  ];

  const usedRegions = new Set([bossRegionId, treasureRegionId]);
  const items: HiddenItem[] = [];

  for (const itemId of allItemIds) {
    const themes = ITEM_REGION_THEMES[itemId] || [];
    let candidates = regions.filter(
      (r) => themes.includes(r.type) && !usedRegions.has(r.id)
    );

    // Fallback: any unused region
    if (candidates.length === 0) {
      candidates = regions.filter((r) => !usedRegions.has(r.id));
    }

    if (candidates.length === 0) break;

    const region = pick(candidates);
    usedRegions.add(region.id);

    items.push({
      item_id: itemId,
      region_id: region.id,
      collected: false,
    });
  }

  return items;
}

/**
 * Mark roughly one third of the map as toxic. Boss, treasure, item and healing
 * regions are never toxic. Each toxic region gets one of three effects.
 */
function generateToxicRegions(excludeIds: Set<string>): ToxicRegion[] {
  const candidates = regions.filter((r) => !excludeIds.has(r.id));
  const targetCount = Math.min(candidates.length, Math.round(regions.length / 3));
  const chosen = shuffle(candidates).slice(0, targetCount);

  return chosen.map((r) => {
    // Pick an effect, biased by terrain where it makes sense.
    let effect: ToxicRegion["effect"] = "hp_loss";
    const roll = Math.random();
    if (r.type === "swamp") effect = roll < 0.5 ? "no_healing" : "item_loss";
    else if (roll < 0.6) effect = "hp_loss";
    else if (roll < 0.8) effect = "item_loss";
    else effect = "no_healing";

    const damage = effect === "hp_loss" ? (r.damage.hp > 0 ? r.damage.hp : 10) : effect === "item_loss" ? 5 : 0;

    return {
      region_id: r.id,
      effect,
      value: damage,
      damage,
      item_loss: effect === "item_loss",
      no_healing: effect === "no_healing",
    };
  });
}

function generateHealingRegions(excludeIds: Set<string>): HealingRegion[] {
  return regions
    .filter((r) => r.healing > 0 && !excludeIds.has(r.id))
    .map((r) => ({
      region_id: r.id,
      bonus: r.healing,
      healing: r.healing,
    }));
}

function generateWorldLore(bossName: string, bossRegionName: string): string {
  const intros = [
    "The Schattenreich — a realm once bathed in light, now consumed by shadow.",
    "Long ago, this land was a beacon of hope. Now, darkness festers in every corner.",
    "An ancient evil has awakened in the Schattenreich, and only the brave dare enter.",
  ];

  const middles = [
    `${bossName} has claimed ${bossRegionName} as its domain, corrupting everything nearby.`,
    `From ${bossRegionName}, ${bossName} sends tendrils of darkness across the land.`,
    `The people whisper of ${bossName} in ${bossRegionName}, but none dare speak its name aloud.`,
  ];

  const closings = [
    "Gather your allies. Find the treasure. Slay the beast. Or perish in the attempt.",
    "Only by defeating the darkness and claiming the ancient treasure can this land be saved.",
    "Heroes are called — not born. The Schattenreich awaits your blade.",
  ];

  return `${pick(intros)} ${pick(middles)} ${pick(closings)}`;
}

function generateQuests(): QuestInstance[] {
  const pool = shuffle([...regions]);
  let poolIdx = 0;
  // At most 1 local-trouble quest (giver = final)
  const localTroubleIndex = Math.random() < 0.4 ? Math.floor(Math.random() * QUEST_TEMPLATES.length) : -1;

  return QUEST_TEMPLATES.map((template, index) => {
    const sameRegion = index === localTroubleIndex;

    let giverId: string, clueId: string, finalId: string;

    if (sameRegion) {
      giverId = pool[poolIdx++].id;
      clueId = pool[poolIdx++].id;
      finalId = giverId;
    } else {
      giverId = pool[poolIdx++].id;
      clueId = pool[poolIdx++].id;
      finalId = pool[poolIdx++].id;
    }

    const vague = vagueHint(finalId);

    // Directional clue texts that reference the vague final location
    const directionalClues: Record<string, string[]> = {
      "missing-daughter": [
        `The footprints and torn ribbon point ${vague}. She went that way.`,
        `A villager saw her heading ${vague}. The trail is fresh.`,
        `Her tracks lead ${vague}. She must have wandered in that direction.`,
      ],
      "missing-scout": [
        `The signal flag is planted facing ${vague}. That's where she went.`,
        `Scorch marks and boot prints lead ${vague}. The scout retreated that way.`,
        `A dying campfire and a note — she was heading ${vague}.`,
      ],
      "lost-relic": [
        `Relic dust on the ground trails ${vague}. The thieves carried it that way.`,
        `Broken cart tracks head ${vague}, heavy with stolen goods.`,
        `A witness saw masked figures running ${vague} with a glowing bundle.`,
      ],
      "goblin-camp": [
        `Crude boot prints and gnawed bones lead ${vague}. The camp is that way.`,
        `Goblin arrows are embedded in a signpost pointing ${vague}.`,
        `Smoke rises ${vague}. That's where they're holed up.`,
      ],
      "haunted-shrine": [
        `The lights drift ${vague}, leaving a trail of faint luminescence.`,
        `Stone etchings mark a path ${vague}. The source of the haunting lies there.`,
        `Cold spots on the ground form a trail ${vague}.`,
      ],
    };

    const localTroubleClues: Record<string, string> = {
      "missing-daughter": "A traveler here says your daughter came by to play, but headed back home ages ago.",
      "missing-scout": "A villager says the scout rested here but returned to base the same day.",
      "lost-relic": "A merchant says thieves showed the relic here, then doubled back to where they came from.",
      "goblin-camp": "A hunter says the goblins set up camp nearby but pulled back to their stronghold.",
      "haunted-shrine": "A hermit says the lights passed through, but their source is back where you started.",
    };

    let clueText: string;
    if (sameRegion) {
      clueText = localTroubleClues[template.id] ?? template.clueText;
    } else {
      const options = directionalClues[template.id] ?? [template.clueText];
      clueText = pick(options);
    }

    return {
      id: `${template.id}-${index + 1}`,
      template_id: template.id,
      type: template.type,
      title: template.title,
      giver_region_id: giverId,
      clue_region_id: clueId,
      final_region_id: finalId,
      reward: QUEST_REWARDS[index % QUEST_REWARDS.length],
      giver_text: template.giverText,
      hidden_objective: template.hiddenObjective,
      clue_text: clueText,
      final_text: template.finalText,
    };
  });
}

export function generateWorld(): WorldDetails {
  // 1. Place boss
  const boss = generateBoss();

  // 2. Place treasure (never the boss region)
  const treasureRegionId = generateTreasure(boss.regionId);

  // 3. Place items (never on boss/treasure regions)
  const hiddenItems = generateHiddenItems(boss.regionId, treasureRegionId);

  // 4. Healing regions — boss/treasure/item regions stay safe spots
  const protectedIds = new Set<string>([
    boss.regionId,
    treasureRegionId,
    ...hiddenItems.map((i) => i.region_id),
  ]);
  const healingRegions = generateHealingRegions(protectedIds);

  // 5. Toxic regions — ~1/3 of the map, never on boss/treasure/item/healing regions
  const toxicExclude = new Set<string>([
    ...protectedIds,
    ...healingRegions.map((h) => h.region_id),
  ]);
  const toxicRegions = generateToxicRegions(toxicExclude);

  // 6. World lore
  const bossRegion = regions.find((r) => r.id === boss.regionId);
  const worldLore = generateWorldLore(boss.name, bossRegion?.name || "the unknown");
  const oldLadyStart = pick(regions).id;

  return {
    boss_region: boss.regionId,
    treasure_region: treasureRegionId,
    hidden_items: hiddenItems,
    toxic_regions: toxicRegions,
    healing_regions: healingRegions,
    quests: generateQuests(),
    old_lady_region: oldLadyStart,
    boss_name: boss.name,
    boss_lore: boss.lore,
    world_lore: worldLore,
  };
}
