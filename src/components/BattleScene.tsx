"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Player, RoleId } from "@/types/game";
import { MAX_HP } from "@/types/game";
import type { BattleLogEntry } from "./battle/types";
import { BATTLE_CSS } from "./battle/styles";
import { ArenaBackground, type ArenaMood } from "./battle/ArenaBackground";
import { FxCanvas } from "./battle/FxCanvas";
import { BossActor, HeroActor, heroSlot } from "./battle/Actors";
import { BattleLogScroll, BossHpBar, Callout, Portrait, TurnRibbon } from "./battle/Hud";
import { ActionDock, Icons, type DockAction } from "./battle/ActionDock";
import { ItemPicker, MysticPotionDialog, RogueChoiceDialog, TargetPicker } from "./battle/Dialogs";
import { FinishedOverlay, VotingScreen } from "./battle/Cinematics";
import { useBattleDirector, useReducedMotion } from "./battle/useBattleDirector";
import { abilityInfo, BOSS_ID, roleColor, usableBattleItems } from "./battle/constants";

export type { BattleLogEntry } from "./battle/types";

interface BattleSceneProps {
  heroes: Player[];
  bossHp: number;
  bossMaxHp: number;
  phase: "voting" | "hero_turn" | "boss_turn" | "finished";
  attackOrder: string[];
  currentAttacker: string | null;
  votes: { votes: number; total: number };
  battleLog: BattleLogEntry[];
  currentPlayerId: string | null;
  currentPlayerRole: RoleId | null;
  currentPlayerInventory: string[];
  usedBattleItems: string[];
  abilityCooldown: number;
  canUseAbility: boolean;
  canReviveAlly: boolean;
  battleRound: number;
  teamBuffActive: boolean;
  onAttack: () => void;
  onDefend: () => void;
  onUseAbility: (targetId?: string, choice?: "untargetable" | "crit") => void;
  onUseItem: (itemId: string, choice?: "damage" | "max_hp" | "boss_roll") => void;
  onReviveAlly: (deadPlayerId: string) => void;
  onInitiate: () => void;
  onAccept: () => void;
  onClose: () => void;
  disabled: boolean;
}

const NO_STATUS: string[] = [];

export function BattleScene({
  heroes,
  bossHp,
  bossMaxHp,
  phase,
  attackOrder,
  currentAttacker,
  votes,
  battleLog,
  currentPlayerId,
  currentPlayerRole,
  currentPlayerInventory,
  usedBattleItems,
  abilityCooldown,
  canUseAbility,
  canReviveAlly: canRevive,
  battleRound,
  teamBuffActive,
  onAttack,
  onDefend,
  onUseAbility,
  onUseItem,
  onReviveAlly,
  // onInitiate is part of the public API but (as before) not surfaced in this view.
  onAccept,
  onClose,
  disabled,
}: BattleSceneProps) {
  const reducedMotion = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const { engine, actors, overrides, statuses, callout, bossState, lightningKey } = useBattleDirector(
    { heroes, bossHp, bossMaxHp, battleLog, phase },
    reducedMotion,
  );

  const [targetPickerMode, setTargetPickerMode] = useState<"heal" | "shield" | "revive" | null>(null);
  const [showRogueChoice, setShowRogueChoice] = useState(false);
  const [showItemPicker, setShowItemPicker] = useState(false);
  const [showMysticPotionChoice, setShowMysticPotionChoice] = useState(false);

  // ─── actor registry (positions for the FX layer) ─────────────────────
  const registerHeroBox = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) actors.heroes.set(id, el);
    else actors.heroes.delete(id);
  }, [actors]);
  const registerHeroAct = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) actors.heroActs.set(id, el);
    else actors.heroActs.delete(id);
  }, [actors]);
  const registerBossBox = useCallback((el: HTMLDivElement | null) => {
    actors.boss = el;
  }, [actors]);
  const registerBossAct = useCallback((el: HTMLDivElement | null) => {
    actors.bossAct = el;
  }, [actors]);
  const registerLayer = useCallback((el: HTMLDivElement | null) => {
    actors.layer = el;
  }, [actors]);

  // ─── derived state ───────────────────────────────────────────────────
  const shownBossHp = overrides[BOSS_ID] ?? bossHp;
  const bossRatio = Math.max(0, Math.min(1, shownBossHp / Math.max(1, bossMaxHp)));
  const enrage = bossRatio <= 0.25 ? 2 : bossRatio <= 0.5 ? 1 : 0;
  const victory = phase === "finished" && bossHp <= 0;
  const defeat = phase === "finished" && bossHp > 0;
  const mood: ArenaMood = phase === "voting" ? "voting" : victory && bossState === "dead" ? "victory" : defeat ? "defeat" : "battle";
  const hpOf = useCallback((h: Player) => overrides[h.id] ?? h.hp, [overrides]);

  const myTurn = phase === "hero_turn" && currentAttacker === currentPlayerId;
  const ability = currentPlayerRole ? abilityInfo[currentPlayerRole] : null;
  const deadHeroes = heroes.filter((h) => h.hp <= 0);
  const usableItems = usableBattleItems(currentPlayerInventory, currentPlayerRole, usedBattleItems);
  const attackerName = heroes.find((h) => h.id === currentAttacker)?.username ?? "...";
  const attacker = heroes.find((h) => h.id === currentAttacker);
  const dialogOpen = targetPickerMode !== null || showRogueChoice || showItemPicker || showMysticPotionChoice;

  // ─── handlers (same behaviour as before) ─────────────────────────────
  const handleAbilityClick = useCallback(() => {
    if (!currentPlayerRole) return;
    if (currentPlayerRole === "ROGUE") {
      setShowRogueChoice(true);
      return;
    }
    if (currentPlayerRole === "HEALER") {
      // Greater Heal always targets a living ally; reviving has its own button.
      setTargetPickerMode("heal");
      return;
    }
    if (currentPlayerRole === "NAVIGATOR") {
      setTargetPickerMode("shield");
      return;
    }
    // Warrior, Mage, Hunter: no target needed
    onUseAbility();
  }, [currentPlayerRole, onUseAbility]);

  function handleRogueChoice(choice: "untargetable" | "crit") {
    setShowRogueChoice(false);
    onUseAbility(undefined, choice);
  }

  function handleTargetSelect(targetId: string) {
    const mode = targetPickerMode;
    setTargetPickerMode(null);
    if (mode === "revive") onReviveAlly(targetId);
    else onUseAbility(targetId);
  }

  function handleItemClick(itemId: string) {
    setShowItemPicker(false);
    if (itemId === "mystic_potion") {
      setShowMysticPotionChoice(true);
      return;
    }
    onUseItem(itemId);
  }

  const targetPickerTitle =
    targetPickerMode === "heal" ? "Select ally to heal (20 HP)"
      : targetPickerMode === "shield" ? "Select ally to protect (50% dmg reduction)"
        : targetPickerMode === "revive" ? "Select ally to revive (20 HP)"
          : "Select target";
  const targetPickerOptions =
    targetPickerMode === "revive" ? heroes.filter((h) => h.hp <= 0) : heroes.filter((h) => h.hp > 0 && h.id !== currentPlayerId);

  // ─── action dock ─────────────────────────────────────────────────────
  const actions: DockAction[] = useMemo(() => {
    const list: DockAction[] = [
      { id: "attack", label: "Attack", hotkey: "1", accent: "#ef4444", icon: Icons.attack, disabled, onClick: onAttack },
      { id: "defend", label: "Defend", hotkey: "2", accent: "#7dd3fc", icon: Icons.defend, disabled, onClick: onDefend },
    ];
    if (ability) {
      list.push({
        id: "ability",
        label: ability.name,
        sub: abilityCooldown > 0 ? `${abilityCooldown} round${abilityCooldown === 1 ? "" : "s"}` : ability.desc,
        hotkey: "3",
        accent: roleColor(currentPlayerRole),
        icon: Icons.ability,
        disabled: disabled || abilityCooldown > 0 || !canUseAbility,
        onClick: handleAbilityClick,
        cooldown: abilityCooldown,
        cooldownMax: Math.max(ability.cooldown, abilityCooldown),
        title: ability.desc,
      });
    }
    if (usableItems.length > 0) {
      list.push({ id: "items", label: "Items", sub: `${usableItems.length} ready`, hotkey: "4", accent: "#f59e0b", icon: Icons.items, disabled, onClick: () => setShowItemPicker(true) });
    }
    if (currentPlayerRole === "HEALER" && canRevive) {
      list.push({
        id: "revive",
        label: "Revive Ally",
        sub: deadHeroes.length ? `${deadHeroes.length} fallen` : "none fallen",
        hotkey: "5",
        accent: "#f3d27a",
        icon: Icons.revive,
        disabled: disabled || deadHeroes.length === 0,
        onClick: () => setTargetPickerMode("revive"),
      });
    }
    return list;
  }, [ability, abilityCooldown, canRevive, canUseAbility, currentPlayerRole, deadHeroes.length, disabled, handleAbilityClick, onAttack, onDefend, usableItems.length]);

  const stageClass = phase === "finished" ? (victory ? (bossState === "dead" ? "bt-victory-stage" : "") : "bt-defeat-stage") : "";

  return (
    <div className="bt-root relative h-full min-h-[600px] w-full overflow-hidden bg-[#020103] text-parchment" style={{ "--hero-base": "clamp(58px, 10.5vh, 120px)" } as CSSProperties}>
      <style>{BATTLE_CSS}</style>

      {/* ── stage (shaken by the FX engine) ── */}
      <div ref={stageRef} className={`absolute inset-x-0 top-0 will-change-transform ${stageClass}`} style={{ bottom: phase === "voting" ? 0 : "var(--hud-h)" }}>
        <ArenaBackground enrage={phase === "voting" ? 0 : enrage} mood={mood} lightningKey={lightningKey} reducedMotion={reducedMotion} />
        <div ref={registerLayer} className="absolute inset-0">
          {phase !== "voting" && (
            <>
              <BossActor ratio={bossRatio} charging={(statuses[BOSS_ID] ?? NO_STATUS).includes("charging")} state={bossState} registerBox={registerBossBox} registerAct={registerBossAct} />
              {heroes.map((h, i) => (
                <HeroActor
                  key={h.id}
                  hero={h}
                  hp={hpOf(h)}
                  maxHp={MAX_HP + (h.max_hp_bonus ?? 0)}
                  slot={heroSlot(i, heroes.length)}
                  index={i}
                  active={phase === "hero_turn" && h.id === currentAttacker}
                  isYou={h.id === currentPlayerId}
                  statuses={statuses[h.id] ?? NO_STATUS}
                  buff={teamBuffActive && phase !== "finished"}
                  registerBox={registerHeroBox}
                  registerAct={registerHeroAct}
                />
              ))}
            </>
          )}
        </div>
        <FxCanvas engine={engine} shakeTarget={stageRef} />
      </div>

      {/* ── top hud ── */}
      {phase !== "voting" && (
        <div className="pointer-events-none absolute inset-x-0 top-14 z-30 flex flex-col items-center gap-2 px-4 lg:top-3">
          <BossHpBar hp={shownBossHp} maxHp={bossMaxHp} />
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="font-display rounded-full border border-gold/30 bg-black/55 px-3 py-1 text-[10px] tracking-[0.25em] text-gold-bright">ROUND {battleRound}</span>
            <TurnRibbon heroes={heroes} order={attackOrder} current={phase === "hero_turn" ? currentAttacker : null} hpOf={hpOf} />
            {teamBuffActive && phase !== "finished" && (
              <span className="font-display animate-glow-pulse rounded-full border border-red-500/50 bg-red-950/60 px-3 py-1 text-[10px] tracking-[0.12em] text-red-200">
                Battle Cry · +2 team damage
              </span>
            )}
          </div>
          {phase === "hero_turn" && (
            <div key={`turn-${currentAttacker}`} className="bt-phase-banner font-display text-sm tracking-[0.18em] text-gold-bright drop-shadow-[0_0_8px_rgba(243,210,122,.6)]">
              {myTurn ? "YOUR TURN" : `${attackerName.toUpperCase()}'S TURN`}
            </div>
          )}
          {phase === "boss_turn" && (
            <div className="bt-phase-banner font-display text-sm tracking-[0.25em] text-red-400 drop-shadow-[0_0_10px_rgba(239,68,68,.8)]">THE WYRM STRIKES</div>
          )}
        </div>
      )}

      <Callout callout={callout} />

      {/* ── bottom hud ── */}
      {phase !== "voting" && (
        <div className="absolute inset-x-0 bottom-0 z-30 flex gap-4 border-t border-gold/40 bg-[linear-gradient(180deg,rgba(14,10,20,.96),rgba(4,3,6,.98))] px-4 py-3 shadow-[0_-12px_30px_-10px_#000]" style={{ height: "var(--hud-h)" }}>
          <div className="hidden w-[300px] shrink-0 py-1.5 md:block">
            <BattleLogScroll log={battleLog} />
          </div>
          <div className="flex min-w-0 flex-1 items-center justify-center">
            {phase === "hero_turn" && myTurn && <ActionDock actions={actions} keysEnabled={!dialogOpen} />}
            {phase === "hero_turn" && !myTurn && (
              <div className="flex items-center gap-3">
                {attacker && (
                  <div className="relative h-12 w-12 overflow-hidden rounded-full border-2 bg-[#0b0710]" style={{ borderColor: roleColor(attacker.role) }}>
                    <Portrait role={attacker.role} name={attacker.username} />
                  </div>
                )}
                <p className="text-base text-parchment-dim">
                  Waiting for <span className="font-display text-gold-bright">{attackerName}</span>
                  <span className="animate-glow-pulse">...</span>
                </p>
              </div>
            )}
            {phase === "boss_turn" && (
              <div className="flex flex-col items-center gap-1 text-center">
                <p className="font-display animate-glow-pulse text-sm tracking-[0.2em] text-red-400">THE WYRM IS ATTACKING</p>
                {battleLog.filter((e) => e.type === "boss").slice(-2).map((entry, i) => (
                  <p key={`${entry.timestamp}-${i}`} className="text-xs text-red-300/90">{entry.text}</p>
                ))}
              </div>
            )}
            {phase === "finished" && (
              <div className="flex items-center gap-4">
                <p className={`font-display text-sm tracking-[0.2em] ${victory ? "text-gold-bright" : "text-red-400"}`}>{victory ? "VICTORY" : "DEFEAT"}</p>
                <button type="button" onClick={onClose} className="btn-rune px-6 py-2.5 text-sm">
                  Continue
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── cinematics ── */}
      {phase === "voting" && <VotingScreen votes={votes} disabled={disabled} onAccept={onAccept} onLeave={onClose} />}
      {phase === "finished" && <FinishedOverlay victory={victory} revealed={bossState === "dead"} />}

      {/* ── dialogs ── */}
      {targetPickerMode && (
        <TargetPicker title={targetPickerTitle} targets={targetPickerOptions} onPick={handleTargetSelect} onCancel={() => setTargetPickerMode(null)} />
      )}
      {showRogueChoice && <RogueChoiceDialog onChoose={handleRogueChoice} onCancel={() => setShowRogueChoice(false)} />}
      {showItemPicker && <ItemPicker items={usableItems} onPick={handleItemClick} onCancel={() => setShowItemPicker(false)} />}
      {showMysticPotionChoice && (
        <MysticPotionDialog
          onChoose={(c) => {
            setShowMysticPotionChoice(false);
            onUseItem("mystic_potion", c);
          }}
          onCancel={() => setShowMysticPotionChoice(false)}
        />
      )}
    </div>
  );
}
