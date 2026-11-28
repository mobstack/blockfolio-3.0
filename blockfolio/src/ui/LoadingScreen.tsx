import { useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import { config } from '../config';

const N = 31;
const CELL = 6;

/** Spiral visit order from the centre outwards, like a world's spawn chunks generating. */
function spiral(): number[] {
  const order: number[] = [];
  let x = Math.floor(N / 2), y = Math.floor(N / 2);
  let dx = 1, dy = 0, len = 1;
  order.push(y * N + x);
  while (order.length < N * N) {
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < len; i++) {
        x += dx;
        y += dy;
        if (x >= 0 && y >= 0 && x < N && y < N) order.push(y * N + x);
      }
      [dx, dy] = [-dy, dx];
    }
    len++;
  }
  return order;
}

interface Props {
  progress: number;
  label: string;
  ready: boolean;
  map: (string | null)[] | null;
  bg: string;
  onEnter: () => void;
  leaving: boolean;
}

export function LoadingScreen({ progress, label, ready, map, bg, onEnter, leaving }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const order = useMemo(spiral, []);
  const shown = useRef(0);
  const target = useRef(progress);
  target.current = progress;

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const c = canvas.current;
      if (c) {
        // ease the displayed progress so the spiral always animates smoothly
        shown.current += (target.current - shown.current) * 0.12;
        if (target.current >= 1 && shown.current > 0.985) shown.current = 1;
        const ctx = c.getContext('2d')!;
        ctx.clearRect(0, 0, c.width, c.height);
        const n = Math.floor(shown.current * order.length);
        for (let i = 0; i < order.length; i++) {
          const idx = order[i];
          const x = (idx % N) * CELL, y = Math.floor(idx / N) * CELL;
          if (i < n) {
            const col = map?.[idx];
            ctx.fillStyle = col ?? 'rgba(0,0,0,0.18)';
          } else if (i < n + 24) ctx.fillStyle = 'rgba(255,255,255,0.28)';
          else ctx.fillStyle = 'rgba(0,0,0,0.32)';
          ctx.fillRect(x, y, CELL - 1, CELL - 1);
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [map, order]);

  useEffect(() => {
    if (!ready) return;
    const k = (e: KeyboardEvent) => e.key === 'Enter' && onEnter();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [ready, onEnter]);

  return (
    <motion.div
      className="loader"
      style={{ backgroundImage: `url(${bg})` }}
      initial={{ opacity: 1 }}
      animate={{ opacity: leaving ? 0 : 1 }}
      transition={{ duration: 0.7, ease: 'easeInOut' }}
      aria-busy={!ready}
    >
      <div className="loader-inner">
        <h1>{config.name}’s World</h1>
        <canvas ref={canvas} className="chunkmap" width={N * CELL} height={N * CELL} aria-hidden />
        <div className="status" role="status">
          {ready ? 'World ready' : `${label}… ${Math.round(progress * 100)}%`}
        </div>
        <div className="bar" aria-hidden>
          <i style={{ width: `${progress * 100}%` }} />
        </div>
        {ready ? (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} style={{ display: 'grid', gap: 10, justifyItems: 'center' }}>
            <button className="btn" style={{ minWidth: 240 }} onClick={onEnter} autoFocus>
              Enter world
            </button>
            <div className="sub">
              {matchMedia('(pointer: coarse)').matches ? 'Drag to look around, pinch to zoom.' : 'Drag to look around, scroll to zoom.'} Soft ambient sound plays inside; you can mute it anytime.
            </div>
          </motion.div>
        ) : (
          <div className="sub">Building terrain from scratch in your browser</div>
        )}
      </div>
    </motion.div>
  );
}
