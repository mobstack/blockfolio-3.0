/**
 * Voxel island generation + a face-culling mesher with per-vertex ambient occlusion
 * (the classic "smooth lighting" look). Output: one BufferGeometry per texture,
 * so the whole island renders in ~14 draw calls.
 */
import * as THREE from 'three';
import { rng, type TexName } from '../lib/textures';

export const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, PLANKS: 4, LOG: 5, LEAVES: 6, COBBLE: 7,
  BRICKS: 8, PATH: 9, GLOW: 10, WATER: 11, SAND: 12,
} as const;
type Block = (typeof B)[keyof typeof B];

const SX = 34, SY = 32, SZ = 34;
const OX = 17, OY = 18, OZ = 17;

export class World {
  data = new Uint8Array(SX * SY * SZ);
  plants: { x: number; z: number; tex: TexName }[] = [];

  private idx(x: number, y: number, z: number) {
    const ix = x + OX, iy = y + OY, iz = z + OZ;
    if (ix < 0 || iy < 0 || iz < 0 || ix >= SX || iy >= SY || iz >= SZ) return -1;
    return (iy * SZ + iz) * SX + ix;
  }
  get(x: number, y: number, z: number): Block {
    const i = this.idx(x, y, z);
    return (i < 0 ? 0 : this.data[i]) as Block;
  }
  set(x: number, y: number, z: number, b: Block) {
    const i = this.idx(x, y, z);
    if (i >= 0) this.data[i] = b;
  }
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b: Block) {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++)
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
        for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) this.set(x, y, z, b);
  }
  *cells() {
    for (let y = -OY; y < SY - OY; y++)
      for (let z = -OZ; z < SZ - OZ; z++)
        for (let x = -OX; x < SX - OX; x++) {
          const b = this.get(x, y, z);
          if (b) yield [x, y, z, b] as const;
        }
  }
}

export function islandRadius(theta: number) {
  return 12.4 + 1.0 * Math.sin(3 * theta + 0.7) + 0.7 * Math.sin(5 * theta + 2.1) + 0.35 * Math.sin(8 * theta + 1.3);
}

export function generateWorld(): World {
  const w = new World();
  const r = rng(1337);

  // --- floating island body
  for (let x = -16; x <= 16; x++)
    for (let z = -16; z <= 16; z++) {
      const cx = x + 0.5, cz = z + 0.5;
      const d = Math.hypot(cx, cz);
      const rad = islandRadius(Math.atan2(cz, cx));
      if (d >= rad) continue;
      const edge = 1 - d / rad;
      w.set(x, 0, z, B.GRASS);
      w.set(x, -1, z, B.DIRT);
      if (edge > 0.05 || r() < 0.6) w.set(x, -2, z, r() < 0.15 && edge < 0.2 ? B.STONE : B.DIRT);
      const depth = 2 + Math.floor(Math.pow(edge, 0.75) * 12 + r() * 2.2);
      for (let y = -3; y >= -depth; y--) w.set(x, y, z, y === -3 && r() < 0.25 ? B.DIRT : r() < 0.06 ? B.COBBLE : B.STONE);
    }

  // --- paths (center plaza + one to each side)
  const path = (x: number, z: number) => {
    if (w.get(x, 0, z) === B.GRASS) w.set(x, 0, z, B.PATH);
  };
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) if (Math.abs(x) + Math.abs(z) < 2 || r() < 0.5) path(x, z);
  for (let z = 1; z <= 6; z++) { path(0, z); if (r() < 0.35) path(z % 2 ? 1 : -1, z); }
  for (let x = 1; x <= 7; x++) { path(x, 0); if (r() < 0.3) path(x, x % 2 ? 1 : -1); }
  for (let z = -1; z >= -7; z--) { path(1, z); path(2, z); if (r() < 0.25) path(3, z); }
  for (let x = -1; x >= -7; x--) { path(x, 0); if (r() < 0.3) path(x, 1); }

  // --- pond (south-east)
  const pond: [number, number][] = [[3, 3], [4, 3], [5, 3], [3, 4], [4, 4], [5, 4], [6, 4], [4, 5], [5, 5]];
  for (const [x, z] of pond) {
    w.set(x, 0, z, B.WATER);
    w.set(x, -1, z, B.SAND);
  }
  for (const [x, z] of pond)
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
      const b = w.get(x + dx, 0, z + dz);
      if ((b === B.GRASS || b === B.PATH) && r() < 0.75) w.set(x + dx, 0, z + dz, B.SAND);
    }

  // --- EAST: links wall (faces +x)
  w.fill(7, 1, -2, 7, 4, 2, B.PLANKS);
  w.fill(7, 1, -3, 7, 4, -3, B.LOG);
  w.fill(7, 1, 3, 7, 4, 3, B.LOG);
  w.fill(7, 5, -3, 7, 5, 3, B.COBBLE);
  w.set(7, 6, -3, B.GLOW);
  w.set(7, 6, 3, B.GLOW);

  // --- NORTH: presence wall (faces -z)
  w.fill(-2, 1, -8, 5, 1, -8, B.COBBLE);
  w.fill(-2, 2, -8, 5, 5, -8, B.BRICKS);
  w.fill(-3, 1, -8, -3, 5, -8, B.LOG);
  w.fill(6, 1, -8, 6, 5, -8, B.LOG);
  w.fill(-3, 6, -8, 6, 6, -8, B.COBBLE);
  w.set(-3, 7, -8, B.GLOW);
  w.set(6, 7, -8, B.GLOW);

  // --- WEST: guestbook pavilion (board faces -x)
  w.fill(-8, 1, -2, -8, 4, 3, B.PLANKS);
  w.fill(-8, 1, -3, -8, 4, -3, B.LOG);
  w.fill(-8, 1, 4, -8, 4, 4, B.LOG);
  w.fill(-11, 1, -3, -11, 4, -3, B.LOG);
  w.fill(-11, 1, 4, -11, 4, 4, B.LOG);
  w.fill(-11, 5, -3, -8, 5, 4, B.PLANKS);
  w.fill(-12, 5, -4, -12, 5, 5, B.COBBLE);
  w.fill(-11, 5, -4, -7, 5, -4, B.COBBLE);
  w.fill(-11, 5, 5, -7, 5, 5, B.COBBLE);
  w.set(-10, 5, 0, B.GLOW);
  w.set(-10, 5, 1, B.GLOW);
  // make sure pavilion floor is grounded
  for (let x = -12; x <= -7; x++) for (let z = -4; z <= 5; z++) if (!w.get(x, 0, z) && Math.hypot(x + 0.5, z + 0.5) < 13.5) w.set(x, 0, z, B.GRASS);

  // --- lamp post beside the about sign (lights up at night)
  w.fill(-3, 1, 7, -3, 2, 7, B.LOG);
  w.set(-3, 3, 7, B.GLOW);

  // --- trees
  const oak = (tx: number, tz: number, h: number) => {
    for (let y = 1; y <= h; y++) w.set(tx, y, tz, B.LOG);
    const leaf = (x: number, y: number, z: number) => { if (!w.get(x, y, z)) w.set(x, y, z, B.LEAVES); };
    for (const y of [h - 2, h - 1])
      for (let dx = -2; dx <= 2; dx++)
        for (let dz = -2; dz <= 2; dz++) {
          if (Math.abs(dx) === 2 && Math.abs(dz) === 2 && r() < 0.6) continue;
          leaf(tx + dx, y, tz + dz);
        }
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        if (Math.abs(dx) + Math.abs(dz) === 2 && r() < 0.5) continue;
        leaf(tx + dx, h, tz + dz);
      }
    leaf(tx, h + 1, tz); leaf(tx + 1, h + 1, tz); leaf(tx - 1, h + 1, tz); leaf(tx, h + 1, tz + 1); leaf(tx, h + 1, tz - 1);
  };
  oak(-4, -4, 6);
  oak(4, -4, 5);
  oak(-5, 6, 5);
  // bushes
  for (const [x, z] of [[6, 7], [7, 6], [-2, 9], [9, -6], [-9, -7], [-10, 8]] as [number, number][]) {
    if (w.get(x, 0, z) && !w.get(x, 1, z)) {
      w.set(x, 1, z, B.LEAVES);
      if (r() < 0.5 && !w.get(x + 1, 1, z) && w.get(x + 1, 0, z)) w.set(x + 1, 1, z, B.LEAVES);
    }
  }

  // --- plants
  const flowers: TexName[] = ['poppy', 'dandelion', 'cornflower'];
  const reserved = (x: number, z: number) =>
    (x >= -1 && x <= 1 && z >= 6 && z <= 8) || // about sign
    (x >= 8 && x <= 9 && z >= -3 && z <= 3); // in front of frames
  for (let x = -14; x <= 14; x++)
    for (let z = -14; z <= 14; z++) {
      if (w.get(x, 0, z) !== B.GRASS || w.get(x, 1, z) || reserved(x, z)) continue;
      const v = r();
      if (v < 0.07) w.plants.push({ x, z, tex: flowers[Math.floor(r() * 3)] });
      else if (v < 0.22) w.plants.push({ x, z, tex: 'short_grass' });
    }
  return w;
}

/* ---------------- meshing ---------------- */

interface FaceDef { dir: [number, number, number]; corners: { pos: [number, number, number]; uv: [number, number] }[] }
const FACES: FaceDef[] = [
  { dir: [-1, 0, 0], corners: [{ pos: [0, 1, 0], uv: [0, 1] }, { pos: [0, 0, 0], uv: [0, 0] }, { pos: [0, 1, 1], uv: [1, 1] }, { pos: [0, 0, 1], uv: [1, 0] }] },
  { dir: [1, 0, 0], corners: [{ pos: [1, 1, 1], uv: [0, 1] }, { pos: [1, 0, 1], uv: [0, 0] }, { pos: [1, 1, 0], uv: [1, 1] }, { pos: [1, 0, 0], uv: [1, 0] }] },
  { dir: [0, -1, 0], corners: [{ pos: [1, 0, 1], uv: [1, 0] }, { pos: [0, 0, 1], uv: [0, 0] }, { pos: [1, 0, 0], uv: [1, 1] }, { pos: [0, 0, 0], uv: [0, 1] }] },
  { dir: [0, 1, 0], corners: [{ pos: [0, 1, 1], uv: [1, 1] }, { pos: [1, 1, 1], uv: [0, 1] }, { pos: [0, 1, 0], uv: [1, 0] }, { pos: [1, 1, 0], uv: [0, 0] }] },
  { dir: [0, 0, -1], corners: [{ pos: [1, 0, 0], uv: [0, 0] }, { pos: [0, 0, 0], uv: [1, 0] }, { pos: [1, 1, 0], uv: [0, 1] }, { pos: [0, 1, 0], uv: [1, 1] }] },
  { dir: [0, 0, 1], corners: [{ pos: [0, 0, 1], uv: [0, 0] }, { pos: [1, 0, 1], uv: [1, 0] }, { pos: [0, 1, 1], uv: [0, 1] }, { pos: [1, 1, 1], uv: [1, 1] }] },
];

function faceTexture(b: Block, dirY: number): TexName {
  switch (b) {
    case B.GRASS: return dirY > 0 ? 'grass_top' : dirY < 0 ? 'dirt' : 'grass_side';
    case B.PATH: return dirY > 0 ? 'path_top' : dirY < 0 ? 'dirt' : 'path_side';
    case B.LOG: return dirY !== 0 ? 'oak_log_top' : 'oak_log';
    case B.DIRT: return 'dirt';
    case B.STONE: return 'stone';
    case B.PLANKS: return 'oak_planks';
    case B.LEAVES: return 'oak_leaves';
    case B.COBBLE: return 'cobblestone';
    case B.BRICKS: return 'stone_bricks';
    case B.GLOW: return 'glowstone';
    case B.SAND: return 'sand';
    default: return 'stone';
  }
}

const isSolid = (b: Block) => b !== B.AIR && b !== B.WATER;
const hidesFace = (b: Block) => b !== B.AIR && b !== B.WATER && b !== B.LEAVES;
const AO_CURVE = [0.42, 0.62, 0.82, 1.0];

interface Buf { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[] }

export function meshWorld(w: World): Map<TexName, THREE.BufferGeometry> {
  const bufs = new Map<TexName, Buf>();
  const get = (t: TexName) => {
    let b = bufs.get(t);
    if (!b) bufs.set(t, (b = { pos: [], nor: [], uv: [], col: [], idx: [] }));
    return b;
  };

  for (const [x, y, z, b] of w.cells()) {
    if (b === B.WATER) {
      if (w.get(x, y + 1, z) === B.AIR) {
        const buf = get('water');
        const n = buf.pos.length / 3;
        const h = y + 0.875;
        buf.pos.push(x, h, z + 1, x + 1, h, z + 1, x, h, z, x + 1, h, z);
        buf.uv.push(0, 0, 1, 0, 0, 1, 1, 1);
        for (let i = 0; i < 4; i++) { buf.nor.push(0, 1, 0); buf.col.push(1, 1, 1); }
        buf.idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
      }
      continue;
    }
    for (const f of FACES) {
      const [dx, dy, dz] = f.dir;
      const nb = w.get(x + dx, y + dy, z + dz);
      if (hidesFace(nb)) continue;
      const buf = get(faceTexture(b, dy));
      const n = buf.pos.length / 3;
      const axis = dx ? 0 : dy ? 1 : 2;
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      const ao: number[] = [];
      for (const c of f.corners) {
        buf.pos.push(x + c.pos[0], y + c.pos[1], z + c.pos[2]);
        buf.nor.push(dx, dy, dz);
        buf.uv.push(c.uv[0], c.uv[1]);
        // ambient occlusion from the 3 blocks touching this corner on the face's outer layer
        const base = [x + dx, y + dy, z + dz];
        const su = c.pos[u] ? 1 : -1, sv = c.pos[v] ? 1 : -1;
        const p1 = [...base], p2 = [...base], p3 = [...base];
        p1[u] += su; p2[v] += sv; p3[u] += su; p3[v] += sv;
        const s1 = isSolid(w.get(p1[0], p1[1], p1[2])) ? 1 : 0;
        const s2 = isSolid(w.get(p2[0], p2[1], p2[2])) ? 1 : 0;
        const s3 = isSolid(w.get(p3[0], p3[1], p3[2])) ? 1 : 0;
        const a = s1 && s2 ? 0 : 3 - (s1 + s2 + s3);
        ao.push(a);
        const k = AO_CURVE[a] * (b === B.GLOW ? 1.15 : 1);
        buf.col.push(k, k, k);
      }
      // flip the quad diagonal so AO interpolates without the anisotropy artifact
      if (ao[0] + ao[3] > ao[1] + ao[2]) buf.idx.push(n, n + 1, n + 3, n, n + 3, n + 2);
      else buf.idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
    }
  }

  const out = new Map<TexName, THREE.BufferGeometry>();
  for (const [t, b] of bufs) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    g.setIndex(b.idx);
    g.computeBoundingSphere();
    out.set(t, g);
  }
  return out;
}

/** Cross-quad plants merged per texture. */
export function meshPlants(w: World): Map<TexName, THREE.BufferGeometry> {
  const groups = new Map<TexName, { pos: number[]; uv: number[]; nor: number[]; idx: number[] }>();
  const r = rng(99);
  for (const p of w.plants) {
    let g = groups.get(p.tex);
    if (!g) groups.set(p.tex, (g = { pos: [], uv: [], nor: [], idx: [] }));
    const cx = p.x + 0.5 + (r() - 0.5) * 0.3, cz = p.z + 0.5 + (r() - 0.5) * 0.3;
    const s = 0.45, h = p.tex === 'short_grass' ? 0.9 : 1;
    for (const [ax, az] of [[1, 1], [1, -1]]) {
      const n = g.pos.length / 3;
      const ox = (ax * s) / Math.SQRT2 * 1.4, oz = (az * s) / Math.SQRT2 * 1.4;
      g.pos.push(cx - ox, 1, cz - oz, cx + ox, 1, cz + oz, cx - ox, 1 + h, cz - oz, cx + ox, 1 + h, cz + oz);
      g.uv.push(0, 0, 1, 0, 0, 1, 1, 1);
      for (let i = 0; i < 4; i++) g.nor.push(0, 1, 0);
      g.idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
    }
  }
  const out = new Map<TexName, THREE.BufferGeometry>();
  for (const [t, d] of groups) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(d.nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2));
    geo.setIndex(d.idx);
    geo.computeBoundingSphere();
    out.set(t, geo);
  }
  return out;
}

/** Top-down colour map of the island (for the loading screen's chunk view). */
export function topMap(w: World, half = 15): (string | null)[] {
  const col: Record<number, string> = {
    [B.GRASS]: '#6aa84a', [B.PATH]: '#a58552', [B.WATER]: '#3f6fe0', [B.SAND]: '#dbd0a0', [B.LEAVES]: '#3f7d2a',
    [B.LOG]: '#6c5532', [B.PLANKS]: '#a8864f', [B.BRICKS]: '#8a8a8a', [B.COBBLE]: '#7a7a7a', [B.GLOW]: '#f9d48b',
    [B.DIRT]: '#7a553a', [B.STONE]: '#7f7f7f',
  };
  const out: (string | null)[] = [];
  for (let z = -half; z <= half; z++)
    for (let x = -half; x <= half; x++) {
      let c: string | null = null;
      for (let y = 12; y >= -2; y--) {
        const b = w.get(x, y, z);
        if (b) {
          c = col[b] ?? '#777';
          break;
        }
      }
      out.push(c);
    }
  return out;
}
