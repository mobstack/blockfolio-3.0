
import { useEffect } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config';
import { useStore, type GuestEntry } from './store';

const TABLE = 'guestbook';
const LOCAL_KEY = 'bf-guestbook';
const COOLDOWN_KEY = 'bf-gb-last';

let client: SupabaseClient | null = null;
async function supabase(): Promise<SupabaseClient | null> {
  if (!config.supabase.url || !config.supabase.anonKey) return null;
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(config.supabase.url, config.supabase.anonKey, {
      auth: { persistSession: false },
      realtime: { params: { eventsPerSecond: 5 } },
    });
  }
  return client;
}

export function clean(s: string, max: number) {

  return s
    .replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

const sample = (): GuestEntry[] => {
  const now = Date.now();
  const mk = (i: number, name: string, message: string, minsAgo: number): GuestEntry => ({
    id: `sample-${i}`, name, message, created_at: new Date(now - minsAgo * 60_000).toISOString(),
  });

  return [mk(1, config.name, 'Welcome to the island! Sign below and your note appears right here.', 60 * 24)];
};

function readLocal(): GuestEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) return JSON.parse(raw) as GuestEntry[];
  } catch {

  }
  return sample();
}
function writeLocal(e: GuestEntry[]) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(e.slice(0, 50)));
  } catch {

  }
}

export function cooldownLeft(): number {
  try {
    const t = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
    return Math.max(0, t + config.guestbook.cooldownMs - Date.now());
  } catch {
    return 0;
  }
}

export async function submitEntry(nameRaw: string, messageRaw: string): Promise<GuestEntry> {
  const name = clean(nameRaw, config.guestbook.nameMax);
  const message = clean(messageRaw, config.guestbook.messageMax);
  if (!name) throw new Error('Please add your name.');
  if (!message) throw new Error('Please write a short message.');
  const wait = cooldownLeft();
  if (wait > 0) throw new Error(`Slow down a little — try again in ${Math.ceil(wait / 1000)}s.`);

  const sb = await supabase();
  let entry: GuestEntry;
  if (sb) {
    const { data, error } = await sb.from(TABLE).insert({ name, message }).select('id,name,message,created_at').single();
    if (error) throw new Error(error.message.includes('rate') ? 'Too many messages right now — try again soon.' : 'Could not save your message. Please try again.');
    entry = data as GuestEntry;
  } else {
    entry = { id: `local-${Date.now()}`, name, message, created_at: new Date().toISOString() };
    writeLocal([entry, ...readLocal()]);
  }
  try {
    localStorage.setItem(COOLDOWN_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
  useStore.getState().addEntry(entry);
  return entry;
}

export function useGuestbook() {
  const setEntries = useStore((s) => s.setEntries);
  const addEntry = useStore((s) => s.addEntry);

  useEffect(() => {
    let disposed = false;
    let unsub: (() => void) | undefined;
    (async () => {
      const sb = await supabase();
      if (!sb) {
        setEntries(readLocal(), 'local');
        return;
      }
      const { data, error } = await sb
        .from(TABLE)
        .select('id,name,message,created_at')
        .order('created_at', { ascending: false })
        .limit(50);
      if (disposed) return;
      if (error) {
        console.warn('[guestbook] falling back to local mode:', error.message);
        setEntries(readLocal(), 'local');
        return;
      }
      setEntries((data ?? []) as GuestEntry[], 'supabase');
      const ch = sb
        .channel('guestbook-inserts')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: TABLE }, (payload) => addEntry(payload.new as GuestEntry))
        .subscribe();
      unsub = () => void sb.removeChannel(ch);
    })();
    return () => {
      disposed = true;
      unsub?.();
    };
  }, [setEntries, addEntry]);
}

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}
