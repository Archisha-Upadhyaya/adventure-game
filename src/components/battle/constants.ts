import type { RoleId } from "@/types/game";
import { BOSS_SPRITE_URL, heroSpriteUrl } from "@/lib/visuals/sprites";

export const BOSS_NAME = "The Dread Wyrm";
export const BOSS_TITLE = "Three-Headed Tyrant of the Ashen Deep";
/** Smooth vector boss art (faces left); falls back to the old pixel PNG if missing. */
export const BOSS_SPRITE = BOSS_SPRITE_URL;
export const BOSS_SPRITE_FALLBACK = "/sprites/characters/last_boss.png";
export const BOSS_ASPECT = 900 / 700; // same ratio as the 1152x896 fallback

/** Actor id used for the boss in the effect director. */
export const BOSS_ID = "__boss__";

export const roleColors: Record<string, string> = {
  WARRIOR: "#ef4444",
  MAGE: "#8b5cf6",
  HEALER: "#22c55e",
  ROGUE: "#5eead4",
  NAVIGATOR: "#3b82f6",
  HUNTER: "#f59e0b",
};

export const roleNames: Record<string, string> = {
  WARRIOR: "Warrior",
  MAGE: "Mage",
  HEALER: "Healer",
  ROGUE: "Rogue",
  NAVIGATOR: "Navigator",
  HUNTER: "Hunter",
};

export function roleColor(role: RoleId | string | null | undefined): string {
  return roleColors[role ?? ""] ?? "#d4a24c";
}

/** Full-proportion SVG hero art (faces right, 2:3). */
export function heroSprite(role: RoleId | string | null | undefined): string | null {
  if (!role) return null;
  return heroSpriteUrl(role);
}

/** Old chibi pixel PNG, used only when the SVG is missing. */
export function heroSpriteFallback(role: RoleId | string | null | undefined): string | null {
  if (!role) return null;
  return `/sprites/characters/${role.toLowerCase()}.png`;
}

export const abilityInfo: Record<string, { name: string; desc: string; cooldown: number }> = {
  WARRIOR: { name: "Battle Cry", desc: "+2 team dmg, 2 rounds", cooldown: 3 },
  MAGE: { name: "Arcane Burst", desc: "15 damage", cooldown: 2 },
  HEALER: { name: "Greater Heal", desc: "Restore 20 HP", cooldown: 0 },
  NAVIGATOR: { name: "Protective Guidance", desc: "50% dmg reduction", cooldown: 2 },
  HUNTER: { name: "Precise Shot", desc: "Ignores defense", cooldown: 2 },
  ROGUE: { name: "Shadow Veil", desc: "Untargetable or Crit", cooldown: 3 },
};

export const battleItemInfo: Record<string, { name: string; desc: string }> = {
  ancient_shield: { name: "Ancient Shield", desc: "Restore 25 HP (one-time use)" },
  mystic_potion: { name: "Mystic Potion", desc: "Choose a permanent bonus" },
  arcane_staff: { name: "Arcane Staff", desc: "+1 damage on next attack" },
  divine_amulet: { name: "Divine Amulet", desc: "Restore 10 HP" },
  shadowfang: { name: "Shadowfang", desc: "Evade next boss attack" },
  compass_of_light: { name: "Compass of Light", desc: "Reveal boss next attack" },
};

export const ONE_TIME_ITEMS = ["ancient_shield", "divine_amulet", "shadowfang", "compass_of_light", "arcane_staff"];

export function isItemUsableForRole(itemId: string, role: RoleId | null): boolean {
  if (!role) return false;
  // Class-specific items: primary class uses them via its ability instead
  if (itemId === "arcane_staff" && role === "MAGE") return false;
  if (itemId === "divine_amulet" && role === "HEALER") return false;
  if (itemId === "shadowfang" && role === "ROGUE") return false;
  return true;
}

export function usableBattleItems(inventory: string[], role: RoleId | null, used: string[]): string[] {
  return inventory.filter((itemId) => {
    if (!battleItemInfo[itemId]) return false;
    if (!isItemUsableForRole(itemId, role)) return false;
    if (ONE_TIME_ITEMS.includes(itemId) && used.includes(itemId)) return false;
    return true;
  });
}

/** Positions of the eyes in the fallback PNG (percent of the image box); only overlaid on that art. */
export const BOSS_EYES: { x: number; y: number }[] = [
  { x: 19.8, y: 25.9 },
  { x: 24.0, y: 25.5 },
  { x: 30.6, y: 18.8 },
  { x: 34.6, y: 18.9 },
  { x: 42.4, y: 24.1 },
  { x: 46.4, y: 23.7 },
];

/** Sprite-relative mouth positions (fractions 0..1) used as breath/roar origins. */
export const BOSS_MOUTHS: { x: number; y: number }[] = [
  { x: 0.185, y: 0.31 },
  { x: 0.3, y: 0.235 },
  { x: 0.42, y: 0.29 },
];

export type BossAbilityKind = "fire" | "claw" | "tail" | "miasma" | "stomp" | "roar" | "generic";

export function detectBossAbility(text: string): { kind: BossAbilityKind; name: string } {
  const m = /Boss used ([^!]+)!/i.exec(text);
  const name = m?.[1]?.trim() ?? "";
  const t = (name || text).toLowerCase();
  if (t.includes("fire") || t.includes("flame") || t.includes("breath")) return { kind: "fire", name: name || "Fire Breath" };
  if (t.includes("claw")) return { kind: "claw", name: name || "Shadow Claw" };
  if (t.includes("tail")) return { kind: "tail", name: name || "Tail Swipe" };
  if (t.includes("miasma") || t.includes("darkness")) return { kind: "miasma", name: name || "Dark Miasma" };
  if (t.includes("stomp") || t.includes("ground")) return { kind: "stomp", name: name || "Crushing Stomp" };
  if (t.includes("roar")) return { kind: "roar", name: name || "Roar of Ruin" };
  return { kind: "generic", name: name || "Wyrm Strike" };
}

export type HeroAbilityKind =
  | "battle_cry"
  | "arcane_burst"
  | "greater_heal"
  | "guidance"
  | "precise_shot"
  | "veil_untargetable"
  | "veil_crit"
  | "revive"
  | "unknown";

export function detectHeroAbility(text: string, role: RoleId | null | undefined): HeroAbilityKind {
  const t = text.toLowerCase();
  if (t.includes("revive")) return "revive";
  if (t.includes("battle cry")) return "battle_cry";
  if (t.includes("arcane burst")) return "arcane_burst";
  if (t.includes("precise shot")) return "precise_shot";
  if (t.includes("protects") || t.includes("guidance")) return "guidance";
  if (t.includes("heals") || t.includes("greater heal")) return "greater_heal";
  if (t.includes("untargetable")) return "veil_untargetable";
  if (t.includes("critical")) return "veil_crit";
  switch (role) {
    case "WARRIOR": return "battle_cry";
    case "MAGE": return "arcane_burst";
    case "HEALER": return "greater_heal";
    case "NAVIGATOR": return "guidance";
    case "HUNTER": return "precise_shot";
    case "ROGUE": return "veil_crit";
    default: return "unknown";
  }
}

export const heroAbilityNames: Record<HeroAbilityKind, string> = {
  battle_cry: "Battle Cry",
  arcane_burst: "Arcane Burst",
  greater_heal: "Greater Heal",
  guidance: "Protective Guidance",
  precise_shot: "Precise Shot",
  veil_untargetable: "Shadow Veil",
  veil_crit: "Shadow Veil",
  revive: "Revive Ally",
  unknown: "Ability",
};
