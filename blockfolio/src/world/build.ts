import type * as THREE from 'three';
import { generateWorld, meshPlants, meshWorld, type World } from './voxels';
import type { TexName } from '../lib/textures';

export interface Built {
  world: World;
  blocks: Map<TexName, THREE.BufferGeometry>;
  plants: Map<TexName, THREE.BufferGeometry>;
}
let built: Built | null = null;

/** Generates + meshes the island once (during the loading screen). */
export function buildIsland(): Built {
  if (!built) {
    const world = generateWorld();
    built = { world, blocks: meshWorld(world), plants: meshPlants(world) };
  }
  return built;
}
