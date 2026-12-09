// Generated backgrounds for the rain examples (drawn with the 2D canvas, like the original
// "Rain on Glass" / "Rain on Umbrella" pages): a night city with bokeh and a sky of city lights seen
// through umbrella fabric. Each comes sharp (seen through the drops) and blurred (seen between them).

/** Deterministic random numbers (Park–Miller), so every run draws the same picture. */
function lcg(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number): { c: HTMLCanvasElement; ctx: Ctx } {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('no 2D canvas');
  return { c, ctx };
}

function blurred(src: HTMLCanvasElement, px: number): HTMLCanvasElement {
  if (px <= 0) return src;
  const { c, ctx } = canvas(src.width, src.height);
  ctx.filter = `blur(${px}px)`;
  ctx.drawImage(src, 0, 0);
  return c;
}

function glow(ctx: Ctx, x: number, y: number, r: number, stops: [number, string][]): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Night city: indigo-to-amber sky, building silhouettes with lit windows, bokeh, point lights. */
export function drawCity(w: number, h: number, blurPx = 0): HTMLCanvasElement {
  const { c, ctx } = canvas(w, h);
  const rnd = lcg(42);
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  (
    [
      [0, '#0c0a1a'],
      [0.15, '#1a1228'],
      [0.35, '#2a1830'],
      [0.55, '#4a2520'],
      [0.75, '#6a3818'],
      [1, '#8a4a10'],
    ] as const
  ).forEach(([o, col]) => sky.addColorStop(o, col));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const city = ctx.createLinearGradient(0, h * 0.3, 0, h);
  city.addColorStop(0, 'rgba(200, 100, 30, 0)');
  city.addColorStop(0.3, 'rgba(200, 120, 40, 0.15)');
  city.addColorStop(0.6, 'rgba(210, 140, 50, 0.3)');
  city.addColorStop(1, 'rgba(220, 150, 60, 0.5)');
  ctx.fillStyle = city;
  ctx.fillRect(0, 0, w, h);

  const shades = ['#08060e', '#0a0812', '#0c0a16', '#0e0c1a'];
  for (let b = 0; b < 35; b++) {
    const bx = rnd() * w * 1.3 - w * 0.15;
    const bw = w * 0.02 + rnd() * w * 0.12;
    const bh = h * 0.15 + rnd() * h * 0.55;
    const by = h - bh + rnd() * h * 0.05;
    ctx.fillStyle = shades[b % shades.length]!;
    ctx.fillRect(bx, by, bw, bh);
    const rows = Math.floor(bh / (h * 0.04));
    const cols = Math.floor(bw / (w * 0.02));
    for (let r = 0; r < rows; r++)
      for (let k = 0; k < cols; k++) {
        if (rnd() <= 0.45) continue;
        const warmth = rnd();
        ctx.fillStyle =
          warmth > 0.3
            ? `rgba(255, 200, 120, ${0.4 + rnd() * 0.5})`
            : warmth > 0.1
              ? `rgba(255, 160, 80, ${0.3 + rnd() * 0.4})`
              : `rgba(180, 220, 255, ${0.2 + rnd() * 0.3})`;
        ctx.fillRect(bx + w * 0.005 + k * (w * 0.02), by + h * 0.01 + r * (h * 0.04), w * 0.008, h * 0.02);
      }
  }

  for (let i = 0; i < 80; i++) {
    const x = rnd() * w;
    const y = h * 0.1 + rnd() * h * 0.85;
    const r = w * 0.02 + rnd() * w * 0.15;
    const sel = rnd();
    let hue: number, sat: number, lit: number;
    if (sel < 0.45) [hue, sat, lit] = [25 + rnd() * 20, 80 + rnd() * 20, 55 + rnd() * 35];
    else if (sel < 0.7) [hue, sat, lit] = [10 + rnd() * 15, 85 + rnd() * 15, 50 + rnd() * 30];
    else if (sel < 0.85) [hue, sat, lit] = [40 + rnd() * 15, 75 + rnd() * 25, 60 + rnd() * 30];
    else if (sel < 0.93) [hue, sat, lit] = [200 + rnd() * 30, 60 + rnd() * 30, 50 + rnd() * 30];
    else [hue, sat, lit] = [330 + rnd() * 25, 65 + rnd() * 25, 55 + rnd() * 25];
    const a = 0.08 + rnd() * 0.25;
    const hsla = (alpha: number) => `hsla(${hue},${sat}%,${lit}%,${alpha})`;
    glow(ctx, x, y, r, [
      [0, hsla(a * 1.3)],
      [0.3, hsla(a * 0.6)],
      [0.6, hsla(a * 0.15)],
      [1, hsla(0)],
    ]);
  }

  for (let p = 0; p < 25; p++) {
    const x = rnd() * w;
    const y = h * 0.35 + rnd() * h * 0.6;
    const r = w * 0.005 + rnd() * w * 0.03;
    const hue = rnd() > 0.3 ? 20 + rnd() * 25 : 195 + rnd() * 30;
    glow(ctx, x, y, r, [
      [0, `hsla(${hue},95%,90%,0.9)`],
      [0.2, `hsla(${hue},90%,75%,0.45)`],
      [0.5, `hsla(${hue},85%,60%,0.15)`],
      [1, `hsla(${hue},80%,55%,0)`],
    ]);
  }

  const amb = ctx.createLinearGradient(0, h * 0.5, 0, h);
  amb.addColorStop(0, 'rgba(200, 130, 50, 0)');
  amb.addColorStop(0.5, 'rgba(200, 130, 50, 0.06)');
  amb.addColorStop(1, 'rgba(220, 150, 60, 0.12)');
  ctx.fillStyle = amb;
  ctx.fillRect(0, 0, w, h);
  return blurred(c, blurPx);
}

/** City lights through umbrella fabric: warm washes, big bokeh, streetlights, neon. Tiles horizontally. */
export function drawSky(w: number, h: number, blurPx = 0): HTMLCanvasElement {
  // drawn three tiles wide (every element also at x ± w), blurred, then the middle tile is cut out
  const ww = w * 3;
  const { c, ctx } = canvas(ww, h);
  const rnd = lcg(42);
  const tiled = (x: number, fn: (x: number) => void) => [x - w, x, x + w].forEach(fn);
  ctx.fillStyle = '#0a0812';
  ctx.fillRect(0, 0, ww, h);

  for (let i = 0; i < 10; i++) {
    const x = rnd() * w + w;
    const y = h * 0.1 + rnd() * h * 0.7;
    const r = w * 0.2 + rnd() * w * 0.45;
    const sel = rnd();
    const hue = sel > 0.55 ? 20 + rnd() * 25 : sel > 0.25 ? 260 + rnd() * 50 : 310 + rnd() * 30;
    tiled(x, (xx) =>
      glow(ctx, xx, y, r, [
        [0, `hsla(${hue},50%,24%,0.35)`],
        [0.35, `hsla(${hue},40%,16%,0.18)`],
        [0.7, `hsla(${hue},28%,10%,0.06)`],
        [1, `hsla(${hue},20%,7%,0)`],
      ]),
    );
  }

  for (let i = 0; i < 30; i++) {
    const x = rnd() * w + w;
    let y = rnd() * h;
    const size = rnd();
    const r = size < 0.35 ? w * 0.08 + rnd() * w * 0.18 : size < 0.7 ? w * 0.04 + rnd() * w * 0.08 : w * 0.015 + rnd() * w * 0.03;
    const sel = rnd();
    let hue: number, sat: number, lit: number, a: number;
    if (sel < 0.35) [hue, sat, lit, a] = [22 + rnd() * 22, 75 + rnd() * 25, 55 + rnd() * 35, 0.2 + rnd() * 0.35];
    else if (sel < 0.55) [hue, sat, lit, a] = [8 + rnd() * 14, 80 + rnd() * 20, 48 + rnd() * 38, 0.18 + rnd() * 0.3];
    else if (sel < 0.7) [hue, sat, lit, a] = [38 + rnd() * 20, 70 + rnd() * 30, 50 + rnd() * 35, 0.15 + rnd() * 0.3];
    else if (sel < 0.85) [hue, sat, lit, a] = [200 + rnd() * 40, 50 + rnd() * 35, 45 + rnd() * 40, 0.12 + rnd() * 0.25];
    else [hue, sat, lit, a] = [310 + rnd() * 40, 50 + rnd() * 35, 50 + rnd() * 30, 0.12 + rnd() * 0.22];
    if (r > w * 0.08) y = y * 0.6 + h * 0.05; // big lights are overhead
    tiled(x, (xx) =>
      glow(ctx, xx, y, r, [
        [0, `hsla(${hue},${sat}%,${lit}%,${a})`],
        [0.3, `hsla(${hue},${sat}%,${lit}%,${a * 0.6})`],
        [0.6, `hsla(${hue},${sat}%,${lit * 0.75}%,${a * 0.2})`],
        [1, `hsla(${hue},${sat}%,${lit * 0.5}%,0)`],
      ]),
    );
  }

  for (let i = 0; i < 8; i++) {
    const x = rnd() * w + w;
    const y = h * 0.05 + rnd() * h * 0.5;
    const r = w * 0.01 + rnd() * w * 0.03;
    const hue = rnd() > 0.25 ? 20 + rnd() * 25 : 190 + rnd() * 30;
    tiled(x, (xx) => {
      glow(ctx, xx, y, r, [
        [0, `hsla(${hue},95%,96%,0.9)`],
        [0.12, `hsla(${hue},90%,85%,0.7)`],
        [0.35, `hsla(${hue},85%,65%,0.2)`],
        [1, `hsla(${hue},75%,50%,0)`],
      ]);
      glow(ctx, xx, y, r * 5, [
        [0, `hsla(${hue},70%,60%,0.12)`],
        [0.3, `hsla(${hue},60%,45%,0.05)`],
        [1, `hsla(${hue},50%,35%,0)`],
      ]);
    });
  }

  for (let i = 0; i < 6; i++) {
    const x = rnd() * w + w;
    const y = h * 0.2 + rnd() * h * 0.55;
    const r = w * 0.03 + rnd() * w * 0.07;
    const sel = rnd();
    const hue = sel > 0.6 ? 335 + rnd() * 35 : sel > 0.3 ? 175 + rnd() * 40 : 5 + rnd() * 15;
    const a = 0.15 + rnd() * 0.25;
    tiled(x, (xx) =>
      glow(ctx, xx, y, r, [
        [0, `hsla(${hue},80%,60%,${a})`],
        [0.4, `hsla(${hue},65%,45%,${a * 0.4})`],
        [1, `hsla(${hue},50%,30%,0)`],
      ]),
    );
  }

  ctx.fillStyle = 'rgba(30, 18, 10, 0.06)';
  ctx.fillRect(0, 0, ww, h);
  const wide = blurred(c, blurPx);
  const out = canvas(w, h);
  out.ctx.drawImage(wide, w, 0, w, h, 0, 0, w, h);
  return out.c;
}

export const toBlob = (c: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));

/**
 * Flame shapes for the Godot-style fire: R = the outer flame, G = the inner flame (soft edges), tip at the top.
 */
export function drawFlameShapes(size = 256): HTMLCanvasElement {
  const flame = (color: string, cx: number, base: number, tip: number, half: number, blurPx: number): HTMLCanvasElement => {
    const { c, ctx } = canvas(size, size);
    ctx.filter = `blur(${blurPx}px)`;
    ctx.fillStyle = color;
    const r = half; // round bottom
    ctx.beginPath();
    ctx.moveTo(cx, tip);
    ctx.bezierCurveTo(cx + half * 0.35, tip + (base - tip) * 0.3, cx + half * 1.05, base - r * 1.4, cx + half, base - r);
    ctx.arc(cx, base - r, r, 0, Math.PI, false);
    ctx.bezierCurveTo(cx - half * 1.05, base - r * 1.4, cx - half * 0.35, tip + (base - tip) * 0.3, cx, tip);
    ctx.fill();
    return c;
  };
  const s = size / 256;
  const { c, ctx } = canvas(size, size);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'lighter'; // red and green add up as separate channels
  ctx.drawImage(flame('#ff0000', size / 2, 236 * s, 24 * s, 78 * s, 5 * s), 0, 0);
  ctx.drawImage(flame('#00ff00', size / 2, 226 * s, 92 * s, 44 * s, 5 * s), 0, 0);
  return c;
}

/** Distortion exclusion mask: white at the base of the flame, fading out upward. */
export function drawFlameMask(size = 256): HTMLCanvasElement {
  const { c, ctx } = canvas(size, size);
  const g = ctx.createLinearGradient(0, size, 0, size * 0.35);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.35, '#bbb');
  g.addColorStop(1, '#000');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}
