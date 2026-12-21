import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor, AdaptiveEvents } from '@react-three/drei';
import { Environment } from './Environment';
import { Island } from './Island';
import { Panels } from './Panels';
import { Particles } from './Particles';
import { CameraRig } from './CameraRig';
import { Campfire } from './Campfire';
import { Cat } from './Cat';
import { useStore } from '../lib/store';
import { Weather } from './Weather';

/** The island is static, so the shadow map is rendered a few times and then frozen (big GPU win). */
function ShadowFreeze() {
  const { gl } = useThree();
  const frames = useRef(0);
  useFrame(() => {
    frames.current++;
    if (frames.current === 4) {
      gl.shadowMap.autoUpdate = false;
      gl.shadowMap.needsUpdate = true;
    }
  });
  useEffect(() => () => void (gl.shadowMap.autoUpdate = true), [gl]);
  return null;
}

/** Tells the loader when shaders are compiled and the first frame is on screen. */
function FirstFrame({ onReady }: { onReady: () => void }) {
  const done = useRef(false);
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    gl.compile(scene, camera);
  }, [gl, scene, camera]);
  useFrame(() => {
    if (!done.current) {
      done.current = true;
      requestAnimationFrame(onReady);
    }
  });
  return null;
}

export default function Scene({ onReady }: { onReady: () => void }) {
  const lowPower = useStore((s) => s.lowPower);
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 1.75));
  const onContextMenu = (e: React.MouseEvent) => e.preventDefault();

  return (
    <Canvas
      className="scene"
      shadows={{ type: THREE.PCFSoftShadowMap }}
      dpr={dpr}
      flat
      camera={{ fov: 45, near: 0.1, far: 500, position: [34, 26, 40] }}
      gl={{ antialias: true, powerPreference: 'high-performance', alpha: false }}
      onContextMenu={onContextMenu}
      onPointerMissed={() => useStore.getState().setHover(null)}
    >
      <PerformanceMonitor
        onDecline={() => setDpr((d) => Math.max(0.75, d - 0.25))}
        onIncline={() => setDpr((d) => Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 1.75, d + 0.25))}
        flipflops={3}
      />
      <AdaptiveEvents />
      <Environment />
      <Island />
      <Panels />
      <Campfire />
      <Cat />
      <Weather />
      <Particles />
      <CameraRig />
      <ShadowFreeze />
      <FirstFrame onReady={onReady} />
    </Canvas>
  );
}
