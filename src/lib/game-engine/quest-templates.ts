import type { QuestReward, QuestTemplate } from "@/types/game";

export const QUEST_TEMPLATES: QuestTemplate[] = [
  {
    id: "missing-daughter",
    type: "rescue",
    title: "Missing Daughter",
    giverText: "My daughter was captured. Will you help?",
    hiddenObjective: "Travel to the clue site and search for tracks.",
    clueText: "You find tracks leading deeper into danger.",
    finalText: "You discover and rescue the missing daughter.",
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
    giverText: "Goblins harry the roads. Will you break their camp?",
    hiddenObjective: "Track the raiders.",
    clueText: "Fresh ash and crude arrows reveal their route.",
    finalText: "The camp is scattered before it can strike again.",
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
