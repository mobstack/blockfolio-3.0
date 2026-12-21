/**
 * Rain and snow as individual falling drops / flakes, spread over the whole sky around the camera
 * (not just a zone around the island). Each drop / flake is cut out of your texture pack's
 * rain.png / snow.png (public/textures), so they look like the game's. They land on the island's
 * blocks (roofs, trees, walls) and fall past its edge into the sky below.
 *
 * Amount: change RAIN_COUNT / SNOW_COUNT below.
 * The weather itself comes from lib/weather.ts (live Bratislava weather).
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { buildIsland } from './build';
import { useStore } from '../lib/store';
import { nightState } from '../lib/nightCycle';
import { useWeather, weatherState } from '../lib/weather';

const TEX = `${import.meta.env.BASE_URL}textures/`;
export const RAIN_COUNT = 3200; // drops in the air at full strength
export const SNOW_COUNT = 2600; // flakes in the air at full strength
const FIELD = 72; // width/depth of the weather area, placed in front of the camera (blocks)
const TOP = 30; // where drops start
const BOTTOM = -24; // where drops end if they miss the island
const MAX_SHAPE = 16; // biggest drop / flake taken from the texture (pixels)

/* ---------- cut single drops / flakes out of the pack texture ---------- */

interface Atlas { tex: THREE.CanvasTexture; canvas: HTMLCanvasElement; frames: number }
let CELL = 16;

function makeAtlas(): Atlas {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 4;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return { tex, canvas, frames: 1 };
}

/** Finds the separate shapes (connected pixels) in the image and packs up to 16 into an atlas. */
function fillAtlas(a: Atlas, img: CanvasImageSource & { width: number; height: number }, kind: 'rain' | 'snow') {
  const w = img.width, h = img.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, w, h).data;
  const seen = new Uint8Array(w * h);
  const shapes: { x0: number; y0: number; x1: number; y1: number }[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (seen[i] || data[i * 4 + 3] < 40) continue;
      // flood fill one shape
      const st = [i];
      seen[i] = 1;
      let x0 = x, y0 = y, x1 = x, y1 = y;
      while (st.length) {
        const j = st.pop()!;
        const jx = j % w, jy = (j / w) | 0;
        x0 = Math.min(x0, jx); x1 = Math.max(x1, jx); y0 = Math.min(y0, jy); y1 = Math.max(y1, jy);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = jx + dx, ny = jy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const k = ny * w + nx;
          if (!seen[k] && data[k * 4 + 3] >= 40) {
            seen[k] = 1;
            st.push(k);
          }
        }
      }
      const sw = x1 - x0 + 1, sh = y1 - y0 + 1;
      const good = kind === 'rain' ? sh >= 4 && sw <= 2 && sh <= MAX_SHAPE : sw <= MAX_SHAPE && sh <= MAX_SHAPE;
      if (good) shapes.push({ x0, y0, x1, y1 });
    }
  // prefer the clearest shapes: longest streaks / biggest flakes
  shapes.sort((p, q) => (q.x1 - q.x0 + 1) * (q.y1 - q.y0 + 1) - (p.x1 - p.x0 + 1) * (p.y1 - p.y0 + 1));
  const pick = shapes.slice(0, 16);
  if (!pick.length) return false;
  // each cell is as big as the biggest shape, so a sprite's size = the drop's / flake's real size
  CELL = Math.max(3, ...pick.map((p) => Math.max(p.x1 - p.x0 + 1, p.y1 - p.y0 + 1)));
  a.canvas.width = pick.length * CELL;
  a.canvas.height = CELL;
  const ag = a.canvas.getContext('2d')!;
  ag.imageSmoothingEnabled = false;
  ag.clearRect(0, 0, a.canvas.width, CELL);
  pick.forEach((sh, i) => {
    const sw = sh.x1 - sh.x0 + 1, shh = sh.y1 - sh.y0 + 1;
    const dx = i * CELL + ((CELL - sw) >> 1), dy = (CELL - shh) >> 1;
    ag.drawImage(c, sh.x0, sh.y0, sw, shh, dx, dy, sw, shh);
    // rain streaks are 1 px wide: double them so they don't vanish when drawn small far away
    if (kind === 'rain') ag.drawImage(c, sh.x0, sh.y0, sw, shh, dx + 1, dy, sw, shh);
  });
  a.frames = pick.length;
  a.tex.dispose();
  a.tex.needsUpdate = true;
  return true;
}

/** Built-in drops / flakes, used only if public/textures/rain.png or snow.png is missing. */
function fallbackAtlas(a: Atlas, kind: 'rain' | 'snow') {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  if (kind === 'rain') {
    g.fillStyle = '#5f86d8';
    for (let i = 0; i < 6; i++) g.fillRect(4 + i * 10, 4 + (i % 3) * 18, 1, 6 + (i % 3) * 3);
  } else {
    g.fillStyle = '#ffffff';
    const plus = (x: number, y: number) => (g.fillRect(x, y + 1, 3, 1), g.fillRect(x + 1, y, 1, 3));
    plus(4, 4); plus(20, 12); g.fillRect(40, 8, 1, 1); g.fillRect(50, 30, 2, 2); plus(10, 40);
  }
  fillAtlas(a, c, kind);
}

function useAtlas(kind: 'rain' | 'snow') {
  const atlas = useMemo(makeAtlas, []);
  useEffect(() => {
    fallbackAtlas(atlas, kind);
    const img = new Image();
    img.onload = () => fillAtlas(atlas, img, kind);
    img.src = `${TEX}${kind}.png`;
  }, [atlas, kind]);
  return atlas;
}

/* ---------- shader: square pixel sprites sized in world units ---------- */

function spriteMaterial(atlas: Atlas, nearFrom: number, nearTo: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      map: { value: atlas.tex }, frames: { value: 1 }, scale: { value: 500 },
      opacity: { value: 0 }, tint: { value: new THREE.Color('#ffffff') }, near: { value: new THREE.Vector2(nearFrom, nearTo) },
    },
    vertexShader: `
      attribute float aSize; attribute float aFrame;
      uniform float scale; uniform vec2 near; varying float vFrame; varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        gl_PointSize = aSize * scale / max(0.1, d);
        // fade very close (so nothing covers the signs) and far away (blends into the haze)
        vFade = smoothstep(near.x, near.y, d) * (1.0 - smoothstep(48.0, 72.0, d));
        vFrame = aFrame;
      }`,
    fragmentShader: `
      uniform sampler2D map; uniform float frames; uniform float opacity; uniform vec3 tint;
      varying float vFrame; varying float vFade;
      void main() {
        vec2 uv = vec2((mod(vFrame, frames) + gl_PointCoord.x) / frames, 1.0 - gl_PointCoord.y);
        vec4 c = texture2D(map, uv);
        if (c.a < 0.1) discard;
        gl_FragColor = vec4(c.rgb * tint, c.a * opacity * vFade);
        #include <colorspace_fragment>
      }`,
  });
}

/* ---------- island height map: drops land on the highest block ---------- */

function heightMap() {
  const { world } = buildIsland();
  const H = new Float32Array(33 * 33).fill(BOTTOM);
  for (let x = -16; x <= 16; x++)
    for (let z = -16; z <= 16; z++)
      for (let y = 12; y >= -18; y--)
        if (world.get(x, y, z)) {
          H[(x + 16) * 33 + (z + 16)] = y + 1;
          break;
        }
  return (x: number, z: number) => {
    const ix = Math.floor(x), iz = Math.floor(z);
    if (ix < -16 || ix > 16 || iz < -16 || iz > 16) return BOTTOM;
    return H[(ix + 16) * 33 + (iz + 16)];
  };
}

interface Field { geo: THREE.BufferGeometry; pos: Float32Array; size: Float32Array; frame: Float32Array; speed: Float32Array; count: number }

function makeField(count: number, sizeMin: number, sizeMax: number): Field {
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const frame = new Float32Array(count);
  const speed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * FIELD;
    pos[i * 3 + 1] = BOTTOM + Math.random() * (TOP - BOTTOM);
    pos[i * 3 + 2] = (Math.random() - 0.5) * FIELD;
    size[i] = sizeMin + Math.random() * (sizeMax - sizeMin);
    frame[i] = Math.floor(Math.random() * 16);
    speed[i] = 0.8 + Math.random() * 0.4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aFrame', new THREE.BufferAttribute(frame, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return { geo, pos, size, frame, speed, count };
}

/* soft rain sound (synthesised), follows the rain strength and the mute button */
let rainAudio: { ctx: AudioContext; gain: GainNode } | null = null;
function rainSound(level: number) {
  if (!rainAudio) {
    if (level <= 0) return;
    try {
      const ctx = new AudioContext();
      const len = ctx.sampleRate * 3;
      const buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.002 ? 3 : 1);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 500;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5000;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(hp).connect(lp).connect(gain).connect(ctx.destination);
      src.start();
      rainAudio = { ctx, gain };
    } catch {
      return;
    }
  }
  rainAudio.gain.gain.setTargetAtTime(level, rainAudio.ctx.currentTime, 0.5);
}

export function Weather() {
  useWeather();
  const { gl, camera } = useThree();
  const ground = useMemo(heightMap, []);
  const rainAtlas = useAtlas('rain');
  const snowAtlas = useAtlas('snow');
  const rain = useMemo(() => ({ field: makeField(RAIN_COUNT, 0.6, 0.95), mat: spriteMaterial(rainAtlas, 5, 10) }), [rainAtlas]);
  const snow = useMemo(() => ({ field: makeField(SNOW_COUNT, 0.17, 0.27), mat: spriteMaterial(snowAtlas, 2.5, 6) }), [snowAtlas]);
  const night = useMemo(() => new THREE.Color('#5a6385'), []);
  const tmp = useMemo(() => new THREE.Vector2(), []);

  useEffect(() => () => void rainAudio?.ctx.close().then(() => (rainAudio = null)), []);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const w = weatherState;
    // switch between rain and snow only once the old one has faded out
    const goal = w.want === w.kind || w.want === 'clear' ? w.target : 0;
    w.value += THREE.MathUtils.clamp(goal - w.value, -dt * 0.15, dt * 0.15);
    if (w.want !== 'clear' && w.want !== w.kind && w.value < 0.02) w.kind = w.want;
    if (w.want === 'clear' && w.value < 0.01) w.value = 0;

    const cam = camera as THREE.PerspectiveCamera;
    const scale = gl.getDrawingBufferSize(tmp).y / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    const tint = new THREE.Color('#ffffff').lerp(night, Math.max(0, nightState.value) * 0.75);
    // centre the weather area a bit in front of the camera, so the drops are where you look
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).setY(0);
    if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
    fwd.normalize().multiplyScalar(FIELD * 0.3);
    const cx = cam.position.x + fwd.x, cz = cam.position.z + fwd.z;
    const t = clock.elapsedTime;

    for (const [kind, p] of [['rain', rain], ['snow', snow]] as const) {
      const on = w.kind === kind && w.value > 0.01;
      const atlas = kind === 'rain' ? rainAtlas : snowAtlas;
      p.mat.uniforms.map.value = atlas.tex;
      p.mat.uniforms.frames.value = atlas.frames;
      p.mat.uniforms.scale.value = scale;
      p.mat.uniforms.opacity.value = on ? Math.min(1, w.value * (kind === 'rain' ? 0.9 : 1)) : 0;
      (p.mat.uniforms.tint.value as THREE.Color).copy(tint);
      // how many are in the air follows the strength (light drizzle → just a few drops)
      const active = on ? Math.round(p.field.count * Math.min(1, 0.25 + w.value * 0.75)) : 0;
      p.field.geo.setDrawRange(0, active);
      if (!active) continue;

      const f = p.field;
      const fall = kind === 'rain' ? 16 : 1.4; // blocks per second
      for (let i = 0; i < active; i++) {
        let x = f.pos[i * 3], y = f.pos[i * 3 + 1], z = f.pos[i * 3 + 2];
        y -= fall * f.speed[i] * dt;
        if (kind === 'snow') {
          x += Math.sin(t * 0.8 + i) * 0.25 * dt;
          z += Math.cos(t * 0.6 + i * 1.7) * 0.2 * dt;
        }
        // keep the field centred on the camera: wrap around at its edges (so it's everywhere)
        if (x - cx > FIELD / 2) x -= FIELD;
        else if (x - cx < -FIELD / 2) x += FIELD;
        if (z - cz > FIELD / 2) z -= FIELD;
        else if (z - cz < -FIELD / 2) z += FIELD;
        // landed on the island (or fell past it) → start again at the top somewhere else
        if (y < ground(x, z)) {
          y += TOP - BOTTOM;
          x = cx + (Math.random() - 0.5) * FIELD;
          z = cz + (Math.random() - 0.5) * FIELD;
        }
        f.pos[i * 3] = x;
        f.pos[i * 3 + 1] = y;
        f.pos[i * 3 + 2] = z;
      }
      (f.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }

    const muted = useStore.getState().muted;
    const entered = useStore.getState().phase === 'entered';
    rainSound(entered && !muted && w.kind === 'rain' && w.value > 0.01 ? w.value * 0.09 : 0);
  });

  return (
    <>
      <points geometry={rain.field.geo} material={rain.mat} frustumCulled={false} renderOrder={5} raycast={() => null} />
      <points geometry={snow.field.geo} material={snow.mat} frustumCulled={false} renderOrder={5} raycast={() => null} />
    </>
  );
}
