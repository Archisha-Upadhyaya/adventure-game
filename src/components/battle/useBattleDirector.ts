"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { FxEngine } from "./fx-engine";
import {
  BattleDirector,
  type ActorRegistry,
  type BossVisualState,
  type CalloutState,
  type DirectorProps,
} from "./director";

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

/**
 * Wires the imperative BattleDirector + FxEngine into React. Props are diffed in a
 * layout effect so HP "holds" apply before paint (bars drop on impact, not early).
 */
export function useBattleDirector(props: DirectorProps, reducedMotion: boolean) {
  const [engine] = useState(() => new FxEngine());
  const [actors] = useState<ActorRegistry>(() => ({ layer: null, boss: null, bossAct: null, heroes: new Map(), heroActs: new Map() }));
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const [statuses, setStatuses] = useState<Record<string, string[]>>({});
  const [callout, setCallout] = useState<CalloutState | null>(null);
  const [bossState, setBossState] = useState<BossVisualState>("alive");
  const [lightningKey, setLightningKey] = useState(0);
  const [director] = useState(
    () =>
      new BattleDirector(
        { setOverrides, setStatuses, setCallout, setBossState, bumpLightning: () => setLightningKey((k) => k + 1) },
        engine,
        actors,
      ),
  );

  useLayoutEffect(() => {
    director.reducedMotion = reducedMotion;
    engine.reducedMotion = reducedMotion;
  }, [director, engine, reducedMotion]);

  const { heroes, bossHp, bossMaxHp, battleLog, phase } = props;
  useLayoutEffect(() => {
    director.ingest({ heroes, bossHp, bossMaxHp, battleLog, phase });
  }, [director, heroes, bossHp, bossMaxHp, battleLog, phase]);

  useEffect(() => () => director.dispose(), [director]);

  return { engine, actors, overrides, statuses, callout, bossState, lightningKey };
}
