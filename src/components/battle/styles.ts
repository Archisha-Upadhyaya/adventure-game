/**
 * Battle-scene stylesheet (keyframes + actor classes). Injected once by <BattleScene/>
 * as a <style> tag so it stays self-contained; every class is prefixed `bt-`.
 */
export const BATTLE_CSS = `
.bt-root { --hud-h: 148px; }
.bt-pixel { image-rendering: pixelated; image-rendering: crisp-edges; -webkit-user-drag: none; user-select: none; }
.bt-hitstop, .bt-hitstop * { animation-play-state: paused !important; }

/* ── heroes ─────────────────────────────────────────── */
.bt-hero { position: absolute; transform: translateX(-50%); width: var(--hero-w); pointer-events: none; }
.bt-hero-step { transition: transform 0.5s cubic-bezier(.2,.9,.3,1.2), filter 0.4s; transform-origin: 50% 100%; }
.bt-hero-step.is-active { transform: translateX(34px) scale(1.08); }
.bt-hero-bob { animation: bt-bob 2.6s ease-in-out infinite; transform-origin: 50% 100%; }
.bt-hero-sprite { display: block; width: 100%; height: auto; filter: drop-shadow(0 6px 8px rgba(0,0,0,.65)); transition: filter .6s, opacity .6s; }
.bt-hero-step.is-active .bt-hero-sprite { filter: drop-shadow(0 0 10px var(--role)) drop-shadow(0 0 22px color-mix(in srgb, var(--role) 70%, transparent)) drop-shadow(0 6px 8px rgba(0,0,0,.6)); }
.bt-hero-fall { transition: transform .9s cubic-bezier(.5,0,.75,0), filter .9s, opacity .9s; transform-origin: 30% 100%; }
.bt-hero.is-dead .bt-hero-fall { transform: translateY(12%) rotate(-82deg); filter: grayscale(1) brightness(.55); opacity: .55; }
.bt-hero.is-dead .bt-hero-bob { animation: none; }
.bt-hero.is-veiled .bt-hero-sprite { opacity: .38; filter: drop-shadow(0 0 14px #5eead4) blur(.4px); }
.bt-hero.is-crit .bt-hero-sprite { filter: drop-shadow(0 0 8px #ef4444) drop-shadow(0 0 18px #f97316); }
.bt-base { position: absolute; left: 50%; bottom: -10px; width: 120%; height: 26px; transform: translateX(-50%); border-radius: 50%;
  background: radial-gradient(ellipse at center, color-mix(in srgb, var(--role) 70%, transparent) 0%, color-mix(in srgb, var(--role) 25%, transparent) 45%, transparent 72%);
  box-shadow: 0 0 22px -4px var(--role); animation: bt-base-pulse 3s ease-in-out infinite; }
.bt-base::after { content: ""; position: absolute; inset: 5px 14%; border-radius: 50%; border: 1px solid color-mix(in srgb, var(--role) 80%, white 10%); opacity: .7; }
.bt-hero.is-dead .bt-base { filter: grayscale(1); opacity: .25; animation: none; }
.bt-hero-shadow { position: absolute; left: 50%; bottom: -4px; width: 70%; height: 12px; transform: translateX(-50%); border-radius: 50%; background: rgba(0,0,0,.6); filter: blur(3px); }
.bt-bubble { position: absolute; left: 50%; top: 46%; width: 130%; aspect-ratio: 1; transform: translate(-50%,-50%); border-radius: 50%;
  border: 2px solid rgba(125,211,252,.85); background: radial-gradient(circle at 35% 30%, rgba(255,255,255,.35), rgba(125,211,252,.12) 40%, rgba(59,130,246,.08) 70%, transparent 72%);
  box-shadow: 0 0 24px rgba(125,211,252,.55), inset 0 0 24px rgba(125,211,252,.35); animation: bt-bubble-in .35s cubic-bezier(.2,.9,.3,1.4) both, bt-bubble-shimmer 2s ease-in-out .35s infinite; }
.bt-bubble.is-shield { border-color: rgba(147,197,253,.9); border-style: dashed; width: 116%; }
.bt-buff-aura { position: absolute; left: 50%; bottom: 0; width: 120%; height: 115%; transform: translateX(-50%); border-radius: 50% 50% 40% 40%;
  background: radial-gradient(ellipse at 50% 90%, rgba(239,68,68,.35), rgba(243,210,122,.12) 50%, transparent 70%); animation: bt-flicker 1.1s ease-in-out infinite; mix-blend-mode: screen; }
.bt-plate { position: absolute; left: 50%; bottom: calc(100% + 6px); transform: translateX(-50%); min-width: 96px; text-align: center; white-space: nowrap; }
.bt-arrow { position: absolute; left: 50%; bottom: calc(100% + 50px); transform: translateX(-50%); animation: bt-arrow 1s ease-in-out infinite; }

/* ── boss ───────────────────────────────────────────── */
.bt-boss { position: absolute; pointer-events: none; }
.bt-boss-hover { position: absolute; inset: 0; animation: bt-hover 6s ease-in-out infinite; }
.bt-boss-breathe { position: absolute; inset: 0; animation: bt-breathe 3.4s ease-in-out infinite; transform-origin: 55% 92%; }
.bt-boss-img { position: absolute; inset: 0; width: 100%; height: 100%; filter: drop-shadow(0 0 1px #000) drop-shadow(0 18px 24px rgba(0,0,0,.6)); }
.bt-boss.is-enraged .bt-boss-img { filter: drop-shadow(0 0 10px rgba(239,68,68,.7)) drop-shadow(0 18px 24px rgba(0,0,0,.6)) saturate(1.2); }
.bt-boss-shadow { position: absolute; left: 22%; right: 12%; bottom: 3%; height: 9%; border-radius: 50%; background: radial-gradient(ellipse, rgba(0,0,0,.75), transparent 70%); animation: bt-shadow 6s ease-in-out infinite; }
.bt-eye { position: absolute; width: 3.2%; aspect-ratio: 1; transform: translate(-50%,-50%); border-radius: 50%;
  background: radial-gradient(circle, #fff 0%, #ff3b3b 30%, rgba(255,40,40,.35) 55%, transparent 72%); mix-blend-mode: screen; animation: bt-eye 2.8s ease-in-out infinite; }
.bt-boss.is-enraged .bt-eye, .bt-boss.is-charging .bt-eye { width: 6%; animation-duration: .9s; }
.bt-aura { position: absolute; inset: -12% -8% 0 -8%; border-radius: 50%; opacity: 0; transition: opacity 1s;
  background: radial-gradient(ellipse at 45% 55%, rgba(255,60,30,.42), rgba(160,10,10,.22) 45%, transparent 70%); animation: bt-aura 1.6s ease-in-out infinite; mix-blend-mode: screen; }
.bt-boss.is-wounded .bt-aura { opacity: .45; }
.bt-boss.is-enraged .bt-aura { opacity: 1; }
.bt-boss.is-dead { visibility: hidden; }
.bt-eye-wash { position: absolute; left: 6%; top: 6%; width: 50%; height: 34%; border-radius: 50%; pointer-events: none; mix-blend-mode: screen;
  background: radial-gradient(ellipse at 40% 50%, rgba(255,50,30,.22), rgba(160,10,10,.1) 45%, transparent 70%); animation: bt-wash 2.8s ease-in-out infinite; }
.bt-boss.is-enraged .bt-eye-wash, .bt-boss.is-charging .bt-eye-wash { animation-duration: .9s; background: radial-gradient(ellipse at 40% 50%, rgba(255,70,40,.4), rgba(200,20,10,.16) 45%, transparent 70%); }
@keyframes bt-wash { 0%,100% { opacity: .5 } 50% { opacity: 1 } }

/* ── hud ────────────────────────────────────────────── */
.bt-bar-frame { position: relative; border: 1px solid rgba(243,210,122,.6); border-radius: 999px; padding: 3px; background: linear-gradient(180deg, #1a1210, #07050a);
  box-shadow: 0 0 0 1px #000, 0 0 24px -6px rgba(239,68,68,.6), inset 0 1px 0 rgba(255,255,255,.08); }
.bt-bar-frame::before, .bt-bar-frame::after { content: ""; position: absolute; top: 50%; width: 16px; height: 16px; transform: translateY(-50%) rotate(45deg);
  background: linear-gradient(135deg, #f8dc8c, #8a5a1c); border: 1px solid #000; box-shadow: 0 0 10px rgba(243,210,122,.6); }
.bt-bar-frame::before { left: -10px; } .bt-bar-frame::after { right: -10px; }
.bt-bar-track { position: relative; height: 100%; border-radius: 999px; overflow: hidden; background: repeating-linear-gradient(90deg, #160b0b 0 10px, #1d0e0e 10px 20px); }
.bt-bar-fill { position: absolute; inset: 0 auto 0 0; border-radius: 999px; transition: width .28s ease-out; }
.bt-bar-trail { position: absolute; inset: 0 auto 0 0; border-radius: 999px; background: linear-gradient(180deg, #fff1c1, #f59e0b); transition: width .9s ease-in .45s; }
.bt-bar-shine { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(255,255,255,.35), transparent 45%, rgba(0,0,0,.35)); pointer-events: none; }
.bt-bar-fill.is-boss { background: linear-gradient(90deg, #5b0a0f, #b91c1c 40%, #ef4444 85%, #fca5a5); }
.bt-bar-fill.is-boss.is-enraged { background: linear-gradient(90deg, #450a0a, #991b1b 40%, #f97316 90%); animation: bt-bar-pulse .8s ease-in-out infinite; }
.bt-ribbon-portrait { transition: transform .35s, box-shadow .35s, opacity .35s, filter .35s; }
.bt-ribbon-portrait.is-active { transform: translateY(2px) scale(1.18); box-shadow: 0 0 0 2px #f3d27a, 0 0 18px rgba(243,210,122,.8); animation: bt-glow 1.4s ease-in-out infinite; }
.bt-callout { animation: bt-callout 1.9s cubic-bezier(.2,.8,.2,1) both; }
.bt-callout-line { animation: bt-callout-line 1.9s ease-out both; }
.bt-phase-banner { animation: bt-fade-down .5s ease-out both; }

/* ── action dock ───────────────────────────────────── */
.bt-action { position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px; background: none; border: 0; color: var(--parchment); cursor: pointer; }
.bt-action-orb { position: relative; width: 66px; height: 66px; border-radius: 50%; display: grid; place-items: center;
  background: radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--accent) 55%, #1a1222) 0%, #120d1a 70%);
  border: 2px solid color-mix(in srgb, var(--accent) 70%, #f3d27a 30%);
  box-shadow: 0 0 0 3px #07050a, 0 0 0 4px rgba(243,210,122,.45), 0 8px 18px -6px rgba(0,0,0,.9), inset 0 2px 6px rgba(255,255,255,.18), inset 0 -6px 12px rgba(0,0,0,.6);
  transition: transform .15s, box-shadow .25s, filter .25s; }
.bt-action:hover:not(:disabled) .bt-action-orb { transform: translateY(-3px) scale(1.06); box-shadow: 0 0 0 3px #07050a, 0 0 0 4px rgba(243,210,122,.85), 0 0 26px 2px color-mix(in srgb, var(--accent) 70%, transparent), inset 0 2px 6px rgba(255,255,255,.25); }
.bt-action:active:not(:disabled) .bt-action-orb { transform: translateY(1px) scale(.97); }
.bt-action:focus-visible { outline: none; }
.bt-action:focus-visible .bt-action-orb { box-shadow: 0 0 0 3px #07050a, 0 0 0 5px #f3d27a, 0 0 22px color-mix(in srgb, var(--accent) 70%, transparent); }
.bt-action:disabled { cursor: not-allowed; }
.bt-action:disabled .bt-action-orb { filter: grayscale(.85) brightness(.55); }
.bt-action:disabled .bt-action-label { opacity: .45; }
.bt-key { position: absolute; top: -6px; right: -6px; min-width: 20px; height: 20px; padding: 0 4px; border-radius: 5px; font-size: 11px; line-height: 18px; text-align: center;
  color: #f3d27a; background: linear-gradient(180deg, #2a2133, #120d1a); border: 1px solid rgba(243,210,122,.55); box-shadow: 0 2px 0 #000; font-family: var(--font-display), serif; }
.bt-cd-ring { position: absolute; inset: -4px; transform: rotate(-90deg); pointer-events: none; }
.bt-cd-text { position: absolute; inset: 0; display: grid; place-items: center; font-size: 22px; color: #f3d27a; text-shadow: 0 0 8px #000, 0 0 2px #000; }

/* ── log scroll ────────────────────────────────────── */
.bt-scroll { position: relative; background:
  linear-gradient(90deg, rgba(0,0,0,.35), transparent 6%, transparent 94%, rgba(0,0,0,.35)),
  radial-gradient(120% 90% at 50% 0%, #e8d6ad 0%, #d4bd8b 55%, #b89b65 100%);
  color: #2a1b0c; border-radius: 6px; box-shadow: inset 0 0 18px rgba(80,50,10,.55), 0 10px 26px -10px #000; }
.bt-scroll::before, .bt-scroll::after { content: ""; position: absolute; left: -6px; right: -6px; height: 10px; border-radius: 6px;
  background: linear-gradient(180deg, #8a5a1c, #4a2f0e 60%, #2a1a08); box-shadow: 0 2px 4px rgba(0,0,0,.6); }
.bt-scroll::before { top: -6px; } .bt-scroll::after { bottom: -6px; }
.bt-log-entry { animation: bt-ink-in .45s ease-out both; }

/* ── cinematics ────────────────────────────────────── */
.bt-silhouette { filter: brightness(0) drop-shadow(0 0 2px rgba(255,60,40,.9)) drop-shadow(0 0 24px rgba(255,40,20,.55)); animation: bt-breathe 3.4s ease-in-out infinite; transform-origin: 55% 92%; }
.bt-silhouette-eyes .bt-eye { width: 4%; }
.bt-title-in { animation: bt-title-in 1.4s cubic-bezier(.2,.8,.2,1) both; }
.bt-defeat-stage { filter: grayscale(.85) contrast(1.1) brightness(.8); transition: filter 2.2s ease; }
.bt-victory-stage { filter: saturate(1.15) brightness(1.08); transition: filter 1.5s ease; }
.bt-blood { color: #c0262d; text-shadow: 0 0 18px rgba(192,38,45,.75), 0 4px 0 #2a0505, 0 0 2px #000; }
.bt-banner { animation: bt-banner 1s cubic-bezier(.2,.9,.3,1.2) both; }
.bt-fade-in-late { animation: bt-fade 1.2s ease-out 1s both; }
.bt-dialog { animation: bt-dialog .25s cubic-bezier(.2,.9,.3,1.2) both; }

@keyframes bt-bob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-5px) } }
@keyframes bt-base-pulse { 0%,100% { opacity: .75 } 50% { opacity: 1 } }
@keyframes bt-bubble-in { from { transform: translate(-50%,-50%) scale(.2); opacity: 0 } to { transform: translate(-50%,-50%) scale(1); opacity: 1 } }
@keyframes bt-bubble-shimmer { 0%,100% { filter: brightness(1) } 50% { filter: brightness(1.35) } }
@keyframes bt-flicker { 0%,100% { opacity: .7; transform: translateX(-50%) scaleY(1) } 50% { opacity: 1; transform: translateX(-50%) scaleY(1.06) } }
@keyframes bt-arrow { 0%,100% { transform: translate(-50%, 0) } 50% { transform: translate(-50%, -6px) } }
@keyframes bt-hover { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-2.2%) } }
@keyframes bt-breathe { 0%,100% { transform: scale(1, 1) } 50% { transform: scale(1.012, 1.03) } }
@keyframes bt-shadow { 0%,100% { transform: scaleX(1); opacity: .9 } 50% { transform: scaleX(.93); opacity: .7 } }
@keyframes bt-eye { 0%,100% { opacity: .55; transform: translate(-50%,-50%) scale(.9) } 50% { opacity: 1; transform: translate(-50%,-50%) scale(1.25) } }
@keyframes bt-aura { 0%,100% { transform: scale(1); filter: brightness(1) } 50% { transform: scale(1.06); filter: brightness(1.4) } }
@keyframes bt-bar-pulse { 0%,100% { filter: brightness(1) } 50% { filter: brightness(1.35) } }
@keyframes bt-glow { 0%,100% { box-shadow: 0 0 0 2px #f3d27a, 0 0 12px rgba(243,210,122,.6) } 50% { box-shadow: 0 0 0 2px #fff1c1, 0 0 24px rgba(243,210,122,1) } }
@keyframes bt-callout { 0% { opacity: 0; transform: scale(1.6); letter-spacing: .5em; filter: blur(6px) }
  14% { opacity: 1; transform: scale(1); letter-spacing: .14em; filter: blur(0) } 78% { opacity: 1; transform: scale(1.03) } 100% { opacity: 0; transform: scale(1.08) } }
@keyframes bt-callout-line { 0% { transform: scaleX(0); opacity: 0 } 18% { transform: scaleX(1); opacity: 1 } 80% { opacity: 1 } 100% { opacity: 0 } }
@keyframes bt-fade-down { from { opacity: 0; transform: translateY(-8px) } to { opacity: 1; transform: none } }
@keyframes bt-ink-in { from { opacity: 0; filter: blur(2px); transform: translateX(-4px) } to { opacity: 1; filter: none; transform: none } }
@keyframes bt-title-in { 0% { opacity: 0; transform: scale(1.25); filter: blur(10px); letter-spacing: .4em } 100% { opacity: 1; transform: none; filter: none } }
@keyframes bt-banner { 0% { opacity: 0; transform: scale(.6) translateY(20px) } 100% { opacity: 1; transform: none } }
@keyframes bt-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes bt-dialog { from { opacity: 0; transform: translateY(10px) scale(.96) } to { opacity: 1; transform: none } }

@media (prefers-reduced-motion: reduce) {
  .bt-hero-bob, .bt-eye-wash, .bt-boss-hover, .bt-boss-breathe, .bt-boss-shadow, .bt-eye, .bt-aura, .bt-base, .bt-arrow, .bt-buff-aura, .bt-silhouette,
  .bt-bar-fill.is-boss.is-enraged, .bt-ribbon-portrait.is-active, .bt-bubble { animation: none !important; }
  .bt-callout, .bt-title-in, .bt-banner { animation-duration: .01s !important; }
  .bt-callout { animation: bt-fade 1.8s ease-out reverse both !important; }
}
`;
