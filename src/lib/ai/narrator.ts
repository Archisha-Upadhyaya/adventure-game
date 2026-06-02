import type { WorldEntity, Player, RoomEvent } from "@/types/game";
import regionsData from "@/data/regions.json";

interface NarrateContext {
  roomId: string;
  action: string;
  player: { username: string; role: string | null; hp: number };
  worldEntity: WorldEntity | null;
  recentEvents: RoomEvent[];
  regionName?: string;
  damage?: number;
  healing?: number;
  itemName?: string;
  bossName?: string;
}

const lastNarrationTime = new Map<string, number>();
// Short cooldown only to coalesce bursts; turns are already spaced out by audio playback.
const COOLDOWN_MS = 800;

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "llama-3.1-8b-instant";

/** Look up a region's terrain type from its display name. */
function regionTypeByName(name?: string): string | null {
  if (!name) return null;
  const r = (regionsData.regions as any[]).find((x) => x.name === name);
  return r?.type ?? null;
}

/** Build a terse description of what just happened, or null if nothing notable. */
function buildImpact(ctx: NarrateContext): string | null {
  const parts: string[] = [];
  if (ctx.damage) parts.push(`took ${ctx.damage} damage`);
  if (ctx.healing) parts.push(`recovered ${ctx.healing} HP`);
  if (ctx.itemName) parts.push(`found ${ctx.itemName}`);
  return parts.length > 0 ? parts.join(", ") : null;
}

export async function generateNarrative(ctx: NarrateContext): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return "";

  const now = Date.now();
  const last = lastNarrationTime.get(ctx.roomId) ?? 0;
  if (now - last < COOLDOWN_MS) return "";

  const role = ctx.player.role ? `the ${ctx.player.role.toLowerCase()}` : "the adventurer";
  const regionType = regionTypeByName(ctx.regionName);
  const impact = buildImpact(ctx);

  // Keep the context lean — the model gets only role, location, terrain and the
  // outcome of the latest move. No game rules.
  const system =
    "You narrate a dark fantasy adventure. Reply in EXACTLY one short vivid line. " +
    "Always third person — never use 'I', 'you', or 'we'; refer to the hero by role " +
    "(the warrior, the healer, etc.). Tie the imagery to the terrain: a forest may hide " +
    "wild beasts, a swamp festers with disease, a village feels calmer and safer. Do not " +
    "mention numbers, HP, dice or game mechanics.";

  const user = [
    `Hero: ${role}`,
    `Location: ${ctx.regionName ?? "the wilds"}${regionType ? ` (a ${regionType})` : ""}`,
    impact
      ? `What just happened: ${role} ${impact}.`
      : "What just happened: nothing eventful — a long, quiet journey onward.",
  ].join("\n");

  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        max_tokens: 60,
        temperature: 0.9,
      }),
    });

    if (!res.ok) return "";
    const data = await res.json();
    const text = (data?.choices?.[0]?.message?.content ?? "").trim().replace(/\s+/g, " ");
    if (text) lastNarrationTime.set(ctx.roomId, Date.now());
    return text;
  } catch {
    return "";
  }
}
