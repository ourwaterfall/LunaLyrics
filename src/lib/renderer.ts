/** Canvas renderer shared by the live preview and the video exporter. */
import type {Line, SongMeta, Style} from './types';
import {clamp, lineEnd, lineStart} from './lyrics';

export const FONT_STACKS: Record<string, {stack: string; weight: number}> = {
  Inter: {stack: '"Inter", system-ui, sans-serif', weight: 700},
  Montserrat: {stack: '"Montserrat", sans-serif', weight: 800},
  'Space Grotesk': {stack: '"Space Grotesk", sans-serif', weight: 700},
  'Playfair Display': {stack: '"Playfair Display", serif', weight: 700},
  'Instrument Serif': {stack: '"Instrument Serif", serif', weight: 400},
  'Bebas Neue': {stack: '"Bebas Neue", sans-serif', weight: 400},
};
export const FONTS = Object.keys(FONT_STACKS);

export const ASPECT_SIZE: Record<string, [number, number]> = {
  '9:16': [1080, 1920],
  '16:9': [1920, 1080],
  '1:1': [1080, 1080],
};

export interface Scene {
  t: number;
  lines: Line[];
  style: Style;
  meta: SongMeta;
  duration: number;
  bgVideo?: HTMLVideoElement | null;
  bgImage?: HTMLImageElement | null;
  freq?: Uint8Array | null;
}

interface RowWord {
  i: number;
  x: number;
  w: number;
}
interface Layout {
  rows: {words: RowWord[]; width: number}[];
}

const layoutCache = new Map<string, Layout>();

function rgba(hex: string, a: number) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);

function fontString(style: Style, px: number) {
  const f = FONT_STACKS[style.font] || FONT_STACKS.Inter;
  return `${f.weight} ${px}px ${f.stack}`;
}

function wordText(style: Style, t: string) {
  return style.uppercase ? t.toUpperCase() : t;
}

function layout(ctx: CanvasRenderingContext2D, line: Line, style: Style, px: number, maxW: number): Layout {
  const key = `${line.id}|${line.words.map((w) => w.text).join(' ')}|${px}|${maxW}|${style.font}|${style.uppercase}`;
  const hit = layoutCache.get(key);
  if (hit) return hit;
  ctx.font = fontString(style, px);
  const space = ctx.measureText(' ').width;
  const rows: Layout['rows'] = [{words: [], width: 0}];
  line.words.forEach((w, i) => {
    const ww = ctx.measureText(wordText(style, w.text)).width;
    let row = rows[rows.length - 1];
    const add = (row.words.length ? space : 0) + ww;
    if (row.words.length && row.width + add > maxW) {
      row = {words: [], width: 0};
      rows.push(row);
    }
    const x = row.width + (row.words.length ? space : 0);
    row.words.push({i, x, w: ww});
    row.width = x + ww;
  });
  const res = {rows};
  if (layoutCache.size > 600) layoutCache.clear();
  layoutCache.set(key, res);
  return res;
}

// Deterministic star field
const STARS = Array.from({length: 240}, (_, i) => {
  const r = (n: number) => {
    const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  return {x: r(1), y: r(2), s: 0.4 + r(3) * 1.6, p: r(4) * Math.PI * 2, sp: 0.5 + r(5) * 2};
});

function bass(freq?: Uint8Array | null) {
  if (!freq || !freq.length) return 0;
  let s = 0;
  const n = Math.min(12, freq.length);
  for (let i = 0; i < n; i++) s += freq[i];
  return s / n / 255;
}

function drawCover(ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, w: number, h: number) {
  if (!sw || !sh) return;
  const scale = Math.max(w / sw, h / sh) * 1.08;
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number, s: Scene) {
  const {style, t} = s;
  const b = bass(s.freq);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, w, h);
  const m = Math.max(w, h);

  if ((style.background === 'video' && s.bgVideo && s.bgVideo.videoWidth) || (style.background === 'image' && s.bgImage)) {
    const src = (style.background === 'video' ? s.bgVideo : s.bgImage)!;
    const sw = src instanceof HTMLVideoElement ? src.videoWidth : src.naturalWidth;
    const sh = src instanceof HTMLVideoElement ? src.videoHeight : src.naturalHeight;
    ctx.save();
    const blur = (style.bgBlur * w) / 1080;
    if (blur > 0) ctx.filter = `blur(${blur}px)`;
    drawCover(ctx, src, sw, sh, w, h);
    ctx.restore();
    ctx.fillStyle = `rgba(0,0,0,${style.bgDim})`;
    ctx.fillRect(0, 0, w, h);
  } else if (style.background === 'stars') {
    const g = ctx.createRadialGradient(w * 0.75, h * 0.18, 0, w * 0.75, h * 0.18, m * 0.55);
    g.addColorStop(0, rgba(style.accent, 0.28 + b * 0.15));
    g.addColorStop(0.35, rgba(style.accent2, 0.08));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (const st of STARS) {
      const x = ((st.x + t * 0.004 * st.sp) % 1) * w;
      const y = st.y * h;
      const a = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * st.sp + st.p));
      ctx.fillStyle = `rgba(255,255,255,${a * 0.8})`;
      ctx.beginPath();
      ctx.arc(x, y, (st.s * w) / 1080, 0, Math.PI * 2);
      ctx.fill();
    }
    // moon
    ctx.fillStyle = rgba('#ffffff', 0.9);
    ctx.shadowColor = rgba(style.accent, 0.9);
    ctx.shadowBlur = (60 * w) / 1080;
    ctx.beginPath();
    ctx.arc(w * 0.78, h * 0.15, m * 0.035, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  } else if (style.background === 'aurora') {
    ctx.globalCompositeOperation = 'lighter';
    const blobs = [
      {c: style.accent, x: 0.25 + 0.15 * Math.sin(t * 0.13), y: 0.3 + 0.12 * Math.cos(t * 0.11), r: 0.65},
      {c: style.accent2, x: 0.75 + 0.12 * Math.cos(t * 0.09), y: 0.65 + 0.15 * Math.sin(t * 0.12), r: 0.6},
      {c: '#4c1d95', x: 0.5 + 0.2 * Math.sin(t * 0.07 + 2), y: 0.9 + 0.08 * Math.cos(t * 0.1), r: 0.7},
    ];
    for (const bl of blobs) {
      const g = ctx.createRadialGradient(bl.x * w, bl.y * h, 0, bl.x * w, bl.y * h, bl.r * m * (1 + b * 0.15));
      g.addColorStop(0, rgba(bl.c, 0.32 + b * 0.12));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // vignette
  const v = ctx.createRadialGradient(w / 2, h / 2, m * 0.25, w / 2, h / 2, m * 0.8);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.65)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}

function drawVisualizer(ctx: CanvasRenderingContext2D, w: number, h: number, s: Scene) {
  if (!s.freq || !s.style.showVisualizer) return;
  const bars = 56;
  const half = bars / 2;
  const barW = (w * 0.8) / bars;
  const base = h * 0.94;
  const maxH = h * 0.08;
  const g = ctx.createLinearGradient(0, base - maxH, 0, base);
  g.addColorStop(0, rgba(s.style.accent2, 0.9));
  g.addColorStop(1, rgba(s.style.accent, 0.35));
  ctx.fillStyle = g;
  for (let i = 0; i < half; i++) {
    const idx = Math.floor(Math.pow(i / half, 1.6) * (s.freq.length * 0.7));
    const v = s.freq[idx] / 255;
    const bh = Math.max(2, v * v * maxH);
    const r = Math.min(barW * 0.3, bh / 2);
    for (const side of [-1, 1]) {
      const x = w / 2 + side * (i + 0.5) * barW - barW * 0.3;
      roundRect(ctx, x, base - bh, barW * 0.6, bh, r);
    }
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.fill();
}

const LEAD = 0.3; // lines switch slightly before they're sung

function activeIndex(lines: Line[], t: number) {
  let idx = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lineStart(lines[i]) - LEAD <= t) idx = i;
    else break;
  }
  return idx;
}

export function renderFrame(ctx: CanvasRenderingContext2D, w: number, h: number, s: Scene) {
  const {style, lines, t} = s;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawBackground(ctx, w, h, s);
  drawVisualizer(ctx, w, h, s);

  const unit = Math.min(w, h) / 1080;
  const portrait = h > w;
  const fs = (portrait ? 78 : style.aspect === '1:1' ? 70 : 74) * unit * style.fontScale;
  const lh = fs * 1.22;
  const gap = fs * 0.75;
  const margin = w * (portrait ? 0.09 : 0.12);
  const maxW = w - margin * 2;
  const cy = h * (portrait ? 0.5 : 0.52);
  const dim = rgba(style.textColor, 0.32);
  const full = style.textColor;

  // title / intro
  const first = lines.length ? lineStart(lines[0]) : 0;
  const intro = style.showTitle && s.meta.title ? clamp((first - 0.8 - t) / 0.8, 0, 1) : 0;

  if (style.showTitle && s.meta.title) {
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.globalAlpha = 0.75 * (1 - intro);
    ctx.font = `600 ${26 * unit}px "Inter", sans-serif`;
    ctx.fillStyle = rgba(style.textColor, 0.8);
    const tt = s.meta.artist ? `${s.meta.title}  ·  ${s.meta.artist}` : s.meta.title;
    ctx.fillText(tt, w / 2, h * (portrait ? 0.08 : 0.08));
    ctx.globalAlpha = 1;
  }
  if (intro > 0) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = intro;
    ctx.fillStyle = full;
    ctx.font = fontString(style, fs * 1.15);
    ctx.shadowColor = rgba(style.accent, 0.7);
    ctx.shadowBlur = 40 * unit;
    ctx.fillText(wordText(style, s.meta.title), w / 2, cy - fs * 0.5, maxW);
    ctx.shadowBlur = 0;
    ctx.font = `500 ${34 * unit}px "Inter", sans-serif`;
    ctx.fillStyle = rgba(style.textColor, 0.7);
    ctx.fillText(s.meta.artist || '', w / 2, cy + fs * 0.6, maxW);
    ctx.globalAlpha = 1;
  }

  if (!lines.length) {
    ctx.restore();
    return;
  }

  const idx = activeIndex(lines, t);
  const cur = lines[idx];
  const e = idx === 0 ? 1 : easeOut((t - (lineStart(cur) - LEAD)) / 0.5);
  const from = Math.max(0, idx - 1);
  const range: number[] = [];
  for (let i = Math.max(0, idx - 3); i <= Math.min(lines.length - 1, idx + 4); i++) range.push(i);

  const scaleFor = (i: number, c: number) => (i === c ? 1 : 0.78);
  const scales = new Map<number, number>();
  const heights = new Map<number, number>();
  const layouts = new Map<number, Layout>();
  for (const i of range) {
    const sc = scaleFor(i, from) + (scaleFor(i, idx) - scaleFor(i, from)) * e;
    scales.set(i, sc);
    const lay = layout(ctx, lines[i], style, fs, maxW);
    layouts.set(i, lay);
    heights.set(i, lay.rows.length * lh * sc);
  }
  // centers relative to first in range
  const centers = new Map<number, number>();
  let acc = 0;
  for (const i of range) {
    const hgt = heights.get(i)!;
    centers.set(i, acc + hgt / 2);
    acc += hgt + gap;
  }
  const anchor = (centers.get(from) ?? 0) + ((centers.get(idx) ?? 0) - (centers.get(from) ?? 0)) * e;

  // gap detection (long instrumental)
  const curEnd = lineEnd(cur);
  const next = lines[idx + 1];
  const inGap = t > curEnd + 1.2 && (!next || lineStart(next) - t > 1.5);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.globalAlpha = 1 - intro * 0.85;
  const baseAlpha = ctx.globalAlpha;

  for (const i of range) {
    const line = lines[i];
    const lay = layouts.get(i)!;
    const sc = scales.get(i)!;
    const centerY = cy + centers.get(i)! - anchor;
    if (centerY < -h * 0.2 || centerY > h * 1.2) continue;
    const isCur = i === idx;
    const dist = Math.abs(i - idx);
    const lineAlpha = isCur ? (inGap ? 0.55 : 1) : i < idx ? Math.max(0, 0.42 - (dist - 1) * 0.18) : Math.max(0, 0.5 - (dist - 1) * 0.16);
    // vertical edge fade
    const edge = clamp(Math.min(centerY / (h * 0.18), (h - centerY) / (h * 0.18)), 0, 1);

    ctx.save();
    ctx.translate(w / 2, centerY);
    ctx.scale(sc, sc);
    ctx.translate(-w / 2, -centerY);
    ctx.font = fontString(style, fs);
    const totalH = lay.rows.length * lh;
    lay.rows.forEach((row, r) => {
      const y = centerY - totalH / 2 + lh * (r + 0.5);
      const x0 = style.align === 'center' ? (w - row.width) / 2 : margin;
      for (const rw of row.words) {
        const word = line.words[rw.i];
        const txt = wordText(style, word.text);
        const x = x0 + rw.x;
        ctx.globalAlpha = baseAlpha * lineAlpha * edge;
        if (!isCur) {
          ctx.fillStyle = i < idx ? rgba(style.textColor, 0.85) : full;
          if (style.effect === 'typewriter' && i > idx) continue;
          ctx.fillText(txt, x, y);
          continue;
        }
        drawWord(ctx, s, word.start, word.end, txt, x, y, rw.w, fs, full, dim, unit);
      }
    });
    ctx.restore();
  }

  // instrumental gap dots
  if (inGap && next) {
    const total = lineStart(next) - curEnd;
    const p = clamp((t - curEnd) / total, 0, 1);
    ctx.globalAlpha = 0.85;
    for (let d = 0; d < 3; d++) {
      const on = p > (d + 1) / 4;
      ctx.fillStyle = on ? style.accent : rgba(style.textColor, 0.25);
      ctx.beginPath();
      const r = (on ? 9 + 2 * Math.sin(t * 6 + d) : 8) * unit;
      ctx.arc(w / 2 + (d - 1) * 34 * unit, cy + fs * 1.6, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawWord(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  start: number,
  end: number,
  txt: string,
  x: number,
  y: number,
  ww: number,
  fs: number,
  full: string,
  dim: string,
  unit: number,
) {
  const {t, style} = s;
  const span = Math.max(0.05, end - start);
  const wp = clamp((t - start) / span, 0, 1);
  const sung = t >= end;
  const active = t >= start && t < end;
  const baseAlpha = ctx.globalAlpha;
  const b = bass(s.freq);

  switch (style.effect) {
    case 'karaoke': {
      ctx.fillStyle = dim;
      ctx.fillText(txt, x, y);
      if (wp > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x - 2, y - fs, (ww + 4) * wp, fs * 2);
        ctx.clip();
        const g = ctx.createLinearGradient(x, 0, x + ww, 0);
        g.addColorStop(0, full);
        g.addColorStop(1, style.accent);
        ctx.fillStyle = sung ? full : g;
        ctx.shadowColor = rgba(style.accent, 0.8);
        ctx.shadowBlur = active ? 24 * unit : 8 * unit;
        ctx.fillText(txt, x, y);
        ctx.restore();
      }
      break;
    }
    case 'glow': {
      ctx.save();
      if (active) {
        const sc = 1 + 0.08 * Math.sin(wp * Math.PI) + b * 0.03;
        ctx.translate(x + ww / 2, y);
        ctx.scale(sc, sc);
        ctx.translate(-(x + ww / 2), -y);
        ctx.shadowColor = style.accent;
        ctx.shadowBlur = 36 * unit;
        ctx.fillStyle = full;
      } else ctx.fillStyle = sung ? full : dim;
      ctx.fillText(txt, x, y);
      ctx.restore();
      break;
    }
    case 'bounce': {
      ctx.save();
      const lift = active ? -Math.sin(wp * Math.PI) * fs * 0.18 : 0;
      const sc = active ? 1 + 0.12 * Math.sin(wp * Math.PI) : 1;
      ctx.translate(x + ww / 2, y + lift);
      ctx.scale(sc, sc);
      ctx.translate(-(x + ww / 2), -y);
      ctx.fillStyle = active ? style.accent : sung ? full : dim;
      if (active) {
        ctx.shadowColor = rgba(style.accent, 0.8);
        ctx.shadowBlur = 20 * unit;
      }
      ctx.fillText(txt, x, y);
      ctx.restore();
      break;
    }
    case 'rise': {
      const a = clamp((t - start + 0.12) / 0.28, 0, 1);
      ctx.save();
      ctx.globalAlpha = baseAlpha * (0.18 + 0.82 * a);
      ctx.translate(0, (1 - easeOut(a)) * fs * 0.35);
      ctx.fillStyle = a > 0 ? full : dim;
      if (active) {
        ctx.shadowColor = rgba(style.accent2, 0.8);
        ctx.shadowBlur = 22 * unit;
      }
      ctx.fillText(txt, x, y);
      ctx.restore();
      break;
    }
    case 'typewriter': {
      const a = clamp((t - start + 0.05) / 0.15, 0, 1);
      if (a <= 0) break;
      ctx.save();
      ctx.globalAlpha = baseAlpha * a;
      ctx.fillStyle = active ? style.accent : full;
      ctx.fillText(txt, x, y);
      ctx.restore();
      break;
    }
    case 'neon': {
      ctx.save();
      ctx.lineWidth = 2.5 * unit;
      ctx.strokeStyle = active || sung ? style.accent : rgba(style.accent, 0.35);
      ctx.shadowColor = style.accent;
      ctx.shadowBlur = active ? 40 * unit : sung ? 16 * unit : 0;
      ctx.strokeText(txt, x, y);
      if (active || sung) {
        ctx.fillStyle = active ? '#ffffff' : rgba(style.textColor, 0.9);
        ctx.fillText(txt, x, y);
      }
      ctx.restore();
      break;
    }
  }
}
