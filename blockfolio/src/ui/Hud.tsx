import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { config, type SectionId } from '../config';
import { useStore } from '../lib/store';
import { iconUrl } from '../lib/icons';
import { audio } from '../lib/audio';
import { SECTIONS } from '../world/layout';
import { GuestbookGui } from './GuestbookGui';

/* tiny pixel glyphs for the top buttons (drawn on a 10×10 grid) */
const px = (cells: string[]) =>
  cells.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} /> : null)));
const G = {
  sound: px(['..........', '....#.....', '...##..#..', '####...#.#', '####.#.#.#', '####.#.#.#', '####...#.#', '...##..#..', '....#.....', '..........']),
  mute: px(['..........', '....#.....', '...##.....', '####..#..#', '####...##.', '####...##.', '####..#..#', '...##.....', '....#.....', '..........']),
  list: px(['..........', '.##.#####.', '.##.#####.', '..........', '.##.#####.', '.##.#####.', '..........', '.##.#####.', '.##.#####.', '..........']),
  help: px(['..........', '...####...', '..##..##..', '......##..', '.....##...', '....##....', '....##....', '..........', '....##....', '..........']),
  cube: px(['..........', '....##....', '..##..##..', '.#......#.', '.##....##.', '.#.##.#.#.', '.#..##..#.', '.##.#..##.', '...###....', '..........']),
};
const Glyph = ({ g }: { g: keyof typeof G }) => (
  <svg viewBox="0 0 10 10" fill="currentColor" aria-hidden>
    {G[g]}
  </svg>
);

function Hotbar() {
  const focus = useStore((s) => s.focus);
  const nonce = useStore((s) => s.focusNonce);
  const icons = useMemo(() => Object.fromEntries(SECTIONS.map((s) => [s.id, iconUrl(s.icon, 4)])), []);
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    if (!nonce) return;
    setLabel(SECTIONS.find((s) => s.id === focus)?.label ?? null);
    const t = setTimeout(() => setLabel(null), 2200);
    return () => clearTimeout(t);
  }, [nonce, focus]);

  const go = (id: SectionId) => {
    audio.click();
    useStore.getState().focusOn(id);
  };

  return (
    <div className="hotbar-wrap">
      <AnimatePresence>
        {label && (
          <motion.div key={label + nonce} className="hotbar-name" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            {label}
          </motion.div>
        )}
      </AnimatePresence>
      <nav
        className="hotbar"
        aria-label="Travel to section"
        onWheel={(e) => {
          const i = SECTIONS.findIndex((s) => s.id === focus);
          const n = (i + (e.deltaY > 0 ? 1 : -1) + SECTIONS.length) % SECTIONS.length;
          go(SECTIONS[n].id);
        }}
      >
        {SECTIONS.map((s, i) => (
          <button
            key={s.id}
            className="slot"
            onClick={() => go(s.id)}
            onMouseEnter={() => {
              audio.tick();
              useStore.getState().setHover({ title: s.label, lines: [{ text: `Press ${i + 1}`, tone: 'gray' }] });
            }}
            onMouseLeave={() => useStore.getState().setHover(null)}
            aria-label={`${s.label} (${i + 1})`}
            aria-current={focus === s.id ? 'true' : undefined}
          >
            <img src={icons[s.id]} alt="" draggable={false} />
            <span className="num">{i + 1}</span>
            {focus === s.id && <motion.span layoutId="sel" className="sel" transition={{ type: 'spring', stiffness: 600, damping: 38 }} />}
          </button>
        ))}
      </nav>
    </div>
  );
}

function Tooltip() {
  const hover = useStore((s) => s.hover);
  const ref = useRef<HTMLDivElement>(null);
  const pos = useRef({ x: -999, y: -999 });
  useEffect(() => {
    const move = (e: PointerEvent) => {
      pos.current = { x: e.clientX, y: e.clientY };
      const el = ref.current;
      if (!el) return;
      const w = el.offsetWidth, h = el.offsetHeight;
      let x = e.clientX + 16, y = e.clientY - h - 10;
      if (x + w > window.innerWidth - 8) x = e.clientX - w - 16;
      if (y < 8) y = e.clientY + 20;
      el.style.transform = `translate(${x}px, ${y}px)`;
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (el && hover) el.style.transform = `translate(${pos.current.x + 16}px, ${pos.current.y - el.offsetHeight - 10}px)`;
  }, [hover]);
  if (!hover || matchMedia('(pointer: coarse)').matches) return null;
  return (
    <div ref={ref} className="tooltip" role="tooltip">
      <div className="t">{hover.title}</div>
      {hover.lines.map((l, i) => (
        <div key={i} className={l.tone ?? 'gray'}>
          {l.text}
        </div>
      ))}
    </div>
  );
}

function Toast() {
  const toast = useStore((s) => s.toast);
  const icon = useMemo(() => iconUrl('quill', 4), []);
  return (
    <AnimatePresence>
      {toast && (
        <motion.div key={toast.id} className="toast" role="status" initial={{ x: 360 }} animate={{ x: 0 }} exit={{ x: 360 }} transition={{ type: 'spring', stiffness: 260, damping: 28 }}>
          <img src={icon} alt="" />
          <div>
            <b>{toast.title}</b>
            <span>{toast.body}</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function HelpGui() {
  const close = () => useStore.getState().openGui(null);
  const touch = matchMedia('(pointer: coarse)').matches;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const rows: [string, string][] = touch
    ? [['Drag', 'Look around'], ['Pinch', 'Zoom'], ['Two-finger drag', 'Pan'], ['Tap a sign', 'Fly to it'], ['Hotbar', 'Travel between sections']]
    : [
        ['Left-drag', 'Orbit around the island'], ['Right-drag', 'Pan'], ['Scroll', 'Zoom toward the cursor'],
        ['Click a sign', 'Fly to it · click again to use'], ['1 – 5', 'Travel between sections'], ['← →', 'Previous / next section'],
        ['G', 'Open the guestbook'], ['M', 'Mute sound'], ['Esc', 'Close / back to the island'],
      ];
  return (
    <motion.div className="modal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <motion.div className="gui" role="dialog" aria-modal="true" aria-labelledby="help-title" initial={{ scale: 0.94 }} animate={{ scale: 1 }} exit={{ scale: 0.96 }}>
        <h2 id="help-title">Controls</h2>
        <div className="keys">
          {rows.map(([k, v]) => (
            <div key={k} style={{ display: 'contents' }}>
              <span>
                <kbd>{k}</kbd>
              </span>
              <span>{v}</span>
            </div>
          ))}
        </div>
        <div className="row">
          <button className="btn" onClick={close} autoFocus>
            Done
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

export function Hud() {
  const muted = useStore((s) => s.muted);
  const gui = useStore((s) => s.gui);
  const clock = useStore((s) => s.clock);
  const night = useStore((s) => s.night);
  const [hint, setHint] = useState(false);
  const touch = useMemo(() => matchMedia('(pointer: coarse)').matches, []);

  useEffect(() => {
    const t = setTimeout(() => setHint(false), 14000);
    const off = () => setTimeout(() => setHint(false), 2500);
    window.addEventListener('pointerdown', off, { once: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener('pointerdown', off);
    };
  }, []);

  useEffect(() => {
    audio.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || s.simpleView) return;
      if (s.gui) return; // modal handles its own keys
      const n = Number(e.key);
      if (n >= 1 && n <= SECTIONS.length) {
        audio.click();
        s.focusOn(SECTIONS[n - 1].id);
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const i = SECTIONS.findIndex((x) => x.id === s.focus);
        const next = (i + (e.key === 'ArrowRight' ? 1 : -1) + SECTIONS.length) % SECTIONS.length;
        audio.click();
        s.focusOn(SECTIONS[next].id);
      } else if (e.key === 'Escape') {
        s.focusOn('overview');
      } else if (e.key.toLowerCase() === 'm') {
        s.setMuted(!s.muted);
      } else if (e.key.toLowerCase() === 'g') {
        s.focusOn('guestbook');
        s.openGui('guestbook');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <div className="hud">
        <div className="brand sh">
          {config.name}
          <small>mob's island</small>
          {clock && (
            <small className="clock">
              {clock} in Slovakia · {night >= 1 ? 'night' : night > 0 ? (Number(clock.slice(0, 2)) < 12 ? 'dawn' : 'dusk') : 'day'}
            </small>
          )}
        </div>
        <div className="topbar">
          <button
            className="btn icon"
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            title={muted ? 'Unmute (M)' : 'Mute (M)'}
            onClick={() => {
              const s = useStore.getState();
              s.setMuted(!s.muted);
              audio.click();
            }}
          >
            <Glyph g={muted ? 'mute' : 'sound'} />
          </button>
          <button
            className="btn icon"
            aria-label="Simple list view"
            title="List view"
            onClick={() => {
              audio.click();
              useStore.getState().setSimpleView(true);
            }}
          >
            <Glyph g="list" />
          </button>
          <button
            className="btn icon"
            aria-label="Controls"
            title="Controls"
            onClick={() => {
              audio.click();
              useStore.getState().openGui('help');
            }}
          >
            <Glyph g="help" />
          </button>
        </div>
        <AnimatePresence>
          {hint && (
            <motion.div className="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
              {touch ? 'Drag to look · pinch to zoom · tap a sign · list button for a simple view' : 'Drag to orbit · right-drag to pan · scroll to zoom · click a sign · 1–5 to travel'}
            </motion.div>
          )}
        </AnimatePresence>
        <Hotbar />
      </div>
      <Tooltip />
      <Toast />
      <AnimatePresence>
        {gui === 'guestbook' && <GuestbookGui key="gb" />}
        {gui === 'help' && <HelpGui key="help" />}
      </AnimatePresence>
    </>
  );
}
