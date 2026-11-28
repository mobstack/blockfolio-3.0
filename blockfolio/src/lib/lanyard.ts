
import { useEffect } from 'react';
import { config } from '../config';
import { useStore, type Presence } from './store';

interface LanyardActivity {
  type: number;
  name: string;
  state?: string;
  details?: string;
  emoji?: { name?: string };
}
interface LanyardData {
  discord_status: Presence['status'];
  discord_user: { id: string; username: string; global_name?: string | null; display_name?: string | null; avatar: string | null; discriminator?: string };
  activities: LanyardActivity[];
  listening_to_spotify: boolean;
  spotify: null | {
    track_id: string | null;
    timestamps: { start: number; end: number };
    song: string;
    artist: string;
    album: string;
    album_art_url: string | null;
  };
}

const VERBS: Record<number, string> = { 0: 'Playing', 1: 'Streaming', 2: 'Listening to', 3: 'Watching', 5: 'Competing in' };

export function mapLanyard(d: LanyardData): Presence {
  const u = d.discord_user;
  const custom = d.activities.find((a) => a.type === 4);
  const act = d.activities.find((a) => a.type !== 4 && !(a.type === 2 && a.name === 'Spotify'));
  const defaultIdx = (() => {
    try {
      return Number((BigInt(u.id) >> 22n) % 6n);
    } catch {
      return 0;
    }
  })();
  return {
    status: d.discord_status,
    username: u.username,
    displayName: u.global_name || u.display_name || u.username,
    avatarUrl: u.avatar
      ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64`
      : `https://cdn.discordapp.com/embed/avatars/${defaultIdx}.png`,
    customStatus: custom ? [custom.emoji?.name && !custom.emoji.name.match(/^\w+$/) ? custom.emoji.name : '', custom.state ?? ''].join(' ').trim() || null : null,
    activity: act ? { verb: VERBS[act.type] ?? 'Playing', name: act.name, detail: act.details ?? act.state ?? null } : null,
    spotify:
      d.listening_to_spotify && d.spotify
        ? {
            song: d.spotify.song,
            artist: d.spotify.artist.replace(/; /g, ', '),
            album: d.spotify.album,
            artUrl: d.spotify.album_art_url,
            start: d.spotify.timestamps.start,
            end: d.spotify.timestamps.end,
            trackId: d.spotify.track_id,
          }
        : null,
    source: 'live',
  };
}

function demoPresence(): Presence {
  const len = 3 * 60_000 + 24_000;
  const start = Date.now() - 52_000;
  return {
    status: 'online',
    username: 'adam',
    displayName: config.name,
    avatarUrl: null,
    customStatus: 'placing blocks, one at a time',
    activity: { verb: 'Playing', name: 'Visual Studio Code', detail: 'Editing World.tsx' },
    spotify: { song: 'Lanterns Over Stone', artist: 'Quiet Engines', album: 'Night Shift', artUrl: null, start, end: start + len, trackId: null },
    source: 'demo',
  };
}

export function useLanyard() {
  const setPresence = useStore((s) => s.setPresence);

  useEffect(() => {
    const id = config.discordId;
    if (!id) {
      setPresence(demoPresence());
      
      const t = setInterval(() => {
        const p = useStore.getState().presence;
        if (p.spotify && Date.now() > p.spotify.end) setPresence(demoPresence());
      }, 2000);
      return () => clearInterval(t);
    }

    let ws: WebSocket | null = null;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let disposed = false;

    const startPolling = () => {
      if (poll) return;
      const fetchOnce = async () => {
        try {
          const r = await fetch(`https://api.lanyard.rest/v1/users/${id}`);
          const j = await r.json();
          if (j.success) setPresence(mapLanyard(j.data));
          else setPresence({ ...useStore.getState().presence, source: 'error' });
        } catch {
          setPresence({ ...useStore.getState().presence, source: 'error' });
        }
      };
      fetchOnce();
      poll = setInterval(fetchOnce, 15_000);
    };

    const connect = () => {
      if (disposed) return;
      try {
        ws = new WebSocket('wss://api.lanyard.rest/socket');
      } catch {
        startPolling();
        return;
      }
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data as string);
        if (msg.op === 1) {
          attempts = 0;
          ws?.send(JSON.stringify({ op: 2, d: { subscribe_to_id: id } }));
          clearInterval(heartbeat);
          heartbeat = setInterval(() => ws?.readyState === 1 && ws.send(JSON.stringify({ op: 3 })), msg.d.heartbeat_interval);
        } else if (msg.op === 0 && (msg.t === 'INIT_STATE' || msg.t === 'PRESENCE_UPDATE')) {
          if (poll) {
            clearInterval(poll);
            poll = undefined;
          }
          setPresence(mapLanyard(msg.d));
        }
      };
      ws.onclose = () => {
        clearInterval(heartbeat);
        if (disposed) return;
        attempts++;
        if (attempts >= 3) startPolling();
        retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempts));
      };
      ws.onerror = () => ws?.close();
    };

    connect();
    return () => {
      disposed = true;
      clearInterval(heartbeat);
      clearInterval(poll);
      clearTimeout(retry);
      ws?.close();
    };
  }, [setPresence]);
}
