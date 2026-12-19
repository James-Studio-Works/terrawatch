import { useState } from 'react';
import { ImageSource } from 'maplibre-gl';
import { map } from './MapView';
import { useStore } from './store';

interface Item { id: string; region: string; date: string; bbox: number[]; cloud_cover: number; source: string; preview?: string }

function show(i: Item) {
  const [w, s, e, n] = i.bbox;
  const coordinates: [[number, number], [number, number], [number, number], [number, number]] = [[w, n], [e, n], [e, s], [w, s]];
  const src = map.getSource('scene') as ImageSource | undefined;
  if (src) src.updateImage({ url: i.preview!, coordinates });
  else {
    map.addSource('scene', { type: 'image', url: i.preview!, coordinates });
    map.addLayer({ id: 'scene', type: 'raster', source: 'scene' }, 'fill');
  }
  map.fitBounds([[w, s], [e, n]], { padding: 80 });
}

export default function Search() {
  const points = useStore((s) => s.points);
  const [start, setStart] = useState('2018-01-01');
  const [end, setEnd] = useState('2023-12-31');
  const [cloud, setCloud] = useState(20);
  const [source, setSource] = useState('demo');
  const [items, setItems] = useState<Item[]>([]);
  const [msg, setMsg] = useState('');
  const [layer, setLayer] = useState('rgb');

  async function run() {
    const b = map.getBounds();
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    const bbox = points.length > 2 ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    setMsg('Searching…'); setItems([]);
    try {
      const r = await fetch(`/api/imagery/search?${new URLSearchParams({ bbox: bbox.join(), start, end, cloud: String(cloud), source })}`);
      const j = await r.json();
      if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : 'Check the dates');
      setItems((j as Item[]).sort((a, c) => a.date.localeCompare(c.date)));
      setMsg(j.length ? `${j.length} images` : 'No images. Pick a demo region or raise the cloud limit.');
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Search failed'); }
  }

  return (<>
    <h2>Imagery search</h2>
    <label>From <input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
    <label>To <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
    <label>Max cloud {cloud}%<input type="range" min={0} max={100} value={cloud} onChange={(e) => setCloud(+e.target.value)} /></label>
    <select aria-label="Data source" value={source} onChange={(e) => setSource(e.target.value)}>
      <option value="demo">Demo data (synthetic)</option><option value="live">Live Sentinel-2</option>
    </select>
    <button onClick={run}>Search imagery</button>
    <p role="status">{msg}</p>
    <select aria-label="Image layer" value={layer} onChange={(e) => setLayer(e.target.value)}>
      {['rgb', 'false', 'ndvi', 'ndwi', 'ndbi', 'nbr', 'evi', 'landcover'].map((l) => <option key={l}>{l}</option>)}
    </select>
    {items.map((i) => <button key={i.id} disabled={!i.preview} onClick={() => show(i.source === 'demo' ? { ...i, preview: `/api/layers/${i.id}/${layer}.png` } : i)}>{i.date}, {i.region}, {Math.round(i.cloud_cover)}% cloud</button>)}
  </>);
}
