import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { useStore } from './lib/store';
import { warmTextures, textureDataUrl } from './lib/textures';
import { useLanyard } from './lib/lanyard';
import { useGuestbook } from './lib/guestbook';
import { useNightCycle } from './lib/nightCycle';
import { audio } from './lib/audio';
import { buildIsland } from './world/build';
import { topMap } from './world/voxels';
import { LoadingScreen } from './ui/LoadingScreen';
import { Hud } from './ui/Hud';
import { SimpleView } from './ui/SimpleView';

const Scene = lazy(() => import('./world/Scene'));

const hasWebGL = (() => {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
})();

const nextFrame = () => new Promise((r) => setTimeout(r, 16));

export default function App() {
  useLanyard();
  useGuestbook();
  useNightCycle();
  const night = useStore((s) => s.night);
  useEffect(() => audio.setNight(night), [night]);

  const phase = useStore((s) => s.phase);
  const progress = useStore((s) => s.progress);
  const label = useStore((s) => s.progressLabel);
  const simpleView = useStore((s) => s.simpleView);
  const [map, setMap] = useState<(string | null)[] | null>(null);
  const [mountScene, setMountScene] = useState(false);
  const [bg, setBg] = useState('');
  const [loaderGone, setLoaderGone] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const s = useStore.getState();
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    const coarse = matchMedia('(pointer: coarse)').matches;
    s.setLowPower(small && coarse);
    if (!hasWebGL) s.setSimpleView(true);

    const started = performance.now();
    (async () => {
      s.setProgress(0.03, 'Loading font');
      try {
        // wait for the Minecraft font (and the pixel font that covers č, š, ž, ľ…) before painting signs
        await Promise.race([
          document.fonts.load('20px "Minecraft"').then(() => document.fonts.load('20px "Pixelify Sans"', 'čšžľťďňýáéí')),
          new Promise((r) => setTimeout(r, 2500)),
        ]);
      } catch {
        /* fall back to the monospace stack */
      }
      s.setProgress(0.1, 'Painting textures');
      await warmTextures((p) => s.setProgress(0.1 + p * 0.3));
      setBg(textureDataUrl('dirt', 4, 0.55));
      s.setProgress(0.45, 'Generating terrain');
      await nextFrame();
      const built = buildIsland();
      setMap(topMap(built.world));
      s.setProgress(0.7, 'Building terrain');
      await nextFrame();
      if (hasWebGL) setMountScene(true);
      else finish(started);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = useCallback((started = 0) => {
    const s = useStore.getState();
    s.setProgress(0.92, 'Spawning');
    const wait = Math.max(0, 1500 - (performance.now() - started));
    setTimeout(() => {
      s.setProgress(1, 'Ready');
      s.setPhase('ready');
    }, wait);
  }, []);

  const onSceneReady = useCallback(() => finish(), [finish]);

  const enter = useCallback(() => {
    const s = useStore.getState();
    if (s.phase !== 'ready') return;
    audio.unlock();
    audio.setMuted(s.muted);
    audio.page();
    setLeaving(true);
    s.setPhase('entered');
    setTimeout(() => setLoaderGone(true), 800);
  }, []);

  return (
    <>
      {mountScene && (
        <Suspense fallback={null}>
          <Scene onReady={onSceneReady} />
        </Suspense>
      )}
      {phase === 'entered' && hasWebGL && <Hud />}
      <AnimatePresence>{(simpleView || (!hasWebGL && phase === 'entered')) && <SimpleView key="simple" bg={bg} canClose={hasWebGL} />}</AnimatePresence>
      {!loaderGone && (
        <LoadingScreen progress={progress} label={label} ready={phase !== 'loading'} map={map} bg={bg} onEnter={enter} leaving={leaving} />
      )}
    </>
  );
}