"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { io, Socket } from "socket.io-client";
import type { ServerToClientEvents, ClientToServerEvents } from "@/types/game";

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function useSocket() {
  const socketRef = useRef<GameSocket | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    // In the hybrid deploy the realtime server lives on a separate host (the app is
    // on Vercel, which can't run a persistent socket). NEXT_PUBLIC_SOCKET_URL points
    // the browser there. Unset (local dev / single-host) → same origin as the page.
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL || window.location.origin;

    const socket: GameSocket = io(socketUrl, {
      path: "/socket.io",
      autoConnect: true,
      // Prefer a single WebSocket. Without this Socket.IO long-polls (a new HTTP
      // request roughly every second) until/unless it upgrades — wasteful and, behind
      // some proxies, it never upgrades. Polling stays as a fallback if WS is blocked.
      transports: ["websocket", "polling"],
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    socketRef.current = socket;

    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  const emit = useCallback(
    <E extends keyof ClientToServerEvents>(
      event: E,
      ...args: Parameters<ClientToServerEvents[E]>
    ) => {
      socketRef.current?.emit(event, ...args);
    },
    []
  );

  const on = useCallback(
    <E extends keyof ServerToClientEvents>(
      event: E,
      handler: ServerToClientEvents[E]
    ) => {
      socketRef.current?.on(event, handler as any);
      return () => {
        socketRef.current?.off(event, handler as any);
      };
    },
    []
  );

  return { connected, emit, on, socket: socketRef.current };
}
