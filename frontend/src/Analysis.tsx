import { useEffect, useRef, useState } from 'react';
import { GeoJSONSource } from 'maplibre-gl';
import { map } from './MapView';
import type { Result } from './Results';
import { useStore } from './store';

const regions = ['trichy', 'amazon', 'aral', 'dubai', 'chennai', 'australia'];
const years = [2018, 2019, 2020, 2021, 2022, 2023];
interface Progress { status: string; stage: number; stages: string[]; error?: string }

function draw(data: GeoJSON.FeatureCollection) {
  const src = map.getSource('changes') as GeoJSONSource | undefined;
  if (src) return void src.setData(data);
  map.addSource('changes', { type: 'geojson', data });
  map.addLayer({ id: 'change-fill', type: 'fill', source: 'changes', paint: { 'fill-color': '#f43f5e', 'fill-opacity': 0.45 } });
  map.addLayer({ id: 'change-line', type: 'line', source: 'changes', paint: { 'line-color': '#fff', 'line-width': 1 } });
}

export default function Analysis() {
  const [region, setRegion] = useState('trichy');
  const [a, setA] = useState(2018);
  const [b, setB] = useState(2023);
  const [p, setP] = useState<Progress | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const setResult = (r: Result | null) => useStore.getState().set({ result: r });
  const socket = useRef<WebSocket>();
  useEffect(() => () => socket.current?.close(), []);

  function fail(text: string) { setMsg(text); setBusy(false); }

  async function run() {
    setBusy(true); setMsg(''); setP(null); setResult(null);
    draw({ type: 'FeatureCollection', features: [] });
    try {
      const r = await fetch('/api/analysis/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ region, year_a: a, year_b: b }) });
      if (!r.ok) return fail('Could not start. Check the backend is running.');
      const { id } = await r.json();
      let finished = false;
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/analysis/${id}`);
      socket.current = ws;
      ws.onclose = () => { if (!finished) fail('Lost the progress connection. Run again.'); };
      ws.onmessage = async (e) => {
        const state: Progress = JSON.parse(e.data);
        setP(state);
        if (state.status === 'failed') { finished = true; fail(state.error ?? 'Analysis failed'); }
        if (state.status !== 'done') return;
        finished = true;
        try {
          const { result } = await (await fetch(`/api/analysis/${id}`)).json();
          draw(result.geojson);
          setResult({ ...result, id, region, a, b });
          const first = result.geojson.features[0]?.geometry.coordinates[0][0];
          if (first) map.flyTo({ center: first, zoom: 11.5 });
          fail(`${result.summary.polygons} change areas, ${result.summary.changed_ha.toLocaleString()} ha`);
        } catch { fail('Could not load results.'); }
      };
    } catch { fail('Backend unreachable. Start it on port 8000.'); }
  }

  return (<>
    <h2>Change detection (demo data)</h2>
    <select aria-label="Region" value={region} onChange={(e) => setRegion(e.target.value)}>{regions.map((r) => <option key={r}>{r}</option>)}</select>
    <label>Before <select value={a} onChange={(e) => setA(+e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
    <label>After <select value={b} onChange={(e) => setB(+e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
    <button disabled={busy || a >= b} onClick={run}>Run change detection</button>
    {p && <ol className="steps" aria-live="polite">{p.stages.map((s, i) => {
      const state = p.status === 'done' || i < p.stage ? 'done' : i === p.stage ? p.status : 'waiting';
      return <li key={s} className={state}>{s}<span className="sr"> {state}</span></li>;
    })}</ol>}
    <p role="status">{msg}</p>
  </>);
}
