import type { Player, RoleId, RegionActionId } from "@/types/game";
import regionsData from "@/data/regions.json";

/** Dark-glass toast with a gold edge; the left accent bar follows the toast's text colour. */
export const toastStyle = {
  background: "linear-gradient(180deg, rgba(28, 22, 40, 0.94), rgba(12, 10, 18, 0.96))",
  color: "#ecdfc2",
  border: "1px solid rgba(212, 162, 76, 0.45)",
  borderLeft: "3px solid currentColor",
  borderRadius: "10px",
  boxShadow: "0 12px 32px -10px rgba(0, 0, 0, 0.9), inset 0 1px 0 rgba(243, 210, 122, 0.12)",
  backdropFilter: "blur(8px)",
  fontFamily: "var(--font-body), Georgia, serif",
  fontSize: "16px",
  lineHeight: "1.35",
  padding: "10px 14px",
};

export interface Point { x: number; y: number; }
export interface Region {
  id: string; name: string; type: string; healing: number;
  damage: { hp: number; itemLoss: boolean }; boundings: Point[];
  center: Point; neighbors: string[];
}

export const typeColors: Record<string, string> = {
  village: "#4ade80", forest: "#22c55e", shrine: "#fbbf24",
  swamp: "#65a30d", frozen: "#0ea5e9", volcano: "#ef4444",
  desert: "#f59e0b", plateau: "#a8a29e", hilly: "#78716c",
  beach: "#06b6d4", mountains: "#57534e",
};

export const roleColors: Record<string, string> = {
  WARRIOR: "#ef4444",
  MAGE: "#8b5cf6",
  HEALER: "#22c55e",
  ROGUE: "#6b7280",
  NAVIGATOR: "#3b82f6",
  HUNTER: "#f59e0b",
};

export const roleBaseAp: Record<RoleId, number> = {
  WARRIOR: 3,
  MAGE: 3,
  HEALER: 3,
  NAVIGATOR: 3,
  HUNTER: 3,
  ROGUE: 5,
};

export function getAbilityIdForRole(role: RoleId | null): string {
  if (!role) return "";
  const map: Record<string, string> = {
    WARRIOR: "battle_cry",
    MAGE: "arcane_burst",
    HEALER: "greater_heal",
    NAVIGATOR: "protective_guidance",
    HUNTER: "precise_shot",
    ROGUE: "shadow_veil",
  };
  return map[role] ?? "";
}

export function getPlayerColor(player: Player): string {
  return player.role ? roleColors[player.role] || "#a1a1aa" : "#a1a1aa";
}

export function regionNameById(id: string): string {
  const r = (regionsData.regions as any[]).find((x) => x.id === id);
  return r?.name || `Region ${id}`;
}

/** Regions sharing a land border with `regionId` (precomputed in regions.json). */
export function getAdjacentRegionIds(regionId: string): string[] {
  const r = (regionsData.regions as Region[]).find((x) => x.id === regionId);
  return r?.neighbors ? [...r.neighbors] : [];
}

export const regionActionsByType: Record<string, { id: RegionActionId; label: string; category: "get_resources" | "get_information" }[]> = {
  forest:    [{ id: "hunt",             label: "Hunt",             category: "get_resources"   },
              { id: "scout",            label: "Scout",            category: "get_information" }],
  village:   [{ id: "talk",             label: "Talk",             category: "get_information" },
              { id: "rest",             label: "Rest",             category: "get_resources"   }],
  shrine:    [{ id: "pray",             label: "Pray",             category: "get_information" },
              { id: "blessing",         label: "Blessing",         category: "get_resources"   }],
  frozen:    [{ id: "investigate",      label: "Investigate",      category: "get_information" },
              { id: "endure",           label: "Endure",           category: "get_resources"   }],
  desert:    [{ id: "search_ruins",     label: "Search Ruins",     category: "get_information" },
              { id: "follow_tracks",    label: "Follow Tracks",    category: "get_information" }],
  swamp:     [{ id: "explore",          label: "Explore",          category: "get_information" },
              { id: "gather_herbs",     label: "Gather Herbs",     category: "get_resources"   }],
  plateau:   [{ id: "observe",          label: "Observe",          category: "get_information" },
              { id: "mine",             label: "Mine",             category: "get_resources"   }],
  volcano:   [{ id: "search_lava_cave", label: "Search Lava Cave", category: "get_information" },
              { id: "forge",            label: "Forge",            category: "get_resources"   }],
  beach:     [{ id: "search_shore",     label: "Search Shore",     category: "get_information" },
              { id: "fish",             label: "Fish",             category: "get_resources"   }],
  mountains: [{ id: "observe",          label: "Observe",          category: "get_information" },
              { id: "investigate",      label: "Investigate",      category: "get_information" }],
  hilly:     [{ id: "scout",            label: "Scout",            category: "get_information" },
              { id: "hunt",             label: "Hunt",             category: "get_resources"   }],
};

export function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function drawCharacterSprite(
  ctx: CanvasRenderingContext2D,
  role: string,
  color: string,
  isSelf: boolean
) {
  const r = isSelf ? 8 : 6;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, -r * 2.2, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-r * 0.6, -r * 1.2, r * 1.2, r * 2);
  ctx.fillRect(-r * 1.5, -r * 0.8, r * 3, r * 0.5);

  if (role === "WARRIOR") {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r * 1.2, -r * 1.5);
    ctx.lineTo(r * 1.2, -r * 3);
    ctx.stroke();
    ctx.fillStyle = "#d4d4d8";
    ctx.fillRect(r * 0.8, -r * 3.2, r * 0.8, r * 0.6);
  } else if (role === "MAGE") {
    ctx.fillStyle = "#a78bfa";
    ctx.beginPath();
    ctx.moveTo(0, -r * 3.5);
    ctx.lineTo(-r * 0.8, -r * 1.5);
    ctx.lineTo(r * 0.8, -r * 1.5);
    ctx.closePath();
    ctx.fill();
  } else if (role === "HEALER") {
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(-r * 0.15, -r * 3, r * 0.3, r * 1.2);
    ctx.fillRect(-r * 0.5, -r * 2.5, r, r * 0.3);
  } else if (role === "ROGUE") {
    ctx.strokeStyle = "#d4d4d8";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-r * 1.5, -r * 0.5);
    ctx.lineTo(r * 2, 0);
    ctx.stroke();
  } else if (role === "NAVIGATOR") {
    ctx.fillStyle = "#60a5fa";
    ctx.beginPath();
    ctx.arc(0, -r * 3.5, r * 0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (role === "HUNTER") {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r * 1, -r * 1);
    ctx.quadraticCurveTo(r * 2, -r * 2, r * 1, -r * 3);
    ctx.stroke();
  }
}
