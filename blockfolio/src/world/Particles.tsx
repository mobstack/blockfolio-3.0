import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useStore } from '../lib/store';
import { CAMPFIRE } from './Campfire';
import { nightState } from '../lib/nightCycle';

const MAX = 420;

type Kind = 'burst' | 'spark' | 'smoke' | 'leaf';
interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; size: number; spin: number; kind: Kind }

/** A pool of cube particles drawn with one InstancedMesh. */
class Pool {
  mesh: THREE.InstancedMesh;
  ps: (P | null)[] = Array(MAX).fill(null);
  cursor = 0;
  private col = new THREE.Color();
  constructor(material: THREE.Material) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, MAX);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, this.col.set('#ffffff'));
    }
    this.mesh.frustumCulled = false;
  }
  spawn(p: P, color: string) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX;
    this.ps[i] = p;
    this.mesh.setColorAt(i, this.col.set(color));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** Block-break style cube particles, falling leaves, and campfire smoke + glowing embers. */
export function Particles() {
  // lit particles (bursts, leaves, smoke) react to day/night; embers glow on their own
  const lit = useMemo(() => new Pool(new THREE.MeshLambertMaterial({ emissive: '#ffffff', emissiveIntensity: 0.15 })), []);
  const glow = useMemo(() => new Pool(new THREE.MeshBasicMaterial({ toneMapped: false })), []);
  const clocks = useRef({ leaf: 0, smoke: 0, ember: 0 });
  const tmp = useMemo(() => new THREE.Object3D(), []);

  const spawn = (p: P, color: string) => (p.kind === 'spark' ? glow : lit).spawn(p, color);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const c = clocks.current;

    for (const b of useStore.getState().consumeBursts()) {
      for (let k = 0; k < b.count; k++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 1.2 + Math.random() * 2.2;
        spawn(
          {
            x: b.at[0] + (Math.random() - 0.5) * 0.4, y: b.at[1] + (Math.random() - 0.5) * 0.4, z: b.at[2] + (Math.random() - 0.5) * 0.4,
            vx: Math.cos(a) * sp * 0.6, vy: (b.up ?? 2.4) + Math.random() * 2, vz: Math.sin(a) * sp * 0.6,
            life: 0.8 + Math.random() * 0.6, size: (b.kind === 'spark' ? 0.035 : 0.06) + Math.random() * 0.05, spin: (Math.random() - 0.5) * 8,
            kind: b.kind ?? 'burst',
          },
          b.colors[k % b.colors.length],
        );
      }
    }

    // a leaf now and then from the trees
    c.leaf -= dt;
    if (c.leaf < 0) {
      c.leaf = 0.6 + Math.random() * 1.4;
      const trees = [[-3.5, 6, -3.5], [4.5, 5, -3.5], [-4.5, 5, 6.5]];
      const t = trees[Math.floor(Math.random() * trees.length)];
      spawn(
        { x: t[0] + (Math.random() - 0.5) * 4, y: t[1], z: t[2] + (Math.random() - 0.5) * 4, vx: 0.3, vy: -0.35, vz: 0.1, life: 6, size: 0.07, spin: 1.5, kind: 'leaf' },
        Math.random() < 0.5 ? '#4b8f35' : '#3f7d2a',
      );
    }

    // campfire smoke
    c.smoke -= dt;
    if (c.smoke < 0) {
      c.smoke = 0.22 + Math.random() * 0.25;
      const g = Math.round((0.45 + Math.random() * 0.2) * 255);
      spawn(
        {
          x: CAMPFIRE[0] + (Math.random() - 0.5) * 0.3, y: CAMPFIRE[1] + 0.75, z: CAMPFIRE[2] + (Math.random() - 0.5) * 0.3,
          vx: 0.08 + Math.random() * 0.1, vy: 0.55 + Math.random() * 0.3, vz: (Math.random() - 0.5) * 0.1,
          life: 3 + Math.random() * 1.5, size: 0.11 + Math.random() * 0.06, spin: 0.6, kind: 'smoke',
        },
        `rgb(${g},${g},${g})`,
      );
    }

    // embers drift up — more of them at night
    c.ember -= dt * (0.3 + Math.max(0, nightState.value));
    if (c.ember < 0) {
      c.ember = 0.35 + Math.random() * 0.6;
      spawn(
        {
          x: CAMPFIRE[0] + (Math.random() - 0.5) * 0.4, y: CAMPFIRE[1] + 0.4, z: CAMPFIRE[2] + (Math.random() - 0.5) * 0.4,
          vx: (Math.random() - 0.5) * 0.4, vy: 1.4 + Math.random() * 0.8, vz: (Math.random() - 0.5) * 0.4,
          life: 1 + Math.random() * 0.8, size: 0.03 + Math.random() * 0.02, spin: 3, kind: 'spark',
        },
        Math.random() < 0.5 ? '#ffb43a' : '#ff7a1a',
      );
    }

    for (const pool of [lit, glow]) {
      const arr = pool.ps;
      for (let i = 0; i < MAX; i++) {
        const p = arr[i];
        if (!p) continue;
        p.life -= dt;
        if (p.life <= 0) {
          arr[i] = null;
          tmp.scale.setScalar(0);
          tmp.updateMatrix();
          pool.mesh.setMatrixAt(i, tmp.matrix);
          continue;
        }
        if (p.kind === 'smoke') {
          p.vx += dt * 0.05;
          p.size += dt * 0.05;
        } else if (p.kind === 'spark') {
          p.vy -= 1.2 * dt;
        } else if (p.kind === 'leaf') {
          p.vx = 0.3 + Math.sin(p.life * 2.1 + i) * 0.35;
          if (p.y < 1.05) {
            p.life = Math.min(p.life, 0.4);
            p.vy = 0;
          }
        } else {
          p.vy -= 9 * dt;
          if (p.y < 1.03 && p.vy < 0) {
            p.vy *= -0.25;
            p.vx *= 0.6;
            p.vz *= 0.6;
          }
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        tmp.position.set(p.x, p.y, p.z);
        tmp.rotation.set(p.life * p.spin, p.life * p.spin * 0.7, 0);
        tmp.scale.setScalar(p.size * Math.min(1, p.life * (p.kind === 'smoke' ? 1 : 3)));
        tmp.updateMatrix();
        pool.mesh.setMatrixAt(i, tmp.matrix);
      }
      pool.mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <>
      <primitive object={lit.mesh} />
      <primitive object={glow.mesh} />
    </>
  );
}
