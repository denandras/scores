'use client';

import { useEffect, useRef } from 'react';

/**
 * Winter snow — one fixed, viewport-sized canvas.
 *
 * Design decisions that matter (see the winter spec):
 * - Canvas, not DOM: the cost is independent of the 1738-row document, it can
 *   never enter the scrollable content, and 90 flakes stay one composited layer
 *   instead of 90 promoted elements over a content-visibility table.
 * - The flake needs a VALUE edge, not a fill: pure white on cold paper is 1.23:1
 *   and reads as dust. Sprite = soft white core + #9FB3CD rim.
 * - Position: fixed, z-index 5 — above content, below the sticky header (z 10).
 *   It must never sit inside a transformed/contained ancestor, or `fixed`
 *   re-parents to that box and the backing store becomes the whole document.
 * - Reduced motion: the loop never starts. A frozen field of dots reads as dirt;
 *   the palette, header frost and table band still carry the season.
 */

type Tier = { rMin: number; rMax: number; vMin: number; vMax: number; aMin: number; aMax: number };

// Alpha raised from the first pass: on a pale sheet, snow at 0.16–0.55 read as
// bokeh rather than snow. The rim (not the fill) is what makes a flake legible.
const TIERS: Tier[] = [
  { rMin: 1.3, rMax: 2.2, vMin: 12, vMax: 20, aMin: 0.26, aMax: 0.36 }, // far
  { rMin: 2.2, rMax: 3.0, vMin: 26, vMax: 38, aMin: 0.40, aMax: 0.52 }, // mid
  { rMin: 3.4, rMax: 4.6, vMin: 46, vMax: 62, aMin: 0.55, aMax: 0.72 }, // near
];
const TIER_SHARE = [0.55, 0.3, 0.15];

function makeSoftSprite(px: number, alpha: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const g = c.getContext('2d')!;
  const r = px / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  // soft white core -> cold rim -> transparent edge
  // White core, STEEL rim. On a pale sheet the rim is the only thing that
  // reads — a white flake on cold paper is 1.2:1 and looks like dust.
  grad.addColorStop(0, `rgba(255,255,255,${Math.min(0.98, alpha * 1.35).toFixed(3)})`);
  grad.addColorStop(0.48, `rgba(250,252,255,${Math.min(0.95, alpha * 1.1).toFixed(3)})`);
  grad.addColorStop(0.72, `rgba(104,130,167,${Math.min(0.55, alpha * 0.6).toFixed(3)})`);
  grad.addColorStop(1, 'rgba(104,130,167,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(r, r, r, 0, Math.PI * 2);
  g.fill();
  return c;
}

/** Dendrite snowflake: six arms, each with two pairs of branches and a forked
 *  tip, over a small hexagonal core. Three straight lines read as a cross, not
 *  as snow — the branches are what make the shape legible at 20–30px. */
function makeFlakeSprite(px: number, alpha: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const g = c.getContext('2d')!;
  const ctr = px / 2;
  const R = ctr * 0.88;
  const ink = `rgba(78,106,147,${Math.min(0.85, alpha * 1.2).toFixed(3)})`;

  g.strokeStyle = ink;
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // hexagonal core
  g.lineWidth = Math.max(1, px / 26);
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    const x = ctr + Math.cos(a) * R * 0.19;
    const y = ctr + Math.sin(a) * R * 0.19;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.stroke();

  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    const dx = Math.cos(a);
    const dy = Math.sin(a);

    // main arm, slightly tapered: inner half heavier than the outer
    g.lineWidth = Math.max(1.1, px / 15);
    g.beginPath();
    g.moveTo(ctr + dx * R * 0.19, ctr + dy * R * 0.19);
    g.lineTo(ctr + dx * R * 0.62, ctr + dy * R * 0.62);
    g.stroke();

    g.lineWidth = Math.max(0.9, px / 20);
    g.beginPath();
    g.moveTo(ctr + dx * R * 0.62, ctr + dy * R * 0.62);
    g.lineTo(ctr + dx * R, ctr + dy * R);
    g.stroke();

    // two pairs of side branches, longer lower down
    const pairs: Array<[number, number]> = [[0.40, 0.30], [0.66, 0.23]];
    for (const [at, len] of pairs) {
      const bx = ctr + dx * R * at;
      const by = ctr + dy * R * at;
      for (const sign of [-1, 1]) {
        const ba = a + sign * 0.95; // ~55 degrees
        g.lineWidth = Math.max(0.8, px / 24);
        g.beginPath();
        g.moveTo(bx, by);
        g.lineTo(bx + Math.cos(ba) * R * len, by + Math.sin(ba) * R * len);
        g.stroke();
      }
    }

    // forked tip
    for (const sign of [-1, 1]) {
      const ta = a + sign * 0.55;
      g.lineWidth = Math.max(0.8, px / 26);
      g.beginPath();
      g.moveTo(ctr + dx * R * 0.88, ctr + dy * R * 0.88);
      g.lineTo(ctr + dx * R * 0.88 + Math.cos(ta) * R * 0.12, ctr + dy * R * 0.88 + Math.sin(ta) * R * 0.12);
      g.stroke();
    }
  }

  // bright centre so the crystal still glints
  const core = g.createRadialGradient(ctr, ctr, 0, ctr, ctr, px * 0.17);
  core.addColorStop(0, `rgba(255,255,255,${Math.min(0.98, alpha * 1.4).toFixed(3)})`);
  core.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = core;
  g.beginPath();
  g.arc(ctr, ctr, px * 0.17, 0, Math.PI * 2);
  g.fill();
  return c;
}

export default function SeasonSnow() {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const root = document.documentElement;
    // The attribute is the single source of truth: CSS and JS cannot disagree.
    if (root.getAttribute('data-season') !== 'winter') return;

    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Reduced motion: no loop, no canvas content at all.
    if (reduce) {
      canvas.style.display = 'none';
      return;
    }

    const sprites: HTMLCanvasElement[][] = [];

    type P = {
      x: number; y: number; r: number; v: number; a: number; tier: number;
      amp: number; per: number; ph: number; spr: number; rot: number; spin: number;
    };
    let parts: P[] = [];

    let W = 0;
    let H = 0;
    let scale = 1;
    let raf = 0;
    let last = 0;
    let t = 0;
    let opacity = 0;
    let costSum = 0;
    let costN = 0;
    let gens = 0;

    const buildSprites = () => {
      const px = [24, 40, 64];
      for (let i = 0; i < 3; i++) {
        // Baked at full strength; per-flake alpha is applied with globalAlpha at
        // draw time. Baking at the tier alpha too dimmed the result twice over.
        const soft = makeSoftSprite(px[i], 1);
        const flake = makeFlakeSprite(px[i], 0.95);
        sprites[i] = [soft, flake];
      }
      if (process.env.NODE_ENV !== 'production') (window as any).__snowSprites = sprites;
    };

    const rand = (a: number, b: number) => a + Math.random() * (b - a);

    const seed = (p: P, initial: boolean) => {
      const tier = p.tier;
      const tt = TIERS[tier];
      p.r = rand(tt.rMin, tt.rMax);
      p.v = rand(tt.vMin, tt.vMax);
      p.a = rand(tt.aMin, tt.aMax);
      p.amp = rand(6, 14);
      p.per = rand(4, 9);
      p.ph = rand(0, Math.PI * 2);
      p.rot = rand(0, Math.PI * 2);
      p.spin = rand(-0.3, 0.3);
      // Assigned on every reseed, not once at mount: a flake that recycles must
      // keep its shape, or the six-armed ones disappear after the first pass.
      // Most mid/near flakes carry arms: at this size a field of soft dots reads
      // as bokeh, not snow. Far tier stays soft so depth still works.
      // Only flake where the branches can actually be read: the near tier, and
      // the larger half of the mid tier. Small armed sprites read as crosses.
      p.spr =
        (tier === 2 && Math.random() < 0.85) ||
        (tier === 1 && p.r >= 2.45 && Math.random() < 0.4)
          ? 1
          : 0;
      p.y = initial ? rand(-H * 0.2, H) : -8 - rand(0, 40);
      p.x = rand(0, W);
    };

    const makePool = () => {
      // Density tuned by eye on a 1440 screen: /14000 gave 90 flakes and read as
      // bokeh. /9000 (cap 140) reads as snowfall and still costs <1ms a frame.
      const target = Math.max(20, Math.min(140, Math.round((W * H) / 9000)));
      if (parts.length === target) return;
      while (parts.length > target) parts.pop();
      while (parts.length < target) {
        const q = Math.random();
        const tier = q < TIER_SHARE[0] ? 0 : q < TIER_SHARE[0] + TIER_SHARE[1] ? 1 : 2;
        const p = { x: 0, y: 0, r: 1, v: 1, a: 1, tier, amp: 1, per: 1, ph: 0, spr: 0, rot: 0, spin: 0 } as P;
        seed(p, true);
        parts.push(p);
      }
    };

    const sizeUp = () => {
      W = canvas.clientWidth || window.innerWidth;
      H = canvas.clientHeight || window.innerHeight;
      // Flakes are small; rendering below device pixels blurred the six-armed
      // sprite into a dot. Full DPR, capped on absolute width to keep the
      // backing store ~10MB at worst on a 1920 screen.
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      scale = dpr;
      const bw = Math.min(2400, Math.round(W * dpr));
      const bh = Math.round(H * dpr);
      canvas.width = bw;
      canvas.height = bh;
      ctx.setTransform(bw / W, 0, 0, bh / H, 0, 0);
      makePool();
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!last) last = now;
      const dtRaw = now - last;
      if (dtRaw < 32) return; // 30fps gate: rAF still syncs, we just skip draws
      last = now;
      const dt = Math.min(dtRaw, 50) / 1000;
      t += dt;

      const t0 = performance.now();
      if (opacity < 1) opacity = Math.min(1, opacity + dt / 0.6);

      const wind = 0.6 * Math.sin((2 * Math.PI * t) / 11.5);
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = opacity;

      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        p.y += p.v * dt;
        const drift = Math.sin((2 * Math.PI * t) / p.per + p.ph) * p.amp;
        p.x += wind * dt * 22;
        p.rot += p.spin * dt;
        if (p.y > H + 8) {
          seed(p, false);
          continue;
        }
        if (p.x < -20) p.x = W + 10;
        else if (p.x > W + 20) p.x = -10;

        const spr = sprites[p.tier][p.spr];
        // Floor the armed flakes so their branches stay legible when small.
        const size = p.spr ? Math.max(22, p.r * 2 * 3.6) : p.r * 2 * 2.4;
        const x = p.x + drift;
        ctx.globalAlpha = opacity * p.a;
        if (p.spr) {
          ctx.save();
          ctx.translate(x, p.y);
          ctx.rotate(p.rot);
          ctx.drawImage(spr, -size / 2, -size / 2, size, size);
          ctx.restore();
        } else {
          ctx.drawImage(spr, x - size / 2, p.y - size / 2, size, size);
        }
      }
      ctx.globalAlpha = 1;
      if (process.env.NODE_ENV !== 'production') {
        const prev = (window as any).__snow;
        const frames = (prev?.frames || 0) + 1;
        const costMean = prev ? prev.costMean * 0.95 + (performance.now() - t0) * 0.05 : performance.now() - t0;
        (window as any).__snow = { frames, parts: parts.length, armed: parts.filter((q) => q.spr === 1).length, W, H, scale, costMean: Math.round(costMean * 100) / 100, gens };
      }

      // Kill switch: if the main thread is not holding the budget, halve the
      // field, then stop entirely — the static winter still reads.
      costSum += performance.now() - t0;
      costN++;
      if (costN >= 150) {
        const mean = costSum / costN;
        costSum = 0;
        costN = 0;
        if (mean > 1.2) {
          gens++;
          if (gens === 1) {
            parts.length = Math.max(12, Math.floor(parts.length / 2));
          } else if (gens >= 2) {
            cancelAnimationFrame(raf);
            raf = 0;
            ctx.clearRect(0, 0, W, H);
            canvas.style.display = 'none';
          }
        }
      }
    };

    const start = () => {
      if (raf) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };

    buildSprites();
    sizeUp();
    // Fade in rather than pop: the canvas mounts after hydration.
    canvas.style.opacity = '1';
    start();

    const onVis = () => {
      if (document.hidden) stop();
      else start();
    };

    let resizeTimer: number | undefined;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        sizeUp();
      }, 150);
    };

    // Dev guard: `fixed` silently re-parents inside a transformed ancestor and
    // the backing store becomes the whole document.
    if (process.env.NODE_ENV !== 'production') {
      const r = canvas.getBoundingClientRect();
      if (Math.abs(r.height - window.innerHeight) > 2) {
        console.warn('[snow] canvas is not viewport-sized:', r.height, window.innerHeight);
      }
    }

    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('resize', onResize);

    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', onResize);
      window.clearTimeout(resizeTimer);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      className="tbsl-snow"
      aria-hidden="true"
      role="presentation"
      style={{ opacity: 0, transition: 'opacity 400ms ease-out' }}
    />
  );
}
