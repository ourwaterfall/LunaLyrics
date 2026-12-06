/**
 * LunaLyrics server
 * - Keeps the Gemini API key on the server (AI Studio injects GEMINI_API_KEY).
 * - /api/identify   : recognise the song (title / artist / language)
 * - /api/lyrics     : search official lyrics (LRCLIB, free public database)
 * - /api/align      : word-level timestamps for given lyrics (by index, so no lyric text is generated)
 * - /api/transcribe : word-level transcription when no official lyrics exist
 */
import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {GoogleGenAI, Type} from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.GEMINI_API_KEY || process.env.API_KEY || '';
const ai = new GoogleGenAI({apiKey: API_KEY});

type Quality = 'best' | 'fast';
const MODELS: Record<Quality, string[]> = {
  best: ['gemini-3-pro-preview', 'gemini-2.5-pro', 'gemini-3-flash-preview', 'gemini-2.5-flash'],
  fast: ['gemini-3-flash-preview', 'gemini-2.5-flash', 'gemini-2.5-pro'],
};

interface AudioIn {
  data: string; // base64
  mimeType: string;
}

const INLINE_LIMIT = 14 * 1024 * 1024; // base64 chars; Gemini inline requests must stay < 20MB

async function audioPart(audio: AudioIn): Promise<any> {
  if (!audio?.data) throw new Error('No audio received.');
  if (audio.data.length < INLINE_LIMIT) {
    return {inlineData: {mimeType: audio.mimeType, data: audio.data}};
  }
  // Large file: upload through the Files API.
  const ext = (audio.mimeType.split('/')[1] || 'bin').split(';')[0];
  const tmp = path.join(os.tmpdir(), `luna-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`);
  fs.writeFileSync(tmp, Buffer.from(audio.data, 'base64'));
  try {
    let file: any = await ai.files.upload({file: tmp, config: {mimeType: audio.mimeType}});
    const started = Date.now();
    while (file.state === 'PROCESSING' && Date.now() - started < 120_000) {
      await new Promise((r) => setTimeout(r, 1500));
      file = await ai.files.get({name: file.name});
    }
    if (file.state === 'FAILED') throw new Error('Gemini could not process this file.');
    return {fileData: {fileUri: file.uri, mimeType: audio.mimeType}};
  } finally {
    fs.rm(tmp, () => {});
  }
}

function isSkippable(err: any): boolean {
  const msg = String(err?.message || err).toLowerCase();
  const status = err?.status || err?.code;
  return (
    status === 404 ||
    status === 429 ||
    status === 503 ||
    msg.includes('not found') ||
    msg.includes('not supported') ||
    msg.includes('unsupported') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('quota') ||
    msg.includes('resource_exhausted')
  );
}

async function generateJSON(quality: Quality, parts: any[], schema: any, temperature = 0.2): Promise<any> {
  if (!API_KEY) throw new Error('GEMINI_API_KEY is missing. Add it in AI Studio → Secrets.');
  const models = MODELS[quality] || MODELS.best;
  let lastErr: any;
  for (const model of models) {
    try {
      const res = await ai.models.generateContent({
        model,
        contents: [{role: 'user', parts}],
        config: {
          responseMimeType: 'application/json',
          responseSchema: schema,
          temperature,
          maxOutputTokens: 65536,
        },
      });
      const finish = res.candidates?.[0]?.finishReason;
      const text = res.text;
      if (!text) {
        if (String(finish).includes('RECITATION')) {
          const e: any = new Error(
            'Gemini blocked writing these lyrics out (copyright filter). Add the song title and artist, or paste the lyrics, and LunaLyrics will sync them instead.',
          );
          e.code = 'RECITATION';
          throw e;
        }
        throw new Error(`Empty response from ${model} (${finish || 'unknown'}).`);
      }
      const json = JSON.parse(text);
      return {model, json};
    } catch (err: any) {
      lastErr = err;
      if (err?.code === 'RECITATION') throw err;
      if (isSkippable(err)) {
        console.warn(`[luna] ${model} failed, trying next:`, err?.message);
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new Error('All Gemini models failed.');
}

// ---------- Schemas ----------
const identifySchema = {
  type: Type.OBJECT,
  properties: {
    isMusic: {type: Type.BOOLEAN},
    hasVocals: {type: Type.BOOLEAN},
    title: {type: Type.STRING},
    artist: {type: Type.STRING},
    language: {type: Type.STRING},
    confidence: {type: Type.NUMBER},
  },
  required: ['isMusic', 'hasVocals', 'title', 'artist', 'language', 'confidence'],
};

const alignSchema = {
  type: Type.OBJECT,
  properties: {
    words: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          i: {type: Type.INTEGER},
          s: {type: Type.NUMBER},
          e: {type: Type.NUMBER},
        },
        required: ['i', 's', 'e'],
      },
    },
  },
  required: ['words'],
};

const transcribeSchema = {
  type: Type.OBJECT,
  properties: {
    lines: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          words: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                w: {type: Type.STRING},
                s: {type: Type.NUMBER},
                e: {type: Type.NUMBER},
              },
              required: ['w', 's', 'e'],
            },
          },
        },
        required: ['words'],
      },
    },
  },
  required: ['lines'],
};

function fmt(sec: number) {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(2).padStart(5, '0');
  return `${m}:${s}`;
}

// ---------- App ----------
async function start() {
  const app = express();
  app.use(express.json({limit: '200mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true, hasKey: Boolean(API_KEY)});
  });

  app.post('/api/identify', async (req, res) => {
    try {
      const {audio, quality = 'fast'} = req.body as {audio: AudioIn; quality?: Quality};
      const part = await audioPart(audio);
      const {json, model} = await generateJSON(quality, [
        part,
        {
          text:
            'Listen to this audio clip (the opening of a song). Identify the song if you can recognise it. ' +
            'Return the official song title and primary artist exactly as published. If you are not sure, give your best guess ' +
            'and a low confidence (0-1). Also say whether it is music, whether it has sung vocals, and the main language of the vocals (ISO name, e.g. "English").',
        },
      ], identifySchema, 0.1);
      res.json({...json, model});
    } catch (err: any) {
      res.status(500).json({error: err?.message || String(err), code: err?.code});
    }
  });

  app.get('/api/lyrics', async (req, res) => {
    try {
      const title = String(req.query.title || '').trim();
      const artist = String(req.query.artist || '').trim();
      const q = String(req.query.q || '').trim();
      const duration = Number(req.query.duration || 0);
      const headers = {'User-Agent': 'LunaLyrics/1.0 (https://github.com/ourwaterfall/LunaLyrics)'};
      const urls: string[] = [];
      if (title) {
        const p = new URLSearchParams({track_name: title});
        if (artist) p.set('artist_name', artist);
        urls.push(`https://lrclib.net/api/search?${p}`);
      }
      const free = q || [artist, title].filter(Boolean).join(' ');
      if (free) urls.push(`https://lrclib.net/api/search?${new URLSearchParams({q: free})}`);
      const seen = new Set<number>();
      const results: any[] = [];
      for (const url of urls) {
        const r = await fetch(url, {headers});
        if (!r.ok) continue;
        const list = (await r.json()) as any[];
        for (const it of list || []) {
          if (seen.has(it.id) || it.instrumental || !(it.plainLyrics || it.syncedLyrics)) continue;
          seen.add(it.id);
          results.push({
            id: it.id,
            title: it.trackName,
            artist: it.artistName,
            album: it.albumName,
            duration: it.duration,
            plainLyrics: it.plainLyrics || '',
            syncedLyrics: it.syncedLyrics || '',
          });
        }
        if (results.length >= 8) break;
      }
      if (duration > 0) {
        results.sort((a, b) => {
          const da = Math.abs((a.duration || 0) - duration) + (a.syncedLyrics ? 0 : 3);
          const db = Math.abs((b.duration || 0) - duration) + (b.syncedLyrics ? 0 : 3);
          return da - db;
        });
      }
      res.json({results: results.slice(0, 8)});
    } catch (err: any) {
      res.status(500).json({error: err?.message || String(err)});
    }
  });

  app.post('/api/align', async (req, res) => {
    try {
      const {audio, lines, hints, duration, quality = 'best'} = req.body as {
        audio: AudioIn;
        lines: string[][];
        hints?: (number | null)[];
        duration: number;
        quality?: Quality;
      };
      if (!Array.isArray(lines) || !lines.length) throw new Error('No lyrics to align.');
      let idx = 0;
      const tagged = lines
        .map((words, li) => {
          const hint = hints?.[li];
          const h = typeof hint === 'number' ? ` (≈${fmt(hint)})` : '';
          return `L${li + 1}${h}: ` + words.map((w) => `[${idx++}]${w}`).join(' ');
        })
        .join('\n');
      const total = idx;
      const part = await audioPart(audio);
      const prompt =
        `You are a world-class lyric synchronisation engineer creating word-by-word karaoke timing.\n` +
        `The attached audio is ${duration.toFixed(2)} seconds long. Below are the official lyrics. Every word has an index in square brackets (0 to ${total - 1}).\n` +
        (hints?.some((h) => typeof h === 'number')
          ? `Some lines have an approximate start time from a lyrics database (≈m:ss.xx). They may be offset by a second or two, so trust the audio first.\n`
          : '') +
        `\nFor EVERY index, listen carefully and return:\n` +
        `- s: the exact moment (seconds, 2 decimals) the singer starts that word\n` +
        `- e: the moment the word ends (include held / stretched notes)\n` +
        `Rules: return all ${total} indices exactly once, in order; times never go backwards; s < e; stay inside 0..${duration.toFixed(2)}. ` +
        `If a word is not clearly audible or is skipped, estimate it from its neighbours. Repeated sections (choruses) must be timed where they actually occur in this recording. ` +
        `Never output lyric text, only indices and times.\n\nLYRICS:\n${tagged}`;
      const {json, model} = await generateJSON(quality, [part, {text: prompt}], alignSchema, 0.1);
      res.json({words: json.words || [], total, model});
    } catch (err: any) {
      res.status(500).json({error: err?.message || String(err), code: err?.code});
    }
  });

  app.post('/api/transcribe', async (req, res) => {
    try {
      const {audio, duration, language, quality = 'best'} = req.body as {
        audio: AudioIn;
        duration: number;
        language?: string;
        quality?: Quality;
      };
      const part = await audioPart(audio);
      const prompt =
        `You are a professional lyric transcriber and karaoke timing engineer. Transcribe the SUNG vocals of this ${duration.toFixed(2)}-second song, word by word, with precise timing.\n` +
        (language ? `The vocals are mostly in ${language}.\n` : '') +
        `- Split into lyric lines the way official lyrics are written (one sung phrase per line, usually 3-10 words).\n` +
        `- Use correct spelling, natural capitalisation and the singer's actual words (keep slang, contractions).\n` +
        `- Put background vocals / ad-libs in parentheses as their own words, e.g. "(yeah)".\n` +
        `- For each word: w = the word, s = start seconds (2 decimals), e = end seconds (include held notes).\n` +
        `- Skip instrumental parts. Times never go backwards and stay within 0..${duration.toFixed(2)}.`;
      const {json, model} = await generateJSON(quality, [part, {text: prompt}], transcribeSchema, 0.2);
      res.json({lines: json.lines || [], model});
    } catch (err: any) {
      res.status(500).json({error: err?.message || String(err), code: err?.code});
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer} = await import('vite');
    const vite = await createServer({
      server: {middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true'},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const dist = path.join(process.cwd(), 'dist');
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LunaLyrics running on http://localhost:${PORT}`);
  });
}

start();
