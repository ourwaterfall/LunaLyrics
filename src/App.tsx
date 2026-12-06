/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import {useEffect, useRef, useState} from 'react';
import {Moon} from 'lucide-react';
import UploadView, {type UploadOptions} from './components/UploadView';
import ProcessingView, {type Step} from './components/ProcessingView';
import Studio from './components/Studio';
import {runPipeline, type PipelineResult, type StepId} from './lib/pipeline';
import type {PreparedAudio} from './lib/audio';
import {DEFAULT_STYLE, type Style} from './lib/types';
import {api} from './lib/api';

const STEP_LABELS: Record<StepId, string> = {
  prepare: 'Preparing audio',
  identify: 'Recognising the song',
  lyrics: 'Pulling official lyrics',
  sync: 'Syncing every word with Gemini',
};

const freshSteps = (): Step[] => (Object.keys(STEP_LABELS) as StepId[]).map((id) => ({id, label: STEP_LABELS[id], state: 'pending'}));

function loadStyle(): Style {
  try {
    const s = JSON.parse(localStorage.getItem('luna:style') || 'null');
    return s ? {...DEFAULT_STYLE, ...s, background: s.background === 'video' || s.background === 'image' ? 'aurora' : s.background} : DEFAULT_STYLE;
  } catch {
    return DEFAULT_STYLE;
  }
}

export default function App() {
  const [stage, setStage] = useState<'upload' | 'processing' | 'studio'>('upload');
  const [opts, setOpts] = useState<UploadOptions | null>(null);
  const [steps, setSteps] = useState<Step[]>(freshSteps());
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<PipelineResult | null>(null);
  const [mediaUrl, setMediaUrl] = useState('');
  const [style, setStyle] = useState<Style>(loadStyle);
  const [hasKey, setHasKey] = useState(true);
  const prepared = useRef<PreparedAudio | undefined>(undefined);

  useEffect(() => {
    api.health().then((h) => setHasKey(h.hasKey));
  }, []);

  useEffect(() => {
    localStorage.setItem('luna:style', JSON.stringify(style));
  }, [style]);

  const run = async (o: UploadOptions) => {
    setOpts(o);
    setError(undefined);
    setSteps(freshSteps());
    setStage('processing');
    if (!mediaUrl || opts?.file !== o.file) {
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
      setMediaUrl(URL.createObjectURL(o.file));
      if (opts?.file !== o.file) prepared.current = undefined;
    }
    try {
      const res = await runPipeline(
        o,
        (id, state, detail) => setSteps((s) => s.map((st) => (st.id === id ? {...st, state, detail} : st))),
        prepared.current,
      );
      prepared.current = res.prepared;
      setResult(res);
      const isVideo = o.file.type.startsWith('video');
      if (isVideo && style.background !== 'video') setStyle((s) => ({...s, background: 'video'}));
      setTimeout(() => setStage('studio'), 500);
    } catch (e: any) {
      setSteps((s) => s.map((st) => (st.state === 'running' ? {...st, state: 'error'} : st)));
      setError(e?.message || String(e));
    }
  };

  const reset = () => {
    setStage('upload');
    setResult(null);
    setError(undefined);
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#050507] text-neutral-100 antialiased">
      {/* ambient background */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-40 left-1/2 h-[600px] w-[900px] -translate-x-1/2 rounded-full bg-violet-500/[0.09] blur-[120px]" />
        <div className="absolute bottom-0 right-0 h-[400px] w-[500px] rounded-full bg-cyan-400/[0.05] blur-[120px]" />
        <div className="luna-grain absolute inset-0 opacity-[0.035]" />
      </div>

      <header className="relative z-10 mx-auto flex h-[72px] w-full max-w-7xl items-center justify-between px-5 md:px-6">
        <button onClick={stage === 'processing' && !error ? undefined : reset} className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-white to-violet-300 shadow-[0_0_24px_rgba(196,181,253,0.5)]">
            <Moon className="h-4 w-4 text-neutral-950" fill="currentColor" />
          </div>
          <span className="font-display text-xl tracking-tight text-white">LunaLyrics</span>
        </button>
        <span className="hidden text-xs text-neutral-500 sm:block">AI auto lyrics studio</span>
      </header>

      <main className="relative z-10">
        {stage === 'upload' && <UploadView onStart={run} hasKey={hasKey} />}
        {stage === 'processing' && opts && (
          <ProcessingView steps={steps} error={error} fileName={opts.file.name} onRetry={() => run(opts)} onBack={reset} />
        )}
        {stage === 'studio' && result && opts && (
          <Studio
            key={mediaUrl + result.lines.length}
            initialLines={result.lines}
            initialMeta={result.meta}
            mediaUrl={mediaUrl}
            isVideo={opts.file.type.startsWith('video')}
            duration={result.prepared.duration}
            audio={result.audio}
            quality={opts.quality}
            style={style}
            setStyle={setStyle}
            onNew={reset}
          />
        )}
      </main>
    </div>
  );
}
