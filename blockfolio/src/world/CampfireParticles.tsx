/**
 * Campfire smoke + sparks drawn with flat, camera-facing pixel sprites, like the game's particles.
 *  - smoke:  textures/particle/big_smoke_0 … big_smoke_11.png (a random one per puff), rising slowly
 *  - sparks: textures/particle/lava.png, popping up and falling back down
 * If those files aren't in public/textures/particle/, built-in pixel sprites are used instead.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { rng } from '../lib/textures';
import { nightState } from '../lib/nightCycle';
import { weatherState } from '../lib/weather';

const SMOKE_FRAMES = 12;
const MAX_SMOKE = 80;
const MAX_SPARKS = 60;
const PACK = `${import.meta.env.BASE_URL}textures/particle/`;

/* ---------- sprite atlases (frames side by side) ---------- */

function makeAtlas(frames: number, size: number) {
  const c = document.createElement('canvas');
  c.width = frames * size;
  c.height = size;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return { canvas: c, tex: t };
}

/** Built-in fallback: fuzzy grey pixel puffs that shrink frame by frame. */
function paintFallbackSmoke(c: HTMLCanvasElement) {
  const ctx = c.getContext('2d')!;
  const r = rng(808);
  for (let f = 0; f < SMOKE_FRAMES; f++) {
    const rad = 7.5 - f * 0.45;
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x - 7.5, y - 7.5) + (r() - 0.5) * 1.6;
        if (d > rad) continue;
        const g = 105 + Math.floor(r() * 40);
        ctx.fillStyle = `rgb(${g + 6},${g},${g - 6})`;
        ctx.fillRect(f * 16 + x, y, 1, 1);
      }
  }
}
function paintFallbackSpark(c: HTMLCanvasElement) {
  const ctx = c.getContext('2d')!;
  const rows = ['..oooo..', '.oYYYYo.', 'oYWWWWYo', 'oYWWWWYo', 'oYWWWWYo', 'oYWWWWYo', '.oYYYYo.', '..oooo..'];
  const key: Record<string, string> = { o: '#e2560c', Y: '#ffb52e', W: '#fff4c4' };
  rows.forEach((row, y) => [...row].forEach((ch, x) => key[ch] && ((ctx.fillStyle = key[ch]), ctx.fillRect(x, y, 1, 1))));
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement | null>((res) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = src;
  });

/* ---------- shader: textured square points sized in world units ---------- */

function spriteMaterial(map: THREE.Texture, frames: number, additive: boolean) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { map: { value: map }, frames: { value: frames }, scale: { value: 500 }, tint: { value: 1 } },
    vertexShader: `
      attribute float aSize; attribute float aFrame; attribute float aAlpha;
      uniform float scale; varying float vFrame; varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * scale / max(0.1, -mv.z);
        vFrame = aFrame; vAlpha = aAlpha;
      }`,
    fragmentShader: `
      uniform sampler2D map; uniform float frames; uniform float tint;
      varying float vFrame; varying float vAlpha;
      void main() {
        vec2 uv = vec2((vFrame + gl_PointCoord.x) / frames, 1.0 - gl_PointCoord.y);
        vec4 c = texture2D(map, uv);
        if (c.a < 0.1 || vAlpha <= 0.0) discard;
        gl_FragColor = vec4(c.rgb * tint, c.a * vAlpha);
        #include <colorspace_fragment>
      }`,
  });
}

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; frame: number }

class SpritePool {
  ps: (P | null)[];
  geo = new THREE.BufferGeometry();
  pos: Float32Array;
  size: Float32Array;
  frame: Float32Array;
  alpha: Float32Array;
  cursor = 0;
  constructor(public max: number) {
    this.ps = Array(max).fill(null);
    this.pos = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.frame = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.geo.setAttribute('aFrame', new THREE.BufferAttribute(this.frame, 1));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), 30);
  }
  spawn(p: P) {
    this.ps[this.cursor] = p;
    this.cursor = (this.cursor + 1) % this.max;
  }
  flush() {
    for (const k of ['position', 'aSize', 'aFrame', 'aAlpha']) (this.geo.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** Shared so the campfire can trigger a burst of sparks when clicked. */
const sparkRequests = { count: 0 };
export function campfireBurst(n = 14) {
  sparkRequests.count += n;
}

/** Renders inside the Campfire group: (0,0,0) is the bottom centre of the campfire block. */
export function CampfireParticles() {
  const { gl, camera } = useThree();
  const smoke = useMemo(() => new SpritePool(MAX_SMOKE), []);
  const sparks = useMemo(() => new SpritePool(MAX_SPARKS), []);
  const smokeAtlas = useMemo(() => makeAtlas(SMOKE_FRAMES, 16), []);
  const sparkAtlas = useMemo(() => makeAtlas(1, 8), []);
  const smokeMat = useMemo(() => spriteMaterial(smokeAtlas.tex, SMOKE_FRAMES, false), [smokeAtlas]);
  const sparkMat = useMemo(() => spriteMaterial(sparkAtlas.tex, 1, false), [sparkAtlas]);
  const clocks = useRef({ smoke: 0, spark: 1 });
  const tmp = useMemo(() => new THREE.Vector2(), []);

  // built-in sprites first, then swap in the pack's particle textures if they exist
  useEffect(() => {
    paintFallbackSmoke(smokeAtlas.canvas);
    paintFallbackSpark(sparkAtlas.canvas);
    smokeAtlas.tex.needsUpdate = sparkAtlas.tex.needsUpdate = true;
    let alive = true;
    (async () => {
      const frames = await Promise.all(Array.from({ length: SMOKE_FRAMES }, (_, i) => loadImage(`${PACK}big_smoke_${i}.png`)));
      if (alive && frames.every(Boolean)) {
        const s = frames[0]!.width;
        smokeAtlas.canvas.width = SMOKE_FRAMES * s;
        smokeAtlas.canvas.height = s;
        const ctx = smokeAtlas.canvas.getContext('2d')!;
        ctx.imageSmoothingEnabled = false;
        frames.forEach((img, i) => ctx.drawImage(img!, 0, 0, s, s, i * s, 0, s, s));
        smokeAtlas.tex.dispose();
        smokeAtlas.tex.needsUpdate = true;
      }
      const lava = await loadImage(`${PACK}lava.png`);
      if (alive && lava) {
        const s = lava.width;
        sparkAtlas.canvas.width = sparkAtlas.canvas.height = s;
        const ctx = sparkAtlas.canvas.getContext('2d')!;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(lava, 0, 0, s, s, 0, 0, s, s);
        sparkAtlas.tex.dispose();
        sparkAtlas.tex.needsUpdate = true;
      }
    })();
    return () => {
      alive = false;
    };
  }, [smokeAtlas, sparkAtlas]);

  const spawnSpark = (strong: boolean) =>
    sparks.spawn({
      x: (Math.random() - 0.5) * 0.4, y: 0.5, z: (Math.random() - 0.5) * 0.4,
      vx: (Math.random() - 0.5) * (strong ? 2.2 : 1.2), vy: (strong ? 3.2 : 2.4) + Math.random() * 1.8, vz: (Math.random() - 0.5) * (strong ? 2.2 : 1.2),
      age: 0, life: 0.8 + Math.random() * 1.2, size: 0.18 + Math.random() * 0.14, frame: 0,
    });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const n = Math.max(0, nightState.value);
    const cam = camera as THREE.PerspectiveCamera;
    // world-units → pixels for gl_PointSize
    const scale = gl.getDrawingBufferSize(tmp).y / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    smokeMat.uniforms.scale.value = sparkMat.uniforms.scale.value = scale;
    smokeMat.uniforms.tint.value = THREE.MathUtils.lerp(1, 0.3, n); // smoke goes dark at night; sparks keep glowing

    // emit: a cosy plume of smoke, and the odd popping spark
    const c = clocks.current;
    c.smoke -= dt;
    if (c.smoke < 0) {
      // a fire being rained out steams a lot; a fully dead one only smokes a little now and then
      const f = weatherState.fire;
      c.smoke = f > 0.95 ? 0.35 + Math.random() * 0.4 : f > 0.05 ? 0.15 + Math.random() * 0.15 : 1.5 + Math.random() * 2.5;
      smoke.spawn({
        x: (Math.random() - 0.5) * 0.4, y: 0.6, z: (Math.random() - 0.5) * 0.4,
        vx: 0.05 + Math.random() * 0.08, vy: 1.1 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.08,
        age: 0, life: 7 + Math.random() * 3, size: 1.0 + Math.random() * 0.6, frame: Math.floor(Math.random() * SMOKE_FRAMES),
      });
    }
    c.spark -= dt * (0.4 + n) * (weatherState.fire > 0.6 ? 1 : 0); // no sparks from a wet fire
    if (c.spark < 0) {
      c.spark = 0.8 + Math.random() * 1.6;
      spawnSpark(false);
    }
    if (weatherState.fire < 0.5) sparkRequests.count = 0;
    while (sparkRequests.count > 0) {
      sparkRequests.count--;
      spawnSpark(true);
    }

    // simulate
    smoke.ps.forEach((p, i) => {
      if (p) {
        p.age += dt;
        if (p.age >= p.life) smoke.ps[i] = p = null;
      }
      if (!p) {
        smoke.alpha[i] = 0;
        return;
      }
      p.vx += dt * 0.02; // gentle breeze
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      smoke.pos.set([p.x, p.y, p.z], i * 3);
      smoke.size[i] = p.size * (1 + p.age * 0.06);
      smoke.frame[i] = p.frame;
      const t = p.age / p.life;
      smoke.alpha[i] = Math.min(1, p.age * 3) * (t > 0.6 ? 1 - (t - 0.6) / 0.4 : 1) * 0.92;
    });
    sparks.ps.forEach((p, i) => {
      if (p) {
        p.age += dt;
        if (p.age >= p.life || p.y < 0.05) sparks.ps[i] = p = null;
      }
      if (!p) {
        sparks.alpha[i] = 0;
        return;
      }
      p.vy -= 6 * dt; // sparks arc up and fall back
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      sparks.pos.set([p.x, p.y, p.z], i * 3);
      sparks.size[i] = p.size * (1 - p.age / p.life * 0.6);
      sparks.frame[i] = 0;
      sparks.alpha[i] = 1;
    });
    smoke.flush();
    sparks.flush();
  });

  return (
    <>
      <points geometry={smoke.geo} material={smokeMat} raycast={() => null} renderOrder={3} />
      <points geometry={sparks.geo} material={sparkMat} raycast={() => null} renderOrder={4} />
    </>
  );
}
