import {api, ApiError, type AudioPayload} from './api';
import {blobToBase64, prepareAudio, sliceWav, type PreparedAudio} from './audio';
import {applyIndexTimings, distributeByHints, linesFromWords, normalize, parseLrc, splitLyrics, uid} from './lyrics';
import type {Line, LyricsResult, Quality, SongMeta} from './types';

export interface PipelineInput {
  file: File;
  title: string;
  artist: string;
  pastedLyrics: string;
  useOfficial: boolean;
  quality: Quality;
}

export type StepId = 'prepare' | 'identify' | 'lyrics' | 'sync';
export type StepUpdate = (id: StepId, state: 'running' | 'done' | 'skipped' | 'error', detail?: string) => void;

export interface PipelineResult {
  lines: Line[];
  meta: SongMeta;
  prepared: PreparedAudio;
  audio: AudioPayload;
  official?: LyricsResult | null;
}

/** Turn a lyrics database result into word arrays + optional line-time hints. */
export function wordsFromResult(r: LyricsResult): {words: string[][]; hints: (number | null)[]} {
  if (r.syncedLyrics) {
    const synced = parseLrc(r.syncedLyrics);
    if (synced.length) {
      return {
        words: synced.map((s) => s.text.split(/\s+/).filter(Boolean)),
        hints: synced.map((s) => s.time),
      };
    }
  }
  const words = splitLyrics(r.plainLyrics);
  return {words, hints: words.map(() => null)};
}

/** Ask Gemini for word timings of known lyrics; falls back to line hints if the AI fails. */
export async function syncKnownLyrics(
  audio: AudioPayload,
  words: string[][],
  hints: (number | null)[],
  duration: number,
  quality: Quality,
): Promise<{lines: Line[]; warning?: string}> {
  const base = linesFromWords(words);
  try {
    const res = await api.align({audio, lines: words, hints, duration, quality});
    return {lines: normalize(applyIndexTimings(base, res.words), duration)};
  } catch (err: any) {
    if (hints.some((h) => typeof h === 'number')) {
      return {
        lines: normalize(distributeByHints(base, hints, duration), duration),
        warning: `AI word sync failed (${err.message}). Used line timings from the lyrics database instead.`,
      };
    }
    throw err;
  }
}

export async function transcribe(audio: AudioPayload, duration: number, quality: Quality, language?: string): Promise<Line[]> {
  const res = await api.transcribe({audio, duration, quality, language});
  const lines: Line[] = (res.lines || [])
    .map((l) => ({id: uid(), words: (l.words || []).filter((w) => w.w?.trim()).map((w) => ({text: w.w.trim(), start: w.s, end: w.e}))}))
    .filter((l) => l.words.length);
  if (!lines.length) throw new ApiError('No vocals were detected in this audio.');
  return normalize(lines, duration);
}

export async function runPipeline(input: PipelineInput, step: StepUpdate, cached?: PreparedAudio): Promise<PipelineResult> {
  // 1. Prepare audio
  step('prepare', 'running');
  const prepared = cached || (await prepareAudio(input.file));
  const audio: AudioPayload = {data: await blobToBase64(prepared.blob), mimeType: prepared.mimeType};
  const duration = prepared.duration;
  step('prepare', 'done', `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, '0')} · ${(prepared.blob.size / 1024 / 1024).toFixed(1)} MB sent to AI`);

  const meta: SongMeta = {title: input.title.trim(), artist: input.artist.trim()};

  // 2. Identify
  const pasted = input.pastedLyrics.trim();
  if (meta.title || pasted) {
    step('identify', 'skipped', meta.title ? `Using "${meta.title}"${meta.artist ? ` by ${meta.artist}` : ''}` : 'Using your lyrics');
  } else {
    step('identify', 'running');
    try {
      const clip = sliceWav(prepared, 75);
      const clipAudio = clip === prepared ? audio : {data: await blobToBase64(clip.blob), mimeType: clip.mimeType};
      const id = await api.identify(clipAudio, 'fast');
      meta.language = id.language;
      if (id.confidence >= 0.45 && id.title) {
        meta.title = id.title;
        meta.artist = id.artist;
        step('identify', 'done', `${id.title} — ${id.artist}`);
      } else {
        step('identify', 'done', id.hasVocals === false ? 'No vocals detected' : 'Unknown song, will transcribe by ear');
      }
    } catch (err: any) {
      step('identify', 'done', 'Could not identify, will transcribe by ear');
    }
  }

  // 3. Lyrics
  let words: string[][] | null = null;
  let hints: (number | null)[] = [];
  let official: LyricsResult | null = null;
  if (pasted) {
    words = splitLyrics(pasted);
    hints = words.map(() => null);
    step('lyrics', 'done', `${words.length} lines from your lyrics`);
  } else if (input.useOfficial && meta.title) {
    step('lyrics', 'running');
    try {
      const results = await api.lyrics({title: meta.title, artist: meta.artist, duration: Math.round(duration)});
      official = results[0] || null;
      if (official) {
        const w = wordsFromResult(official);
        words = w.words;
        hints = w.hints;
        if (!meta.artist) meta.artist = official.artist;
        step('lyrics', 'done', `Official lyrics found${official.syncedLyrics ? ' (with line timing)' : ''} · ${words.length} lines`);
      } else step('lyrics', 'done', 'Not in the lyrics database, AI will transcribe');
    } catch {
      step('lyrics', 'done', 'Lyrics database unavailable, AI will transcribe');
    }
  } else {
    step('lyrics', 'skipped', 'AI will transcribe by ear');
  }

  // 4. Sync
  step('sync', 'running', 'Timing every single word…');
  let lines: Line[];
  if (words && words.length) {
    const r = await syncKnownLyrics(audio, words, hints, duration, input.quality);
    lines = r.lines;
    step('sync', 'done', r.warning || `${lines.reduce((n, l) => n + l.words.length, 0)} words synced`);
  } else {
    lines = await transcribe(audio, duration, input.quality, meta.language);
    step('sync', 'done', `${lines.reduce((n, l) => n + l.words.length, 0)} words transcribed & synced`);
  }

  return {lines, meta, prepared, audio, official};
}
