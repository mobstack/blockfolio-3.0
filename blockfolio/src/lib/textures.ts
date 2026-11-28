
import * as THREE from 'three';

export type TexName =
  | 'grass_top' | 'grass_side' | 'dirt' | 'stone' | 'cobblestone' | 'oak_planks'
  | 'oak_log' | 'oak_log_top' | 'oak_leaves' | 'stone_bricks' | 'path_top' | 'path_side'
  | 'glowstone' | 'water' | 'sand' | 'leather' | 'birch_planks'
  | 'poppy' | 'dandelion' | 'cornflower' | 'short_grass';


export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Px = (x: number, y: number) => string | null;

function paint(size: number, fn: Px): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const col = fn(x, y);
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  return c;
}

const pick = <T,>(r: () => number, arr: readonly T[]) => arr[Math.floor(r() * arr.length)];

const PAL = {
  grass: ['#5c9a3e', '#67a845', '#71b24c', '#55903a', '#7cbc55', '#4d8634'],
  dirt: ['#7a553a', '#86603f', '#6c4a31', '#946c4a', '#5f412b', '#8a6446'],
  stone: ['#7f7f7f', '#888888', '#767676', '#6e6e6e', '#8f8f8f'],
  plank: ['#a8864f', '#9f7f4b', '#b38f58', '#987746'],
  birch: ['#d7c98c', '#cfc184', '#c4b57a', '#dcd096'],
  bark: ['#6c5532', '#5c482a', '#7a6139', '#4c3b22', '#665030'],
  leaves: ['#3f7d2a', '#4b8f35', '#356e24', '#5aa03e', '#2f6420'],
  path: ['#9b7b4c', '#a58552', '#8f7145', '#b0905c'],
  sand: ['#dbd0a0', '#d6c996', '#e2d7a8', '#cfc28e'],
};

function grassTop(r: () => number) {
  return paint(16, () => pick(r, PAL.grass));
}
function dirt(r: () => number) {
  return paint(16, () => (r() < 0.08 ? '#4e3524' : pick(r, PAL.dirt)));
}
function grassSide(r: () => number) {
  const drip = Array.from({ length: 16 }, () => 2 + Math.floor(r() * 3) + (r() < 0.25 ? 1 : 0));
  return paint(16, (x, y) => {
    if (y < drip[x]) return pick(r, PAL.grass);
    if (y === drip[x] && r() < 0.35) return '#4d8634';
    return r() < 0.08 ? '#4e3524' : pick(r, PAL.dirt);
  });
}
function pathSide(r: () => number) {
  return paint(16, (x, y) => {
    if (y === 0) return null;
    if (y < 2 + (x % 3 === 0 ? 1 : 0)) return pick(r, PAL.path);
    return r() < 0.08 ? '#4e3524' : pick(r, PAL.dirt);
  });
}
function pathTop(r: () => number) {
  return paint(16, () => (r() < 0.06 ? '#7c6038' : pick(r, PAL.path)));
}
function stone(r: () => number) {
  
  const veins = new Set<number>();
  for (let v = 0; v < 5; v++) {
    let x = Math.floor(r() * 16), y = Math.floor(r() * 16);
    for (let s = 0; s < 4; s++) {
      veins.add(y * 16 + x);
      x = (x + (r() < 0.5 ? 1 : 0) + 16) % 16;
      y = (y + (r() < 0.6 ? 1 : 0)) % 16;
    }
  }
  return paint(16, (x, y) => (veins.has(y * 16 + x) ? '#626262' : pick(r, PAL.stone)));
}
function voronoiStones(r: () => number, n: number, edge: string, shades: string[]) {
  const pts = Array.from({ length: n }, () => [r() * 16, r() * 16, Math.floor(r() * shades.length)] as const);
  const near = (x: number, y: number) => {
    let best = 1e9, second = 1e9, idx = 0;
    pts.forEach(([px, py], i) => {
      for (const ox of [-16, 0, 16]) for (const oy of [-16, 0, 16]) {
        const d = (x + 0.5 - px - ox) ** 2 + (y + 0.5 - py - oy) ** 2;
        if (d < best) { second = best; best = d; idx = i; } else if (d < second) second = d;
      }
    });
    return { idx, edge: Math.sqrt(second) - Math.sqrt(best) < 1.1 };
  };
  return paint(16, (x, y) => {
    const v = near(x, y);
    if (v.edge) return edge;
    const s = shades[pts[v.idx][2]];
    return r() < 0.15 ? shades[Math.max(0, shades.indexOf(s) - 1)] : s;
  });
}
function planks(r: () => number, pal: string[], seam: string) {
  const joints = [3, 11, 6, 14];
  return paint(16, (x, y) => {
    const board = Math.floor(y / 4);
    if (y % 4 === 3) return seam;
    if (x === joints[board]) return seam;
    const base = pal[(board + (x > joints[board] ? 1 : 0)) % pal.length];
    if (r() < 0.12) return pal[(pal.indexOf(base) + 2) % pal.length];
    return base;
  });
}
function logSide(r: () => number) {
  const cols = Array.from({ length: 16 }, () => pick(r, PAL.bark));
  return paint(16, (x) => (r() < 0.22 ? pick(r, PAL.bark) : cols[x]));
}
function logTop(r: () => number) {
  return paint(16, (x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    if (d > 6.5) return pick(r, PAL.bark);
    const ring = Math.floor(d) % 2 === 0;
    return ring ? (r() < 0.2 ? '#9a7a45' : '#b08f58') : '#8e6f3f';
  });
}
function leaves(r: () => number) {
  return paint(16, () => {
    const v = r();
    if (v < 0.2) return null;
    if (v < 0.3) return '#264f19';
    return pick(r, PAL.leaves);
  });
}
function glowstone(r: () => number) {
  const pal = ['#f9d48b', '#ffe7a8', '#dba25a', '#c78b45', '#fff3c9', '#b0753a'];
  return voronoiStones(r, 9, '#8c5a2b', pal);
}
function water(r: () => number) {
  return paint(16, (x, y) => {
    const w = Math.sin((x + y * 0.6) * 0.9) + Math.sin(y * 1.3 - x * 0.4);
    if (w > 1.3) return 'rgba(140,180,255,0.82)';
    return r() < 0.5 ? 'rgba(52,96,214,0.78)' : 'rgba(60,110,226,0.78)';
  });
}
function sand(r: () => number) {
  return paint(16, () => pick(r, PAL.sand));
}
function leather(r: () => number) {
  return paint(16, () => (r() < 0.5 ? '#7d4f2c' : r() < 0.5 ? '#8a5a34' : '#704626'));
}


function sprite(rows: string[], key: Record<string, string>) {
  return paint(16, (x, y) => key[rows[y]?.[x] ?? '.'] ?? null);
}
const STEM = { g: '#3b7d23', G: '#2c5e1a', l: '#57a335' };
const poppy = () =>
  sprite(
    [
      '................', '................', '................', '.......rr.......',
      '......rRRr......', '.....rRRRRr.....', '......rRkr......', '.......rr.......',
      '.......g........', '.......g..l.....', '.....l.g.ll.....', '.....llg.l......',
      '......lg........', '.......g........', '.......G........', '.......G........',
    ],
    { ...STEM, r: '#c4161c', R: '#e8352b', k: '#2a1b0e' },
  );
const dandelion = () =>
  sprite(
    [
      '................', '................', '................', '................',
      '................', '.......yy.......', '......yYYy......', '......yYYy......',
      '.......yy.......', '.......g........', '......lg........', '.....llg.l......',
      '.......gll......', '.......g........', '.......G........', '.......G........',
    ],
    { ...STEM, y: '#e5b80f', Y: '#fff15b' },
  );
const cornflower = () =>
  sprite(
    [
      '................', '................', '................', '......b.b.......',
      '.....bBbBb......', '......BWB.......', '.....bBbBb......', '......b.b.......',
      '.......g........', '.......g.l......', '.....l.gll......', '.....llg........',
      '.......g........', '.......g........', '.......G........', '.......G........',
    ],
    { ...STEM, b: '#3f5fd6', B: '#6d8bf0', W: '#e8e8ff' },
  );
const shortGrass = (r: () => number) =>
  paint(16, (x, y) => {
    const h = [5, 9, 3, 11, 7, 4, 12, 6, 10, 3, 8, 13, 5, 9, 4, 7][x];
    if (y < 16 - h || r() < 0.18) return null;
    return pick(r, ['#5c9a3e', '#4d8634', '#67a845', '#3f7a2c']);
  });



const builders: Record<TexName, (r: () => number) => HTMLCanvasElement> = {
  grass_top: grassTop,
  grass_side: grassSide,
  dirt,
  stone,
  cobblestone: (r) => voronoiStones(r, 8, '#4a4a4a', ['#6a6a6a', '#7a7a7a', '#8b8b8b', '#9a9a9a']),
  oak_planks: (r) => planks(r, PAL.plank, '#6b5232'),
  birch_planks: (r) => planks(r, PAL.birch, '#a09060'),
  oak_log: logSide,
  oak_log_top: logTop,
  oak_leaves: leaves,
  stone_bricks: (r) =>
    paint(16, (x, y) => {
      const row = Math.floor(y / 4);
      const off = row % 2 ? 4 : 0;
      if (y % 4 === 3 || (x + off) % 8 === 7) return '#555555';
      if (y % 4 === 0 || (x + off) % 8 === 0) return '#9a9a9a';
      return pick(r, ['#7c7c7c', '#858585', '#777777', '#808080']);
    }),
  path_top: pathTop,
  path_side: pathSide,
  glowstone,
  water,
  sand,
  leather,
  poppy,
  dandelion,
  cornflower,
  short_grass: shortGrass,
};

const canvases = new Map<TexName, HTMLCanvasElement>();
const textures = new Map<TexName, THREE.Texture>();

export function getCanvas(name: TexName): HTMLCanvasElement {
  let c = canvases.get(name);
  if (!c) {
    let seed = 0;
    for (const ch of name) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
    c = builders[name](rng(seed ^ 0x9e3779b9));
    canvases.set(name, c);
  }
  return c;
}

export function getTexture(name: TexName): THREE.Texture {
  let t = textures.get(name);
  if (!t) {
    t = new THREE.CanvasTexture(getCanvas(name));
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestMipmapLinearFilter;
    t.anisotropy = 4;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    textures.set(name, t);
  }
  return t;
}


export async function warmTextures(onProgress: (p: number) => void) {
  const names = Object.keys(builders) as TexName[];
  for (let i = 0; i < names.length; i++) {
    getTexture(names[i]);
    if (i % 4 === 3) {
      onProgress((i + 1) / names.length);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  await loadPack();
  onProgress(1);
}




const GRASS_TINT = '#91bd59';
const FOLIAGE_TINT = '#77ab2f';
const WATER_TINT = '#3f76e4';


const PACK_FILES: Partial<Record<TexName, { file: string; tint?: string; under?: string; alpha?: number }>> = {
  grass_top: { file: 'grass_block_top', tint: GRASS_TINT },
  grass_side: { file: 'grass_block_side' },
  dirt: { file: 'dirt' },
  stone: { file: 'stone' },
  cobblestone: { file: 'cobblestone' },
  oak_planks: { file: 'oak_planks' },
  birch_planks: { file: 'birch_planks' },
  oak_log: { file: 'oak_log' },
  oak_log_top: { file: 'oak_log_top' },
  oak_leaves: { file: 'oak_leaves', tint: FOLIAGE_TINT },
  stone_bricks: { file: 'stone_bricks' },
  path_top: { file: 'dirt_path_top' },
  path_side: { file: 'dirt_path_side', under: 'dirt' }, 
  glowstone: { file: 'glowstone' },
  water: { file: 'water_still', tint: WATER_TINT, alpha: 0.85 },
  sand: { file: 'sand' },
  leather: { file: 'item_frame' },
  poppy: { file: 'poppy' },
  dandelion: { file: 'dandelion' },
  cornflower: { file: 'cornflower' },
  short_grass: { file: 'short_grass', tint: GRASS_TINT },
};

const PACK_DIR = `${import.meta.env.BASE_URL}textures/`;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
  });
}


function tintInto(ctx: CanvasRenderingContext2D, size: number, tint: string) {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
}


async function loadPack() {
  
  const probe = await loadImage(`${PACK_DIR}${PACK_FILES.dirt!.file}.png`);
  if (!probe) return;

  const entries = Object.entries(PACK_FILES) as [TexName, NonNullable<(typeof PACK_FILES)[TexName]>][];
  const imgs = await Promise.all(entries.map(([, f]) => loadImage(`${PACK_DIR}${f.file}.png`)));
  const under = new Map<string, HTMLImageElement | null>();
  for (const [, f] of entries) if (f.under && !under.has(f.under)) under.set(f.under, await loadImage(`${PACK_DIR}${f.under}.png`));

  entries.forEach(([name, f], i) => {
    const img = imgs[i];
    if (!img) return; 
    const size = img.width; 
    const c = getCanvas(name);
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    const u = f.under ? under.get(f.under) : null;
    if (u) ctx.drawImage(u, 0, 0, u.width, u.width, 0, 0, size, size);
    if (f.tint) {
      // tint on a scratch canvas, then restore the original alpha
      const t = document.createElement('canvas');
      t.width = t.height = size;
      const tc = t.getContext('2d')!;
      tc.drawImage(img, 0, 0, size, size, 0, 0, size, size);
      tintInto(tc, size, f.tint);
      tc.globalCompositeOperation = 'destination-in';
      tc.drawImage(img, 0, 0, size, size, 0, 0, size, size);
      ctx.drawImage(t, 0, 0);
    } else {
      ctx.drawImage(img, 0, 0, size, size, 0, 0, size, size);
    }
    if (f.alpha !== undefined) {
      const d = ctx.getImageData(0, 0, size, size);
      for (let k = 3; k < d.data.length; k += 4) d.data[k] = Math.max(d.data[k], 255 * f.alpha);
      ctx.putImageData(d, 0, 0);
    }
    const tex = textures.get(name);
    if (tex) tex.needsUpdate = true;
  });
}


export function textureDataUrl(name: TexName, scale = 4, darken = 0): string {
  const src = getCanvas(name);
  const c = document.createElement('canvas');
  c.width = c.height = 16 * scale;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0, c.width, c.height);
  if (darken) {
    ctx.fillStyle = `rgba(0,0,0,${darken})`;
    ctx.fillRect(0, 0, c.width, c.height);
  }
  return c.toDataURL();
}
