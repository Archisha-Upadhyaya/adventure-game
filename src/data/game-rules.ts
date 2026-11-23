import type { RoleId, ItemId } from "@/types/game";
import { MAX_HP } from "@/types/game";

export function getActualMaxHp(player: { max_hp_bonus?: number }): number {
  return MAX_HP + (player.max_hp_bonus ?? 0);
}

export const STARTING_HP = 100;
export const BASE_BOSS_HP = 200;

/** Scale boss HP based on the number of living players entering the battle. */
export function getScaledBossHp(playerCount: number): number {
  if (playerCount <= 1) return 150;
  if (playerCount === 2) return 200;
  if (playerCount === 3) return 270;
  return 350;
}
export const BOSS_BASE_DAMAGE = 15;
export const MAX_INVENTORY_SIZE = 3;
export const HEALER_EXTRA_HEALING = 10;
export const WARRIOR_BOSS_ROLL_BONUS = 1;
export const WARRIOR_TOXIC_DAMAGE_REDUCTION = 0.5;
export const TITAN_BLADE_TOXIC_DEFENSE = 3;
// Boss combat uses a standard six-sided die for both sides
export const DICE_SIDES = 6;

export const ACTION_COST = 1;

export const ROLE_MAX_AP: Record<RoleId, number> = {
  WARRIOR: 3,
  MAGE: 3,
  HEALER: 3,
  NAVIGATOR: 3,
  HUNTER: 3,
  ROGUE: 5,
};

export function getRoleMaxAp(role: RoleId, bonus = 0): number {
  return ROLE_MAX_AP[role] + bonus;
}

/** Base damage per role, used as the Hero Base Damage in boss combat. */
export function getRoleBaseDamage(role: RoleId): number {
  return ROLES[role]?.base_damage ?? 0;
}

export function hasAncientShield(inventory: ItemId[]): boolean {
  return inventory.includes("ancient_shield");
}

export function getForestHealingBonus(role: RoleId, inventory: ItemId[]): number {
  let bonus = 0;
  if (role === "HUNTER") bonus += 5;
  if (inventory.includes("hunters_bow")) bonus += 5;
  return bonus;
}

export function getHealingBonus(role: RoleId, inventory: ItemId[]): number {
  if (role === "HEALER" && inventory.includes("divine_amulet")) return 10;
  return 0;
}

export function getToxicDamageReduction(role: RoleId, damage: number): number {
  if (role === "WARRIOR") return Math.floor(damage * WARRIOR_TOXIC_DAMAGE_REDUCTION);
  return damage;
}

/** Extra toxic-region defense (flat HP reduction) from items, for non-warrior roles. */
export function getToxicItemDefense(role: RoleId, inventory: ItemId[]): number {
  let defense = 0;
  // Titan Blade: non-warriors gain +3 toxic-region defense
  if (role !== "WARRIOR" && inventory.includes("titan_blade")) defense += TITAN_BLADE_TOXIC_DEFENSE;
  return defense;
}

export function getBossRollBonus(role: RoleId): number {
  return role === "WARRIOR" ? WARRIOR_BOSS_ROLL_BONUS : 0;
}

export function getItemBonusDamage(role: RoleId, inventory: ItemId[]): number {
  let bonus = 0;
  // Titan Blade: +5 boss damage for Warrior, +1 for others
  if (inventory.includes("titan_blade")) {
    bonus += role === "WARRIOR" ? 5 : 1;
  }
  // Hunter's Bow: +5 adjacent boss damage for Hunter, +1 for others
  if (inventory.includes("hunters_bow")) {
    bonus += role === "HUNTER" ? 5 : 1;
  }
  return bonus;
}

/** Battle-specific passive weapon bonus (applied during boss battle attacks). */
export function getBattleWeaponBonus(role: RoleId, inventory: ItemId[], isFirstAttack: boolean): number {
  let bonus = 0;
  // Titan Blade (Iron Greatsword): +3 battle damage for Warrior, +1 for others
  if (inventory.includes("titan_blade")) {
    bonus += role === "WARRIOR" ? 3 : 1;
  }
  // Hunter's Bow (Hunter's Longbow): first attack +5 for Hunter, +2 for others
  if (inventory.includes("hunters_bow") && isFirstAttack) {
    bonus += role === "HUNTER" ? 5 : 2;
  }
  return bonus;
}

export function hasRerollAbility(role: RoleId, inventory: ItemId[]): boolean {
  return inventory.includes("arcane_staff");
}

export interface RoleConfig {
  id: RoleId;
  name: string;
  base_damage: number;
  description: string;
  abilities: string[];
}

export const ROLES: Record<RoleId, RoleConfig> = {
  WARRIOR: {
    id: "WARRIOR",
    name: "Warrior",
    base_damage: 10,
    description: "Tanky fighter. +1 to Boss Battle rolls and reduced toxic damage.",
    abilities: ["boss_roll_bonus", "reduced_toxic_damage"],
  },
  MAGE: {
    id: "MAGE",
    name: "Mage",
    base_damage: 9,
    description:
      "Arcane caster. Teleport to any region and rewind moves.",
    abilities: ["teleport", "rewind"],
  },
  HEALER: {
    id: "HEALER",
    name: "Healer",
    base_damage: 5,
    description: "Support. One full heal/revive and HP transfer.",
    abilities: ["extra_temple_healing", "revive", "transfer_hp"],
  },
  ROGUE: {
    id: "ROGUE",
    name: "Rogue",
    base_damage: 7,
    description: "Agile scout. Starts each turn with 5 AP; reveal one hidden item.",
    abilities: ["extra_ap", "peek_hidden_item"],
  },
  NAVIGATOR: {
    id: "NAVIGATOR",
    name: "Navigator",
    base_damage: 6,
    description: "Pathfinder. Ask whether a route is safe; reveal one nearby location.",
    abilities: ["ask_safe_route", "reveal_nearby_location"],
  },
  HUNTER: {
    id: "HUNTER",
    name: "Hunter",
    base_damage: 8,
    description: "Ranger. Attack the Boss from adjacent tiles; Forest heals teammates.",
    abilities: ["adjacent_boss_attack", "forest_healing"],
  },
};

export interface ItemConfig {
  id: ItemId;
  name: string;
  description: string;
  role_bonuses: Partial<Record<RoleId, string>>;
  universal_effect: string;
}

export const ITEMS: Record<ItemId, ItemConfig> = {
  titan_blade: {
    id: "titan_blade",
    name: "Titan Blade",
    description: "A massive sword forged in volcanic fire.",
    role_bonuses: { WARRIOR: "+3 Boss Battle damage" },
    universal_effect: "+1 Boss Battle damage",
  },
  arcane_staff: {
    id: "arcane_staff",
    name: "Arcane Staff",
    description: "A staff pulsing with ancient magical energy.",
    role_bonuses: { MAGE: "Arcane Burst +5 damage" },
    universal_effect: "+1 damage on next attack",
  },
  divine_amulet: {
    id: "divine_amulet",
    name: "Divine Amulet",
    description: "A holy relic that radiates warm light.",
    role_bonuses: { HEALER: "Healing +10 HP" },
    universal_effect: "Restore 10 HP once during Boss Battle",
  },
  shadowfang: {
    id: "shadowfang",
    name: "Shadowfang",
    description: "A dagger that seems to bend shadows around it.",
    role_bonuses: { ROGUE: "Backstab +7 damage" },
    universal_effect: "Evade next Boss attack once",
  },
  compass_of_light: {
    id: "compass_of_light",
    name: "Compass of Light",
    description: "Points toward hidden treasures.",
    role_bonuses: { NAVIGATOR: "Reveal Boss next attack (3 round CD)" },
    universal_effect: "Reveal Boss next attack once per battle",
  },
  hunters_bow: {
    id: "hunters_bow",
    name: "Hunter's Bow",
    description: "A bow carved from elder wood.",
    role_bonuses: { HUNTER: "First attack +5 damage" },
    universal_effect: "First attack +2 damage",
  },
  ancient_shield: {
    id: "ancient_shield",
    name: "Ancient Shield",
    description: "A shield imbued with protective wards.",
    role_bonuses: {},
    universal_effect: "Restore 25 HP (one-time use)",
  },
  mystic_potion: {
    id: "mystic_potion",
    name: "Mystic Potion",
    description: "A swirling elixir of unpredictable power.",
    role_bonuses: {},
    universal_effect: "Choose: +2 Damage, +10 Max HP, or +1 Boss Roll (permanent)",
  },
};
