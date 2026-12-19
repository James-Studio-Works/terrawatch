import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { map } from './MapView';
import { loadCauvery } from './Cauvery';
import { Layer, REGIONS, Tab, globeView, useStore } from './store';

const still = { left: 0, top: 0, right: 0, bottom: 0 };
const item = { h: { opacity: 0, y: 24 }, s: { opacity: 1, y: 0 } };

/** Cinematic fly from the globe to a place; opens the tools when it lands. */
export function explore(i: number, tab: Tab = 'analysis') {
  const [, lon, lat, zoom] = REGIONS[i];
  const set = useStore.getState().set;
  set({ picked: true, layer: i === 0 ? 'ai' : 's2023' });
  if (i === 0) loadCauvery();
  map.flyTo({ center: [lon, lat], zoom, pitch: 50, bearing: -15, duration: 6000, padding: still, essential: true });
  map.once('moveend', () => set({ tab }));
}

export function Stars() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!;
    const fit = () => { c.width = innerWidth; c.height = innerHeight; };
    fit(); addEventListener('resize', fit);
    const stars = Array.from({ length: 180 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.3 + 0.2, p: Math.random() * 6 }));
    let raf = 0;
    const draw = (t: number) => {
      g.clearRect(0, 0, c.width, c.height);
      g.fillStyle = '#cfe8ff';
      for (const s of stars) {
        g.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t / 1200 + s.p));
        g.beginPath(); g.arc(s.x * c.width, ((s.y + (t / 2e5) * s.r) % 1) * c.height, s.r, 0, 7); g.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', fit); };
  }, []);
  return <canvas ref={ref} className="stars" aria-hidden />;
}

const tabs: [Tab, string][] = [['home', 'Home'], ['analysis', 'Analysis'], ['compare', 'Compare'], ['reports', 'Reports']];

export function Header() {
  const { tab, set } = useStore();
  const [q, setQ] = useState('');
  const [hint, setHint] = useState('Search location...');
  async function find(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    try {
      const r = await (await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`)).json();
      if (!r[0]) { setHint('Place not found'); return setQ(''); }
      set({ picked: true, tab: 'analysis' });
      map.flyTo({ center: [+r[0].lon, +r[0].lat], zoom: 10, pitch: 40, duration: 4000, padding: still });
    } catch { setHint('Search unavailable'); setQ(''); }
  }
  return (
    <motion.header className="header" initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', damping: 18 }}>
      <div className="logo"><span className="globe-dot" />AI Land Cover</div>
      <nav className="nav glass" aria-label="Main">
        {tabs.map(([k, n]) => (
          <button key={k} aria-current={tab === k} onClick={() => (k === 'home' || useStore.getState().picked ? set({ tab: k }) : explore(0, k))}>
            {tab === k && <motion.span layoutId="pill" className="pill" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
            <span>{n}</span>
          </button>
        ))}
      </nav>
      <form className="search glass" onSubmit={find}>
        <input aria-label="Search location" placeholder={hint} value={q} onChange={(e) => setQ(e.target.value)} />
        <button aria-label="Search">⌕</button>
      </form>
      <span className="avatar" aria-hidden />
    </motion.header>
  );
}

function useCount(to: number) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const t0 = performance.now();
    let raf = 0;
    const f = (t: number) => { const k = Math.min((t - t0) / 1500, 1); setV(to * (1 - (1 - k) ** 3)); if (k < 1) raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return v;
}
function Stat({ name, pct, color }: { name: string; pct: number; color: string }) {
  const v = useCount(pct);
  return <div className="stat glass"><i style={{ background: color, boxShadow: `0 0 14px ${color}` }} /><b>{v.toFixed(1)}%</b><span>{name}</span></div>;
}

export function Hero() {
  const { tab, picked } = useStore();
  const [stats, setStats] = useState<{ name: string; pct: number; color: string }[]>([]);
  const [sel, setSel] = useState(0);
  useEffect(() => { fetch('/api/stats/trichy_2023').then((r) => r.json()).then((j) => setStats(j.slice(0, 3))).catch(() => {}); }, []);
  const v = globeView();
  return (
    <AnimatePresence>
      {tab === 'home' && !picked && (
        <motion.div key="home" className="home" exit={{ opacity: 0, transition: { duration: 0.6 } }}>
          <div className="halo" style={{ left: v.cx, width: v.d * 1.25, height: v.d * 1.25 }} />
          <motion.section className="hero" initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.12, delayChildren: 0.3 } } }}>
            <motion.span variants={item} className="badge"><i />Trichy • Cauvery Basin</motion.span>
            <motion.h1 variants={item}>AI-Based<br /><em>Land Cover</em><br />Detection System</motion.h1>
            <motion.p variants={item}>Explore. Analyse. Preserve our Earth.</motion.p>
            <motion.div variants={item} className="stats">{stats.map((s) => <Stat key={s.name} {...s} />)}</motion.div>
            <motion.small variants={item} className="note">Trichy demo tile, synthetic data</motion.small>
            <motion.div variants={item} className="locbar glass">
              <select aria-label="Location" value={sel} onChange={(e) => setSel(+e.target.value)}>{REGIONS.map((r, i) => <option key={r[0]} value={i}>{r[0]}</option>)}</select>
              <button aria-label="Fly to location" onClick={() => explore(sel)}>→</button>
            </motion.div>
          </motion.section>
          <div className="partners">Data: Copernicus Sentinel-2 · Esri · OpenStreetMap · Microsoft Planetary Computer</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const opts: [Layer, string][] = [['ai', 'AI Land Cover (Trichy demo)'], ['s2018', 'Sentinel-2, 2018'], ['s2023', 'Sentinel-2, 2023'], ['none', 'Basemap only']];
export function LayerPanel() {
  const { layer, ready, year, set } = useStore();
  useEffect(() => {
    if (!ready) return;
    for (let y = 2018; y <= 2023; y++) map.setPaintProperty(`trichy-${y}`, 'raster-opacity', layer === 'ai' && y === year ? 0.75 : 0);
    set({ s2: { '2018': layer === 's2018' ? 1 : 0, '2023': layer === 's2023' ? 1 : 0 } });
  }, [layer, ready, year]);
  return (
    <motion.aside className="layers glass" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.6 }}>
      <h3>Land Cover Layers</h3>
      {opts.map(([k, n]) => <label key={k} className={layer === k ? 'on' : ''}><input type="radio" name="layer" checked={layer === k} onChange={() => set({ layer: k })} />{n}</label>)}
    </motion.aside>
  );
}

export function CoverageCard() {
  const { tab, picked } = useStore();
  return (
    <AnimatePresence>
      {tab === 'home' && !picked && (
        <motion.div className="cov glass" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ delay: 0.9 }}>
          <div className="thumb"><img src="/api/layers/trichy_2023/landcover.png" alt="Trichy AI land cover" /><span className="scan" /></div>
          <b>Trichy demo coverage</b><small>about 22 km tile, 85 m pixels</small>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
