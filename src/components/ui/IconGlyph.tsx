import type { CSSProperties, ReactNode } from "react";
import type { ItemId } from "@/types/game";

/**
 * Small hand-drawn inline SVG icon set (24x24, stroke = currentColor).
 * Usage: <IconGlyph name="heart" className="w-4 h-4 text-blood" />
 */
const PATHS: Record<string, ReactNode> = {
  heart: <path d="M12 20.5s-7.5-4.6-9.3-9.5A4.8 4.8 0 0 1 12 7.6a4.8 4.8 0 0 1 9.3 3.4c-1.8 4.9-9.3 9.5-9.3 9.5z" />,
  heartFill: <path fill="currentColor" d="M12 20.5s-7.5-4.6-9.3-9.5A4.8 4.8 0 0 1 12 7.6a4.8 4.8 0 0 1 9.3 3.4c-1.8 4.9-9.3 9.5-9.3 9.5z" />,
  bolt: <path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12z" />,
  gem: (
    <>
      <path d="M6 3h12l4 6-10 12L2 9z" />
      <path d="M2 9h20M9 3l3 18M15 3l-3 18" />
    </>
  ),
  bag: (
    <>
      <path d="M5 9h14l-1.2 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8z" />
      <path d="M9 9V7a3 3 0 0 1 6 0v2" />
      <path d="M9 13h6" />
    </>
  ),
  scroll: (
    <>
      <path d="M7 4h11a2 2 0 0 1 2 2v1h-4" />
      <path d="M16 7v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1h10v1a2 2 0 0 0 2 2" />
      <path d="M7 4a2 2 0 0 0-2 2v11" />
      <path d="M9 9h4M9 12h4" />
    </>
  ),
  book: (
    <>
      <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" />
      <path d="M4 21V5M19 19v2H6" />
      <path d="M9 7h6M9 10h4" />
    </>
  ),
  speaker: (
    <>
      <path d="M4 9h4l5-4v14l-5-4H4z" />
      <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
    </>
  ),
  speakerOff: (
    <>
      <path d="M4 9h4l5-4v14l-5-4H4z" />
      <path d="m17 9 5 6M22 9l-5 6" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  chevronLeft: <path d="m15 5-7 7 7 7" />,
  chevronRight: <path d="m9 5 7 7-7 7" />,
  sword: (
    <>
      <path d="M14.5 3H21v6.5L10 20.5 3.5 14z" />
      <path d="m6 17-3 3M8.5 12.5l3 3" />
    </>
  ),
  swords: (
    <>
      <path d="M14.5 17.5 3 6V3h3l11.5 11.5" />
      <path d="m13 19 6-6M16 16l4 4M19 21l2-2" />
      <path d="M9.5 6.5 18 3h3v3l-3.5 8.5" />
      <path d="M5 14l-2 2 2 2 2-2" />
    </>
  ),
  staff: (
    <>
      <path d="M6 21 15 9" />
      <circle cx="17" cy="6.5" r="3.2" />
      <path d="M17 1.5v1.5M21.5 6.5H20M12.5 6.5H14" />
    </>
  ),
  amulet: (
    <>
      <path d="M6 3c0 4 2.7 7 6 7s6-3 6-7" />
      <path d="M12 10v1.5" />
      <path d="m12 12 4.5 4.5L12 21l-4.5-4.5z" />
      <circle cx="12" cy="16.5" r="1.2" fill="currentColor" />
    </>
  ),
  dagger: (
    <>
      <path d="M19 3 9.5 12.5l2 2L21 5V3z" />
      <path d="m7 12 5 5M9.5 14.5 4 20M3 21l1-1" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5z" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2" />
    </>
  ),
  bow: (
    <>
      <path d="M5 3c7 2 14 9 16 16" />
      <path d="M5 3 21 19" />
      <path d="M3 21 14 10M14 10l-1-3M14 10l3 1" />
    </>
  ),
  shield: (
    <>
      <path d="M12 2.5 20 5.5v6c0 5-3.6 8.6-8 10-4.4-1.4-8-5-8-10v-6z" />
      <path d="M12 6v12M7 10h10" />
    </>
  ),
  potion: (
    <>
      <path d="M9.5 3h5M10 3v5L5.5 15.5A4 4 0 0 0 9 21.5h6a4 4 0 0 0 3.5-6L14 8V3" />
      <path d="M7 15h10" />
      <circle cx="11" cy="18" r="0.8" fill="currentColor" />
      <circle cx="14" cy="17" r="0.6" fill="currentColor" />
    </>
  ),
  skull: (
    <>
      <path d="M5 11a7 7 0 1 1 14 0c0 2.8-1.4 3.8-1.4 5.3V19a1 1 0 0 1-1 1H7.4a1 1 0 0 1-1-1v-2.7C6.4 14.8 5 13.8 5 11z" />
      <circle cx="9.3" cy="11.5" r="1.5" fill="currentColor" />
      <circle cx="14.7" cy="11.5" r="1.5" fill="currentColor" />
      <path d="M10 20v-2M14 20v-2" />
    </>
  ),
  crown: (
    <>
      <path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z" />
      <path d="M5 19h14" />
    </>
  ),
  flag: (
    <>
      <path d="M5 21V3" />
      <path d="M5 4h11l-2 4 2 4H5" />
    </>
  ),
  hourglass: (
    <>
      <path d="M6 3h12M6 21h12" />
      <path d="M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7" />,
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" />
    </>
  ),
  dice: (
    <>
      <path d="M12 2.5 21 7.5v9L12 21.5 3 16.5v-9z" />
      <path d="M3 7.5 12 12.5l9-5M12 12.5v9" />
    </>
  ),
  quill: (
    <>
      <path d="M20 3C11 4 6 10 5 19" />
      <path d="M20 3c-1 6-5 10-11 11" />
      <path d="M3 21l2-2" />
    </>
  ),
  footprints: (
    <>
      <path d="M7 15c-1.6 0-2.5-1.8-2.5-4.2S5.6 6 7.3 6s2.4 2.2 2.2 4.6S8.6 15 7 15z" />
      <path d="M5 17.5h4" />
      <path d="M16.8 11c1.6 0 2.6-1.8 2.6-4.2S18.3 2 16.6 2s-2.4 2.2-2.2 4.6.8 4.4 2.4 4.4z" />
      <path d="M14.8 13.5h4" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  sparkle: <path d="M12 2.5 13.8 10.2 21.5 12l-7.7 1.8L12 21.5l-1.8-7.7L2.5 12l7.7-1.8z" />,
  leaf: (
    <>
      <path d="M5 19C5 10 10 4 20 4c0 10-6 15-15 15z" />
      <path d="M5 19 14 10" />
    </>
  ),
  flame: <path d="M12 21.5c-4 0-7-2.6-7-6.6 0-4.5 4-6.5 4-11 2.5 1.5 4.6 4.3 4.6 7 1-1 1.5-2 1.6-3.5 2 1.6 3.8 4.4 3.8 7.5 0 4-3 6.6-7 6.6z" />,
  snowflake: <path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5" />,
  mountain: (
    <>
      <path d="M2 20 9 7l4 6 2.5-3.5L22 20z" />
      <path d="m7 11 2 1.5L11 10" />
    </>
  ),
  tree: (
    <>
      <path d="M12 2 6 10h3l-4 6h14l-4-6h3z" />
      <path d="M12 16v6" />
    </>
  ),
  house: (
    <>
      <path d="M3 11 12 3l9 8" />
      <path d="M5 9.5V20h14V9.5" />
      <path d="M10 20v-5h4v5" />
    </>
  ),
  temple: (
    <>
      <path d="M3 9 12 3l9 6z" />
      <path d="M5 9v10M9.5 9v10M14.5 9v10M19 9v10M3 21h18M4 19h16" />
    </>
  ),
  wave: (
    <>
      <path d="M2 10c2.5-2 5-2 7.5 0s5 2 7.5 0 3.5-1.6 5 0" />
      <path d="M2 15c2.5-2 5-2 7.5 0s5 2 7.5 0 3.5-1.6 5 0" />
      <path d="M2 20c2.5-2 5-2 7.5 0s5 2 7.5 0 3.5-1.6 5 0" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
    </>
  ),
  mesa: (
    <>
      <path d="M2 20h20" />
      <path d="M4 20 6.5 10h11L20 20" />
      <path d="M6.5 10h11l-1-3h-9z" />
    </>
  ),
  hills: (
    <>
      <path d="M2 19c2-5 5-7 8-7s5 3 6 7" />
      <path d="M10 13c1.5-3.5 4-5.5 6.5-5.5S21 10 22 19H2" />
    </>
  ),
  swamp: (
    <>
      <path d="M2 18c2.5-1.5 5-1.5 7.5 0s5 1.5 7.5 0 3.5-1.2 5 0" />
      <path d="M7 15V7M7 7c-1 0-2 1-2 2.5M7 7c1 0 2 1 2 2.5" />
      <path d="M15 15V9M13 12h4" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    </>
  ),
  portal: (
    <>
      <ellipse cx="12" cy="12" rx="6" ry="9" />
      <path d="M12 7c-2 1.5-2 8.5 0 10M12 7c2 1.5 2 8.5 0 10" />
    </>
  ),
  rewind: <path d="M11 6 3 12l8 6zM21 6l-8 6 8 6z" />,
  plus: <path d="M12 4v16M4 12h16" />,
  ankh: (
    <>
      <path d="M12 11c-2.5 0-4-2-4-4.2S9.6 3 12 3s4 1.6 4 3.8S14.5 11 12 11z" />
      <path d="M12 11v10M7 13.5h10" />
    </>
  ),
  key: (
    <>
      <circle cx="7.5" cy="12" r="4" />
      <path d="M11.5 12H21M18 12v3M15 12v2" />
    </>
  ),
  door: (
    <>
      <path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17" />
      <path d="M3 21h18M15 12h.01" />
    </>
  ),
  feather: (
    <>
      <path d="M20 4c-6 0-12 5-12 12v4" />
      <path d="M8 16c5 0 9-3 10-8" />
      <path d="M8 20 4 20" />
    </>
  ),
};

export type GlyphName = keyof typeof PATHS;

export function IconGlyph({
  name,
  className = "w-4 h-4",
  strokeWidth = 1.7,
  style,
  title,
}: {
  name: GlyphName | string;
  className?: string;
  strokeWidth?: number;
  style?: CSSProperties;
  title?: string;
}) {
  const content = PATHS[name] ?? PATHS.sparkle;
  return (
    <svg
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      style={style}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
    >
      {title && <title>{title}</title>}
      {content}
    </svg>
  );
}

/** Glyph + accent colour for each item. */
export const ITEM_GLYPH: Record<ItemId, { glyph: GlyphName; color: string }> = {
  titan_blade: { glyph: "sword", color: "#f0642d" },
  arcane_staff: { glyph: "staff", color: "#9b6cff" },
  divine_amulet: { glyph: "amulet", color: "#f3d27a" },
  shadowfang: { glyph: "dagger", color: "#5eead4" },
  compass_of_light: { glyph: "compass", color: "#7dd3fc" },
  hunters_bow: { glyph: "bow", color: "#f59e0b" },
  ancient_shield: { glyph: "shield", color: "#cbd5e1" },
  mystic_potion: { glyph: "potion", color: "#e879f9" },
};

/** Glyph + tint for each biome/region type. */
export const BIOME_GLYPH: Record<string, { glyph: GlyphName; color: string; label: string }> = {
  frozen: { glyph: "snowflake", color: "#7dd3fc", label: "Frozen Wastes" },
  volcano: { glyph: "flame", color: "#f0642d", label: "Volcanic" },
  mountains: { glyph: "mountain", color: "#b9a989", label: "Mountains" },
  plateau: { glyph: "mesa", color: "#d6b98a", label: "Plateau" },
  shrine: { glyph: "temple", color: "#f3d27a", label: "Shrine" },
  forest: { glyph: "tree", color: "#5ee08a", label: "Forest" },
  village: { glyph: "house", color: "#fbbf77", label: "Village" },
  hilly: { glyph: "hills", color: "#a3c47a", label: "Hills" },
  swamp: { glyph: "swamp", color: "#8fbf5a", label: "Swamp" },
  desert: { glyph: "sun", color: "#f5c35b", label: "Desert" },
  beach: { glyph: "wave", color: "#67e8f9", label: "Coast" },
};
