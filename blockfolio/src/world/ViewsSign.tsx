/**
 * Small "Views" sign next to the "Sign the guestbook" sign.
 * The count lives in Supabase (supabase/views.sql): +1 once per visit (per browser tab session),
 * refreshed every 2 minutes. Running locally (npm run dev) only reads the number, so your own
 * testing doesn't inflate it. Without Supabase it shows this browser's own visit count as a demo.
 */
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { config } from '../config';
import { getTexture } from '../lib/textures';
import { useStore } from '../lib/store';
import { PPB, drawLabel } from './panelArt';
import { registerNightGlow } from './Environment';

type Mode = 'live' | 'local' | 'error';

async function rpc(fn: 'increment_views' | 'get_views'): Promise<number> {
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(config.supabase.url, config.supabase.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: 'bf-views' },
  });
  const { data, error } = await sb.rpc(fn);
  if (error) throw error;
  return Number(data ?? 0);
}

function useViews() {
  const [count, setCount] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>('live');

  useEffect(() => {
    let alive = true;
    // no Supabase configured → count this browser's own visits, clearly marked as a demo
    if (!config.supabase.url || !config.supabase.anonKey) {
      let n = 1;
      try {
        n = Number(localStorage.getItem('bf-views-local') || 0);
        if (!sessionStorage.getItem('bf-viewed')) {
          n += 1;
          localStorage.setItem('bf-views-local', String(n));
          sessionStorage.setItem('bf-viewed', '1');
        }
      } catch {
        /* storage blocked */
      }
      setMode('local');
      setCount(Math.max(1, n));
      return;
    }

    const load = async (first: boolean) => {
      try {
        let counted = false;
        try {
          counted = !!sessionStorage.getItem('bf-viewed');
        } catch {
          /* storage blocked: count it */
        }
        const shouldCount = first && !counted && !import.meta.env.DEV;
        const n = await rpc(shouldCount ? 'increment_views' : 'get_views');
        if (shouldCount) {
          try {
            sessionStorage.setItem('bf-viewed', '1');
          } catch {
            /* ignore */
          }
        }
        if (alive) {
          setCount(n);
          setMode('live');
        }
      } catch (e) {
        console.warn('[views] could not load the view count:', e);
        if (alive) setMode('error');
      }
    };
    void load(true);
    const t = setInterval(() => void load(false), 120_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  return { count, mode };
}

const W = 1.4, H = 0.5;

export function ViewsSign() {
  const { count, mode } = useViews();
  const label = count === null ? (mode === 'error' ? '—' : '...') : count.toLocaleString('en-US');

  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = Math.round(W * PPB);
    c.height = Math.round(H * PPB);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 8;
    return t;
  }, []);
  useEffect(() => {
    const c = tex.image as HTMLCanvasElement;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    drawLabel(ctx, c.width, c.height, 'Views', label);
    tex.needsUpdate = true;
  }, [tex, label, mode]);

  const mats = useMemo(() => {
    const side = new THREE.MeshLambertMaterial({ map: getTexture('oak_planks') });
    const front = registerNightGlow(new THREE.MeshLambertMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.32 }), 0.32, 0.62);
    return [side, side, side, side, front, side];
  }, [tex]);

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (useStore.getState().phase !== 'entered') return;
    useStore.getState().setHover({
      title: count === 1 ? '1 view' : `${label} views`,
      lines: [{ text: mode === 'local' ? 'Demo count (only this browser)' : 'Counted once per visit', tone: 'gray' }],
    });
  };
  const out = () => useStore.getState().setHover(null);

  return (
    <mesh material={mats} castShadow receiveShadow onPointerOver={over} onPointerOut={out}>
      <boxGeometry args={[W, H, 0.06]} />
    </mesh>
  );
}
