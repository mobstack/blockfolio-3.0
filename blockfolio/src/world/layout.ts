import type { SectionId } from '../config';
import type { Vec3 } from '../lib/store';

/** Each side of the island is one section. Panels face outward; the camera orbits to them. */
export interface View {
  target: Vec3;
  dir: Vec3; // unit vector from target toward camera
  dist: number;
  width: number; // world units that must fit horizontally
  lift: number; // camera height above target
}

export const VIEWS: Record<SectionId, View> = {
  overview: { target: [0, 0.6, 0], dir: [0.62, 0.45, 0.66], dist: 31, width: 27, lift: 0 },
  about: { target: [0.5, 2.85, 7.6], dir: [0, 0, 1], dist: 5.6, width: 5.4, lift: 0.55 },
  links: { target: [8.1, 2.7, 0.5], dir: [1, 0, 0], dist: 5.6, width: 5.2, lift: 0.45 },
  presence: { target: [2, 3.15, -8.1], dir: [0, 0, -1], dist: 6.4, width: 8.4, lift: 0.5 },
  guestbook: { target: [-8.1, 2.95, 0.5], dir: [-1, 0, 0], dist: 6.2, width: 6.2, lift: 0.45 },
};

export const SECTIONS: { id: SectionId; label: string; icon: 'compass' | 'book' | 'frame' | 'disc' | 'quill' }[] = [
  { id: 'overview', label: 'Island', icon: 'compass' },
  { id: 'about', label: 'About', icon: 'book' },
  { id: 'links', label: 'Links', icon: 'frame' },
  { id: 'presence', label: 'Discord & Spotify', icon: 'disc' },
  { id: 'guestbook', label: 'Guestbook', icon: 'quill' },
];

/** Rotation (radians about Y) for a panel facing the given outward direction. */
export const FACING = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 } as const;
