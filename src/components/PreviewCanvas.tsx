import {useEffect, useRef} from 'react';
import {ASPECT_SIZE, renderFrame, type Scene} from '../lib/renderer';
import type {Style} from '../lib/types';

export default function PreviewCanvas({
  getScene,
  style,
  className,
}: {
  getScene: () => Scene;
  style: Style;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef(getScene);
  sceneRef.current = getScene;

  useEffect(() => {
    const canvas = ref.current!;
    const [bw, bh] = ASPECT_SIZE[style.aspect];
    const scale = Math.min(1, 1280 / Math.max(bw, bh)) * Math.min(window.devicePixelRatio || 1, 2) * 0.62;
    canvas.width = Math.round(bw * scale);
    canvas.height = Math.round(bh * scale);
    const ctx = canvas.getContext('2d')!;
    let raf = 0;
    const loop = () => {
      renderFrame(ctx, canvas.width, canvas.height, sceneRef.current());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [style.aspect]);

  return (
    <canvas
      ref={ref}
      className={className}
      style={{aspectRatio: style.aspect.replace(':', ' / ')}}
    />
  );
}
