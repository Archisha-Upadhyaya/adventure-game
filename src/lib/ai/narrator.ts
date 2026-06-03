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

/**
 * The full opening narration — a fixed, location-free paragraph read aloud by the TTS
 * when the game first begins. It uses ONLY the boss name, never any region/location.
 */
export function introFallback(bossName: string): string {
  return (
    `Welcome, adventurers, to the Schattenreich — a realm once shared in peace by elves, ` +
    `dwarves, and humans alike, where forests sang and mountains stood proud against the sky. ` +
    `That peace has been shattered. The dark lord ${bossName} has risen, and its minions now ` +
    `pour across the land, smothering every village in shadow and turning the wilds against all ` +
    `who dare to wander them. Yet hope is not wholly lost. Somewhere in this broken world lies ` +
    `an ancient treasure with the power to drive back the darkness — but it is guarded, and the ` +
    `beast must fall before it can be claimed. Gather your courage, heroes, and stand together. ` +
    `The fate of the Schattenreich now rests in your hands.`
  );
}

/**
 * The opening narration spoken when the game first begins. It sets the scene from the
 * world's boss name only — it must NEVER reveal locations (boss/treasure regions,
 * directions, or where anything is hidden), so we deliberately pass no region data.
 */
export async function generateIntro(bossName: string): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return introFallback(bossName);

  const system =
    "You are the opening narrator of a dark-fantasy co-op adventure. Write a stirring " +
    "welcome of 2 to 4 sentences, addressed to 'adventurers'. Establish a world once shared " +
    "in peace by elves, dwarves and humans, now infested by a dark lord's minions. You MAY " +
    "name the dark lord. CRITICAL: do NOT reveal or hint at ANY specific place, region, " +
    "direction, or where anything (the lord, treasure, items) is located. No numbers, no game " +
    "mechanics. Second person, present tense.";
  const user = `The dark lord is named ${bossName}. Write the opening welcome.`;

  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        max_tokens: 180,
        temperature: 0.9,
      }),
    });
    if (!res.ok) return introFallback(bossName);
    const data = await res.json();
    const text = (data?.choices?.[0]?.message?.content ?? "").trim().replace(/\s+/g, " ");
    return text || introFallback(bossName);
  } catch {
    return introFallback(bossName);
  }
}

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
