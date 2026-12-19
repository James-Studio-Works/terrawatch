import { create } from 'zustand';
import type { Result } from './Results';
export type Base = 'satellite' | 'dark' | 'light' | 'terrain';
export type Tab = 'home' | 'analysis' | 'compare' | 'reports';
export type Layer = 'ai' | 's2018' | 's2023' | 'none';
export type Mode = 'none' | 'polygon' | 'rect';
export type Pt = [number, number];
interface State {
  base: Base; mode: Mode; points: Pt[]; closed: boolean; terrain: boolean;
  chapter: number; year: number; playing: boolean;
  tab: Tab; picked: boolean; ready: boolean; layer: Layer; result: Result | null;
  s2: Record<'2018' | '2023', number>;
  set: (p: Partial<State>) => void;
}
export const useStore = create<State>((set) => ({
  base: 'satellite', mode: 'none', points: [], closed: false, terrain: false,
  chapter: 0, year: 2023, playing: false,
  tab: 'home', picked: false, ready: false, layer: 'ai', result: null,
  s2: { '2018': 0, '2023': 0 }, set,
}));

/** Spherical polygon area in hectares. */
export function areaHa(p: Pt[]) {
  const r = Math.PI / 180;
  const sum = p.reduce((s, [x, y], i) => {
    const [x2, y2] = p[(i + 1) % p.length];
    return s + (x2 - x) * r * (2 + Math.sin(y * r) + Math.sin(y2 * r));
  }, 0);
  return Math.abs(sum * 6378137 ** 2 / 2) / 1e4;
}

export const REGIONS: [string, number, number, number][] = [
  ['Trichy · Cauvery River', 78.69, 10.83, 12], ['Amazon deforestation', -63, -9.9, 9], ['Aral Sea', 59.6, 45, 7],
  ['Dubai urban sprawl', 55.2, 25.05, 10], ['Chennai coastline', 80.3, 13.1, 11], ['Australian bushfire', 149.9, -36.4, 9],
];

/** Globe size and position for the landing view. */
export function globeView() {
  const w = innerWidth, h = innerHeight, wide = w > 800;
  const d = Math.min(wide ? w * 0.5 : w * 0.9, h * 0.8);
  return { d, zoom: Math.log2((d * Math.PI) / 512), pad: wide ? w * 0.4 : 0, cx: wide ? w * 0.7 : w / 2 };
}
