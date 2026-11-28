
import { useEffect } from 'react';
import { useStore } from './store';

const TZ = 'Europe/Bratislava';
const NIGHT_START = 20 * 60; 
const NIGHT_END = 7 * 60; 
const FADE = 30; 

const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function slovakiaClock(d = new Date()) {
  const parts = fmt.formatToParts(d);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return { h, m, minutes: h * 60 + m, label: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` };
}

export function nightAmount(min: number): number {
  if (min >= NIGHT_START || min < NIGHT_END) return 1;
  if (min >= NIGHT_START - FADE) return (min - (NIGHT_START - FADE)) / FADE;
  if (min < NIGHT_END + FADE) return 1 - (min - NIGHT_END) / FADE;
  return 0;
}

function override(): number | null {
  const q = new URLSearchParams(location.search).get('time') ?? location.hash.replace('#', '');
  if (q === 'night') return 1;
  if (q === 'day') return 0;
  if (q === 'dusk') return 0.5;
  return null;
}


export function useNightCycle() {
  const setNight = useStore((s) => s.setNight);
  useEffect(() => {
    const tick = () => {
      const c = slovakiaClock();
      const o = override();
      setNight(o ?? nightAmount(c.minutes), c.label);
    };
    tick();
    const t = setInterval(tick, 20_000);
    window.addEventListener('hashchange', tick);
    return () => {
      clearInterval(t);
      window.removeEventListener('hashchange', tick);
    };
  }, [setNight]);
}


export const nightState = { value: -1 };
