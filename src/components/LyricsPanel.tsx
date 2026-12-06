import {useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  Undo2,
  Redo2,
  Hand,
  RefreshCw,
  Music2,
  Crosshair,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {Button, Label, Spinner, cx} from './ui';
import {api, type AudioPayload} from '../lib/api';
import {fmtPrecise, fmtTime, lineEnd, lineStart, normalize, setLineText, shiftAll, shiftLine, uid} from '../lib/lyrics';
import {syncKnownLyrics, transcribe, wordsFromResult} from '../lib/pipeline';
import type {Line, LyricsResult, Quality, SongMeta} from '../lib/types';

interface Props {
  lines: Line[];
  commit: (l: Line[]) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  media: HTMLMediaElement | null;
  time: number;
  duration: number;
  audio: AudioPayload;
  quality: Quality;
  meta: SongMeta;
  setMeta: (m: SongMeta) => void;
  notify: (msg: string) => void;
}

export default function LyricsPanel(p: Props) {
  const {lines, commit, media, time, duration} = p;
  const [sel, setSel] = useState<{li: number; wi: number} | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [tapMode, setTapMode] = useState(false);
  const [tapPtr, setTapPtr] = useState(0);
  const [follow, setFollow] = useState(true);
  const [showSearch, setShowSearch] = useState(false);
  const [query, setQuery] = useState(`${p.meta.artist} ${p.meta.title}`.trim());
  const [results, setResults] = useState<LyricsResult[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);

  const activeLine = useMemo(() => {
    let idx = -1;
    for (let i = 0; i < lines.length; i++) if (lineStart(lines[i]) <= time + 0.05) idx = i;
    return idx;
  }, [lines, time]);

  useEffect(() => {
    if (!follow || editing !== null || activeLine < 0 || !media || media.paused) return;
    rowRefs.current[activeLine]?.scrollIntoView({block: 'center', behavior: 'smooth'});
  }, [activeLine, follow, editing, media]);

  const seek = (t: number) => {
    if (!media) return;
    media.currentTime = Math.max(0, t);
  };

  const update = (li: number, line: Line) => {
    const next = lines.slice();
    next[li] = line;
    commit(normalize(next, duration));
  };

  const selWord = sel ? lines[sel.li]?.words[sel.wi] : null;
  const setWord = (patch: Partial<{text: string; start: number; end: number}>) => {
    if (!sel || !selWord) return;
    const line = lines[sel.li];
    const words = line.words.slice();
    words[sel.wi] = {...selWord, ...patch};
    if (patch.start !== undefined && words[sel.wi].end <= patch.start) words[sel.wi].end = patch.start + 0.2;
    update(sel.li, {...line, words});
  };

  // Tap sync
  const startTap = () => {
    const from = Math.max(0, activeLine);
    setTapPtr(from);
    setTapMode(true);
    media?.play();
  };
  const tap = () => {
    if (!media || tapPtr >= lines.length) return;
    const now = media.currentTime;
    const line = lines[tapPtr];
    const delta = now - lineStart(line);
    const next = lines.slice();
    next[tapPtr] = shiftLine(line, delta);
    commit(normalize(next, duration));
    setTapPtr((x) => x + 1);
    if (tapPtr + 1 >= lines.length) setTapMode(false);
  };
  useEffect(() => {
    if (!tapMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        tap();
      }
      if (e.code === 'Escape') setTapMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const search = async () => {
    setBusy('search');
    try {
      setResults(await api.lyrics({q: query, duration: Math.round(duration)}));
    } catch (e: any) {
      p.notify(e.message);
    } finally {
      setBusy(null);
    }
  };

  const useResult = async (r: LyricsResult) => {
    setBusy(`use-${r.id}`);
    try {
      const {words, hints} = wordsFromResult(r);
      const res = await syncKnownLyrics(p.audio, words, hints, duration, p.quality);
      commit(res.lines);
      p.setMeta({...p.meta, title: r.title, artist: r.artist});
      setShowSearch(false);
      p.notify(res.warning || 'Official lyrics synced word by word');
    } catch (e: any) {
      p.notify(e.message);
    } finally {
      setBusy(null);
    }
  };

  const resync = async () => {
    setBusy('resync');
    try {
      const words = lines.map((l) => l.words.map((w) => w.text));
      const res = await syncKnownLyrics(p.audio, words, lines.map(lineStart), duration, p.quality);
      commit(res.lines);
      p.notify(res.warning || 'Re-synced every word with AI');
    } catch (e: any) {
      p.notify(e.message);
    } finally {
      setBusy(null);
    }
  };

  const retranscribe = async () => {
    setBusy('transcribe');
    try {
      commit(await transcribe(p.audio, duration, p.quality, p.meta.language));
      p.notify('Transcribed from scratch');
    } catch (e: any) {
      p.notify(e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 pb-3">
        <Button variant="soft" className="px-3 py-2" onClick={p.undo} disabled={!p.canUndo} title="Undo">
          <Undo2 className="h-4 w-4" />
        </Button>
        <Button variant="soft" className="px-3 py-2" onClick={p.redo} disabled={!p.canRedo} title="Redo">
          <Redo2 className="h-4 w-4" />
        </Button>
        <Button variant="soft" className="px-3 py-2 text-xs" onClick={() => (tapMode ? setTapMode(false) : startTap())}>
          <Hand className="h-4 w-4" /> {tapMode ? 'Stop tap sync' : 'Tap sync'}
        </Button>
        <Button variant="soft" className="px-3 py-2 text-xs" onClick={() => setShowSearch((s) => !s)}>
          <Search className="h-4 w-4" /> Official lyrics
        </Button>
        <Button variant="soft" className="px-3 py-2 text-xs" onClick={resync} disabled={!!busy || !lines.length}>
          {busy === 'resync' ? <Spinner /> : <RefreshCw className="h-4 w-4" />} AI re-sync
        </Button>
        <Button variant="ghost" className="px-3 py-2 text-xs" onClick={retranscribe} disabled={!!busy}>
          {busy === 'transcribe' ? <Spinner /> : <Music2 className="h-4 w-4" />} Transcribe again
        </Button>
      </div>

      <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-xs text-neutral-400">
        <span>Shift all</span>
        <div className="flex items-center gap-1">
          {[-0.5, -0.1, 0.1, 0.5].map((d) => (
            <button
              key={d}
              onClick={() => commit(normalize(shiftAll(lines, d), duration))}
              className="rounded-lg px-2 py-1 tabular-nums text-neutral-200 hover:bg-white/10"
            >
              {d > 0 ? '+' : ''}
              {d}s
            </button>
          ))}
        </div>
        <button onClick={() => setFollow((f) => !f)} className={cx('flex items-center gap-1 rounded-lg px-2 py-1', follow ? 'text-violet-200' : 'text-neutral-500')}>
          <Crosshair className="h-3.5 w-3.5" /> Follow
        </button>
      </div>

      {tapMode && (
        <div data-tapmode className="mb-3 rounded-2xl border border-violet-300/30 bg-violet-300/10 p-4">
          <div className="mb-3 text-xs text-violet-100">
            Tap the button (or press Space) the moment each line starts. Line {Math.min(tapPtr + 1, lines.length)} of {lines.length}:
            <div className="mt-1 truncate text-sm font-medium text-white">{lines[tapPtr]?.words.map((w) => w.text).join(' ')}</div>
          </div>
          <button
            onClick={tap}
            className="w-full rounded-2xl bg-white py-5 text-lg font-semibold text-neutral-950 transition-transform active:scale-95"
          >
            TAP
          </button>
        </div>
      )}

      {showSearch && (
        <div className="mb-3 rounded-2xl border border-white/10 bg-black/30 p-3">
          <Label>Search official lyrics</Label>
          <div className="flex gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && search()}
              placeholder="Artist and song"
              className="luna-input flex-1"
            />
            <Button variant="soft" onClick={search} disabled={busy === 'search'}>
              {busy === 'search' ? <Spinner /> : <Search className="h-4 w-4" />}
            </Button>
          </div>
          {results && (
            <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto">
              {!results.length && <div className="py-3 text-center text-xs text-neutral-500">No matches found.</div>}
              {results.map((r) => (
                <div key={r.id} className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-white">{r.title}</div>
                    <div className="truncate text-[11px] text-neutral-500">
                      {r.artist}
                      {r.duration ? ` · ${fmtTime(r.duration)}` : ''}
                      {r.syncedLyrics ? ' · synced' : ''}
                    </div>
                  </div>
                  <Button variant="soft" className="px-3 py-1.5 text-xs" disabled={!!busy} onClick={() => useResult(r)}>
                    {busy === `use-${r.id}` ? <Spinner /> : 'Use & sync'}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* word inspector */}
      {sel && selWord && (
        <div className="mb-3 rounded-2xl border border-white/10 bg-black/40 p-3">
          <div className="flex items-center gap-2">
            <input value={selWord.text} onChange={(e) => setWord({text: e.target.value})} className="luna-input flex-1 py-2 text-sm" />
            <button
              onClick={() => {
                const wi = sel.wi > 0 ? sel.wi - 1 : sel.wi;
                const li = sel.wi > 0 ? sel.li : Math.max(0, sel.li - 1);
                setSel({li, wi: sel.wi > 0 ? wi : Math.max(0, lines[li].words.length - 1)});
              }}
              className="rounded-lg p-2 text-neutral-400 hover:bg-white/10"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => {
                const line = lines[sel.li];
                if (sel.wi < line.words.length - 1) setSel({li: sel.li, wi: sel.wi + 1});
                else if (sel.li < lines.length - 1) setSel({li: sel.li + 1, wi: 0});
              }}
              className="rounded-lg p-2 text-neutral-400 hover:bg-white/10"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button onClick={() => setSel(null)} className="rounded-lg p-2 text-neutral-400 hover:bg-white/10">
              <Check className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {(['start', 'end'] as const).map((k) => (
              <div key={k} className="rounded-xl bg-white/[0.04] p-2">
                <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-neutral-500">
                  {k}
                  <span className="font-mono text-xs normal-case tracking-normal text-white">{fmtPrecise(selWord[k])}</span>
                </div>
                <div className="flex gap-1">
                  <button onClick={() => setWord({[k]: Math.max(0, selWord[k] - 0.05)})} className="flex-1 rounded-lg bg-white/5 py-1.5 hover:bg-white/10">
                    <Minus className="mx-auto h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => media && setWord({[k]: media.currentTime})}
                    className="flex-[2] rounded-lg bg-white/5 py-1.5 text-[11px] text-neutral-200 hover:bg-white/10"
                  >
                    = playhead
                  </button>
                  <button onClick={() => setWord({[k]: selWord[k] + 0.05})} className="flex-1 rounded-lg bg-white/5 py-1.5 hover:bg-white/10">
                    <Plus className="mx-auto h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* lines */}
      <div className="luna-scroll min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
        {!lines.length && <div className="py-10 text-center text-sm text-neutral-500">No lyrics yet. Search official lyrics or transcribe.</div>}
        {lines.map((line, li) => {
          const isActive = li === activeLine;
          return (
            <div
              key={line.id}
              ref={(el) => {
                rowRefs.current[li] = el;
              }}
              className={cx(
                'group rounded-2xl px-3 py-2.5 transition-colors',
                isActive ? 'bg-white/[0.07]' : 'hover:bg-white/[0.03]',
                tapMode && li === tapPtr && 'ring-1 ring-violet-300/60',
              )}
            >
              <div className="flex items-start gap-3">
                <button
                  onClick={() => seek(lineStart(line) - 0.3)}
                  className={cx('mt-0.5 shrink-0 font-mono text-[11px] tabular-nums', isActive ? 'text-violet-200' : 'text-neutral-600 hover:text-neutral-300')}
                >
                  {fmtPrecise(lineStart(line))}
                </button>
                <div className="min-w-0 flex-1">
                  {editing === li ? (
                    <input
                      autoFocus
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onBlur={() => {
                        update(li, setLineText(line, draft));
                        setEditing(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        if (e.key === 'Escape') setEditing(null);
                      }}
                      className="luna-input py-1.5 text-sm"
                    />
                  ) : (
                    <div className="flex flex-wrap gap-x-1 gap-y-0.5 text-[15px] leading-snug">
                      {line.words.map((w, wi) => {
                        const on = time >= w.start && time < w.end;
                        const past = time >= w.end;
                        const selected = sel?.li === li && sel?.wi === wi;
                        return (
                          <button
                            key={wi}
                            onClick={() => {
                              setSel({li, wi});
                              seek(w.start);
                            }}
                            className={cx(
                              'rounded-md px-0.5 transition-colors',
                              selected && 'bg-violet-300/25 text-white',
                              !selected && on && 'text-violet-200',
                              !selected && !on && past && isActive && 'text-white',
                              !selected && !on && !(past && isActive) && (isActive ? 'text-neutral-400' : 'text-neutral-300'),
                            )}
                          >
                            {w.text}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                  <button
                    title="Edit line"
                    onClick={() => {
                      setDraft(line.words.map((w) => w.text).join(' '));
                      setEditing(li);
                    }}
                    className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    title="Add line after"
                    onClick={() => {
                      const s = lineEnd(line) + 0.1;
                      const nl: Line = {id: uid(), words: [{text: '…', start: s, end: s + 1}]};
                      const next = lines.slice();
                      next.splice(li + 1, 0, nl);
                      commit(normalize(next, duration));
                      setDraft('');
                      setEditing(li + 1);
                    }}
                    className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    title="Delete line"
                    onClick={() => {
                      setSel(null);
                      commit(lines.filter((_, i) => i !== li));
                    }}
                    className="rounded-lg p-1.5 text-neutral-400 hover:bg-rose-500/20 hover:text-rose-200"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
