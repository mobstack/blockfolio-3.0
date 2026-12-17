/**
 * Day / night follows the real sun over Bratislava, so it changes with the seasons:
 * in December it gets dark around 16:00, in June not until about 21:00.
 *   dusk:  from sunset until ~40 min after (civil twilight)
 *   night: until ~40 min before sunrise
 *   dawn:  from then until sunrise
 * Times use Slovakia's clock (Europe/Bratislava), including summer time.
 * Preview any mode with ?time=night | day | dusk  (or #night / #day / #dusk).
 */
import { useEffect } from 'react';
import { useStore } from './store';

const TZ = 'Europe/Bratislava';
const LAT = 48.1486; // Bratislava
const LON = 17.1077;
const TWILIGHT = 40; // minutes of dusk / dawn

const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function slovakiaClock(d = new Date()) {
  const parts = fmt.formatToParts(d);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return { h, m, minutes: h * 60 + m, label: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` };
}

/** Sunrise and sunset for today in Slovakia local minutes after midnight (NOAA solar equations). */
export function sunTimes(d = new Date()) {
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((d.getTime() - start) / 86_400_000) + 1;
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const lat = (LAT * Math.PI) / 180;
  const cosHa = Math.cos((90.833 * Math.PI) / 180) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl);
  const ha = (Math.acos(Math.min(1, Math.max(-1, cosHa))) * 180) / Math.PI;
  const riseUtc = 720 - 4 * (LON + ha) - eqTime;
  const setUtc = 720 - 4 * (LON - ha) - eqTime;
  // Slovakia's offset from UTC right now (60 in winter, 120 in summer)
  const local = slovakiaClock(d).minutes;
  const utc = d.getUTCHours() * 60 + d.getUTCMinutes();
  const offset = (((local - utc) % 1440) + 1440) % 1440;
  return { sunrise: riseUtc + offset, sunset: setUtc + offset };
}

const hhmm = (min: number) => {
  const m = Math.round(min);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** 0 = full day, 1 = full night, in between during dusk / dawn. */
export function nightAmount(min: number, sunrise: number, sunset: number): number {
  const duskEnd = sunset + TWILIGHT;
  const dawnStart = sunrise - TWILIGHT;
  if (min >= duskEnd || min < dawnStart) return 1;
  if (min >= sunset) return (min - sunset) / TWILIGHT;
  if (min < sunrise) return 1 - (min - dawnStart) / TWILIGHT;
  return 0;
}

function override(): number | null {
  const q = new URLSearchParams(location.search).get('time') ?? location.hash.replace('#', '');
  if (q === 'night') return 1;
  if (q === 'day') return 0;
  if (q === 'dusk') return 0.5;
  return null;
}

/** Keeps store.night (target) and store.clock up to date. */
export function useNightCycle() {
  const setNight = useStore((s) => s.setNight);
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const c = slovakiaClock(now);
      const sun = sunTimes(now);
      const o = override();
      setNight(o ?? nightAmount(c.minutes, sun.sunrise, sun.sunset), c.label);
    };
    tick();
    if (import.meta.env.DEV) {
      const s = sunTimes();
      console.info(`[night] Bratislava today: sunrise ${hhmm(s.sunrise)}, sunset ${hhmm(s.sunset)}`);
    }
    const t = setInterval(tick, 20_000);
    window.addEventListener('hashchange', tick);
    return () => {
      clearInterval(t);
      window.removeEventListener('hashchange', tick);
    };
  }, [setNight]);
}

/**
 * Smoothed value the 3D scene reads every frame (eases toward the store target,
 * so dusk/dawn — or a ?time switch — fades instead of snapping).
 */
export const nightState = { value: -1 };