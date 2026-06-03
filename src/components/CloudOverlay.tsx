"use client";

import type { CSSProperties } from "react";

/**
 * Static cloud cover over the map for the opening intro. Two dense banks of puffy
 * clouds meet in the middle and fully hide the map; when `revealed` flips true they
 * part to the sides (and the sky behind fades), sweeping the map into view. The
 * narrator's intro text is shown over the clouds while covered. No pulsing/animation
 * while covered — the clouds sit still until they part.
 */

/** One puffy cloud built from overlapping soft lobes so it reads as a cloud, not a circle. */
function Cloud({
  className = "",
  scale = 1,
  style,
}: {
  className?: string;
  scale?: number;
  style?: CSSProperties;
}) {
  const w = 320 * scale;
  const h = 150 * scale;
  return (
    <div className={`absolute ${className}`} style={{ width: w, height: h, ...style }}>
      <div className="absolute inset-0">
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
            className="absolute rounded-full blur-md"
            style={{
              left: `${b.l * 100}%`,
              top: `${b.t * 100}%`,
              width: h * b.s,
              height: h * b.s,
              background: `radial-gradient(circle at 38% 32%, #f8fafc, #cbd5e1 62%, #b6c0cf 100%)`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

/** A bank that densely tiles one half of the screen with clouds. */
function CloudBank({ side }: { side: "left" | "right" }) {
  // Rows of clouds staggered to leave no gaps; mirrored for the right bank.
  const clouds = [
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
  return (
    <>
      {clouds.map((c, i) => {
        const pos = side === "left" ? { left: c.x } : { right: c.x };
        return <Cloud key={i} scale={c.s} style={{ top: c.top, ...pos }} />;
      })}
    </>
  );
}

export function CloudOverlay({
  revealed,
  title,
  text,
}: {
  revealed: boolean;
  title?: string;
  text?: string;
}) {
  const sweep = "transition-transform duration-[2600ms] ease-in-out";
  return (
    <div className="absolute inset-0 z-[6] overflow-hidden pointer-events-none">
      {/* Static stormy sky behind the clouds, fades as they part. */}
      <div
        className={`absolute inset-0 bg-gradient-to-b from-slate-500 via-slate-600 to-slate-700 transition-opacity duration-[2600ms] ${
          revealed ? "opacity-0" : "opacity-100"
        }`}
      />

      {/* Left cloud bank → sweeps off to the left. */}
      <div
        className={`absolute inset-y-0 left-0 w-[62%] ${sweep} ${
          revealed ? "-translate-x-[140%]" : "translate-x-0"
        }`}
      >
        <CloudBank side="left" />
      </div>

      {/* Right cloud bank → sweeps off to the right. */}
      <div
        className={`absolute inset-y-0 right-0 w-[62%] ${sweep} ${
          revealed ? "translate-x-[140%]" : "translate-x-0"
        }`}
      >
        <CloudBank side="right" />
      </div>

      {/* Intro text over the mist, fades out as the clouds part. */}
      {(title || text) && (
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center p-8 text-center transition-opacity duration-700 ${
            revealed ? "opacity-0" : "opacity-100"
          }`}
        >
          <div className="max-w-2xl rounded-2xl bg-slate-900/40 px-6 py-5 backdrop-blur-[2px]">
            {title && (
              <h2 className="mb-4 text-4xl font-bold tracking-wide text-amber-300 drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
                {title}
              </h2>
            )}
            {text ? (
              <p className="text-base italic leading-relaxed text-zinc-50 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] md:text-lg">
                {text}
              </p>
            ) : (
              <p className="text-sm italic text-zinc-200">A realm shrouded in mist… the tale begins when the host starts the game.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
