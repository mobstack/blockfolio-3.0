/**
 * Crisp pixel text for canvas textures. Glyphs are rendered at the font's native
 * pixel grid, alpha-thresholded to hard 1-bit edges, then upscaled with
 * nearest-neighbour — so signs read like real in-game sign text, not blurry web text.
 */
// Minecraft font (Jacob Debono, public domain) — drawn on a 10px grid, used at 2× so every font pixel
// is exactly 2 canvas pixels. Pixelify Sans covers letters it lacks (á, ž, ľ…).
export const FONT = '"Minecraft", "Pixelify Sans", ui-monospace, monospace';
const NATIVE = 20;

const cache = new Map<string, HTMLCanvasElement>();
const measureCtx = document.createElement('canvas').getContext('2d')!;

function glyphRun(text: string, color: string): HTMLCanvasElement {
  const key = `${color}|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;
  measureCtx.font = `${NATIVE}px ${FONT}`;
  const w = Math.max(1, Math.ceil(measureCtx.measureText(text).width) + 2);
  const h = Math.ceil(NATIVE * 1.35);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = `${NATIVE}px ${FONT}`;
  ctx.textBaseline = 'top';
  ctx.fillStyle = color;
  ctx.fillText(text, 1, 1);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] > 100 ? 255 : 0;
  ctx.putImageData(img, 0, 0);
  if (cache.size > 600) cache.clear();
  cache.set(key, c);
  return c;
}

export function measure(text: string, scale: number): number {
  measureCtx.font = `${NATIVE}px ${FONT}`;
  return Math.ceil(measureCtx.measureText(text).width) * scale;
}

export interface TextOpts {
  scale: number; // canvas pixels per font pixel (integer for crispness)
  color: string;
  shadow?: string | false;
  align?: 'left' | 'center' | 'right';
}

export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, o: TextOpts) {
  if (!text) return 0;
  const run = glyphRun(text, o.color);
  const w = run.width * o.scale;
  const dx = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
  ctx.imageSmoothingEnabled = false;
  if (o.shadow) {
    const sh = glyphRun(text, o.shadow);
    ctx.drawImage(sh, Math.round(dx + o.scale), Math.round(y + o.scale), w, sh.height * o.scale);
  }
  ctx.drawImage(run, Math.round(dx), Math.round(y), w, run.height * o.scale);
  return w;
}

/** Greedy word wrap; long words are hard-split. */
export function wrap(text: string, maxWidth: number, scale: number, maxLines = 99): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let line = '';
  const push = (l: string) => lines.push(l);
  for (let word of words) {
    while (measure(word, scale) > maxWidth) {
      let i = word.length;
      while (i > 1 && measure(word.slice(0, i), scale) > maxWidth) i--;
      if (line) { push(line); line = ''; }
      push(word.slice(0, i));
      word = word.slice(i);
    }
    const next = line ? `${line} ${word}` : word;
    if (measure(next, scale) <= maxWidth) line = next;
    else { push(line); line = word; }
  }
  if (line) push(line);
  if (lines.length > maxLines) {
    const cut = lines.slice(0, maxLines);
    let last = cut[maxLines - 1];
    while (last.length && measure(last + '...', scale) > maxWidth) last = last.slice(0, -1);
    cut[maxLines - 1] = last + '...';
    return cut;
  }
  return lines;
}

export function ellipsize(text: string, maxWidth: number, scale: number) {
  return wrap(text, maxWidth, scale, 1)[0] ?? '';
}

export const LINE = NATIVE * 1.1;
