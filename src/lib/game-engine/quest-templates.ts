import type { QuestReward, QuestTemplate } from "@/types/game";

export const QUEST_TEMPLATES: QuestTemplate[] = [
  {
    id: "missing-daughter",
    type: "rescue",
    title: "Missing Daughter",
    giverText: "My daughter wandered off into the woods and hasn't come back. Please, find her.",
    hiddenObjective: "Search the area for signs of where she went.",
    clueText: "You find small footprints and a torn ribbon leading through the undergrowth.",
    finalText: "There she is — alive and unharmed, just stuck in a thicket. She's relieved to see you.",
  },
  {
    id: "missing-scout",
    type: "rescue",
    title: "Missing Scout",
    giverText: "Our scout vanished beyond the watch fires. Will you look?",
    hiddenObjective: "Find the scout's trail.",
    clueText: "A torn signal flag points toward the final trail.",
    finalText: "The scout is alive, wounded, and grateful.",
  },
  {
    id: "lost-relic",
    type: "recovery",
    title: "Lost Relic",
    giverText: "A sacred relic was stolen in the night. Will you recover it?",
    hiddenObjective: "Find where the thieves passed.",
    clueText: "You uncover relic dust and a broken clasp.",
    finalText: "The relic gleams beneath old roots and shadow.",
  },
  {
    id: "goblin-camp",
    type: "hunt",
    title: "Goblin Camp",
    giverText: "Goblins have been raiding our stores. Track them back to their camp and put an end to it.",
    hiddenObjective: "Follow the raiders' trail.",
    clueText: "Fresh ash, crude arrows, and gnawed bones reveal their route.",
    finalText: "The goblins fled when they saw you coming. Their camp is scattered, the raids are over.",
  },
  {
    id: "haunted-shrine",
    type: "investigation",
    title: "Haunted Shrine",
    giverText: "Strange lights circle the shrine. Will you investigate?",
    hiddenObjective: "Study the first omen.",
    clueText: "The lights form a path across the old stones.",
    finalText: "You calm the haunting and recover its secret.",
  },
];

export const QUEST_REWARDS: QuestReward[] = [
  { type: "max_ap", amount: 1, label: "+1 AP per round permanently" },
  { type: "base_damage", amount: 2, label: "+2 Base Damage" },
  { type: "max_hp", amount: 10, label: "+10 Max HP" },
  { type: "boss_roll", amount: 1, label: "+1 Boss Roll" },
  { type: "inventory_slot", amount: 1, label: "Extra Inventory Slot" },
  { type: "reveal_boss_direction", label: "Reveal Boss Direction" },
  { type: "reveal_treasure_direction", label: "Reveal Treasure Direction" },
  { type: "reveal_dangerous_region", label: "Reveal Dangerous Region" },
  { type: "random_item", label: "Random Item" },
];
