# HYBRID deploy: this image runs ONLY the Socket.IO realtime server (socket-server.ts).
# The Next.js app itself is hosted on Vercel. No `next build` is needed here, so the
# image is small and starts fast. Works on Railway, Render, Fly.io, a VPS, etc.

FROM node:20-alpine
RUN corepack enable
WORKDIR /app

# Runtime-only deps (no build step → no devDeps). `tsx` is a prod dependency.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod

# Source the socket server needs (game logic, data, types).
COPY socket-server.ts tsconfig.json ./
COPY src ./src

ENV NODE_ENV=production
# The host sets PORT; socket-server.ts falls back to 3001.
EXPOSE 3001
CMD ["pnpm", "start:socket"]
