import type {Line, Word} from './types';

let counter = 0;
export const uid = () => `l${Date.now().toString(36)}${(counter++).toString(36)}`;

export const lineStart = (l: Line) => (l.words.length ? l.words[0].start : 0);
export const lineEnd = (l: Line) => (l.words.length ? l.words[l.words.length - 1].end : 0);
export const lineText = (l: Line) => l.words.map((w) => w.text).join(' ');

const SECTION_RE = /^\s*[\[(](verse|chorus|bridge|intro|outro|hook|pre-chorus|refrain|interlude|instrumental)[^\])]*[\])]\s*$/i;

/** Plain lyrics text → array of word arrays (one per line). */
export function splitLyrics(text: string): string[][] {
  return text
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !SECTION_RE.test(l))
    .map((l) => l.split(/\s+/).filter(Boolean));
}

/** Parse LRC "[mm:ss.xx] text" lines. */
export function parseLrc(lrc: string): {time: number; text: string}[] {
  const out: {time: number; text: string}[] = [];
  for (const raw of lrc.split('\n')) {
    const tags = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!tags.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const t of tags) out.push({time: Number(t[1]) * 60 + Number(t[2]), text});
  }
  return out.sort((a, b) => a.time - b.time).filter((x) => x.text);
}

export function linesFromWords(words: string[][]): Line[] {
  return words.map((ws) => ({id: uid(), words: ws.map((text) => ({text, start: NaN, end: NaN}))}));
}

/** Apply index timings returned by /api/align. */
export function applyIndexTimings(lines: Line[], timings: {i: number; s: number; e: number}[]): Line[] {
  const map = new Map<number, {s: number; e: number}>();
  for (const t of timings) if (Number.isFinite(t.s)) map.set(t.i, {s: t.s, e: t.e});
  let i = 0;
  return lines.map((l) => ({
    ...l,
    words: l.words.map((w) => {
      const t = map.get(i++);
      return t ? {...w, start: t.s, end: t.e} : {...w, start: NaN, end: NaN};
    }),
  }));
}

/** Give lines evenly spaced word timings using line start hints. */
export function distributeByHints(lines: Line[], hints: (number | null)[], duration: number): Line[] {
  return lines.map((l, li) => {
    const s = hints[li] ?? NaN;
    const nextHint = hints.slice(li + 1).find((h) => typeof h === 'number') as number | undefined;
    const e = Number.isFinite(s) ? Math.min(nextHint ?? duration, s + l.words.length * 0.6 + 0.5) : NaN;
    if (!Number.isFinite(s)) return l;
    const step = (e - s) / Math.max(1, l.words.length);
    return {...l, words: l.words.map((w, wi) => ({...w, start: s + wi * step, end: s + (wi + 1) * step - 0.02}))};
  });
}

/** Make every timing valid: fill gaps by interpolation, keep order, clamp to duration. */
export function normalize(lines: Line[], duration: number): Line[] {
  const flat: Word[] = [];
  const out = lines
    .filter((l) => l.words.length)
    .map((l) => {
      const words = l.words.map((w) => ({...w}));
      flat.push(...words);
      return {...l, words};
    });
  const n = flat.length;
  if (!n) return out;
  const dur = duration > 0 ? duration : Math.max(...flat.map((w) => (Number.isFinite(w.end) ? w.end : 0)), n * 0.5);
  const valid = (w: Word) => Number.isFinite(w.start) && w.start >= 0 && w.start <= dur + 1;

  // Remove anchors that go backwards (keep the longest sensible sequence greedily).
  let last = -Infinity;
  for (const w of flat) {
    if (!valid(w)) continue;
    if (w.start < last - 0.05) {
      w.start = NaN;
      continue;
    }
    last = w.start;
  }

  const anchors: number[] = [];
  flat.forEach((w, i) => valid(w) && anchors.push(i));
  if (!anchors.length) {
    const step = dur / n;
    flat.forEach((w, i) => {
      w.start = i * step;
      w.end = (i + 1) * step - 0.02;
    });
  } else {
    // before first anchor
    const a0 = anchors[0];
    for (let i = a0 - 1; i >= 0; i--) flat[i].start = Math.max(0, flat[a0].start - (a0 - i) * 0.35);
    // between anchors
    for (let k = 0; k < anchors.length - 1; k++) {
      const a = anchors[k];
      const b = anchors[k + 1];
      const gap = b - a;
      for (let i = a + 1; i < b; i++) flat[i].start = flat[a].start + ((flat[b].start - flat[a].start) * (i - a)) / gap;
    }
    // after last anchor
    const z = anchors[anchors.length - 1];
    for (let i = z + 1; i < n; i++) flat[i].start = Math.min(dur, flat[z].start + (i - z) * 0.35);
  }

  for (let i = 0; i < n; i++) {
    const w = flat[i];
    w.start = clamp(w.start, 0, dur);
    if (i > 0 && w.start < flat[i - 1].start) w.start = flat[i - 1].start;
    const next = i + 1 < n ? flat[i + 1].start : dur;
    let end = Number.isFinite(w.end) ? w.end : w.start + 0.4;
    if (end <= w.start) end = w.start + 0.25;
    // End can't run past the next word (except long holds into a gap).
    if (next > w.start + 0.05) end = Math.min(end, next);
    end = Math.min(end, Math.max(w.start + 0.08, w.start + 4), dur);
    w.end = Math.max(end, w.start + 0.06);
    w.start = round(w.start);
    w.end = round(w.end);
  }
  return out;
}

const round = (x: number) => Math.round(x * 1000) / 1000;
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** Replace a line's text, keeping its time span. */
export function setLineText(line: Line, text: string): Line {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return {...line, words: []};
  const s = lineStart(line);
  const e = Math.max(lineEnd(line), s + 0.3);
  // reuse timings when the word count is unchanged
  if (words.length === line.words.length) return {...line, words: line.words.map((w, i) => ({...w, text: words[i]}))};
  const step = (e - s) / words.length;
  return {...line, words: words.map((t, i) => ({text: t, start: round(s + i * step), end: round(s + (i + 1) * step - 0.02)}))};
}

export function shiftLine(line: Line, delta: number): Line {
  return {...line, words: line.words.map((w) => ({...w, start: Math.max(0, w.start + delta), end: Math.max(0.05, w.end + delta)}))};
}

export function shiftAll(lines: Line[], delta: number): Line[] {
  return lines.map((l) => shiftLine(l, delta));
}

// ---------- Exports ----------
const lrcTime = (t: number) => {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
};
const srtTime = (t: number) => {
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
};
export const fmtTime = (t: number) => {
  if (!Number.isFinite(t)) return '0:00';
  const m = Math.floor(t / 60);
  return `${m}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
};
export const fmtPrecise = (t: number) => {
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(2).padStart(5, '0')}`;
};

export function toLrc(lines: Line[], meta: {title: string; artist: string}) {
  const head = [meta.title && `[ti:${meta.title}]`, meta.artist && `[ar:${meta.artist}]`, '[by:LunaLyrics]'].filter(Boolean);
  return [...head, ...lines.map((l) => `[${lrcTime(lineStart(l))}]${lineText(l)}`)].join('\n');
}
export function toEnhancedLrc(lines: Line[], meta: {title: string; artist: string}) {
  const head = [meta.title && `[ti:${meta.title}]`, meta.artist && `[ar:${meta.artist}]`, '[by:LunaLyrics]'].filter(Boolean);
  return [
    ...head,
    ...lines.map(
      (l) => `[${lrcTime(lineStart(l))}]` + l.words.map((w) => `<${lrcTime(w.start)}>${w.text}`).join(' ') + ` <${lrcTime(lineEnd(l))}>`,
    ),
  ].join('\n');
}
export function toSrt(lines: Line[]) {
  return lines
    .map((l, i) => {
      const next = lines[i + 1];
      const end = Math.min(lineEnd(l) + 0.6, next ? lineStart(next) : lineEnd(l) + 0.6);
      return `${i + 1}\n${srtTime(lineStart(l))} --> ${srtTime(Math.max(end, lineStart(l) + 0.3))}\n${lineText(l)}\n`;
    })
    .join('\n');
}
export function toJson(lines: Line[], meta: {title: string; artist: string}) {
  return JSON.stringify({...meta, lines: lines.map((l) => ({start: lineStart(l), end: lineEnd(l), text: lineText(l), words: l.words}))}, null, 2);
}
export const toTxt = (lines: Line[]) => lines.map(lineText).join('\n');

export function download(name: string, data: Blob | string, type = 'text/plain') {
  const blob = typeof data === 'string' ? new Blob([data], {type: `${type};charset=utf-8`}) : data;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export const safeName = (s: string) => (s || 'lunalyrics').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'lunalyrics';
