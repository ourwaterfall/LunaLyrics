export interface Word {
  text: string;
  start: number;
  end: number;
}

export interface Line {
  id: string;
  words: Word[];
}

export interface SongMeta {
  title: string;
  artist: string;
  language?: string;
}

export type EffectId = 'karaoke' | 'glow' | 'rise' | 'bounce' | 'typewriter' | 'neon';
export type BackgroundId = 'aurora' | 'stars' | 'video' | 'image' | 'solid';
export type Aspect = '9:16' | '16:9' | '1:1';
export type Quality = 'best' | 'fast';

export interface Style {
  effect: EffectId;
  background: BackgroundId;
  font: string;
  textColor: string;
  accent: string;
  accent2: string;
  aspect: Aspect;
  fontScale: number;
  align: 'center' | 'left';
  showTitle: boolean;
  showVisualizer: boolean;
  bgBlur: number;
  bgDim: number;
  uppercase: boolean;
}

export interface LyricsResult {
  id: number;
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  plainLyrics: string;
  syncedLyrics: string;
}

export const DEFAULT_STYLE: Style = {
  effect: 'karaoke',
  background: 'aurora',
  font: 'Inter',
  textColor: '#ffffff',
  accent: '#c4b5fd',
  accent2: '#67e8f9',
  aspect: '9:16',
  fontScale: 1,
  align: 'center',
  showTitle: true,
  showVisualizer: true,
  bgBlur: 24,
  bgDim: 0.55,
  uppercase: false,
};
