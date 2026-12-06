import {useRef, useState} from 'react';
import {motion} from 'motion/react';
import {FileAudio, FileVideo, Sparkles, UploadCloud, Wand2, AlertTriangle, ChevronDown} from 'lucide-react';
import {Button, Label, Panel, Segmented, Toggle, cx} from './ui';
import type {Quality} from '../lib/types';

export interface UploadOptions {
  file: File;
  title: string;
  artist: string;
  pastedLyrics: string;
  useOfficial: boolean;
  quality: Quality;
}

export default function UploadView({onStart, hasKey}: {onStart: (o: UploadOptions) => void; hasKey: boolean}) {
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [pasted, setPasted] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [useOfficial, setUseOfficial] = useState(true);
  const [quality, setQuality] = useState<Quality>('best');
  const input = useRef<HTMLInputElement>(null);

  const pick = (f?: File | null) => {
    if (!f) return;
    if (!/^(audio|video)\//.test(f.type) && !/\.(mp3|wav|m4a|aac|flac|ogg|opus|mp4|mov|webm|mkv)$/i.test(f.name)) return;
    setFile(f);
    if (!title) {
      const base = f.name.replace(/\.[^.]+$/, '');
      const parts = base.split(/\s+-\s+/);
      if (parts.length >= 2) {
        setArtist(parts[0].trim());
        setTitle(parts.slice(1).join(' - ').replace(/\(.*?(official|video|audio|lyrics).*?\)/gi, '').trim());
      }
    }
  };

  const isVideo = file?.type.startsWith('video');

  return (
    <div className="mx-auto w-full max-w-3xl px-5 pb-16 pt-6 md:pt-14">
      <motion.div initial={{opacity: 0, y: 16}} animate={{opacity: 1, y: 0}} transition={{duration: 0.7}} className="mb-10 text-center">
        <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-neutral-300">
          <Sparkles className="h-3.5 w-3.5 text-violet-300" /> Powered by Gemini
        </div>
        <h1 className="font-display text-5xl leading-[1.05] tracking-tight text-white md:text-7xl">
          Every word,
          <br />
          <span className="italic bg-gradient-to-r from-violet-200 via-fuchsia-100 to-cyan-200 bg-clip-text text-transparent">perfectly in time.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-md text-[15px] leading-relaxed text-neutral-400">
          Drop a song or video. LunaLyrics finds the official lyrics, syncs them word by word, and turns them into a beautiful lyric video.
        </p>
      </motion.div>

      {!hasKey && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Add your GEMINI_API_KEY in AI Studio → Secrets so the AI can transcribe and sync.</span>
        </div>
      )}

      <motion.div initial={{opacity: 0, y: 20}} animate={{opacity: 1, y: 0}} transition={{duration: 0.7, delay: 0.1}}>
        <Panel className="p-5 md:p-7">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              pick(e.dataTransfer.files?.[0]);
            }}
            onClick={() => input.current?.click()}
            className={cx(
              'group relative flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed px-6 py-12 text-center transition-all',
              drag ? 'border-violet-300 bg-violet-300/10' : 'border-white/15 bg-black/30 hover:border-white/30',
            )}
          >
            <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100 [background:radial-gradient(600px_circle_at_50%_0%,rgba(196,181,253,0.12),transparent_60%)]" />
            {file ? (
              <>
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10">
                  {isVideo ? <FileVideo className="h-6 w-6 text-cyan-200" /> : <FileAudio className="h-6 w-6 text-violet-200" />}
                </div>
                <div className="max-w-full truncate text-base font-medium text-white">{file.name}</div>
                <div className="mt-1 text-xs text-neutral-500">
                  {(file.size / 1024 / 1024).toFixed(1)} MB · tap to change
                </div>
              </>
            ) : (
              <>
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 transition-transform group-hover:-translate-y-1">
                  <UploadCloud className="h-6 w-6 text-white" />
                </div>
                <div className="text-base font-medium text-white">Upload audio or video</div>
                <div className="mt-1 text-xs text-neutral-500">MP3, WAV, M4A, FLAC, MP4, MOV, WebM</div>
              </>
            )}
            <input
              ref={input}
              type="file"
              accept="audio/*,video/*"
              className="hidden"
              onChange={(e) => pick(e.target.files?.[0])}
            />
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div>
              <Label>Song title (optional)</Label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Auto-detected" className="luna-input" />
            </div>
            <div>
              <Label>Artist (optional)</Label>
              <input value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Auto-detected" className="luna-input" />
            </div>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Toggle checked={useOfficial} onChange={setUseOfficial} label="Pull official lyrics" />
            <Segmented
              value={quality}
              onChange={setQuality}
              options={[
                {value: 'best', label: 'Best accuracy'},
                {value: 'fast', label: 'Faster'},
              ]}
            />
          </div>

          <button
            type="button"
            onClick={() => setShowPaste((s) => !s)}
            className="mt-4 flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white"
          >
            <ChevronDown className={cx('h-3.5 w-3.5 transition-transform', showPaste && 'rotate-180')} />I have the lyrics already
          </button>
          {showPaste && (
            <textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={6}
              placeholder="Paste lyrics here, one line per row. LunaLyrics will sync every word to the audio."
              className="luna-input mt-3 resize-y font-mono text-xs leading-relaxed"
            />
          )}

          <Button
            variant="primary"
            className="mt-6 w-full py-3.5 text-[15px]"
            disabled={!file}
            onClick={() => file && onStart({file, title, artist, pastedLyrics: pasted, useOfficial, quality})}
          >
            <Wand2 className="h-4 w-4" /> Generate synced lyrics
          </Button>
        </Panel>
      </motion.div>

      <div className="mt-8 grid grid-cols-3 gap-3 text-center text-[11px] text-neutral-500">
        {['Word-level sync', 'Official lyrics', 'MP4 / LRC / SRT export'].map((t) => (
          <div key={t} className="rounded-2xl border border-white/5 bg-white/[0.02] px-2 py-3">
            {t}
          </div>
        ))}
      </div>
    </div>
  );
}
