import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CameraControls } from '@react-three/drei';
import { useStore } from '../lib/store';
import { VIEWS } from './layout';
import type { SectionId } from '../config';

const INTRO_FROM: [number, number, number] = [34, 26, 40];

/** Free camera only: orbit / pan / zoom with damping, plus smooth flights between sections. No player. */
export function CameraRig() {
  const ref = useRef<CameraControls>(null);
  const { camera, size } = useThree();
  const focus = useStore((s) => s.focus);
  const nonce = useStore((s) => s.focusNonce);
  const phase = useStore((s) => s.phase);
  const lastInput = useRef(performance.now());
  const introDone = useRef(false);

  const viewFor = (id: SectionId) => {
    const v = VIEWS[id];
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = size.width / size.height;
    const halfV = THREE.MathUtils.degToRad(cam.fov / 2);
    const fitW = v.width / 2 / (Math.tan(halfV) * aspect);
    // fit the section's width, but never drift so far that text becomes unreadable (portrait phones)
    const dist = Math.min(Math.max(v.dist, fitW * 1.08), v.dist * (id === 'overview' ? 1.45 : 2.5));
    const dir = new THREE.Vector3(...v.dir).normalize();
    const t = new THREE.Vector3(...v.target);
    const p = t.clone().addScaledVector(dir, dist);
    p.y += v.lift * (dist / v.dist);
    return { p, t };
  };

  // one-time controls configuration
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.smoothTime = 0.55;
    c.draggingSmoothTime = 0.16;
    c.azimuthRotateSpeed = 0.55;
    c.polarRotateSpeed = 0.55;
    c.dollySpeed = 0.6;
    c.truckSpeed = 1.2;
    c.minDistance = 2.5;
    c.maxDistance = 46;
    c.minPolarAngle = 0.12;
    c.maxPolarAngle = 1.78;
    c.dollyToCursor = true;
    c.setBoundary(new THREE.Box3(new THREE.Vector3(-14, -6, -14), new THREE.Vector3(14, 10, 14)));
    const { t } = viewFor('overview');
    void c.setLookAt(...INTRO_FROM, t.x, t.y, t.z, false);
    const mark = () => (lastInput.current = performance.now());
    c.addEventListener('controlstart', mark);
    return () => {
      c.removeEventListener('controlstart', mark);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // intro flight on entering the world
  useEffect(() => {
    const c = ref.current;
    if (!c || phase !== 'entered' || introDone.current) return;
    introDone.current = true;
    c.smoothTime = 1.25;
    const { p, t } = viewFor('overview');
    void c.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, true).then(() => {
      if (ref.current) ref.current.smoothTime = 0.55;
    });
    lastInput.current = performance.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // fly to the chosen section
  useEffect(() => {
    const c = ref.current;
    if (!c || !introDone.current || nonce === 0) return;
    c.smoothTime = 0.7;
    const { p, t } = viewFor(focus);
    void c.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, true).then(() => {
      if (ref.current) ref.current.smoothTime = 0.55;
    });
    lastInput.current = performance.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);

  // gentle cinematic drift around the island when idle on the overview
  useFrame((_, dt) => {
    const c = ref.current;
    const s = useStore.getState();
    if (!c || s.phase !== 'entered' || s.gui || s.focus !== 'overview') return;
    if (performance.now() - lastInput.current > 9000) void c.rotate(dt * 0.045, 0, false);
  });

  return <CameraControls ref={ref} makeDefault enabled={phase === 'entered'} />;
}
