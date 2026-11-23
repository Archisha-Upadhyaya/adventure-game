"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { EmberField, StarField } from "./EmberField";

/** Deterministic pine silhouettes along the foreground ridge. */
function pines(seed: number, count: number, baseY: (x: number) => number) {
  let s = seed;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = (i / count) * 1480 - 20 + r() * 30;
    const h = 40 + r() * 70;
    const w = h * (0.32 + r() * 0.1);
    const y = baseY(x) + 6;
    // three stacked tiers
    out.push(
      `M${x} ${y - h} L${x + w * 0.35} ${y - h * 0.62} L${x + w * 0.18} ${y - h * 0.62} L${x + w * 0.5} ${y - h * 0.3} L${x + w * 0.28} ${y - h * 0.3} L${x + w * 0.62} ${y} L${x - w * 0.62} ${y} L${x - w * 0.28} ${y - h * 0.3} L${x - w * 0.5} ${y - h * 0.3} L${x - w * 0.18} ${y - h * 0.62} L${x - w * 0.35} ${y - h * 0.62} Z`
    );
  }
  return out.join(" ");
}

const ridgeY = (x: number) => 800 + Math.sin(x / 160) * 22 + Math.sin(x / 57) * 8;
const RIDGE = (() => {
  let d = `M-20 900 L-20 ${ridgeY(-20)}`;
  for (let x = 0; x <= 1460; x += 20) d += ` L${x} ${ridgeY(x).toFixed(1)}`;
  return d + " L1460 900 Z";
})();
const PINES = pines(11, 46, ridgeY);

function layerStyle(depth: number): CSSProperties {
  return {
    transform: `translate3d(calc(var(--px, 0) * ${depth}px), calc(var(--py, 0) * ${depth * 0.5}px), 0)`,
    transition: "transform 0.6s cubic-bezier(0.2, 0.7, 0.3, 1)",
    willChange: "transform",
  };
}

/**
 * Layered, parallax moonlit fantasy vista built from SVG + CSS:
 * stars, moon, distant castle on a crag, mountain ranges, drifting mist and embers.
 * Fills its (relative) parent; reacts gently to the pointer.
 */
export function FantasyVista({ embers = true, dim = 0 }: { embers?: boolean; dim?: number }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const px = (e.clientX / window.innerWidth - 0.5) * 2;
        const py = (e.clientY / window.innerHeight - 0.5) * 2;
        el.style.setProperty("--px", px.toFixed(3));
        el.style.setProperty("--py", py.toFixed(3));
      });
    };
    window.addEventListener("pointermove", onMove);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  const svgProps = {
    viewBox: "0 0 1440 900",
    preserveAspectRatio: "xMidYMax slice" as const,
    className: "absolute inset-0 h-full w-full",
  };

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {/* sky */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(40% 30% at 78% 14%, rgba(150,140,170,0.08), transparent 70%), radial-gradient(90% 40% at 50% 100%, rgba(150,50,20,0.10), transparent 65%), linear-gradient(180deg, #020203 0%, #06050b 35%, #0c0912 62%, #120b12 80%, #050407 100%)",
        }}
      />
      <div className="absolute inset-x-0 top-0 h-[70%]" style={layerStyle(-4)}>
        <StarField count={55} className="opacity-50" />
      </div>

      {/* moon */}
      <div className="absolute" style={{ right: "14%", top: "9%", ...layerStyle(-8) }}>
        <div
          className="relative h-16 w-16 rounded-full sm:h-24 sm:w-24"
          style={{
            background: "radial-gradient(circle at 38% 35%, #8f8a96 0%, #6a6572 45%, #45414d 75%, #2a2730 100%)",
            boxShadow: "0 0 40px 8px rgba(150,140,170,0.10), 0 0 120px 40px rgba(60,50,80,0.12)",
            opacity: 0.75,
          }}
        >
          <span className="absolute left-[24%] top-[30%] h-[18%] w-[18%] rounded-full bg-[#2a2730]/60" />
          <span className="absolute left-[55%] top-[52%] h-[12%] w-[12%] rounded-full bg-[#2a2730]/55" />
          <span className="absolute left-[40%] top-[66%] h-[9%] w-[9%] rounded-full bg-[#2a2730]/50" />
        </div>
      </div>

      {/* far range + castle */}
      <div className="absolute inset-0" style={layerStyle(6)}>
        <svg {...svgProps}>
          <defs>
            <linearGradient id="fv-far" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#121019" />
              <stop offset="1" stopColor="#08070c" />
            </linearGradient>
          </defs>
          <path
            d="M0 610 L90 540 L170 575 L280 470 L370 520 L470 420 L560 490 L650 440 L740 505 L830 455 L905 470 L960 392 L1010 372 L1060 395 L1130 470 L1230 420 L1330 490 L1440 445 L1440 900 L0 900 Z"
            fill="url(#fv-far)"
          />
          {/* moonlit rim */}
          <path
            d="M280 470 L370 520 M470 420 L560 490 M960 392 L1010 372 L1060 395 M1230 420 L1330 490"
            stroke="#5a5468"
            strokeOpacity="0.25"
            strokeWidth="2"
            fill="none"
          />
          {/* castle silhouette on the crag */}
          <g fill="#050408">
            <rect x="962" y="330" width="96" height="48" />
            <rect x="950" y="300" width="22" height="80" />
            <polygon points="946,300 961,262 976,300" />
            <rect x="1044" y="306" width="20" height="74" />
            <polygon points="1040,306 1054,272 1068,306" />
            <rect x="996" y="270" width="28" height="70" />
            <polygon points="990,272 1010,216 1030,272" />
            <rect x="1008" y="200" width="4" height="18" />
            <polygon points="1012,200 1026,205 1012,210" fill="#5a1015" />
            {[968, 980, 992, 1028, 1040].map((x) => (
              <rect key={x} x={x} y="322" width="7" height="9" />
            ))}
          </g>
          <g fill="#f0a14a" className="animate-glow-pulse" style={{ filter: "drop-shadow(0 0 3px #f0642d)" }}>
            <rect x="958" y="318" width="3" height="5" />
            <rect x="1007" y="290" width="4" height="6" />
            <rect x="1051" y="324" width="3" height="5" />
            <rect x="985" y="350" width="3" height="5" />
            <rect x="1031" y="352" width="3" height="5" />
          </g>
        </svg>
      </div>

      {/* mist band 1 */}
      <div className="absolute inset-x-[-15%] top-[52%] h-[16%] animate-mist opacity-40">
        <div
          className="h-full w-full blur-2xl"
          style={{ background: "radial-gradient(50% 50% at 50% 50%, rgba(90,84,110,0.30), transparent 70%)" }}
        />
      </div>

      {/* mid range */}
      <div className="absolute inset-0" style={layerStyle(14)}>
        <svg {...svgProps}>
          <defs>
            <linearGradient id="fv-mid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#0b0a10" />
              <stop offset="1" stopColor="#040306" />
            </linearGradient>
          </defs>
          <path
            d="M0 700 L120 615 L230 660 L360 560 L470 640 L590 585 L700 655 L820 590 L930 660 L1060 600 L1180 670 L1300 595 L1440 650 L1440 900 L0 900 Z"
            fill="url(#fv-mid)"
          />
          <path
            d="M340 576 L360 560 L384 578 L372 584 L360 576 L350 588 Z M800 604 L820 590 L842 606 L828 610 L818 602 L810 612 Z M1282 608 L1300 595 L1320 610 L1306 612 L1298 606 L1290 614 Z"
            fill="#6d6878"
            opacity="0.18"
          />
        </svg>
      </div>

      {/* mist band 2 */}
      <div className="absolute inset-x-[-15%] top-[68%] h-[14%] opacity-50" style={{ animation: "mist-drift 30s ease-in-out infinite alternate-reverse" }}>
        <div
          className="h-full w-full blur-2xl"
          style={{ background: "radial-gradient(50% 50% at 50% 50%, rgba(110,90,100,0.22), transparent 70%)" }}
        />
      </div>

      {/* foreground ridge with pines */}
      <div className="absolute inset-0" style={layerStyle(24)}>
        <svg {...svgProps}>
          <path d={RIDGE} fill="#020203" />
          <path d={PINES} fill="#020203" />
        </svg>
      </div>

      {/* ground fog */}
      <div
        className="absolute inset-x-[-10%] bottom-0 h-[22%] animate-mist opacity-70"
        style={{ background: "radial-gradient(60% 70% at 50% 100%, rgba(40,36,50,0.55), transparent 75%)", animationDuration: "40s" }}
      />
      {/* distant campfire on the ridge — the only warm light */}
      <div className="absolute bottom-[10%] left-[18%] h-24 w-24 -translate-x-1/2 rounded-full animate-glow-pulse" style={{ background: "radial-gradient(circle, rgba(240,100,45,0.28), rgba(240,100,45,0.06) 45%, transparent 70%)" }} />

      {embers && <EmberField count={26} colors={["#f0a14a", "#f0642d", "#c2410c"]} />}

      {/* vignette */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(100% 80% at 50% 45%, transparent 30%, rgba(0,0,0,0.88) 100%), linear-gradient(180deg, rgba(0,0,0,0.35), transparent 30%, transparent 70%, rgba(0,0,0,0.55))${
            dim > 0 ? `, rgba(7,6,11,${dim})` : ""
          }`,
        }}
      />
    </div>
  );
}
