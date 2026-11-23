"use client";

import "./dialogue.css";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { PortraitKey } from "@/data/npc-dialogues";
import { NpcPortrait } from "./NpcPortrait";
import { HeroPortrait } from "./HeroPortrait";
import type { ChatMessage, DialogueController, HeroInfo } from "./useDialogue";
import { isBlipMuted, setBlipMuted, subscribeBlipMuted } from "./blip";
import { NPC_CHAT_MAX_INPUT } from "./npcChat";

export interface SceneChoice {
  id: string;
  label: string;
  tone?: "accept" | "decline" | "neutral";
  hint?: string;
  disabled?: boolean;
  onPick: () => void;
}

/** Who the "npc" side of the conversation is: a drawn NPC, or the hero's own inner voice. */
export type SceneSpeaker =
  | { kind: "npc"; portrait: PortraitKey; accent: string }
  | { kind: "hero"; role: string | null; accent?: string };

export interface DialogueSceneProps {
  speaker: SceneSpeaker;
  name: string;
  title: string;
  regionType?: string | null;
  ctl: DialogueController;
  /** Hero shown on the opposite side (lights up when the hero speaks). */
  hero?: HeroInfo | null;
  choices?: SceneChoice[];
  /** Extra content under the choices once the dialogue is idle. */
  footer?: ReactNode;
  /** Free-form "Ask…" box. */
  onAsk?: ((question: string) => void) | null;
  askPlaceholder?: string;
  /** Escape (when idle). Omit to make Escape only skip text. */
  onEscape?: () => void;
}

const REGION_MOOD: Record<string, { tint: string; tint2: string; mote: string }> = {
  frozen: { tint: "rgba(60,110,150,0.32)", tint2: "rgba(30,50,80,0.28)", mote: "#bfe6ff" },
  volcano: { tint: "rgba(150,40,10,0.42)", tint2: "rgba(60,10,5,0.32)", mote: "#ff7a2e" },
  mountains: { tint: "rgba(60,70,90,0.32)", tint2: "rgba(30,30,45,0.28)", mote: "#c9c3b4" },
  plateau: { tint: "rgba(110,80,30,0.32)", tint2: "rgba(50,35,15,0.28)", mote: "#e0b060" },
  shrine: { tint: "rgba(80,50,140,0.36)", tint2: "rgba(40,20,70,0.32)", mote: "#c8a2ff" },
  forest: { tint: "rgba(30,80,40,0.36)", tint2: "rgba(10,35,20,0.32)", mote: "#b8e07a" },
  village: { tint: "rgba(130,70,20,0.36)", tint2: "rgba(50,25,10,0.28)", mote: "#ffb347" },
  hilly: { tint: "rgba(60,80,40,0.32)", tint2: "rgba(25,35,20,0.28)", mote: "#d9cf9a" },
  swamp: { tint: "rgba(50,80,40,0.36)", tint2: "rgba(20,35,20,0.32)", mote: "#9fd46a" },
  desert: { tint: "rgba(130,90,40,0.34)", tint2: "rgba(60,40,15,0.28)", mote: "#f0c070" },
  beach: { tint: "rgba(30,80,100,0.34)", tint2: "rgba(15,35,50,0.28)", mote: "#9fe0e0" },
};
const DEFAULT_MOOD = { tint: "rgba(80,40,20,0.32)", tint2: "rgba(40,20,50,0.25)", mote: "#ff9a3c" };

const MOTES = Array.from({ length: 14 }, (_, i) => ({
  left: `${(i * 37 + 11) % 100}%`,
  dur: `${8 + ((i * 7) % 9)}s`,
  delay: `${-((i * 13) % 11)}s`,
  drift: `${((i * 29) % 60) - 30}px`,
}));

function Corner({ pos }: { pos: "tl" | "tr" | "bl" | "br" }) {
  const style: CSSProperties = {
    top: pos[0] === "t" ? -6 : undefined,
    bottom: pos[0] === "b" ? -6 : undefined,
    left: pos[1] === "l" ? -6 : undefined,
    right: pos[1] === "r" ? -6 : undefined,
    transform: `scale(${pos[1] === "r" ? -1 : 1}, ${pos[0] === "b" ? -1 : 1})`,
  };
  return (
    <svg className="dlg-corner" style={style} viewBox="0 0 24 24" aria-hidden>
      <path d="M2 22 L2 6 Q2 2 6 2 L22 2" stroke="currentColor" strokeWidth={2} fill="none" />
      <path d="M6 18 L6 9 Q6 6 9 6 L18 6" stroke="currentColor" strokeWidth={1} fill="none" opacity={0.7} />
      <circle cx={4} cy={4} r={2.4} fill="currentColor" />
    </svg>
  );
}

function SpeakerArt({ speaker, talking, expression, animated = true, small = false }: {
  speaker: SceneSpeaker;
  talking?: boolean;
  expression?: DialogueController["expression"];
  animated?: boolean;
  small?: boolean;
}) {
  if (speaker.kind === "npc") {
    return (
      <NpcPortrait
        portrait={speaker.portrait}
        expression={expression}
        talking={talking}
        animated={animated}
        crop={small ? "head" : "bust"}
        className="absolute inset-0 h-full w-full"
      />
    );
  }
  return (
    <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_30%,#2a1c10,#050306_70%)]">
      <HeroPortrait role={speaker.role} />
    </div>
  );
}

function Bubble({ m, visibleText, speaker, showCaret }: {
  m: ChatMessage;
  visibleText: string;
  speaker: SceneSpeaker;
  showCaret: boolean;
}) {
  if (m.speaker === "narrator") {
    return (
      <div className="dlg-bubble dlg-bubble-narrator text-[15px]">
        {visibleText}
        {showCaret && <span className="dlg-caret">▾</span>}
      </div>
    );
  }
  const isHero = m.speaker === "hero";
  return (
    <div className={`flex items-start gap-2 ${isHero ? "flex-row-reverse" : ""}`}>
      <div className="relative mt-0.5 h-8 w-8 shrink-0 overflow-hidden rounded-full border border-gold/50 bg-black shadow-[0_0_0_1px_#000]">
        {isHero ? (
          <HeroPortrait role={m.hero?.role ?? null} />
        ) : (
          <SpeakerArt speaker={speaker} animated={false} small />
        )}
      </div>
      <div className={`dlg-bubble max-w-[85%] text-[16px] ${isHero ? "dlg-bubble-hero" : "dlg-bubble-npc"}`}>
        {isHero && m.hero?.name && (
          <div className="font-display text-[10px] uppercase tracking-[0.18em] text-gold/80 mb-0.5">{m.hero.name}</div>
        )}
        <span className="whitespace-pre-wrap">{visibleText}</span>
        {showCaret && <span className="dlg-caret">▾</span>}
      </div>
    </div>
  );
}

function MuteToggle() {
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    setMuted(isBlipMuted());
    return subscribeBlipMuted(setMuted);
  }, []);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setBlipMuted(!muted);
      }}
      className="btn-ghost h-7 w-7 shrink-0 !rounded-md"
      aria-label={muted ? "Unmute voice blips" : "Mute voice blips"}
      title={muted ? "Unmute voice" : "Mute voice"}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" fillOpacity={0.2} />
        {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M17 8.5a5 5 0 010 7M19.5 6a8.5 8.5 0 010 12" />}
      </svg>
    </button>
  );
}

function AskBox({ onAsk, disabled, placeholder }: { onAsk: (q: string) => void; disabled: boolean; placeholder?: string }) {
  const [value, setValue] = useState("");
  const submit = () => {
    const q = value.trim();
    if (!q || disabled) return;
    onAsk(q.slice(0, NPC_CHAT_MAX_INPUT));
    setValue("");
  };
  return (
    <form
      className="mt-2 flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <input
        value={value}
        onChange={(e) => setValue(e.target.value.slice(0, NPC_CHAT_MAX_INPUT))}
        maxLength={NPC_CHAT_MAX_INPUT}
        placeholder={placeholder ?? "Ask something of your own…"}
        className="min-w-0 flex-1 rounded-md border border-gold/25 bg-black/50 px-3 py-1.5 text-[15px] text-parchment placeholder:text-parchment-dim/50 focus:border-gold/70 focus:outline-none"
        aria-label="Ask the character a question"
      />
      <button type="submit" disabled={disabled || !value.trim()} className="btn-ghost px-3 py-1.5 font-display text-xs uppercase tracking-wider">
        Ask
      </button>
    </form>
  );
}

export function DialogueScene({
  speaker,
  name,
  title,
  regionType,
  ctl,
  hero,
  choices = [],
  footer,
  onAsk,
  askPlaceholder,
  onEscape,
}: DialogueSceneProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const mood = (regionType && REGION_MOOD[regionType]) || DEFAULT_MOOD;
  const accent = speaker.accent ?? "#d4a24c";
  const visibleChoices = ctl.idle ? choices : [];

  // Latest values for the (once-registered) key handler.
  const live = useRef({ ctl, visibleChoices, onEscape });
  useEffect(() => {
    live.current = { ctl, visibleChoices, onEscape };
  });

  // Focus the panel so Space/Enter don't hit whatever page button had focus.
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      if (prev && document.contains(prev)) prev.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { ctl: c, visibleChoices: vc, onEscape: esc } = live.current;
      const target = e.target as HTMLElement | null;
      const inScene = !!(target && rootRef.current?.contains(target));
      const isField = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (isField && inScene) {
        if (e.key === "Escape") target.blur();
        return;
      }
      if (e.key === " " || e.key === "Enter") {
        if (inScene && target?.tagName === "BUTTON" && c.idle) return; // native button activation
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        if (!c.idle) c.advance();
        else if (vc.length === 1 && !vc[0].disabled) vc[0].onPick();
        return;
      }
      if (/^[1-9]$/.test(e.key)) {
        if (!c.idle) return;
        const ch = vc[Number(e.key) - 1];
        if (ch && !ch.disabled) {
          e.preventDefault();
          e.stopPropagation();
          ch.onPick();
        }
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (!c.idle) c.advance();
        else esc?.();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // Keep the newest line in view.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [ctl.messages.length, ctl.typed, ctl.thinking, ctl.idle]);

  const heroSpeaking = ctl.lastSpeaker === "hero";
  const lastId = ctl.messages[ctl.messages.length - 1]?.id;

  return (
    <div ref={rootRef} className="dlg-root" role="dialog" aria-modal="true" aria-label={`Conversation with ${name}`}>
      <div
        className="dlg-backdrop"
        style={{ "--dlg-tint": mood.tint, "--dlg-tint2": mood.tint2, "--dlg-mote": mood.mote } as CSSProperties}
        onClick={() => ctl.advance()}
      >
        {MOTES.map((m, i) => (
          <span key={i} className="dlg-mote" style={{ left: m.left, "--dur": m.dur, "--delay": m.delay, "--drift": m.drift } as CSSProperties} />
        ))}
      </div>

      <div className="dlg-stage" style={{ "--dlg-accent": `${accent}55` } as CSSProperties}>
        <div className="relative flex items-end gap-4">
          {/* NPC portrait */}
          <div className="hidden w-[190px] shrink-0 self-end sm:block md:w-[230px]">
            <div className="dlg-frame">
              <div className="dlg-frame-inner aspect-[5/6]">
                <SpeakerArt speaker={speaker} talking={ctl.talking} expression={ctl.expression} />
              </div>
              <Corner pos="tl" />
              <Corner pos="tr" />
              <Corner pos="bl" />
              <Corner pos="br" />
            </div>
          </div>

          {/* Conversation panel */}
          <div
            ref={panelRef}
            tabIndex={-1}
            className="panel-ornate flex min-w-0 flex-1 flex-col px-4 pb-3 pt-3 outline-none sm:px-5"
            onClick={() => {
              if (!ctl.idle) ctl.advance();
            }}
          >
            <div className="flex items-center gap-3">
              <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md border border-gold/60 sm:hidden">
                <SpeakerArt speaker={speaker} talking={ctl.talking} expression={ctl.expression} small />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-display text-gilded truncate text-lg leading-tight sm:text-xl">{name}</div>
                <div className="truncate text-[13px] italic text-parchment-dim">{title}</div>
              </div>
              <MuteToggle />
            </div>
            <div className="rune-divider my-2" />

            <div ref={logRef} className="dlg-log flex max-h-[34vh] min-h-[96px] flex-col gap-2 pr-1" aria-live="polite">
              {ctl.messages.map((m) => {
                const isTyping = m.id === ctl.typingId;
                const text = isTyping ? m.text.slice(0, ctl.typed) : m.text;
                return (
                  <Bubble
                    key={m.id}
                    m={m}
                    visibleText={text}
                    speaker={speaker}
                    showCaret={m.id === lastId && ctl.waiting && !ctl.typingId}
                  />
                );
              })}
              {ctl.thinking && (
                <div className="flex items-center gap-2">
                  <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full border border-gold/50 bg-black">
                    <SpeakerArt speaker={speaker} animated={false} small />
                  </div>
                  <div className="dlg-bubble dlg-bubble-npc dlg-dots" aria-label={`${name} is thinking`}>
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              )}
            </div>

            {!ctl.idle && (
              <div className="mt-1 text-right font-display text-[10px] uppercase tracking-[0.2em] text-parchment-dim/60">
                {ctl.typingId ? "Click or Space to skip" : ctl.waiting ? "Click or Space to continue" : ""}
              </div>
            )}

            {visibleChoices.length > 0 && (
              <div className="mt-2 grid gap-1.5" onClick={(e) => e.stopPropagation()}>
                {visibleChoices.map((ch, i) => (
                  <button
                    key={ch.id}
                    type="button"
                    disabled={ch.disabled}
                    onClick={() => ch.onPick()}
                    className={`dlg-choice text-[15px] ${ch.tone === "accept" ? "dlg-choice-accept" : ch.tone === "decline" ? "dlg-choice-decline" : ""}`}
                    style={{ animationDelay: `${i * 45}ms` }}
                  >
                    <span className="dlg-choice-key">{i + 1}</span>
                    <span className="flex-1">{ch.label}</span>
                    {ch.hint && <span className="text-xs text-parchment-dim/70">{ch.hint}</span>}
                  </button>
                ))}
              </div>
            )}

            {ctl.idle && footer && (
              <div className="mt-2" onClick={(e) => e.stopPropagation()}>
                {footer}
              </div>
            )}

            {onAsk && <AskBox onAsk={onAsk} disabled={!ctl.idle} placeholder={askPlaceholder} />}
          </div>

          {/* Hero portrait */}
          {hero && (
            <div
              className={`hidden w-[118px] shrink-0 self-end transition-all duration-300 md:block ${
                heroSpeaking ? "opacity-100" : "translate-y-2 opacity-55 saturate-50"
              }`}
            >
              <div className="dlg-frame">
                <div className="dlg-frame-inner aspect-[5/6]">
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,#2a1c10,#050306_70%)]">
                    <HeroPortrait role={hero.role} name={hero.name} />
                  </div>
                </div>
              </div>
              <div className="mt-1 truncate text-center font-display text-[11px] uppercase tracking-wider text-gold/80">{hero.name}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
