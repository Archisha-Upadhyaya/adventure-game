"use client";

import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import type { FxEngine } from "./fx-engine";

interface FxCanvasProps {
  engine: FxEngine;
  /** Element that receives the screen-shake transform and hit-stop class. */
  shakeTarget: RefObject<HTMLElement | null>;
}

/** Overlay canvas that runs the FX engine on requestAnimationFrame (DPR aware). */
export function FxCanvas({ engine, shakeTarget }: FxCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Use the display font for floating numbers
    try {
      const fam = getComputedStyle(document.body).getPropertyValue("--font-display").trim();
      if (fam) engine.fontFamily = `${fam}, Georgia, serif`;
    } catch {
      /* ignore */
    }

    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = canvas.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let raf = 0;
    let last = performance.now();
    let wasBusy = true;
    let wasFrozen = false;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = (now - last) / 1000;
      last = now;
      engine.update(dt);
      const busy = engine.busy;
      if (busy || wasBusy) engine.draw(ctx, w, h);
      wasBusy = busy;

      const target = shakeTarget.current;
      if (target) {
        const { x, y } = engine.shakeOffset;
        target.style.transform = x || y ? `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)` : "";
        const frozen = engine.frozen;
        if (frozen !== wasFrozen) {
          target.classList.toggle("bt-hitstop", frozen);
          wasFrozen = frozen;
        }
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      const target = shakeTarget.current;
      if (target) {
        target.style.transform = "";
        target.classList.remove("bt-hitstop");
      }
      engine.clear();
    };
  }, [engine, shakeTarget]);

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />;
}
