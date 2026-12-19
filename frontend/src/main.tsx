import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, motion } from 'framer-motion';
import MapView, { map } from './MapView';
import Search from './Search';
import Analysis from './Analysis';
import Results from './Results';
import Dock, { Timeline } from './Dock';
import { Header, LayerPanel, Stars } from './Hero';
import Story from './Story';
import { areaHa, Base, Pt, REGIONS, useStore } from './store';
import './index.css';

function App() {
  const s = useStore();
  const [msg, setMsg] = useState('');
  const [name, setName] = useState('My area');
  const ha = s.points.length > 2 ? areaHa(s.points) : 0;

  async function upload(file?: File) {
    if (!file) return;
    try {
      const j = JSON.parse(await file.text());
      const g = j.features?.[0]?.geometry ?? j.geometry ?? j;
      if (g.type !== 'Polygon') throw new Error();
      const pts: Pt[] = g.coordinates[0].slice(0, -1);
      s.set({ points: pts, closed: true, mode: 'none' });
      map.flyTo({ center: pts[0], zoom: 10 });
      setMsg('Area loaded');
    } catch { setMsg('Choose a GeoJSON file containing a Polygon'); }
  }
  async function save() {
    try {
      const r = await fetch('/api/aoi', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, geometry: { type: 'Polygon', coordinates: [[...s.points, s.points[0]]] } }) });
      setMsg(r.ok ? 'Area saved' : 'Not saved. Check the name.');
    } catch { setMsg('Backend unreachable. Start it on port 8000.'); }
  }
  const slide = (x: number) => ({ initial: { x, opacity: 0 }, animate: { x: 0, opacity: 1 }, exit: { x, opacity: 0 } });

  return (<>
    <Stars /><MapView /><Header /><Story /><LayerPanel /><Dock /><Timeline />
    <AnimatePresence>
      {s.tab === 'analysis' && <motion.aside key="l" className="panel glass left" {...slide(-30)}>
        <h2>Regions</h2>
        {REGIONS.map(([n, lon, lat, zoom]) => <button key={n} onClick={() => map.flyTo({ center: [lon, lat], zoom, pitch: 40, bearing: -10, duration: 3000 })}>{n}</button>)}
        <h2>Basemap</h2>
        <select aria-label="Basemap" value={s.base} onChange={(e) => s.set({ base: e.target.value as Base })}>
          {['satellite', 'dark', 'light', 'terrain'].map((b) => <option key={b}>{b}</option>)}
        </select>
        <label><input type="checkbox" checked={s.terrain} onChange={(e) => s.set({ terrain: e.target.checked })} /> 3D terrain</label>
      </motion.aside>}
      {s.tab !== 'home' && <motion.aside key={'r' + s.tab} className="panel glass right" {...slide(30)}>
        {s.tab === 'analysis' ? <>
          <h2>Area of interest</h2>
          {(['polygon', 'rect'] as const).map((m) => <button key={m} aria-pressed={s.mode === m} onClick={() => s.set({ mode: m, points: [], closed: false })}>{m === 'rect' ? 'Draw rectangle' : 'Draw polygon'}</button>)}
          <p aria-live="polite">{ha ? `${ha.toLocaleString(undefined, { maximumFractionDigits: 1 })} ha (${(ha / 100).toFixed(2)} km²)` : 'Click the map to draw. Click the first point to close a polygon.'}</p>
          <label>Upload GeoJSON<input type="file" accept=".geojson,.json" onChange={(e) => upload(e.target.files?.[0])} /></label>
          <input aria-label="Area name" value={name} onChange={(e) => setName(e.target.value)} />
          <button disabled={!s.closed} onClick={save}>Save area</button>
          <button onClick={() => s.set({ points: [], closed: false, mode: 'none' })}>Clear</button>
          <p role="status">{msg}</p>
          <Analysis />
          {s.result && <Results key={s.result.id} r={s.result} part="analysis" />}
          <Search />
        </> : s.result ? <Results key={s.result.id + s.tab} r={s.result} part={s.tab as 'compare' | 'reports'} />
          : <p>Run a change detection in the Analysis tab first.</p>}
      </motion.aside>}
    </AnimatePresence>
  </>);
}
createRoot(document.getElementById('root')!).render(<App />);
