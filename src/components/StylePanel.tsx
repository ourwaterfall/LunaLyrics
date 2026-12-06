import {useRef} from 'react';
import {ImagePlus} from 'lucide-react';
import {Label, Segmented, Slider, Toggle, cx} from './ui';
import {FONTS, FONT_STACKS} from '../lib/renderer';
import type {BackgroundId, EffectId, Style} from '../lib/types';

const EFFECTS: {id: EffectId; name: string; hint: string}[] = [
  {id: 'karaoke', name: 'Karaoke', hint: 'Colour sweeps through each word'},
  {id: 'glow', name: 'Glow', hint: 'Sung word blooms with light'},
  {id: 'rise', name: 'Rise', hint: 'Words float up as they land'},
  {id: 'bounce', name: 'Bounce', hint: 'Playful pop on every word'},
  {id: 'typewriter', name: 'Reveal', hint: 'Words appear as sung'},
  {id: 'neon', name: 'Neon', hint: 'Outlined, electric glow'},
];

const PALETTES = [
  {name: 'Moonlight', accent: '#c4b5fd', accent2: '#67e8f9'},
  {name: 'Rose', accent: '#fda4af', accent2: '#f0abfc'},
  {name: 'Gold', accent: '#fcd34d', accent2: '#fb923c'},
  {name: 'Mint', accent: '#6ee7b7', accent2: '#67e8f9'},
  {name: 'Ice', accent: '#e0f2fe', accent2: '#93c5fd'},
  {name: 'Crimson', accent: '#f87171', accent2: '#c084fc'},
];

export default function StylePanel({
  style,
  set,
  isVideo,
  onImage,
  hasImage,
}: {
  style: Style;
  set: (p: Partial<Style>) => void;
  isVideo: boolean;
  onImage: (f: File) => void;
  hasImage: boolean;
}) {
  const imgInput = useRef<HTMLInputElement>(null);
  const bgs: {id: BackgroundId; name: string}[] = [
    {id: 'aurora', name: 'Aurora'},
    {id: 'stars', name: 'Night sky'},
    ...(isVideo ? [{id: 'video' as BackgroundId, name: 'Your video'}] : []),
    {id: 'image', name: hasImage ? 'Image' : 'Upload image'},
    {id: 'solid', name: 'Black'},
  ];

  return (
    <div className="space-y-7">
      <section>
        <Label>Effect</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {EFFECTS.map((e) => (
            <button
              key={e.id}
              onClick={() => set({effect: e.id})}
              className={cx(
                'rounded-2xl border p-3 text-left transition-all',
                style.effect === e.id ? 'border-violet-300/60 bg-violet-300/10' : 'border-white/10 bg-black/20 hover:border-white/25',
              )}
            >
              <div className="text-sm font-medium text-white">{e.name}</div>
              <div className="mt-0.5 text-[11px] leading-snug text-neutral-500">{e.hint}</div>
            </button>
          ))}
        </div>
      </section>

      <section>
        <Label>Background</Label>
        <div className="flex flex-wrap gap-2">
          {bgs.map((b) => (
            <button
              key={b.id}
              onClick={() => {
                if (b.id === 'image' && !hasImage) imgInput.current?.click();
                else set({background: b.id});
              }}
              className={cx(
                'flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs transition-all',
                style.background === b.id ? 'border-white bg-white text-neutral-950' : 'border-white/10 text-neutral-300 hover:border-white/30',
              )}
            >
              {b.id === 'image' && <ImagePlus className="h-3.5 w-3.5" />}
              {b.name}
            </button>
          ))}
          {hasImage && (
            <button onClick={() => imgInput.current?.click()} className="px-2 text-xs text-neutral-500 underline-offset-2 hover:underline">
              change image
            </button>
          )}
        </div>
        <input
          ref={imgInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              onImage(f);
              set({background: 'image'});
            }
          }}
        />
        {(style.background === 'video' || style.background === 'image') && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Slider label="Blur" value={style.bgBlur} min={0} max={60} step={1} onChange={(v) => set({bgBlur: v})} />
            <Slider
              label="Dim"
              value={style.bgDim}
              min={0}
              max={0.9}
              step={0.05}
              onChange={(v) => set({bgDim: v})}
              format={(v) => `${Math.round(v * 100)}%`}
            />
          </div>
        )}
      </section>

      <section>
        <Label>Colour</Label>
        <div className="flex flex-wrap gap-2.5">
          {PALETTES.map((p) => (
            <button
              key={p.name}
              title={p.name}
              onClick={() => set({accent: p.accent, accent2: p.accent2})}
              className={cx(
                'h-9 w-9 rounded-full border-2 transition-transform hover:scale-110',
                style.accent === p.accent ? 'border-white' : 'border-transparent',
              )}
              style={{background: `linear-gradient(135deg, ${p.accent}, ${p.accent2})`}}
            />
          ))}
          <label className="relative h-9 w-9 cursor-pointer overflow-hidden rounded-full border border-white/20" title="Custom">
            <input type="color" value={style.accent} onChange={(e) => set({accent: e.target.value})} className="absolute -inset-2 h-14 w-14 cursor-pointer" />
          </label>
        </div>
      </section>

      <section>
        <Label>Font</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {FONTS.map((f) => (
            <button
              key={f}
              onClick={() => set({font: f})}
              style={{fontFamily: FONT_STACKS[f].stack, fontWeight: FONT_STACKS[f].weight}}
              className={cx(
                'truncate rounded-xl border px-3 py-2.5 text-base transition-all',
                style.font === f ? 'border-white bg-white text-neutral-950' : 'border-white/10 text-neutral-200 hover:border-white/30',
              )}
            >
              {f}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <Label>Layout</Label>
        <Segmented
          value={style.aspect}
          onChange={(v) => set({aspect: v})}
          options={[
            {value: '9:16', label: '9:16 Story'},
            {value: '1:1', label: '1:1 Square'},
            {value: '16:9', label: '16:9 Wide'},
          ]}
        />
        <Segmented
          value={style.align}
          onChange={(v) => set({align: v})}
          options={[
            {value: 'center', label: 'Centered'},
            {value: 'left', label: 'Left aligned'},
          ]}
        />
        <Slider
          label="Text size"
          value={style.fontScale}
          min={0.6}
          max={1.6}
          step={0.05}
          onChange={(v) => set({fontScale: v})}
          format={(v) => `${Math.round(v * 100)}%`}
        />
        <div className="grid gap-2 sm:grid-cols-3">
          <Toggle label="Title" checked={style.showTitle} onChange={(v) => set({showTitle: v})} />
          <Toggle label="Visualizer" checked={style.showVisualizer} onChange={(v) => set({showVisualizer: v})} />
          <Toggle label="CAPS" checked={style.uppercase} onChange={(v) => set({uppercase: v})} />
        </div>
      </section>
    </div>
  );
}
