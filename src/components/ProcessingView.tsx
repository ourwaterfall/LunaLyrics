import {motion} from 'motion/react';
import {Check, X, Circle, RotateCcw, ArrowLeft} from 'lucide-react';
import {Button, Panel, Spinner} from './ui';

export type StepState = 'pending' | 'running' | 'done' | 'skipped' | 'error';
export interface Step {
  id: string;
  label: string;
  state: StepState;
  detail?: string;
}

export default function ProcessingView({
  steps,
  error,
  fileName,
  onRetry,
  onBack,
}: {
  steps: Step[];
  error?: string;
  fileName: string;
  onRetry: () => void;
  onBack: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[80vh] w-full max-w-lg flex-col items-center justify-center px-5 py-10">
      <div className="relative mb-10 h-40 w-40">
        <motion.div
          className="absolute inset-0 rounded-full"
          style={{background: 'radial-gradient(circle at 35% 35%, #fafafa, #c4b5fd 45%, #312e81 75%, transparent 76%)'}}
          animate={{scale: [1, 1.04, 1], rotate: [0, 8, 0]}}
          transition={{duration: 6, repeat: Infinity, ease: 'easeInOut'}}
        />
        <motion.div
          className="absolute -inset-8 rounded-full blur-3xl"
          style={{background: 'radial-gradient(circle, rgba(196,181,253,0.45), transparent 65%)'}}
          animate={{opacity: [0.5, 1, 0.5]}}
          transition={{duration: 3, repeat: Infinity}}
        />
        {[0, 1, 2].map((i) => (
          <motion.div
            key={i}
            className="absolute inset-0 rounded-full border border-white/20"
            animate={{scale: [1, 1.9], opacity: [0.6, 0]}}
            transition={{duration: 3, repeat: Infinity, delay: i, ease: 'easeOut'}}
          />
        ))}
      </div>
      <h2 className="font-display text-3xl text-white">{error ? 'Something went off-key' : 'Listening closely…'}</h2>
      <p className="mt-2 max-w-full truncate text-sm text-neutral-500">{fileName}</p>

      <Panel className="mt-8 w-full p-2">
        {steps.map((s) => (
          <div key={s.id} className="flex items-start gap-3 rounded-2xl px-4 py-3">
            <div className="mt-0.5 flex h-5 w-5 items-center justify-center">
              {s.state === 'running' && <Spinner />}
              {s.state === 'done' && <Check className="h-4 w-4 text-emerald-300" />}
              {s.state === 'error' && <X className="h-4 w-4 text-rose-300" />}
              {s.state === 'pending' && <Circle className="h-3 w-3 text-neutral-700" />}
              {s.state === 'skipped' && <Circle className="h-3 w-3 text-neutral-600" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className={s.state === 'pending' ? 'text-sm text-neutral-600' : 'text-sm text-neutral-100'}>{s.label}</div>
              {s.detail && <div className="mt-0.5 text-xs leading-relaxed text-neutral-500">{s.detail}</div>}
            </div>
          </div>
        ))}
      </Panel>

      {error && (
        <div className="mt-5 w-full">
          <div className="rounded-2xl border border-rose-400/20 bg-rose-400/10 p-4 text-sm leading-relaxed text-rose-100">{error}</div>
          <div className="mt-4 flex gap-3">
            <Button variant="soft" className="flex-1" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            <Button variant="primary" className="flex-1" onClick={onRetry}>
              <RotateCcw className="h-4 w-4" /> Try again
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
