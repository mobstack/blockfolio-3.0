/**
 * Live weather for Bratislava from Open-Meteo (free, no API key, works straight from the browser).
 * Checked every 10 minutes. If the service can't be reached, it falls back to occasional
 * random snow in winter (December–February), picked from the date so every visitor sees the same.
 *
 * Preview: add ?weather=rain | snow | storm | clear to the address.
 */
import { useEffect } from 'react';
import { rng } from './textures';

export type WeatherKind = 'clear' | 'rain' | 'snow';

/** Shared, read every frame by the sky and the weather effects. */
export const weatherState = {
  /** what the forecast says it should be */
  want: 'clear' as WeatherKind,
  /** what is on screen right now (switches only after the old one has faded out) */
  kind: 'clear' as WeatherKind,
  /** target strength 0…1 from the forecast */
  target: 0,
  /** smoothed strength 0…1 (fades in / out) */
  value: 0,
  source: 'none' as 'live' | 'fallback' | 'preview' | 'none',
  /** campfire: 1 = burning, 0 = put out by the rain (eases slowly, set by the Campfire) */
  fire: 1,
};

/** True while it's raining hard enough to put a campfire out (snow doesn't). */
export const fireIsOut = () => weatherState.kind === 'rain' && weatherState.value > 0.2;

const URL =
  'https://api.open-meteo.com/v1/forecast?latitude=48.1486&longitude=17.1077' +
  '&current=weather_code,precipitation,rain,showers,snowfall,temperature_2m&timezone=Europe%2FBratislava';

/** WMO weather codes → what to show. */
function fromCode(code: number, mmPerHour: number, snowCm: number, tempC: number): { kind: WeatherKind; strength: number } {
  const snowCodes: Record<number, number> = { 71: 0.35, 73: 0.65, 75: 1, 77: 0.3, 85: 0.5, 86: 0.9 };
  const rainCodes: Record<number, number> = {
    51: 0.25, 53: 0.35, 55: 0.5, 56: 0.35, 57: 0.5, // drizzle
    61: 0.45, 63: 0.7, 65: 1, 66: 0.5, 67: 0.8, // rain
    80: 0.5, 81: 0.75, 82: 1, // showers
    95: 1, 96: 1, 99: 1, // thunderstorm
  };
  if (snowCodes[code] !== undefined || snowCm > 0) return { kind: 'snow', strength: snowCodes[code] ?? Math.min(1, 0.3 + snowCm) };
  if (rainCodes[code] !== undefined || mmPerHour > 0.05) {
    // near freezing, drizzle/rain looks better as sleet → show snow
    const strength = rainCodes[code] ?? Math.min(1, 0.25 + mmPerHour / 4);
    return { kind: tempC <= 0.5 ? 'snow' : 'rain', strength };
  }
  return { kind: 'clear', strength: 0 };
}

function fallback(): { kind: WeatherKind; strength: number } {
  const now = new Date();
  const m = now.getMonth(); // 0 = Jan
  if (m !== 11 && m !== 0 && m !== 1) return { kind: 'clear', strength: 0 };
  // 2-hour blocks: ~30% of them snow
  const block = Math.floor(now.getTime() / 7_200_000);
  const r = rng(block * 2654435761)();
  return r < 0.3 ? { kind: 'snow', strength: 0.4 + r } : { kind: 'clear', strength: 0 };
}

function preview(): { kind: WeatherKind; strength: number } | null {
  const q = new URLSearchParams(location.search).get('weather');
  if (q === 'rain') return { kind: 'rain', strength: 0.7 };
  if (q === 'storm') return { kind: 'rain', strength: 1 };
  if (q === 'snow') return { kind: 'snow', strength: 0.8 };
  if (q === 'clear') return { kind: 'clear', strength: 0 };
  return null;
}

function apply(w: { kind: WeatherKind; strength: number }, source: typeof weatherState.source) {
  weatherState.want = w.kind;
  weatherState.target = w.strength;
  weatherState.source = source;
}

export function useWeather() {
  useEffect(() => {
    const p = preview();
    if (p) {
      weatherState.kind = p.kind;
      weatherState.value = p.strength; // previews start immediately
      apply(p, 'preview');
      return;
    }
    let alive = true;
    const check = async () => {
      try {
        const r = await fetch(URL);
        if (!r.ok) throw new Error(String(r.status));
        const j = await r.json();
        const c = j.current ?? {};
        const w = fromCode(Number(c.weather_code ?? 0), Number(c.precipitation ?? 0), Number(c.snowfall ?? 0), Number(c.temperature_2m ?? 10));
        if (alive) apply(w, 'live');
      } catch {
        if (alive) apply(fallback(), 'fallback');
      }
    };
    void check();
    const t = setInterval(check, 10 * 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
}
