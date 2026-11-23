"use client";

import { useId, type ReactNode } from "react";
import type { Expression, PortraitKey } from "@/data/npc-dialogues";

/**
 * Original, layered SVG character busts for dialogue NPCs.
 *
 * Every bust shares a skeleton (shoulders, neck, ears, head, features, rim
 * light) and adds its own silhouette layers: hair, headwear, clothing,
 * props. Expressions change brows, eye openness and mouth; `talking`
 * swaps the closed mouth for an animated open one. Breathing, a slight
 * head sway and blinking are CSS animations (see dialogue.css).
 */

type HeadShape = "default" | "square" | "narrow" | "child";

interface Palette {
  skin: [string, string, string];
  hair: [string, string];
  iris: string;
  lip: string;
  blush: string;
  accent: string;
  bg: [string, string];
  browColor?: string;
  browWidth?: number;
}

interface Ctx {
  id: (s: string) => string;
  p: Palette;
  expr: Expression;
  fy: number;
}

interface Spec {
  palette: Palette;
  head: HeadShape;
  fy?: number;
  eyeScale?: number;
  mouthDy?: number;
  glowEyes?: boolean;
  blinkDelay: number;
  back?: (c: Ctx) => ReactNode;
  torso: (c: Ctx) => ReactNode;
  shoulderRim: string;
  faceUnder?: (c: Ctx) => ReactNode;
  frontHair?: (c: Ctx) => ReactNode;
  faceOver?: (c: Ctx) => ReactNode;
  over?: (c: Ctx) => ReactNode;
  headCrop?: string;
}

const HEAD_PATHS: Record<HeadShape, string> = {
  default: "M100 58 C124 58 134 76 134 98 C134 118 126 132 116 140 C110 145 105 147 100 147 C95 147 90 145 84 140 C74 132 66 118 66 98 C66 76 76 58 100 58 Z",
  square: "M100 56 C126 56 137 74 137 97 C137 118 131 131 121 140 C114 146 107 149 100 149 C93 149 86 146 79 140 C69 131 63 118 63 97 C63 74 74 56 100 56 Z",
  narrow: "M100 58 C121 58 131 76 131 98 C131 119 124 133 114 141 C109 145 104 147 100 147 C96 147 91 145 86 141 C76 133 69 119 69 98 C69 76 79 58 100 58 Z",
  child: "M100 60 C128 60 140 80 140 104 C140 124 130 138 118 144 C111 148 105 149 100 149 C95 149 89 148 82 144 C70 138 60 124 60 104 C60 80 72 60 100 60 Z",
};

const EAR_X: Record<HeadShape, number> = { default: 67, square: 64, narrow: 70, child: 61 };

const NECKS: Record<HeadShape, string> = {
  default: "M88 130 L87 168 Q100 176 113 168 L112 130 Z",
  square: "M86 130 L85 168 Q100 177 115 168 L114 130 Z",
  narrow: "M89 130 L89 168 Q100 175 111 168 L111 130 Z",
  child: "M91 136 L91 170 Q100 176 109 170 L109 136 Z",
};

const mirror = "translate(200 0) scale(-1 1)";

// ── shared features ─────────────────────────────────────────────────────────

function Brows({ c, width }: { c: Ctx; width: number }) {
  const y = 92 + c.fy;
  const shapes: Record<Expression, [number, number, number]> = {
    // outerY, ctrlY, innerY
    neutral: [y + 1, y - 3, y],
    worried: [y + 2, y - 2, y - 5],
    happy: [y - 1, y - 6, y - 2],
    grim: [y - 3, y - 2, y + 3],
  };
  const [o, m, i] = shapes[c.expr];
  const d = `M77 ${o} Q85 ${m} 93 ${i}`;
  const color = c.p.browColor ?? c.p.hair[1];
  return (
    <g stroke={color} strokeWidth={width} strokeLinecap="round" fill="none">
      <path d={d} />
      <path d={d} transform={mirror} />
    </g>
  );
}

function Eyes({ c, scale, blinkDelay }: { c: Ctx; scale: number; blinkDelay: number }) {
  const y = 102 + c.fy;
  const ry = { neutral: 4.2, worried: 4.6, happy: 2.9, grim: 3.1 }[c.expr] * scale;
  const rx = 6.4 * scale;
  const lookY = c.expr === "worried" ? -0.7 : c.expr === "grim" ? 0.3 : 0;
  const eye = (cx: number) => (
    <g key={cx}>
      <ellipse cx={cx} cy={y} rx={rx} ry={ry} fill="#c9bfb0" />
      <circle cx={cx + (cx < 100 ? 0.6 : -0.6)} cy={y + lookY} r={3.4 * scale} fill={c.p.iris} />
      <circle cx={cx + (cx < 100 ? 0.6 : -0.6)} cy={y + lookY} r={1.7 * scale} fill="#120c0a" />
      <circle cx={cx + 1.4} cy={y + lookY - 1.3} r={0.75 * scale} fill="#fff4dc" opacity={0.8} />
      <path
        d={`M${cx - rx - 0.6} ${y + 0.4} Q${cx} ${y - ry - 2.2} ${cx + rx + 0.6} ${y - 0.6}`}
        stroke="#2a1812"
        strokeWidth={1.5}
        fill="none"
        strokeLinecap="round"
      />
      {c.expr === "happy" && (
        <path d={`M${cx - rx + 1} ${y + ry + 0.6} Q${cx} ${y + ry - 1.6} ${cx + rx - 1} ${y + ry + 0.6}`} stroke={c.p.skin[2]} strokeWidth={1} fill="none" opacity={0.6} />
      )}
    </g>
  );
  return (
    <g className="np-blink" style={{ animationDelay: `${blinkDelay}s` }}>
      {eye(86)}
      {eye(114)}
    </g>
  );
}

/** Weathering shared by every face: sunken sockets, hollow cheeks, creases. */
function Grit({ c, child }: { c: Ctx; child: boolean }) {
  const fy = c.fy;
  const shade = c.p.skin[2];
  return (
    <g>
      <g fill={shade} opacity={child ? 0.22 : 0.32}>
        <ellipse cx={86} cy={100 + fy} rx={10} ry={7} />
        <ellipse cx={114} cy={100 + fy} rx={10} ry={7} />
      </g>
      {!child && (
        <g>
          <path d={`M72 ${110 + fy} C76 ${122 + fy} 82 ${128 + fy} 88 ${134 + fy} C84 ${124 + fy} 80 ${118 + fy} 79 ${110 + fy} Z`} fill={shade} opacity={0.2} />
          <path d={`M128 ${110 + fy} C124 ${122 + fy} 118 ${128 + fy} 112 ${134 + fy} C116 ${124 + fy} 120 ${118 + fy} 121 ${110 + fy} Z`} fill={shade} opacity={0.2} />
          <g stroke={shade} strokeWidth={0.9} fill="none" opacity={0.55} strokeLinecap="round">
            <path d={`M80 ${108 + fy} Q86 ${111 + fy} 92 ${108.5 + fy}`} />
            <path d={`M108 ${108.5 + fy} Q114 ${111 + fy} 120 ${108 + fy}`} />
            <path d={`M93 ${117 + fy} Q89 ${124 + fy} 91 ${130 + fy}`} />
            <path d={`M107 ${117 + fy} Q111 ${124 + fy} 109 ${130 + fy}`} />
          </g>
        </g>
      )}
    </g>
  );
}

function Nose({ c }: { c: Ctx }) {
  const fy = c.fy;
  return (
    <g>
      <path d={`M101 ${104 + fy} Q97 ${115 + fy} 98.5 ${118.5 + fy} Q101 ${120.5 + fy} 104.5 ${118 + fy}`} stroke={c.p.skin[2]} strokeWidth={1.4} fill="none" strokeLinecap="round" opacity={0.75} />
      <ellipse cx={102} cy={111 + fy} rx={1.4} ry={4} fill="#fff" opacity={0.18} />
    </g>
  );
}

function Mouth({ c, talking, dy, small }: { c: Ctx; talking: boolean; dy: number; small: boolean }) {
  const y = 128 + c.fy + dy;
  const w = small ? 0.75 : 1;
  if (talking) {
    const rx = (c.expr === "happy" ? 6.6 : 5.4) * w;
    return (
      <g className="np-talk">
        <ellipse cx={100} cy={y + 1} rx={rx} ry={3.8 * w} fill="#3b1416" />
        <path d={`M${100 - rx + 1.6} ${y - 1.4} Q100 ${y - 0.6} ${100 + rx - 1.6} ${y - 1.4} L${100 + rx - 2.2} ${y} Q100 ${y + 0.6} ${100 - rx + 2.2} ${y} Z`} fill="#efe6da" opacity={0.85} />
        <ellipse cx={100} cy={y + 3} rx={rx * 0.55} ry={1.4 * w} fill="#a9444a" />
        <ellipse cx={100} cy={y + 1} rx={rx} ry={3.8 * w} fill="none" stroke={c.p.lip} strokeWidth={1.2} />
      </g>
    );
  }
  const paths: Record<Expression, string> = {
    neutral: `M${100 - 8 * w} ${y} Q100 ${y + 2.2} ${100 + 8 * w} ${y}`,
    worried: `M${100 - 7 * w} ${y + 2} Q100 ${y - 2.4} ${100 + 7 * w} ${y + 2}`,
    happy: `M${100 - 8 * w} ${y - 0.6} Q${100 + 1} ${y + 3.6} ${100 + 8.5 * w} ${y - 1.8}`,
    grim: `M${100 - 8 * w} ${y + 0.6} L${100 + 8 * w} ${y + 0.6}`,
  };
  return (
    <g>
      <path d={paths[c.expr]} stroke={c.p.lip} strokeWidth={2} fill="none" strokeLinecap="round" />
      <ellipse cx={100} cy={y + 4.2} rx={4.5 * w} ry={1.2} fill="#fff" opacity={0.07} />
    </g>
  );
}

// ── per-character art ───────────────────────────────────────────────────────

const BASE_TORSO = "M100 160 C80 160 66 164 52 170 C34 177 24 192 20 215 L16 240 L184 240 L180 215 C176 192 166 177 148 170 C134 164 120 160 100 160 Z";

function LinGrad({ id, from, to, x2 = 0, y2 = 1 }: { id: string; from: string; to: string; x2?: number; y2?: number }) {
  return (
    <linearGradient id={id} x1={0} y1={0} x2={x2} y2={y2}>
      <stop offset="0" stopColor={from} />
      <stop offset="1" stopColor={to} />
    </linearGradient>
  );
}

function Strands({ d, color, opacity = 0.35, width = 0.8 }: { d: string[]; color: string; opacity?: number; width?: number }) {
  return (
    <g stroke={color} strokeWidth={width} fill="none" opacity={opacity} strokeLinecap="round">
      {d.map((s, i) => (
        <path key={i} d={s} />
      ))}
    </g>
  );
}

const SPECS: Record<PortraitKey, Spec> = {
  // ── Ilse Varrow, the worried mother ──────────────────────────────────────
  mother: {
    palette: {
      skin: ["#d9b49a", "#a87c64", "#5e3f31"],
      hair: ["#5e3020", "#2a140c"],
      iris: "#56664a",
      lip: "#8a4e4c",
      blush: "#a8665e",
      accent: "#b07a6e",
      bg: ["#1e1316", "#050304"],
    },
    head: "default",
    blinkDelay: 0.4,
    shoulderRim: "M120 162 C148 166 170 178 178 206",
    back: ({ id, p }) => (
      <g>
        <defs>
          <LinGrad id={id("mhair")} from={p.hair[0]} to={p.hair[1]} />
        </defs>
        <path d="M64 96 C56 122 54 150 62 172 C66 180 76 182 82 176 L86 118 Z" fill={`url(#${id("mhair")})`} />
        <path d="M64 96 C56 122 54 150 62 172 C66 180 76 182 82 176 L86 118 Z" fill={`url(#${id("mhair")})`} transform={mirror} />
        <Strands d={["M62 120 C60 140 62 156 68 172", "M70 118 C68 138 70 154 74 170"]} color={p.hair[1]} />
      </g>
    ),
    torso: ({ id }) => (
      <g>
        <defs>
          <LinGrad id={id("bod")} from="#8c7b62" to="#2e261c" />
          <LinGrad id={id("shawlL")} from="#4a3c4c" to="#151017" />
          <LinGrad id={id("shawlR")} from="#3e3240" to="#0f0b10" />
        </defs>
        <path d={BASE_TORSO} fill={`url(#${id("bod")})`} />
        <path d="M86 166 Q100 184 114 166" stroke="#7a6444" strokeWidth={1.6} fill="none" />
        <path d="M178 240 C174 200 160 178 130 168 C116 164 108 166 102 172 L88 240 Z" fill={`url(#${id("shawlR")})`} />
        <path d="M22 240 C26 200 40 178 70 168 C84 164 92 166 98 172 L112 240 Z" fill={`url(#${id("shawlL")})`} />
        <Strands d={["M40 214 C56 204 72 204 88 212", "M34 228 C54 218 76 218 96 228", "M48 196 C60 190 72 190 84 196"]} color="#c9a8d6" opacity={0.25} width={1} />
        <g fill="#c9a8d6" opacity={0.5}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <circle key={i} cx={97 + i * 2.6} cy={182 + i * 10} r={1.1} />
          ))}
        </g>
      </g>
    ),
    faceUnder: ({ fy }) => <ellipse cx={79} cy={119 + fy} rx={5} ry={2.4} fill="#fff" opacity={0.22} transform={`rotate(-18 79 ${119 + fy})`} />,
    frontHair: ({ id, p }) => (
      <g>
        <defs>
          <LinGrad id={id("kerch")} from="#6e4c4c" to="#2a1719" />
        </defs>
        <Strands d={["M84 78 C80 86 79 92 80 97", "M118 78 C122 88 122 96 120 102"]} color={p.hair[0]} opacity={0.75} width={1.3} />
        <Strands d={["M90 77 C88 82 88 85 89 88"]} color={p.hair[1]} opacity={0.7} width={1} />
        <path d="M136 90 C150 98 152 116 146 130 C141 120 137 110 132 100 Z" fill={`url(#${id("kerch")})`} />
        <path d="M134 92 C146 94 154 104 156 118 C148 110 140 104 132 100 Z" fill="#3e2426" />
        <path d="M62 100 C60 70 76 50 100 48 C124 50 140 70 138 100 C134 88 126 80 116 77 C106 74 94 74 84 77 C74 80 66 88 62 100 Z" fill={`url(#${id("kerch")})`} />
        <ellipse cx={136} cy={92} rx={5.5} ry={4.5} fill="#4f3032" />
        <path d="M64 98 C70 84 84 76 100 75 C116 76 130 84 136 98" stroke="#9a7a72" strokeWidth={1.4} fill="none" opacity={0.6} />
        <Strands d={["M78 62 C88 58 100 58 112 62", "M72 72 C86 66 112 66 126 70", "M96 50 C104 56 108 64 110 74"]} color="#4e1d27" opacity={0.45} width={1.1} />
      </g>
    ),
    faceOver: ({ expr, fy }) =>
      expr === "worried" ? (
        <g opacity={0.75}>
          <path d={`M84 ${107 + fy} C83 ${112 + fy} 84 ${116 + fy} 83 ${120 + fy}`} stroke="#bfe3ff" strokeWidth={1.3} fill="none" strokeLinecap="round" />
          <circle cx={83} cy={121.5 + fy} r={1.3} fill="#dff1ff" />
        </g>
      ) : null,
  },

  // ── Captain Hadrik Thorne ────────────────────────────────────────────────
  captain: {
    palette: {
      skin: ["#c9a081", "#93694e", "#4e3324"],
      hair: ["#8a8b8e", "#3e3f43"],
      iris: "#5d7482",
      lip: "#7a4a40",
      blush: "#8f5a4a",
      accent: "#7d9688",
      bg: ["#121a16", "#030504"],
      browColor: "#6d6f75",
      browWidth: 3.8,
    },
    head: "square",
    blinkDelay: 1.7,
    shoulderRim: "M126 160 C156 162 182 176 192 210",
    torso: ({ id }) => (
      <g>
        <defs>
          <LinGrad id={id("cloak")} from="#26372c" to="#070c09" />
          <LinGrad id={id("steel")} from="#a4abb1" to="#2c3238" />
          <LinGrad id={id("steel2")} from="#7f878e" to="#1e2328" />
        </defs>
        <path d="M100 158 C74 158 52 164 36 172 C16 182 8 200 6 222 L4 240 L196 240 L194 222 C192 200 184 182 164 172 C148 164 126 158 100 158 Z" fill={`url(#${id("cloak")})`} />
        <Strands d={["M40 190 C44 210 46 226 44 240", "M64 182 C66 204 66 224 64 240", "M150 196 C152 214 152 228 150 240"]} color="#0b140e" opacity={0.6} width={1.6} />
        <path d="M46 184 L58 176 L168 240 L148 240 Z" fill="#5b3b22" />
        <path d="M46 184 L58 176 L168 240 L148 240 Z" fill="none" stroke="#2e1d10" strokeWidth={1} />
        <rect x={90} y={200} width={14} height={10} rx={1.5} fill="none" stroke="#d4a24c" strokeWidth={2} transform="rotate(30 97 205)" />
        <path d="M70 168 C76 188 88 196 100 197 C112 196 124 188 130 168 C122 176 112 180 100 180 C88 180 78 176 70 168 Z" fill={`url(#${id("steel2")})`} stroke="#2b3036" strokeWidth={0.8} />
        <path d="M76 160 C80 176 90 184 100 185 C110 184 120 176 124 160 C116 166 108 168 100 168 C92 168 84 166 76 160 Z" fill={`url(#${id("steel")})`} stroke="#2b3036" strokeWidth={0.8} />
        <path d="M80 166 C88 174 112 174 120 166" stroke="#fff" strokeWidth={0.8} fill="none" opacity={0.5} />
        <g fill="#d4a24c">
          <circle cx={80} cy={174} r={1.3} />
          <circle cx={120} cy={174} r={1.3} />
          <circle cx={100} cy={190} r={1.3} />
        </g>
        <path d="M134 182 C154 176 180 184 194 206 C182 200 168 202 158 208 C154 198 146 188 134 182 Z" fill={`url(#${id("steel2")})`} stroke="#22272c" strokeWidth={0.9} />
        <path d="M130 168 C150 160 176 166 188 186 C178 184 166 186 156 192 C150 182 140 174 130 168 Z" fill={`url(#${id("steel")})`} stroke="#22272c" strokeWidth={0.9} />
        <path d="M136 170 C152 166 172 170 182 182" stroke="#fff" strokeWidth={0.9} fill="none" opacity={0.55} />
        <circle cx={60} cy={180} r={4} fill="#d4a24c" stroke="#7a521c" strokeWidth={1} />
      </g>
    ),
    faceUnder: ({ p }) => (
      <path d="M68 114 C70 132 84 147 100 149 C116 147 130 132 132 114 C128 126 120 134 112 137 C106 133 94 133 88 137 C80 134 72 126 68 114 Z" fill={p.hair[1]} opacity={0.5} />
    ),
    frontHair: ({ id, p }) => (
      <g>
        <defs>
          <LinGrad id={id("chair")} from={p.hair[0]} to={p.hair[1]} />
        </defs>
        <path d="M63 94 C61 70 77 53 100 52 C124 53 139 70 137 94 C133 80 127 72 118 69 C110 72 104 68 100 70 C94 67 88 72 82 69 C73 72 67 80 63 94 Z" fill={`url(#${id("chair")})`} />
        <path d="M63 92 L64 108 L67.5 108 L68 90 Z" fill={p.hair[1]} />
        <path d="M63 92 L64 108 L67.5 108 L68 90 Z" fill={p.hair[1]} transform={mirror} />
        <Strands d={["M76 60 l2 6", "M86 56 l1 6", "M96 54 l0 6", "M106 54 l-1 6", "M116 57 l-2 6", "M124 62 l-2 6"]} color="#e6e8eb" opacity={0.5} width={1} />
      </g>
    ),
    faceOver: ({ fy }) => (
      <g>
        <path d={`M88 ${124 + fy} C92 ${120.5 + fy} 97 ${120.5 + fy} 100 ${122.5 + fy} C103 ${120.5 + fy} 108 ${120.5 + fy} 112 ${124 + fy} C109 ${126.5 + fy} 104 ${125.5 + fy} 100 ${124.5 + fy} C96 ${125.5 + fy} 91 ${126.5 + fy} 88 ${124 + fy} Z`} fill="#77797e" />
        <path d={`M79 ${88 + fy} L91 ${114 + fy}`} stroke="#c9897a" strokeWidth={1.8} strokeLinecap="round" />
        <g stroke="#c9897a" strokeWidth={1} opacity={0.8}>
          <path d={`M81 ${95 + fy} l4 -1.5`} />
          <path d={`M85 ${104 + fy} l4 -1.5`} />
        </g>
      </g>
    ),
  },

  // ── Brother Osric, the nervous acolyte ───────────────────────────────────
  acolyte: {
    palette: {
      skin: ["#d8c2b0", "#a68a76", "#5a4436"],
      hair: ["#4e3a28", "#221810"],
      iris: "#6e5a36",
      lip: "#8e5a54",
      blush: "#a4706a",
      accent: "#8e7cc8",
      bg: ["#16122a", "#04030a"],
    },
    head: "narrow",
    blinkDelay: 0.9,
    shoulderRim: "M118 164 C144 168 164 180 172 210",
    torso: ({ id }) => (
      <g>
        <defs>
          <LinGrad id={id("robe")} from="#2e2852" to="#0a0816" />
          <LinGrad id={id("cowl")} from="#3e3668" to="#120f24" />
          <radialGradient id={id("sun")}>
            <stop offset="0" stopColor="#fff3c4" />
            <stop offset="0.5" stopColor="#f3d27a" />
            <stop offset="1" stopColor="#8a5a1c" />
          </radialGradient>
        </defs>
        <path d="M100 162 C82 162 68 166 56 172 C40 180 30 196 26 218 L24 240 L176 240 L174 218 C170 196 160 180 144 172 C132 166 118 162 100 162 Z" fill={`url(#${id("robe")})`} />
        <Strands d={["M70 196 C72 214 72 228 70 240", "M130 196 C128 214 128 228 130 240", "M100 200 L100 240"]} color="#0c0820" opacity={0.6} width={1.4} />
        <path d="M86 166 C90 174 110 174 114 166 L112 161 C108 168 92 168 88 161 Z" fill="#9c968a" />
        <path d="M64 172 C70 158 130 158 136 172 C140 186 120 194 100 194 C80 194 60 186 64 172 Z" fill={`url(#${id("cowl")})`} />
        <Strands d={["M70 178 C84 186 116 186 130 178", "M74 172 C86 178 114 178 126 172"]} color="#1d1540" opacity={0.6} width={1.2} />
        <path d="M86 188 L100 214 L114 188" stroke="#d4a24c" strokeWidth={1} fill="none" />
        <g transform="translate(100 216)">
          {[0, 45, 90, 135].map((a) => (
            <rect key={a} x={-0.8} y={-9} width={1.6} height={18} fill="#f3d27a" transform={`rotate(${a})`} opacity={0.85} />
          ))}
          <circle r={5} fill={`url(#${id("sun")})`} stroke="#8a5a1c" strokeWidth={0.6} />
        </g>
      </g>
    ),
    frontHair: ({ id, p }) => (
      <g>
        <defs>
          <LinGrad id={id("ahair")} from={p.hair[0]} to={p.hair[1]} />
        </defs>
        <path d="M68 99 C66 70 80 54 100 54 C120 54 134 70 132 99 C129 90 124 84 118 81 C111 86 104 84 100 80 C96 84 88 86 81 81 C75 85 70 91 68 99 Z" fill={`url(#${id("ahair")})`} />
        <Strands d={["M82 64 C84 72 84 78 82 82", "M92 58 C94 68 94 76 92 84", "M108 58 C106 68 106 76 108 84", "M118 64 C116 72 116 78 118 82"]} color={p.hair[1]} opacity={0.6} width={1} />
        <path d="M80 60 C90 55 110 55 120 60" stroke="#c7a684" strokeWidth={1.2} fill="none" opacity={0.5} />
      </g>
    ),
    faceOver: ({ id, expr, fy }) => (
      <g>
        <defs>
          <linearGradient id={id("glass")} x1={0} y1={0} x2={1} y2={1}>
            <stop offset="0" stopColor="#ffffff" stopOpacity={0.28} />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity={0.04} />
            <stop offset="1" stopColor="#c8b8ff" stopOpacity={0.16} />
          </linearGradient>
        </defs>
        <g stroke="#d4a24c" strokeWidth={1.4} fill={`url(#${id("glass")})`}>
          <circle cx={86} cy={102 + fy} r={8.6} />
          <circle cx={114} cy={102 + fy} r={8.6} />
        </g>
        <g stroke="#d4a24c" strokeWidth={1.3} fill="none">
          <path d={`M94.4 ${101 + fy} Q100 ${97.5 + fy} 105.6 ${101 + fy}`} />
          <path d={`M77.4 ${100 + fy} L70 ${98 + fy}`} />
          <path d={`M122.6 ${100 + fy} L130 ${98 + fy}`} />
        </g>
        <g stroke="#fff" strokeWidth={1} fill="none" opacity={0.7} strokeLinecap="round">
          <path d={`M81 ${97 + fy} q2 -2 5 -2`} />
          <path d={`M109 ${97 + fy} q2 -2 5 -2`} />
        </g>
        {(expr === "worried" || expr === "grim") && (
          <path d={`M127 ${80 + fy} C124 ${85 + fy} 124 ${88 + fy} 127 ${88.6 + fy} C130 ${88 + fy} 130 ${85 + fy} 127 ${80 + fy} Z`} fill="#cfeaff" opacity={0.85} />
        )}
      </g>
    ),
  },

  // ── Brunhild Kask, the quartermaster ─────────────────────────────────────
  quartermaster: {
    palette: {
      skin: ["#d2a587", "#9e7058", "#563828"],
      hair: ["#8e6038", "#3e2412"],
      iris: "#4a6670",
      lip: "#86463e",
      blush: "#a05a4a",
      accent: "#b88452",
      bg: ["#1c130b", "#050302"],
    },
    head: "default",
    blinkDelay: 2.3,
    shoulderRim: "M120 162 C148 166 170 178 178 206",
    back: ({ p }) => <circle cx={100} cy={58} r={14} fill={p.hair[1]} />,
    torso: ({ id }) => (
      <g>
        <defs>
          <LinGrad id={id("linen")} from="#8a7c64" to="#2a241a" />
          <LinGrad id={id("leather")} from="#5e3c22" to="#1c0f06" />
          <LinGrad id={id("band")} from="#6e2a22" to="#2a0c08" />
        </defs>
        <path d={BASE_TORSO} fill={`url(#${id("linen")})`} />
        <Strands d={["M40 196 C46 190 52 188 58 190", "M160 196 C154 190 148 188 142 190", "M30 214 C40 206 52 204 62 208", "M170 214 C160 206 148 204 138 208"]} color="#6f6249" opacity={0.6} width={1.2} />
        <path d="M76 188 L62 166 L70 163 L86 188 Z" fill={`url(#${id("leather")})`} />
        <path d="M76 188 L62 166 L70 163 L86 188 Z" fill={`url(#${id("leather")})`} transform={mirror} />
        <path d="M74 186 L126 186 L132 240 L68 240 Z" fill={`url(#${id("leather")})`} />
        <path d="M78 190 L122 190 L127 238 L73 238 Z" fill="none" stroke="#d9b48a" strokeWidth={0.8} strokeDasharray="2 2" opacity={0.6} />
        <path d="M88 206 h24 v16 h-24 Z" fill="#3a1f0c" />
        <path d="M95 206 L93 194 L96 194 L98 206 Z" fill="#c9a26c" />
        <path d="M104 206 L108 192 L110 193 L107 206 Z" fill="#efe9dc" />
        <path d="M84 160 C90 170 110 170 116 160 L120 166 C110 179 90 179 80 166 Z" fill={`url(#${id("band")})`} />
        <path d="M95 172 L105 172 L100 186 Z" fill="#8f2a20" />
      </g>
    ),
    faceUnder: ({ p, fy }) => (
      <g fill={p.skin[2]} opacity={0.45}>
        {[
          [84, 113], [88, 115], [80, 116], [86, 118], [116, 113], [112, 115], [120, 116], [114, 118], [97, 112], [103, 112],
        ].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y + fy} r={0.75} />
        ))}
      </g>
    ),
    frontHair: ({ id, p }) => {
      const braid: ReactNode[] = [];
      for (let i = 0; i <= 11; i++) {
        const a = Math.PI * (1.08 + (i / 11) * 0.84);
        const x = 100 + Math.cos(a) * 36;
        const y = 90 + Math.sin(a) * 34;
        const deg = (a * 180) / Math.PI + 90;
        braid.push(
          <ellipse key={i} cx={x} cy={y} rx={6.4} ry={4.4} transform={`rotate(${deg} ${x} ${y})`} fill={`url(#${id("qhair")})`} stroke={p.hair[1]} strokeWidth={0.8} />,
        );
      }
      return (
        <g>
          <defs>
            <LinGrad id={id("qhair")} from="#a8774a" to={p.hair[1]} />
          </defs>
          <path d="M66 97 C64 70 80 56 100 56 C120 56 136 70 134 97 C130 83 120 75 108 73 L100 79 L92 73 C80 75 70 83 66 97 Z" fill={`url(#${id("qhair")})`} />
          <Strands d={["M92 74 C84 78 76 84 70 92", "M108 74 C116 78 124 84 130 92"]} color={p.hair[1]} opacity={0.6} width={1} />
          {braid}
          <path d="M134 104 C140 88 146 72 156 56 C150 72 146 86 138 104 Z" fill="#a8a194" stroke="#6e685e" strokeWidth={0.6} />
          <path d="M136 104 L154 58" stroke="#8d8576" strokeWidth={0.7} />
          <path d="M154 58 L157 53" stroke="#2a2220" strokeWidth={1.6} strokeLinecap="round" />
        </g>
      );
    },
    faceOver: ({ fy }) => <circle cx={133.5} cy={114 + fy} r={2.6} fill="none" stroke="#e8c26a" strokeWidth={1.2} />,
  },

  // ── Old Selwyn, the shrine-keeper ────────────────────────────────────────
  keeper: {
    palette: {
      skin: ["#cfb49c", "#9a7c66", "#4e3a2c"],
      hair: ["#cfccc4", "#77736a"],
      iris: "#7e98a6",
      lip: "#7e5446",
      blush: "#9a6a5a",
      accent: "#8aa4b8",
      bg: ["#10161e", "#030406"],
      browColor: "#d8d4cc",
      browWidth: 4.2,
    },
    head: "default",
    mouthDy: 2,
    blinkDelay: 3.1,
    shoulderRim: "M120 162 C148 166 170 178 178 206",
    back: ({ id }) => (
      <g>
        <defs>
          <LinGrad id={id("collar")} from="#344050" to="#0c1016" />
        </defs>
        <path d="M48 204 C42 160 50 118 66 100 L78 150 L122 150 L134 100 C150 118 158 160 152 204 Z" fill={`url(#${id("collar")})`} />
        <path d="M48 204 C42 160 50 118 66 100 M152 204 C158 160 150 118 134 100" stroke="#d4a24c" strokeWidth={1.8} fill="none" />
        <g fill="#d4a24c" opacity={0.8}>
          {[[54, 140], [52, 165], [58, 118], [146, 140], [148, 165], [142, 118]].map(([x, y], i) => (
            <path key={i} d={`M${x} ${y - 3} L${x + 2.4} ${y} L${x} ${y + 3} L${x - 2.4} ${y} Z`} />
          ))}
        </g>
        <path d="M64 96 C56 104 56 120 62 134 C64 122 66 110 68 100 Z" fill="#bdb9b0" />
        <path d="M64 96 C56 104 56 120 62 134 C64 122 66 110 68 100 Z" fill="#bdb9b0" transform={mirror} />
      </g>
    ),
    torso: ({ id }) => (
      <g>
        <defs>
          <LinGrad id={id("krobe")} from="#46546a" to="#11161f" />
        </defs>
        <path d={BASE_TORSO} fill={`url(#${id("krobe")})`} />
        <path d="M78 164 L100 206 L122 164 Z" fill="#1e2734" />
        <path d="M78 164 L100 206 L122 164" stroke="#d4a24c" strokeWidth={3} fill="none" strokeLinejoin="round" />
        <Strands d={["M50 190 C54 210 56 226 54 240", "M150 190 C146 210 144 226 146 240"]} color="#121821" opacity={0.6} width={1.4} />
      </g>
    ),
    faceUnder: ({ id, p, fy }) => (
      <g>
        <defs>
          <LinGrad id={id("beard")} from="#d6d2c8" to="#6e695e" />
        </defs>
        <ellipse cx={90} cy={67} rx={12} ry={6} fill="#fff" opacity={0.22} />
        <Strands d={[`M84 ${80 + fy} Q100 ${76 + fy} 116 ${80 + fy}`, `M86 ${85 + fy} Q100 ${82 + fy} 114 ${85 + fy}`, `M74 ${104 + fy} l-3 2`, `M74 ${100 + fy} l-3 -1`, `M126 ${104 + fy} l3 2`, `M126 ${100 + fy} l3 -1`]} color={p.skin[2]} opacity={0.5} width={0.9} />
        <path d={`M72 ${112 + fy} C70 130 76 146 84 160 C88 180 92 205 100 230 C108 205 112 180 116 160 C124 146 130 130 128 ${112 + fy} C124 124 118 132 110 134 C106 136 103 137 100 137 C97 137 94 136 90 134 C82 132 76 124 72 ${112 + fy} Z`} fill={`url(#${id("beard")})`} />
        <Strands d={["M84 140 C88 160 92 180 98 210", "M100 140 L100 220", "M116 140 C112 160 108 180 102 210", "M78 132 C80 146 84 156 88 166", "M122 132 C120 146 116 156 112 166"]} color="#9a9488" opacity={0.55} width={0.8} />
      </g>
    ),
    faceOver: ({ fy }) => (
      <path d={`M85 ${125 + fy} C90 ${119.5 + fy} 96 ${119.5 + fy} 100 ${122 + fy} C104 ${119.5 + fy} 110 ${119.5 + fy} 115 ${125 + fy} C111 ${127.5 + fy} 105 ${127 + fy} 100 ${125.4 + fy} C95 ${127 + fy} 89 ${127.5 + fy} 85 ${125 + fy} Z`} fill="#c8c4ba" />
    ),
    over: ({ id }) => (
      <g style={{ mixBlendMode: "screen" }}>
        <defs>
          <radialGradient id={id("lantern")}>
            <stop offset="0" stopColor="#ffb347" stopOpacity={0.55} />
            <stop offset="1" stopColor="#ffb347" stopOpacity={0} />
          </radialGradient>
        </defs>
        <ellipse className="np-flicker" cx={52} cy={214} rx={74} ry={64} fill={`url(#${id("lantern")})`} />
      </g>
    ),
  },

  // ── Old Mother Wren, the wandering crone ─────────────────────────────────
  crone: {
    palette: {
      skin: ["#b4a28c", "#7e6e5c", "#3e3428"],
      hair: ["#ece8e0", "#9a948a"],
      iris: "#f3d27a",
      lip: "#7a5450",
      blush: "#a07466",
      accent: "#c8a2ff",
      bg: ["#140b19", "#030104"],
    },
    head: "default",
    glowEyes: true,
    blinkDelay: 2.0,
    shoulderRim: "M126 152 C156 158 180 176 190 214",
    headCrop: "50 46 100 100",
    back: ({ id }) => (
      <g>
        <defs>
          <LinGrad id={id("hood")} from="#33203a" to="#0a050c" />
        </defs>
        <path d="M38 240 C34 190 42 130 58 92 C68 62 86 42 100 38 C114 42 132 62 142 92 C158 130 166 190 162 240 Z" fill={`url(#${id("hood")})`} />
      </g>
    ),
    torso: ({ id }) => (
      <g>
        <defs>
          <LinGrad id={id("cloak")} from="#2a1a30" to="#08040a" />
        </defs>
        <path d="M100 150 C70 150 44 160 30 176 C16 192 10 214 8 240 L192 240 C190 214 184 192 170 176 C156 160 130 150 100 150 Z" fill={`url(#${id("cloak")})`} />
        <path d="M40 200 h22 v18 h-22 Z" fill="#3a2c3e" transform="rotate(-8 51 209)" />
        <path d="M40 200 h22 v18 h-22 Z" fill="none" stroke="#8b7b66" strokeWidth={0.8} strokeDasharray="2 2" transform="rotate(-8 51 209)" />
        <path d="M140 214 h18 v16 h-18 Z" fill="#2e2036" transform="rotate(10 149 222)" />
        <path d="M140 214 h18 v16 h-18 Z" fill="none" stroke="#8b7b66" strokeWidth={0.8} strokeDasharray="2 2" transform="rotate(10 149 222)" />
        <path d="M60 184 Q100 210 140 184" stroke="#8b7b66" strokeWidth={1} fill="none" />
        <g fill="#e8dcc4" stroke="#6b5e4c" strokeWidth={0.5}>
          {[[70, 191, -30], [82, 197, -15], [100, 200, 0], [118, 197, 15], [130, 191, 30]].map(([x, y, r], i) => (
            <ellipse key={i} cx={x} cy={y} rx={2.2} ry={3.6} transform={`rotate(${r} ${x} ${y})`} />
          ))}
        </g>
        <path d="M100 200 C96 212 96 222 100 232 C104 222 104 212 100 200 Z" fill="#6c4d84" />
        <path d="M100 202 L100 232" stroke="#d8c7ef" strokeWidth={0.6} />
      </g>
    ),
    faceUnder: ({ p, fy }) => (
      <g>
        <Strands d={[`M88 ${132 + fy} q-3 4 -1 8`, `M112 ${132 + fy} q3 4 1 8`, `M90 ${140 + fy} q10 3 20 0`]} color={p.skin[2]} opacity={0.6} width={0.9} />
        <circle cx={111} cy={136 + fy} r={1.3} fill={p.skin[2]} />
      </g>
    ),
    faceOver: ({ id, p, expr, fy }) => {
      const ey = 102 + fy;
      const ry = expr === "grim" ? 1.3 : expr === "happy" ? 1.6 : 2.3;
      return (
        <g>
          <defs>
            <linearGradient id={id("shade")} x1={0} y1={0} x2={0} y2={1}>
              <stop offset="0" stopColor="#05020a" stopOpacity={0.97} />
              <stop offset="0.62" stopColor="#05020a" stopOpacity={0.85} />
              <stop offset="1" stopColor="#05020a" stopOpacity={0} />
            </linearGradient>
            <radialGradient id={id("eyeGlow")}>
              <stop offset="0" stopColor="#fff7d6" />
              <stop offset="0.45" stopColor="#f3d27a" />
              <stop offset="1" stopColor="#c8a2ff" stopOpacity={0} />
            </radialGradient>
            <LinGrad id={id("hoodF")} from="#3c2644" to="#0e0711" />
            <clipPath id={id("faceClip")}>
              <path d={HEAD_PATHS.default} />
            </clipPath>
            <filter id={id("blur")} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation={2.2} />
            </filter>
          </defs>
          <rect x={60} y={56} width={80} height={70} fill={`url(#${id("shade")})`} clipPath={`url(#${id("faceClip")})`} />
          <path d={`M100 ${101 + fy} C98 ${110 + fy} 94.5 ${118 + fy} 96.5 ${122 + fy} C99 ${124.5 + fy} 103 ${123 + fy} 105.5 ${120.5 + fy} C103 ${117 + fy} 102 ${110 + fy} 100 ${101 + fy} Z`} fill={p.skin[1]} />
          <path d={`M99.5 ${108 + fy} C98.5 ${113 + fy} 97.5 ${117 + fy} 98 ${120 + fy}`} stroke="#e8d6c0" strokeWidth={0.8} fill="none" opacity={0.6} />
          <Strands d={["M70 104 C66 120 66 134 70 150", "M75 100 C70 114 72 128 75 140", "M130 104 C134 120 134 134 130 150", "M125 100 C130 114 128 128 125 140"]} color="#e9e5dc" opacity={0.85} width={1.1} />
          <path d="M50 152 C48 110 60 68 100 56 C140 68 152 110 150 152 C144 122 134 98 121 90 C113 86 106 84.5 100 84.5 C94 84.5 87 86 79 90 C66 98 56 122 50 152 Z" fill={`url(#${id("hoodF")})`} />
          <path d="M79 90 C87 86 94 84.5 100 84.5 C106 84.5 113 86 121 90" stroke="#8a6a9a" strokeWidth={1} fill="none" opacity={0.7} />
          <g className="np-glow">
            <circle cx={86} cy={ey} r={8} fill={p.accent} opacity={0.45} filter={`url(#${id("blur")})`} />
            <circle cx={114} cy={ey} r={8} fill={p.accent} opacity={0.45} filter={`url(#${id("blur")})`} />
          </g>
          <g className="np-blink" style={{ animationDelay: "2s" }}>
            <ellipse cx={86} cy={ey} rx={5.4} ry={ry} fill={`url(#${id("eyeGlow")})`} transform={`rotate(8 86 ${ey})`} />
            <ellipse cx={114} cy={ey} rx={5.4} ry={ry} fill={`url(#${id("eyeGlow")})`} transform={`rotate(-8 114 ${ey})`} />
            <circle cx={86} cy={ey} r={1} fill="#fff" />
            <circle cx={114} cy={ey} r={1} fill="#fff" />
          </g>
          <g transform="translate(138 120)">
            <path d="M0 0 L0 22" stroke="#8b7b66" strokeWidth={0.7} />
            <ellipse cx={0} cy={24} rx={2} ry={3.2} fill="#e8dcc4" />
            <path d="M0 26 C-3 34 -3 42 0 50 C3 42 3 34 0 26 Z" fill="#7b5a92" />
          </g>
        </g>
      );
    },
  },

  // ── Liesel, the lost girl ────────────────────────────────────────────────
  daughter: {
    palette: {
      skin: ["#d6c0ae", "#a48a78", "#5a463a"],
      hair: ["#7a5a34", "#2e2010"],
      iris: "#4e3a26",
      lip: "#8e5e58",
      blush: "#9a6e66",
      accent: "#a0706a",
      bg: ["#17110c", "#040302"],
    },
    head: "child",
    fy: 6,
    eyeScale: 1.06,
    blinkDelay: 1.2,
    shoulderRim: "M116 168 C138 172 152 184 156 210",
    headCrop: "48 52 104 104",
    back: ({ id, p }) => (
      <g>
        <defs>
          <LinGrad id={id("dhair")} from={p.hair[0]} to={p.hair[1]} />
        </defs>
        <path d="M64 108 C46 118 40 146 46 174 C50 162 56 150 66 140 Z" fill={`url(#${id("dhair")})`} />
        <path d="M64 108 C46 118 40 146 46 174 C50 162 56 150 66 140 Z" fill={`url(#${id("dhair")})`} transform={mirror} />
        <Strands d={["M56 120 C50 136 48 150 48 164", "M144 120 C150 136 152 150 152 164"]} color={p.hair[1]} opacity={0.6} width={1} />
      </g>
    ),
    torso: ({ id }) => (
      <g>
        <defs>
          <LinGrad id={id("blouse")} from="#8e877a" to="#2e2a24" />
          <LinGrad id={id("pina")} from="#34465a" to="#0e141c" />
        </defs>
        <path d="M100 166 C86 166 74 170 64 176 C52 184 46 200 44 220 L42 240 L158 240 L156 220 C154 200 148 184 136 176 C126 170 114 166 100 166 Z" fill={`url(#${id("blouse")})`} />
        <path d="M74 188 L126 188 L134 240 L66 240 Z" fill={`url(#${id("pina")})`} />
        <path d="M78 188 L70 172 L76 170 L84 188 Z" fill={`url(#${id("pina")})`} />
        <path d="M78 188 L70 172 L76 170 L84 188 Z" fill={`url(#${id("pina")})`} transform={mirror} />
        <path d="M86 168 C82 180 92 184 99 176 Z" fill="#9e978a" stroke="#5e584e" strokeWidth={0.6} />
        <path d="M86 168 C82 180 92 184 99 176 Z" fill="#9e978a" stroke="#b8b0a0" strokeWidth={0.6} transform={mirror} />
        <ellipse cx={112} cy={222} rx={7} ry={3.4} fill="#4a3424" opacity={0.35} />
      </g>
    ),
    faceUnder: ({ p, fy }) => (
      <g>
        <path d={`M76 ${112 + fy} C80 ${118 + fy} 84 ${124 + fy} 85 ${130 + fy}`} stroke="#3a2a1e" strokeWidth={2.4} opacity={0.3} fill="none" strokeLinecap="round" />
        <path d={`M112 ${90 + fy} l6 8`} stroke="#7a2e26" strokeWidth={1} opacity={0.8} strokeLinecap="round" />
        <path d={`M115 ${89 + fy} l4 6`} stroke="#7a2e26" strokeWidth={0.8} opacity={0.6} strokeLinecap="round" />
        <ellipse cx={120} cy={124 + fy} rx={6} ry={3} fill="#3a2a1e" opacity={0.35} />
      </g>
    ),
    frontHair: ({ id, p }) => (
      <g>
        <defs>
          <LinGrad id={id("dhair2")} from="#8e6a40" to={p.hair[1]} />
        </defs>
        <path d="M60 107 C58 76 74 58 100 58 C126 58 142 76 140 107 C136 97 132 91 126 87 C122 93 116 95 110 91 C106 97 98 97 94 91 C88 95 80 93 76 87 C70 93 64 99 60 107 Z" fill={`url(#${id("dhair2")})`} />
        <Strands d={["M80 66 C84 76 82 84 78 88", "M100 62 C102 74 100 84 98 92", "M120 66 C118 76 120 84 124 88"]} color={p.hair[1]} opacity={0.5} width={1} />
        <g>
          <path d="M56 106 L64 104 L65 112 L57 114 Z" fill="#5e1a1a" />
          <path d="M58 113 L53 128 L56 127 L57 131 L60 114 Z" fill="#4a1414" />
        </g>
        <g>
          <path d="M140 108 L145 105 L146 110 L143 112 Z" fill="#5e1a1a" />
          <path d="M141 111 L147 120 L144 119 L145 123 L142 120 L141 124 Z" fill="#4a1414" />
        </g>
        <Strands d={["M70 92 C66 100 66 108 68 114", "M130 92 C134 102 134 110 131 116", "M92 92 C90 100 92 104 90 110"]} color={p.hair[1]} opacity={0.9} width={1.3} />
      </g>
    ),
  },

  // ── Ysolde, the missing scout ────────────────────────────────────────────
  scout: {
    palette: {
      skin: ["#c49c7a", "#8e6a4c", "#4a3222"],
      hair: ["#3a2a22", "#160e0b"],
      iris: "#b07a34",
      lip: "#a85c50",
      blush: "#d68a70",
      accent: "#7e9a78",
      bg: ["#10170e", "#030402"],
    },
    head: "default",
    blinkDelay: 0.2,
    shoulderRim: "M120 162 C148 166 170 178 178 206",
    back: ({ id }) => (
      <g>
        <defs>
          <LinGrad id={id("hoodS")} from="#2e4229" to="#0b120a" />
        </defs>
        <g transform="rotate(14 152 170)">
          {[0, 7, 14].map((dx, i) => (
            <g key={i}>
              <path d={`M${146 + dx} 200 L${146 + dx} 130`} stroke="#6b4a2a" strokeWidth={1.6} />
              <path d={`M${146 + dx} 132 l-4 -12 l4 4 l4 -4 Z`} fill={i === 1 ? "#e8e1d0" : "#b8423a"} />
            </g>
          ))}
        </g>
        <path d="M56 178 C54 160 70 146 100 144 C130 146 146 160 144 178 C132 168 116 166 100 166 C84 166 68 168 56 178 Z" fill={`url(#${id("hoodS")})`} />
      </g>
    ),
    torso: ({ id }) => (
      <g>
        <defs>
          <LinGrad id={id("jerk")} from="#4a3220" to="#140c06" />
          <LinGrad id={id("cloakS")} from="#2c3f28" to="#080e07" />
        </defs>
        <path d={BASE_TORSO} fill={`url(#${id("jerk")})`} />
        <path d="M92 166 L100 190 L108 166" stroke="#1d120a" strokeWidth={2} fill="none" />
        <g stroke="#d9c49c" strokeWidth={0.8} opacity={0.8}>
          <path d="M94 172 L106 176" />
          <path d="M106 172 L94 176" />
          <path d="M96 180 L104 184" />
          <path d="M104 180 L96 184" />
        </g>
        <path d="M20 240 C24 206 36 184 64 172 L76 240 Z" fill={`url(#${id("cloakS")})`} />
        <path d="M20 240 C24 206 36 184 64 172 L76 240 Z" fill={`url(#${id("cloakS")})`} transform={mirror} />
        <path d="M54 180 L66 172 L160 236 L146 240 Z" fill="#3a2414" stroke="#1a0f07" strokeWidth={0.8} />
        <circle cx={92} cy={198} r={4} fill="none" stroke="#b9c2ca" strokeWidth={1.6} />
      </g>
    ),
    frontHair: ({ id, p }) => (
      <g>
        <defs>
          <LinGrad id={id("shair")} from="#4e3a30" to={p.hair[1]} />
        </defs>
        <path d="M64 99 C60 70 78 52 102 52 C124 54 138 70 136 97 C132 85 126 79 118 77 C112 83 98 87 86 85 C78 87 70 91 64 99 Z" fill={`url(#${id("shair")})`} />
        <path d="M84 56 l-6 -8 l10 4 Z M100 52 l-2 -9 l7 7 Z M118 56 l4 -8 l1 9 Z" fill={p.hair[1]} />
        <Strands d={["M90 60 C100 66 110 72 118 77", "M80 66 C92 72 104 78 112 82"]} color="#6b5546" opacity={0.6} width={1} />
      </g>
    ),
    faceOver: ({ id, fy }) => (
      <g>
        <defs>
          <LinGrad id={id("band")} from="#b4ab96" to="#5e5646" />
        </defs>
        <path d={`M65 ${84 + fy} C80 ${78 + fy} 120 ${78 + fy} 135 ${84 + fy} L135 ${91 + fy} C120 ${85.5 + fy} 80 ${85.5 + fy} 65 ${91 + fy} Z`} fill={`url(#${id("band")})`} />
        <path d={`M65 ${85 + fy} L56 ${82 + fy} L58 ${90 + fy} Z M65 ${89 + fy} L55 ${94 + fy} L60 ${96 + fy} Z`} fill="#d8cfb8" />
        <ellipse cx={117} cy={84 + fy} rx={4} ry={2.4} fill="#a3302a" opacity={0.7} />
        <path d={`M116 ${119 + fy} l5 -2.5`} stroke="#a3463a" strokeWidth={1.2} strokeLinecap="round" />
      </g>
    ),
  },
};

export interface NpcPortraitProps {
  portrait: PortraitKey;
  expression?: Expression;
  talking?: boolean;
  /** Breathing / sway / blink animations. */
  animated?: boolean;
  crop?: "bust" | "head";
  /** Paint the coloured backdrop behind the bust. */
  backdrop?: boolean;
  className?: string;
  title?: string;
}

export function NpcPortrait({
  portrait,
  expression = "neutral",
  talking = false,
  animated = true,
  crop = "bust",
  backdrop = true,
  className,
  title,
}: NpcPortraitProps) {
  const rawId = useId();
  const uid = `np${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const id = (s: string) => `${uid}-${s}`;
  const spec = SPECS[portrait] ?? SPECS.keeper;
  const p = spec.palette;
  const c: Ctx = { id, p, expr: expression, fy: spec.fy ?? 0 };
  const earX = EAR_X[spec.head];
  const headPath = HEAD_PATHS[spec.head];
  const viewBox = crop === "head" ? spec.headCrop ?? "52 46 96 96" : "0 0 200 240";

  return (
    <svg
      viewBox={viewBox}
      className={`${animated ? "" : "np-still "}${className ?? ""}`}
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={title ?? portrait}
    >
      <defs>
        <radialGradient id={id("bg")} cx="50%" cy="38%" r="70%">
          <stop offset="0" stopColor={p.bg[0]} />
          <stop offset="1" stopColor={p.bg[1]} />
        </radialGradient>
        <radialGradient id={id("halo")} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor={p.accent} stopOpacity={0.16} />
          <stop offset="1" stopColor={p.accent} stopOpacity={0} />
        </radialGradient>
        <radialGradient id={id("skin")} cx="64%" cy="36%" r="70%">
          <stop offset="0" stopColor={p.skin[0]} />
          <stop offset="0.5" stopColor={p.skin[1]} />
          <stop offset="1" stopColor={p.skin[2]} />
        </radialGradient>
        <linearGradient id={id("neck")} x1={0} y1={0} x2={0} y2={1}>
          <stop offset="0" stopColor={p.skin[2]} />
          <stop offset="0.7" stopColor={p.skin[1]} />
        </linearGradient>
        <linearGradient id={id("rim")} gradientUnits="userSpaceOnUse" x1={96} y1={0} x2={150} y2={0}>
          <stop offset="0" stopColor="#ff9a3c" stopOpacity={0} />
          <stop offset="1" stopColor="#ffc46a" stopOpacity={0.95} />
        </linearGradient>
        <linearGradient id={id("rimL")} gradientUnits="userSpaceOnUse" x1={104} y1={0} x2={56} y2={0}>
          <stop offset="0" stopColor={p.accent} stopOpacity={0} />
          <stop offset="1" stopColor={p.accent} stopOpacity={0.22} />
        </linearGradient>
        <radialGradient id={id("wash")} cx="92%" cy="30%" r="70%">
          <stop offset="0" stopColor="#ff9f45" stopOpacity={0.34} />
          <stop offset="1" stopColor="#ff9f45" stopOpacity={0} />
        </radialGradient>
        <linearGradient id={id("dark")} gradientUnits="userSpaceOnUse" x1={18} y1={0} x2={118} y2={0}>
          <stop offset="0" stopColor="#000" stopOpacity={0.82} />
          <stop offset="0.55" stopColor="#000" stopOpacity={0.42} />
          <stop offset="1" stopColor="#000" stopOpacity={0} />
        </linearGradient>
        <radialGradient id={id("vig")} cx="50%" cy="42%" r="62%">
          <stop offset="0.55" stopColor="#000" stopOpacity={0} />
          <stop offset="1" stopColor="#000" stopOpacity={0.75} />
        </radialGradient>
        <linearGradient id={id("fade")} x1={0} y1={0} x2={0} y2={1}>
          <stop offset="0" stopColor={p.bg[1]} stopOpacity={0} />
          <stop offset="1" stopColor={p.bg[1]} stopOpacity={0.9} />
        </linearGradient>
      </defs>

      {backdrop && (
        <g>
          <rect x={0} y={0} width={200} height={240} fill={`url(#${id("bg")})`} />
          <circle cx={128} cy={96} r={80} fill={`url(#${id("halo")})`} />
        </g>
      )}

      <g className="np-breathe">
        {spec.back?.(c)}
        {spec.torso(c)}
        <path d={spec.shoulderRim} stroke={`url(#${id("rim")})`} strokeWidth={2} fill="none" strokeLinecap="round" />
        <path d={NECKS[spec.head]} fill={`url(#${id("neck")})`} />

        <g className="np-sway">
          <ellipse cx={earX} cy={104 + c.fy} rx={5.5} ry={9} fill={p.skin[1]} />
          <ellipse cx={200 - earX} cy={104 + c.fy} rx={5.5} ry={9} fill={p.skin[1]} />
          <ellipse cx={earX + 0.8} cy={104 + c.fy} rx={2.4} ry={5} fill={p.skin[2]} opacity={0.5} />
          <ellipse cx={200 - earX - 0.8} cy={104 + c.fy} rx={2.4} ry={5} fill={p.skin[2]} opacity={0.5} />
          <path d={headPath} fill={`url(#${id("skin")})`} />
          <g fill={p.blush} opacity={0.12}>
            <ellipse cx={81} cy={115 + c.fy} rx={7} ry={4} />
            <ellipse cx={119} cy={115 + c.fy} rx={7} ry={4} />
          </g>
          <Grit c={c} child={spec.head === "child"} />
          {spec.faceUnder?.(c)}
          {!spec.glowEyes && <Eyes c={c} scale={spec.eyeScale ?? 1} blinkDelay={spec.blinkDelay} />}
          {!spec.glowEyes && <Brows c={c} width={p.browWidth ?? 2.6} />}
          <Nose c={c} />
          <Mouth c={c} talking={talking} dy={spec.mouthDy ?? 0} small={spec.head === "child"} />
          {spec.frontHair?.(c)}
          {spec.faceOver?.(c)}
          {!spec.glowEyes && (
            <>
              <path d={headPath} fill="none" stroke={`url(#${id("rim")})`} strokeWidth={2} />
              <path d={headPath} fill="none" stroke={`url(#${id("rimL")})`} strokeWidth={1.4} />
            </>
          )}
        </g>
      </g>

      <rect x={0} y={0} width={200} height={240} fill={`url(#${id("dark")})`} pointerEvents="none" />
      {spec.over?.(c)}
      <rect x={0} y={0} width={200} height={240} fill={`url(#${id("wash")})`} style={{ mixBlendMode: "screen" }} pointerEvents="none" />
      {backdrop && <rect x={0} y={0} width={200} height={240} fill={`url(#${id("vig")})`} pointerEvents="none" />}
      {backdrop && <rect x={0} y={190} width={200} height={50} fill={`url(#${id("fade")})`} pointerEvents="none" />}
    </svg>
  );
}
