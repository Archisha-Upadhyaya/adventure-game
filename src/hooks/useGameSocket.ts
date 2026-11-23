"use client";

import { useEffect, useRef } from "react";
import toast from "react-hot-toast";
import type {
  Player, GameStateSnapshot, BossCombatResult, QuestInstance, QuestReward,
} from "@/types/game";
import { ITEMS } from "@/data/game-rules";
import { toastStyle, regionNameById } from "@/utils/map-drawing";
import type { BattleLogEntry } from "@/components/BattleScene";
import type { TravelLogEntry } from "@/app/[roomid]/page";
import { dispatchDialogue } from "@/components/dialogue/events";

type EmitFn = (event: any, ...args: any[]) => void;
type OnFn = (event: any, handler: (...args: any[]) => void) => () => void;

export interface GameSocketConfig {
  emit: EmitFn;
  on: OnFn;
  speak: (text: string) => void;
  stopAll: () => void;
  // Refs that socket callbacks read (to avoid stale closures)
  localRollRef: React.MutableRefObject<any>;
  localModeRef: React.MutableRefObject<boolean>;
  currentPlayerRef: React.MutableRefObject<Player | null>;
  usernameRef: React.MutableRefObject<string>;
  introPhaseRef: React.MutableRefObject<string>;
  voiceEnabledRef: React.MutableRefObject<boolean>;
  introSpokeRef: React.MutableRefObject<boolean>;
  toxicNarrativeRef: React.MutableRefObject<boolean>;
  healNarrativeRef: React.MutableRefObject<boolean>;
  currentPlayerIdRef: React.MutableRefObject<string | null>;
  // State setters
  setCurrentPlayer: React.Dispatch<React.SetStateAction<Player | null>>;
  setGameState: React.Dispatch<React.SetStateAction<GameStateSnapshot | null>>;
  setCombatResult: React.Dispatch<React.SetStateAction<BossCombatResult | null>>;
  setGameResult: React.Dispatch<React.SetStateAction<"WIN" | "LOSE" | null>>;
  setLocalMode: React.Dispatch<React.SetStateAction<boolean>>;
  setActivePlayerId: React.Dispatch<React.SetStateAction<string | null>>;
  setCurrentTurnPlayerId: React.Dispatch<React.SetStateAction<string | null>>;
  setNeedRoll: React.Dispatch<React.SetStateAction<boolean>>;
  setStartRoll: React.Dispatch<React.SetStateAction<number | null>>;
  setStartRegionName: React.Dispatch<React.SetStateAction<string | null>>;
  setLocalRoll: React.Dispatch<React.SetStateAction<{ playerId: string; name: string; result: number | null; regionName: string | null } | null>>;
  setIntroPhase: React.Dispatch<React.SetStateAction<"pending" | "playing" | "done">>;
  setIntroText: React.Dispatch<React.SetStateAction<string | null>>;
  setTreasureRegion: React.Dispatch<React.SetStateAction<string | null>>;
  setError: React.Dispatch<React.SetStateAction<string>>;
  setNarratives: React.Dispatch<React.SetStateAction<{ text: string; time: number }[]>>;
  setScoutItems: React.Dispatch<React.SetStateAction<{ item_id: string }[] | null>>;
  setDivineState: React.Dispatch<React.SetStateAction<{ step: "choose" } | { step: "guess"; kind: "boss" | "treasure"; hint: string } | null>>;
  setOldLadyPrompt: React.Dispatch<React.SetStateAction<string | null>>;
  setJoined: React.Dispatch<React.SetStateAction<boolean>>;
  // Boss battle setters (delegated)
  setBossBattlePhase: React.Dispatch<React.SetStateAction<"idle" | "voting" | "hero_turn" | "boss_turn" | "finished">>;
  setBossBattleVotes: React.Dispatch<React.SetStateAction<{ votes: number; total: number }>>;
  setBossBattleAttackOrder: React.Dispatch<React.SetStateAction<string[]>>;
  setCurrentBattleAttacker: React.Dispatch<React.SetStateAction<string | null>>;
  setBossHp: React.Dispatch<React.SetStateAction<number>>;
  setBossMaxHp: React.Dispatch<React.SetStateAction<number>>;
  setBattleRound: React.Dispatch<React.SetStateAction<number>>;
  setShowBattleScene: React.Dispatch<React.SetStateAction<boolean>>;
  setLocalBattleVoting: React.Dispatch<React.SetStateAction<boolean>>;
  setBossBattleLog: React.Dispatch<React.SetStateAction<BattleLogEntry[]>>;
  setTeamBuffActive: React.Dispatch<React.SetStateAction<boolean>>;
  setAbilityCooldowns: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setUsedBattleItems: React.Dispatch<React.SetStateAction<Record<string, string[]>>>;
  setTravelLog: React.Dispatch<React.SetStateAction<TravelLogEntry[]>>;
  // Quest setters
  setQuestOffer: React.Dispatch<React.SetStateAction<{ quest: QuestInstance; reward: QuestReward } | null>>;
  setQuestRespondedPlayers: React.Dispatch<React.SetStateAction<Set<string>>>;
  setQuestAccepted: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useGameSocket(cfg: GameSocketConfig) {
  const {
    on, speak, stopAll,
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
  } = cfg;

  // Buffered round data during boss 3-second highlight
  const pendingRoundRef = useRef<any>(null);
  const bossHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bossHighlightActiveRef = useRef(false);
  // player_id -> username, refreshed on every state sync so battle log lines
  // name the acting hero (not the local viewer) on every client.
  const playerNamesRef = useRef<Record<string, string>>({});
  const nameOf = (id: string | null | undefined, fallback: string) =>
    (id && playerNamesRef.current[id]) || fallback;

  // Travel log helper
  const addLog = (text: string, icon: string, color: string, eventType?: string, extra?: Record<string, any>) => {
    setTravelLog((prev) => {
      const newIdx = prev.length;
      const entry = { text, icon, color, narration: undefined };
      if (eventType) {
        narrateEvent(eventType, extra).then((narration) => {
          if (narration) {
            setTravelLog((curr) => curr.map((e, i) => i === newIdx ? { ...e, narration } : e));
          }
        });
      }
      return [...prev, entry];
    });
  };

  // Generate a narrated journal entry for an event
  const narrateEvent = async (eventType: string, extra: Record<string, any> = {}) => {
    try {
      const res = await fetch("/api/narrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_type: eventType,
          player_name: currentPlayerRef.current?.username,
          player_role: currentPlayerRef.current?.role,
          region_name: extra.region_name ?? regionNameById(currentPlayerRef.current?.region_id ?? ""),
          ...extra,
        }),
      });
      const data = await res.json();
      return data.narration as string;
    } catch {
      return "";
    }
  };
  // Track previous player positions for movement detection
  const prevPositionsRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const cleanups = [
      on("game:you" as any, (data: { player: Player }) => {
        setCurrentPlayer(data.player);
        if (!data.player.region_id) {
          setNeedRoll(true);
        } else {
          setNeedRoll(false);
        }
      }),
      on("game:local-control" as any, (data: { players: Player[]; active_player_id: string }) => {
        setLocalMode(true);
        setNeedRoll(false);
        setActivePlayerId(data.active_player_id);
        const active =
          data.players.find((p) => p.id === data.active_player_id) ?? data.players[0] ?? null;
        setCurrentPlayer(active);
      }),
      on("game:turn" as any, (data: { player_id: string }) => {
        setCurrentTurnPlayerId(data.player_id);
        if (localModeRef.current) {
          setActivePlayerId(data.player_id);
        }
      }),
      on("game:state", (state) => {
        playerNamesRef.current = Object.fromEntries((state.players as Player[]).map((p) => [p.id, p.username]));
        // Detect movement by comparing positions
        const myId = currentPlayerRef.current?.id;
        if (myId) {
          const me = state.players.find((p: Player) => p.id === myId);
          if (me?.region_id) {
            const prev = prevPositionsRef.current.get(myId);
            if (prev && prev !== me.region_id) {
              const regionName = regionNameById(me.region_id);
              addLog(`Moved to ${regionName}`, "🧭", "#93c5fd", "movement", { region_name: regionName });
            }
            prevPositionsRef.current.set(myId, me.region_id);
          }
        }
        setGameState(state);
        setCurrentPlayer((prev) => {
          if (!prev) return prev;
          const updated = state.players.find((p: Player) => p.id === prev.id);
          if (updated) {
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
        if (localRollRef.current && localRollRef.current.playerId === data.player_id) {
          setLocalRoll({
            playerId: data.player_id,
            name: localRollRef.current.name,
            result: data.roll,
            regionName: data.region_name,
          });
          setTimeout(() => setLocalRoll(null), 3200);
          return;
        }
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
        addLog("The adventure begins!", "🎲", "#fbbf24", "game_start", { boss_name: "the Dark Lord" });
        toast("The dice have been cast. The adventure begins!", {
          icon: "🎲",
          style: { ...toastStyle, color: "#fbbf24" },
          duration: 4000,
        });
        setIntroPhase((p) => (p === "done" ? p : "playing"));
        setTimeout(() => setIntroPhase("done"), 24000);
      }),
      on("game:intro" as any, (data: { text: string }) => {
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
        setShowBattleScene(true);
        setBossHp(result.boss_hp_remaining);
        if (result.damage_target === "boss") {
          addLog(`Dealt ${result.final_damage} damage to the boss!`, "⚔️", "#22c55e", "combat_hero", { damage: result.final_damage });
          toast(`Boss takes ${result.final_damage} damage!`, { icon: "⚔️", style: { ...toastStyle, color: "#22c55e" } });
        } else {
          addLog(`Boss hit you for ${result.final_damage}!`, "🛡️", "#ef4444", "combat_boss", { damage: result.final_damage });
          toast(`Boss hits you for ${result.final_damage}!`, { icon: "🛡️", style: { ...toastStyle, color: "#ef4444" } });
        }
        if (result.boss_defeated) {
          toast("THE BOSS HAS FALLEN!", { icon: "💀", style: { ...toastStyle, color: "#fbbf24" }, duration: 5000 });
          setTimeout(() => { setShowBattleScene(false); setCombatResult(null); }, 3000);
        }
      }),
      on("game:over", (data) => {
        setGameResult(data.winner);
        localStorage.removeItem("rejoin_token");
        localStorage.removeItem("travelLog");
        stopAll();
      }),
      on("game:error", (data) => {
        setError(data.message);
        toast.error(data.message, { style: { ...toastStyle, color: "#ef4444" } });
      }),
      on("game:boss-discovered" as any, () => {
        toast("A dark presence lurks nearby...", { icon: "💀", style: { ...toastStyle, color: "#ef4444", border: "1px solid #7f1d1d" }, duration: 5000 });
      }),
      on("game:boss-defeated" as any, () => {
        toast("The treasure's location is revealed!", { icon: "🗺️", style: { ...toastStyle, color: "#fbbf24" }, duration: 5000 });
      }),
      on("game:treasure-revealed" as any, (data: { region_id: string }) => {
        setTreasureRegion(data.region_id);
        toast(`Treasure lies in ${regionNameById(data.region_id)}!`, { icon: "🪙", style: { ...toastStyle, color: "#fbbf24" }, duration: 6000 });
      }),
      on("game:item-found", (data: any) => {
        const itemName = (ITEMS as any)[data.item_id]?.name || data.item_id;
        if (data.player_id === currentPlayerIdRef.current) {
          addLog(`Found ${itemName}!`, "✨", "#fbbf24", "item_found", { item_name: itemName });
        }
        toast(`Found ${itemName}!`, { icon: "✨", style: { ...toastStyle, color: "#fbbf24" } });
      }),
      on("game:item-lost", (data: any) => {
        const itemName = (ITEMS as any)[data.item_id]?.name || data.item_id;
        if (data.player_id === currentPlayerIdRef.current) {
          addLog(`Lost ${itemName}`, "💢", "#ef4444", "item_lost", { item_name: itemName });
        }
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
        // BUG FIX: toast() must NOT be inside setCurrentPlayer (causes setState-in-render)
        const prev = currentPlayerRef.current;
        if (prev && prev.id === data.player_id) {
          const diff = data.hp - prev.hp;
          if (diff < 0 && !toxicNarrativeRef.current) {
            toast(`${diff} HP`, { icon: "💔", style: { ...toastStyle, color: "#ef4444" }, duration: 3000 });
          } else if (diff > 0 && !healNarrativeRef.current) {
            toast(`+${diff} HP`, { icon: "💚", style: { ...toastStyle, color: "#22c55e" }, duration: 3000 });
          }
        }
        setCurrentPlayer((prev) => {
          if (!prev || prev.id !== data.player_id) return prev;
          return { ...prev, hp: data.hp };
        });
      }),
      on("game:ap-updated" as any, (data: { player_id: string; ap: number; max_ap: number }) => {
        // BUG FIX: toast() must NOT be inside setCurrentPlayer (causes setState-in-render)
        const prev = currentPlayerRef.current;
        if (prev && prev.id === data.player_id) {
          const diff = data.ap - prev.ap;
          if (diff > 0) {
            toast(`+${diff} AP`, { icon: "✨", style: { ...toastStyle, color: "#38bdf8" }, duration: 2500 });
          }
        }
        setCurrentPlayer((prev) => {
          if (!prev || prev.id !== data.player_id) return prev;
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
        addLog(`Quest offered: ${data.quest.title}`, "📜", "#fbbf24", "quest_offered", { quest_title: data.quest.title });
        // The offer now plays out as a dialogue (QuestOfferModal), so no toast.
      }),
      on("game:quest-updated" as any, (data: { player_id: string; state: any; message: string }) => {
        if (localModeRef.current) {
          const accepted = data.state?.status === "accepted";
          if (accepted) {
            setQuestAccepted(true);
            setTimeout(() => {
              setQuestOffer(null);
              setQuestRespondedPlayers(new Set());
              setQuestAccepted(false);
            }, 800);
          } else {
            setQuestRespondedPlayers((prev) => {
              const next = new Set(prev);
              next.add(data.player_id);
              return next;
            });
          }
        } else {
          setQuestOffer(null);
        }
        toast(data.message, { icon: "📜", style: { ...toastStyle, color: "#fbbf24" }, duration: 3000 });
      }),
      on("game:region-action" as any, (data: { player_id: string; message: string }) => {
        addLog(data.message, "🧭", "#93c5fd", "heal_narrative", { detail: data.message });
        // Quest clue / completion for a local hero becomes a dialogue beat (DialogueHost); otherwise toast.
        if (dispatchDialogue({ kind: "region-action", player_id: data.player_id, message: data.message })) return;
        toast(data.message, { icon: "🧭", style: { ...toastStyle, color: "#93c5fd" }, duration: 5000 });
      }),
      on("game:quest-completed" as any, (data: { player_id: string; quest_title: string; final_text: string; reward_label: string }) => {
        if (data.player_id === currentPlayerIdRef.current) {
          addLog(`Quest completed: ${data.quest_title} — ${data.reward_label}`, "🎉", "#fbbf24", "quest_completed", { quest_title: data.quest_title, detail: data.final_text });
        }
      }),
      on("game:old-lady" as any, (data: { player_id?: string; message: string }) => {
        setOldLadyPrompt(data.message);
        addLog(`Old Lady: "${data.message}"`, "🧓", "#fbbf24", "old_lady", { detail: data.message });
        if (dispatchDialogue({ kind: "old-lady", player_id: data.player_id, message: data.message })) return;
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
          setScoutItems(null);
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

      // ── Boss Battle Events ──────────────────────────────────────────────
      on("boss-battle:voting" as any, (data: { message: string }) => {
        setBossBattlePhase("voting");
        if (!localModeRef.current) {
          toast(data.message, { icon: "⚔️", style: { ...toastStyle, color: "#ef4444" }, duration: 6000 });
        }
      }),
      on("boss-battle:vote-update" as any, (data: { player_id: string; votes: number; total: number }) => {
        setBossBattleVotes({ votes: data.votes, total: data.total });
      }),
      on("boss-battle:start" as any, (data: { attackOrder: string[]; firstAttacker: string | null; bossHp: number; bossMaxHp: number; round: number }) => {
        setBossBattlePhase("hero_turn");
        setBossBattleAttackOrder(data.attackOrder);
        setCurrentBattleAttacker(data.firstAttacker);
        setBossHp(data.bossHp);
        setBossMaxHp(data.bossMaxHp);
        setBattleRound(data.round ?? 1);
        setShowBattleScene(true);
        setLocalBattleVoting(false);
        setUsedBattleItems({});
        setBossBattleLog([{ text: "The final battle begins!", type: "system", timestamp: Date.now() }]);
        addLog("The final battle begins!", "⚔️", "#ef4444", "battle_begin", {});
        if (localModeRef.current && data.firstAttacker) {
          setActivePlayerId(data.firstAttacker);
        }
        toast("The final battle begins!", { icon: "⚔️", style: { ...toastStyle, color: "#ef4444" }, duration: 5000 });
      }),
      on("boss-battle:hero-action" as any, (data: any) => {
        setBossHp(data.bossHpRemaining);
        if (data.abilityCooldowns) {
          setAbilityCooldowns(data.abilityCooldowns);
        }
        // Track used one-time battle items
        if (data.action === "item" && data.itemId && data.player_id) {
          setUsedBattleItems((prev) => {
            const existing = prev[data.player_id] ?? [];
            if (existing.includes(data.itemId)) return prev;
            return { ...prev, [data.player_id]: [...existing, data.itemId] };
          });
        }
        const pid = data.player_id;
        const name = nameOf(pid, currentPlayerRef.current?.username ?? "Hero");
        if (data.action === "attack") {
          addLog(`${name} dealt ${data.damage} damage to the boss`, "⚔️", "#ef4444", "battle_hero_attack", { damage: data.damage });
          setBossBattleLog((prev) => [...prev, { text: `${name} dealt ${data.damage} damage!`, type: "damage", sourceId: pid, amount: data.damage, timestamp: Date.now() }]);
        } else if (data.action === "defend") {
          setBossBattleLog((prev) => [...prev, { text: `${name} is defending!`, type: "ability", sourceId: pid, timestamp: Date.now() }]);
        } else if (data.action === "ability") {
          setBossBattleLog((prev) => [...prev, { text: data.message || `${name} used an ability!`, type: "ability", sourceId: pid, timestamp: Date.now() }]);
        } else if (data.action === "item") {
          setBossBattleLog((prev) => [...prev, { text: data.message || `${name} used an item!`, type: "item", sourceId: pid, timestamp: Date.now() }]);
        }
        if (data.targetPlayerId && data.targetPlayerHp !== undefined && data.action === "ability") {
          const targetName = nameOf(data.targetPlayerId, "Ally");
          setBossBattleLog((prev) => [...prev, { text: `${targetName} now has ${data.targetPlayerHp} HP`, type: "heal", sourceId: pid, targetId: data.targetPlayerId, amount: data.targetPlayerHp, timestamp: Date.now() }]);
        }
      }),
      on("boss-battle:next-hero" as any, (data: { nextAttacker: string }) => {
        setCurrentBattleAttacker(data.nextAttacker);
        if (localModeRef.current && data.nextAttacker) {
          setActivePlayerId(data.nextAttacker);
        }
      }),
      on("boss-battle:boss-action" as any, (data: any) => {
        setBossHp(data.bossHpAfter);
        addLog(`Boss used ${data.ability}!`, "💀", "#ef4444", "battle_boss_attack", { ability_name: data.ability, damage: data.damage });
        setBossBattleLog((prev) => [...prev, { text: `Boss used ${data.ability}! ${data.description}`, type: "boss", sourceId: null, timestamp: Date.now() }]);
        // Look up player names from game state for target-specific messages
        setGameState((gs) => {
          if (!gs) return gs;
          for (const t of data.targets) {
            const pname = gs.players.find((p) => p.id === t.playerId)?.username ?? "Hero";
            let text = "";
            if (t.untargetable) {
              text = `${pname} was untargetable!`;
            } else if (t.defended && t.shielded) {
              text = `${pname} defended + shielded! Took ${t.damage} damage.`;
            } else if (t.defended) {
              text = `${pname} defended! Took ${t.damage} damage.`;
            } else if (t.shielded) {
              text = `${pname} was protected! Took ${t.damage} damage.`;
            } else {
              text = `${pname} took ${t.damage} damage!`;
            }
            setBossBattleLog((prev) => [...prev, { text, type: "boss", sourceId: null, targetId: t.playerId, amount: t.damage, timestamp: Date.now() }]);
          }
          return gs;
        });
        // Boss highlight for 3 seconds, then advance to hero_turn
        // Phase stays as "boss_turn" so BattleScene shows the boss highlight
        bossHighlightActiveRef.current = true;
        if (bossHighlightTimerRef.current) clearTimeout(bossHighlightTimerRef.current);
        bossHighlightTimerRef.current = setTimeout(() => {
          bossHighlightActiveRef.current = false;
          setBossBattlePhase("hero_turn");
          // Apply buffered round data if any
          const round = pendingRoundRef.current;
          if (round) {
            pendingRoundRef.current = null;
            setBossBattleAttackOrder(round.attackOrder);
            setCurrentBattleAttacker(round.firstAttacker);
            setBossHp(round.bossHp);
            setBossMaxHp(round.bossMaxHp);
            setBattleRound(round.round);
            setTeamBuffActive(round.teamBuffActive);
            setBossBattleLog((prev) => [...prev, { text: `--- Round ${round.round} ---`, type: "system", timestamp: Date.now() }]);
            if (localModeRef.current && round.firstAttacker) {
              setActivePlayerId(round.firstAttacker);
            }
          }
        }, 3000);
      }),
      on("boss-battle:round" as any, (data: { attackOrder: string[]; firstAttacker: string | null; bossHp: number; bossMaxHp: number; round: number; teamBuffActive: boolean }) => {
        // If boss highlight is active, buffer this data for later
        if (bossHighlightActiveRef.current) {
          pendingRoundRef.current = data;
          return;
        }
        setBossBattleAttackOrder(data.attackOrder);
        setCurrentBattleAttacker(data.firstAttacker);
        setBossHp(data.bossHp);
        setBossMaxHp(data.bossMaxHp);
        setBattleRound(data.round);
        setTeamBuffActive(data.teamBuffActive);
        setBossBattleLog((prev) => [...prev, { text: `--- Round ${data.round} ---`, type: "system", timestamp: Date.now() }]);
        if (localModeRef.current && data.firstAttacker) {
          setActivePlayerId(data.firstAttacker);
        }
      }),
      on("boss-battle:victory" as any, () => {
        setBossBattlePhase("finished");
        setBossBattleLog((prev) => [...prev, { text: "THE BOSS HAS BEEN DEFEATED!", type: "system", timestamp: Date.now() }]);
        addLog("THE BOSS HAS BEEN DEFEATED!", "🎉", "#fbbf24", "battle_victory", {});
        localStorage.removeItem("travelLog");
        toast("THE BOSS HAS FALLEN!", { icon: "💀", style: { ...toastStyle, color: "#fbbf24" }, duration: 5000 });
        setTimeout(() => {
          setShowBattleScene(false);
          setBossBattlePhase("idle");
          setBossBattleLog([]);
        }, 7000); // long enough for the boss death sequence + victory banner
      }),
      on("boss-battle:defeat" as any, () => {
        setBossBattlePhase("finished");
        setBossBattleLog((prev) => [...prev, { text: "All heroes have fallen...", type: "system", timestamp: Date.now() }]);
        addLog("All heroes have fallen...", "💀", "#ef4444", "battle_defeat", {});
        localStorage.removeItem("travelLog");
      }),
      on("boss-battle:cancelled" as any, () => {
        setBossBattlePhase("idle");
        setShowBattleScene(false);
        setBossBattleLog([]);
        setLocalBattleVoting(false);
        toast("Boss battle cancelled.", { icon: "❌", style: { ...toastStyle, color: "#a1a1aa" } });
      }),
      on("boss-battle:compass-reveal" as any, (data: { player_id: string; nextAttack: string }) => {
        setBossBattleLog((prev) => [...prev, { text: `Compass reveals: Boss will use ${data.nextAttack}`, type: "item", sourceId: data.player_id, timestamp: Date.now() }]);
        toast(`${data.nextAttack}`, { icon: "🧭", style: { ...toastStyle, color: "#3b82f6" }, duration: 5000 });
      }),
    ];

    return () => {
      cleanups.forEach((fn) => fn());
      if (bossHighlightTimerRef.current) clearTimeout(bossHighlightTimerRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, speak, stopAll]);
}
