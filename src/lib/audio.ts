/** Decode any audio/video file in the browser and turn it into a small mono WAV for Gemini. */

export interface PreparedAudio {
  blob: Blob;
  mimeType: string;
  duration: number;
  samples?: Float32Array;
  sampleRate?: number;
}

export async function prepareAudio(file: File, targetRate = 16000): Promise<PreparedAudio> {
  try {
    const buf = await file.arrayBuffer();
    const Ctx = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext;
    const ctx = new Ctx();
    const decoded = await ctx.decodeAudioData(buf);
    ctx.close();
    const length = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const off = new OfflineAudioContext(1, length, targetRate);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    const rendered = await off.startRendering();
    const samples = rendered.getChannelData(0);
    return {
      blob: encodeWav(samples, targetRate),
      mimeType: 'audio/wav',
      duration: decoded.duration,
      samples,
      sampleRate: targetRate,
    };
  } catch {
    // Fall back to sending the original file (Gemini understands most audio & video formats).
    const duration = await mediaDuration(file);
    return {blob: file, mimeType: file.type || 'audio/mpeg', duration};
  }
}

export function sliceWav(p: PreparedAudio, seconds: number): PreparedAudio {
  if (!p.samples || !p.sampleRate) return p;
  const end = Math.min(p.samples.length, Math.floor(seconds * p.sampleRate));
  const part = p.samples.subarray(0, end);
  return {blob: encodeWav(part, p.sampleRate), mimeType: 'audio/wav', duration: end / p.sampleRate};
}

export function mediaDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement(file.type.startsWith('video') ? 'video' : 'audio');
    el.preload = 'metadata';
    el.src = URL.createObjectURL(file);
    el.onloadedmetadata = () => {
      resolve(isFinite(el.duration) ? el.duration : 0);
      URL.revokeObjectURL(el.src);
    };
    el.onerror = () => resolve(0);
  });
}

function encodeWav(samples: Float32Array, rate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], {type: 'audio/wav'});
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
