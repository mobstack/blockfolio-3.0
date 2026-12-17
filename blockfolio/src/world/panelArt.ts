/**
 * 2D painters for the in-world boards. Each draws onto a canvas that becomes a texture.
 * Units: PPB canvas pixels per block; U = one "font pixel" at body size.
 */
import { config } from '../config';
import { getCanvas, type TexName } from '../lib/textures';
import { drawText, wrap, ellipsize, measure, LINE } from '../lib/pixelText';
import { iconCanvas, type IconName } from '../lib/icons';
import type { GuestEntry, Presence } from '../lib/store';
import { timeAgo } from '../lib/guestbook';

export const PPB = 192;
const U = 2;
const T = PPB / 16; // canvas px per block-texel

const INK = '#2d1c0c';
const INK_SOFT = '#5a3f22';

export function plankBg(ctx: CanvasRenderingContext2D, w: number, h: number, tex: TexName = 'oak_planks') {
  ctx.imageSmoothingEnabled = false;
  const src = getCanvas(tex);
  for (let y = 0; y < h; y += 16 * T) for (let x = 0; x < w; x += 16 * T) ctx.drawImage(src, x, y, 16 * T, 16 * T);
  // one-texel bevel like the edge of a block-game sign
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(0, 0, w, T);
  ctx.fillRect(0, 0, T, h);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, h - T, w, T);
  ctx.fillRect(w - T, 0, T, h);
  // soft paper-like wash so text stays legible over the grain
  ctx.fillStyle = tex === 'birch_planks' ? 'rgba(255,250,235,0.22)' : 'rgba(255,236,205,0.16)';
  ctx.fillRect(T, T, w - 2 * T, h - 2 * T);
}

function icon(ctx: CanvasRenderingContext2D, name: IconName, x: number, y: number, size: number) {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(iconCanvas(name, 1), x, y, size, size);
}

/** Inset "slot" like an inventory square. */
function slot(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = '#373737';
  ctx.fillRect(x - U * 2, y - U * 2, w + U * 4, h + U * 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y + h, w + U * 2, U * 2);
  ctx.fillRect(x + w, y, U * 2, h + U * 2);
  ctx.fillStyle = '#8b8b8b';
  ctx.fillRect(x, y, w, h);
}

/** Pixelates an image to `res`×`res` and draws it scaled with nearest-neighbour. */
export function pixelImage(ctx: CanvasRenderingContext2D, img: CanvasImageSource, x: number, y: number, size: number, res: number) {
  const c = document.createElement('canvas');
  c.width = c.height = res;
  const k = c.getContext('2d')!;
  k.imageSmoothingEnabled = true;
  k.imageSmoothingQuality = 'high';
  k.drawImage(img, 0, 0, res, res);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(c, x, y, size, size);
}

/* ---------------- About sign ---------------- */
export function drawAbout(ctx: CanvasRenderingContext2D, w: number, h: number) {
  plankBg(ctx, w, h);
  const [greeting, ...rest] = config.about;
  let y = 22 * U;
  drawText(ctx, greeting, w / 2, y, { scale: U * 2, color: INK, align: 'center' });
  y += LINE * U * 2 + 6 * U;
  const lines = wrap(rest.join(' '), w - 44 * U, U, 6);
  for (const l of lines) {
    drawText(ctx, l, w / 2, y, { scale: U, color: INK, align: 'center' });
    y += LINE * U + 2 * U;
  }
}

/* ---------------- Small label signs ---------------- */
export function drawLabel(ctx: CanvasRenderingContext2D, w: number, h: number, title: string, sub?: string) {
  plankBg(ctx, w, h); // same oak planks as the About sign
  if (sub) {
    drawText(ctx, title, w / 2, h / 2 - LINE * U + 2 * U, { scale: U, color: INK, align: 'center' });
    drawText(ctx, ellipsize(sub, w - 16 * U, U), w / 2, h / 2 + 1 * U, { scale: U, color: INK_SOFT, align: 'center' });
  } else {
    drawText(ctx, title, w / 2, (h - LINE * U) / 2 + U, { scale: U, color: INK, align: 'center' });
  }
}

/* ---------------- Item frame ---------------- */
export function drawFrameBack(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.imageSmoothingEnabled = false;
  const leather = getCanvas('leather');
  ctx.drawImage(leather, 0, 0, w, h);
  const birch = getCanvas('birch_planks');
  const n = birch.width; // 16 for 16× packs, 32 for 32×…
  const e = n / 8;
  const b = w / 8;
  ctx.drawImage(birch, 0, 0, n, e, 0, 0, w, b);
  ctx.drawImage(birch, 0, n - e, n, e, 0, h - b, w, b);
  ctx.drawImage(birch, 0, 0, e, n, 0, 0, b, h);
  ctx.drawImage(birch, n - e, 0, e, n, w - b, 0, b, h);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(b, b, w - 2 * b, b / 3);
  ctx.fillRect(b, b, b / 3, h - 2 * b);
}

/* ---------------- Discord ---------------- */
const STATUS: Record<Presence['status'], { label: string; color: string }> = {
  online: { label: 'Online', color: '#23781f' },
  idle: { label: 'Idle', color: '#a86f00' },
  dnd: { label: 'Do not disturb', color: '#a3201b' },
  offline: { label: 'Offline', color: '#4f4f4f' },
};

export function drawDiscord(ctx: CanvasRenderingContext2D, w: number, h: number, p: Presence, avatar: HTMLImageElement | null) {
  plankBg(ctx, w, h); // same oak planks as the About sign
  const pad = 14 * U;
  drawText(ctx, 'DISCORD', pad, pad - 2 * U, { scale: U, color: INK_SOFT });
  if (p.source === 'demo') drawText(ctx, 'demo', w - pad, pad - 2 * U, { scale: U, color: '#6b4c26', align: 'right' });

  const ay = pad + LINE * U + 4 * U;
  const as = 40 * U;
  slot(ctx, pad, ay, as, as);
  if (avatar) pixelImage(ctx, avatar, pad, ay, as, 20);
  else icon(ctx, 'head', pad, ay, as);
  const st = STATUS[p.status];
  // status lamp
  const ls = 12 * U;
  ctx.fillStyle = '#1c1c1c';
  ctx.fillRect(pad + as - ls + 2 * U, ay + as - ls + 2 * U, ls + 2 * U, ls + 2 * U);
  ctx.fillStyle = st.color;
  ctx.fillRect(pad + as - ls + 4 * U, ay + as - ls + 4 * U, ls - 2 * U, ls - 2 * U);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(pad + as - ls + 4 * U, ay + as - ls + 4 * U, 3 * U, 3 * U);

  const tx = pad + as + 12 * U;
  const tw = w - tx - pad;
  if (p.source === 'connecting') {
    drawText(ctx, 'Connecting...', tx, ay + 4 * U, { scale: U, color: INK });
    return;
  }
  drawText(ctx, ellipsize(p.displayName || 'Unknown', tw, U), tx, ay + 1 * U, { scale: U, color: INK });
  const sw = drawText(ctx, st.label, tx, ay + 1 * U + LINE * U, { scale: U, color: st.color, shadow: 'rgba(0,0,0,0.18)' });
  if (p.username && measure(`  @${p.username}`, U) < tw - sw)
    drawText(ctx, `  @${p.username}`, tx + sw, ay + 1 * U + LINE * U, { scale: U, color: INK_SOFT });

  let y = ay + as + 12 * U;
  const lineW = w - pad * 2;
  if (p.customStatus) {
    for (const l of wrap(`"${p.customStatus}"`, lineW, U, 2)) {
      drawText(ctx, l, pad, y, { scale: U, color: INK });
      y += LINE * U;
    }
    y += 4 * U;
  }
  if (p.activity) {
    drawText(ctx, ellipsize(`${p.activity.verb} ${p.activity.name}`, lineW, U), pad, y, { scale: U, color: '#2a4a18' });
    y += LINE * U;
    if (p.activity.detail && y + LINE * U < h - 6 * U) drawText(ctx, ellipsize(p.activity.detail, lineW, U), pad, y, { scale: U, color: INK_SOFT });
  } else if (!p.customStatus) {
    drawText(ctx, p.status === 'offline' ? '' : '', pad, y, { scale: U, color: INK_SOFT });
  }
}

/* ---------------- Spotify ---------------- */
const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function drawSpotify(ctx: CanvasRenderingContext2D, w: number, h: number, p: Presence, art: HTMLImageElement | null, now: number) {
  plankBg(ctx, w, h); // same oak planks as the About sign
  const pad = 14 * U;
  drawText(ctx, 'SPOTIFY', pad, pad - 2 * U, { scale: U, color: INK_SOFT });
  const s = p.spotify;
  if (p.source === 'demo') drawText(ctx, 'demo', w - pad, pad - 2 * U, { scale: U, color: '#6b4c26', align: 'right' });

  const ay = pad + LINE * U + 4 * U;
  const as = 52 * U;
  if (!s) {
    slot(ctx, pad, ay, as, as);
    icon(ctx, 'disc', pad + 6 * U, ay + 6 * U, as - 12 * U);
    const tx = pad + as + 12 * U;
    drawText(ctx, 'Not listening', tx, ay + 6 * U, { scale: U, color: INK });
    drawText(ctx, 'right now.', tx, ay + 6 * U + LINE * U, { scale: U, color: INK_SOFT });
    return;
  }
  // album art as a little "map" in a slot
  slot(ctx, pad, ay, as, as);
  if (art) pixelImage(ctx, art, pad, ay, as, 26);
  else {
    // generated cover: deterministic colour blocks from the title
    let hsh = 0;
    for (const ch of s.song + s.artist) hsh = (hsh * 33 + ch.charCodeAt(0)) >>> 0;
    const cells = 8, cs = as / cells;
    for (let i = 0; i < cells * cells; i++) {
      hsh = (hsh * 1103515245 + 12345) >>> 0;
      const l = 22 + ((hsh >> 8) % 30);
      ctx.fillStyle = `hsl(${(hsh >> 16) % 50 + 200},45%,${l}%)`;
      ctx.fillRect(pad + (i % cells) * cs, ay + Math.floor(i / cells) * cs, cs, cs);
    }
    icon(ctx, 'note', pad + as / 4, ay + as / 4, as / 2);
  }

  const tx = pad + as + 12 * U;
  const tw = w - tx - pad;
  let y = ay;
  for (const l of wrap(s.song, tw, U, 2)) {
    drawText(ctx, l, tx, y, { scale: U, color: INK });
    y += LINE * U;
  }
  drawText(ctx, ellipsize(s.artist, tw, U), tx, y, { scale: U, color: '#2a4a18' });
  y += LINE * U;
  if (y + LINE * U <= ay + as + 4 * U) drawText(ctx, ellipsize(s.album, tw, U), tx, y, { scale: U, color: INK_SOFT });

  // progress — styled like an experience bar
  const total = Math.max(1, s.end - s.start);
  const t = Math.min(total, Math.max(0, now - s.start));
  const by = ay + as + 16 * U;
  const bw = w - pad * 2;
  const bh = 8 * U;
  ctx.fillStyle = '#1b1b1b';
  ctx.fillRect(pad - U, by - U, bw + 2 * U, bh + 2 * U);
  ctx.fillStyle = '#3d3d3d';
  ctx.fillRect(pad, by, bw, bh);
  const fw = Math.round((bw * t) / total);
  ctx.fillStyle = '#7fd630';
  ctx.fillRect(pad, by, fw, bh);
  ctx.fillStyle = '#b6ff63';
  ctx.fillRect(pad, by, fw, 2 * U);
  ctx.fillStyle = '#4d8f1c';
  ctx.fillRect(pad, by + bh - 2 * U, fw, 2 * U);
  ctx.fillStyle = '#1b1b1b';
  for (let i = 1; i < 18; i++) ctx.fillRect(pad + Math.round((bw * i) / 18), by, U, bh);
  drawText(ctx, fmt(t), pad, by + bh + 5 * U, { scale: U, color: INK_SOFT });
  drawText(ctx, fmt(total), w - pad, by + bh + 5 * U, { scale: U, color: INK_SOFT, align: 'right' });
}

/* ---------------- Guestbook board ---------------- */
export function drawGuestbook(ctx: CanvasRenderingContext2D, w: number, h: number, entries: GuestEntry[], mode: 'supabase' | 'local') {
  plankBg(ctx, w, h); // same oak planks as the About sign
  const pad = 16 * U;
  drawText(ctx, 'Guestbook', pad, pad - 4 * U, { scale: U * 2, color: INK });
  drawText(ctx, mode === 'local' ? 'local demo' : `${entries.length >= 50 ? '50+' : entries.length} notes`, w - pad, pad + 4 * U, {
    scale: U, color: INK_SOFT, align: 'right',
  });
  let y = pad + LINE * U * 2 + 4 * U;
  ctx.fillStyle = 'rgba(45,28,12,0.35)';
  ctx.fillRect(pad, y - 6 * U, w - pad * 2, U);
  if (!entries.length) {
    drawText(ctx, 'No notes yet — be the first to sign!', w / 2, y + 30 * U, { scale: U, color: INK_SOFT, align: 'center' });
    return;
  }
  const maxY = h - pad;
  for (const e of entries.slice(0, config.guestbook.shown)) {
    const msg = wrap(e.message, w - pad * 2, U, 2);
    const need = LINE * U * (1 + msg.length) + 6 * U;
    if (y + need > maxY) break;
    const nw = drawText(ctx, e.name, pad, y, { scale: U, color: '#7a2f12' });
    drawText(ctx, ` · ${timeAgo(e.created_at)}`, pad + nw, y, { scale: U, color: INK_SOFT });
    y += LINE * U;
    for (const l of msg) {
      drawText(ctx, l, pad, y, { scale: U, color: INK });
      y += LINE * U;
    }
    y += 6 * U;
  }
}

export function drawButtonSign(ctx: CanvasRenderingContext2D, w: number, h: number, label: string) {
  plankBg(ctx, w, h); // same oak planks as the About sign
  const iw = 16 * U;
  const tw = measure(label, U);
  const withIcon = iw + 6 * U + tw <= w - 16 * U; // drop the quill icon if the text needs the room
  const total = withIcon ? iw + 6 * U + tw : tw;
  const x = (w - total) / 2;
  if (withIcon) icon(ctx, 'quill', x, (h - iw) / 2, iw);
  drawText(ctx, label, withIcon ? x + iw + 6 * U : x, (h - LINE * U) / 2 + U, { scale: U, color: INK });
}
