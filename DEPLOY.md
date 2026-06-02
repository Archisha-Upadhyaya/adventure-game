# Deploying Schattenreich (Hybrid: Vercel app + Socket.IO host)

This app uses a realtime Socket.IO server that **cannot run on Vercel** (serverless
has no persistent connections). The hybrid setup keeps the Next.js app on Vercel and
runs **only** the socket server on a small always-on Node host.

```
Browser ──► Vercel (Next app, /api/rooms/*, /api/tts)   ◄─ the only URL users visit
   │
   └──(WebSocket)──► Socket host (socket-server.ts)  ──► Supabase DB ◄── Vercel
```

Users only ever visit the **Vercel URL**. The page opens the WebSocket to the socket
host in the background — that URL is never shown to users.

## 1. Deploy the socket server on Render (free, no credit card)

The included `render.yaml` + the socket-only `start:socket` script run just
`socket-server.ts` (no `next build`). Render's free web tier needs **no credit card**
and supports WebSockets.

1. Push this repo to GitHub.
2. Render → **New → Blueprint** → select the repo (`render.yaml` is picked up).
3. Set these env vars (the socket server reads them from the environment):

   | Var | Notes |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | server DB access (secret) |
   | `GROQ_API_KEY` | narration text (secret) |
   | `SOCKET_ALLOWED_ORIGIN` | optional; set to your Vercel URL to lock down CORS (default `*`) |

4. Deploy. You'll get a URL like `https://schattenreich-socket.onrender.com`. Open
   `…/health` — it should say `socket server ok`. Keep this URL for step 2.

### Keep it warm (avoid cold starts) — free, no card

Render's free instance sleeps after ~15 min idle (the next connection then takes
~30–50s). Stop that by pinging it on a schedule:

1. Create a free account at **uptimerobot.com**.
2. Add a new **HTTP(s) monitor** → URL = `https://<your-render-app>.onrender.com/health`,
   interval = **5 minutes**.

That steady traffic keeps the instance awake, so it behaves essentially always-on.

## 2. Deploy the app on Vercel

Import the repo in Vercel as usual. Set these env vars:

| Var | Notes |
| --- | --- |
| `NEXT_PUBLIC_SOCKET_URL` | **the socket host URL from step 1** (e.g. `https://schattenreich-socket.onrender.com`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key (browser) |
| `SUPABASE_SERVICE_ROLE_KEY` | used by `/api/rooms/*` |
| `GROQ_API_KEY` | used by `/api/tts` |
| `GROQ_TTS_VOICE` | optional, defaults to `Briggs-PlayAI` |

Redeploy so `NEXT_PUBLIC_SOCKET_URL` is baked into the client bundle.

## 3. Verify

Open the Vercel URL, then the browser Network tab filtered by `socket.io`: you should
see **one** `websocket` connection (to your socket host) that stays open — not a
polling request every second.

## Local development

Unchanged: `pnpm dev` runs the combined Next + Socket.IO server (`server.ts`), and
`NEXT_PUBLIC_SOCKET_URL` is unset so the client connects to the same origin. To test
the split locally: run `pnpm dev:socket` (socket on :3001) and set
`NEXT_PUBLIC_SOCKET_URL=http://localhost:3001`.
