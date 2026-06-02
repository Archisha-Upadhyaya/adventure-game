import type { RoleId, ItemId } from "@/types/game";

export const STARTING_HP = 100;
export const STARTING_STAMINA = 100;
export const MOVEMENT_COST_DEFAULT = 5;
export const MOVEMENT_COST_ROGUE = 3;
export const REST_STAMINA_RESTORE = 5;
export const BASE_BOSS_HP = 200;
export const BOSS_BASE_DAMAGE = 15;
export const MAX_INVENTORY_SIZE = 3;

// Mage "Teleport": each move costs a flat stamina amount regardless of how many
// regions are crossed, and that cost grows by this step every move (5, 10, 15, ...).
export const MAGE_TELEPORT_STAMINA_STEP = 5;
export const HEALER_EXTRA_HEALING = 10;
export const HEALER_TEMPLE_BONUS_STAMINA = 10;
export const WARRIOR_BOSS_ROLL_BONUS = 1;
export const WARRIOR_TOXIC_DAMAGE_REDUCTION = 0.5;
export const TITAN_BLADE_TOXIC_DEFENSE = 3;
// Boss combat uses a standard six-sided die for both sides
export const DICE_SIDES = 6;

export function getMovementCost(role: RoleId): number {
  return role === "ROGUE" ? MOVEMENT_COST_ROGUE : MOVEMENT_COST_DEFAULT;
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
  // Titan Blade only boosts boss damage for the Warrior
  if (role === "WARRIOR" && inventory.includes("titan_blade")) bonus += 5;
  // Hunter's Bow only boosts the Hunter's adjacent boss attacks
  if (role === "HUNTER" && inventory.includes("hunters_bow")) bonus += 5;
  return bonus;
}

export function hasRerollAbility(role: RoleId, inventory: ItemId[]): boolean {
  return role === "MAGE" || inventory.includes("arcane_staff");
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
      "Arcane caster. Activate Teleport to move any distance for a flat stamina toll that climbs 5/10/15… per teleport used. Can rewind the last move and reroll.",
    abilities: ["teleport", "rewind", "reroll"],
  },
  HEALER: {
    id: "HEALER",
    name: "Healer",
    base_damage: 5,
    description: "Support. +10 Temple stamina, one full heal/revive, and HP transfer.",
    abilities: ["extra_temple_healing", "revive", "transfer_hp"],
  },
  ROGUE: {
    id: "ROGUE",
    name: "Rogue",
    base_damage: 7,
    description: "Agile scout. Movement costs only 3 stamina; reveal one hidden item.",
    abilities: ["reduced_movement_cost", "peek_hidden_item"],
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
    role_bonuses: { WARRIOR: "+5 boss damage" },
    universal_effect: "+3 toxic region defense",
  },
  arcane_staff: {
    id: "arcane_staff",
    name: "Arcane Staff",
    description: "A staff pulsing with ancient magical energy.",
    role_bonuses: { MAGE: "Teleport cost reduced by 5" },
    universal_effect: "One extra boss reroll",
  },
  divine_amulet: {
    id: "divine_amulet",
    name: "Divine Amulet",
    description: "A holy relic that radiates warm light.",
    role_bonuses: { HEALER: "+10 healing" },
    universal_effect: "Restore 10 HP once",
  },
  shadowfang: {
    id: "shadowfang",
    name: "Shadowfang",
    description: "A dagger that seems to bend shadows around it.",
    role_bonuses: { ROGUE: "One free movement turn" },
    universal_effect: "Ignore one movement HP cost",
  },
  compass_of_light: {
    id: "compass_of_light",
    name: "Compass of Light",
    description: "Points toward hidden treasures.",
    role_bonuses: { NAVIGATOR: "Reveal two nearby locations" },
    universal_effect: "One additional safe-route question",
  },
  hunters_bow: {
    id: "hunters_bow",
    name: "Hunter's Bow",
    description: "A bow carved from elder wood.",
    role_bonuses: { HUNTER: "+5 adjacent boss damage" },
    universal_effect: "Forest healing +5",
  },
  ancient_shield: {
    id: "ancient_shield",
    name: "Ancient Shield",
    description: "A shield imbued with protective wards.",
    role_bonuses: {},
    universal_effect: "Ignore one toxic effect",
  },
  mystic_potion: {
    id: "mystic_potion",
    name: "Mystic Potion",
    description: "Choose: heal 25 HP OR gain +3 damage next boss attack.",
    role_bonuses: {},
    universal_effect: "Heal 25 HP or +3 next boss damage",
  },
};
