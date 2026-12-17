import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { config } from '../config';
import { useStore } from '../lib/store';
import { iconUrl } from '../lib/icons';
import { GuestbookForm, GuestbookList } from './GuestbookGui';

const STATUS = {
  online: ['Online', '#3fae3a'],
  idle: ['Idle', '#e3a417'],
  dnd: ['Do not disturb', '#d63a33'],
  offline: ['Offline', '#7d7d7d'],
} as const;

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Credits + the "not official" notice Mojang asks fan projects to show. */
export function Credits({ light = false }: { light?: boolean }) {
  const color = light ? '#d8d8d8' : '#5a5a5a';
  return (
    <div style={{ fontSize: 15, lineHeight: 1.5, color, marginTop: 16, userSelect: 'text' }}>
      <div></div>
      <div></div>
      <div></div>
      <div></div>
    </div>
  );
}

/** Accessible 2D fallback: used on request, on small screens, and when WebGL is unavailable. */
export function SimpleView({ bg, canClose }: { bg: string; canClose: boolean }) {
  const p = useStore((s) => s.presence);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const icons = useMemo(() => ({ gh: iconUrl('github', 2), ig: iconUrl('instagram', 2), head: iconUrl('head', 4), disc: iconUrl('disc', 4) }), []);
  const gh = config.socials.github, ig = config.socials.instagram;
  const [greeting, ...rest] = config.about;
  const st = STATUS[p.status];
  const sp = p.spotify;

  return (
    <motion.div className="simple" style={{ backgroundImage: `url(${bg})` }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="simple-inner">
        <header>
          <h1>{config.name}</h1>
          {canClose && (
            <button className="btn" onClick={() => useStore.getState().setSimpleView(false)}>
              Back to the island
            </button>
          )}
        </header>

        <section className="gui" aria-labelledby="s-about">
          <h2 id="s-about">{greeting}</h2>
          <p>{rest.join(' ')}</p>
        </section>

        <section className="gui" aria-labelledby="s-links">
          <h2 id="s-links">Links</h2>
          <div className="links">
            <a className="btn" href={gh.url(gh.handle)} target="_blank" rel="noopener noreferrer">
              <img src={icons.gh} alt="" /> GitHub · @{gh.handle}
            </a>
            <a className="btn" href={ig.url(ig.handle)} target="_blank" rel="noopener noreferrer">
              <img src={icons.ig} alt="" /> Instagram · @{ig.handle}
            </a>
          </div>
        </section>

        <section className="gui" aria-labelledby="s-pres">
          <h2 id="s-pres">Right now {p.source === 'demo' && <span className="muted">(demo)</span>}</h2>
          <div className="pres">
            <div className="card">
              <img src={p.avatarUrl ?? icons.head} alt="" />
              <div>
                <div>{p.displayName || 'Discord'}</div>
                <div>
                  <span className="dot" style={{ background: st[1] }} />
                  {st[0]}
                </div>
                {p.customStatus && <div className="muted">“{p.customStatus}”</div>}
                {p.activity && (
                  <div className="muted">
                    {p.activity.verb} {p.activity.name}
                  </div>
                )}
              </div>
            </div>
            <div className="card">
              <img src={sp?.artUrl ?? icons.disc} alt="" />
              <div>
                {sp ? (
                  <>
                    <div>{sp.song}</div>
                    <div className="muted">{sp.artist}</div>
                    <div className="muted">
                      {fmt(Math.min(now, sp.end) - sp.start)} / {fmt(sp.end - sp.start)}
                    </div>
                  </>
                ) : (
                  <div className="muted">Not listening to anything right now.</div>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="gui" aria-labelledby="s-gb">
          <h2 id="s-gb">Guestbook</h2>
          <GuestbookList />
          <GuestbookForm />
        </section>

        <footer style={{ textShadow: '2px 2px 0 #222' }}>
          <Credits light />
        </footer>
      </div>
    </motion.div>
  );
}
