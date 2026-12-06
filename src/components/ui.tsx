import type {ReactNode} from 'react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function Button({
  children,
  onClick,
  variant = 'ghost',
  disabled,
  className,
  title,
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'soft' | 'danger';
  disabled?: boolean;
  className?: string;
  title?: string;
  type?: 'button' | 'submit';
}) {
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-all duration-200 active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none select-none',
        variant === 'primary' &&
          'bg-gradient-to-r from-violet-300 via-fuchsia-200 to-cyan-200 text-neutral-950 shadow-[0_8px_30px_-8px_rgba(196,181,253,0.6)] hover:brightness-110',
        variant === 'ghost' && 'text-neutral-300 hover:text-white hover:bg-white/5',
        variant === 'soft' && 'bg-white/[0.06] text-neutral-100 border border-white/10 hover:bg-white/10',
        variant === 'danger' && 'bg-rose-500/10 text-rose-300 border border-rose-500/20 hover:bg-rose-500/20',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Panel({children, className}: {children: ReactNode; className?: string}) {
  return (
    <div className={cx('rounded-3xl border border-white/10 bg-white/[0.035] backdrop-blur-xl', className)}>{children}</div>
  );
}

export function Label({children}: {children: ReactNode}) {
  return <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">{children}</div>;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: {value: T; label: ReactNode}[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-xl border border-white/10 bg-black/30 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            'flex-1 rounded-lg px-3 py-2 text-xs font-medium transition-all',
            value === o.value ? 'bg-white text-neutral-950 shadow' : 'text-neutral-400 hover:text-white',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({checked, onChange, label}: {checked: boolean; onChange: (v: boolean) => void; label: string}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-neutral-200"
    >
      {label}
      <span className={cx('relative h-6 w-11 rounded-full transition-colors', checked ? 'bg-violet-300' : 'bg-white/15')}>
        <span
          className={cx(
            'absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all',
            checked ? 'left-6 bg-neutral-950' : 'left-1',
          )}
        />
      </span>
    </button>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <label className="block">
      <div className="mb-2 flex justify-between text-xs text-neutral-400">
        <span>{label}</span>
        <span className="tabular-nums text-neutral-200">{format ? format(value) : value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="luna-range w-full"
      />
    </label>
  );
}

export function Spinner({className}: {className?: string}) {
  return <span className={cx('inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-white', className)} />;
}
