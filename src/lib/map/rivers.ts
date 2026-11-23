/**
 * Decorative rivers flowing from the frozen/mountain north down to the sea.
 * Waypoints are hand-picked between region centres (so they don't run under
 * tokens), then meandered with seeded midpoint displacement + Catmull-Rom.
 */
import type { Point } from "@/utils/map-drawing";
import { catmullRom } from "./geometry";
import { mulberry32 } from "./noise";

export interface River {
  pts: Point[];
  /** Width at source / mouth in map units. */
  w0: number;
  w1: number;
}

const RIVER_WAYPOINTS: { pts: [number, number][]; w0: number; w1: number; seed: number }[] = [
  // Frozen Peaks meltwater into the glacial lake.
  { pts: [[352, 48], [338, 78], [322, 100], [308, 124]], w0: 0.5, w1: 1.9, seed: 11 },
  // Lake outflow, west of Shadowmere, between the deserts, out at Sandy Shallows.
  { pts: [[272, 222], [262, 262], [252, 300], [276, 350], [282, 410], [288, 470], [292, 520], [278, 575], [262, 618], [238, 660], [222, 700]], w0: 1.6, w1: 3.2, seed: 23 },
  // Northern Wastes down through the sacred lands and the swamp to the south sea.
  { pts: [[488, 70], [478, 118], [478, 160], [492, 205], [508, 240], [530, 300], [552, 345], [560, 395], [566, 445], [578, 500], [582, 555], [590, 610], [598, 660], [604, 715]], w0: 0.5, w1: 3.4, seed: 37 },
  // Misty Ravine down past Crystal Cavern into the south-east bay.
  { pts: [[880, 160], [850, 205], [818, 245], [792, 298], [784, 352], [800, 400], [830, 432], [858, 462], [880, 500]], w0: 0.5, w1: 2.6, seed: 51 },
  // Short Elder Elf Forest brook joining the Emerald Glade.
  { pts: [[712, 120], [700, 168], [690, 212], [668, 248], [650, 305], [640, 345]], w0: 0.4, w1: 1.2, seed: 67 },
];

function meander(pts: Point[], seed: number, depth = 3, amp = 0.22): Point[] {
  const rng = mulberry32(seed);
  let cur = pts;
  let a = amp;
  for (let d = 0; d < depth; d++) {
    const next: Point[] = [cur[0]];
    for (let i = 1; i < cur.length; i++) {
      const p = cur[i - 1], q = cur[i];
      const dx = q.x - p.x, dy = q.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      const off = (rng() * 2 - 1) * len * a;
      next.push({ x: (p.x + q.x) / 2 + (-dy / len) * off, y: (p.y + q.y) / 2 + (dx / len) * off });
      next.push(q);
    }
    cur = next;
    a *= 0.62;
  }
  return cur;
}

let cachedRivers: River[] | null = null;

export function getRivers(): River[] {
  if (cachedRivers) return cachedRivers;
  cachedRivers = RIVER_WAYPOINTS.map((r) => ({
    pts: catmullRom(meander(r.pts.map(([x, y]) => ({ x, y })), r.seed), 4),
    w0: r.w0,
    w1: r.w1,
  }));
  return cachedRivers;
}
