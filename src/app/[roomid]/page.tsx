"use client";

import { useState, useEffect, useRef, useCallback, use } from "react";
import { useSocket } from "@/hooks/useSocket";
import { useNarratorAudio } from "@/hooks/useNarratorAudio";
import { Rulebook } from "@/components/Rulebook";
import { DiceRoller } from "@/components/DiceRoller";
import { ActionBar } from "@/components/ActionBar";
import { CloudOverlay } from "@/components/CloudOverlay";
import toast, { Toaster } from "react-hot-toast";
import type {
  Player,
  GameStateSnapshot,
  BossCombatResult,
  HiddenItem,
  RoleId,
  QuestInstance,
  QuestReward,
  RegionActionId,
  PlayerQuestState,
} from "@/types/game";
import { ROLES, ITEMS } from "@/data/game-rules";
import regionsData from "@/data/regions.json";

const toastStyle = { background: "#27272a", color: "#e4e4e7", border: "1px solid #3f3f46" };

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

const roleColors: Record<string, string> = {
  WARRIOR: "#ef4444",
  MAGE: "#8b5cf6",
  HEALER: "#22c55e",
  ROGUE: "#6b7280",
  NAVIGATOR: "#3b82f6",
  HUNTER: "#f59e0b",
};

const roleBaseAp: Record<RoleId, number> = {
  WARRIOR: 3,
  MAGE: 3,
  HEALER: 3,
  NAVIGATOR: 3,
  HUNTER: 3,
  ROGUE: 5,
};

function getPlayerColor(player: Player): string {
  return player.role ? roleColors[player.role] || "#a1a1aa" : "#a1a1aa";
}

function regionNameById(id: string): string {
  const r = (regionsData.regions as any[]).find((x) => x.id === id);
  return r?.name || `Region ${id}`;
}

const regionAdjacencyCache = new Map<string, Set<string>>();

function getAdjacentRegionIds(regionId: string): string[] {
  if (regionAdjacencyCache.size === 0) {
    const graph = new Map<string, Set<string>>();
    const regions = regionsData.regions as Region[];
    for (const region of regions) graph.set(region.id, new Set());
    for (let i = 0; i < regions.length; i++) {
      for (let j = i + 1; j < regions.length; j++) {
        const region = regions[i];
        const other = regions[j];
        let sharesEdge = false;
        for (const p1 of region.boundings) {
          for (const p2 of other.boundings) {
            const dx = p1.x - p2.x;
            const dy = p1.y - p2.y;
            if (Math.sqrt(dx * dx + dy * dy) < 5) {
              sharesEdge = true;
              break;
            }
          }
          if (sharesEdge) break;
        }
        if (sharesEdge) {
          graph.get(region.id)?.add(other.id);
          graph.get(other.id)?.add(region.id);
        }
      }
    }
    for (const [key, value] of graph) regionAdjacencyCache.set(key, value);
  }

  return [...(regionAdjacencyCache.get(regionId) ?? [])];
}

const regionActionsByType: Record<string, { id: RegionActionId; label: string; category: "get_resources" | "get_information" }[]> = {
  forest:    [{ id: "hunt",             label: "Hunt",             category: "get_resources"   },
              { id: "scout",            label: "Scout",            category: "get_information" }],
  village:   [{ id: "talk",             label: "Talk",             category: "get_information" },
              { id: "rest",             label: "Rest",             category: "get_resources"   }],
  shrine:    [{ id: "pray",             label: "Pray",             category: "get_information" },
              { id: "blessing",         label: "Blessing",         category: "get_resources"   }],
  frozen:    [{ id: "investigate",      label: "Investigate",      category: "get_information" },
              { id: "endure",           label: "Endure",           category: "get_resources"   }],
  desert:    [{ id: "search_ruins",     label: "Search Ruins",     category: "get_information" },
              { id: "follow_tracks",    label: "Follow Tracks",    category: "get_information" }],
  swamp:     [{ id: "explore",          label: "Explore",          category: "get_information" },
              { id: "gather_herbs",     label: "Gather Herbs",     category: "get_resources"   }],
  plateau:   [{ id: "observe",          label: "Observe",          category: "get_information" },
              { id: "mine",             label: "Mine",             category: "get_resources"   }],
  volcano:   [{ id: "search_lava_cave", label: "Search Lava Cave", category: "get_information" },
              { id: "forge",            label: "Forge",            category: "get_resources"   }],
  beach:     [{ id: "search_shore",     label: "Search Shore",     category: "get_information" },
              { id: "fish",             label: "Fish",             category: "get_resources"   }],
  mountains: [{ id: "observe",          label: "Observe",          category: "get_information" },
              { id: "investigate",      label: "Investigate",      category: "get_information" }],
  hilly:     [{ id: "scout",            label: "Scout",            category: "get_information" },
              { id: "hunt",             label: "Hunt",             category: "get_resources"   }],
};


function drawCharacterSprite(
  ctx: CanvasRenderingContext2D,
  role: string,
  color: string,
  isSelf: boolean
) {
  const skin = "#f4c98a";
  const ink = "rgba(20,8,0,0.82)";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (role === "WARRIOR") {
    ctx.fillStyle = color; ctx.strokeStyle = ink; ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-5, -9); ctx.lineTo(-6, 2); ctx.lineTo(6, 2); ctx.lineTo(5, -9);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    for (const ox of [-7, 7]) {
      ctx.beginPath(); ctx.arc(ox, -9, 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, -15, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = skin; ctx.beginPath(); ctx.rect(-2.5, -18, 5, 4.5); ctx.fill();
    ctx.strokeStyle = "#d0d0d0"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(10, -20); ctx.lineTo(10, 4); ctx.stroke();
    ctx.strokeStyle = "#888"; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(7, -13); ctx.lineTo(13, -13); ctx.stroke();

  } else if (role === "MAGE") {
    ctx.fillStyle = color; ctx.strokeStyle = ink; ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-4, -9); ctx.lineTo(-7, 2); ctx.lineTo(7, 2); ctx.lineTo(4, -9);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(0, -14, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(0, -27); ctx.lineTo(-5.5, -13); ctx.lineTo(5.5, -13); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, -13, 7, 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#c49a40"; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(9, -19); ctx.lineTo(9, 4); ctx.stroke();
    ctx.shadowColor = "rgba(192,100,255,0.75)"; ctx.shadowBlur = 6;
    ctx.fillStyle = "#c084fc"; ctx.strokeStyle = ink; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.arc(9, -21, 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;

  } else if (role === "HEALER") {
    ctx.fillStyle = color; ctx.strokeStyle = ink; ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-4, -9); ctx.lineTo(-5.5, 2); ctx.lineTo(5.5, 2); ctx.lineTo(4, -9);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -14, 5, Math.PI, 0, false);
    ctx.lineTo(5, -9); ctx.lineTo(-5, -9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(0, -14.5, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(0, -3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-2, -5.5); ctx.lineTo(2, -5.5); ctx.stroke();
    ctx.strokeStyle = "#6db35c"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(8, -19); ctx.lineTo(8, 3); ctx.stroke();

  } else if (role === "ROGUE") {
    ctx.fillStyle = color; ctx.strokeStyle = ink; ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-3.5, -9); ctx.lineTo(-4.5, 2); ctx.lineTo(4.5, 2); ctx.lineTo(3.5, -9);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -14, 5, -Math.PI * 0.85, Math.PI * 0.1, false);
    ctx.lineTo(4.5, -9); ctx.lineTo(-4.5, -9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.beginPath(); ctx.arc(0, -14, 3.8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#c0c0c0"; ctx.lineWidth = 1.2;
    ctx.save(); ctx.translate(-8, -9); ctx.rotate(-0.3);
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, 4); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.translate(8, -9); ctx.rotate(0.3);
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, 4); ctx.stroke(); ctx.restore();

  } else if (role === "NAVIGATOR") {
    ctx.fillStyle = color; ctx.strokeStyle = ink; ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-5, -9); ctx.lineTo(-6, 2); ctx.lineTo(-2, 0); ctx.lineTo(0, 2);
    ctx.lineTo(2, 0); ctx.lineTo(6, 2); ctx.lineTo(5, -9);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(0, -14, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#1a3a5c";
    ctx.beginPath();
    ctx.moveTo(-9, -13); ctx.lineTo(9, -13); ctx.lineTo(5, -23); ctx.lineTo(0, -21); ctx.lineTo(-5, -23);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#e8d5a0"; ctx.strokeStyle = "#b8730a"; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.arc(0, -3.5, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#b84a0a"; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(0, -6.5); ctx.lineTo(0, -1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-3.5, -3.5); ctx.lineTo(-0.5, -3.5); ctx.stroke();

  } else if (role === "HUNTER") {
    ctx.fillStyle = color; ctx.strokeStyle = ink; ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-4.5, -9); ctx.lineTo(-5.5, 2); ctx.lineTo(5.5, 2); ctx.lineTo(4.5, -9);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(0, -14, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(0, -18, 5.5, 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#f5dfa0"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(4, -18); ctx.quadraticCurveTo(9, -24, 5, -28); ctx.stroke();
    ctx.strokeStyle = "#8b4513"; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(-9, -8, 9, -0.45 * Math.PI, 0.45 * Math.PI); ctx.stroke();
    const bx = -9, by = -8, br = 9, a1 = -0.45 * Math.PI, a2 = 0.45 * Math.PI;
    ctx.strokeStyle = "#e8e0d0"; ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(bx + br * Math.cos(a1), by + br * Math.sin(a1));
    ctx.lineTo(bx + br * Math.cos(a2), by + br * Math.sin(a2));
    ctx.stroke();

  } else {
    ctx.fillStyle = color; ctx.strokeStyle = ink; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.arc(0, -14, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4.5, -9); ctx.lineTo(-5, 2); ctx.lineTo(5, 2); ctx.lineTo(4.5, -9);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }

}

export default function RoomPage({ params }: { params: Promise<{ roomid: string }> }) {
  const { roomid } = use(params);
  const { connected, emit, on } = useSocket();

  const [gameState, setGameState] = useState<GameStateSnapshot | null>(null);
  const [combatResult, setCombatResult] = useState<BossCombatResult | null>(null);
  const [gameResult, setGameResult] = useState<"WIN" | "LOSE" | null>(null);
  const [currentPlayer, setCurrentPlayer] = useState<Player | null>(null);
  const [username, setUsername] = useState("");
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");
  const [hoveredRegion, setHoveredRegion] = useState<Region | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<Region | null>(null);
  const [showCombatModal, setShowCombatModal] = useState(false);
  const [useItemChoice, setUseItemChoice] = useState<string | null>(null);
  const [narratives, setNarratives] = useState<{ text: string; time: number }[]>([]);
  const [showOverlay, setShowOverlay] = useState(true);
  const [showRulebook, setShowRulebook] = useState(false);
  const [needRoll, setNeedRoll] = useState(false);
  const [startRoll, setStartRoll] = useState<number | null>(null);
  const [startRegionName, setStartRegionName] = useState<string | null>(null);
  const [treasureRegion, setTreasureRegion] = useState<string | null>(null);
  // Local (hotseat) mode: this device controls every player and switches between them.
  const [localMode, setLocalMode] = useState(false);
  const [activePlayerId, setActivePlayerId] = useState<string | null>(null);
  // The player currently rolling for a starting position (local mode runs these in sequence).
  const [localRoll, setLocalRoll] = useState<
    { playerId: string; name: string; result: number | null; regionName: string | null } | null
  >(null);
  // Whose turn it is (turn-based play, both modes). null until the game starts.
  const [currentTurnPlayerId, setCurrentTurnPlayerId] = useState<string | null>(null);
  // Navigator / Rogue interactive ability flows
  const [surveyOpen, setSurveyOpen] = useState(false);
  const [scoutItems, setScoutItems] = useState<{ item_id: string }[] | null>(null);
  const [teleportActive, setTeleportActive] = useState(false);
  const [divineState, setDivineState] = useState<
    | { step: "choose" }
    | { step: "guess"; kind: "boss" | "treasure"; hint: string }
    | null
  >(null);
  const [questOffer, setQuestOffer] = useState<{ quest: QuestInstance; reward: QuestReward } | null>(null);
  const [showQuestLog, setShowQuestLog] = useState(false);
  const [oldLadyPrompt, setOldLadyPrompt] = useState<string | null>(null);
  // Intro cinematic phases: "pending" (clouds cover the map, pre-start),
  // "playing" (narrator delivers the opening, clouds still up), "done" (parted/gone).
  // Default "done" so a rejoin shows the map immediately; the init effect flips it to
  // "pending" only when the intro genuinely hasn't been shown yet.
  const [introPhase, setIntroPhase] = useState<"pending" | "playing" | "done">("done");
  const [introText, setIntroText] = useState<string | null>(null);
  // Keep the cloud layer mounted through the ~2.6s parting animation, then drop it.
  const [cloudsMounted, setCloudsMounted] = useState(false);
  const introInitRef = useRef(false);

  const { speak, enabled: voiceEnabled, setEnabled: setVoiceEnabled, narrating, stopAll } =
    useNarratorAudio();
  // Keep a ref so socket callbacks always see the latest narrating state.
  const narratingRef = useRef(false);
  useEffect(() => {
    narratingRef.current = narrating;
  }, [narrating]);

  // Decide ONCE (from the first game state) whether the intro should play. If the DB
  // intro flag is already false, or the game is past the lobby, skip straight to the
  // revealed map — so a rejoin never replays the intro.
  useEffect(() => {
    if (!gameState || introInitRef.current) return;
    introInitRef.current = true;
    if (!gameState.room.intro || gameState.room.status !== "waiting") {
      setIntroPhase("done");
    } else {
      setIntroPhase("pending");
    }
  }, [gameState]);

  // Safety: if our record already has a starting region, never show the roll dialog
  // (covers a refresh where the position was restored from the DB).
  useEffect(() => {
    if (currentPlayer?.region_id) setNeedRoll(false);
  }, [currentPlayer?.region_id]);

  // Mount the cloud layer while the intro runs; keep it mounted briefly after "done"
  // so the parting animation can play out before it unmounts.
  useEffect(() => {
    if (introPhase !== "done") {
      setCloudsMounted(true);
      return;
    }
    const t = setTimeout(() => setCloudsMounted(false), 2700);
    return () => clearTimeout(t);
  }, [introPhase]);

  // Part the clouds the instant the opening narration finishes speaking.
  useEffect(() => {
    if (introPhase !== "playing") return;
    if (narrating) {
      introSpokeRef.current = true;
    } else if (introSpokeRef.current) {
      setIntroPhase("done");
    }
  }, [narrating, introPhase]);

  // Refs so the socket callbacks (registered once) always see live state.
  const localRollRef = useRef(localRoll);
  useEffect(() => {
    localRollRef.current = localRoll;
  }, [localRoll]);
  const localModeRef = useRef(localMode);
  useEffect(() => {
    localModeRef.current = localMode;
  }, [localMode]);
  const currentPlayerRef = useRef(currentPlayer);
  useEffect(() => {
    currentPlayerRef.current = currentPlayer;
  }, [currentPlayer]);
  const usernameRef = useRef(username);
  useEffect(() => {
    usernameRef.current = username;
  }, [username]);
  const introPhaseRef = useRef(introPhase);
  useEffect(() => {
    introPhaseRef.current = introPhase;
  }, [introPhase]);
  const voiceEnabledRef = useRef(voiceEnabled);
  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
  }, [voiceEnabled]);
  // Tracks whether the intro narration has actually begun speaking, so we can part
  // the clouds the moment it finishes.
  const introSpokeRef = useRef(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 1200, h: 800 });
  const regions = regionsData.regions as Region[];

  const regionImagesRef = useRef<Record<string, HTMLImageElement>>({});
  const [regionImagesReady, setRegionImagesReady] = useState(false);
  const hexTilesRef = useRef<Record<string, HTMLImageElement>>({});
  const [hexTilesReady, setHexTilesReady] = useState(false);
  const cartographyImagesRef = useRef<Record<string, HTMLImageElement>>({});
  const [cartographyReady, setCartographyReady] = useState(false);
  const roleSpritesRef = useRef<Record<string, HTMLImageElement>>({});
  const [roleSpritesReady, setRoleSpritesReady] = useState(false);
  useEffect(() => {
    const types = ["forest","village","shrine","frozen","desert","swamp","plateau","volcano","beach","mountains","hilly"];
    let loaded = 0;
    types.forEach((type) => {
      const img = new Image();
      img.onload = () => {
        regionImagesRef.current[type] = img;
        loaded++;
        if (loaded === types.length) setRegionImagesReady(true);
      };
      img.onerror = () => { loaded++; if (loaded === types.length) setRegionImagesReady(true); };
      img.src = `/regions/${type}.svg`;
    });
  }, []);

  // Load 2d hex tile PNGs for all terrain types
  useEffect(() => {
    const types = ["beach","desert","forest","frozen","hilly","mountains","plateau","shrine","swamp","village","volcano"];
    let loaded = 0;
    types.forEach((type) => {
      const img = new Image();
      img.onload = () => { hexTilesRef.current[type] = img; loaded++; if (loaded === types.length) setHexTilesReady(true); };
      img.onerror = () => { loaded++; if (loaded === types.length) setHexTilesReady(true); };
      img.src = `/2d/tile_${type}.png`;
    });
  }, []);

  // Load Kenney cartography icons + parchment texture
  useEffect(() => {
    // Maps region type → file in /public/cartography/ (png or svg)
    const CARTO_FILES: Record<string, string> = {
      parchment: "parchment.png",
      forest:    "forest.png",
      village:   "village.png",
      shrine:    "shrine.svg",
      frozen:    "frozen.svg",
      desert:    "desert.png",
      swamp:     "swamp.svg",
      plateau:   "plateau.svg",
      volcano:   "volcano.png",
      beach:     "beach.png",
      mountains: "mountains.png",
      hilly:     "hilly.svg",
    };
    const keys = Object.keys(CARTO_FILES);
    let loaded = 0;
    keys.forEach((key) => {
      const img = new Image();
      img.onload = () => { cartographyImagesRef.current[key] = img; loaded++; if (loaded === keys.length) setCartographyReady(true); };
      img.onerror = () => { loaded++; if (loaded === keys.length) setCartographyReady(true); };
      img.src = `/cartography/${CARTO_FILES[key]}`;
    });
  }, []);

  // Load role character sprites from /public/sprites/characters/
  useEffect(() => {
    const roles = ["warrior", "mage", "healer", "rogue", "navigator", "hunter"];
    let loaded = 0;
    roles.forEach((role) => {
      const img = new Image();
      img.onload = () => { roleSpritesRef.current[role] = img; loaded++; if (loaded === roles.length) setRoleSpritesReady(true); };
      img.onerror = () => { loaded++; if (loaded === roles.length) setRoleSpritesReady(true); };
      img.src = `/sprites/characters/${role}.png`;
    });
  }, []);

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
      on("game:you" as any, (data: { player: Player }) => {
        // The server tells us which player record is ours on (re)join.
        setCurrentPlayer(data.player);
        // Only prompt for a roll if the player truly has no starting region
        if (!data.player.region_id) {
          setNeedRoll(true);
        } else {
          setNeedRoll(false);
        }
      }),
      on("game:local-control" as any, (data: { players: Player[]; active_player_id: string }) => {
        // Local hotseat: this device controls every player; default to the host.
        setLocalMode(true);
        setNeedRoll(false);
        setActivePlayerId(data.active_player_id);
        const active =
          data.players.find((p) => p.id === data.active_player_id) ?? data.players[0] ?? null;
        setCurrentPlayer(active);
      }),
      on("game:turn" as any, (data: { player_id: string }) => {
        // Turn-based (both modes): the server announces whose turn it is.
        setCurrentTurnPlayerId(data.player_id);
        setTeleportActive(false);
        // In local hotseat the device follows the turn to the active player.
        if (localModeRef.current) {
          setActivePlayerId(data.player_id);
        }
      }),
      on("game:state", (state) => {
        setGameState(state);
        // Keep our own record fresh from the authoritative state.
        setCurrentPlayer((prev) => {
          if (!prev) return prev;
          const updated = state.players.find((p) => p.id === prev.id);
          if (updated) {
            // Set or clear old lady prompt based on whether the player is in her region
            if (state.old_lady_region && updated.region_id === state.old_lady_region) {
              setOldLadyPrompt("The Traveling Old Lady is here. Speak or ignore.");
            } else {
              setOldLadyPrompt(null);
            }
          }
          return updated ?? prev;
        });
      }),
      on("game:player-joined", (data) => {
        if (!currentPlayerRef.current && data.player.username === usernameRef.current) {
          setCurrentPlayer(data.player);
        }
      }),
      on("game:need-roll" as any, () => setNeedRoll(true)),
      on("game:start-roll-result" as any, (data: { player_id: string; roll: number; region_id: string; region_name: string }) => {
        // Local hotseat: feed the per-player roll sequence and reveal the result.
        if (localRollRef.current && localRollRef.current.playerId === data.player_id) {
          setLocalRoll({
            playerId: data.player_id,
            name: localRollRef.current.name,
            result: data.roll,
            regionName: data.region_name,
          });
          // +1s vs. the old 2200 because the die now tumbles ~1s longer before reveal.
          setTimeout(() => setLocalRoll(null), 3200);
          return;
        }
        // Online: resolve the current player's id lazily (it may not be set yet on first join).
        setCurrentPlayer((prev) => {
          if (prev && prev.id === data.player_id) {
            setStartRoll(data.roll);
            setStartRegionName(data.region_name);
            setTimeout(() => setNeedRoll(false), 3200);
            return { ...prev, region_id: data.region_id };
          }
          return prev;
        });
      }),
      on("game:started" as any, () => {
        toast("The dice have been cast. The adventure begins!", {
          icon: "🎲",
          style: { ...toastStyle, color: "#fbbf24" },
          duration: 4000,
        });
        // Keep the clouds up while the opening narration plays. A safety timer parts
        // them even if the intro text never arrives.
        setIntroPhase((p) => (p === "done" ? p : "playing"));
        setTimeout(() => setIntroPhase("done"), 24000);
      }),
      on("game:intro" as any, (data: { text: string }) => {
        // The opening narration: show the full text over the clouds and read it aloud.
        // The clouds part automatically when the narration finishes (see the effect
        // below); these timers are only a fallback so they never get stuck.
        if (!data.text) return;
        introSpokeRef.current = false;
        setIntroText(data.text);
        setIntroPhase((p) => (p === "done" ? p : "playing"));
        speak(data.text);
        const reading = Math.min(30000, Math.max(12000, data.text.length * 45));
        const ms = voiceEnabledRef.current ? 90000 : reading;
        setTimeout(() => setIntroPhase("done"), ms);
      }),
      on("game:combat-result", (result) => {
        setCombatResult(result);
        setShowCombatModal(true);
        if (result.damage_target === "boss") {
          toast(`Boss takes ${result.final_damage} damage!`, {
            icon: "⚔️",
            style: { ...toastStyle, color: "#22c55e" },
          });
        } else {
          toast(`Boss hits you for ${result.final_damage}!`, {
            icon: "🛡️",
            style: { ...toastStyle, color: "#ef4444" },
          });
        }
        if (result.boss_defeated) {
          toast("THE BOSS HAS FALLEN!", {
            icon: "💀",
            style: { ...toastStyle, color: "#fbbf24" },
            duration: 5000,
          });
        }
      }),
      on("game:over", (data) => {
        setGameResult(data.winner);
        localStorage.removeItem("rejoin_token");
        stopAll();
      }),
      on("game:error", (data) => {
        setError(data.message);
        toast.error(data.message, { style: { ...toastStyle, color: "#ef4444" } });
      }),
      on("game:boss-discovered" as any, () => {
        toast("A dark presence lurks nearby...", {
          icon: "💀",
          style: { ...toastStyle, color: "#ef4444", border: "1px solid #7f1d1d" },
          duration: 5000,
        });
      }),
      on("game:boss-defeated" as any, () => {
        toast("The treasure's location is revealed!", {
          icon: "🗺️",
          style: { ...toastStyle, color: "#fbbf24" },
          duration: 5000,
        });
      }),
      on("game:treasure-revealed" as any, (data: { region_id: string }) => {
        setTreasureRegion(data.region_id);
        toast(`Treasure lies in ${regionNameById(data.region_id)}!`, {
          icon: "🪙",
          style: { ...toastStyle, color: "#fbbf24" },
          duration: 6000,
        });
      }),
      on("game:item-found", (data) => {
        const itemName = ITEMS[data.item_id]?.name || data.item_id;
        toast(`Found ${itemName}!`, { icon: "✨", style: { ...toastStyle, color: "#fbbf24" } });
      }),
      on("game:item-lost", (data) => {
        const itemName = ITEMS[data.item_id]?.name || data.item_id;
        toast(`Lost ${itemName}!`, { icon: "💢", style: { ...toastStyle, color: "#ef4444" } });
      }),
      on("game:toxic-narrative" as any, (data: { player_id: string; narrative: string }) => {
        toxicNarrativeRef.current = true;
        setTimeout(() => { toxicNarrativeRef.current = false; }, 2000);
        if (data.player_id === currentPlayerIdRef.current) {
          toast(data.narrative, { icon: "☠️", style: { ...toastStyle, color: "#ef4444" }, duration: 4000 });
        }
      }),
      on("game:heal-narrative" as any, (data: { player_id: string; narrative: string }) => {
        healNarrativeRef.current = true;
        setTimeout(() => { healNarrativeRef.current = false; }, 2000);
        if (data.player_id === currentPlayerIdRef.current) {
          toast(data.narrative, { icon: "💚", style: { ...toastStyle, color: "#22c55e" }, duration: 4000 });
        }
      }),
      on("game:hp-updated", (data) => {
        setCurrentPlayer((prev) => {
          if (!prev || prev.id !== data.player_id) return prev;
          const diff = data.hp - prev.hp;
          if (diff < 0 && !toxicNarrativeRef.current) {
            toast(`${diff} HP`, { icon: "💔", style: { ...toastStyle, color: "#ef4444" }, duration: 3000 });
          } else if (diff > 0 && !healNarrativeRef.current) {
            toast(`+${diff} HP`, { icon: "💚", style: { ...toastStyle, color: "#22c55e" }, duration: 3000 });
          }
          return { ...prev, hp: data.hp };
        });
      }),
      on("game:ap-updated" as any, (data: { player_id: string; ap: number; max_ap: number }) => {
        setCurrentPlayer((prev) => {
          if (!prev || prev.id !== data.player_id) return prev;
          const diff = data.ap - prev.ap;
          if (diff < 0) {
            toast(`${diff} AP`, { icon: "⚡", style: { ...toastStyle, color: "#60a5fa" }, duration: 2500 });
          } else if (diff > 0) {
            toast(`+${diff} AP`, { icon: "✨", style: { ...toastStyle, color: "#38bdf8" }, duration: 2500 });
          }
          return { ...prev, ap: data.ap };
        });
        setGameState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            players: prev.players.map((p) =>
              p.id === data.player_id ? { ...p, ap: data.ap } : p
            ),
          };
        });
      }),
      on("game:quest-offered" as any, (data: { quest: QuestInstance; reward: QuestReward }) => {
        setQuestOffer({ quest: data.quest, reward: data.reward });
        toast(`Quest offered: ${data.quest.title}`, { icon: "📜", style: { ...toastStyle, color: "#fbbf24" } });
      }),
      on("game:quest-updated" as any, (data: { message: string }) => {
        setQuestOffer(null);
        toast(data.message, { icon: "📜", style: { ...toastStyle, color: "#fbbf24" }, duration: 5000 });
      }),
      on("game:region-action" as any, (data: { message: string }) => {
        toast(data.message, { icon: "🧭", style: { ...toastStyle, color: "#93c5fd" }, duration: 5000 });
      }),
      on("game:quest-completed" as any, (data: { player_id: string; quest_title: string; final_text: string; reward_label: string }) => {
        if (data.player_id === currentPlayerIdRef.current) {
          toast(`🎉 ${data.quest_title} — ${data.final_text}`, { icon: "", style: { ...toastStyle, color: "#fbbf24" }, duration: 6000 });
          setTimeout(() => {
            toast(`🎁 Reward: ${data.reward_label}`, { icon: "", style: { ...toastStyle, color: "#a78bfa" }, duration: 5000 });
          }, 800);
        }
      }),
      on("game:old-lady" as any, (data: { message: string }) => {
        setOldLadyPrompt(data.message);
        toast(data.message, { icon: "🧓", style: { ...toastStyle, color: "#fbbf24" }, duration: 7000 });
      }),
      on("rejoin-token" as any, (data: { rejoin_token: string }) => {
        localStorage.setItem("rejoin_token", data.rejoin_token);
      }),
      on("game:rejoin-failed" as any, () => {
        localStorage.removeItem("rejoin_token");
        setJoined(false);
        setCurrentPlayer(null);
      }),
      on("game:narrative" as any, (data: { text: string }) => {
        if (data.text) {
          setNarratives((prev) => [...prev.slice(-10), { text: data.text, time: Date.now() }]);
          speak(data.text);
        }
      }),
      on("ability-used" as any, (data: any) => {
        const a = data?.ability;
        if (a === "scout-list") {
          const items = (data.result?.items ?? []) as { item_id: string }[];
          if (items.length === 0) {
            toast("All items have already been found.", { icon: "🔍", style: { ...toastStyle, color: "#a5b4fc" } });
          } else {
            setScoutItems(items);
          }
        } else if (a === "scout-reveal") {
          const name = ITEMS[data.result?.item_id as keyof typeof ITEMS]?.name || data.result?.item_id;
          toast(`${name} lies in ${data.result?.region_name}`, { icon: "🔍", style: { ...toastStyle, color: "#a5b4fc" }, duration: 7000 });
        } else if (a === "survey-region") {
          toast(`${data.result?.region_name}: ${data.result?.effect}`, { icon: "🧭", style: { ...toastStyle, color: "#93c5fd" }, duration: 7000 });
        } else if (a === "divine-hint") {
          setDivineState({ step: "guess", kind: data.result?.kind, hint: data.result?.hint });
        } else if (a === "divine-guess") {
          if (data.result?.correct) {
            toast(`Divination correct! The ${data.result.kind} is in ${data.result.region_name}.`, { icon: "🔮", style: { ...toastStyle, color: "#fbbf24" }, duration: 7000 });
          } else {
            toast(`Wrong guess. Divinations left: ${data.result?.remaining ?? 0}.`, { icon: "🔮", style: { ...toastStyle, color: "#ef4444" }, duration: 5000 });
          }
        } else if (a === "rewind") {
          toast(`Time rewound — back at ${data.result?.region_name}.`, { icon: "⏪", style: { ...toastStyle, color: "#c4b5fd" }, duration: 4000 });
        } else if (a === "revive") {
          toast("A fallen hero rises again!", { icon: "✟", style: { ...toastStyle, color: "#fbbf24" } });
        } else if (a === "transfer-hp") {
          toast(data.result?.message || "HP transferred to ally", { icon: "➕", style: { ...toastStyle, color: "#34d399" } });
        }
      }),
      on("item-used" as any, (data: any) => {
        const name = ITEMS[data?.item_id as keyof typeof ITEMS]?.name || data?.item_id;
        toast(`Used ${name}`, { icon: "🧪", style: { ...toastStyle, color: "#fbbf24" } });
      }),
    ];
    return () => cleanups.forEach((fn) => fn());
    // Registered once; callbacks read live state via refs above.
  }, [on, speak, stopAll]);

  // What we'll (re)send to join: a saved username form submission. The rejoin token
  // (if any) is read fresh from localStorage each connect and always preferred.
  const joinIntentRef = useRef<{ username?: string } | null>(null);
  // Whether we've already sent a join on the CURRENT socket connection.
  const joinedThisConnRef = useRef(false);

  // If we already hold a rejoin token, treat the page as "joined" up front so the
  // returning host/player sees the loading screen — never the username prompt again.
  useEffect(() => {
    if (typeof window !== "undefined" && localStorage.getItem("rejoin_token")) {
      setJoined(true);
    }
  }, []);

  // (Re)join on every fresh socket connection. This is the key fix: when the socket
  // drops and reconnects, the new connection re-sends the join so the server resends
  // the world state — otherwise the page is stuck on "Setting Up the World".
  useEffect(() => {
    if (!connected) {
      joinedThisConnRef.current = false; // dropped — allow re-join on next connect
      return;
    }
    if (joinedThisConnRef.current) return;
    const token = typeof window !== "undefined" ? localStorage.getItem("rejoin_token") : null;
    if (token) {
      emit("join-room" as any, { room_code: roomid, username: "", rejoin_token: token });
      joinedThisConnRef.current = true;
      setJoined(true);
    } else if (joinIntentRef.current?.username) {
      emit("join-room" as any, { room_code: roomid, username: joinIntentRef.current.username });
      joinedThisConnRef.current = true;
      setJoined(true);
    }
  }, [connected, emit, roomid]);

  const handleJoin = useCallback(() => {
    if (username.trim().length < 2) {
      setError("Username must be at least 2 characters");
      return;
    }
    joinIntentRef.current = { username: username.trim() };
    emit("join-room" as any, { room_code: roomid, username: username.trim() });
    joinedThisConnRef.current = true;
    setJoined(true);
    setError("");
  }, [emit, roomid, username]);

  const handleStartGame = useCallback(() => {
    emit("room:start-game" as any);
  }, [emit]);

  // Toggling the narrator off also tells the server to stop generating narration,
  // so no requests are sent to Groq while muted.
  const handleToggleNarrator = useCallback(() => {
    setVoiceEnabled((v) => {
      const next = !v;
      emit("narrator:toggle" as any, { enabled: next });
      return next;
    });
  }, [emit, setVoiceEnabled]);

  const handleRollStart = useCallback(() => {
    // Don't allow rolling if game already started or player already has a position
    if (gameState?.room.status !== "waiting" || currentPlayer?.region_id) return;
    emit("roll-start" as any);
  }, [emit, gameState, currentPlayer]);

  // Local hotseat: keep the controlled player's record fresh from authoritative state.
  useEffect(() => {
    if (!localMode || !activePlayerId || !gameState) return;
    const p = gameState.players.find((pl) => pl.id === activePlayerId);
    if (p) setCurrentPlayer(p);
  }, [localMode, activePlayerId, gameState]);

  // Local hotseat: run the starting-position dice once per player, in sequence.
  useEffect(() => {
    if (!localMode || gameState?.room.status !== "waiting" || localRoll) return;
    const pending = gameState.players.find((p) => !p.region_id);
    if (!pending) return;
    // Point the server at this player so their roll lands on them, then prompt.
    emit("local:set-active" as any, { player_id: pending.id });
    setActivePlayerId(pending.id);
    setLocalRoll({ playerId: pending.id, name: pending.username, result: null, regionName: null });
  }, [localMode, gameState, localRoll, emit]);

  // Block actions until the narrator finishes speaking.
  const blockedByNarration = useCallback(() => {
    if (narratingRef.current) {
      toast("The narrator is speaking…", { icon: "🔮", style: { ...toastStyle, color: "#c4b5fd" }, duration: 1500 });
      return true;
    }
    return false;
  }, []);

  // Turn-based gate. Local hotseat always controls the active player, so it's always
  // "your turn"; online players act only when the turn pointer is on them.
  const notMyTurn = useCallback(() => {
    if (localMode || !currentTurnPlayerId) return false;
    if (currentPlayerRef.current && currentPlayerRef.current.id !== currentTurnPlayerId) {
      toast("Hold on — it's not your turn.", { icon: "⏳", style: { ...toastStyle, color: "#fbbf24" }, duration: 1500 });
      return true;
    }
    return false;
  }, [localMode, currentTurnPlayerId]);

  const bossRegionId = gameState?.boss_region ?? null;
  const currentPlayerRegionId = currentPlayer?.region_id ?? null;
  const canAttackBoss = Boolean(
    (localMode || !currentTurnPlayerId || currentPlayer?.id === currentTurnPlayerId) &&
      currentPlayerRegionId &&
      bossRegionId &&
      (currentPlayerRegionId === bossRegionId ||
        (currentPlayer?.role === "HUNTER" && getAdjacentRegionIds(bossRegionId).includes(currentPlayerRegionId)))
  );

  const handleMove = useCallback(
    (regionId: string) => {
      if (!gameState || gameState.room.status !== "playing") return;
      if (introPhaseRef.current !== "done" || blockedByNarration() || notMyTurn()) return;
      emit("player-move" as any, { target_region_id: regionId });
    },
    [emit, gameState, blockedByNarration, notMyTurn]
  );

  const handleAttack = useCallback(() => {
    if (blockedByNarration() || notMyTurn() || !canAttackBoss) return;
    emit("boss-attack" as any);
  }, [emit, blockedByNarration, notMyTurn, canAttackBoss]);

  const handleEndTurn = useCallback(() => {
    if (blockedByNarration() || notMyTurn()) return;
    emit("game:end-turn" as any);
  }, [emit, blockedByNarration, notMyTurn]);

  const handleRegionAction = useCallback(
    (action: RegionActionId) => {
      if (blockedByNarration() || notMyTurn()) return;
      emit("region:action" as any, { action });
    },
    [emit, blockedByNarration, notMyTurn]
  );

  const handleOldLadySpeak = useCallback(() => {
    if (blockedByNarration() || notMyTurn()) return;
    emit("old-lady:speak" as any);
  }, [emit, blockedByNarration, notMyTurn]);

  const handleSurrender = useCallback(() => {
    if (confirm("Are you sure you want to surrender? This will end the game in defeat for everyone.")) {
      emit("game:surrender" as any);
    }
  }, [emit]);

  const handleUseAbility = useCallback(
    (ability: string, targetPlayerId?: string, choice?: string) => {
      if (introPhaseRef.current !== "done" || blockedByNarration() || notMyTurn()) return;
      // Interactive flows open a picker first; the rest fire straight away.
      if (ability === "survey") {
        setSurveyOpen(true);
        return;
      }
      if (ability === "divine") {
        setDivineState({ step: "choose" });
        return;
      }
      if (ability === "scout") {
        emit("use-ability" as any, { ability: "scout-list" });
        return;
      }
      emit("use-ability" as any, { ability, target_player_id: targetPlayerId, choice });
    },
    [emit, blockedByNarration, notMyTurn]
  );

  const handleUseItem = useCallback(
    (itemId: string) => {
      if (introPhaseRef.current !== "done" || notMyTurn()) return;
      if (itemId === "mystic_potion") {
        setUseItemChoice("mystic_potion");
        return;
      }
      emit("use-item" as any, { item_id: itemId });
    },
    [emit, notMyTurn]
  );

  const handleMysticPotionChoice = useCallback(
    (choice: "heal" | "damage") => {
      emit("use-item" as any, { item_id: "mystic_potion", choice });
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

    // Compute map bounds dynamically from actual region data
    let mapMinX = Infinity, mapMaxX = -Infinity, mapMinY = Infinity, mapMaxY = -Infinity;
    regions.forEach((r) => r.boundings.forEach((p) => {
      mapMinX = Math.min(mapMinX, p.x); mapMaxX = Math.max(mapMaxX, p.x);
      mapMinY = Math.min(mapMinY, p.y); mapMaxY = Math.max(mapMaxY, p.y);
    }));
    const mapW = mapMaxX - mapMinX;
    const mapH = mapMaxY - mapMinY;
    const padding = 12; // minimal padding — map fills as much screen as possible
    const scaleX = (W - padding * 2) / mapW;
    const scaleY = (H - padding * 2) / mapH;
    const scale = Math.min(scaleX, scaleY);
    const offsetX = (W - mapW * scale) / 2 - mapMinX * scale;
    const offsetY = (H - mapH * scale) / 2 - mapMinY * scale;

    // Reachable regions for the current player (chess-style move highlighting)
    let movableIds = new Set<string>();
    const isPlaying = gameState?.room.status === "playing";
    const isActivePlayer = localMode || (!!currentTurnPlayerId && currentPlayer?.id === currentTurnPlayerId);
    if (isPlaying && isActivePlayer && (currentPlayer?.ap ?? 0) > 0 && currentPlayer?.region_id) {
      movableIds = new Set(getAdjacentRegionIds(currentPlayer.region_id));
    }

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // Blue ocean background
    ctx.fillStyle = "#1a3a5c";
    ctx.fillRect(mapMinX - 100, mapMinY - 100, mapW + 200, mapH + 200);
    // Ocean wave texture
    const oceanRng = seededRandom(42);
    ctx.strokeStyle = "#0f2744"; ctx.lineWidth = 1;
    for (let i = 0; i < 60; i++) {
      const wx = mapMinX - 80 + oceanRng() * (mapW + 160);
      const wy = mapMinY - 80 + oceanRng() * (mapH + 160);
      ctx.beginPath(); ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + 6, wy - 3, wx + 12, wy); ctx.stroke();
    }

    // ── CARTOGRAPHY MAP RENDERING ──────────────────────────────────────────
    const parchImg = cartographyImagesRef.current["parchment"];
    const terrainOverlay: Record<string, string> = {
      forest:    "rgba( 70, 65, 35, 0.13)",
      village:   "rgba( 90, 65, 30, 0.09)",
      shrine:    "rgba( 75, 60, 45, 0.11)",
      frozen:    "rgba( 80, 80, 88, 0.10)",
      desert:    "rgba(100, 72, 28, 0.12)",
      swamp:     "rgba( 58, 68, 38, 0.14)",
      plateau:   "rgba( 85, 68, 42, 0.11)",
      volcano:   "rgba( 90, 58, 38, 0.13)",
      beach:     "rgba( 68, 80, 75, 0.09)",
      mountains: "rgba( 72, 72, 80, 0.11)",
      hilly:     "rgba( 72, 75, 40, 0.11)",
    };

    // 1. Hex tile fill clipped to each polygon (falls back to parchment if tile not loaded)
    regions.forEach((region) => {
      const pts = region.boundings;
      const rcx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const rcy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      ctx.save(); ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath(); ctx.clip();
      const tile = hexTilesRef.current[region.type];
      if (tile?.complete && tile.naturalWidth > 0) {
        const hexW = 130, hexH = 150;
        const scale = Math.max(hexW / tile.naturalWidth, hexH / tile.naturalHeight);
        const dw = tile.naturalWidth * scale, dh = tile.naturalHeight * scale;
        ctx.drawImage(tile, rcx - dw / 2, rcy - dh / 2, dw, dh);
      } else {
        if (parchImg?.complete && parchImg.naturalWidth > 0) {
          ctx.drawImage(parchImg, mapMinX - 20, mapMinY - 20, mapW + 40, mapH + 40);
        } else { ctx.fillStyle = "#e8d5a0"; ctx.fill(); }
        const baseOverlay = terrainOverlay[region.type] || "rgba(120,100,60,0.28)";
        ctx.fillStyle = baseOverlay; ctx.fill();
      }
      ctx.restore();
    });

    // 2. Hover / selection / player-region highlight (no fill for movable — border only)
    regions.forEach((region) => {
      const pts = region.boundings;
      const isHov = hoveredRegion?.id === region.id;
      const isSel = selectedRegion?.id === region.id;
      const isPlayerR = currentPlayer?.region_id === region.id;
      if (!isHov && !isSel && !isPlayerR) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = isSel
        ? "rgba(255,255,255,0.28)"
        : isPlayerR
        ? "rgba(255,215,0,0.22)"
        : "rgba(255,255,255,0.16)";
      ctx.fill();
    });


    // 4. Region borders — only for special states; no base border so regions are seamless
    regions.forEach((region) => {
      const pts = region.boundings;
      const isHov = hoveredRegion?.id === region.id;
      const isSel = selectedRegion?.id === region.id;
      const isPlayerR = currentPlayer?.region_id === region.id;
      const isMovable = movableIds.has(region.id);
      if (!isHov && !isSel && !isPlayerR && !isMovable) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      if (isMovable && !isPlayerR && !isSel) {
        ctx.shadowColor = "rgba(80,255,80,0.80)";
        ctx.shadowBlur = 10;
        ctx.strokeStyle = isHov ? "rgba(150,255,90,1.0)" : "rgba(90,230,70,0.90)";
        ctx.lineWidth = isHov ? 2.5 : 2.0;
      } else {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = isSel ? "#c8861a" : isPlayerR ? "#b8730a" : "#9a6010";
        ctx.lineWidth = isSel ? 2.8 : isPlayerR ? 2.2 : 1.8;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    });

    // 5. Region names — cartographic serif labels
    regions.forEach((region) => {
      const cx = region.boundings.reduce((s, p) => s + p.x, 0) / region.boundings.length;
      const cy = region.boundings.reduce((s, p) => s + p.y, 0) / region.boundings.length;
      const isHov = hoveredRegion?.id === region.id;
      const isSel = selectedRegion?.id === region.id;
      const isPlayerR = currentPlayer?.region_id === region.id;
      const fontSize = isSel || isPlayerR ? 9.5 : isHov ? 9 : 8;
      ctx.font = `bold italic ${fontSize}px Georgia, "Times New Roman", serif`;
      ctx.textAlign = "center";
      ctx.shadowColor = "rgba(232,208,158,0.95)"; ctx.shadowBlur = 5;
      ctx.fillStyle = isSel || isPlayerR ? "#7a3200" : isHov ? "#6a2800" : "#3e1a00";
      ctx.fillText(region.name.toUpperCase(), cx, cy + 28);
      ctx.shadowBlur = 0;
    });


    // Draw treasure chest on the revealed treasure region
    if (treasureRegion) {
      const tr = regions.find((r) => r.id === treasureRegion);
      if (tr) {
        const cx = tr.boundings.reduce((s, p) => s + p.x, 0) / tr.boundings.length;
        const cy = tr.boundings.reduce((s, p) => s + p.y, 0) / tr.boundings.length;
        ctx.save();
        ctx.translate(cx, cy - 12);
        // golden glow
        ctx.shadowColor = "rgba(251,191,36,0.9)";
        ctx.shadowBlur = 14;
        // chest body
        ctx.fillStyle = "#a16207";
        ctx.strokeStyle = "#fde68a";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-9, -3, 18, 11, 1.5);
        ctx.fill();
        ctx.stroke();
        // chest lid
        ctx.fillStyle = "#854d0e";
        ctx.beginPath();
        ctx.moveTo(-9, -3);
        ctx.quadraticCurveTo(0, -12, 9, -3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // lock
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#fde68a";
        ctx.beginPath();
        ctx.arc(0, 1, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(-1.3, 1, 2.6, 4);
        ctx.restore();
      }
    }

    // Draw quest markers on active quest target regions
    if (gameState && currentPlayer?.quest_states) {
      const allQuests = gameState.quests ?? [];
      const activeQuestIds = new Set(
        currentPlayer.quest_states.filter((s) => s.status === "accepted").map((s) => s.quest_id)
      );
      const questTargetRegions = new Set<string>();
      for (const q of allQuests) {
        if (!activeQuestIds.has(q.id)) continue;
        const state = currentPlayer.quest_states.find((s) => s.quest_id === q.id);
        if (!state || state.status !== "accepted") continue;
        if (state.stage === 1) questTargetRegions.add(q.clue_region_id);
      }
      for (const regionId of questTargetRegions) {
        const region = regions.find((r) => r.id === regionId);
        if (!region) continue;
        const cx = region.boundings.reduce((s, p) => s + p.x, 0) / region.boundings.length;
        const cy = region.boundings.reduce((s, p) => s + p.y, 0) / region.boundings.length;
        ctx.save();
        ctx.translate(cx + 14, cy - 18);
        ctx.fillStyle = "#fbbf24";
        ctx.shadowColor = "rgba(251,191,36,0.8)";
        ctx.shadowBlur = 6;
        ctx.font = "bold 11px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("📜", 0, 0);
        ctx.shadowBlur = 0;
        ctx.restore();
      }
    }

    // Draw player characters — SVG sprites, falling back to canvas drawing
    if (gameState) {
      gameState.players.forEach((player) => {
        if (!player.region_id || player.hp <= 0) return;
        const region = regions.find((r) => r.id === player.region_id);
        if (!region) return;
        const cx = region.boundings.reduce((s, p) => s + p.x, 0) / region.boundings.length;
        const cy = region.boundings.reduce((s, p) => s + p.y, 0) / region.boundings.length;
        const sameRegionPlayers = gameState.players.filter((p) => p.region_id === player.region_id && p.hp > 0);
        const idx = sameRegionPlayers.findIndex((p) => p.id === player.id);
        const pOffsetX = (idx - (sameRegionPlayers.length - 1) / 2) * 22;
        const isSelf = player.id === currentPlayer?.id;
        ctx.save();
        ctx.translate(cx + pOffsetX, cy + 8);
        const roleLower = (player.role || "").toLowerCase();
        const sprite = roleSpritesRef.current[roleLower];
        if (sprite?.complete && sprite.naturalWidth > 0) {
          const sh = 48;
          const sw = Math.round((sprite.naturalWidth / sprite.naturalHeight) * sh);
          ctx.drawImage(sprite, -sw / 2, -sh, sw, sh);
        } else {
          drawCharacterSprite(ctx, player.role || "", getPlayerColor(player), isSelf);
        }
        ctx.restore();
      });
    }

    ctx.restore();

    // Title — cartographic header
    ctx.textAlign = "center";
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 6;
    ctx.fillStyle = "#f5e8c8";
    ctx.font = `bold 22px Georgia, "Times New Roman", serif`;
    ctx.fillText("SCHATTENREICH", W / 2, 28);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(220,195,150,0.75)";
    ctx.font = `italic 10px Georgia, serif`;
    ctx.fillText("Click a region to move · Hover for details", W / 2, 44);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regions, hoveredRegion, selectedRegion, currentPlayer, gameState, treasureRegion, cartographyReady, hexTilesReady, currentTurnPlayerId, localMode, roleSpritesReady]);

  useEffect(() => { drawMap(); }, [drawMap]);

  // Toast when the player enters a quest-relevant region
  const prevRegionRef = useRef<string | null>(null);
  const toxicNarrativeRef = useRef(false);
  const healNarrativeRef = useRef(false);
  const currentPlayerIdRef = useRef<string | null>(null);
  useEffect(() => {
    currentPlayerIdRef.current = currentPlayer?.id ?? null;
  }, [currentPlayer?.id]);
  useEffect(() => {
    if (!currentPlayer || !gameState) return;
    const regionId = currentPlayer.region_id;
    if (!regionId || regionId === prevRegionRef.current) return;
    prevRegionRef.current = regionId;
    const allQuests = gameState.quests ?? [];
    for (const state of currentPlayer.quest_states ?? []) {
      if (state.status !== "accepted") continue;
      const quest = allQuests.find((q: QuestInstance) => q.id === state.quest_id);
      if (!quest) continue;
      const targetId = state.stage === 1 ? quest.clue_region_id : state.stage === 2 ? quest.final_region_id : null;
      if (targetId === regionId) {
        const regionName = (regionsData.regions as any[]).find((r) => r.id === regionId)?.name ?? "this region";
        const action = (regionsData.regions as any[]).find((r) => r.id === regionId)?.type === "forest" ? "Search" : "Investigate";
        toast(`📜 ${quest.title} — ${action} here to ${state.stage === 1 ? "find the clue" : "complete the quest"}!`, { icon: "", style: { ...toastStyle, color: "#fbbf24" }, duration: 5000 });
        break;
      }
    }
  }, [currentPlayer?.region_id]);

  // Celebratory confetti shower on victory.
  useEffect(() => {
    if (gameResult !== "WIN") return;
    let cancelled = false;
    (async () => {
      const confetti = (await import("canvas-confetti")).default;
      const end = Date.now() + 4000;
      const colors = ["#fbbf24", "#f59e0b", "#fde68a", "#ffffff"];
      (function frame() {
        if (cancelled) return;
        confetti({ particleCount: 4, angle: 60, spread: 55, origin: { x: 0 }, colors });
        confetti({ particleCount: 4, angle: 120, spread: 55, origin: { x: 1 }, colors });
        if (Date.now() < end) requestAnimationFrame(frame);
      })();
    })();
    return () => {
      cancelled = true;
    };
  }, [gameResult]);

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
      let mapMinX = Infinity, mapMaxX = -Infinity, mapMinY = Infinity, mapMaxY = -Infinity;
      regions.forEach((r) => r.boundings.forEach((p) => {
        mapMinX = Math.min(mapMinX, p.x); mapMaxX = Math.max(mapMaxX, p.x);
        mapMinY = Math.min(mapMinY, p.y); mapMaxY = Math.max(mapMaxY, p.y);
      }));
      const mapW = mapMaxX - mapMinX;
      const mapH = mapMaxY - mapMinY;
      const padding = 12;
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
          if (teleportActive) {
            if (introPhaseRef.current !== "done" || blockedByNarration() || notMyTurn()) return;
            emit("use-ability" as any, { ability: "teleport", choice: region.id });
            setTeleportActive(false);
          } else {
            handleMove(region.id);
          }
        }
      } else {
        setSelectedRegion(null);
      }
    },
    [getRegionAtPoint, gameState, handleMove, teleportActive, emit, blockedByNarration, notMyTurn]
  );

  const handleCanvasMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const region = getRegionAtPoint(e.clientX, e.clientY);
      setHoveredRegion(region);
      if (teleportActive) {
        canvas.style.cursor = region ? "crosshair" : "not-allowed";
      } else {
        canvas.style.cursor = region ? "pointer" : "default";
      }
    },
    [getRegionAtPoint, teleportActive]
  );

  // Win/Lose screen — full-bleed art for the outcome, no combat log.
  if (gameResult) {
    const isWin = gameResult === "WIN";
    return (
      <div
        className="relative flex flex-col flex-1 min-h-screen items-center justify-end text-zinc-100 bg-zinc-950 bg-cover bg-center"
        style={{ backgroundImage: `url(${isWin ? "/victory.jpg" : "/defeat.jpg"})` }}
      >
        {/* Darkening gradient so the text stays legible over the art */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/30" />
        <div className="relative z-10 flex flex-col items-center text-center px-8 pb-24">
          <h1
            className={`text-7xl font-extrabold mb-4 drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)] ${
              isWin ? "text-amber-400" : "text-red-500"
            }`}
          >
            {isWin ? "VICTORY!" : "DEFEAT"}
          </h1>
          <p className="text-zinc-200 text-xl max-w-md drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
            {isWin
              ? "The Schattenreich has been conquered!"
              : "All heroes have fallen..."}
          </p>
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

  // Everyone has a starting region — used to gate the local "Start Game" button.
  const allRolled = !!gameState && gameState.players.every((p) => p.region_id);

  // Turn-based: whose turn, and whether this client may act right now.
  const turnPlayerName = gameState?.players.find((p) => p.id === currentTurnPlayerId)?.username ?? null;
  const isMyTurn = localMode || !currentTurnPlayerId || currentPlayer?.id === currentTurnPlayerId;
  const currentRegion = currentPlayer?.region_id
    ? (regionsData.regions as Region[]).find((region) => region.id === currentPlayer.region_id) ?? null
    : null;
  const currentRegionActions = currentRegion ? regionActionsByType[currentRegion.type] ?? [] : [];

  // Main game view
  return (
    <div className="relative w-full h-screen bg-zinc-950 text-zinc-100 font-sans overflow-hidden">
      <Toaster position="top-right" toastOptions={{ duration: 3000 }} />

      {/* Starting-position dice roll (online: just me) */}
      {needRoll && !localMode && gameState?.room.status === "waiting" && (
        <DiceRoller result={startRoll} regionName={startRegionName} onRoll={handleRollStart} />
      )}

      {/* Starting-position dice roll (local hotseat: one player at a time) */}
      {localMode && localRoll && (
        <DiceRoller
          key={localRoll.playerId}
          playerName={localRoll.name}
          result={localRoll.result}
          regionName={localRoll.regionName}
          onRoll={handleRollStart}
        />
      )}

      {/* Rulebook */}
      {showRulebook && <Rulebook onClose={() => setShowRulebook(false)} />}

      {/* Map fills entire screen */}
      <div ref={containerRef} className="absolute inset-0">
        <canvas
          ref={canvasRef}
          width={canvasSize.w}
          height={canvasSize.h}
          onClick={handleCanvasClick}
          onMouseMove={handleCanvasMouseMove}
          onMouseLeave={() => setHoveredRegion(null)}
          className="absolute inset-0 w-full h-full"
        />
        {/* Cloud cover for the opening intro — parts to reveal the map. */}
        {cloudsMounted && (
          <CloudOverlay
            revealed={introPhase === "done"}
            title="Welcome, Adventurers"
            text={introPhase === "playing" ? introText ?? undefined : undefined}
          />
        )}
      </div>

      {/* Narrative ticker - bottom center */}
      {narratives.length > 0 && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 max-w-xl z-30 pointer-events-none">
          <div className="bg-zinc-900/80 border border-zinc-700 rounded-lg px-5 py-3 backdrop-blur-sm">
            <p className="text-sm text-amber-300 italic text-center leading-relaxed">
              {narrating && <span className="mr-1 animate-pulse">🔊</span>}
              {narratives[narratives.length - 1].text}
            </p>
          </div>
        </div>
      )}

      {/* Toggle buttons */}
      <div className={`absolute top-4 z-20 flex gap-2 ${showOverlay ? "left-[22rem]" : "left-4"}`}>
        <button
          onClick={() => setShowOverlay((v) => !v)}
          className="w-8 h-8 bg-zinc-900/80 border border-zinc-700 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:border-zinc-500 transition-colors text-sm"
          title={showOverlay ? "Hide panel" : "Show panel"}
        >
          {showOverlay ? "✕" : "☰"}
        </button>
        <button
          onClick={() => setShowRulebook(true)}
          className="w-8 h-8 bg-zinc-900/80 border border-zinc-700 rounded flex items-center justify-center text-zinc-400 hover:text-amber-300 hover:border-zinc-500 transition-colors text-sm"
          title="Open rulebook"
        >
          📖
        </button>
        <button
          onClick={handleToggleNarrator}
          className="w-8 h-8 bg-zinc-900/80 border border-zinc-700 rounded flex items-center justify-center text-zinc-400 hover:text-white hover:border-zinc-500 transition-colors text-sm"
          title={voiceEnabled ? "Mute narrator" : "Enable narrator"}
        >
          {voiceEnabled ? "🔊" : "🔇"}
        </button>
      </div>

      {/* Overlay panel - top left, toggleable */}
      {showOverlay && (
        <div className="absolute top-4 left-4 w-80 max-h-[calc(100vh-2rem)] overflow-y-auto z-10 bg-zinc-900/60 backdrop-blur-md rounded-lg border border-zinc-700/60 p-3 space-y-3">
        {/* Player HUD — translucent hero stats. Hidden in local mode (the party
            table covers every player; stacking a bar per hero gets noisy). */}
        {currentPlayer && !localMode && (
          <div className="bg-zinc-800/40 backdrop-blur-sm rounded-lg p-4 border border-zinc-700/40">
            <div className="flex items-center gap-2 mb-3">
              <span
                className="inline-block w-3 h-3 rounded-full"
                style={{ backgroundColor: getPlayerColor(currentPlayer) }}
              />
              <h2 className="text-lg font-bold">{currentPlayer.username}</h2>
              <span className="text-xs text-zinc-400 ml-auto">
                {currentPlayer.role ? ROLES[currentPlayer.role]?.name : "No role"}
              </span>
            </div>
            <div className="space-y-2.5">
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-zinc-400">❤️ HP</span>
                  <span className="text-red-400">{currentPlayer.hp}/{100 + (currentPlayer.max_hp_bonus ?? 0)}</span>
                </div>
                <div className="h-2 bg-zinc-900/70 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-red-500 transition-all"
                    style={{ width: `${Math.max(0, (currentPlayer.hp / (100 + (currentPlayer.max_hp_bonus ?? 0))) * 100)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-zinc-400">⚡ AP</span>
                  <span className="text-sky-400">{currentPlayer.ap}/{currentPlayer.role ? roleBaseAp[currentPlayer.role] + (currentPlayer.max_ap_bonus ?? 0) : 0}</span>
                </div>
                <div className="h-2 bg-zinc-900/70 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-500 transition-all"
                    style={{ width: `${Math.max(0, Math.min(100, (currentPlayer.ap / Math.max(1, currentPlayer.role ? roleBaseAp[currentPlayer.role] + (currentPlayer.max_ap_bonus ?? 0) : 1)) * 100))}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Start game (host) / waiting (others) */}
        {gameState?.room.status === "waiting" && (
          <div className="bg-zinc-800/50 rounded-lg p-4">
            {localMode ? (
              // Local: everyone is on this device; just wait for all rolls, then start.
              !allRolled ? (
                <p className="text-zinc-400 text-sm">Each hero rolls for their starting position…</p>
              ) : (
                <button
                  onClick={handleStartGame}
                  className="w-full py-3 px-4 bg-amber-600 hover:bg-amber-500 text-white font-semibold rounded-lg transition-colors"
                >
                  Start Game
                </button>
              )
            ) : (
              <>
                {gameState.players.length < 2 && (
                  <p className="text-zinc-400 text-sm mb-3">Waiting for other players to join...</p>
                )}
                <button
                  onClick={handleStartGame}
                  className="w-full py-3 px-4 bg-amber-600 hover:bg-amber-500 text-white font-semibold rounded-lg transition-colors"
                >
                  {gameState.players.length >= 2 ? "Start Game" : "Start Solo"}
                </button>
              </>
            )}
            <p className="text-zinc-500 text-xs mt-2">Room: <span className="font-mono">{gameState.room.room_code}</span></p>
          </div>
        )}

        {/* Actions */}
        {gameState?.room.status === "playing" && currentPlayer && currentPlayer.hp > 0 && (
          <div className="bg-zinc-800/40 backdrop-blur-sm rounded-lg p-4 border border-zinc-700/40">
            <h3 className="font-semibold mb-2">
              Actions
              {localMode && (
                <span className="ml-2 text-xs font-normal text-amber-300">
                  · {currentPlayer.username}
                  <span className="text-zinc-500"> ({currentPlayer.hp} HP · {currentPlayer.ap} AP)</span>
                </span>
              )}
              {!localMode && currentTurnPlayerId && (
                <span className={`ml-2 text-xs font-normal ${isMyTurn ? "text-green-400" : "text-amber-300"}`}>
                  · {isMyTurn ? "Your turn" : `Waiting for ${turnPlayerName ?? "…"}`}
                </span>
              )}
            </h3>
            {!isMyTurn && (
              <p className="mb-2 text-xs text-zinc-500">It&rsquo;s {turnPlayerName ?? "another hero"}&rsquo;s turn — sit tight.</p>
            )}
            <div className="space-y-2">
              {canAttackBoss && (
                <button
                  onClick={handleAttack}
                  disabled={!isMyTurn}
                  className="w-full py-2 px-4 bg-red-600/20 hover:bg-red-600/40 border border-red-600/30 rounded text-red-400 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-red-600/20"
                >
                  ⚔️ Attack Boss
                </button>
              )}
              {currentRegionActions.map((action) => (
                <button
                  key={action.id}
                  onClick={() => handleRegionAction(action.id)}
                  disabled={!isMyTurn}
                  className="w-full py-2 px-4 bg-indigo-600/20 hover:bg-indigo-600/40 border border-indigo-600/30 rounded text-indigo-200 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-indigo-600/20"
                >
                  {action.label} <span className="text-xs text-zinc-500">1 AP</span>
                </button>
              ))}
              {currentPlayer && currentPlayer.quest_states && (() => {
                const regionId = currentPlayer.region_id;
                if (!regionId) return null;
                const allQuests = gameState.quests ?? [];
                for (const state of currentPlayer.quest_states) {
                  if (state.status !== "accepted") continue;
                  if (state.stage !== 1) continue;
                  const quest = allQuests.find((q: QuestInstance) => q.id === state.quest_id);
                  if (!quest) continue;
                  if (quest.clue_region_id !== regionId) continue;
                  const infoAction = currentRegionActions.find((a) => a.category === "get_information");
                  if (!infoAction) return null;
                  return (
                    <button
                      key={`quest-${quest.id}`}
                      onClick={() => handleRegionAction(infoAction.id)}
                      disabled={!isMyTurn}
                      className="w-full py-2 px-4 bg-amber-600/20 hover:bg-amber-600/40 border border-amber-500/40 rounded text-amber-200 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      📜 Search for {quest.title} <span className="text-xs text-zinc-500">1 AP</span>
                    </button>
                  );
                }
                return null;
              })()}
              {oldLadyPrompt && (
                <button
                  onClick={handleOldLadySpeak}
                  disabled={!isMyTurn}
                  className="w-full py-2 px-4 bg-amber-600/20 hover:bg-amber-600/40 border border-amber-600/30 rounded text-amber-200 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                >
                  🧓 Speak to Old Lady
                </button>
              )}
              <button
                onClick={handleEndTurn}
                disabled={!isMyTurn}
                className="w-full py-2 px-4 bg-zinc-700/30 hover:bg-zinc-700/50 border border-zinc-600/40 rounded text-zinc-300 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40"
              >
                End Turn
              </button>
            </div>
          </div>
        )}

        {/* Players table */}
        {gameState && (
          <div className="bg-zinc-800/50 rounded-lg p-4">
            <div className="mb-2 flex items-baseline justify-between">
              <h3 className="font-semibold">Party</h3>
              {localMode && gameState.room.status === "playing" && (
                <span className="text-[10px] text-amber-400">▶ {currentPlayer?.username}&rsquo;s turn</span>
              )}
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-zinc-500 text-xs">
                  <th className="text-left pb-1"></th>
                  <th className="text-left pb-1">Hero</th>
                  <th className="text-right pb-1">HP</th>
                  <th className="text-right pb-1">AP</th>
                </tr>
              </thead>
              <tbody>
                {gameState.players.map((p) => {
                  const isActive = localMode && p.id === activePlayerId;
                  return (
                    <tr
                      key={p.id}
                      className={`${p.hp <= 0 ? "opacity-40" : ""} ${
                        isActive ? "bg-amber-500/15" : ""
                      }`}
                    >
                      <td className="py-0.5 pl-1">
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: getPlayerColor(p) }}
                        />
                      </td>
                      <td className="py-0.5">
                        {isActive && <span className="mr-1 text-amber-400">▶</span>}
                        <span className={p.hp <= 0 ? "line-through text-red-500" : isActive ? "font-semibold text-amber-200" : ""}>
                          {p.username}
                        </span>
                        <span className="text-zinc-600 text-xs ml-1">
                          {p.role ? ROLES[p.role]?.name : ""}
                        </span>
                      </td>
                      <td className={`text-right py-0.5 ${p.hp <= 30 ? "text-red-400" : p.hp <= 60 ? "text-amber-400" : "text-green-400"}`}>
                        {p.hp}
                      </td>
                      <td className="text-right py-0.5 pr-1 text-zinc-400">
                        {p.ap}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Quest Log Button */}
        {currentPlayer && gameState && (gameState.quests?.length ?? 0) > 0 && (
          <button
            onClick={() => setShowQuestLog(true)}
            className="w-full py-2 px-4 bg-amber-600/20 hover:bg-amber-600/40 border border-amber-500/40 rounded text-amber-200 text-sm font-medium transition-colors"
          >
            📜 Quest Log
          </button>
        )}

        {/* Surrender — any living hero may give up, on or off their turn. Solo → the
            game ends in defeat; multiplayer → they're out and the others fight on. */}
        {gameState?.room.status === "playing" && currentPlayer && currentPlayer.hp > 0 && (
          <button
            onClick={handleSurrender}
            className="w-full py-2 px-4 bg-red-900/30 hover:bg-red-900/50 border border-red-800/50 rounded text-red-300 text-sm font-medium transition-colors"
          >
            🏳️ Surrender
          </button>
        )}

        {error && (
          <div className="bg-red-900/30 border border-red-800 rounded-lg p-3">
            <p className="text-red-400 text-sm">{error}</p>
          </div>
        )}
        </div>
      )}

      {/* Floating abilities + inventory bar */}
      {gameState?.room.status === "playing" && currentPlayer && (
        <ActionBar
          player={currentPlayer}
          players={gameState.players}
          disabled={narrating || !isMyTurn}
          onUseAbility={handleUseAbility}
          onUseItem={(itemId) => handleUseItem(itemId)}
          scoutItems={scoutItems}
          onScoutReveal={(itemId) => {
            emit("use-ability" as any, { ability: "scout-reveal", choice: itemId });
            setScoutItems(null);
          }}
          onScoutCancel={() => setScoutItems(null)}
          teleportActive={teleportActive}
          onTeleportToggle={(active) => setTeleportActive(active)}
        />
      )}

      {/* Quest Offer Modal */}
      {questOffer && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-zinc-900/90 backdrop-blur-md border border-amber-700/50 rounded-xl p-6 max-w-md w-full mx-4">
            <h2 className="text-2xl font-bold text-center text-amber-200 mb-2">📜 New Quest</h2>
            <div className="text-center mb-4">
              <p className="text-lg font-semibold text-amber-100">{questOffer.quest.title}</p>
              <p className="mt-2 text-sm text-zinc-300 italic">"{questOffer.quest.giver_text}"</p>
            </div>
            <div className="bg-zinc-800/50 rounded-lg p-3 mb-4">
              <p className="text-xs uppercase tracking-wider text-zinc-500 mb-1">Reward</p>
              <p className="text-sm text-amber-300">{questOffer.reward.label}</p>
            </div>
            {localMode && gameState ? (
              <div className="space-y-2 mb-4">
                {gameState.players.filter((p) => p.hp > 0).map((p) => {
                  const hasAnswered = p.quest_states?.some((s) => s.quest_id === questOffer.quest.id);
                  return (
                    <div key={p.id} className="flex items-center gap-2">
                      <span className="text-xs text-zinc-400 w-24 truncate">{p.username}</span>
                      {hasAnswered ? (
                        <span className="text-xs text-zinc-600">✓ answered</span>
                      ) : (
                        <div className="flex gap-2 flex-1">
                          <button
                            onClick={() => emit("quest:accept" as any, { quest_id: questOffer.quest.id })}
                            className="flex-1 rounded bg-emerald-600/30 px-3 py-1.5 text-xs text-emerald-200 hover:bg-emerald-600/50"
                          >
                            Accept
                          </button>
                          <button
                            onClick={() => emit("quest:reject" as any, { quest_id: questOffer.quest.id })}
                            className="flex-1 rounded bg-red-600/25 px-3 py-1.5 text-xs text-red-200 hover:bg-red-600/40"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex gap-3">
                <button
                  onClick={() => emit("quest:accept" as any, { quest_id: questOffer.quest.id })}
                  className="flex-1 rounded-lg bg-emerald-600/30 px-4 py-3 text-sm text-emerald-200 hover:bg-emerald-600/50 font-medium"
                >
                  ✓ Accept Quest
                </button>
                <button
                  onClick={() => emit("quest:reject" as any, { quest_id: questOffer.quest.id })}
                  className="flex-1 rounded-lg bg-red-600/25 px-4 py-3 text-sm text-red-200 hover:bg-red-600/40 font-medium"
                >
                  ✗ Reject
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quest Log Modal */}
      {showQuestLog && currentPlayer && gameState && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-zinc-900/80 backdrop-blur-md border border-zinc-700 rounded-xl p-6 max-w-lg w-full mx-4 max-h-[80vh] overflow-y-auto">
            <h2 className="text-2xl font-bold text-center mb-4">📜 Quest Log</h2>
            <div className="space-y-3">
              {(gameState.quests ?? []).filter((quest: QuestInstance) =>
                (currentPlayer.quest_states ?? []).some((s) => s.quest_id === quest.id)
              ).map((quest: QuestInstance) => {
                const state = (currentPlayer.quest_states ?? []).find((s) => s.quest_id === quest.id);
                const isAccepted = state?.status === "accepted";
                const isComplete = state?.status === "completed";
                const isRejected = state?.status === "rejected";
                const stage = state?.stage ?? 0;
                const hasClue = state?.clue_received ?? false;
                function getRegionName(id: string) {
                  return (regionsData.regions as any[]).find((r) => r.id === id)?.name ?? `Region ${id}`;
                }
                function compassHint(regionId: string) {
                  const region = (regionsData.regions as any[]).find((r: any) => r.id === regionId);
                  if (!region) return "";
                  const c = region.center;
                  const ns = c.y < 305 ? "north" : c.y > 530 ? "south" : "";
                  const ew = c.x < 450 ? "west" : c.x > 720 ? "east" : "";
                  return `${ns}${ns && ew ? "-" : ""}${ew}` || "central";
                }
                function vagueHint(regionId: string) {
                  const region = (regionsData.regions as any[]).find((r: any) => r.id === regionId);
                  if (!region) return "somewhere";
                  const dir = compassHint(regionId);
                  const typeMap: Record<string, string> = {
                    forest: "forest", frozen: "frozen wastes", volcano: "volcanic lands",
                    mountains: "mountains", plateau: "high ground", swamp: "boglands",
                    desert: "deserts", beach: "coastal lands", hilly: "hills",
                    shrine: "ancient site", village: "settlement",
                  };
                  const terrain = typeMap[region.type] ?? "wilds";
                  return `${dir} ${terrain}`;
                }
                return (
                  <div key={quest.id} className={`rounded border p-3 ${
                    isComplete ? "border-emerald-800/40 bg-emerald-950/20"
                    : isAccepted ? "border-amber-800/40 bg-amber-950/20"
                    : "border-red-800/40 bg-red-950/20"
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-sm font-medium ${
                        isComplete ? "text-emerald-300" : isAccepted ? "text-amber-200" : "text-red-400"
                      }`}>{quest.title}</span>
                      {isComplete ? (
                        <span className="text-[10px] text-emerald-500">✓ Done</span>
                      ) : isAccepted ? (
                        <span className="text-[10px] text-zinc-500">Stage {stage}/2</span>
                      ) : (
                        <span className="text-[10px] text-red-500">✗ Rejected</span>
                      )}
                    </div>
                    {!isRejected && !isComplete && (
                      <p className="text-xs text-zinc-500 italic mt-1">"{quest.giver_text}"</p>
                    )}
                    {isAccepted && (
                      <div className="mt-2 space-y-1">
                        {stage === 1 && !hasClue && (
                          <>
                            <p className="text-xs text-zinc-400">Objective: <span className="text-amber-200/80">{quest.hidden_objective}</span></p>
                            <p className="text-xs text-zinc-400">Search <span className="text-amber-300/80 italic">{vagueHint(quest.clue_region_id)}</span> for clues</p>
                          </>
                        )}
                        {stage === 1 && hasClue && (
                          <>
                            <p className="text-xs text-zinc-400">Clue found: <span className="text-amber-200/80">{quest.clue_text}</span></p>
                            <p className="text-xs text-zinc-400">The trail leads <span className="text-amber-300/80 italic">{vagueHint(quest.final_region_id)}</span> — Search to complete</p>
                          </>
                        )}
                        {stage >= 2 && !isComplete && (
                          <>
                            <p className="text-xs text-zinc-400">Clue: <span className="text-amber-200/80">{quest.clue_text}</span></p>
                            <p className="text-xs text-zinc-400">Search <span className="text-amber-300/80 italic">{vagueHint(quest.final_region_id)}</span> to complete the quest</p>
                          </>
                        )}
                      </div>
                    )}
                    {isComplete && (
                      <p className="text-xs text-emerald-400/60 mt-1">{quest.final_text}</p>
                    )}
                    {isRejected && (
                      <p className="text-xs text-red-400/60 mt-1">Quest declined.</p>
                    )}
                  </div>
                );
              })}
            </div>
            <button
              onClick={() => setShowQuestLog(false)}
              className="w-full mt-4 py-2 bg-zinc-800/80 hover:bg-zinc-700 rounded-lg transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Combat modal */}
      {showCombatModal && combatResult && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-zinc-900/80 backdrop-blur-md border border-zinc-700 rounded-xl p-6 max-w-md w-full mx-4">
            <h2 className="text-2xl font-bold text-center mb-4">⚔️ Dice Clash!</h2>
            <div className="flex justify-around mb-4">
              <div className="text-center">
                <p className="text-zinc-400 text-sm">Hero Roll</p>
                <p className={`text-4xl font-bold ${combatResult.damage_target === "boss" ? "text-amber-400" : "text-zinc-500"}`}>
                  {combatResult.hero_roll}
                </p>
              </div>
              <div className="text-center self-center text-2xl text-zinc-600">vs</div>
              <div className="text-center">
                <p className="text-zinc-400 text-sm">Boss Roll</p>
                <p className={`text-4xl font-bold ${combatResult.damage_target === "hero" ? "text-red-400" : "text-zinc-500"}`}>
                  {combatResult.boss_roll}
                </p>
              </div>
            </div>
            <div className="text-center mb-4">
              {combatResult.damage_target === "boss" ? (
                <p className="text-green-400 text-lg">
                  Hero wins! Dealt {combatResult.final_damage} damage to the boss.
                </p>
              ) : (
                <p className="text-red-400 text-lg">
                  Boss wins! You took {combatResult.final_damage} damage.
                </p>
              )}
              <p className="text-xs text-zinc-500 mt-1">
                Difference {combatResult.raw_damage}
                {combatResult.hero_modifiers.length > 0 && ` · ${combatResult.hero_modifiers.join(", ")}`}
              </p>
              <div className="flex justify-center gap-6 mt-2 text-sm">
                <span className="text-zinc-400">
                  Boss HP: <span className="text-red-300">{combatResult.boss_hp_remaining}</span>
                </span>
                <span className="text-zinc-400">
                  Your HP: <span className="text-green-300">{combatResult.player_hp_remaining}</span>
                </span>
              </div>
              {combatResult.boss_defeated && (
                <p className="text-amber-400 font-bold text-xl mt-2">BOSS DEFEATED!</p>
              )}
            </div>
            <button
              onClick={() => setShowCombatModal(false)}
              className="w-full py-2 bg-zinc-800/80 hover:bg-zinc-700 rounded-lg transition-colors"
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

      {/* Navigator Survey — pick a region to learn its effect */}
      {surveyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-xl border border-zinc-700 bg-zinc-900 p-6">
            <h2 className="mb-1 text-center text-xl font-bold">🧭 Survey a Region</h2>
            <p className="mb-4 text-center text-sm text-zinc-400">Pick any region to learn its effect (uses your turn, no movement):</p>
            <div className="grid grid-cols-2 gap-2 overflow-y-auto">
              {regions.map((r) => (
                <button
                  key={r.id}
                  onClick={() => {
                    emit("use-ability" as any, { ability: "survey-region", choice: r.id });
                    setSurveyOpen(false);
                  }}
                  className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-left text-xs transition-colors hover:bg-zinc-700"
                >
                  {r.name}
                </button>
              ))}
            </div>
            <button onClick={() => setSurveyOpen(false)} className="mt-3 py-2 text-sm text-zinc-500 hover:text-zinc-300">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Navigator Divine — choose boss/treasure, get a hint, then guess the region */}
      {divineState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-xl border border-zinc-700 bg-zinc-900 p-6">
            <h2 className="mb-1 text-center text-xl font-bold">🔮 Divine</h2>
            {divineState.step === "choose" ? (
              <>
                <p className="mb-4 text-center text-sm text-zinc-400">What do you seek? You'll get a hint, then one guess (twice per game).</p>
                <div className="space-y-2">
                  <button
                    onClick={() => emit("use-ability" as any, { ability: "divine-hint", choice: "boss" })}
                    className="w-full rounded-lg border border-red-700/40 bg-red-600/15 px-3 py-2 text-red-300 transition-colors hover:bg-red-600/30"
                  >
                    💀 Boss location
                  </button>
                  <button
                    onClick={() => emit("use-ability" as any, { ability: "divine-hint", choice: "treasure" })}
                    className="w-full rounded-lg border border-amber-700/40 bg-amber-600/15 px-3 py-2 text-amber-300 transition-colors hover:bg-amber-600/30"
                  >
                    🪙 Treasure location
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="mb-2 rounded-lg border border-zinc-700 bg-zinc-800/60 px-3 py-2 text-center text-sm italic text-amber-200">
                  {divineState.hint}
                </p>
                <p className="mb-3 text-center text-sm text-zinc-400">Now guess the {divineState.kind}'s region:</p>
                <div className="grid grid-cols-2 gap-2 overflow-y-auto">
                  {regions.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => {
                        emit("use-ability" as any, { ability: "divine-guess", choice: `${divineState.kind}:${r.id}` });
                        setDivineState(null);
                      }}
                      className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-left text-xs transition-colors hover:bg-zinc-700"
                    >
                      {r.name}
                    </button>
                  ))}
                </div>
              </>
            )}
            <button onClick={() => setDivineState(null)} className="mt-3 py-2 text-sm text-zinc-500 hover:text-zinc-300">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
