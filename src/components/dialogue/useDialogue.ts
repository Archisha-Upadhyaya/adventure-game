"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import type { RoleId } from "@/types/game";
import type { Expression } from "@/data/npc-dialogues";
import { playBlip, prefersReducedMotion } from "./blip";

export type Speaker = "npc" | "hero" | "narrator";

export interface HeroInfo {
  name: string;
  role: RoleId | null;
}

export interface QueuedLine {
  speaker: Speaker;
  text: string;
  expr?: Expression;
  hero?: HeroInfo;
  /** Show immediately instead of typing (hero replies default to instant). */
  instant?: boolean;
}

export interface ChatMessage extends QueuedLine {
  id: number;
}

interface State {
  messages: ChatMessage[];
  queue: QueuedLine[];
  typingId: number | null;
  typed: number;
  /** A line finished and more are queued: wait for the player to advance. */
  waiting: boolean;
  /** The revealed line auto-advances (hero replies). */
  auto: boolean;
  thinking: boolean;
  nextId: number;
}

type Action =
  | { type: "push"; lines: QueuedLine[]; reduced: boolean }
  | { type: "tick"; reduced: boolean }
  | { type: "advance"; reduced: boolean }
  | { type: "thinking"; value: boolean };

const initial: State = {
  messages: [],
  queue: [],
  typingId: null,
  typed: 0,
  waiting: false,
  auto: false,
  thinking: false,
  nextId: 1,
};

function reveal(state: State, reduced: boolean): State {
  if (state.queue.length === 0) return { ...state, waiting: false, auto: false };
  const [line, ...rest] = state.queue;
  const msg: ChatMessage = { ...line, id: state.nextId };
  const instant = line.instant ?? (line.speaker === "hero" || reduced);
  const base = { ...state, messages: [...state.messages, msg], queue: rest, nextId: state.nextId + 1 };
  if (instant || line.text.length === 0) {
    return { ...base, typingId: null, typed: line.text.length, waiting: rest.length > 0, auto: line.speaker === "hero" };
  }
  return { ...base, typingId: msg.id, typed: 0, waiting: false, auto: false };
}

function complete(state: State): State {
  const last = state.messages[state.messages.length - 1];
  return { ...state, typingId: null, typed: last ? last.text.length : 0, waiting: state.queue.length > 0, auto: false };
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "push": {
      const next = { ...state, queue: [...state.queue, ...action.lines] };
      if (state.typingId === null && !state.waiting) return reveal(next, action.reduced);
      return next;
    }
    case "tick": {
      if (state.typingId === null) return state;
      const last = state.messages[state.messages.length - 1];
      const typed = state.typed + 1;
      if (!last || typed >= last.text.length) return complete(state);
      return { ...state, typed };
    }
    case "advance": {
      if (state.typingId !== null) return complete(state);
      if (state.waiting) return reveal(state, action.reduced);
      return state;
    }
    case "thinking":
      return { ...state, thinking: action.value };
  }
}

const CHAR_MS = 24;

export interface DialogueController {
  messages: ChatMessage[];
  typingId: number | null;
  typed: number;
  waiting: boolean;
  thinking: boolean;
  /** Nothing typing, nothing queued, not waiting on AI: choices can show. */
  idle: boolean;
  /** The NPC portrait should animate its mouth. */
  talking: boolean;
  /** Expression of the NPC's most recent line. */
  expression: Expression;
  lastSpeaker: Speaker | null;
  push: (lines: QueuedLine[]) => void;
  advance: () => void;
  setThinking: (v: boolean) => void;
}

export function useDialogue(opts: { pitch?: number } = {}): DialogueController {
  const [state, dispatch] = useReducer(reducer, initial);
  const reducedRef = useRef(false);
  const pitchRef = useRef(opts.pitch ?? 320);

  useEffect(() => {
    pitchRef.current = opts.pitch ?? 320;
  }, [opts.pitch]);

  useEffect(() => {
    reducedRef.current = prefersReducedMotion();
  }, []);

  // Typewriter: one character per tick, with pauses after punctuation.
  useEffect(() => {
    if (state.typingId === null) return;
    const msg = state.messages[state.messages.length - 1];
    if (!msg) return;
    const prev = state.typed > 0 ? msg.text[state.typed - 1] : "";
    if (msg.speaker === "npc" && state.typed % 2 === 1 && prev && /\S/.test(prev)) playBlip(pitchRef.current);
    const delay = /[.!?…]/.test(prev) ? 220 : /[,;:—]/.test(prev) ? 110 : CHAR_MS;
    const t = setTimeout(() => dispatch({ type: "tick", reduced: reducedRef.current }), delay);
    return () => clearTimeout(t);
  }, [state.typingId, state.typed, state.messages]);

  // Hero replies flow straight into the NPC's answer.
  useEffect(() => {
    if (!state.waiting || !state.auto) return;
    const t = setTimeout(() => dispatch({ type: "advance", reduced: reducedRef.current }), 520);
    return () => clearTimeout(t);
  }, [state.waiting, state.auto, state.nextId]);

  const push = useCallback((lines: QueuedLine[]) => {
    if (lines.length) dispatch({ type: "push", lines, reduced: reducedRef.current });
  }, []);
  const advance = useCallback(() => dispatch({ type: "advance", reduced: reducedRef.current }), []);
  const setThinking = useCallback((value: boolean) => dispatch({ type: "thinking", value }), []);

  return useMemo(() => {
    const current = state.messages[state.messages.length - 1];
    let expression: Expression = "neutral";
    for (let i = state.messages.length - 1; i >= 0; i--) {
      const m = state.messages[i];
      if (m.speaker === "npc") {
        expression = m.expr ?? "neutral";
        break;
      }
    }
    return {
      messages: state.messages,
      typingId: state.typingId,
      typed: state.typed,
      waiting: state.waiting,
      thinking: state.thinking,
      idle: state.typingId === null && !state.waiting && state.queue.length === 0 && !state.thinking,
      talking: state.typingId !== null && current?.speaker === "npc",
      expression,
      lastSpeaker: current?.speaker ?? null,
      push,
      advance,
      setThinking,
    };
  }, [state, push, advance, setThinking]);
}
