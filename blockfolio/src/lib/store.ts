import { create } from 'zustand';
import type { SectionId } from '../config';

export type Vec3 = [number, number, number];

export interface Presence {
  status: 'online' | 'idle' | 'dnd' | 'offline';
  username: string;
  displayName: string;
  avatarUrl: string | null;
  customStatus: string | null;
  activity: { verb: string; name: string; detail: string | null } | null;
  spotify: {
    song: string;
    artist: string;
    album: string;
    artUrl: string | null;
    start: number;
    end: number;
    trackId: string | null;
  } | null;
  source: 'live' | 'demo' | 'connecting' | 'error';
}

export interface GuestEntry {
  id: string;
  name: string;
  message: string;
  created_at: string;
}

export interface TooltipInfo {
  title: string;
  lines: { text: string; tone?: 'gray' | 'link' | 'gold' | 'green' }[];
}

export interface Burst {
  id: number;
  at: Vec3;
  colors: string[];
  count: number;
  up?: number;
  kind?: 'burst' | 'spark' | 'smoke';
}

type Phase = 'loading' | 'ready' | 'entered';
type Gui = null | 'guestbook' | 'help';

interface State {
  phase: Phase;
  progress: number;
  progressLabel: string;
  focus: SectionId;
  focusNonce: number;
  hover: TooltipInfo | null;
  gui: Gui;
  muted: boolean;
  simpleView: boolean;
  presence: Presence;
  entries: GuestEntry[];
  guestbookMode: 'supabase' | 'local';
  bursts: Burst[];
  lowPower: boolean;
  toast: { id: number; title: string; body: string } | null;
  night: number;
  clock: string;

  setPhase: (p: Phase) => void;
  setProgress: (p: number, label?: string) => void;
  focusOn: (s: SectionId) => void;
  setHover: (t: TooltipInfo | null) => void;
  openGui: (g: Gui) => void;
  setMuted: (m: boolean) => void;
  setSimpleView: (v: boolean) => void;
  setPresence: (p: Presence) => void;
  setEntries: (e: GuestEntry[], mode?: 'supabase' | 'local') => void;
  addEntry: (e: GuestEntry) => void;
  burst: (b: Omit<Burst, 'id'>) => void;
  consumeBursts: () => Burst[];
  setLowPower: (v: boolean) => void;
  showToast: (title: string, body: string) => void;
  setNight: (night: number, clock: string) => void;
}

let burstId = 0;

const readMuted = () => {
  try {
    return localStorage.getItem('bf-muted') === '1';
  } catch {
    return false;
  }
};

export const useStore = create<State>((set, get) => ({
  phase: 'loading',
  progress: 0,
  progressLabel: 'Preparing',
  focus: 'overview',
  focusNonce: 0,
  hover: null,
  gui: null,
  muted: readMuted(),
  simpleView: false,
  presence: {
    status: 'offline', username: '', displayName: '', avatarUrl: null,
    customStatus: null, activity: null, spotify: null, source: 'connecting',
  },
  entries: [],
  guestbookMode: 'local',
  bursts: [],
  lowPower: false,
  toast: null,
  night: 0,
  clock: '',

  setPhase: (phase) => set({ phase }),
  setProgress: (progress, progressLabel) => set((s) => ({ progress, progressLabel: progressLabel ?? s.progressLabel })),
  focusOn: (focus) => set((s) => ({ focus, focusNonce: s.focusNonce + 1 })),
  setHover: (hover) => set({ hover }),
  openGui: (gui) => set({ gui, hover: null }),
  setMuted: (muted) => {
    try {
      localStorage.setItem('bf-muted', muted ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
    set({ muted });
  },
  setSimpleView: (simpleView) => set({ simpleView }),
  setPresence: (presence) => set({ presence }),
  setEntries: (entries, mode) => set((s) => ({ entries, guestbookMode: mode ?? s.guestbookMode })),
  addEntry: (e) =>
    set((s) => (s.entries.some((x) => x.id === e.id) ? s : { entries: [e, ...s.entries].slice(0, 50) })),
  burst: (b) => set((s) => ({ bursts: [...s.bursts, { ...b, id: ++burstId }] })),
  consumeBursts: () => {
    const b = get().bursts;
    if (b.length) set({ bursts: [] });
    return b;
  },
  setLowPower: (lowPower) => set({ lowPower }),
  setNight: (night, clock) => set((s) => (s.night === night && s.clock === clock ? s : { night, clock })),
  showToast: (title, body) => {
    const id = Date.now();
    set({ toast: { id, title, body } });
    setTimeout(() => get().toast?.id === id && set({ toast: null }), 4200);
  },
}));
