import { useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { buildIsland } from './build';
import { getTexture, type TexName } from '../lib/textures';
import { registerNightGlow } from './Environment';

const materials = new Map<string, THREE.Material>();
function blockMaterial(t: TexName): THREE.Material {
  let m = materials.get(t);
  if (m) return m;
  const map = getTexture(t);
  if (t === 'water') {
    m = new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, vertexColors: true });
  } else if (t === 'glowstone') {
    m = registerNightGlow(
      new THREE.MeshLambertMaterial({ map, vertexColors: true, emissive: new THREE.Color('#ffd48a'), emissiveMap: map, emissiveIntensity: 0.85 }),
      0.85,
      1.5,
    );
  } else {
    m = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: t === 'oak_leaves' ? 0.5 : 0 });
  }
  materials.set(t, m);
  return m;
}
function plantMaterial(t: TexName): THREE.Material {
  const k = `plant:${t}`;
  let m = materials.get(k);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ map: getTexture(t), alphaTest: 0.5, side: THREE.DoubleSide });
    materials.set(k, m);
  }
  return m;
}

export function Island() {
  const { blocks, plants } = useMemo(buildIsland, []);
  const water = getTexture('water');

  useFrame((_, dt) => {
    water.offset.x = (water.offset.x + dt * 0.03) % 1;
    water.offset.y = (water.offset.y + dt * 0.05) % 1;
  });

  return (
    <group>
      {[...blocks].map(([t, g]) => (
        <mesh key={t} geometry={g} material={blockMaterial(t)} castShadow={t !== 'water'} receiveShadow />
      ))}
      {[...plants].map(([t, g]) => (
        <mesh key={`p-${t}`} geometry={g} material={plantMaterial(t)} castShadow receiveShadow />
      ))}
    </group>
  );
}
