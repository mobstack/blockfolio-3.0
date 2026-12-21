import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { getTexture, rng } from '../lib/textures';
import { useStore, type Vec3 } from '../lib/store';
import { nightState } from '../lib/nightCycle';
import { audio } from '../lib/audio';
import { weatherState, fireIsOut } from '../lib/weather';
import { CampfireParticles, campfireBurst } from './CampfireParticles';

/** Centre of the plaza. */
export const CAMPFIRE: Vec3 = [0.5, 1, 0.5];

/** Procedural animated flame strip (8 frames, 16×16 each) — classic "doom fire" spread. */
function proceduralFire(): { canvas: HTMLCanvasElement; frames: number } {
  const W = 16, H = 18, FRAMES = 8;
  const r = rng(2024);
  const heat = new Float32Array(W * H);
  const step = () => {
    for (let x = 0; x < W; x++) heat[(H - 1) * W + x] = x > 2 && x < 13 ? 1 : 0.4;
    for (let y = 0; y < H - 1; y++)
      for (let x = 0; x < W; x++) {
        const src = (y + 1) * W + x;
        const dx = Math.round(r() * 2 - 1);
        const nx = Math.min(W - 1, Math.max(0, x + dx));
        heat[y * W + nx] = Math.max(0, heat[src] - r() * 0.16 - (Math.abs(x - 7.5) > 5 ? 0.12 : 0));
      }
  };
  for (let i = 0; i < 40; i++) step();
  const c = document.createElement('canvas');
  c.width = W;
  c.height = 16 * FRAMES;
  const ctx = c.getContext('2d')!;
  const pal = ['#7a1e05', '#c2380b', '#ef6a10', '#f9a21b', '#ffd34d', '#fff2a8'];
  for (let f = 0; f < FRAMES; f++) {
    step();
    step();
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < W; x++) {
        const h = heat[(y + 2) * W + x];
        if (h < 0.18) continue;
        ctx.fillStyle = pal[Math.min(pal.length - 1, Math.floor(((h - 0.18) / 0.82) * pal.length))];
        ctx.fillRect(x, f * 16 + y, 1, 1);
      }
  }
  return { canvas: c, frames: FRAMES };
}

/** Uses the texture pack's campfire_fire.png strip if it's in public/textures, otherwise the procedural one. */
function useFireTexture() {
  const [tex, setTex] = useState<{ t: THREE.Texture; frames: number }>(() => {
    const p = proceduralFire();
    return { t: new THREE.CanvasTexture(p.canvas), frames: p.frames };
  });
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const t = new THREE.Texture(img);
      t.needsUpdate = true;
      setTex({ t, frames: Math.max(1, Math.round(img.height / img.width)) });
    };
    img.src = `${import.meta.env.BASE_URL}textures/campfire_fire.png`;
  }, []);
  useMemo(() => {
    const { t, frames } = tex;
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 1 / frames);
  }, [tex]);
  return tex;
}

/** Scales box UVs to block units so 16×16 textures keep their pixel size on thin boxes. */
function blockUVs(geo: THREE.BoxGeometry, sx: number, sy: number, sz: number) {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z (4 verts each)
  const dims: [number, number][] = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++)
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
    }
  uv.needsUpdate = true;
  return geo;
}

// block-game campfire layout, in 1/16ths of a block: [from, to]
const LOGS: [Vec3, Vec3][] = [
  [[1, 0, 0], [5, 4, 16]],
  [[11, 0, 0], [15, 4, 16]],
  [[0, 3, 11], [16, 7, 15]],
  [[0, 3, 1], [16, 7, 5]],
];

export function Campfire() {
  const fire = useFireTexture();
  const light = useRef<THREE.PointLight>(null);
  const flames = useRef<THREE.Mesh[]>([]);
  const ash = useRef<THREE.MeshLambertMaterial>(null);
  const frame = useRef(0);
  const acc = useRef(0);

  const { logGeos, logMat } = useMemo(() => {
    const side = getTexture('oak_log');
    const mat = new THREE.MeshLambertMaterial({ map: side, emissive: '#ff7a1a', emissiveIntensity: 0.12 });
    const geos = LOGS.map(([a, b]) => {
      const s: Vec3 = [(b[0] - a[0]) / 16, (b[1] - a[1]) / 16, (b[2] - a[2]) / 16];
      const g = blockUVs(new THREE.BoxGeometry(...s), ...s);
      g.translate((a[0] + b[0]) / 32 - 0.5, (a[1] + b[1]) / 32, (a[2] + b[2]) / 32 - 0.5);
      return g;
    });
    return { logGeos: geos, logMat: mat };
  }, []);

  useFrame((state, dt) => {
    // animate flame frames (~10 fps, like the game's 2-tick frametime)
    acc.current += dt;
    if (acc.current > 0.1) {
      acc.current = 0;
      frame.current = (frame.current + 1) % fire.frames;
      fire.t.offset.y = 1 - (frame.current + 1) / fire.frames;
    }
    const n = Math.max(0, nightState.value);
    const t = state.clock.elapsedTime;
    const flicker = 0.82 + Math.sin(t * 11.3) * 0.07 + Math.sin(t * 17.9 + 1.3) * 0.06 + Math.sin(t * 5.1) * 0.05;
    // rain slowly puts the fire out; when it stops, it slowly comes back
    const want = fireIsOut() ? 0 : 1;
    weatherState.fire += THREE.MathUtils.clamp(want - weatherState.fire, -dt * 0.25, dt * 0.12);
    const f = weatherState.fire;
    // flames shrink down into the logs, then disappear
    for (const m of flames.current) {
      if (!m) continue;
      m.visible = f > 0.03;
      m.scale.set(1, Math.max(0.05, f), 1);
      m.position.y = 0.06 + 0.5 * Math.max(0.05, f);
    }
    if (light.current) light.current.intensity = THREE.MathUtils.lerp(3, 26, n) * flicker * f;
    logMat.emissiveIntensity = THREE.MathUtils.lerp(0.1, 0.35, n) * flicker * f;
    if (ash.current) ash.current.emissiveIntensity = 0.55 * f;
  });

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (useStore.getState().phase !== 'entered') return;
    useStore.getState().setHover(
      weatherState.fire < 0.5
        ? { title: 'Campfire', lines: [{ text: 'Soaked by the rain', tone: 'gray' }, { text: '', tone: 'gold' }] }
        : { title: 'Campfire', lines: [{ text: 'Warm and crackling', tone: 'gray' }, { text: 'Click to stoke it', tone: 'gold' }] },
    );
    document.body.style.cursor = 'pointer';
  };
  const out = () => {
    useStore.getState().setHover(null);
    document.body.style.cursor = '';
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6 || useStore.getState().phase !== 'entered') return;
    if (weatherState.fire < 0.5) return; // a wet fire can't be stoked
    campfireBurst(14); // pack's lava-spark sprites pop out of the fire
    audio.crackle(true);
  };

  return (
    <group position={CAMPFIRE} onPointerOver={over} onPointerOut={out} onClick={click}>
      {logGeos.map((g, i) => (
        <mesh key={i} geometry={g} material={logMat} castShadow receiveShadow />
      ))}
      {/* glowing ash bed */}
      <mesh position={[0, 0.03, 0]} receiveShadow>
        <boxGeometry args={[0.375, 0.0625, 1]} />
        <meshLambertMaterial ref={ash} color="#3a2a1e" emissive="#ff5a00" emissiveIntensity={0.55} />
      </mesh>
      {/* crossed flame quads */}
      {[Math.PI / 4, -Math.PI / 4].map((r, i) => (
        <mesh key={r} ref={(m) => void (m && (flames.current[i] = m))} position={[0, 0.56, 0]} rotation-y={r}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={fire.t} transparent alphaTest={0.1} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
      <pointLight ref={light} position={[0, 0.8, 0]} color="#ff9a3c" intensity={3} distance={11} decay={2} />
      <CampfireParticles />
    </group>
  );
}
