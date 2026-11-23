"use client";

import { useState, useEffect, useRef, useCallback, use } from "react";
import { useSocket } from "@/hooks/useSocket";
import { useNarratorAudio } from "@/hooks/useNarratorAudio";
import { useCanvasMap } from "@/hooks/useCanvasMap";
import { useGameSocket } from "@/hooks/useGameSocket";
import { Rulebook } from "@/components/Rulebook";
import { DiceRoller } from "@/components/DiceRoller";
import { ActionBar } from "@/components/ActionBar";
import { BattleScene } from "@/components/BattleScene";
import type { BattleLogEntry } from "@/components/BattleScene";
import { CloudOverlay } from "@/components/CloudOverlay";
import { QuestOfferModal } from "@/components/game/QuestOfferModal";
import { DialogueHost } from "@/components/dialogue/DialogueHost";
import { QuestLogModal } from "@/components/game/QuestLogModal";
import { BattleVotingModal } from "@/components/game/BattleVotingModal";
import { SurrenderModal } from "@/components/game/SurrenderModal";
import { SurveyModal, DivineModal, MysticPotionModal } from "@/components/game/AbilityModals";
import { HeroCard } from "@/components/hud/HeroCard";
import {
  HudCard, RegionCard, PartyList, LobbyCard, TurnBanner, NarrationBar, MedallionButton,
} from "@/components/hud/HudPanels";
import { TravelJournal, TravelChronicleModal } from "@/components/hud/TravelJournal";
import { RuneButton } from "@/components/ui/RuneButton";
import { IconGlyph } from "@/components/ui/IconGlyph";
import { FantasyVista } from "@/components/ui/FantasyVista";
import { Astrolabe } from "@/components/ui/Astrolabe";
import toast, { Toaster } from "react-hot-toast";

export interface TravelLogEntry {
  icon: string;
  text: string;
  color: string;
  narration?: string;
}

import type {
  Player,
  GameStateSnapshot,
  BossCombatResult,
  RoleId,
  QuestInstance,
  QuestReward,
  RegionActionId,
} from "@/types/game";
import { ROLES } from "@/data/game-rules";
import {
  toastStyle, Region, roleBaseAp, getAbilityIdForRole, getPlayerColor,
  getAdjacentRegionIds, regionActionsByType,
} from "@/utils/map-drawing";
import regionsData from "@/data/regions.json";

export default function RoomPage({ params }: { params: Promise<{ roomid: string }> }) {
  const { roomid } = use(params);
  const searchParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const battleParam = searchParams?.get("battle") === "true";

  const { connected, emit, on } = useSocket();
  const { speak, enabled: voiceEnabled, setEnabled: setVoiceEnabled, narrating, stopAll } = useNarratorAudio();

  // ── Core Game State ──────────────────────────────────────────────────────
  const [gameState, setGameState] = useState<GameStateSnapshot | null>(null);
  const [combatResult, setCombatResult] = useState<BossCombatResult | null>(null);
  const [gameResult, setGameResult] = useState<"WIN" | "LOSE" | null>(null);
  const [currentPlayer, setCurrentPlayer] = useState<Player | null>(null);
  const [username, setUsername] = useState("");
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");

  // ── Boss Battle State ────────────────────────────────────────────────────
  const [showCombatModal, setShowCombatModal] = useState(false);
  const [showBattleScene, setShowBattleScene] = useState(battleParam);
  const [bossHp, setBossHp] = useState(200);
  const [bossMaxHp, setBossMaxHp] = useState(200);
  const [showSurrenderModal, setShowSurrenderModal] = useState(false);
  const [localBattleVoting, setLocalBattleVoting] = useState(false);
  const [localBattleVotingIdx, setLocalBattleVotingIdx] = useState(0);
  const [localBattleVotingResult, setLocalBattleVotingResult] = useState<"pending" | "accepted" | "declined">("pending");
  const [bossBattlePhase, setBossBattlePhase] = useState<"idle" | "voting" | "hero_turn" | "boss_turn" | "finished">("idle");
  const [bossBattleVotes, setBossBattleVotes] = useState<{ votes: number; total: number }>({ votes: 0, total: 0 });
  const [bossBattleAttackOrder, setBossBattleAttackOrder] = useState<string[]>([]);
  const [currentBattleAttacker, setCurrentBattleAttacker] = useState<string | null>(null);
  const [bossBattleLog, setBossBattleLog] = useState<BattleLogEntry[]>([]);
  const [battleRound, setBattleRound] = useState(1);
  const [teamBuffActive, setTeamBuffActive] = useState(false);
  const [abilityCooldowns, setAbilityCooldowns] = useState<Record<string, number>>({});
  const [usedBattleItems, setUsedBattleItems] = useState<Record<string, string[]>>({});
  const [showBossBattleInit, setShowBossBattleInit] = useState(false);
  const [showChronicle, setShowChronicle] = useState(false);
  const [travelLog, setTravelLog] = useState<TravelLogEntry[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const stored = localStorage.getItem("travelLog");
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [useItemChoice, setUseItemChoice] = useState<string | null>(null);

  // ── Quest State ──────────────────────────────────────────────────────────
  const [questOffer, setQuestOffer] = useState<{ quest: QuestInstance; reward: QuestReward } | null>(null);
  const [questRespondedPlayers, setQuestRespondedPlayers] = useState<Set<string>>(new Set());
  const [questAccepted, setQuestAccepted] = useState(false);
  const [showQuestLog, setShowQuestLog] = useState(false);
  const [oldLadyPrompt, setOldLadyPrompt] = useState<string | null>(null);

  // Persist travel log to localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    localStorage.setItem("travelLog", JSON.stringify(travelLog));
  }, [travelLog]);

  // ── Intro / Narrative State ──────────────────────────────────────────────
  const [narratives, setNarratives] = useState<{ text: string; time: number }[]>([]);
  const [showOverlay, setShowOverlay] = useState(true);
  const [showRulebook, setShowRulebook] = useState(false);
  const [needRoll, setNeedRoll] = useState(false);
  const [startRoll, setStartRoll] = useState<number | null>(null);
  const [startRegionName, setStartRegionName] = useState<string | null>(null);
  const [treasureRegion, setTreasureRegion] = useState<string | null>(null);
  const [localMode, setLocalMode] = useState(false);
  const [activePlayerId, setActivePlayerId] = useState<string | null>(null);
  const [localRoll, setLocalRoll] = useState<
    { playerId: string; name: string; result: number | null; regionName: string | null } | null
  >(null);
  const [currentTurnPlayerId, setCurrentTurnPlayerId] = useState<string | null>(null);
  const [surveyOpen, setSurveyOpen] = useState(false);
  const [scoutItems, setScoutItems] = useState<{ item_id: string }[] | null>(null);
  const [teleportActive, setTeleportActive] = useState(false);
  const [divineState, setDivineState] = useState<
    | { step: "choose" }
    | { step: "guess"; kind: "boss" | "treasure"; hint: string }
    | null
  >(null);

  // ── Intro Cinematic ──────────────────────────────────────────────────────
  const [introPhase, setIntroPhase] = useState<"pending" | "playing" | "done">("done");
  const [introText, setIntroText] = useState<string | null>(null);
  const [cloudsMounted, setCloudsMounted] = useState(false);
  const introInitRef = useRef(false);
  const introSpokeRef = useRef(false);

  // ── Refs for socket callbacks ────────────────────────────────────────────
  const narratingRef = useRef(false);
  useEffect(() => { narratingRef.current = narrating; }, [narrating]);
  const localRollRef = useRef(localRoll);
  useEffect(() => { localRollRef.current = localRoll; }, [localRoll]);
  const localModeRef = useRef(localMode);
  useEffect(() => { localModeRef.current = localMode; }, [localMode]);
  const currentPlayerRef = useRef(currentPlayer);
  useEffect(() => { currentPlayerRef.current = currentPlayer; }, [currentPlayer]);
  const usernameRef = useRef(username);
  useEffect(() => { usernameRef.current = username; }, [username]);
  const introPhaseRef = useRef(introPhase);
  useEffect(() => { introPhaseRef.current = introPhase; }, [introPhase]);
  const voiceEnabledRef = useRef(voiceEnabled);
  useEffect(() => { voiceEnabledRef.current = voiceEnabled; }, [voiceEnabled]);
  const toxicNarrativeRef = useRef(false);
  const healNarrativeRef = useRef(false);
  const currentPlayerIdRef = useRef<string | null>(null);
  useEffect(() => { currentPlayerIdRef.current = currentPlayer?.id ?? null; }, [currentPlayer?.id]);

  const regions = regionsData.regions as Region[];

  // ── Intro Init ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!gameState || introInitRef.current) return;
    introInitRef.current = true;
    if (!gameState.room.intro || gameState.room.status !== "waiting") {
      setIntroPhase("done");
    } else {
      setIntroPhase("pending");
    }
  }, [gameState]);

  useEffect(() => {
    if (currentPlayer?.region_id) setNeedRoll(false);
  }, [currentPlayer?.region_id]);

  useEffect(() => {
    if (introPhase !== "done") { setCloudsMounted(true); return; }
    const t = setTimeout(() => setCloudsMounted(false), 2700);
    return () => clearTimeout(t);
  }, [introPhase]);

  useEffect(() => {
    if (introPhase !== "playing") return;
    if (narrating) {
      introSpokeRef.current = true;
    } else if (introSpokeRef.current) {
      setIntroPhase("done");
    }
  }, [narrating, introPhase]);

  // ── Canvas Map ───────────────────────────────────────────────────────────
  const handleMove = useCallback(
    (regionId: string) => {
      if (!gameState || gameState.room.status !== "playing") return;
      if (introPhaseRef.current !== "done" || blockedByNarration() || notMyTurn()) return;
      emit("player-move" as any, { target_region_id: regionId });
    },
    [emit, gameState]
  );

  const handleTeleport = useCallback(
    (regionId: string) => {
      emit("use-ability" as any, { ability: "teleport", choice: regionId });
      setTeleportActive(false);
    },
    [emit]
  );

  const {
    canvasRef, containerRef, canvasSize, hoveredRegion, setHoveredRegion,
    selectedRegion, handleCanvasClick, handleCanvasMouseMove,
  } = useCanvasMap({
    currentPlayer, gameState, treasureRegion, currentTurnPlayerId, localMode,
    teleportActive, setTeleportActive, onMove: handleMove, onTeleport: handleTeleport,
    blockedByNarration: () => false, notMyTurn: () => false, introPhaseRef,
  });

  // ── Guard Functions ──────────────────────────────────────────────────────
  const blockedByNarration = useCallback(() => {
    if (narratingRef.current) {
      toast("The narrator is speaking…", { icon: "🔮", style: { ...toastStyle, color: "#c4b5fd" }, duration: 1500 });
      return true;
    }
    return false;
  }, []);

  const notMyTurn = useCallback(() => {
    if (localMode || !currentTurnPlayerId) return false;
    if (currentPlayerRef.current && currentPlayerRef.current.id !== currentTurnPlayerId) {
      toast("Hold on — it's not your turn.", { icon: "⏳", style: { ...toastStyle, color: "#fbbf24" }, duration: 1500 });
      return true;
    }
    return false;
  }, [localMode, currentTurnPlayerId]);

  // ── Socket Events ────────────────────────────────────────────────────────
  useGameSocket({
    emit, on, speak, stopAll,
    localRollRef, localModeRef, currentPlayerRef, usernameRef,
    introPhaseRef, voiceEnabledRef, introSpokeRef,
    toxicNarrativeRef, healNarrativeRef, currentPlayerIdRef,
    setCurrentPlayer, setGameState, setCombatResult, setGameResult,
    setLocalMode, setActivePlayerId, setCurrentTurnPlayerId,
    setNeedRoll, setStartRoll, setStartRegionName, setLocalRoll,
    setIntroPhase, setIntroText, setTreasureRegion, setError,
    setNarratives, setScoutItems, setDivineState, setOldLadyPrompt, setJoined,
    setBossBattlePhase, setBossBattleVotes, setBossBattleAttackOrder,
    setCurrentBattleAttacker, setBossHp, setBossMaxHp, setBattleRound,
    setShowBattleScene, setLocalBattleVoting, setBossBattleLog,
    setTeamBuffActive, setAbilityCooldowns, setUsedBattleItems, setTravelLog,
    setQuestOffer, setQuestRespondedPlayers, setQuestAccepted,
  });

  // ── Rejoin / Join Logic ──────────────────────────────────────────────────
  const joinIntentRef = useRef<{ username?: string } | null>(null);
  const joinedThisConnRef = useRef(false);

  useEffect(() => {
    if (typeof window !== "undefined" && localStorage.getItem("rejoin_token")) {
      setJoined(true);
    }
  }, []);

  useEffect(() => {
    if (!connected) { joinedThisConnRef.current = false; return; }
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

  // ── Action Handlers ──────────────────────────────────────────────────────
  const handleJoin = useCallback(() => {
    if (username.trim().length < 2) { setError("Username must be at least 2 characters"); return; }
    joinIntentRef.current = { username: username.trim() };
    emit("join-room" as any, { room_code: roomid, username: username.trim() });
    joinedThisConnRef.current = true;
    setJoined(true);
    setError("");
  }, [emit, roomid, username]);

  const handleStartGame = useCallback(() => { emit("room:start-game" as any); }, [emit]);

  const handleToggleNarrator = useCallback(() => {
    setVoiceEnabled((v) => {
      const next = !v;
      emit("narrator:toggle" as any, { enabled: next });
      return next;
    });
  }, [emit, setVoiceEnabled]);

  const handleRollStart = useCallback(() => {
    if (gameState?.room.status !== "waiting" || currentPlayer?.region_id) return;
    emit("roll-start" as any);
  }, [emit, gameState, currentPlayer]);

  useEffect(() => {
    if (!localMode || !activePlayerId || !gameState) return;
    const p = gameState.players.find((pl) => pl.id === activePlayerId);
    if (p) setCurrentPlayer(p);
  }, [localMode, activePlayerId, gameState]);

  useEffect(() => {
    if (!localMode || gameState?.room.status !== "waiting" || localRoll) return;
    const pending = gameState.players.find((p) => !p.region_id);
    if (!pending) return;
    emit("local:set-active" as any, { player_id: pending.id });
    setActivePlayerId(pending.id);
    setLocalRoll({ playerId: pending.id, name: pending.username, result: null, regionName: null });
  }, [localMode, gameState, localRoll, emit]);

  const bossRegionId = gameState?.boss_region ?? null;
  const currentPlayerRegionId = currentPlayer?.region_id ?? null;
  const canAttackBoss = Boolean(
    (localMode || !currentTurnPlayerId || currentPlayer?.id === currentTurnPlayerId) &&
      currentPlayerRegionId && bossRegionId &&
      (currentPlayerRegionId === bossRegionId ||
        (currentPlayer?.role === "HUNTER" && getAdjacentRegionIds(bossRegionId).includes(currentPlayerRegionId)))
  );

  const handleAttack = useCallback(() => {
    if (blockedByNarration() || notMyTurn() || !canAttackBoss) return;
    emit("boss-attack" as any, { defend: false });
  }, [emit, blockedByNarration, notMyTurn, canAttackBoss]);

  const handleDefend = useCallback(() => {
    if (blockedByNarration() || notMyTurn() || !canAttackBoss) return;
    emit("boss-attack" as any, { defend: true });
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

  const handleSurrender = useCallback(() => { setShowSurrenderModal(true); }, []);
  const confirmSurrender = useCallback(() => {
    setShowSurrenderModal(false);
    emit("game:surrender" as any);
  }, [emit]);

  const handleUseAbility = useCallback(
    (ability: string, targetPlayerId?: string, choice?: string) => {
      if (introPhaseRef.current !== "done" || blockedByNarration() || notMyTurn()) return;
      if (ability === "survey") { setSurveyOpen(true); return; }
      if (ability === "divine") { setDivineState({ step: "choose" }); return; }
      if (ability === "scout") { emit("use-ability" as any, { ability: "scout-list" }); return; }
      emit("use-ability" as any, { ability, target_player_id: targetPlayerId, choice });
    },
    [emit, blockedByNarration, notMyTurn]
  );

  const handleUseItem = useCallback(
    (itemId: string) => {
      if (introPhaseRef.current !== "done" || notMyTurn()) return;
      if (itemId === "mystic_potion") { setUseItemChoice("mystic_potion"); return; }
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

  // ── Canvas Redraw Trigger ────────────────────────────────────────────────
  useEffect(() => {
    // The canvas hook handles its own drawMap trigger via its dependency array.
  }, []);

  // ── Quest Region Toast ───────────────────────────────────────────────────
  const prevRegionRef = useRef<string | null>(null);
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

  // ── Victory Confetti ─────────────────────────────────────────────────────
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
    return () => { cancelled = true; };
  }, [gameResult]);

  // ── Derived Values ───────────────────────────────────────────────────────
  const allRolled = !!gameState && gameState.players.every((p) => p.region_id);
  const turnPlayerName = gameState?.players.find((p) => p.id === currentTurnPlayerId)?.username ?? null;
  const isMyTurn = localMode || !currentTurnPlayerId || currentPlayer?.id === currentTurnPlayerId;
  const currentRegion = currentPlayer?.region_id
    ? (regionsData.regions as Region[]).find((region) => region.id === currentPlayer.region_id) ?? null
    : null;
  const currentRegionActions = currentRegion ? regionActionsByType[currentRegion.type] ?? [] : [];

  // ── Local Battle Voting Logic ────────────────────────────────────────────
  const handleAcceptLocal = useCallback(() => {
    const alivePlayers = gameState?.players.filter((p) => p.hp > 0) ?? [];
    if (localBattleVotingIdx + 1 >= alivePlayers.length) {
      setLocalBattleVoting(false);
      setShowBattleScene(true);
      setBossBattlePhase("hero_turn");
      // BUG FIX: Initialize battle state for local mode (mirrors boss-battle:start event)
      const attackOrder = alivePlayers.map((p) => p.id);
      setBossBattleAttackOrder(attackOrder);
      setCurrentBattleAttacker(attackOrder[0] ?? null);
      setActivePlayerId(attackOrder[0] ?? null);
      setBattleRound(1);
      setBossBattleLog([{ text: "The final battle begins!", type: "system", timestamp: Date.now() }]);
      alivePlayers.forEach((p) => { emit("boss-battle:accept" as any); });
    } else {
      setLocalBattleVotingIdx((prev) => prev + 1);
    }
  }, [gameState, localBattleVotingIdx, emit]);

  const handleDeclineLocal = useCallback(() => {
    setLocalBattleVoting(false);
    setLocalBattleVotingIdx(0);
    emit("boss-battle:cancel" as any);
  }, [emit]);

  // ══════════════════════════════════════════════════════════════════════════
  // RENDER
  // ══════════════════════════════════════════════════════════════════════════

  if (gameResult) {
    const isWin = gameResult === "WIN";
    return (
      <div
        className="relative flex flex-col flex-1 min-h-screen items-center justify-end overflow-hidden text-parchment bg-ink bg-cover bg-center"
        style={{ backgroundImage: `url(${isWin ? "/victory.jpg" : "/defeat.jpg"})` }}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/60 to-black/50" />
        <div className="absolute inset-0" style={{ background: "radial-gradient(90% 70% at 50% 40%, transparent 30%, rgba(0,0,0,0.85) 100%)" }} />
        <div className="relative z-10 flex flex-col items-center text-center px-8 pb-24 animate-rise-fade">
          <p className="mb-3 font-display text-xs uppercase tracking-[0.5em]" style={{ color: isWin ? "#d4a24c" : "#a3343a" }}>
            {isWin ? "The beast is slain" : "The light goes out"}
          </p>
          <h1
            className={`font-display font-black tracking-[0.12em] mb-4 ${isWin ? "text-gilded" : ""}`}
            style={{
              fontSize: "clamp(3rem, 12vw, 7rem)",
              ...(isWin ? {} : { color: "#8f1d24", textShadow: "0 0 30px rgba(143,29,36,0.5), 0 4px 12px #000" }),
            }}
          >
            {isWin ? "VICTORY!" : "DEFEAT"}
          </h1>
          <div className="rune-divider mb-4 w-64" />
          <p className="text-xl italic text-parchment/90 max-w-md drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
            {isWin ? "The Schattenreich has been conquered!" : "All heroes have fallen..."}
          </p>
        </div>
      </div>
    );
  }

  if (!joined) {
    return (
      <div className="relative flex min-h-screen flex-col flex-1 items-center justify-center overflow-hidden bg-ink text-parchment p-6">
        <FantasyVista dim={0.4} />
        <div className="panel-ornate relative z-10 w-full max-w-sm px-7 py-8 text-center animate-fade-up">
          <p className="font-display text-[0.6rem] uppercase tracking-[0.4em] text-gold/70">A summons from the Schattenreich</p>
          <h1 className="mt-2 font-display text-3xl font-bold text-gilded">Join Game</h1>
          <div className="mx-auto mt-4 mb-6 inline-flex items-center gap-2 rounded-md border border-gold/30 bg-black/50 px-3 py-1.5">
            <IconGlyph name="key" className="h-4 w-4 text-gold" />
            <span className="font-display text-[0.6rem] uppercase tracking-[0.2em] text-parchment-dim">Room</span>
            <span className="font-display text-lg font-bold tracking-[0.3em] text-gold-bright">{roomid}</span>
          </div>
          <input
            type="text" placeholder="Your username" value={username}
            onChange={(e) => setUsername(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleJoin()}
            className="input-rune mb-4"
            maxLength={20}
          />
          {error && <p className="mb-4 rounded-md border border-blood/40 bg-blood/10 px-3 py-2 text-sm text-[#ff9a9a] animate-shake">{error}</p>}
          <button onClick={handleJoin} className="btn-rune w-full px-6 py-3.5 font-bold">
            <IconGlyph name="door" className="h-5 w-5" /> Enter Game
          </button>
          <p className="mt-4 flex items-center justify-center gap-2 text-xs text-parchment-dim/70">
            <span className={`h-2 w-2 rounded-full ${connected ? "bg-verdant shadow-[0_0_6px_#5ee08a]" : "bg-ember animate-glow-pulse"}`} />
            {connected ? "Connected to server" : "Connecting..."}
          </p>
        </div>
      </div>
    );
  }

  if (joined && !gameState) {
    return (
      <div className="relative flex min-h-screen flex-col flex-1 items-center justify-center overflow-hidden bg-ink text-parchment p-8">
        <FantasyVista dim={0.55} />
        <div className="relative z-10 flex flex-col items-center text-center animate-fade-up">
          <Astrolabe size={130} className="mb-8" />
          <h1 className="mb-3 font-display text-3xl font-bold text-gilded sm:text-4xl">Setting Up the World</h1>
          <p className="max-w-md text-center text-lg italic text-parchment-dim">The ancient forces of Schattenreich are stirring...</p>
          <p className="mt-3 flex items-center gap-2 text-sm text-parchment-dim/70">
            <span className={`h-2 w-2 rounded-full ${connected ? "bg-verdant shadow-[0_0_6px_#5ee08a]" : "bg-ember animate-glow-pulse"}`} />
            {connected ? "Connected" : "Connecting to server..."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-screen bg-ink text-parchment font-sans overflow-hidden">
      <Toaster position="top-right" containerStyle={{ top: 16, right: 76 }} toastOptions={{ duration: 3000, style: toastStyle }} />

      {needRoll && !localMode && gameState?.room.status === "waiting" && (
        <DiceRoller result={startRoll} regionName={startRegionName} onRoll={handleRollStart} />
      )}
      {localMode && localRoll && (
        <DiceRoller key={localRoll.playerId} playerName={localRoll.name} result={localRoll.result} regionName={localRoll.regionName} onRoll={handleRollStart} />
      )}

      {showRulebook && <Rulebook onClose={() => setShowRulebook(false)} />}

      <div ref={containerRef} className="absolute inset-0">
        {!showBattleScene && (
          <canvas
            ref={canvasRef} width={canvasSize.w} height={canvasSize.h}
            onClick={handleCanvasClick} onMouseMove={handleCanvasMouseMove}
            onMouseLeave={() => setHoveredRegion(null)}
            className="absolute inset-0 w-full h-full"
          />
        )}
        {showBattleScene && gameState && (
          <div className="absolute inset-0 overflow-y-auto">
            <BattleScene
              heroes={gameState.players} bossHp={bossHp} bossMaxHp={bossMaxHp}
              phase={bossBattlePhase === "idle" ? "voting" : bossBattlePhase}
              attackOrder={bossBattleAttackOrder} currentAttacker={currentBattleAttacker}
              votes={bossBattleVotes} battleLog={bossBattleLog}
              currentPlayerId={currentPlayer?.id ?? null} currentPlayerRole={currentPlayer?.role ?? null}
              currentPlayerInventory={(currentPlayer?.inventory as any) ?? []}
              usedBattleItems={currentPlayer?.id ? (usedBattleItems[currentPlayer.id] ?? []) : []}
              abilityCooldown={currentPlayer ? (abilityCooldowns[`${currentPlayer.id}:${getAbilityIdForRole(currentPlayer.role)}`] ?? 0) : 0}
              canUseAbility={bossBattlePhase === "hero_turn" && currentBattleAttacker === currentPlayer?.id}
              canReviveAlly={bossBattlePhase === "hero_turn" && currentBattleAttacker === currentPlayer?.id && currentPlayer?.role === "HEALER"}
              battleRound={battleRound} teamBuffActive={teamBuffActive}
              onAttack={() => emit("boss-battle:action" as any, { action: "attack" })}
              onDefend={() => emit("boss-battle:action" as any, { action: "defend" })}
              onUseAbility={(targetId, choice) => emit("boss-battle:action" as any, { action: "ability", abilityTargetId: targetId, shadowVeilChoice: choice })}
              onUseItem={(itemId, choice) => emit("boss-battle:action" as any, { action: "item", itemId, mysticPotionChoice: choice })}
              onReviveAlly={(deadPlayerId) => emit("boss-battle:healer-revive" as any, { target_id: deadPlayerId })}
              onInitiate={() => emit("boss-battle:initiate" as any)}
              onAccept={() => emit("boss-battle:accept" as any)}
              onClose={() => { setShowBattleScene(false); setBossBattlePhase("idle"); setBossBattleLog([]); setBattleRound(1); setTeamBuffActive(false); setAbilityCooldowns({}); }}
              disabled={narrating || bossBattlePhase === "boss_turn" || bossBattlePhase === "finished"}
            />
          </div>
        )}
        {cloudsMounted && <CloudOverlay revealed={introPhase === "done"} title="Welcome, Adventurers" text={introPhase === "playing" ? introText ?? undefined : undefined} />}
      </div>

      {narratives.length > 0 && (
        <NarrationBar text={narratives[narratives.length - 1].text} narrating={narrating} />
      )}

      {gameState?.room.status === "playing" && currentTurnPlayerId && turnPlayerName && !showBattleScene && (
        <TurnBanner
          name={turnPlayerName}
          role={gameState.players.find((p) => p.id === currentTurnPlayerId)?.role ?? null}
          isMyTurn={isMyTurn}
          localMode={localMode}
        />
      )}

      {/* Panel toggle — rides the edge of the side panel */}
      <div
        className="absolute top-4 z-20 transition-[left] duration-300"
        style={{
          left: showOverlay ? "calc(min(20rem, 100vw - 5rem) + 1.5rem)" : "1rem",
          display: showBattleScene ? "none" : undefined,
        }}
      >
        <MedallionButton
          icon={showOverlay ? "chevronLeft" : "menu"}
          label={showOverlay ? "Hide panel" : "Show panel"}
          onClick={() => setShowOverlay((v) => !v)}
        />
      </div>

      {/* Top-right medallions */}
      <div className="absolute right-4 top-4 z-20 flex flex-col gap-3">
        <MedallionButton icon="book" label="Open rulebook" tipSide="left" onClick={() => setShowRulebook(true)} />
        <MedallionButton
          icon={voiceEnabled ? "speaker" : "speakerOff"}
          label={voiceEnabled ? "Mute narrator" : "Enable narrator"}
          tipSide="left"
          active={voiceEnabled}
          onClick={handleToggleNarrator}
        />
      </div>

      {showOverlay && !showBattleScene && (
        <div
          data-map-occluder
          className="absolute top-4 left-4 z-10 flex flex-col overflow-hidden rounded-2xl animate-fade-up"
          style={{
            width: "min(20rem, calc(100vw - 5rem))",
            maxHeight: "calc(100vh - 2rem)",
            animationDuration: "0.3s",
            background: "linear-gradient(180deg, rgba(8,6,12,0.94), rgba(3,2,5,0.96))",
            boxShadow: "0 0 0 1px rgba(212,162,76,0.35), 0 0 0 4px rgba(3,2,5,0.85), 0 0 0 5px rgba(212,162,76,0.12), 0 24px 60px -16px rgba(0,0,0,0.95)",
            backdropFilter: "blur(10px)",
          }}
        >
          <div className="flex items-center justify-center gap-2 border-b border-gold/15 px-4 py-2.5">
            <span className="h-px w-6 bg-gradient-to-r from-transparent to-gold/50" />
            <span className="font-display text-[0.7rem] font-semibold uppercase tracking-[0.35em] text-gold/90">Schattenreich</span>
            <span className="h-px w-6 bg-gradient-to-l from-transparent to-gold/50" />
          </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-3">
          {currentPlayer && !localMode && <HeroCard player={currentPlayer} />}

          {currentRegion && <RegionCard region={currentRegion} />}

          {gameState?.room.status === "waiting" && (
            <LobbyCard
              roomCode={gameState.room.room_code}
              players={gameState.players}
              localMode={localMode}
              allRolled={allRolled}
              onStart={handleStartGame}
            />
          )}

          {gameState?.room.status === "playing" && currentPlayer && currentPlayer.hp > 0 && !showBattleScene && (
            <HudCard
              title="Actions"
              icon="swords"
              right={
                localMode ? (
                  <span className="truncate font-display text-[0.62rem] text-gold-bright">
                    {currentPlayer.username}
                    <span className="text-parchment-dim/70"> · {currentPlayer.hp} HP · {currentPlayer.ap} AP</span>
                  </span>
                ) : currentTurnPlayerId ? (
                  <span className={`font-display text-[0.62rem] uppercase tracking-[0.1em] ${isMyTurn ? "text-verdant" : "text-ember"}`}>
                    {isMyTurn ? "Your turn" : `Waiting for ${turnPlayerName ?? "…"}`}
                  </span>
                ) : null
              }
            >
              {!isMyTurn && (
                <p className="mb-2.5 flex items-center gap-2 rounded-md border border-gold/10 bg-black/30 px-2.5 py-1.5 text-sm italic text-parchment-dim">
                  <IconGlyph name="hourglass" className="h-3.5 w-3.5 shrink-0 text-gold/70" />
                  It&rsquo;s {turnPlayerName ?? "another hero"}&rsquo;s turn — sit tight.
                </p>
              )}
              <div className="space-y-2">
                {canAttackBoss && bossBattlePhase === "idle" && (
                  <RuneButton
                    tone="blood"
                    icon="skull"
                    size="md"
                    className="w-full"
                    onClick={() => { setLocalBattleVoting(true); setLocalBattleVotingIdx(0); setLocalBattleVotingResult("pending"); emit("boss-battle:initiate" as any); }}
                    disabled={!isMyTurn}
                  >
                    Initiate Final Battle
                  </RuneButton>
                )}
                {currentRegionActions.map((action) => (
                  <RuneButton
                    key={action.id}
                    tone={action.category === "get_information" ? "arcane" : "verdant"}
                    icon={action.category === "get_information" ? "eye" : "leaf"}
                    cost={1}
                    className="w-full !justify-start"
                    onClick={() => handleRegionAction(action.id)}
                    disabled={!isMyTurn}
                  >
                    {action.label}
                  </RuneButton>
                ))}
                {currentPlayer && currentPlayer.quest_states && (() => {
                  const regionId = currentPlayer.region_id;
                  if (!regionId) return null;
                  const allQuests = gameState.quests ?? [];
                  for (const state of currentPlayer.quest_states) {
                    if (state.status !== "accepted" || state.stage !== 1) continue;
                    const quest = allQuests.find((q: QuestInstance) => q.id === state.quest_id);
                    if (!quest || quest.clue_region_id !== regionId) continue;
                    const infoAction = currentRegionActions.find((a) => a.category === "get_information");
                    if (!infoAction) return null;
                    return (
                      <RuneButton
                        key={`quest-${quest.id}`}
                        tone="ember"
                        icon="scroll"
                        cost={1}
                        className="w-full !justify-start"
                        onClick={() => handleRegionAction(infoAction.id)}
                        disabled={!isMyTurn}
                      >
                        Search for {quest.title}
                      </RuneButton>
                    );
                  }
                  return null;
                })()}
                {oldLadyPrompt && (
                  <RuneButton tone="ember" icon="quill" className="w-full !justify-start" onClick={handleOldLadySpeak} disabled={!isMyTurn}>
                    Speak to Old Lady
                  </RuneButton>
                )}
                {(canAttackBoss || (currentPlayer?.region_id && currentPlayer.region_id === bossRegionId)) && bossBattlePhase === "idle" && (
                  <div className="flex gap-2">
                    <RuneButton tone="blood" icon="sword" className="flex-1" onClick={handleAttack} disabled={!isMyTurn || !canAttackBoss}>
                      Attack Boss
                    </RuneButton>
                    <RuneButton tone="frost" icon="shield" className="flex-1" onClick={handleDefend} disabled={!isMyTurn || !canAttackBoss}>
                      Defend
                    </RuneButton>
                  </div>
                )}
                <div className="rune-divider !my-3" />
                <RuneButton tone="gold" icon="hourglass" className="w-full" onClick={handleEndTurn} disabled={!isMyTurn}>
                  End Turn
                </RuneButton>
              </div>
            </HudCard>
          )}

          {gameState?.room.status === "playing" && currentPlayer && currentPlayer.hp > 0 && !showBattleScene && travelLog.length > 0 && (
            <TravelJournal entries={travelLog} onOpen={() => setShowChronicle(true)} />
          )}

          {gameState && (
            <PartyList
              players={gameState.players}
              localMode={localMode}
              activePlayerId={activePlayerId}
              showConnection={gameState.room.status === "waiting" && !localMode}
            />
          )}

          {currentPlayer && gameState && (gameState.quests?.length ?? 0) > 0 && (
            <RuneButton tone="ember" icon="scroll" className="w-full" onClick={() => setShowQuestLog(true)}>
              Quest Log
            </RuneButton>
          )}

          {gameState?.room.status === "playing" && currentPlayer && currentPlayer.hp > 0 && (
            <button
              onClick={handleSurrender}
              className="flex w-full items-center justify-center gap-2 rounded-lg py-2 font-display text-[0.65rem] uppercase tracking-[0.16em] text-[#b3555a] transition-colors hover:bg-blood/10 hover:text-[#ff8a8a]"
            >
              <IconGlyph name="flag" className="h-3.5 w-3.5" /> Surrender
            </button>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-blood/50 bg-blood/10 p-3 text-sm text-[#ff9a9a]">
              <IconGlyph name="skull" className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{error}</p>
            </div>
          )}
        </div>
        </div>
      )}

      {gameState?.room.status === "playing" && currentPlayer && !showBattleScene && (
        <ActionBar
          player={currentPlayer} players={gameState.players} disabled={narrating || !isMyTurn}
          onUseAbility={handleUseAbility} onUseItem={(itemId) => handleUseItem(itemId)}
          scoutItems={scoutItems}
          onScoutReveal={(itemId) => { emit("use-ability" as any, { ability: "scout-reveal", choice: itemId }); setScoutItems(null); }}
          onScoutCancel={() => setScoutItems(null)}
          teleportActive={teleportActive} onTeleportToggle={(active) => setTeleportActive(active)}
        />
      )}

      {questOffer && gameState && currentPlayer && (
        <QuestOfferModal questOffer={questOffer} gameState={gameState} currentPlayer={currentPlayer}
          localMode={localMode} questRespondedPlayers={questRespondedPlayers} questAccepted={questAccepted} emit={emit} />
      )}
      <DialogueHost gameState={gameState} currentPlayer={currentPlayer} localMode={localMode}
        onOldLadySpeak={handleOldLadySpeak} paused={!!questOffer} />

      {showQuestLog && currentPlayer && gameState && (
        <QuestLogModal currentPlayer={currentPlayer} gameState={gameState} onClose={() => setShowQuestLog(false)} />
      )}

      {useItemChoice === "mystic_potion" && (
        <MysticPotionModal onChoose={handleMysticPotionChoice} onClose={() => setUseItemChoice(null)} />
      )}

      {surveyOpen && <SurveyModal emit={emit} onClose={() => setSurveyOpen(false)} />}

      {divineState && <DivineModal divineState={divineState} emit={emit} onClose={() => setDivineState(null)} />}

      {showSurrenderModal && currentPlayer && (
        <SurrenderModal currentPlayer={currentPlayer} onConfirm={confirmSurrender} onCancel={() => setShowSurrenderModal(false)} />
      )}

      {localBattleVoting && gameState && (
        <BattleVotingModal
          gameState={gameState} localMode={localMode} localBattleVotingIdx={localBattleVotingIdx}
          bossBattleVotes={bossBattleVotes} currentPlayer={currentPlayer} emit={emit}
          onAcceptLocal={handleAcceptLocal} onDeclineLocal={handleDeclineLocal}
        />
      )}

      {showChronicle && (
        <TravelChronicleModal entries={travelLog} onClose={() => setShowChronicle(false)} />
      )}
    </div>
  );
}
