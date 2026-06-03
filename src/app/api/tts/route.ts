// Text-to-speech narration endpoint.
// The browser fetches this with the narrative text (so the request is visible in the
// Network tab) and plays the returned WAV audio.
//
// Uses Groq's PlayAI TTS, which returns a ready-to-play WAV directly. This is far more
// reliable than Gemini's preview TTS (which streamed PCM inside JSON and frequently
// failed) and uses the same GROQ_API_KEY already powering the narration text.

const GROQ_TTS_URL = "https://api.groq.com/openai/v1/audio/speech";
const GROQ_TTS_MODEL = "playai-tts";

// A deep, narrator-style voice for the dark-fantasy dungeon-master tone.
// Override with GROQ_TTS_VOICE if you prefer a different PlayAI voice.
const VOICE_NAME = process.env.GROQ_TTS_VOICE || "Briggs-PlayAI";

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return Response.json({ error: "TTS not configured" }, { status: 503 });
    }

    const { text } = await request.json();
    if (!text || typeof text !== "string" || !text.trim()) {
      return Response.json({ error: "text required" }, { status: 400 });
    }

    // Cap length to keep latency reasonable. Generous enough for the full opening
    // narration to be read in one piece (PlayAI TTS handles long input fine).
    const spoken = text.trim().slice(0, 1500);

    const res = await fetch(GROQ_TTS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: GROQ_TTS_MODEL,
        voice: VOICE_NAME,
        input: spoken,
        response_format: "wav",
      }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return Response.json({ error: "TTS upstream failed", detail }, { status: 502 });
    }

    const audio = Buffer.from(await res.arrayBuffer());
    if (audio.length === 0) {
      return Response.json({ error: "No audio returned" }, { status: 502 });
    }

    return new Response(new Uint8Array(audio), {
      status: 200,
      headers: {
        "Content-Type": "audio/wav",
        "Cache-Control": "no-store",
      },
    });
  } catch (err: any) {
    return Response.json({ error: err?.message || "TTS error" }, { status: 500 });
  }
}
