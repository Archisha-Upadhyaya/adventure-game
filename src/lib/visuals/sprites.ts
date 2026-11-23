/**
 * Single source of truth for character art. Every screen (map tokens, battle,
 * dialogue, HUD, landing page) should resolve sprite URLs through here so the
 * art set can be swapped in one place.
 *
 * Heroes are grim, full-proportion dark-fantasy figures drawn as SVG
 * (viewBox 0 0 400 600, transparent background, feet at bottom-centre),
 * so render them SMOOTH, not pixelated.
 */
export type HeroRole = "WARRIOR" | "MAGE" | "HEALER" | "ROGUE" | "NAVIGATOR" | "HUNTER";

export const HERO_SPRITE_SIZE = { w: 400, h: 600 } as const;

export function heroSpriteUrl(role: string | null | undefined): string {
  const r = (role ?? "warrior").toLowerCase();
  return `/sprites/heroes/${r}.svg`;
}

/** Final boss art. */
export const BOSS_SPRITE_URL = "/sprites/heroes/boss.svg";
export const BOSS_SPRITE_SIZE = { w: 900, h: 700 } as const;

/** The new art is vector, so never pixelate it. */
export const SPRITE_PIXELATED = false;
