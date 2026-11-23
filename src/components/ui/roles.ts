import type { RoleId } from "@/types/game";
import { heroSpriteUrl } from "@/lib/visuals/sprites";

export const ROLE_ORDER: RoleId[] = ["WARRIOR", "MAGE", "HEALER", "ROGUE", "NAVIGATOR", "HUNTER"];

/** Presentation-only metadata for each hero class (colours, titles, flavour). */
export interface RoleTheme {
  /** Canonical role colour (matches the map tokens). */
  color: string;
  /** Glow colour used for halos; rogue gets a shadowy teal so it isn't dull grey. */
  glow: string;
  /** Short epithet shown under the class name. */
  title: string;
  /** One-line flavour text. */
  flavor: string;
  /** The two signature abilities (display names). */
  abilities: [string, string];
}

export const ROLE_THEME: Record<RoleId, RoleTheme> = {
  WARRIOR: {
    color: "#ef4444",
    glow: "#ef4444",
    title: "Sworn Blade",
    flavor: "Scarred veteran of a hundred sieges. Poison barely slows them; their blade bites the beast deepest.",
    abilities: ["Battle Fury", "Iron Skin"],
  },
  MAGE: {
    color: "#8b5cf6",
    glow: "#9b6cff",
    title: "Veil-Breaker",
    flavor: "Bargains with things beyond the veil to tear through space, and to drag time back a step.",
    abilities: ["Teleport", "Rewind"],
  },
  HEALER: {
    color: "#22c55e",
    glow: "#5ee08a",
    title: "Last Candle",
    flavor: "Bleeds their own life into dying comrades, and once may pull a soul back from the grave.",
    abilities: ["Mend Ally", "Revive"],
  },
  ROGUE: {
    color: "#6b7280",
    glow: "#5eead4",
    title: "Knife in the Fog",
    flavor: "A knife in the fog. Moves before anyone else wakes and smells hidden relics in the dark.",
    abilities: ["Scout", "Swift Step"],
  },
  NAVIGATOR: {
    color: "#3b82f6",
    glow: "#4fa8ff",
    title: "Reader of Dead Stars",
    flavor: "Reads omens in dead stars to find where the beast lairs and the treasure lies buried.",
    abilities: ["Survey", "Divine"],
  },
  HUNTER: {
    color: "#f59e0b",
    glow: "#f59e0b",
    title: "Warden of the Black Wood",
    flavor: "Stalks the beast from the treeline and looses arrows from the next ridge. The old woods mend the wounded.",
    abilities: ["Ranged Shot", "Nature's Gift"],
  },
};

/** Hero art URL (delegates to the shared sprite registry). Prefer <HeroImage/>, which has a fallback. */
export function roleSprite(role: RoleId): string {
  return heroSpriteUrl(role);
}

export function roleGlow(role: RoleId | null | undefined): string {
  return role ? ROLE_THEME[role].glow : "#d4a24c";
}
