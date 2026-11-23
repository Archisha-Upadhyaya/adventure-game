"use client";

import type { CSSProperties } from "react";

/**
 * Static cloud cover over the map for the opening intro. Layered banks of moonlit
 * clouds meet in the middle and fully hide the map; when `revealed` flips true they
 * part to the sides at different speeds (parallax) and the night sky behind fades,
 * sweeping the map into view. The narrator's intro text is shown on a gilded scroll
 * while covered. No pulsing/animation while covered — the clouds sit still until
 * they part. All transitions finish within ~2.6s (the parent unmounts at 2.7s).
 */

type Tone = "back" | "mid" | "front";

const TONE: Record<Tone, { hi: string; mid: string; lo: string; blur: string }> = {
  back: { hi: "#1d1a26", mid: "#121018", lo: "#08070c", blur: "blur-lg" },
  mid: { hi: "#33303e", mid: "#1e1b26", lo: "#0e0c13", blur: "blur-md" },
  front: { hi: "#57525f", mid: "#2e2a36", lo: "#14121a", blur: "blur-[6px]" },
};

/** One puffy cloud built from overlapping soft lobes, lit from the moon (top-right). */
function Cloud({ scale = 1, style, tone }: { scale?: number; style?: CSSProperties; tone: Tone }) {
  const w = 320 * scale;
  const h = 150 * scale;
  const t = TONE[tone];
  return (
    <div className="absolute" style={{ width: w, height: h, ...style }}>
      {[
        { l: 0.0, t: 0.45, s: 0.62 },
        { l: 0.16, t: 0.2, s: 0.78 },
        { l: 0.36, t: 0.06, s: 0.92 },
        { l: 0.58, t: 0.18, s: 0.82 },
        { l: 0.76, t: 0.4, s: 0.66 },
        { l: 0.24, t: 0.5, s: 0.72 },
        { l: 0.5, t: 0.48, s: 0.78 },
        { l: 0.66, t: 0.52, s: 0.6 },
      ].map((b, i) => (
        <div
          key={i}
          className={`absolute rounded-full ${t.blur}`}
          style={{
            left: `${b.l * 100}%`,
            top: `${b.t * 100}%`,
            width: h * b.s,
            height: h * b.s,
            background: `radial-gradient(circle at 60% 28%, ${t.hi}, ${t.mid} 55%, ${t.lo} 100%)`,
          }}
        />
      ))}
    </div>
  );
}

const BANK: { top: string; x: string; s: number }[] = [
  { top: "-6%", x: "-2%", s: 1.7 },
  { top: "-6%", x: "34%", s: 1.6 },
  { top: "12%", x: "14%", s: 1.9 },
  { top: "14%", x: "48%", s: 1.5 },
  { top: "30%", x: "-4%", s: 1.8 },
  { top: "34%", x: "30%", s: 2.0 },
  { top: "50%", x: "10%", s: 1.9 },
  { top: "52%", x: "44%", s: 1.6 },
  { top: "68%", x: "-2%", s: 1.8 },
  { top: "70%", x: "34%", s: 1.7 },
  { top: "84%", x: "16%", s: 1.7 },
  { top: "86%", x: "48%", s: 1.5 },
];

/** A bank that densely tiles one half of the screen. Offset/tone vary per depth layer. */
function CloudBank({
  side,
  tone,
  shift = 0,
  scaleMul = 1,
  every = 1,
}: {
  side: "left" | "right";
  tone: Tone;
  shift?: number;
  scaleMul?: number;
  /** Keep every n-th cloud (sparser layers are cheaper). */
  every?: number;
}) {
  return (
    <>
      {BANK.map((c, i) => {
        if (i % every !== 0) return null;
        const x = `calc(${c.x} + ${((i % 3) - 1) * shift}%)`;
        const pos = side === "left" ? { left: x } : { right: x };
        return <Cloud key={i} tone={tone} scale={c.s * scaleMul} style={{ top: c.top, ...pos }} />;
      })}
    </>
  );
}

const LAYERS: { tone: Tone; dur: number; ease: string; shift: number; scale: number; width: string; opacity: number; every: number }[] = [
  { tone: "back", dur: 2600, ease: "cubic-bezier(0.45, 0, 0.3, 1)", shift: 6, scale: 1.3, width: "66%", opacity: 1, every: 2 },
  { tone: "mid", dur: 2350, ease: "cubic-bezier(0.5, 0, 0.3, 1)", shift: -4, scale: 1.0, width: "62%", opacity: 0.95, every: 1 },
  { tone: "front", dur: 2050, ease: "cubic-bezier(0.55, 0, 0.35, 1)", shift: 3, scale: 0.9, width: "58%", opacity: 0.92, every: 2 },
];

export function CloudOverlay({
  revealed,
  title,
  text,
}: {
  revealed: boolean;
  title?: string;
  text?: string;
}) {
  return (
    <div className="absolute inset-0 z-[6] overflow-hidden pointer-events-none">
      {/* Night sky behind the clouds, fades as they part. */}
      <div
        className={`absolute inset-0 transition-opacity duration-[2400ms] ${revealed ? "opacity-0" : "opacity-100"}`}
        style={{
          background:
            "radial-gradient(40% 30% at 72% 16%, rgba(150,140,170,0.08), transparent 70%), linear-gradient(180deg, #020203 0%, #07060b 55%, #0b0910 100%)",
        }}
      />

      {LAYERS.map((L) => (
        <div key={L.tone} className="absolute inset-0" style={{ opacity: L.opacity }}>
          <div
            className="absolute inset-y-0 left-0"
            style={{
              width: L.width,
              transform: revealed ? "translateX(-145%)" : "translateX(0)",
              transition: `transform ${L.dur}ms ${L.ease}`,
              willChange: "transform",
            }}
          >
            <CloudBank side="left" tone={L.tone} shift={L.shift} scaleMul={L.scale} every={L.every} />
          </div>
          <div
            className="absolute inset-y-0 right-0"
            style={{
              width: L.width,
              transform: revealed ? "translateX(145%)" : "translateX(0)",
              transition: `transform ${L.dur}ms ${L.ease}`,
              willChange: "transform",
            }}
          >
            <CloudBank side="right" tone={L.tone} shift={L.shift} scaleMul={L.scale} every={L.every} />
          </div>
        </div>
      ))}

      {/* Moonlight wash over the cloud tops */}
      <div
        className={`absolute inset-0 transition-opacity duration-[1600ms] ${revealed ? "opacity-0" : "opacity-100"}`}
        style={{ background: "radial-gradient(50% 40% at 72% 8%, rgba(160,150,180,0.07), transparent 70%), radial-gradient(90% 80% at 50% 50%, transparent 35%, rgba(0,0,0,0.75) 100%)" }}
      />

      {/* Intro text on a gilded scroll, fades out as the clouds part. */}
      {(title || text) && (
        <div
          className={`absolute inset-0 flex items-center justify-center p-6 text-center transition-all duration-700 ${
            revealed ? "scale-95 opacity-0" : "scale-100 opacity-100"
          }`}
        >
          <div className="relative w-full max-w-2xl animate-unfurl">
            {/* top rod */}
            <ScrollRod />
            <div
              className="parchment relative mx-3 px-7 py-6 sm:px-10 sm:py-8"
              style={{ boxShadow: "0 30px 70px -10px rgba(0,0,0,0.95), 0 0 50px -10px rgba(240,100,45,0.18), inset 0 0 60px rgba(60,30,8,0.55)" }}
            >
              <div className="pointer-events-none absolute inset-2 border border-[#8a5a1c]/40" />
              <div className="pointer-events-none absolute inset-3 border border-[#8a5a1c]/20" />
              {title && (
                <>
                  <h2 className="font-display text-3xl font-bold tracking-[0.06em] text-[#4a1f08] sm:text-4xl" style={{ textShadow: "0 1px 0 rgba(230,200,140,0.35)" }}>
                    {title}
                  </h2>
                  <div className="mx-auto my-3 flex items-center justify-center gap-2 text-[#8a5a1c]">
                    <span className="h-px w-16 bg-gradient-to-r from-transparent to-[#8a5a1c]" />
                    <span className="h-2 w-2 rotate-45 bg-[#8a5a1c]" />
                    <span className="h-px w-16 bg-gradient-to-l from-transparent to-[#8a5a1c]" />
                  </div>
                </>
              )}
              {text ? (
                <p className="dropcap-letter text-left text-lg leading-relaxed text-[#22160b] md:text-xl">{text}</p>
              ) : (
                <p className="text-base italic text-[#4a3520]">A realm shrouded in mist… the tale begins when the host starts the game.</p>
              )}
            </div>
            <ScrollRod />
          </div>
        </div>
      )}
    </div>
  );
}

function ScrollRod() {
  return (
    <div className="relative z-10 h-5 w-full">
      <div
        className="absolute inset-x-0 top-1/2 h-4 -translate-y-1/2 rounded-full"
        style={{
          background: "linear-gradient(180deg, #a87e3a 0%, #5c3a10 45%, #241504 100%)",
          boxShadow: "0 4px 10px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,241,191,0.7)",
        }}
      />
      <span className="absolute -left-1 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full" style={{ background: "radial-gradient(circle at 35% 30%, #c9a45a, #7a4f18 50%, #2e1c06)" }} />
      <span className="absolute -right-1 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full" style={{ background: "radial-gradient(circle at 35% 30%, #c9a45a, #7a4f18 50%, #2e1c06)" }} />
    </div>
  );
}
