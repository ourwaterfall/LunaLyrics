import type {LyricsResult, Quality} from './types';

export class ApiError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error || `Request failed (${res.status})`, json.code);
  return json as T;
}

export interface AudioPayload {
  data: string;
  mimeType: string;
}

export interface IdentifyResult {
  isMusic: boolean;
  hasVocals: boolean;
  title: string;
  artist: string;
  language: string;
  confidence: number;
  model: string;
}

export const api = {
  health: async (): Promise<{hasKey: boolean}> => {
    try {
      const r = await fetch('/api/health');
      return await r.json();
    } catch {
      return {hasKey: true};
    }
  },
  identify: (audio: AudioPayload, quality: Quality = 'fast') =>
    post<IdentifyResult>('/api/identify', {audio, quality}),
  lyrics: async (p: {title?: string; artist?: string; q?: string; duration?: number}) => {
    const params = new URLSearchParams();
    Object.entries(p).forEach(([k, v]) => v !== undefined && v !== '' && params.set(k, String(v)));
    const r = await fetch(`/api/lyrics?${params}`);
    const json = await r.json();
    if (!r.ok) throw new ApiError(json.error || 'Lyrics search failed');
    return json.results as LyricsResult[];
  },
  align: (body: {
    audio: AudioPayload;
    lines: string[][];
    hints?: (number | null)[];
    duration: number;
    quality: Quality;
  }) => post<{words: {i: number; s: number; e: number}[]; total: number; model: string}>('/api/align', body),
  transcribe: (body: {audio: AudioPayload; duration: number; language?: string; quality: Quality}) =>
    post<{lines: {words: {w: string; s: number; e: number}[]}[]; model: string}>('/api/transcribe', body),
};
