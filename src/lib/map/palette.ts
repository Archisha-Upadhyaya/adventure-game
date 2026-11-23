/** Colour helpers and biome palettes for the painted world map. */

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgba(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** Mix two hex colours (t=0 -> a, t=1 -> b). */
export function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a), B = hexToRgb(b);
  const c = A.map((v, i) => Math.round(v + (B[i] - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Lighten (amt>0) or darken (amt<0) a hex colour. */
export function shade(hex: string, amt: number): string {
  return amt >= 0 ? mix(hex, "#ffffff", amt) : mix(hex, "#000000", -amt);
}

export interface BiomePalette {
  base: string;
  tones: string[]; // 4-6 tones used for blotchy painted variation
  accent: string;
}

export const BIOME: Record<string, BiomePalette> = {
  forest:    { base: "#2c4a25", tones: ["#24401f", "#355a2b", "#3f6a31", "#1d3519", "#466f35"], accent: "#7fb453" },
  mountains: { base: "#6c6a68", tones: ["#5c5b5c", "#7b7976", "#87847e", "#55555a", "#6f6b63"], accent: "#eef3f7" },
  frozen:    { base: "#e3ecf4", tones: ["#d3e1ee", "#f4f8fb", "#c8d9e9", "#e9f1f7", "#dbe6f1"], accent: "#9fc3e0" },
  volcano:   { base: "#2e2526", tones: ["#3a2d2b", "#241c1e", "#4a3c38", "#5b4d47", "#33292a"], accent: "#ff6a1a" },
  desert:    { base: "#d6ae6b", tones: ["#e2bd7d", "#c99f5d", "#dcb675", "#bf9252", "#e9c98f"], accent: "#f3dca8" },
  beach:     { base: "#e6cf9b", tones: ["#efdcae", "#dcc28a", "#f3e4bd", "#d6bb80", "#e9d5a6"], accent: "#ffffff" },
  swamp:     { base: "#3e4529", tones: ["#4a5230", "#333a22", "#55512f", "#2c3320", "#465034"], accent: "#8a9a4a" },
  plateau:   { base: "#a87d54", tones: ["#b98d5f", "#9a7049", "#c49a6b", "#8d6644", "#b08560"], accent: "#d9b689" },
  hilly:     { base: "#78a050", tones: ["#86b05a", "#6b9147", "#91ba64", "#5f8540", "#7ea957"], accent: "#a9cc72" },
  village:   { base: "#86a95a", tones: ["#93b562", "#7a9d51", "#9cbd6b", "#6f9149", "#8aae5e"], accent: "#e8d9b8" },
  shrine:    { base: "#9db472", tones: ["#aac07c", "#93aa69", "#b8c98a", "#c9cf92", "#8aa261"], accent: "#f3d27a" },
};

/** Per-region palette tweaks so same-type regions still feel unique. */
export const REGION_TINT: Record<string, { tint: string; amt: number }> = {
  "Twilight Mountains": { tint: "#5b4a7a", amt: 0.18 },
  "Whispering Woods": { tint: "#1f3d44", amt: 0.25 },
  "Emerald Glade": { tint: "#2f8f4a", amt: 0.22 },
  "Mushroom Grove": { tint: "#4a2f55", amt: 0.18 },
  "Elder Elf Forest": { tint: "#3b6b2a", amt: 0.12 },
  "Ashen Desert": { tint: "#8f8678", amt: 0.38 },
  "Scorched Plains": { tint: "#c0602d", amt: 0.22 },
  "Stormy Cape": { tint: "#8a8f94", amt: 0.4 },
  "Coral Beach": { tint: "#f2a99a", amt: 0.16 },
  "Coral Reef": { tint: "#f0b3a0", amt: 0.12 },
  "Crystal Cavern": { tint: "#7d6f9a", amt: 0.28 },
  "Lighthouse Point": { tint: "#8f8f70", amt: 0.3 },
  "Misty Ravine": { tint: "#5d8070", amt: 0.25 },
  "Highland Pass": { tint: "#8c8a62", amt: 0.25 },
  "Sunken Ruins": { tint: "#4f8a7c", amt: 0.25 },
  "Mystic Skyhall": { tint: "#c9d6e8", amt: 0.25 },
  "Shadowmere Outpost": { tint: "#5d6b44", amt: 0.2 },
  "Shipwreck Bay": { tint: "#5a5032", amt: 0.15 },
  "Northern Wastes": { tint: "#b8cde0", amt: 0.15 },
};

export function regionPalette(type: string, name: string): BiomePalette {
  const p = BIOME[type] ?? BIOME.hilly;
  const t = REGION_TINT[name];
  if (!t) return p;
  return { base: mix(p.base, t.tint, t.amt), tones: p.tones.map((c) => mix(c, t.tint, t.amt)), accent: p.accent };
}

export const ROLE_COLORS: Record<string, string> = {
  WARRIOR: "#ef4444",
  MAGE: "#8b5cf6",
  HEALER: "#22c55e",
  ROGUE: "#5eead4",
  NAVIGATOR: "#3b82f6",
  HUNTER: "#f59e0b",
};

export function roleGlow(role: string | null | undefined): string {
  return (role && ROLE_COLORS[role]) || "#d4a24c";
}

/** Night-time ocean: ink-black depths, muted teal only on the shelves. */
export const OCEAN = {
  abyss: "#05080f",
  deep: "#070d1a",
  mid: "#0b1a2a",
  shelf: "#123040",
  shallow: "#1d4c56",
  lagoon: "#2f6f6c",
  foam: "#cfe6ea",
};

/** Global night grade applied to the painted land (multiply + desaturate). */
export const NIGHT_GRADE = {
  multiply: "#666c86",
  desaturate: 0.3,
  moon: "rgba(170,190,235,0.22)",
  shadow: "rgba(6,8,20,0.45)",
};
