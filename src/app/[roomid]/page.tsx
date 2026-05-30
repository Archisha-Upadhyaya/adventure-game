"use client";

import { useState, useEffect, useRef, useCallback, use } from "react";
import { useSocket } from "@/hooks/useSocket";
import type {
  Player,
  GameStateSnapshot,
  BossCombatResult,
  RoomEvent,
  HiddenItem,
} from "@/types/game";
import { ROLES, ITEMS } from "@/data/game-rules";
import regionsData from "@/data/regions.json";

interface Point { x: number; y: number; }
interface Region {
  id: string; name: string; type: string; healing: number;
  damage: { hp: number; itemLoss: boolean }; boundings: Point[];
}

const typeColors: Record<string, string> = {
  village: "#4ade80", forest: "#22c55e", shrine: "#fbbf24",
  swamp: "#65a30d", frozen: "#0ea5e9", volcano: "#ef4444",
  desert: "#f59e0b", plateau: "#a8a29e", hilly: "#78716c",
  beach: "#06b6d4", mountains: "#57534e",
};

const playerColors = ["#3b82f6", "#8b5cf6", "#10b981", "#f59e0b", "#ec4899", "#06b6d4"];

export default function RoomPage({ params }: { params: Promise<{ roomid: string }> }) {
  const { roomid } = use(params);
  const { connected, emit, on } = useSocket();

  const [gameState, setGameState] = useState<GameStateSnapshot | null>(null);
  const [combatResult, setCombatResult] = useState<BossCombatResult | null>(null);
  const [gameResult, setGameResult] = useState<"WIN" | "LOSE" | null>(null);
  const [events, setEvents] = useState<RoomEvent[]>([]);
  const [currentPlayer, setCurrentPlayer] = useState<Player | null>(null);
  const [username, setUsername] = useState("");
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");
  const [hoveredRegion, setHoveredRegion] = useState<Region | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<Region | null>(null);
  const [showCombatModal, setShowCombatModal] = useState(false);
  const [useItemChoice, setUseItemChoice] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 1200, h: 800 });
  const regions = regionsData.regions as Region[];

  // Resize canvas to fill container
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setCanvasSize({ w: Math.floor(width), h: Math.floor(height) });
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Socket event listeners
  useEffect(() => {
    const cleanups = [
      on("game:state", (state) => {
        setGameState(state);
        // Find current player in state
        if (currentPlayer) {
          const updated = state.players.find((p) => p.id === currentPlayer.id);
          if (updated) setCurrentPlayer(updated);
        }
      }),
      on("game:player-joined", (data) => {
        if (!currentPlayer && data.player.username === username) {
          setCurrentPlayer(data.player);
        }
      }),
      on("game:event", (event) => setEvents((prev) => [...prev, event])),
      on("game:combat-result", (result) => {
        setCombatResult(result);
        setShowCombatModal(true);
      }),
      on("game:over", (data) => setGameResult(data.winner)),
      on("game:error", (data) => setError(data.message)),
      on("game:item-found", (data) => {
        setEvents((prev) => [
          ...prev,
          {
            id: Date.now().toString(),
            room_id: "",
            player_id: data.player_id,
            action_type: "ITEM_FOUND",
            action: `Found ${ITEMS[data.item_id]?.name || data.item_id}!`,
            effect: null,
            created_at: new Date().toISOString(),
          },
        ]);
      }),
      on("game:hp-updated", (data) => {
        if (currentPlayer?.id === data.player_id) {
          setCurrentPlayer((prev) => (prev ? { ...prev, hp: data.hp } : null));
        }
      }),
      on("rejoin-token" as any, (data: { rejoin_token: string }) => {
        localStorage.setItem("rejoin_token", data.rejoin_token);
      }),
    ];
    return () => cleanups.forEach((fn) => fn());
  }, [on, currentPlayer, username]);

  // Auto-rejoin
  useEffect(() => {
    const token = localStorage.getItem("rejoin_token");
    if (token && !joined && connected) {
      emit("join-room" as any, { room_code: roomid, username: "", rejoin_token: token });
      setJoined(true);
    }
  }, [connected, joined, emit, roomid]);

  const handleJoin = useCallback(() => {
    if (username.trim().length < 2) {
      setError("Username must be at least 2 characters");
      return;
    }
    emit("join-room" as any, { room_code: roomid, username: username.trim() });
    setJoined(true);
    setError("");
  }, [emit, roomid, username]);

  const handleStartGame = useCallback(() => {
    emit("room:start-game" as any);
  }, [emit]);

  const handleMove = useCallback(
    (regionId: string) => {
      if (!gameState || gameState.room.status !== "playing") return;
      emit("player-move" as any, { target_region_id: regionId });
    },
    [emit, gameState]
  );

  const handleAttack = useCallback(() => {
    emit("boss-attack" as any);
  }, [emit]);

  const handleStay = useCallback(() => {
    emit("game:stay");
  }, [emit]);

  const handleUseItem = useCallback(
    (itemId: string) => {
      if (itemId === "mystic_potion") {
        setUseItemChoice("mystic_potion");
        return;
      }
      emit("game:use-item", itemId as any);
    },
    [emit]
  );

  const handleMysticPotionChoice = useCallback(
    (choice: "heal" | "damage") => {
      emit("game:use-item", "mystic_potion");
      setUseItemChoice(null);
    },
    [emit]
  );

  // Seeded random for consistent rendering
  function seededRandom(seed: number): () => number {
    let s = seed;
    return () => {
      s = (s * 16807 + 0) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  // Canvas rendering
  const drawMap = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;

    ctx.clearRect(0, 0, W, H);

    // Scale and translate to fit the hex grid
    const mapMinX = 140, mapMaxX = 1020, mapMinY = 25, mapMaxY = 585;
    const mapW = mapMaxX - mapMinX;
    const mapH = mapMaxY - mapMinY;
    const padding = 40;
    const scaleX = (W - padding * 2) / mapW;
    const scaleY = (H - padding * 2) / mapH;
    const scale = Math.min(scaleX, scaleY);
    const offsetX = (W - mapW * scale) / 2 - mapMinX * scale;
    const offsetY = (H - mapH * scale) / 2 - mapMinY * scale;

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // Blue ocean background
    ctx.fillStyle = "#1a3a5c";
    ctx.fillRect(mapMinX - 100, mapMinY - 100, mapW + 200, mapH + 200);

    // Ocean wave texture
    const oceanRng = seededRandom(42);
    ctx.strokeStyle = "#0f2744";
    ctx.lineWidth = 1;
    for (let i = 0; i < 60; i++) {
      const wx = mapMinX - 80 + oceanRng() * (mapW + 160);
      const wy = mapMinY - 80 + oceanRng() * (mapH + 160);
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + 6, wy - 3, wx + 12, wy);
      ctx.stroke();
    }

    // Draw all regions as connected green landmass
    regions.forEach((region) => {
      const pts = region.boundings;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = "#2d5a27";
      ctx.fill();
    });

    // Subtle inner shading
    regions.forEach((region) => {
      const pts = region.boundings;
      const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, 60);
      gradient.addColorStop(0, "rgba(255,255,255,0.04)");
      gradient.addColorStop(1, "rgba(0,0,0,0.08)");
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();
    });

    // Type-colored overlay
    regions.forEach((region) => {
      const pts = region.boundings;
      const isHov = hoveredRegion?.id === region.id;
      const isSel = selectedRegion?.id === region.id;
      const isPlayerR = currentPlayer?.region_id === region.id;
      const color = typeColors[region.type] || "#71717a";
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = isSel ? color + "55" : isHov || isPlayerR ? color + "44" : color + "22";
      ctx.fill();
    });

    // Region borders
    regions.forEach((region) => {
      const pts = region.boundings;
      const isHov = hoveredRegion?.id === region.id;
      const isSel = selectedRegion?.id === region.id;
      const isPlayerR = currentPlayer?.region_id === region.id;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.strokeStyle = isSel ? "#ffffff" : isPlayerR ? "#ffd700" : isHov ? "#ffd700" : "#5c4a32";
      ctx.lineWidth = isSel ? 3 : isPlayerR ? 2.5 : isHov ? 2 : 1.2;
      ctx.stroke();
    });

    // Region names
    regions.forEach((region) => {
      const cx = region.boundings.reduce((s, p) => s + p.x, 0) / region.boundings.length;
      const cy = region.boundings.reduce((s, p) => s + p.y, 0) / region.boundings.length;
      const isHov = hoveredRegion?.id === region.id;
      const isSel = selectedRegion?.id === region.id;
      const isPlayerR = currentPlayer?.region_id === region.id;

      const nameWidth = ctx.measureText(region.name).width;
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.font = `bold ${isSel || isPlayerR ? 11 : isHov ? 10.5 : 9}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillRect(cx - nameWidth / 2 - 3, cy + 16, nameWidth + 6, 14);
      ctx.fillStyle = isSel || isPlayerR ? "#ffffff" : isHov ? "#ffd700" : "#e5e7eb";
      ctx.fillText(region.name, cx, cy + 23);
    });

    // Draw connections/roads between adjacent regions
    ctx.strokeStyle = "rgba(139,105,20,0.4)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    const drawnPairs = new Set<string>();
    regions.forEach((region) => {
      const c1 = { x: region.boundings.reduce((s, p) => s + p.x, 0) / region.boundings.length, y: region.boundings.reduce((s, p) => s + p.y, 0) / region.boundings.length };
      regions.forEach((other) => {
        if (region.id >= other.id) return;
        const c2 = { x: other.boundings.reduce((s, p) => s + p.x, 0) / other.boundings.length, y: other.boundings.reduce((s, p) => s + p.y, 0) / other.boundings.length };
        let sharesEdge = false;
        for (const p1 of region.boundings) {
          for (const p2 of other.boundings) {
            const dx = p1.x - p2.x;
            const dy = p1.y - p2.y;
            if (Math.sqrt(dx * dx + dy * dy) < 5) { sharesEdge = true; break; }
          }
          if (sharesEdge) break;
        }
        if (sharesEdge) {
          const key = `${region.id}-${other.id}`;
          if (!drawnPairs.has(key)) {
            drawnPairs.add(key);
            ctx.beginPath();
            ctx.moveTo(c1.x, c1.y);
            ctx.lineTo(c2.x, c2.y);
            ctx.stroke();
          }
        }
      });
    });
    ctx.setLineDash([]);

    // Draw player tokens
    if (gameState) {
      gameState.players.forEach((player, i) => {
        if (!player.region_id || player.hp <= 0) return;
        const region = regions.find((r) => r.id === player.region_id);
        if (!region) return;
        const cx = region.boundings.reduce((s, p) => s + p.x, 0) / region.boundings.length;
        const cy = region.boundings.reduce((s, p) => s + p.y, 0) / region.boundings.length;
        const color = playerColors[i % playerColors.length];

        const sameRegionPlayers = gameState.players.filter((p) => p.region_id === player.region_id);
        const idx = sameRegionPlayers.findIndex((p) => p.id === player.id);
        const pOffsetX = (idx - (sameRegionPlayers.length - 1) / 2) * 18;

        // Character sprite
        ctx.save();
        ctx.translate(cx + pOffsetX, cy + 10);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        if (player.id === currentPlayer?.id) {
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 8px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(player.username.slice(0, 6), 0, 18);
        ctx.restore();
      });
    }

    ctx.restore();

    // Title overlay
    ctx.fillStyle = "#e5e7eb";
    ctx.font = "bold 24px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SCHATTENREICH", W / 2, 28);
    ctx.fillStyle = "#9ca3af";
    ctx.font = "11px sans-serif";
    ctx.fillText("Click a region to move. Hover for details.", W / 2, 46);
  }, [regions, hoveredRegion, selectedRegion, currentPlayer, gameState]);

  useEffect(() => {
    drawMap();
  }, [drawMap]);

  // Hit detection with proper coordinate transform
  const getRegionAtPoint = useCallback(
    (clientX: number, clientY: number): Region | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * canvas.width;
      const y = ((clientY - rect.top) / rect.height) * canvas.height;

      const W = canvas.width;
      const H = canvas.height;
      const mapMinX = 140, mapMaxX = 1020, mapMinY = 25, mapMaxY = 585;
      const mapW = mapMaxX - mapMinX;
      const mapH = mapMaxY - mapMinY;
      const padding = 40;
      const scaleX = (W - padding * 2) / mapW;
      const scaleY = (H - padding * 2) / mapH;
      const scale = Math.min(scaleX, scaleY);
      const offsetX = (W - mapW * scale) / 2 - mapMinX * scale;
      const offsetY = (H - mapH * scale) / 2 - mapMinY * scale;

      const mapX = (x - offsetX) / scale;
      const mapY = (y - offsetY) / scale;

      const ctx = canvas.getContext("2d");
      if (!ctx) return null;

      for (let i = regions.length - 1; i >= 0; i--) {
        const region = regions[i];
        ctx.beginPath();
        ctx.moveTo(region.boundings[0].x, region.boundings[0].y);
        for (let j = 1; j < region.boundings.length; j++) {
          ctx.lineTo(region.boundings[j].x, region.boundings[j].y);
        }
        ctx.closePath();
        if (ctx.isPointInPath(mapX, mapY)) return region;
      }
      return null;
    },
    [regions]
  );

  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const region = getRegionAtPoint(e.clientX, e.clientY);
      if (region) {
        setSelectedRegion(region);
        if (gameState?.room.status === "playing") {
          handleMove(region.id);
        }
      } else {
        setSelectedRegion(null);
      }
    },
    [getRegionAtPoint, gameState, handleMove]
  );

  const handleCanvasMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const region = getRegionAtPoint(e.clientX, e.clientY);
      setHoveredRegion(region);
      canvas.style.cursor = region ? "pointer" : "default";
    },
    [getRegionAtPoint]
  );

  // Win/Lose screen
  if (gameResult) {
    return (
      <div className="flex flex-col flex-1 items-center justify-center bg-zinc-950 text-zinc-100 p-8">
        <h1
          className={`text-6xl font-bold mb-4 ${
            gameResult === "WIN" ? "text-amber-400" : "text-red-500"
          }`}
        >
          {gameResult === "WIN" ? "VICTORY!" : "DEFEAT"}
        </h1>
        <p className="text-zinc-400 text-lg mb-8">
          {gameResult === "WIN"
            ? "The Schattenreich has been conquered!"
            : "All heroes have fallen..."}
        </p>
        <div className="w-full max-w-md bg-zinc-900 rounded-lg p-4 max-h-60 overflow-y-auto">
          {events.map((e, i) => (
            <p key={i} className="text-sm text-zinc-400 py-1 border-b border-zinc-800">
              {e.action}
            </p>
          ))}
        </div>
      </div>
    );
  }

  // Join screen
  if (!joined) {
    return (
      <div className="flex flex-col flex-1 items-center justify-center bg-zinc-950 text-zinc-100 p-8">
        <h1 className="text-3xl font-bold mb-2">Join Game</h1>
        <p className="text-zinc-500 mb-6">
          Room: <span className="text-amber-400 font-mono">{roomid}</span>
        </p>
        <input
          type="text"
          placeholder="Your username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleJoin()}
          className="w-72 py-3 px-4 bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 mb-4"
          maxLength={20}
        />
        {error && <p className="text-red-400 text-sm mb-4">{error}</p>}
        <button
          onClick={handleJoin}
          className="w-72 py-3 px-6 bg-amber-600 hover:bg-amber-500 text-white font-semibold rounded-lg transition-colors"
        >
          Enter Game
        </button>
        <p className="text-zinc-600 text-xs mt-4">
          {connected ? "Connected to server" : "Connecting..."}
        </p>
      </div>
    );
  }

  // Loading screen - waiting for world to be ready
  if (joined && !gameState) {
    return (
      <div className="flex flex-col flex-1 items-center justify-center bg-zinc-950 text-zinc-100 p-8">
        <div className="relative mb-8">
          <div className="w-16 h-16 border-4 border-zinc-700 border-t-amber-500 rounded-full animate-spin" />
        </div>
        <h1 className="text-3xl font-bold mb-3">Setting Up the World</h1>
        <p className="text-zinc-400 text-center max-w-md">
          The ancient forces of Schattenreich are stirring...
        </p>
        <p className="text-zinc-600 text-sm mt-2">
          {connected ? "Connected" : "Connecting to server..."}
        </p>
      </div>
    );
  }

  // Main game view
  return (
    <div className="flex flex-1 w-full bg-zinc-950 text-zinc-100 font-sans">
      {/* Map area */}
      <div ref={containerRef} className="flex-1 relative min-h-0">
        <canvas
          ref={canvasRef}
          width={canvasSize.w}
          height={canvasSize.h}
          onClick={handleCanvasClick}
          onMouseMove={handleCanvasMouseMove}
          onMouseLeave={() => setHoveredRegion(null)}
          className="absolute inset-0 w-full h-full"
        />
      </div>

      {/* Sidebar */}
      <div className="w-80 flex-shrink-0 p-4 space-y-4 overflow-y-auto">
        {/* Player HUD */}
        {currentPlayer && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-4">
            <h2 className="text-lg font-bold mb-3">{currentPlayer.username}</h2>
            <div className="space-y-2">
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-zinc-400">HP</span>
                  <span className="text-red-400">{currentPlayer.hp}/100</span>
                </div>
                <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-red-500 transition-all"
                    style={{ width: `${currentPlayer.hp}%` }}
                  />
                </div>
              </div>
              <div className="text-sm text-zinc-400">
                Role:{" "}
                <span className="text-zinc-200">
                  {currentPlayer.role ? ROLES[currentPlayer.role]?.name : "None"}
                </span>
              </div>
              <div className="text-sm text-zinc-400">
                Region:{" "}
                <span className="text-zinc-200">
                  {regions.find((r) => r.id === currentPlayer.region_id)?.name ||
                    "Unknown"}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Inventory */}
        {currentPlayer && currentPlayer.inventory.length > 0 && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-4">
            <h3 className="font-semibold mb-2">Inventory</h3>
            <div className="space-y-1">
              {currentPlayer.inventory.map((itemId, i) => {
                const item = ITEMS[itemId];
                return (
                  <button
                    key={`${itemId}-${i}`}
                    onClick={() => handleUseItem(itemId)}
                    className="w-full text-left px-3 py-2 rounded bg-zinc-800 hover:bg-zinc-700 text-sm transition-colors"
                  >
                    <span className="font-medium">{item?.name || itemId}</span>
                    <span className="text-zinc-500 text-xs block">
                      {item?.universal_effect}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Start game (host) / waiting (others) */}
        {gameState?.room.status === "waiting" && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-4">
            {gameState.players.length < 2 && (
              <p className="text-zinc-400 text-sm mb-3">Waiting for other players to join...</p>
            )}
            <button
              onClick={handleStartGame}
              className="w-full py-3 px-4 bg-amber-600 hover:bg-amber-500 text-white font-semibold rounded-lg transition-colors"
            >
              {gameState.players.length >= 2 ? "Start Game" : "Start Solo"}
            </button>
            <p className="text-zinc-500 text-xs mt-2">Room: <span className="font-mono">{gameState.room.room_code}</span></p>
          </div>
        )}

        {/* Actions */}
        {gameState?.room.status === "playing" && currentPlayer && currentPlayer.hp > 0 && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-4">
            <h3 className="font-semibold mb-2">Actions</h3>
            <div className="space-y-2">
              <button
                onClick={handleAttack}
                className="w-full py-2 px-4 bg-red-600/20 hover:bg-red-600/40 border border-red-600/30 rounded text-red-400 text-sm font-medium transition-colors"
              >
                Attack Boss
              </button>
              <button
                onClick={handleStay}
                className="w-full py-2 px-4 bg-green-600/20 hover:bg-green-600/40 border border-green-600/30 rounded text-green-400 text-sm font-medium transition-colors"
              >
                Stay & Heal
              </button>
            </div>
          </div>
        )}

        {/* Players list */}
        {gameState && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-4">
            <h3 className="font-semibold mb-2">Players</h3>
            <div className="space-y-2">
              {gameState.players.map((p, i) => (
                <div
                  key={p.id}
                  className="flex items-center gap-2 text-sm"
                >
                  <span
                    className="w-3 h-3 rounded-full flex-shrink-0"
                    style={{ backgroundColor: playerColors[i % playerColors.length] }}
                  />
                  <span className={p.hp <= 0 ? "text-red-500 line-through" : ""}>
                    {p.username}
                  </span>
                  <span className="text-zinc-600 text-xs">
                    {p.role ? ROLES[p.role]?.name : ""}
                  </span>
                  <span className="ml-auto text-xs text-zinc-500">{p.hp} HP</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Event log */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-4">
          <h3 className="font-semibold mb-2">Event Log</h3>
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {events.slice(-15).map((e, i) => (
              <p key={i} className="text-xs text-zinc-400">
                {e.action}
              </p>
            ))}
            {events.length === 0 && (
              <p className="text-xs text-zinc-600">No events yet</p>
            )}
          </div>
        </div>

        {/* Region info */}
        {selectedRegion && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-4">
            <h3 className="font-semibold mb-2">{selectedRegion.name}</h3>
            <div className="space-y-1 text-sm text-zinc-400">
              <p>
                Type:{" "}
                <span style={{ color: typeColors[selectedRegion.type] }}>
                  {selectedRegion.type}
                </span>
              </p>
              <p>
                Healing:{" "}
                <span
                  className={
                    selectedRegion.healing > 0 ? "text-green-400" : "text-zinc-600"
                  }
                >
                  {selectedRegion.healing > 0
                    ? `+${selectedRegion.healing} HP`
                    : "None"}
                </span>
              </p>
              <p>
                Damage:{" "}
                <span
                  className={
                    selectedRegion.damage.hp > 0 ? "text-red-400" : "text-zinc-600"
                  }
                >
                  {selectedRegion.damage.hp > 0
                    ? `-${selectedRegion.damage.hp} HP`
                    : "None"}
                </span>
              </p>
              {selectedRegion.damage.itemLoss && (
                <p className="text-red-400">May steal items!</p>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="bg-red-900/30 border border-red-800 rounded-lg p-3">
            <p className="text-red-400 text-sm">{error}</p>
          </div>
        )}
      </div>

      {/* Combat modal */}
      {showCombatModal && combatResult && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-6 max-w-md w-full mx-4">
            <h2 className="text-2xl font-bold text-center mb-4">Combat!</h2>
            <div className="flex justify-around mb-4">
              <div className="text-center">
                <p className="text-zinc-400 text-sm">Hero</p>
                <p className="text-4xl font-bold text-amber-400">
                  {combatResult.hero_roll}
                </p>
              </div>
              <div className="text-center self-center text-2xl text-zinc-600">
                vs
              </div>
              <div className="text-center">
                <p className="text-zinc-400 text-sm">Boss</p>
                <p className="text-4xl font-bold text-red-400">
                  {combatResult.boss_roll}
                </p>
              </div>
            </div>
            <div className="text-center mb-4">
              {combatResult.final_damage > 0 ? (
                <p className="text-green-400 text-lg">
                  Dealt {combatResult.final_damage} damage to boss!
                </p>
              ) : (
                <p className="text-zinc-400">No damage dealt</p>
              )}
              {combatResult.hero_modifiers.length > 0 && (
                <p className="text-xs text-zinc-500 mt-1">
                  {combatResult.hero_modifiers.join(", ")}
                </p>
              )}
              <p className="text-sm text-zinc-500 mt-1">
                Boss HP: {combatResult.boss_hp_remaining}
              </p>
              {combatResult.boss_defeated && (
                <p className="text-amber-400 font-bold text-xl mt-2">
                  BOSS DEFEATED!
                </p>
              )}
            </div>
            <button
              onClick={() => setShowCombatModal(false)}
              className="w-full py-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Mystic Potion choice modal */}
      {useItemChoice === "mystic_potion" && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-6 max-w-sm w-full mx-4">
            <h2 className="text-xl font-bold text-center mb-4">Mystic Potion</h2>
            <p className="text-zinc-400 text-sm text-center mb-4">Choose your effect:</p>
            <div className="space-y-3">
              <button
                onClick={() => handleMysticPotionChoice("heal")}
                className="w-full py-3 bg-green-600/20 hover:bg-green-600/40 border border-green-600/30 rounded-lg text-green-400 font-medium transition-colors"
              >
                Heal 25 HP
              </button>
              <button
                onClick={() => handleMysticPotionChoice("damage")}
                className="w-full py-3 bg-red-600/20 hover:bg-red-600/40 border border-red-600/30 rounded-lg text-red-400 font-medium transition-colors"
              >
                +3 Next Boss Damage
              </button>
              <button
                onClick={() => setUseItemChoice(null)}
                className="w-full py-2 text-zinc-500 hover:text-zinc-300 text-sm transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
