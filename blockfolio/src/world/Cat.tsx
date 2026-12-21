/**
 * The island cat — an original blocky cat (its own shape and pixel coat), not a game mob.
 *
 *  - wanders to random spots on the grass, finding a path around walls, trees, the pond and the fire
 *  - sometimes stops, sits, looks around and swishes its tail
 *  - click it: pixel hearts + a meow (public/sounds/cat-meow.mp3 if present, otherwise a synth "mrrp")
 *  - click it while it naps: a purr (public/sounds/cat-purr.mp3 if present, otherwise a synth purr)
 *  - right-click it: it sits down and stays put; right-click again to let it wander
 *  - naps for 1 hour, 2–3 times a day, at times picked from the date (Slovakia time), so every
 *    visitor sees the same nap schedule. While napping it curls up by the campfire with floating Zs.
 *
 * Customise:
 *  - CAT_NAME below
 *  - coat / face: repaint the pixel maps below, or drop your own PNGs into public/textures/
 *    as cat_coat.png (16×16, tiled over body, legs and tail) and cat_face.png (8×7, the face)
 *  - hearts: public/textures/heart.png (any small pixel heart) replaces the built-in one
 *  - sounds are 3D: quieter and more muffled the farther the camera is from Milo
 *  - preview naps with ?cat=sleep (or ?cat=awake)
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { buildIsland } from './build';
import { B } from './voxels';
import { useStore } from '../lib/store';
import { slovakiaClock } from '../lib/nightCycle';
import { rng } from '../lib/textures';

export const CAT_NAME = 'Milo';
const MEOW_URL = `${import.meta.env.BASE_URL}sounds/cat-meow.mp3`;
const PURR_URL = `${import.meta.env.BASE_URL}sounds/cat-purr.mp3`;
const TEX = `${import.meta.env.BASE_URL}textures/`;
const SPEED = 0.85; // blocks per second
const NAP_MINUTES = 60;

/* ------------------------------------------------------------------ */
/* Pixel art (original): ginger tabby                                 */

// colours — change these to recolour the cat (grey tabby: o '#bab59e', l '#cdc9b4', d '#868375')
const COAT_KEY: Record<string, string> = { o: '#d9822b', l: '#eaa04f', d: '#a5581b' };
const COAT = [
  'oooloooddooolooo', 'ooooooddoooooooo', 'loooodddooooolod', 'ooooddoooooooddd',
  'oooooooolooooddo', 'oolooooooooooooo', 'oddoooooodoooooo', 'ddoooloooddooolo',
  'doooooooodddoooo', 'ooooooloooddoooo', 'ooolooooooooodoo', 'oooooooddooooddd',
  'looooodddoooolod', 'oooooddooooooooo', 'oddooooooloooooo', 'ddooolooooooddoo',
];
const BELLY_KEY: Record<string, string> = { w: '#f4ead8', c: '#e6d6bb' };
const BELLY = Array.from({ length: 8 }, (_, y) => Array.from({ length: 8 }, (_, x) => ((x * 7 + y * 3) % 11 === 0 ? 'c' : 'w')).join(''));
const FACE_KEY: Record<string, string> = { o: '#d9822b', d: '#a5581b', G: '#7dc24a', k: '#1d2410', w: '#f4ead8', p: '#e88a9a', l: '#eaa04f' };
const FACE_AWAKE = ['oodlldoo', 'oooooooo', 'oGkookGo', 'oGkookGo', 'owwppwwo', 'owwwwwwo', 'oowwwwoo'];
const FACE_ASLEEP = ['oodlldoo', 'oooooooo', 'oooooooo', 'okkookko', 'owwppwwo', 'owwwwwwo', 'oowwwwoo'];
const EAR_KEY: Record<string, string> = { o: '#d9822b', p: '#e8a0a8' };
const EAR = ['oo', 'op', 'op'];

function paintMap(rows: string[], key: Record<string, string>) {
  const c = document.createElement('canvas');
  c.width = rows[0].length;
  c.height = rows.length;
  const ctx = c.getContext('2d')!;
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      ctx.fillStyle = key[ch] ?? key[Object.keys(key)[0]];
      ctx.fillRect(x, y, 1, 1);
    }),
  );
  return c;
}
function pixelTex(c: HTMLCanvasElement, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** Optional override from public/textures/<file>. */
function loadOverride(file: string, onLoad: (img: HTMLImageElement) => void) {
  const img = new Image();
  img.onload = () => onLoad(img);
  img.src = `${TEX}${file}`;
}

/** Box with UVs in "pixels": `ppb` texels per block, so pixels stay square on every face. */
function pixelBox(w: number, h: number, d: number, ppb: number, texW: number, texH: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++)
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0] * ppb) / texW, (uv.getY(i) * dims[f][1] * ppb) / texH);
    }
  return g;
}

/* ------------------------------------------------------------------ */
/* Walkable grid + path finding                                        */

const HALF = 16;
const N = HALF * 2 + 1;
const BLOCKED = new Set(['0,0', '0,7', '-1,0', '0,-1']); // campfire + sign post (not voxels)

function buildGrid() {
  const { world } = buildIsland();
  const ok = new Uint8Array(N * N);
  const ground = (x: number, z: number) => {
    const b = world.get(x, 0, z);
    return b === B.GRASS || b === B.PATH || b === B.SAND;
  };
  for (let x = -HALF; x <= HALF; x++)
    for (let z = -HALF; z <= HALF; z++) {
      if (!ground(x, z) || world.get(x, 1, z) !== B.AIR || world.get(x, 2, z) !== B.AIR) continue;
      if (BLOCKED.has(`${x},${z}`)) continue;
      // stay away from the island edge
      let edge = false;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (!world.get(x + dx, 0, z + dz)) edge = true;
      if (!edge) ok[(x + HALF) * N + (z + HALF)] = 1;
    }
  const walkable = (x: number, z: number) => x >= -HALF && x <= HALF && z >= -HALF && z <= HALF && ok[(x + HALF) * N + (z + HALF)] === 1;
  const cells: [number, number][] = [];
  for (let x = -HALF; x <= HALF; x++) for (let z = -HALF; z <= HALF; z++) if (walkable(x, z)) cells.push([x, z]);
  return { walkable, cells };
}

/** Breadth-first search on the block grid (8 directions, no corner cutting). */
function findPath(walkable: (x: number, z: number) => boolean, from: [number, number], to: [number, number]) {
  const key = (x: number, z: number) => `${x},${z}`;
  const prev = new Map<string, string | null>([[key(...from), null]]);
  const queue: [number, number][] = [from];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (queue.length) {
    const [x, z] = queue.shift()!;
    if (x === to[0] && z === to[1]) break;
    for (const [dx, dz] of dirs) {
      const nx = x + dx, nz = z + dz;
      if (!walkable(nx, nz) || prev.has(key(nx, nz))) continue;
      if (dx && dz && (!walkable(x + dx, z) || !walkable(x, z + dz))) continue;
      prev.set(key(nx, nz), key(x, z));
      queue.push([nx, nz]);
    }
  }
  if (!prev.has(key(...to))) return null;
  const path: [number, number][] = [];
  let k: string | null = key(...to);
  while (k) {
    const [x, z] = k.split(',').map(Number);
    path.unshift([x, z]);
    k = prev.get(k) ?? null;
  }
  return path;
}

/* ------------------------------------------------------------------ */
/* Nap schedule: 2–3 one-hour naps per day, same for every visitor     */

const dateKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bratislava', year: 'numeric', month: '2-digit', day: '2-digit' });

export function napWindows(d = new Date()): [number, number][] {
  const k = dateKey.format(d);
  let seed = 0;
  for (const ch of k) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const r = rng(seed);
  const count = r() < 0.5 ? 2 : 3;
  const out: [number, number][] = [];
  for (let tries = 0; out.length < count && tries < 200; tries++) {
    const start = 7 * 60 + Math.floor(r() * (16 * 60 - NAP_MINUTES)); // between 07:00 and 22:00
    if (out.every(([s]) => Math.abs(s - start) >= NAP_MINUTES + 90)) out.push([start, start + NAP_MINUTES]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

function napState(): { asleep: boolean; until: string } {
  const q = new URLSearchParams(location.search).get('cat');
  if (q === 'sleep') return { asleep: true, until: 'whenever' };
  if (q === 'awake') return { asleep: false, until: '' };
  const now = slovakiaClock().minutes;
  const w = napWindows().find(([s, e]) => now >= s && now < e);
  if (!w) return { asleep: false, until: '' };
  return { asleep: true, until: `${String(Math.floor(w[1] / 60)).padStart(2, '0')}:${String(w[1] % 60).padStart(2, '0')}` };
}

/* ------------------------------------------------------------------ */
/* Sounds                                                              */

/*
 * Sounds come from where Milo is: a 3D "panner" makes them quieter the farther the camera is,
 * slightly muffled with distance (like air does), and coming from the left / right speaker
 * depending on where he is on screen. The listener follows the camera every frame.
 */
let ctx: AudioContext | null = null;
function audioCtx() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Update where the "ears" are (called every frame with the camera). */
export function updateListener(cam: THREE.Camera) {
  if (!ctx) return;
  const l = ctx.listener;
  const p = cam.position;
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
  const u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
  if (l.positionX) {
    const t = ctx.currentTime;
    l.positionX.setTargetAtTime(p.x, t, 0.05);
    l.positionY.setTargetAtTime(p.y, t, 0.05);
    l.positionZ.setTargetAtTime(p.z, t, 0.05);
    l.forwardX.setTargetAtTime(f.x, t, 0.05);
    l.forwardY.setTargetAtTime(f.y, t, 0.05);
    l.forwardZ.setTargetAtTime(f.z, t, 0.05);
    l.upX.setTargetAtTime(u.x, t, 0.05);
    l.upY.setTargetAtTime(u.y, t, 0.05);
    l.upZ.setTargetAtTime(u.z, t, 0.05);
  } else {
    // older browsers
    (l as unknown as { setPosition: (x: number, y: number, z: number) => void }).setPosition(p.x, p.y, p.z);
    (l as unknown as { setOrientation: (...a: number[]) => void }).setOrientation(f.x, f.y, f.z, u.x, u.y, u.z);
  }
}

/** A sound output placed in the world at `at`: distance fade + muffling + left/right. */
function spatialOut(c: AudioContext, at: THREE.Vector3, listenerPos: THREE.Vector3): AudioNode {
  const panner = c.createPanner();
  panner.panningModel = 'HRTF';
  panner.distanceModel = 'inverse';
  panner.refDistance = 2.5; // full volume within ~2.5 blocks
  panner.rolloffFactor = 1.4; // how fast it fades with distance
  panner.maxDistance = 80;
  if (panner.positionX) {
    panner.positionX.value = at.x;
    panner.positionY.value = at.y;
    panner.positionZ.value = at.z;
  } else (panner as unknown as { setPosition: (x: number, y: number, z: number) => void }).setPosition(at.x, at.y, at.z);
  // air absorption: farther away → fewer high frequencies
  const d = at.distanceTo(listenerPos);
  const muffle = c.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.value = THREE.MathUtils.clamp(18000 / (1 + d * 0.18), 1800, 18000);
  muffle.connect(panner).connect(c.destination);
  return muffle;
}

function synth(kind: 'mrrp' | 'purr', out: AudioNode) {
  const c = out.context as AudioContext;
  const t = c.currentTime;
  const g = c.createGain();
  g.connect(out);
  if (kind === 'mrrp') {
    const o = c.createOscillator();
    const f = c.createBiquadFilter();
    o.type = 'sawtooth';
    f.type = 'lowpass';
    f.frequency.value = 1800;
    o.frequency.setValueAtTime(520, t);
    o.frequency.linearRampToValueAtTime(880, t + 0.12);
    o.frequency.linearRampToValueAtTime(600, t + 0.35);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.2, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.connect(f).connect(g);
    o.start(t);
    o.stop(t + 0.42);
  } else {
    // soft fallback purr (only used if public/sounds/cat-purr.mp3 is missing)
    const len = Math.floor(c.sampleRate * 2);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const tt = i / c.sampleRate;
      last = last * 0.97 + (Math.random() * 2 - 1) * 0.03;
      d[i] = last * 6 * (0.6 + 0.4 * Math.sin(2 * Math.PI * 26 * tt)) * Math.sin(Math.PI * ((tt % 1) / 1));
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    g.gain.value = 0.7;
    src.connect(g);
    src.start(t);
  }
}

/** Decoded sound files from public/sounds (null = missing → synth fallback). */
const buffers = new Map<string, Promise<AudioBuffer | null>>();
function loadBuffer(c: AudioContext, url: string) {
  if (!buffers.has(url))
    buffers.set(
      url,
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((ab) => c.decodeAudioData(ab))
        .catch(() => null),
    );
  return buffers.get(url)!;
}

function playAt(url: string, volume: number, fallback: 'mrrp' | 'purr', at: THREE.Vector3, listenerPos: THREE.Vector3) {
  if (useStore.getState().muted) return;
  const c = audioCtx();
  if (!c) return;
  const out = spatialOut(c, at, listenerPos);
  void loadBuffer(c, url).then((buf) => {
    if (!buf) return synth(fallback, out);
    const src = c.createBufferSource();
    const g = c.createGain();
    src.buffer = buf;
    g.gain.value = volume;
    src.connect(g).connect(out);
    src.start();
  });
}

/* ------------------------------------------------------------------ */
/* Floating pixel sprites (hearts when petted, Zs when napping)        */

/** Like paintMap, but '.' stays transparent. */
function spriteCanvas(rows: string[], key: Record<string, string>) {
  const c = document.createElement('canvas');
  c.width = rows[0].length;
  c.height = rows.length;
  const g = c.getContext('2d')!;
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (!key[ch]) return;
      g.fillStyle = key[ch];
      g.fillRect(x, y, 1, 1);
    }),
  );
  return pixelTex(c);
}
// built-in heart, used only if public/textures/heart.png is missing
const HEART = ['.KK.KK.', 'KrrKrrK', 'KrWrrrK', 'KrrrrrK', '.KrrrK.', '..KrK..', '...K...'];
// pixel "Z" with a dark outline and a little shading
const ZED = ['KKKKKKK', 'KWWWWSK', 'KKKKWSK', '..KWSK.', '.KWSK..', 'KWSKKKK', 'KWWWWSK', 'KKKKKKK'];

interface Floaty { sprite: THREE.Sprite; age: number; life: number; vx: number; vz: number }

/* ------------------------------------------------------------------ */

type Mode = 'walk' | 'idle' | 'sit' | 'toNap' | 'nap';

export function Cat() {
  const grid = useMemo(buildGrid, []);
  const root = useRef<THREE.Group>(null);
  const bodyPivot = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const tail = useRef<THREE.Group>(null);
  const legs = useRef<(THREE.Group | null)[]>([]);
  const shadow = useRef<THREE.Mesh>(null);

  // floating sprites
  const sprites = useMemo(() => {
    const heart = spriteCanvas(HEART, { K: '#1a0c0c', r: '#d01414', W: '#ffffff' });
    const zed = spriteCanvas(ZED, { K: '#1c2340', W: '#ffffff', S: '#b9c6ea' });
    return { heart, zed, list: [] as Floaty[], group: new THREE.Group() };
  }, []);
  // materials
  const mats = useMemo(() => {
    const coatTex = pixelTex(paintMap(COAT, COAT_KEY), true);
    const bellyTex = pixelTex(paintMap(BELLY, BELLY_KEY), true);
    const awake = pixelTex(paintMap(FACE_AWAKE, FACE_KEY));
    const asleep = pixelTex(paintMap(FACE_ASLEEP, FACE_KEY));
    const earTex = pixelTex(paintMap(EAR, EAR_KEY));
    const coat = new THREE.MeshLambertMaterial({ map: coatTex });
    const belly = new THREE.MeshLambertMaterial({ map: bellyTex });
    const face = new THREE.MeshLambertMaterial({ map: awake });
    const ear = new THREE.MeshLambertMaterial({ map: earTex });
    return { coat, belly, face, ear, coatTex, awake, asleep };
  }, []);

  // optional PNG overrides for the coat / face
  useEffect(() => {
    loadOverride('heart.png', (img) => {
      sprites.heart.image = img;
      sprites.heart.needsUpdate = true;
    });
    loadOverride('cat_coat.png', (img) => {
      mats.coatTex.image = img;
      mats.coatTex.needsUpdate = true;
    });
    loadOverride('cat_face.png', (img) => {
      mats.awake.image = img;
      mats.awake.needsUpdate = true;
    });
  }, [mats, sprites]);

  // geometry (blocks; 32 texels per block so the coat pixels are half a block-texel)
  // slim and long: the head is about the same size as the body's cross-section
  const geo = useMemo(
    () => ({
      body: pixelBox(0.22, 0.2, 0.62, 32, 16, 16),
      head: pixelBox(0.24, 0.22, 0.22, 32, 16, 16),
      face: new THREE.PlaneGeometry(0.24, 0.22),
      ear: new THREE.BoxGeometry(0.06, 0.07, 0.04),
      leg: pixelBox(0.07, 0.16, 0.07, 32, 16, 16),
      tail: pixelBox(0.05, 0.05, 0.14, 32, 16, 16),
    }),
    [],
  );
  // per-face materials: +x, -x, +y, -y, +z (front), -z
  const bodyMats = [mats.coat, mats.coat, mats.coat, mats.belly, mats.coat, mats.coat];
  const headMats = [mats.coat, mats.coat, mats.coat, mats.belly, mats.coat, mats.coat];

  const spawn = (kind: 'heart' | 'zed', at: THREE.Vector3) => {
    const m = new THREE.SpriteMaterial({ map: kind === 'heart' ? sprites.heart : sprites.zed, transparent: true, depthWrite: false });
    const s = new THREE.Sprite(m);
    s.scale.setScalar(kind === 'heart' ? 0.17 : 0.15);
    s.position.copy(at);
    sprites.group.add(s);
    sprites.list.push({ sprite: s, age: 0, life: kind === 'heart' ? 1.4 : 2.6, vx: (Math.random() - 0.5) * 0.3, vz: (Math.random() - 0.5) * 0.3 });
  };

  // brain
  const st = useRef({
    pos: new THREE.Vector2(3.5, -1.5),
    yaw: 0,
    mode: 'idle' as Mode,
    timer: 1.5,
    path: [] as [number, number][],
    phase: 0,
    pose: 0, // 0 stand → 1 sit
    napPose: 0, // 0 awake → 1 curled
    lookYaw: 0,
    zClock: 0,
    napCheck: 0,
    asleep: false,
    until: '',
    stay: false, // right-click: sit and stay
  });

  // spawn on a random walkable cell
  useEffect(() => {
    const c = grid.cells[Math.floor(Math.random() * grid.cells.length)];
    if (c) st.current.pos.set(c[0] + 0.5, c[1] + 0.5);
  }, [grid]);

  const cellOf = (p: THREE.Vector2): [number, number] => [Math.floor(p.x), Math.floor(p.y)];
  const napSpot = useMemo<[number, number]>(() => {
    // the closest walkable cell to the campfire
    let best: [number, number] = grid.cells[0] ?? [2, 2];
    let bd = 1e9;
    for (const c of grid.cells) {
      const d = Math.hypot(c[0] + 0.5 - 1.6, c[1] + 0.5 - 1.6);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }, [grid]);

  const goTo = (target: [number, number]) => {
    const p = findPath(grid.walkable, cellOf(st.current.pos), target);
    if (!p || p.length < 2) return false;
    st.current.path = p.slice(1);
    return true;
  };
  const pickWander = () => {
    const s = st.current;
    const [cx, cz] = cellOf(s.pos);
    const near = grid.cells.filter(([x, z]) => Math.abs(x - cx) + Math.abs(z - cz) <= 8 && Math.abs(x - cx) + Math.abs(z - cz) >= 3);
    for (let i = 0; i < 8 && near.length; i++) if (goTo(near[Math.floor(Math.random() * near.length)])) return true;
    return false;
  };

  const tmpV = useMemo(() => new THREE.Vector3(), []);
  const { camera } = useThree();
  const soundAt = () => root.current!.localToWorld(new THREE.Vector3(0, 0.35, 0.4));
  const legPos: [number, number, number][] = [[0.07, 0, 0.22], [-0.07, 0, 0.22], [0.07, 0, -0.22], [-0.07, 0, -0.22]];

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = st.current;
    if (!root.current) return;
    updateListener(camera);

    // nap schedule (checked every few seconds)
    s.napCheck -= dt;
    if (s.napCheck <= 0) {
      s.napCheck = 5;
      const n = napState();
      s.until = n.until;
      if (n.asleep && !s.asleep) {
        s.asleep = true;
        s.stay = false;
        s.mode = goTo(napSpot) ? 'toNap' : 'nap';
      } else if (!n.asleep && s.asleep) {
        s.asleep = false;
        s.mode = 'idle';
        s.timer = 1.5;
      }
    }

    // decide / move
    if (s.mode === 'walk' || s.mode === 'toNap') {
      const next = s.path[0];
      if (!next) {
        if (s.mode === 'toNap') s.mode = 'nap';
        else {
          const r = Math.random();
          s.mode = r < 0.35 ? 'sit' : 'idle';
          s.timer = s.mode === 'sit' ? 4 + Math.random() * 7 : 1.5 + Math.random() * 3;
        }
      } else {
        const tx = next[0] + 0.5, tz = next[1] + 0.5;
        const dx = tx - s.pos.x, dz = tz - s.pos.y;
        const dist = Math.hypot(dx, dz);
        const want = Math.atan2(dx, dz);
        let dy = want - s.yaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        s.yaw += dy * Math.min(1, dt * 7);
        const step = Math.min(dist, SPEED * dt * (Math.abs(dy) > 1.2 ? 0.3 : 1));
        if (dist < 0.05) s.path.shift();
        else s.pos.add(new THREE.Vector2((dx / dist) * step, (dz / dist) * step));
        s.phase += dt * 11;
      }
    } else if (s.mode === 'idle' || s.mode === 'sit') {
      s.timer -= dt;
      if (s.timer <= 0 && !s.asleep && !s.stay) {
        s.mode = pickWander() ? 'walk' : 'idle';
        s.timer = 2;
      }
    }

    // poses ease in/out
    const sitting = s.mode === 'sit' ? 1 : 0;
    const napping = s.mode === 'nap' ? 1 : 0;
    s.pose += (sitting - s.pose) * Math.min(1, dt * 5);
    s.napPose += (napping - s.napPose) * Math.min(1, dt * 2.5);
    const walking = s.mode === 'walk' || s.mode === 'toNap';
    const t = performance.now() / 1000;

    root.current.position.set(s.pos.x, 1, s.pos.y);
    root.current.rotation.y = s.yaw + s.napPose * 0.6;
    if (shadow.current) shadow.current.position.set(s.pos.x, 1.005, s.pos.y);

    // body: bob while walking, tilt up when sitting, flatten when napping
    if (bodyPivot.current) {
      bodyPivot.current.position.y = 0.26 + (walking ? Math.abs(Math.sin(s.phase)) * 0.012 : 0) - s.napPose * 0.145;
      bodyPivot.current.rotation.x = -s.pose * 0.45;
      bodyPivot.current.rotation.z = s.napPose * 0.18; // curled slightly onto its side
    }
    // legs: hang from the body's underside wherever it is (so they stay attached when it sits),
    // reach down to the ground, and swing while walking
    if (bodyPivot.current) {
      const th = bodyPivot.current.rotation.x;
      const by = bodyPivot.current.position.y;
      legs.current.forEach((l, i) => {
        if (!l) return;
        const [lx, , lz] = legPos[i];
        // attach point = body underside (y = -0.1) at the leg's z, rotated with the body
        const ay = by + -0.1 * Math.cos(th) - lz * Math.sin(th);
        const az = -0.1 * Math.sin(th) + lz * Math.cos(th);
        l.position.set(lx, ay, az);
        l.scale.y = Math.max(0.1, ay / 0.16);
        const back = i >= 2;
        const sw = walking ? Math.sin(s.phase + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.6 : 0;
        l.rotation.x = sw + (back ? s.pose * 0.5 : 0); // back legs tuck forward when sitting
      });
    }
    // head: look around when idle, tuck down when napping
    if (head.current) {
      if (s.mode === 'idle' || s.mode === 'sit') s.lookYaw = Math.sin(t * 0.7 + s.pos.x) * 0.5;
      else s.lookYaw *= 0.9;
      head.current.rotation.y = s.lookYaw * (1 - s.napPose);
      head.current.rotation.x = s.pose * 0.35 + s.napPose * 0.25;
      head.current.position.y = 0.08 - s.napPose * 0.1;
      head.current.position.z = 0.4 - s.napPose * 0.04;
    }
    mats.face.map = s.napPose > 0.6 ? mats.asleep : mats.awake;
    // tail: swish, curl around when napping
    if (tail.current) {
      tail.current.rotation.x = 0.35 + (walking ? 0.15 : 0) - s.napPose * 0.45 - s.pose * 0.5;
      tail.current.rotation.y = Math.sin(t * (walking ? 6 : 2.2)) * 0.35 * (1 - s.napPose) + s.napPose * 1.3;
    }

    // Zs while napping
    if (s.mode === 'nap') {
      s.zClock -= dt;
      if (s.zClock <= 0) {
        s.zClock = 1.1;
        root.current.localToWorld(tmpV.set(0, 0.45, 0.25));
        spawn('zed', tmpV);
      }
    }
    // update floating sprites
    for (let i = sprites.list.length - 1; i >= 0; i--) {
      const f = sprites.list[i];
      f.age += dt;
      f.sprite.position.y += dt * 0.45;
      f.sprite.position.x += f.vx * dt;
      f.sprite.position.z += f.vz * dt;
      (f.sprite.material as THREE.SpriteMaterial).opacity = 1 - f.age / f.life;
      if (f.age >= f.life) {
        sprites.group.remove(f.sprite);
        (f.sprite.material as THREE.SpriteMaterial).dispose();
        sprites.list.splice(i, 1);
      }
    }
  });

  const tooltip = () => {
    const s = st.current;
    return s.mode === 'nap' || s.mode === 'toNap'
      ? { title: CAT_NAME, lines: [{ text: s.until && s.until !== 'whenever' ? `Napping until ${s.until}` : 'Napping', tone: 'gray' as const }, { text: 'Shh…', tone: 'gold' as const }] }
      : {
          title: CAT_NAME,
          lines: [
            { text: s.stay ? 'Sitting and staying' : 'Wanders the island', tone: 'gray' as const },
            { text: 'Click to pet', tone: 'gold' as const },
            { text: s.stay ? 'Right-click to let him move' : 'Right-click to make him sit', tone: 'gold' as const },
          ],
        };
  };
  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (useStore.getState().phase !== 'entered') return;
    useStore.getState().setHover(tooltip());
    document.body.style.cursor = 'pointer';
  };
  const out = () => {
    useStore.getState().setHover(null);
    document.body.style.cursor = '';
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6 || useStore.getState().phase !== 'entered' || !root.current) return;
    const s = st.current;
    if (s.mode === 'nap' || s.mode === 'toNap') {
      playAt(PURR_URL, 0.9, 'purr', soundAt(), camera.position);
      root.current.localToWorld(tmpV.set(0, 0.45, 0.25));
      spawn('zed', tmpV);
      return;
    }
    playAt(MEOW_URL, 0.8, 'mrrp', soundAt(), camera.position);
    for (let i = 0; i < 4; i++) {
      root.current.localToWorld(tmpV.set((Math.random() - 0.5) * 0.3, 0.55 + i * 0.05, 0.25));
      spawn('heart', tmpV);
    }
    // stop and sit for a moment to enjoy it
    s.path = [];
    s.mode = 'sit';
    s.timer = 3 + Math.random() * 3;
  };
  // right-click: sit and stay / stand up again (like telling a pet to sit)
  const rightClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    e.nativeEvent.preventDefault();
    if (useStore.getState().phase !== 'entered') return;
    const s = st.current;
    if (s.mode === 'nap' || s.mode === 'toNap') return;
    s.stay = !s.stay;
    s.path = [];
    s.mode = s.stay ? 'sit' : 'idle';
    s.timer = s.stay ? 1e9 : 0.8;
    useStore.getState().setHover(tooltip());
  };

  return (
    <>
      {/* soft square shadow (the island's real shadows are baked once, so moving things use this) */}
      <mesh ref={shadow} rotation-x={-Math.PI / 2} renderOrder={1}>
        <planeGeometry args={[0.34, 0.74]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.22} depthWrite={false} />
      </mesh>
      <group ref={root} onPointerOver={over} onPointerOut={out} onClick={click} onContextMenu={rightClick}>
        <group ref={bodyPivot} position={[0, 0.26, 0]}>
          <mesh geometry={geo.body} material={bodyMats} />
          <group ref={head} position={[0, 0.08, 0.4]}>
            <mesh geometry={geo.head} material={headMats} />
            <mesh geometry={geo.face} material={mats.face} position={[0, 0, 0.111]} />
            <mesh geometry={geo.ear} material={mats.ear} position={[0.07, 0.145, 0.01]} />
            <mesh geometry={geo.ear} material={mats.ear} position={[-0.07, 0.145, 0.01]} />
          </group>
          {/* tail: three segments that curl gently upward */}
          <group ref={tail} position={[0, 0.05, -0.31]}>
            <mesh geometry={geo.tail} material={mats.coat} position={[0, 0, -0.065]} />
            <group position={[0, 0, -0.13]} rotation-x={0.25}>
              <mesh geometry={geo.tail} material={mats.coat} position={[0, 0, -0.065]} />
              <group position={[0, 0, -0.13]} rotation-x={0.3}>
                <mesh geometry={geo.tail} material={mats.coat} position={[0, 0, -0.065]} />
              </group>
            </group>
          </group>
        </group>
        {legPos.map((p, i) => (
          <group key={i} ref={(g) => (legs.current[i] = g)} position={[p[0], 0.16, p[2]]}>
            <mesh geometry={geo.leg} material={mats.coat} position={[0, -0.08, 0]} />
          </group>
        ))}
      </group>
      <primitive object={sprites.group} />
    </>
  );
}
