import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { rng } from '../lib/textures';
import { useStore } from '../lib/store';
import { nightState } from '../lib/nightCycle';
import { weatherState } from '../lib/weather';

export const SUN_DIR = new THREE.Vector3(0.52, 0.74, 0.42).normalize();
export const MOON_DIR = new THREE.Vector3(-0.42, 0.78, -0.46).normalize();

/* ---------- palette: day → night ---------- */
const C = (h: string) => new THREE.Color(h);
const DAY = { top: C('#79a6ff'), horizon: C('#c9dcff'), below: C('#9fbbea'), hemiSky: C('#cfe0ff'), hemiGround: C('#6b5a43'), sun: C('#ffe8c9'), cloud: C('#e8eefc') };
const NIGHT = { top: C('#070b22'), horizon: C('#1a2348'), below: C('#0d1230'), hemiSky: C('#41508c'), hemiGround: C('#1b1612'), sun: C('#a9bcff'), cloud: C('#3b4468') };
const DUSK_GLOW = C('#f08c5a');
// overcast sky while it rains / snows (day → night)
const OVERCAST_DAY = C('#a7adb7');
const OVERCAST_NIGHT = C('#14171f');

/** Materials whose glow should change with night (boards, glowstone…). */
const nightMats: { mat: THREE.MeshLambertMaterial; day: number; night: number }[] = [];
export function registerNightGlow(mat: THREE.MeshLambertMaterial, day: number, night: number) {
  nightMats.push({ mat, day, night });
  return mat;
}

/** Shared, per-frame colours (read by sky, fog, clouds). */
const live = { top: DAY.top.clone(), horizon: DAY.horizon.clone(), below: DAY.below.clone(), cloud: DAY.cloud.clone() };

/** Eases nightState toward the store target and recolours everything that depends on it. */
function NightDriver() {
  const { scene, gl } = useThree();
  const lastApplied = useRef(-1);
  useFrame((_, dt) => {
    const target = useStore.getState().night;
    if (nightState.value < 0) nightState.value = target; // first frame: no fade
    const d = target - nightState.value;
    nightState.value += Math.sign(d) * Math.min(Math.abs(d), dt * 0.35);
    const n = nightState.value;
    const w = weatherState.kind === 'clear' ? 0 : weatherState.value * (weatherState.kind === 'snow' ? 0.6 : 0.8);
    const key = n + w * 10;
    if (Math.abs(key - lastApplied.current) < 0.002) return;
    lastApplied.current = key;

    const dusk = 1 - Math.abs(2 * n - 1); // peaks at 0.5
    live.top.copy(DAY.top).lerp(NIGHT.top, n);
    live.horizon.copy(DAY.horizon).lerp(NIGHT.horizon, n).lerp(DUSK_GLOW, dusk * 0.45);
    live.below.copy(DAY.below).lerp(NIGHT.below, n);
    live.cloud.copy(DAY.cloud).lerp(NIGHT.cloud, n);
    // grey, overcast sky when it rains or snows
    const grey = OVERCAST_DAY.clone().lerp(OVERCAST_NIGHT, n);
    live.top.lerp(grey, w);
    live.horizon.lerp(grey, w);
    live.below.lerp(grey, w * 0.8);
    live.cloud.lerp(grey, w * 0.6);
    if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(live.horizon);
    if (scene.background instanceof THREE.Color) scene.background.copy(live.horizon);
    for (const m of nightMats) m.mat.emissiveIntensity = THREE.MathUtils.lerp(m.day, m.night, n);
    gl.shadowMap.needsUpdate = true; // light direction / strength changed
  });
  return null;
}

function Sky() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { top: { value: live.top }, horizon: { value: live.horizon }, below: { value: live.below } },
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 below; varying vec3 vDir;
          void main(){ float h = vDir.y; vec3 c = h > 0.0 ? mix(horizon, top, pow(smoothstep(0.0, 0.55, h), 0.8)) : mix(horizon, below, smoothstep(0.0, -0.4, h));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => ref.current?.position.copy(camera.position));
  return (
    <mesh ref={ref} material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[300, 24, 16]} />
    </mesh>
  );
}

/** Square pixel stars, fading in at night. */
function Stars() {
  const ref = useRef<THREE.Points>(null);
  const { geo, mat } = useMemo(() => {
    const r = rng(777);
    const pts: number[] = [];
    for (let i = 0; i < 700; i++) {
      const u = r() * 2 - 1, a = r() * Math.PI * 2;
      const y = Math.abs(u) * 0.95 + 0.05; // upper hemisphere
      const s = Math.sqrt(1 - y * y);
      pts.push(Math.cos(a) * s * 260, y * 260, Math.sin(a) * s * 260);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const m = new THREE.PointsMaterial({ color: '#ffffff', size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    return { geo: g, mat: m };
  }, []);
  useFrame(({ camera, clock }) => {
    if (!ref.current) return;
    ref.current.position.copy(camera.position);
    ref.current.rotation.y = clock.elapsedTime * 0.003;
    const n = Math.max(0, nightState.value);
    mat.opacity = Math.max(0, n - 0.25) / 0.75 * (0.85 + Math.sin(clock.elapsedTime * 1.7) * 0.05);
    ref.current.visible = mat.opacity > 0.01;
  });
  return <points ref={ref} geometry={geo} material={mat} renderOrder={-9} frustumCulled={false} />;
}

/** Original 16×16 pixel moon. */
function moonTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const ctx = c.getContext('2d')!;
  const r = rng(31);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const v = 200 + Math.floor(r() * 30);
      ctx.fillStyle = `rgb(${v},${v},${v + 12})`;
      ctx.fillRect(x, y, 1, 1);
    }
  ctx.fillStyle = '#9ea3b8';
  for (const [x, y, w, h] of [[3, 3, 3, 3], [9, 5, 4, 3], [5, 10, 3, 2], [11, 11, 2, 2], [2, 8, 2, 1]]) ctx.fillRect(x, y, w, h);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function SunAndMoon() {
  const sun = useRef<THREE.Group>(null);
  const moon = useRef<THREE.Group>(null);
  const moonTex = useMemo(moonTexture, []);
  const sunMats = useRef<THREE.MeshBasicMaterial[]>([]);
  const moonMats = useRef<THREE.MeshBasicMaterial[]>([]);
  useFrame(({ camera }) => {
    const n = Math.max(0, nightState.value);
    for (const [g, dir, vis, mats] of [
      [sun.current, SUN_DIR, 1 - n, sunMats.current],
      [moon.current, MOON_DIR, n, moonMats.current],
    ] as const) {
      if (!g) continue;
      g.position.copy(camera.position).addScaledVector(dir, 220);
      g.lookAt(camera.position);
      g.visible = vis > 0.02;
      const clouded = 1 - (weatherState.kind === 'clear' ? 0 : weatherState.value) * 0.9;
      mats.forEach((m, i) => (m.opacity = vis * clouded * (i === 0 ? 0.22 : 1)));
    }
  });
  const reg = (arr: React.MutableRefObject<THREE.MeshBasicMaterial[]>, i: number) => (m: THREE.MeshBasicMaterial | null) => {
    if (m) arr.current[i] = m;
  };
  return (
    <>
      <group ref={sun}>
        <mesh renderOrder={-8}>
          <planeGeometry args={[56, 56]} />
          <meshBasicMaterial ref={reg(sunMats, 0)} color="#fff2c4" transparent opacity={0.22} fog={false} depthWrite={false} />
        </mesh>
        <mesh renderOrder={-7}>
          <planeGeometry args={[20, 20]} />
          <meshBasicMaterial ref={reg(sunMats, 1)} color="#fffbe6" transparent fog={false} depthWrite={false} />
        </mesh>
      </group>
      <group ref={moon}>
        <mesh renderOrder={-8}>
          <planeGeometry args={[40, 40]} />
          <meshBasicMaterial ref={reg(moonMats, 0)} color="#b9c6ff" transparent opacity={0} fog={false} depthWrite={false} />
        </mesh>
        <mesh renderOrder={-7}>
          <planeGeometry args={[16, 16]} />
          <meshBasicMaterial ref={reg(moonMats, 1)} map={moonTex} transparent opacity={0} fog={false} depthWrite={false} />
        </mesh>
      </group>
    </>
  );
}

const CELL = 5;
const GRID = 36;
const CLOUD_H = 1.6;

/**
 * Clouds are meshed like the island: neighbouring cells merge into one solid shape and only the
 * outside faces are kept. A depth pre-pass then makes each cloud read as one piece instead of
 * see-through stacked boxes.
 */
function cloudGeometry(): THREE.BufferGeometry {
  const r = rng(4242);
  const L = 9, lat = Array.from({ length: L * L }, () => r());
  const at = (x: number, y: number) => {
    const fx = (x / GRID) * (L - 1), fy = (y / GRID) * (L - 1);
    const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const g = (a: number, b: number) => lat[Math.min(L - 1, b) * L + Math.min(L - 1, a)];
    const s = (t: number) => t * t * (3 - 2 * t);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(g(ix, iy), g(ix + 1, iy), s(tx)), THREE.MathUtils.lerp(g(ix, iy + 1), g(ix + 1, iy + 1), s(tx)), s(ty));
  };
  const base = new Uint8Array(GRID * GRID);
  for (let x = 0; x < GRID; x++) for (let z = 0; z < GRID; z++) base[z * GRID + x] = at(x, z) + r() * 0.12 > 0.66 ? 1 : 0;
  // two copies side by side so the field can scroll forever; columns wrap seamlessly
  const W = GRID * 2;
  const filled = (x: number, z: number) => x >= 0 && x < W && z >= 0 && z < GRID && base[z * GRID + (x % GRID)] === 1;

  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], shade: number) => {
    const n = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    for (let i = 0; i < 4; i++) col.push(shade, shade, shade);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const y0 = -CLOUD_H / 2, y1 = CLOUD_H / 2;
  for (let x = 0; x < W; x++)
    for (let z = 0; z < GRID; z++) {
      if (!filled(x, z)) continue;
      const x0 = (x - GRID / 2) * CELL - CELL / 2, x1 = x0 + CELL;
      const z0 = (z - GRID / 2) * CELL - CELL / 2, z1 = z0 + CELL;
      // block-game style face shading: bright top, darker sides, darkest underside
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 1.0); // top
      quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0.72); // bottom
      if (!filled(x + 1, z)) quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 0.9);
      if (!filled(x - 1, z)) quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], 0.9);
      if (!filled(x, z + 1)) quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0.82);
      if (!filled(x, z - 1)) quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0.82);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

function Clouds() {
  const ref = useRef<THREE.Group>(null);
  const { geo, depthMat, mat } = useMemo(
    () => ({
      geo: cloudGeometry(),
      // pass 1: write depth only, so pass 2 draws just the nearest surface of each cloud
      depthMat: new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }),
      mat: new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, depthFunc: THREE.LessEqualDepth, side: THREE.DoubleSide }),
    }),
    [],
  );
  useFrame((_, dt) => {
    if (!ref.current) return;
    ref.current.position.x -= dt * 0.7;
    if (ref.current.position.x < -GRID * CELL) ref.current.position.x += GRID * CELL;
    const n = Math.max(0, nightState.value);
    mat.opacity = Math.min(0.97, 0.85 - n * 0.3 + (weatherState.kind === 'clear' ? 0 : weatherState.value) * 0.12);
    mat.color.copy(live.cloud).multiplyScalar(1.08);
  });
  return (
    <group ref={ref} position={[0, 26, 0]}>
      <mesh geometry={geo} material={depthMat} renderOrder={1} frustumCulled={false} />
      <mesh geometry={geo} material={mat} renderOrder={2} frustumCulled={false} />
    </group>
  );
}

/**
 * Warm lights next to glowstone: one light right in front of each glowstone block
 * (block centre + half a block outward), nearly off by day, glowing at night.
 */
const LAMPS: { pos: [number, number, number]; day: number; night: number; dist: number }[] = [
  { pos: [-9.5, 4.4, 1], day: 6, night: 14, dist: 8 }, // guestbook pavilion (two glowstones in the roof)
  { pos: [-2.5, 7.5, -8.6], day: 0, night: 9, dist: 7 }, // presence wall, left glowstone
  { pos: [6.5, 7.5, -8.6], day: 0, night: 9, dist: 7 }, // presence wall, right glowstone
  { pos: [8.6, 6.5, -2.5], day: 0, night: 8, dist: 7 }, // links wall, one glowstone
  { pos: [8.6, 6.5, 3.5], day: 0, night: 8, dist: 7 }, // links wall, other glowstone
  { pos: [-2.5, 3.6, 8.2], day: 0, night: 10, dist: 7 }, // lamp post by the about sign
];

function Lights() {
  const lowPower = useStore((s) => s.lowPower);
  const light = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const amb = useRef<THREE.AmbientLight>(null);
  const lamps = useRef<(THREE.PointLight | null)[]>([]);
  const { scene } = useThree();
  const dir = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    const l = light.current;
    if (!l) return;
    l.target.position.set(0, 0, 0);
    scene.add(l.target);
    return () => void scene.remove(l.target);
  }, [scene]);
  useFrame(() => {
    const n = Math.max(0, nightState.value);
    const l = light.current, h = hemi.current, a = amb.current;
    if (!l || !h || !a) return;
    // sun sets → moon rises: swap direction at mid-dusk, dim through it
    dir.copy(n < 0.5 ? SUN_DIR : MOON_DIR);
    l.position.copy(dir).multiplyScalar(34);
    l.color.copy(DAY.sun).lerp(NIGHT.sun, n);
    l.intensity = n < 0.5 ? THREE.MathUtils.lerp(2.3, 0.2, n * 2) : THREE.MathUtils.lerp(0.2, 0.7, (n - 0.5) * 2);
    const wx = weatherState.kind === 'clear' ? 0 : weatherState.value;
    l.intensity *= 1 - wx * 0.6; // clouds block the direct sun
    h.color.copy(DAY.hemiSky).lerp(NIGHT.hemiSky, n);
    h.groundColor.copy(DAY.hemiGround).lerp(NIGHT.hemiGround, n);
    h.intensity = THREE.MathUtils.lerp(1.35, 0.55, n);
    a.intensity = THREE.MathUtils.lerp(0.25, 0.1, n);
    LAMPS.forEach((p, i) => {
      const pl = lamps.current[i];
      if (pl) pl.intensity = THREE.MathUtils.lerp(p.day, p.night, n);
    });
  });
  const size = lowPower ? 1024 : 2048;
  return (
    <>
      <hemisphereLight ref={hemi} args={['#cfe0ff', '#6b5a43', 1.35]} />
      <ambientLight ref={amb} intensity={0.25} color="#ffe9cc" />
      <directionalLight
        ref={light}
        position={SUN_DIR.clone().multiplyScalar(34).toArray()}
        intensity={2.3}
        color="#ffe8c9"
        castShadow
        shadow-mapSize={[size, size]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.035}
        shadow-camera-left={-19}
        shadow-camera-right={19}
        shadow-camera-top={19}
        shadow-camera-bottom={-19}
        shadow-camera-near={1}
        shadow-camera-far={80}
      />
      {(lowPower ? LAMPS.slice(0, 1) : LAMPS).map((p, i) => (
        <pointLight key={i} ref={(r) => (lamps.current[i] = r)} position={p.pos} intensity={p.day} distance={p.dist} decay={2} color="#ffc97a" />
      ))}
    </>
  );
}

export function Environment() {
  const { scene } = useThree();
  useEffect(() => {
    scene.fog = new THREE.Fog(live.horizon.clone(), 70, 190);
    scene.background = live.horizon.clone();
  }, [scene]);
  return (
    <>
      <NightDriver />
      <Sky />
      <Stars />
      <SunAndMoon />
      <Clouds />
      <Lights />
    </>
  );
}
