/** Grid-hashed segment index for fast "distance to river / coast" queries. */
import type { Point } from "@/utils/map-drawing";
import { distToSegment } from "./geometry";

export class SegmentIndex {
  private cells = new Map<string, number[]>();
  private segs: [number, number, number, number, number][] = []; // ax, ay, bx, by, tag
  constructor(private cell = 12) {}

  addPolyline(pts: Point[], closed = false, tag = 0) {
    const n = pts.length;
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const idx = this.segs.length;
      this.segs.push([a.x, a.y, b.x, b.y, tag]);
      const x0 = Math.floor(Math.min(a.x, b.x) / this.cell), x1 = Math.floor(Math.max(a.x, b.x) / this.cell);
      const y0 = Math.floor(Math.min(a.y, b.y) / this.cell), y1 = Math.floor(Math.max(a.y, b.y) / this.cell);
      for (let cx = x0; cx <= x1; cx++)
        for (let cy = y0; cy <= y1; cy++) {
          const k = `${cx},${cy}`;
          const arr = this.cells.get(k);
          if (arr) arr.push(idx); else this.cells.set(k, [idx]);
        }
    }
  }

  /** Distance to the nearest segment, searching up to `maxDist` (returns maxDist if none closer). */
  dist(x: number, y: number, maxDist: number): number {
    const r = Math.ceil(maxDist / this.cell);
    const cx = Math.floor(x / this.cell), cy = Math.floor(y / this.cell);
    let best = maxDist;
    for (let i = cx - r; i <= cx + r; i++)
      for (let j = cy - r; j <= cy + r; j++) {
        const arr = this.cells.get(`${i},${j}`);
        if (!arr) continue;
        for (const s of arr) {
          const g = this.segs[s];
          const d = distToSegment(x, y, g[0], g[1], g[2], g[3]);
          if (d < best) best = d;
        }
      }
    return best;
  }
}
