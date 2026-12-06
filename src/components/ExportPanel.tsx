import {useState} from 'react';
import {Download, Film, FileText, Square} from 'lucide-react';
import {Button, Label, Segmented} from './ui';
import {pickMime} from '../lib/exporter';
import {download, safeName, toEnhancedLrc, toJson, toLrc, toSrt, toTxt} from '../lib/lyrics';
import type {Line, SongMeta} from '../lib/types';

export default function ExportPanel({
  lines,
  meta,
  exporting,
  progress,
  onExport,
  onCancel,
}: {
  lines: Line[];
  meta: SongMeta;
  exporting: boolean;
  progress: number;
  onExport: (o: {res: 720 | 1080; fps: 30 | 60}) => void;
  onCancel: () => void;
}) {
  const [res, setRes] = useState<'720' | '1080'>('1080');
  const [fps, setFps] = useState<'30' | '60'>('30');
  const fmt = pickMime();
  const name = safeName(meta.artist ? `${meta.artist} - ${meta.title}` : meta.title);
  const m = {title: meta.title, artist: meta.artist};

  const files = [
    {label: 'Word-synced LRC', hint: 'Enhanced LRC, word timing', fn: () => download(`${name}.lrc`, toEnhancedLrc(lines, m))},
    {label: 'Line LRC', hint: 'Apple Music / Spotify style', fn: () => download(`${name}.line.lrc`, toLrc(lines, m))},
    {label: 'SRT subtitles', hint: 'YouTube, CapCut, Premiere', fn: () => download(`${name}.srt`, toSrt(lines))},
    {label: 'JSON', hint: 'Every word with start/end', fn: () => download(`${name}.json`, toJson(lines, m), 'application/json')},
    {label: 'Plain text', hint: 'Just the lyrics', fn: () => download(`${name}.txt`, toTxt(lines))},
  ];

  return (
    <div className="space-y-7">
      <section>
        <Label>Lyric video</Label>
        <div className="space-y-3">
          <Segmented
            value={res}
            onChange={setRes}
            options={[
              {value: '1080', label: '1080p'},
              {value: '720', label: '720p'},
            ]}
          />
          <Segmented
            value={fps}
            onChange={setFps}
            options={[
              {value: '30', label: '30 fps'},
              {value: '60', label: '60 fps'},
            ]}
          />
        </div>
        {exporting ? (
          <div className="mt-4 rounded-2xl border border-white/10 bg-black/30 p-4">
            <div className="mb-2 flex justify-between text-xs text-neutral-400">
              <span>Recording your video in real time…</span>
              <span className="tabular-nums text-white">{Math.round(progress * 100)}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-300 to-cyan-200 transition-[width] duration-300"
                style={{width: `${progress * 100}%`}}
              />
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-neutral-500">Keep this tab open and on screen until it finishes.</p>
            <Button variant="danger" className="mt-3 w-full" onClick={onCancel}>
              <Square className="h-3.5 w-3.5" /> Cancel
            </Button>
          </div>
        ) : (
          <Button
            variant="primary"
            className="mt-4 w-full py-3.5"
            disabled={!lines.length || !fmt.mime}
            onClick={() => onExport({res: Number(res) as 720 | 1080, fps: Number(fps) as 30 | 60})}
          >
            <Film className="h-4 w-4" /> Export {fmt.ext.toUpperCase()} video
          </Button>
        )}
        {!fmt.mime && <p className="mt-2 text-xs text-amber-200">This browser can't record video. Try Chrome or Edge.</p>}
        {fmt.ext === 'webm' && fmt.mime && (
          <p className="mt-2 text-[11px] text-neutral-500">This browser records WebM. Chrome 126+ records MP4 directly.</p>
        )}
      </section>

      <section>
        <Label>Lyrics files</Label>
        <div className="space-y-2">
          {files.map((f) => (
            <button
              key={f.label}
              onClick={f.fn}
              disabled={!lines.length}
              className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-left transition-colors hover:border-white/25 disabled:opacity-40"
            >
              <FileText className="h-4 w-4 text-violet-200" />
              <div className="flex-1">
                <div className="text-sm text-white">{f.label}</div>
                <div className="text-[11px] text-neutral-500">{f.hint}</div>
              </div>
              <Download className="h-4 w-4 text-neutral-500" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
