"use client";

import { useEffect, useRef } from "react";

export type ArenaMood = "voting" | "battle" | "victory" | "defeat";

interface ArenaBackgroundProps {
  /** 0 = calm, 1 = boss below 50%, 2 = boss below 25% (enraged). */
  enrage: number;
  mood: ArenaMood;
  /** Changing this number triggers an immediate lightning strike. */
  lightningKey: number;
  reducedMotion: boolean;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Bolt {
  pts: { x: number; y: number }[];
  branches: { x: number; y: number }[][];
  life: number;
  max: number;
}

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  hue: number;
}

const HORIZON = 0.56;

/**
 * Layered parallax lair: storm sky with lightning, distant crags, volcano glow,
 * basalt floor with lava fissures, a rotating rune circle, drifting embers and fog.
 */
export function ArenaBackground({ enrage, mood, lightningKey, reducedMotion }: ArenaBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({ enrage, mood, reducedMotion });
  useEffect(() => {
    propsRef.current = { enrage, mood, reducedMotion };
  }, [enrage, mood, reducedMotion]);
  const strikeRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (lightningKey > 0) strikeRef.current();
  }, [lightningKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = 1;
    let h = 1;
    let farCrags: { x: number; y: number }[] = [];
    let midCrags: { x: number; y: number }[] = [];
    let fissures: { x: number; y: number }[][] = [];
    let clouds: { x: number; y: number; r: number; speed: number; layer: number }[] = [];
    let ceiling: { x: number; y: number }[] = [];
    const cloudSprite = document.createElement("canvas");

    const buildCloudSprite = () => {
      cloudSprite.width = 256;
      cloudSprite.height = 128;
      const g = cloudSprite.getContext("2d")!;
      g.clearRect(0, 0, 256, 128);
      const rnd = mulberry32(7);
      for (let i = 0; i < 26; i++) {
        const x = 40 + rnd() * 176;
        const y = 50 + rnd() * 40 - Math.abs(x - 128) * 0.15;
        const r = 18 + rnd() * 30;
        const grad = g.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, "rgba(255,255,255,0.22)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = grad;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
    };
    buildCloudSprite();

    const build = () => {
      const rnd = mulberry32(1337);
      const hy = h * HORIZON;
      farCrags = [];
      for (let x = -20; x <= w + 40; x += 18 + rnd() * 30) {
        const peak = rnd() < 0.18 ? 0.32 + rnd() * 0.12 : 0.1 + rnd() * 0.14;
        farCrags.push({ x, y: hy - h * peak * (0.6 + 0.4 * Math.sin(x / w * Math.PI)) });
      }
      midCrags = [];
      for (let x = -40; x <= w + 60; x += 24 + rnd() * 46) {
        const edge = Math.abs(x / w - 0.5) * 2; // taller toward the edges, framing the arena
        midCrags.push({ x, y: hy + h * 0.02 - h * (0.04 + rnd() * 0.08 + edge * edge * 0.22) });
      }
      fissures = [];
      for (let i = 0; i < 9; i++) {
        const pts: { x: number; y: number }[] = [];
        let x = rnd() * w;
        let y = hy + 6 + rnd() * (h - hy) * 0.3;
        const dir = x < w / 2 ? -1 : 1;
        for (let j = 0; j < 6; j++) {
          pts.push({ x, y });
          x += (rnd() - 0.3 * dir) * 70 * (1 + j * 0.4) * dir * -1;
          y += 14 + rnd() * 34 * (1 + j * 0.3);
        }
        fissures.push(pts);
      }
      ceiling = [];
      for (let x = -20; x <= w + 40; x += 10 + rnd() * 26) {
        const edge = Math.abs(x / w - 0.5) * 2;
        const drip = rnd() < 0.22 ? 0.08 + rnd() * 0.14 : 0.02 + rnd() * 0.05;
        ceiling.push({ x, y: h * (drip + edge * edge * 0.2) });
      }
      clouds = [];
      for (let i = 0; i < 14; i++) {
        clouds.push({
          x: rnd() * w * 1.4 - w * 0.2,
          y: h * (0.02 + rnd() * 0.32),
          r: w * (0.22 + rnd() * 0.28),
          speed: 4 + rnd() * 12,
          layer: rnd(),
        });
      }
    };

    const resize = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const r = canvas.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const bolts: Bolt[] = [];
    let skyFlash = 0;
    let nextStrike = 2 + Math.random() * 3;
    const makeBolt = () => {
      const rnd = Math.random;
      const x0 = w * (0.15 + rnd() * 0.7);
      const pts = [{ x: x0, y: -10 }];
      const branches: { x: number; y: number }[][] = [];
      let x = x0;
      let y = -10;
      const endY = h * (HORIZON - 0.08 + rnd() * 0.06);
      while (y < endY) {
        x += (rnd() - 0.5) * 46;
        y += 12 + rnd() * 26;
        pts.push({ x, y });
        if (rnd() < 0.18) {
          const b = [{ x, y }];
          let bx = x;
          let by = y;
          for (let k = 0; k < 4; k++) {
            bx += (rnd() - 0.5) * 50 + (rnd() < 0.5 ? -14 : 14);
            by += 10 + rnd() * 20;
            b.push({ x: bx, y: by });
          }
          branches.push(b);
        }
      }
      bolts.push({ pts, branches, life: 0.55, max: 0.55 });
      skyFlash = 1;
    };
    strikeRef.current = () => {
      if (propsRef.current.reducedMotion) {
        skyFlash = 0.4;
        return;
      }
      makeBolt();
    };

    const embers: Ember[] = [];
    let raf = 0;
    let last = performance.now();
    let t = 0;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { enrage: en, mood: md, reducedMotion: rm } = propsRef.current;
      const speed = rm ? 0.25 : 1;
      t += dt * speed;
      const hy = h * HORIZON;
      const rage = md === "victory" ? 0 : Math.min(2, en) / 2; // 0..1
      const pulse = 0.5 + 0.5 * Math.sin(t * (2 + rage * 3));

      // ── sky ──
      const sky = ctx.createLinearGradient(0, 0, 0, hy);
      if (md === "victory") {
        sky.addColorStop(0, "#050404");
        sky.addColorStop(0.6, "#140e0a");
        sky.addColorStop(1, "#3a2611");
      } else {
        sky.addColorStop(0, "#020103");
        sky.addColorStop(0.55, mix("#060409", "#0c0304", rage));
        sky.addColorStop(1, mix("#170a0b", "#330907", rage));
      }
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, hy + 2);

      // distant volcano glow on the horizon
      const vg = ctx.createRadialGradient(w * 0.62, hy, 0, w * 0.62, hy, w * 0.38);
      vg.addColorStop(0, `rgba(255,${Math.round(90 - rage * 45)},30,${0.1 + rage * 0.16 + pulse * 0.04})`);
      vg.addColorStop(1, "rgba(255,80,30,0)");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, hy);

      // lightning sky flash
      if (skyFlash > 0) {
        ctx.fillStyle = `rgba(160,150,235,${skyFlash * 0.2})`;
        ctx.fillRect(0, 0, w, hy);
        skyFlash = Math.max(0, skyFlash - dt * 3);
      }

      // ── storm clouds (two parallax layers) ──
      for (const c of clouds) {
        c.x += c.speed * dt * (0.4 + c.layer) * speed;
        if (c.x - c.r > w * 1.1) c.x = -c.r * 1.2;
        const cw = c.r * 2;
        const ch = c.r * 0.7;
        ctx.globalAlpha = (0.05 + c.layer * 0.05) + skyFlash * (0.35 + c.layer * 0.3);
        ctx.drawImage(cloudSprite, c.x - c.r, c.y - ch / 2, cw, ch);
      }
      ctx.globalAlpha = 1;
      // tint the clouds
      ctx.fillStyle = md === "victory" ? "rgba(20,12,8,0.5)" : `rgba(${Math.round(8 + rage * 20)},3,${Math.round(12 - rage * 6)},0.55)`;
      ctx.fillRect(0, 0, w, hy * 0.6);

      // ── lightning ──
      if (md !== "victory" && md !== "defeat") {
        nextStrike -= dt;
        if (nextStrike <= 0) {
          if (!rm) makeBolt();
          nextStrike = (rage > 0.6 ? 1.6 : 3.2) + Math.random() * (rage > 0.6 ? 2.5 : 5);
        }
      }
      for (const b of bolts) {
        b.life -= dt;
        const a = Math.max(0, b.life / b.max);
        const flicker = a * (0.6 + Math.random() * 0.4);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = `rgba(190,180,255,${flicker})`;
        ctx.shadowColor = "#b4a8ff";
        ctx.shadowBlur = 24;
        ctx.lineWidth = 3;
        ctx.lineJoin = "round";
        ctx.beginPath();
        b.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = `rgba(255,255,255,${flicker})`;
        ctx.stroke();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = `rgba(190,180,255,${flicker * 0.6})`;
        for (const br of b.branches) {
          ctx.beginPath();
          br.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
          ctx.stroke();
        }
        ctx.restore();
      }
      for (let i = bolts.length - 1; i >= 0; i--) if (bolts[i].life <= 0) bolts.splice(i, 1);

      // ── far crags ──
      const drift = Math.sin(t * 0.05) * 6;
      ctx.fillStyle = mix("#08060b", "#0e0405", rage);
      ctx.beginPath();
      ctx.moveTo(-20, hy + 2);
      for (const p of farCrags) ctx.lineTo(p.x + drift, p.y);
      ctx.lineTo(w + 40, hy + 2);
      ctx.closePath();
      ctx.fill();
      // rim light on far crags
      ctx.strokeStyle = `rgba(255,110,50,${0.05 + rage * 0.1 + skyFlash * 0.25})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      farCrags.forEach((p, i) => (i ? ctx.lineTo(p.x + drift, p.y) : ctx.moveTo(p.x + drift, p.y)));
      ctx.stroke();

      // ── floor ──
      const floor = ctx.createLinearGradient(0, hy, 0, h);
      floor.addColorStop(0, mix("#0d080b", "#180606", rage));
      floor.addColorStop(0.35, "#070508");
      floor.addColorStop(1, "#020103");
      ctx.fillStyle = floor;
      ctx.fillRect(0, hy, w, h - hy);

      // lava fissures
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 0; i < fissures.length; i++) {
        const f = fissures[i];
        const glow = (0.2 + 0.14 * Math.sin(t * 1.4 + i) + rage * 0.28) * 0.8;
        ctx.strokeStyle = `rgba(255,${Math.round(90 - rage * 40)},20,${glow * 0.35})`;
        ctx.lineWidth = 7;
        ctx.beginPath();
        f.forEach((p, j) => (j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,190,90,${glow})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();

      // ── mid crags framing the arena ──
      ctx.fillStyle = "#030204";
      ctx.beginPath();
      ctx.moveTo(-40, hy + h * 0.06);
      for (const p of midCrags) ctx.lineTo(p.x, p.y);
      ctx.lineTo(w + 60, hy + h * 0.06);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(255,100,40,${0.1 + rage * 0.16 + skyFlash * 0.2})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      midCrags.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();

      // ── rune circle ──
      const cx = w * 0.5;
      const cy = h * 0.83;
      const R = Math.min(w * 0.46, h * 1.1);
      const runeCol = md === "victory" ? [255, 215, 120] : rage > 0.6 ? [255, 70, 50] : [190, 110, 255];
      const ra = 0.2 + pulse * 0.14 + rage * 0.12;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, 0.24);
      ctx.globalCompositeOperation = "lighter";
      const rg = ctx.createRadialGradient(0, 0, R * 0.2, 0, 0, R);
      rg.addColorStop(0, `rgba(${runeCol},0)`);
      rg.addColorStop(0.85, `rgba(${runeCol},${ra * 0.25})`);
      rg.addColorStop(1, `rgba(${runeCol},0)`);
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(${runeCol},${ra})`;
      ctx.shadowColor = `rgba(${runeCol},1)`;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.95, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      // rotating runes between the rings
      ctx.rotate(t * 0.12);
      const glyphs = 28;
      for (let i = 0; i < glyphs; i++) {
        ctx.save();
        ctx.rotate((i / glyphs) * Math.PI * 2);
        ctx.translate(R * 0.875, 0);
        ctx.beginPath();
        const kind = i % 4;
        if (kind === 0) { ctx.moveTo(-10, -14); ctx.lineTo(0, 14); ctx.lineTo(10, -14); }
        else if (kind === 1) { ctx.moveTo(-8, -14); ctx.lineTo(-8, 14); ctx.moveTo(-8, 0); ctx.lineTo(8, -12); ctx.moveTo(-8, 0); ctx.lineTo(8, 12); }
        else if (kind === 2) { ctx.moveTo(0, -16); ctx.lineTo(0, 16); ctx.moveTo(-9, -6); ctx.lineTo(9, 6); }
        else { ctx.moveTo(-10, 14); ctx.lineTo(0, -14); ctx.lineTo(10, 14); ctx.moveTo(-5, 2); ctx.lineTo(5, 2); }
        ctx.stroke();
        ctx.restore();
      }
      // inner star
      ctx.rotate(-t * 0.3);
      ctx.beginPath();
      for (let i = 0; i <= 7; i++) {
        const a = (i * 3 * Math.PI * 2) / 7;
        const px = Math.cos(a) * R * 0.45;
        const py = Math.sin(a) * R * 0.45;
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      // ── embers / ash ──
      const emberRate = (rm ? 4 : 16) * (1 + rage * 1.5);
      if (Math.random() < emberRate * dt) {
        const ash = Math.random() < 0.3;
        embers.push({
          x: Math.random() * w,
          y: h + 10,
          vx: (Math.random() - 0.3) * 24,
          vy: -(30 + Math.random() * 60),
          life: 6 + Math.random() * 6,
          max: 12,
          size: ash ? 1.2 + Math.random() * 1.6 : 1 + Math.random() * 2.2,
          hue: ash ? -1 : 15 + Math.random() * 30,
        });
      }
      ctx.save();
      for (const e of embers) {
        e.life -= dt;
        e.x += (e.vx + Math.sin(t * 1.3 + e.y * 0.02) * 14) * dt * speed;
        e.y += e.vy * dt * speed;
        const a = Math.min(1, e.life / 2);
        if (e.hue < 0) {
          ctx.globalCompositeOperation = "source-over";
          ctx.fillStyle = `rgba(160,150,150,${0.4 * a})`;
        } else {
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = `hsla(${e.hue},100%,60%,${0.85 * a})`;
        }
        ctx.fillRect(e.x, e.y, e.size, e.size);
      }
      ctx.restore();
      for (let i = embers.length - 1; i >= 0; i--) if (embers[i].life <= 0 || embers[i].y < -20) embers.splice(i, 1);

      // ── fog layers ──
      for (let i = 0; i < 3; i++) {
        const fy = h * (0.62 + i * 0.12);
        const off = Math.sin(t * (0.15 + i * 0.07) + i) * w * 0.06;
        const fg = ctx.createLinearGradient(0, fy - 50, 0, fy + 60);
        const fogA = 0.06 + i * 0.03;
        const fogC = md === "victory" ? "150,120,80" : rage > 0.6 ? "90,20,20" : "60,50,80";
        fg.addColorStop(0, `rgba(${fogC},0)`);
        fg.addColorStop(0.5, `rgba(${fogC},${fogA})`);
        fg.addColorStop(1, `rgba(${fogC},0)`);
        ctx.fillStyle = fg;
        ctx.save();
        ctx.translate(off, 0);
        ctx.fillRect(-w * 0.1, fy - 50, w * 1.2, 110);
        ctx.restore();
      }

      // ── colour grade: enraged red pulse + vignette ──
      if (rage > 0 && md !== "victory") {
        ctx.fillStyle = `rgba(150,10,10,${rage * (0.08 + pulse * 0.08)})`;
        ctx.fillRect(0, 0, w, h);
      }
      // cavern ceiling: stalactites framing the lair
      ctx.fillStyle = "#010102";
      ctx.beginPath();
      ctx.moveTo(-20, -2);
      for (const p of ceiling) ctx.lineTo(p.x, p.y);
      ctx.lineTo(w + 40, -2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(255,90,40,${0.04 + rage * 0.06 + skyFlash * 0.3})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ceiling.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
      const top = ctx.createLinearGradient(0, 0, 0, h * 0.4);
      top.addColorStop(0, "rgba(0,0,0,0.85)");
      top.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = top;
      ctx.fillRect(0, 0, w, h * 0.4);
      const vig = ctx.createRadialGradient(w / 2, h * 0.6, Math.min(w, h) * 0.18, w / 2, h * 0.6, Math.max(w, h) * 0.72);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(0.6, "rgba(0,0,0,0.45)");
      vig.addColorStop(1, `rgba(${Math.round(rage * 25)},0,0,0.94)`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      strikeRef.current = () => {};
    };
  }, []);

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />;
}

function mix(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * Math.max(0, Math.min(1, t))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
