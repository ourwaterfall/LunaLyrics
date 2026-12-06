/** Real-time canvas + audio recorder → MP4 (where supported) or WebM. */

export function pickMime(): {mime: string; ext: string} {
  const options = [
    {mime: 'video/mp4;codecs=avc1.640028,mp4a.40.2', ext: 'mp4'},
    {mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4'},
    {mime: 'video/mp4', ext: 'mp4'},
    {mime: 'video/webm;codecs=vp9,opus', ext: 'webm'},
    {mime: 'video/webm;codecs=vp8,opus', ext: 'webm'},
    {mime: 'video/webm', ext: 'webm'},
  ];
  if (typeof MediaRecorder === 'undefined') return {mime: '', ext: 'webm'};
  return options.find((o) => MediaRecorder.isTypeSupported(o.mime)) || {mime: '', ext: 'webm'};
}

export interface ExportOptions {
  media: HTMLMediaElement;
  audioStream: MediaStream;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  start?: number;
  end?: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void;
  onProgress: (p: number) => void;
  signal: {cancelled: boolean};
}

export async function exportVideo(o: ExportOptions): Promise<{blob: Blob; ext: string}> {
  const canvas = document.createElement('canvas');
  canvas.width = o.width;
  canvas.height = o.height;
  const ctx = canvas.getContext('2d', {alpha: false})!;
  const start = o.start ?? 0;
  const end = o.end ?? o.media.duration;
  o.draw(ctx, o.width, o.height, start);

  const stream = canvas.captureStream(o.fps);
  o.audioStream.getAudioTracks().forEach((t) => stream.addTrack(t));
  const {mime, ext} = pickMime();
  const rec = new MediaRecorder(stream, {
    mimeType: mime || undefined,
    videoBitsPerSecond: o.bitrate,
    audioBitsPerSecond: 192_000,
  });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  o.media.pause();
  o.media.currentTime = start;
  await new Promise((r) => setTimeout(r, 250));

  return new Promise((resolve, reject) => {
    let raf = 0;
    const finish = () => {
      cancelAnimationFrame(raf);
      o.media.pause();
      if (rec.state !== 'inactive') rec.stop();
    };
    rec.onstop = () => {
      stream.getVideoTracks().forEach((t) => t.stop());
      if (o.signal.cancelled) return reject(new Error('cancelled'));
      resolve({blob: new Blob(chunks, {type: mime || `video/${ext}`}), ext});
    };
    rec.onerror = (e: any) => reject(e?.error || new Error('Recording failed'));
    const loop = () => {
      const t = o.media.currentTime;
      o.draw(ctx, o.width, o.height, t);
      o.onProgress(Math.min(1, (t - start) / Math.max(0.1, end - start)));
      if (o.signal.cancelled || t >= end - 0.02 || o.media.ended) return finish();
      raf = requestAnimationFrame(loop);
    };
    rec.start(1000);
    o.media
      .play()
      .then(() => {
        raf = requestAnimationFrame(loop);
      })
      .catch((err) => {
        finish();
        reject(err);
      });
    o.media.addEventListener('ended', finish, {once: true});
  });
}
