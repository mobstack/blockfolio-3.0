
export type IconName = 'book' | 'frame' | 'disc' | 'quill' | 'compass' | 'instagram' | 'github' | 'note' | 'head';

const icons: Record<IconName, { rows: string[]; key: Record<string, string> }> = {
  book: {
    rows: [
      '................', '...KKKKKKKKKK...', '..KbbbbbbbbbbK..', '..KbBBBBBBBBbK..',
      '..KbBggggggBbK..', '..KbBBBBBBBBbK..', '..KbbbbbbbbbbK..', '..KbbbbbbbbbbK..',
      '..KbbbbbbbbbbK..', '..KbbbbbbbbbbK..', '..KbbbbbbbbbbK..', '..KbbbbbbbbbbK..',
      '..KwwwwwwwwwwK..', '..KWWWWWWWWWWK..', '...KKKKKKKKKK...', '................',
    ],
    key: { K: '#2a1608', b: '#7a3b1e', B: '#9a5530', g: '#e8c35a', w: '#f2ead2', W: '#cfc4a5' },
  },
  frame: {
    rows: [
      '................', '.KKKKKKKKKKKKKK.', '.KffffffffffffK.', '.KfFFFFFFFFFFfK.',
      '.KfFllllllllFfK.', '.KfFlLLLLLLlFfK.', '.KfFlLllllLlFfK.', '.KfFlLlddlLlFfK.',
      '.KfFlLlddlLlFfK.', '.KfFlLllllLlFfK.', '.KfFlLLLLLLlFfK.', '.KfFllllllllFfK.',
      '.KfFFFFFFFFFFfK.', '.KffffffffffffK.', '.KKKKKKKKKKKKKK.', '................',
    ],
    key: { K: '#2a1a0c', f: '#b99a62', F: '#8f7446', l: '#8a5a34', L: '#6d4426', d: '#e9d48a' },
  },
  disc: {
    rows: [
      '................', '.....KKKKKK.....', '...KKddddddKK...', '..KddDDDDDDddK..',
      '..KdDddddddDdK..', '.KdDdgggggddDdK.', '.KdDdgGGGgddDdK.', '.KdDdgGwGgddDdK.',
      '.KdDdgGGGgddDdK.', '.KdDdgggggddDdK.', '..KdDddddddDdK..', '..KddDDDDDDddK..',
      '...KKddddddKK...', '.....KKKKKK.....', '................', '................',
    ],
    key: { K: '#111111', d: '#262626', D: '#3a3a3a', g: '#2fa84f', G: '#59d36f', w: '#e6ffe9' },
  },
  quill: {
    rows: [
      '...........WWW..', '..........WwwW..', '.........WwwW...', '........WwwW....',
      '.......WwwW.....', '......WwwW......', '.....WwwW.......', '....kWWW........',
      '...KKKKKKKKKK...', '..KbbbbbbbbbbK..', '..KbBBBBBBBbbK..', '..KbbbbbbbbbbK..',
      '..KbbbbbbbbbbK..', '..KwwwwwwwwwwK..', '...KKKKKKKKKK...', '................',
    ],
    key: { W: '#c9c9c9', w: '#ffffff', k: '#222222', K: '#2a1608', b: '#5a3a1e', B: '#7d5530' },
  },
  compass: {
    rows: [
      '................', '.....KKKKKK.....', '...KKggggggKK...', '..KggSSSSSSggK..',
      '..KgSSSSSSSSgK..', '.KgSSSSSSrSSSgK.', '.KgSSSSSrrSSSgK.', '.KgSSSSrrSSSSgK.',
      '.KgSSSSbbSSSSgK.', '.KgSSSbbSSSSSgK.', '..KgSbbSSSSSgK..', '..KgSSSSSSSSgK..',
      '...KKggggggKK...', '.....KKKKKK.....', '................', '................',
    ],
    key: { K: '#2b2b2b', g: '#8d8d8d', S: '#cfcfcf', r: '#d8302b', b: '#3b3b6e' },
  },
  instagram: {
    rows: [
      '................', '..aaaaaaaaaaaa..', '.abbbbbbbbbbbba.', '.abccccccccccba.',
      '.abcdddddddedba.', '.abcddddddddcba.', '.abcddwwwwddcba.', '.abcdwwddwwdcba.',
      '.abcdwddddwdcba.', '.abcdwwddwwdcba.', '.abcddwwwwddcba.', '.abcddddddddcba.',
      '.abccccccccccba.', '.abbbbbbbbbbbba.', '..aaaaaaaaaaaa..', '................',
    ],
    key: { a: '#5b1f7a', b: '#9b2bab', c: '#d9367a', d: '#f0653e', e: '#ffffff', w: '#ffffff' },
  },
  github: {
    rows: [
      '................', '.....KKKKKK.....', '...KKKKKKKKKK...', '..KKwKKKKKKwKK..',
      '..KKwwKKKKwwKK..', '.KKKwwwwwwwwKKK.', '.KKwwwwwwwwwwKK.', '.KKwwKwwwwKwwKK.',
      '.KKwwwwwwwwwwKK.', '.KKKwwwwwwwwKKK.', '..KKKwwwwwwKKK..', '..KwKKKwwKKKKK..',
      '...KwwKwwKKKK...', '.....KwwKK......', '................', '................',
    ],
    key: { K: '#1b1f23', w: '#f5f5f5' },
  },
  note: {
    rows: [
      '................', '......KKKKKKK...', '......KgggggK...', '......KK...gK...',
      '......K....gK...', '......K....gK...', '......K....gK...', '......K....gK...',
      '......K....gK...', '...KKKK..KKKK...', '..KggggK.KggggK..', '..KggggK.KggggK..',
      '...KKKK...KKKK..', '................', '................', '................',
    ],
    key: { K: '#1a1a1a', g: '#2fd16a' },
  },
  head: {
    rows: [
      'bbbbbbbbbbbbbbbb', 'bbbbbbbbbbbbbbbb', 'bbbbbbKKKKbbbbbb', 'bbbbbKggggKbbbbb',
      'bbbbKggggggKbbbb', 'bbbbKggggggKbbbb', 'bbbbKggggggKbbbb', 'bbbbbKggggKbbbbb',
      'bbbbbbKggKbbbbbb', 'bbbbbKKggKKbbbbb', 'bbbKKggggggKKbbb', 'bbKggggggggggKbb',
      'bKggggggggggggKb', 'bKggggggggggggKb', 'bKggggggggggggKb', 'bKggggggggggggKb',
    ],
    key: { b: '#b9c3d6', K: '#4a5163', g: '#7d879c' },
  },
};

const cache = new Map<string, HTMLCanvasElement>();


export function iconCanvas(name: IconName, scale = 1): HTMLCanvasElement {
  const k = `${name}@${scale}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const { rows, key } = icons[name];
  const c = document.createElement('canvas');
  c.width = c.height = 16 * scale;
  const ctx = c.getContext('2d')!;
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const col = key[ch];
      if (!col) return;
      ctx.fillStyle = col;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }),
  );
  cache.set(k, c);
  return c;
}

export function iconUrl(name: IconName, scale = 4) {
  return iconCanvas(name, scale).toDataURL();
}
