import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { config, type SectionId } from '../config';
import { useStore, type TooltipInfo, type Vec3 } from '../lib/store';
import { getTexture } from '../lib/textures';
import { audio } from '../lib/audio';
import { iconCanvas, type IconName } from '../lib/icons';
import { FACING } from './layout';
import { registerNightGlow } from './Environment';
import { ViewsSign } from './ViewsSign';
import {
  PPB, drawAbout, drawButtonSign, drawDiscord, drawFrameBack, drawGuestbook, drawLabel, drawSpotify,
} from './panelArt';

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

/** A canvas-backed texture that repaints whenever `deps` change. */
function useBoardTexture(wBlocks: number, hBlocks: number, draw: Draw, deps: unknown[]) {
  const { canvas, tex } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = Math.round(wBlocks * PPB);
    c.height = Math.round(hBlocks * PPB);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    return { canvas: c, tex: t };
  }, [wBlocks, hBlocks]);
  useEffect(() => {
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    draw(ctx, canvas.width, canvas.height);
    tex.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

/** Loads a remote image with CORS so it can be painted into a WebGL texture. */
function useCorsImage(url: string | null) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    setImg(null);
    if (!url) return;
    let alive = true;
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => alive && setImg(i);
    i.onerror = () => alive && setImg(null);
    i.src = url;
    return () => {
      alive = false;
    };
  }, [url]);
  return img;
}

export function openExternal(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const plankSide = () => getTexture('oak_planks');

/* ------------------------------------------------------------------ */
/* Interaction wrapper: hover outline, tooltip, click → focus / action */

interface InteractiveProps {
  section: SectionId;
  size: Vec3;
  tooltip: TooltipInfo | (() => TooltipInfo);
  colors: string[];
  burstAt: Vec3;
  onActivate?: () => void;
  activateDirectly?: boolean;
  children: ReactNode;
}

function Interactive({ section, size, tooltip, colors, burstAt, onActivate, activateDirectly, children }: InteractiveProps) {
  const [hovered, setHovered] = useState(false);
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(size[0] + 0.03, size[1] + 0.03, size[2] + 0.03)), [size]);

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (useStore.getState().phase !== 'entered') return;
    setHovered(true);
    useStore.getState().setHover(typeof tooltip === 'function' ? tooltip() : tooltip);
    document.body.style.cursor = 'pointer';
    audio.tick();
  };
  const out = () => {
    setHovered(false);
    useStore.getState().setHover(null);
    document.body.style.cursor = '';
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6) return; // that was a drag, not a click
    const s = useStore.getState();
    if (s.phase !== 'entered') return;
    s.burst({ at: burstAt, colors, count: 14 });
    if (activateDirectly || s.focus === section) {
      audio.click();
      onActivate?.();
    } else {
      audio.page();
      s.focusOn(section);
    }
  };
  useEffect(() => () => {
    document.body.style.cursor = '';
  }, []);

  return (
    <group onPointerOver={over} onPointerOut={out} onClick={click}>
      {children}
      {hovered && (
        <lineSegments geometry={edges} raycast={() => null}>
          <lineBasicMaterial color="#000000" transparent opacity={0.7} />
        </lineSegments>
      )}
    </group>
  );
}

/** A board: wooden box with a painted front face. */
function Board({ size, tex, depth = 0.09 }: { size: [number, number]; tex: THREE.Texture; depth?: number }) {
  const mats = useMemo(() => {
    const side = new THREE.MeshLambertMaterial({ map: plankSide() });
    // boards glow a little more at night so they stay readable
    const front = registerNightGlow(new THREE.MeshLambertMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.32 }), 0.32, 0.62);
    return [side, side, side, side, front, side];
  }, [tex]);
  return (
    <mesh material={mats} castShadow receiveShadow>
      <boxGeometry args={[size[0], size[1], depth]} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* SOUTH — About sign                                                   */

/**
 * Sign post texture: a 4×14 px strip of the oak planks texture, so the post matches the board
 * and its pixels are the same size as everything else (1 px = 1/16 block).
 */
function useSignPostTexture() {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 14;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const planks = getTexture('oak_planks').image as HTMLCanvasElement; // already the pack's planks if present
    const k = planks.width / 16;
    ctx.drawImage(planks, 5 * k, 0, 4 * k, 14 * k, 0, 0, 4, 14);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    return t;
  }, []);
}

function AboutSign() {
  const W = 4, H = 2.4;
  const tex = useBoardTexture(W, H, drawAbout, []);
  const postTex = useSignPostTexture();
  const post = useMemo(() => new THREE.MeshLambertMaterial({ map: postTex }), [postTex]);
  return (
    <group position={[0.5, 0, 7.55]} rotation-y={FACING.south}>
      {/* one post in the middle, like a block-game sign: 4×14 px stick at real pixel size (1 px = 1/16 block) */}
      <mesh position={[0, 1 + 0.875 / 2, -0.085]} material={post} castShadow receiveShadow>
        <boxGeometry args={[0.25, 0.875, 0.25]} />
      </mesh>
      <group position={[0, 2.85, 0]}>
        <Interactive
          section="about"
          size={[W, H, 0.09]}
          colors={['#a8864f', '#6b5232', '#b38f58']}
          burstAt={[0.5, 2.9, 7.8]}
          tooltip={{ title: `About ${config.name}`, lines: [{ text: 'Oak sign', tone: 'gray' }, { text: 'Click to read', tone: 'link' }] }}
          onActivate={() => audio.page()}
        >
          <Board size={[W, H]} tex={tex} />
        </Interactive>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* EAST — Item frames with links                                        */

function ItemFrame({ icon, label, handle, url, z }: { icon: IconName; label: string; handle: string; url: string; z: number }) {
  const back = useBoardTexture(1, 1, drawFrameBack, []);
  const label3d = useBoardTexture(1.8, 0.5, (c, w, h) => drawLabel(c, w, h, label, `@${handle}`), [label, handle]);
  const itemTex = useMemo(() => {
    const t = new THREE.CanvasTexture(iconCanvas(icon, 1));
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    return t;
  }, [icon]);
  const item = useRef<THREE.Mesh>(null);
  return (
    <group position={[8.04, 0, z]} rotation-y={FACING.east}>
      <group position={[0, 2.85, 0]}>
        <Interactive
          section="links"
          size={[1, 1, 0.07]}
          activateDirectly
          colors={icon === 'github' ? ['#1b1f23', '#f5f5f5', '#6e7681'] : ['#d9367a', '#f0653e', '#9b2bab']}
          burstAt={[8.4, 2.85, z]}
          tooltip={{
            title: label,
            lines: [
              { text: `@${handle}`, tone: 'gray' },
              { text: url.replace(/^https:\/\//, ''), tone: 'link' },
              { text: 'Click to open', tone: 'gold' },
            ],
          }}
          onActivate={() => openExternal(url)}
        >
          <Board size={[1, 1]} tex={back} depth={0.07} />
          <mesh ref={item} position={[0, 0, 0.06]} castShadow>
            <planeGeometry args={[0.66, 0.66]} />
            <meshLambertMaterial map={itemTex} alphaTest={0.5} emissive="#ffffff" emissiveMap={itemTex} emissiveIntensity={0.3} />
          </mesh>
        </Interactive>
      </group>
      <group position={[0, 1.75, 0]}>
        <Board size={[1.8, 0.5]} tex={label3d} depth={0.06} />
      </group>
    </group>
  );
}

function LinksWall() {
  const gh = config.socials.github;
  const ig = config.socials.instagram;
  return (
    <>
      <ItemFrame icon="github" label={gh.label} handle={gh.handle} url={gh.url(gh.handle)} z={1.55} />
      <ItemFrame icon="instagram" label={ig.label} handle={ig.handle} url={ig.url(ig.handle)} z={-0.55} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* NORTH — Discord + Spotify                                            */

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

function PresenceWall() {
  const presence = useStore((s) => s.presence);
  const avatar = useCorsImage(presence.avatarUrl);
  const art = useCorsImage(presence.spotify?.artUrl ?? null);
  const now = useNow(!!presence.spotify);
  const W = 3.6, H = 2.05;
  const discordTex = useBoardTexture(W, H, (c, w, h) => drawDiscord(c, w, h, presence, avatar), [presence, avatar]);
  const spotifyTex = useBoardTexture(W, H, (c, w, h) => drawSpotify(c, w, h, presence, art, now), [presence, art, now]);
  const discordUrl = config.discordId ? `https://discord.com/users/${config.discordId}` : null;
  const trackUrl = presence.spotify?.trackId ? `https://open.spotify.com/track/${presence.spotify.trackId}` : null;
  const status = { online: 'Online', idle: 'Idle', dnd: 'Do not disturb', offline: 'Offline' }[presence.status];

  return (
    <group position={[2, 3.15, -8.04]} rotation-y={FACING.north}>
      {/* rotated π: local +x is the viewer's right */}
      <group position={[-1.95, 0, 0]}>
        <Interactive
          section="presence"
          size={[W, H, 0.09]}
          colors={['#3fae3a', '#d7c98c', '#5865f2']}
          burstAt={[3.95, 3.15, -8.4]}
          tooltip={() => ({
            title: 'Discord',
            lines: [
              { text: presence.source === 'demo' ? 'Demo presence (add VITE_DISCORD_ID)' : status, tone: presence.source === 'demo' ? 'gray' : 'green' },
              { text: 'Live via Lanyard', tone: 'gray' },
              ...(discordUrl ? [{ text: 'Click to open profile', tone: 'gold' as const }] : []),
            ],
          })}
          onActivate={() => discordUrl && openExternal(discordUrl)}
        >
          <Board size={[W, H]} tex={discordTex} />
        </Interactive>
      </group>
      <group position={[1.95, 0, 0]}>
        <Interactive
          section="presence"
          size={[W, H, 0.09]}
          colors={['#7fd630', '#1db954', '#d7c98c']}
          burstAt={[0.05, 3.15, -8.4]}
          tooltip={() => ({
            title: presence.spotify ? presence.spotify.song : 'Spotify',
            lines: presence.spotify
              ? [
                  { text: presence.spotify.artist, tone: 'gray' },
                  { text: presence.spotify.album, tone: 'gray' },
                  ...(trackUrl ? [{ text: 'Click to open track', tone: 'gold' as const }] : []),
                ]
              : [{ text: 'Nothing playing right now', tone: 'gray' }],
          })}
          onActivate={() => trackUrl && openExternal(trackUrl)}
        >
          <Board size={[W, H]} tex={spotifyTex} />
        </Interactive>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* WEST — Guestbook                                                     */

function GuestbookBoard() {
  const entries = useStore((s) => s.entries);
  const mode = useStore((s) => s.guestbookMode);
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setMinute((m) => m + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  const W = 4.6, H = 2.7;
  const tex = useBoardTexture(W, H, (c, w, h) => drawGuestbook(c, w, h, entries, mode), [entries, mode, minute]);
  const btn = useBoardTexture(2.4, 0.5, (c, w, h) => drawButtonSign(c, w, h, 'Sign the guestbook'), []);
  const openGui = () => useStore.getState().openGui('guestbook');
  return (
    <group position={[-8.04, 0, 0.5]} rotation-y={FACING.west}>
      <group position={[0, 3.1, 0]}>
        <Interactive
          section="guestbook"
          size={[W, H, 0.09]}
          colors={['#a8864f', '#6b5232', '#e8c35a']}
          burstAt={[-8.4, 3.1, 0.5]}
          tooltip={{ title: 'Guestbook', lines: [{ text: `${entries.length} note${entries.length === 1 ? '' : 's'}`, tone: 'gray' }, { text: 'Click to read & sign', tone: 'gold' }] }}
          onActivate={openGui}
        >
          <Board size={[W, H]} tex={tex} />
        </Interactive>
      </group>
      <group position={[0, 1.4, 0]}>
        <Interactive
          section="guestbook"
          size={[2.4, 0.5, 0.08]}
          activateDirectly
          colors={['#e8c35a', '#a8864f']}
          burstAt={[-8.4, 1.4, 0.5]}
          tooltip={{ title: 'Book and Quill', lines: [{ text: 'Leave a note', tone: 'gray' }, { text: 'Click to write', tone: 'gold' }] }}
          onActivate={() => {
            useStore.getState().focusOn('guestbook');
            openGui();
          }}
        >
          <Board size={[2.4, 0.5]} tex={btn} depth={0.08} />
                  </Interactive>
      </group>
            <group position={[2.2, 1.4, 0]}>
        <ViewsSign />
      </group>
    </group>
  );
}

export function Panels() {
  return (
    <>
      <AboutSign />
      <LinksWall />
      <PresenceWall />
      <GuestbookBoard />
    </>
  );
}
