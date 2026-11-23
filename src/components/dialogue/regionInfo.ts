import regionsData from "@/data/regions.json";

interface RegionLite {
  id: string;
  name: string;
  type: string;
  center: { x: number; y: number };
}

const REGIONS = (regionsData as unknown as { regions: RegionLite[] }).regions;

export function regionInfo(id: string | null | undefined): { name: string; type: string | null } {
  const r = id ? REGIONS.find((x) => x.id === id) : undefined;
  return { name: r?.name ?? "the wilds", type: r?.type ?? null };
}

const TERRAIN: Record<string, string> = {
  forest: "forest", frozen: "frozen wastes", volcano: "volcanic lands", mountains: "mountains",
  plateau: "high ground", swamp: "boglands", desert: "deserts", beach: "coastal lands",
  hilly: "hills", shrine: "ancient site", village: "settlement",
};

/** Same vague direction hint the Quest Log shows ("north-east forest"). */
export function vagueRegionHint(id: string | null | undefined): string {
  const r = id ? REGIONS.find((x) => x.id === id) : undefined;
  if (!r) return "unknown wilds";
  const c = r.center;
  const ns = c.y < 305 ? "north" : c.y > 530 ? "south" : "";
  const ew = c.x < 450 ? "west" : c.x > 720 ? "east" : "";
  const dir = `${ns}${ns && ew ? "-" : ""}${ew}` || "central";
  return `${dir} ${TERRAIN[r.type] ?? "wilds"}`;
}
