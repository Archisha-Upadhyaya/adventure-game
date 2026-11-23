import { NextResponse } from "next/server";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "llama-3.1-8b-instant";

interface NarrateBody {
  event_type: string;
  player_name?: string;
  player_role?: string;
  region_name?: string;
  region_type?: string;
  damage?: number;
  healing?: number;
  item_name?: string;
  quest_title?: string;
  ability_name?: string;
  boss_name?: string;
  detail?: string;
}

const EVENT_SYSTEM_PROMPT = [
  "You are the chronicler of a dark-fantasy adventure. You write entries for a hero's travel journal.",
  "Write in a weathered, first-person diary style — as if the hero is jotting down what happened.",
  "Keep it to ONE or TWO short sentences. Be vivid but concise.",
  "For damage or healing ONLY, append the exact amount in parentheses at the end, like: (-2 HP) or (+3 HP).",
  "For item found/lost, quest, movement, and other events: do NOT add any parenthetical text — just narrate what happened.",
  "Never invent stats like reputation, stealth, morale, etc. Only reference HP if applicable.",
  "Never use the hero's name — refer to them by role (the warrior, the healer, etc.).",
  "No markdown, no formatting, just plain text.",
].join(" ");

function buildUserPrompt(e: NarrateBody): string {
  const role = e.player_role ? `the ${e.player_role}` : "the adventurer";
  const loc = e.region_name ? ` in ${e.region_name}` : "";

  switch (e.event_type) {
    case "game_start":
      return `Event: Game begins. Boss: ${e.boss_name ?? "unknown"}. Write a journal entry about setting out on the quest.`;
    case "movement":
      return `Event: Hero moved${loc}. Terrain: ${e.region_type ?? "unknown"}.${e.damage ? ` Took ${e.damage} damage from the terrain.` : ""}${e.healing ? ` Recovered ${e.healing} HP.` : ""}${e.item_name ? ` Found ${e.item_name}.` : ""} Write a journal entry.`;
    case "combat_hero":
      return `Event: ${role} attacked the boss${e.boss_name ? ` (${e.boss_name})` : ""}. Dealt ${e.damage ?? 0} damage. Write a journal entry.`;
    case "combat_boss":
      return `Event: The boss attacked ${role}${loc}. Hero took ${e.damage ?? 0} damage. Write a journal entry.`;
    case "item_found":
      return `Event: ${role} found ${e.item_name ?? "an item"}${loc}. Write a journal entry. Do NOT add any parenthetical stats.`;
    case "item_lost":
      return `Event: ${role} lost ${e.item_name ?? "an item"}${loc}. Write a journal entry. Do NOT add any parenthetical stats.`;
    case "quest_offered":
      return `Event: A quest was offered — "${e.quest_title ?? "unknown quest"}". Write a journal entry.`;
    case "quest_completed":
      return `Event: ${role} completed the quest "${e.quest_title ?? "unknown"}". Write a journal entry.`;
    case "old_lady":
      return `Event: ${role} spoke to the old woman. She said: "${e.detail ?? "..."}". Write a journal entry.`;
    case "battle_hero_attack":
      return `Event: ${role} struck the boss in the final battle. Dealt ${e.damage ?? 0} damage. Write a journal entry.`;
    case "battle_boss_attack":
      return `Event: The boss used "${e.ability_name ?? "an attack"}" on ${role}. Dealt ${e.damage ?? 0} damage. Write a journal entry.`;
    case "battle_victory":
      return `Event: The boss has been defeated! Write a triumphant journal entry.`;
    case "battle_defeat":
      return `Event: All heroes have fallen. Write a somber journal entry.`;
    case "battle_begin":
      return `Event: The final battle against ${e.boss_name ?? "the boss"} begins! Write a journal entry.`;
    case "heal_narrative":
    case "toxic_narrative":
      return `Event: ${role}${loc}. ${e.detail ?? ""} Write a journal entry.`;
    default:
      return `Event: ${e.event_type}. ${e.detail ?? ""} Write a journal entry.`;
  }
}

export async function POST(req: Request) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ narration: "" }, { status: 200 });
  }

  const body: NarrateBody = await req.json();
  const userPrompt = buildUserPrompt(body);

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
          { role: "system", content: EVENT_SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        max_tokens: 80,
        temperature: 0.85,
      }),
    });

    if (!res.ok) return NextResponse.json({ narration: "" }, { status: 200 });
    const data = await res.json();
    const text = (data?.choices?.[0]?.message?.content ?? "").trim().replace(/\s+/g, " ");
    return NextResponse.json({ narration: text });
  } catch {
    return NextResponse.json({ narration: "" }, { status: 200 });
  }
}
