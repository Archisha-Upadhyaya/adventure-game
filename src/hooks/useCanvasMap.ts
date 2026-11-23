"use client";

/**
 * World-map hook. Thin React adapter around `MapRenderer` (src/lib/map), which
 * owns the requestAnimationFrame loop, the painted terrain, the camera
 * (drag / wheel / pinch / double-click reset) and all animation.
 *
 * Public API is unchanged from the old flat-hex map:
 *   { canvasRef, containerRef, canvasSize, hoveredRegion, setHoveredRegion,
 *     selectedRegion, setSelectedRegion, handleCanvasClick,
 *     handleCanvasMouseMove, ready }
 */
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import type { Player, GameStateSnapshot } from "@/types/game";
import { Region, getAdjacentRegionIds } from "@/utils/map-drawing";
import { MapRenderer, MapViewState } from "@/lib/map/renderer";

interface CanvasMapOptions {
  currentPlayer: Player | null;
  gameState: GameStateSnapshot | null;
  treasureRegion: string | null;
  currentTurnPlayerId: string | null;
  localMode: boolean;
  teleportActive: boolean;
  setTeleportActive: (v: boolean) => void;
  onMove: (regionId: string) => void;
  onTeleport: (regionId: string) => void;
  blockedByNarration: () => boolean;
  notMyTurn: () => boolean;
  introPhaseRef: React.RefObject<string>;
}

export function useCanvasMap(opts: CanvasMapOptions) {
  const {
    currentPlayer, gameState, treasureRegion, currentTurnPlayerId, localMode,
    teleportActive, onMove, onTeleport, blockedByNarration, notMyTurn, introPhaseRef,
  } = opts;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 1200, h: 800 });
  const [hoveredRegion, setHoveredRegion] = useState<Region | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<Region | null>(null);
  const [ready, setReady] = useState(false);
  const rendererRef = useRef<MapRenderer | null>(null);

  // Renderer lifecycle (one per mount; survives the canvas being unmounted
  // during boss battles and re-attaches to the new element automatically).
  useEffect(() => {
    const r = new MapRenderer(() => canvasRef.current, () => setReady(true));
    rendererRef.current = r;
    r.start();
    return () => {
      r.destroy();
      rendererRef.current = null;
    };
  }, []);

  // Container size (CSS px). The renderer scales the backing store by DPR.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setCanvasSize({ w: Math.max(1, Math.floor(width)), h: Math.max(1, Math.floor(height)) });
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Derived view state for the renderer.
  const view = useMemo<MapViewState>(() => {
    const playing = gameState?.room.status === "playing";
    const isActivePlayer = localMode || (!!currentTurnPlayerId && currentPlayer?.id === currentTurnPlayerId);
    let movable: string[] = [];
    if (playing && isActivePlayer && (currentPlayer?.ap ?? 0) > 0 && currentPlayer?.region_id) {
      movable = getAdjacentRegionIds(currentPlayer.region_id);
    }
    const questRegions: string[] = [];
    if (gameState && currentPlayer?.quest_states) {
      for (const q of gameState.quests ?? []) {
        const st = currentPlayer.quest_states.find((s) => s.quest_id === q.id);
        if (st && st.status === "accepted" && st.stage === 1 && q.clue_region_id && !questRegions.includes(q.clue_region_id)) {
          questRegions.push(q.clue_region_id);
        }
      }
    }
    return {
      players: gameState?.players ?? null,
      localId: currentPlayer?.id ?? null,
      turnId: currentTurnPlayerId,
      movable,
      currentRegionId: currentPlayer?.region_id ?? null,
      selectedId: selectedRegion?.id ?? null,
      teleport: teleportActive,
      treasureRegion,
      questRegions,
      playing,
    };
  }, [gameState, currentPlayer, currentTurnPlayerId, localMode, teleportActive, treasureRegion, selectedRegion]);

  useEffect(() => {
    rendererRef.current?.setView(view);
  }, [view]);

  // Keep the renderer's hover in sync when the page clears it (onMouseLeave).
  useEffect(() => {
    rendererRef.current?.setHover(hoveredRegion?.id ?? null);
  }, [hoveredRegion]);

  const getRegionAtPoint = useCallback((clientX: number, clientY: number): Region | null => {
    const r = rendererRef.current?.regionAtClient(clientX, clientY);
    return r ? r.region : null;
  }, []);

  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      // A drag / pinch that ends on the canvas must not count as a click.
      if (rendererRef.current?.consumeClickSuppression()) return;
      const region = getRegionAtPoint(e.clientX, e.clientY);
      if (region) {
        setSelectedRegion(region);
        if (gameState?.room.status === "playing") {
          if (teleportActive) {
            if (introPhaseRef.current !== "done" || blockedByNarration() || notMyTurn()) return;
            onTeleport(region.id);
          } else {
            onMove(region.id);
          }
        }
      } else {
        setSelectedRegion(null);
      }
    },
    [getRegionAtPoint, gameState, teleportActive, onMove, onTeleport, blockedByNarration, notMyTurn, introPhaseRef]
  );

  const handleCanvasMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const region = getRegionAtPoint(e.clientX, e.clientY);
      rendererRef.current?.setHover(region?.id ?? null);
      setHoveredRegion((prev) => (prev?.id === region?.id ? prev : region));
    },
    [getRegionAtPoint]
  );

  return {
    canvasRef,
    containerRef,
    canvasSize,
    hoveredRegion,
    setHoveredRegion,
    selectedRegion,
    setSelectedRegion,
    handleCanvasClick,
    handleCanvasMouseMove,
    ready,
  };
}
