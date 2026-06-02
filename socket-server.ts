// Standalone Socket.IO server for the HYBRID deploy: the Next.js app runs on Vercel,
// and this tiny process (no Next build) runs the realtime game loop on an always-on
// Node host. The browser connects here via NEXT_PUBLIC_SOCKET_URL. Both this server
// and Vercel talk to the same Supabase DB, which is the shared source of truth.

// Load .env.local / .env for local runs (the host injects real env vars in prod).
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';

function loadEnvFile(file: string) {
  const fullPath = resolve(process.cwd(), file);
  if (!existsSync(fullPath)) return;
  for (const line of readFileSync(fullPath, 'utf-8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}
loadEnvFile('.env.local');
loadEnvFile('.env');

import { createServer } from 'http';
import { Server } from 'socket.io';
import { setupSocketHandlers } from './src/lib/socket-handlers';

const port = parseInt(process.env.PORT || '3001', 10);
// CORS for the WebSocket handshake. Default "*" is safe here (no cookies are used —
// the rejoin token travels in localStorage / message payloads). Restrict to your
// Vercel domain by setting SOCKET_ALLOWED_ORIGIN if you prefer.
const origin = process.env.SOCKET_ALLOWED_ORIGIN || '*';

const httpServer = createServer((req, res) => {
  // Lightweight health check for the host's monitor.
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('socket server ok');
    return;
  }
  res.writeHead(404);
  res.end();
});

const io = new Server(httpServer, {
  path: '/socket.io',
  cors: { origin, methods: ['GET', 'POST'] },
});

setupSocketHandlers(io);

httpServer.listen(port, () => {
  console.log(`> Socket.IO server running on port ${port}`);
});
