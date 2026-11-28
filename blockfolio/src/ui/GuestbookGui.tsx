import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { config } from '../config';
import { useStore } from '../lib/store';
import { submitEntry, timeAgo } from '../lib/guestbook';
import { audio } from '../lib/audio';
import { VIEWS } from '../world/layout';

export function GuestbookList({ max = 50 }: { max?: number }) {
  const entries = useStore((s) => s.entries);
  if (!entries.length) return <div className="gb-list">No notes yet. Be the first!</div>;
  return (
    <div className="gb-list" tabIndex={0} aria-label="Guestbook entries">
      {entries.slice(0, max).map((e) => (
        <p key={e.id}>
          <b>{e.name}</b> <time dateTime={e.created_at}>{timeAgo(e.created_at)}</time>
          <br />
          {e.message}
        </p>
      ))}
    </div>
  );
}

export function GuestbookForm({ onDone, onCancel }: { onDone?: () => void; onCancel?: () => void }) {
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem('bf-gb-name') ?? '';
    } catch {
      return '';
    }
  });
  const [message, setMessage] = useState('');
  const [hp, setHp] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const mode = useStore((s) => s.guestbookMode);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (hp) return; // bots fill hidden fields
    setBusy(true);
    setErr('');
    try {
      const entry = await submitEntry(name, message);
      try {
        localStorage.setItem('bf-gb-name', entry.name);
      } catch {
        /* ignore */
      }
      setMessage('');
      audio.place();
      setTimeout(() => audio.pop(), 180);
      const t = VIEWS.guestbook.target;
      const s = useStore.getState();
      s.burst({ at: [t[0] - 0.3, t[1] + 0.4, t[2]], colors: ['#55ff55', '#a8864f', '#ffff55', '#e8c35a', '#6b5232'], count: 46, up: 3 });
      s.showToast('Note pinned!', `Thanks, ${entry.name}. Your message is on the board.`);
      onDone?.();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Something went wrong.');
      audio.tick();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <label className="label" htmlFor="gb-name">
        <span>Name</span>
        <span>
          {name.length}/{config.guestbook.nameMax}
        </span>
      </label>
      <input
        id="gb-name"
        className="field"
        value={name}
        maxLength={config.guestbook.nameMax}
        onChange={(e) => setName(e.target.value)}
        autoComplete="nickname"
        required
      />
      <label className="label" htmlFor="gb-msg">
        <span>Message</span>
        <span>
          {message.length}/{config.guestbook.messageMax}
        </span>
      </label>
      <textarea
        id="gb-msg"
        className="field"
        value={message}
        maxLength={config.guestbook.messageMax}
        onChange={(e) => setMessage(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit(e as unknown as FormEvent);
        }}
        required
      />
      <input className="hp" tabIndex={-1} aria-hidden autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} name="website" />
      <div className="err" role="alert">
        {err}
      </div>
      {mode === 'local' && <div className="note">Demo mode: notes are kept in this browser until Supabase is connected.</div>}
      <div className="row">
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn" disabled={busy || !name.trim() || !message.trim()}>
          {busy ? 'Signing…' : 'Sign'}
        </button>
      </div>
    </form>
  );
}

export function GuestbookGui() {
  const close = () => {
    audio.click();
    useStore.getState().openGui(null);
  };
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    const t = setTimeout(() => ref.current?.querySelector<HTMLTextAreaElement>('#gb-msg')?.focus(), 250);
    return () => {
      window.removeEventListener('keydown', k);
      clearTimeout(t);
    };
  }, []);
  return (
    <motion.div className="modal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <motion.div
        ref={ref}
        className="gui"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gb-title"
        initial={{ scale: 0.94, y: 10 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.96, y: 6 }}
        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
      >
        <h2 id="gb-title">Guestbook</h2>
        <GuestbookList />
        <GuestbookForm onDone={() => useStore.getState().openGui(null)} onCancel={close} />
      </motion.div>
    </motion.div>
  );
}
