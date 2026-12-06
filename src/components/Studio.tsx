import {useCallback, useEffect, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {Pause, Play, RotateCcw, RotateCw, Plus, Type, Palette, Download} from 'lucide-react';
import PreviewCanvas from './PreviewCanvas';
import LyricsPanel from './LyricsPanel';
import StylePanel from './StylePanel';
import ExportPanel from './ExportPanel';
import {Button, Panel, cx} from './ui';
import {ASPECT_SIZE, renderFrame, type Scene} from '../lib/renderer';
import {exportVideo} from '../lib/exporter';
import {download, fmtTime, safeName} from '../lib/lyrics';
import type {AudioPayload} from '../lib/api';
import type {Line, Quality, SongMeta, Style} from '../lib/types';

interface Props {
  initialLines: Line[];
  initialMeta: SongMeta;
  mediaUrl: string;
  isVideo: boolean;
  duration: number;
  audio: AudioPayload;
  quality: Quality;
  style: Style;
  setStyle: (s: Style) => void;
  onNew: () => void;
}

interface Graph {
  ctx: AudioContext;
  analyser: AnalyserNode;
  dest: MediaStreamAudioDestinationNode;
  out: GainNode;
}

function useHistory(initial: Line[]) {
  const [state, setState] = useState({past: [] as Line[][], present: initial, future: [] as Line[][]});
  const commit = useCallback(
    (next: Line[]) => setState((s) => ({past: [...s.past.slice(-60), s.present], present: next, future: []})),
    [],
  );
  const undo = useCallback(
    () =>
      setState((s) =>
        s.past.length ? {past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future]} : s,
      ),
    [],
  );
  const redo = useCallback(
    () => setState((s) => (s.future.length ? {past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1)} : s)),
    [],
  );
  return {lines: state.present, commit, undo, redo, canUndo: state.past.length > 0, canRedo: state.future.length > 0};
}

export default function Studio(p: Props) {
  const hist = useHistory(p.initialLines);
  const [meta, setMeta] = useState(p.initialMeta);
  const [tab, setTab] = useState<'lyrics' | 'style' | 'export'>('lyrics');
  const [media, setMedia] = useState<HTMLMediaElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(p.duration);
  const [toast, setToast] = useState<string | null>(null);
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const graph = useRef<Graph | null>(null);
  const freq = useRef<Uint8Array | null>(null);
  const cancelRef = useRef({cancelled: false});

  const linesRef = useRef(hist.lines);
  linesRef.current = hist.lines;
  const styleRef = useRef(p.style);
  styleRef.current = p.style;
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const bgRef = useRef(bgImage);
  bgRef.current = bgImage;

  const notify = useCallback((m: string) => {
    setToast(m);
    window.clearTimeout((notify as any)._t);
    (notify as any)._t = window.setTimeout(() => setToast(null), 4200);
  }, []);

  // Save edits locally
  useEffect(() => {
    try {
      localStorage.setItem('luna:last', JSON.stringify({lines: hist.lines, meta}));
    } catch {}
  }, [hist.lines, meta]);

  const ensureGraph = useCallback(() => {
    if (!media) return null;
    if (!graph.current) {
      const Ctx = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext;
      const ctx = new Ctx();
      const src = ctx.createMediaElementSource(media);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      const out = ctx.createGain();
      const dest = ctx.createMediaStreamDestination();
      src.connect(analyser);
      analyser.connect(out);
      out.connect(ctx.destination);
      src.connect(dest);
      graph.current = {ctx, analyser, dest, out};
      freq.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }
    if (graph.current.ctx.state === 'suspended') graph.current.ctx.resume();
    return graph.current;
  }, [media]);

  // playhead
  useEffect(() => {
    if (!media) return;
    let raf = 0;
    let last = -1;
    const loop = () => {
      const t = media.currentTime;
      if (Math.abs(t - last) > 0.04) {
        last = t;
        setTime(t);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onMeta = () => isFinite(media.duration) && setDuration(media.duration);
    media.addEventListener('play', onPlay);
    media.addEventListener('pause', onPause);
    media.addEventListener('loadedmetadata', onMeta);
    return () => {
      cancelAnimationFrame(raf);
      media.removeEventListener('play', onPlay);
      media.removeEventListener('pause', onPause);
      media.removeEventListener('loadedmetadata', onMeta);
    };
  }, [media]);

  const toggle = () => {
    if (!media || exporting) return;
    ensureGraph();
    if (media.paused) media.play();
    else media.pause();
  };

  const seekBy = (d: number) => media && !exporting && (media.currentTime = Math.max(0, Math.min(duration, media.currentTime + d)));

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space' && !document.querySelector('[data-tapmode]')) {
        e.preventDefault();
        toggle();
      }
      if (e.code === 'ArrowLeft') seekBy(-3);
      if (e.code === 'ArrowRight') seekBy(3);
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
        e.preventDefault();
        e.shiftKey ? hist.redo() : hist.undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const getScene = useCallback((): Scene => {
    if (graph.current && freq.current) graph.current.analyser.getByteFrequencyData(freq.current as Uint8Array<ArrayBuffer>);
    return {
      t: media?.currentTime ?? 0,
      lines: linesRef.current,
      style: styleRef.current,
      meta: metaRef.current,
      duration,
      bgVideo: p.isVideo ? (media as HTMLVideoElement) : null,
      bgImage: bgRef.current,
      freq: graph.current ? freq.current : null,
    };
  }, [media, duration, p.isVideo]);

  const onExport = async ({res, fps}: {res: 720 | 1080; fps: 30 | 60}) => {
    if (!media) return;
    const g = ensureGraph();
    if (!g) return;
    const [bw, bh] = ASPECT_SIZE[p.style.aspect];
    const k = res / 1080;
    const w = Math.round((bw * k) / 2) * 2;
    const h = Math.round((bh * k) / 2) * 2;
    cancelRef.current = {cancelled: false};
    setExporting(true);
    setProgress(0);
    try {
      const {blob, ext} = await exportVideo({
        media,
        audioStream: g.dest.stream,
        width: w,
        height: h,
        fps,
        bitrate: res === 1080 ? 12_000_000 : 6_000_000,
        draw: (ctx, cw, ch, t) => renderFrame(ctx, cw, ch, {...getScene(), t}),
        onProgress: setProgress,
        signal: cancelRef.current,
      });
      download(`${safeName(meta.artist ? `${meta.artist} - ${meta.title}` : meta.title)}_lyrics.${ext}`, blob);
      notify('Your lyric video is downloading');
    } catch (e: any) {
      if (e?.message !== 'cancelled') notify(`Export failed: ${e?.message || e}`);
    } finally {
      setExporting(false);
    }
  };

  const tabs = [
    {id: 'lyrics' as const, label: 'Lyrics', icon: Type},
    {id: 'style' as const, label: 'Style', icon: Palette},
    {id: 'export' as const, label: 'Export', icon: Download},
  ];

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-3 pb-6 md:px-6 lg:h-[calc(100vh-72px)] lg:flex-row">
      {/* left: preview */}
      <div className="flex min-w-0 flex-col gap-3 lg:w-[46%] lg:shrink-0">
        <div className="flex items-center gap-2 px-1">
          <div className="min-w-0 flex-1">
            <input
              value={meta.title}
              onChange={(e) => setMeta({...meta, title: e.target.value})}
              placeholder="Song title"
              className="w-full truncate bg-transparent font-display text-2xl text-white outline-none placeholder:text-neutral-600"
            />
            <input
              value={meta.artist}
              onChange={(e) => setMeta({...meta, artist: e.target.value})}
              placeholder="Artist"
              className="w-full truncate bg-transparent text-sm text-neutral-400 outline-none placeholder:text-neutral-600"
            />
          </div>
          <Button variant="soft" className="shrink-0 px-3 py-2 text-xs" onClick={p.onNew}>
            <Plus className="h-4 w-4" /> New
          </Button>
        </div>

        <Panel className="relative flex flex-1 items-center justify-center overflow-hidden p-3">
          <PreviewCanvas
            getScene={getScene}
            style={p.style}
            className={cx(
              'max-w-full rounded-2xl shadow-2xl shadow-black/60',
              p.style.aspect === '16:9' ? 'w-full' : 'max-h-[58vh] w-auto lg:max-h-[calc(100vh-280px)]',
            )}
          />
          <button onClick={toggle} className="absolute inset-0" aria-label="Play or pause" />
        </Panel>

        {/* transport */}
        <Panel className="flex items-center gap-3 px-4 py-3">
          <button onClick={() => seekBy(-5)} className="text-neutral-400 hover:text-white" aria-label="Back 5s">
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            onClick={toggle}
            disabled={exporting}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-neutral-950 transition-transform active:scale-90 disabled:opacity-40"
            aria-label={playing ? 'Pause' : 'Play'}
          >
            {playing ? <Pause className="h-5 w-5" fill="currentColor" /> : <Play className="ml-0.5 h-5 w-5" fill="currentColor" />}
          </button>
          <button onClick={() => seekBy(5)} className="text-neutral-400 hover:text-white" aria-label="Forward 5s">
            <RotateCw className="h-4 w-4" />
          </button>
          <span className="w-10 text-right font-mono text-[11px] tabular-nums text-neutral-400">{fmtTime(time)}</span>
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.01}
            value={Math.min(time, duration || 1)}
            disabled={exporting}
            onChange={(e) => media && (media.currentTime = Number(e.target.value))}
            className="luna-range flex-1"
          />
          <span className="w-10 font-mono text-[11px] tabular-nums text-neutral-500">{fmtTime(duration)}</span>
        </Panel>

        {p.isVideo ? (
          <video
            ref={setMedia as any}
            src={p.mediaUrl}
            playsInline
            preload="auto"
            className="pointer-events-none fixed -left-[9999px] top-0 h-2 w-2 opacity-0"
          />
        ) : (
          <audio ref={setMedia as any} src={p.mediaUrl} preload="auto" className="hidden" />
        )}
      </div>

      {/* right: editor */}
      <Panel className="flex min-h-[70vh] min-w-0 flex-1 flex-col p-3 md:p-4 lg:min-h-0">
        <div className="mb-4 flex gap-1 rounded-2xl bg-black/30 p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cx(
                'flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-medium transition-all',
                tab === t.id ? 'bg-white text-neutral-950' : 'text-neutral-400 hover:text-white',
              )}
            >
              <t.icon className="h-4 w-4" /> {t.label}
            </button>
          ))}
        </div>
        <div className={cx('min-h-0 flex-1', tab === 'lyrics' ? 'flex flex-col' : 'luna-scroll overflow-y-auto pr-1')}>
          {tab === 'lyrics' && (
            <LyricsPanel
              lines={hist.lines}
              commit={hist.commit}
              undo={hist.undo}
              redo={hist.redo}
              canUndo={hist.canUndo}
              canRedo={hist.canRedo}
              media={media}
              time={time}
              duration={duration}
              audio={p.audio}
              quality={p.quality}
              meta={meta}
              setMeta={setMeta}
              notify={notify}
            />
          )}
          {tab === 'style' && (
            <StylePanel
              style={p.style}
              set={(patch) => p.setStyle({...p.style, ...patch})}
              isVideo={p.isVideo}
              hasImage={!!bgImage}
              onImage={(f) => {
                const img = new Image();
                img.onload = () => setBgImage(img);
                img.src = URL.createObjectURL(f);
              }}
            />
          )}
          {tab === 'export' && (
            <ExportPanel
              lines={hist.lines}
              meta={meta}
              exporting={exporting}
              progress={progress}
              onExport={onExport}
              onCancel={() => {
                cancelRef.current.cancelled = true;
                media?.pause();
              }}
            />
          )}
        </div>
      </Panel>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{opacity: 0, y: 20}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: 20}}
            className="fixed bottom-5 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-2xl border border-white/10 bg-neutral-900/95 px-4 py-3 text-sm text-white shadow-2xl backdrop-blur"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
