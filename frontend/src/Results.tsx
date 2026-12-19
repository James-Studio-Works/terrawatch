import { useEffect, useState } from 'react';
import maplibregl, { ExpressionSpecification } from 'maplibre-gl';
import { map } from './MapView';

export interface Result { id: number; region: string; a: number; b: number; classes: string[]; transitions_ha: number[][]; geojson: GeoJSON.FeatureCollection }
const colors = ['#0072b2', '#009e73', '#f0e442', '#d55e00', '#c2a57a', '#a6d96a', '#5e4fa2', '#f0f9ff', '#cc79a7'];

export default function Results({ r, part }: { r: Result; part: 'analysis' | 'compare' | 'reports' }) {
  const [swipe, setSwipe] = useState(50);
  const [year, setYear] = useState(r.a);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(900);
  const [only, setOnly] = useState('');
  const [alerts, setAlerts] = useState<{ id: number; severity: string; message: string }[]>([]);
  const [msg, setMsg] = useState('');
  const img = (y: number, l: string) => `/api/layers/${r.region}_${y}/${l}.png`;
  const totals: Record<string, number> = {};
  r.geojson.features.forEach((f) => { const t = f.properties!.to_class; totals[t] = (totals[t] ?? 0) + f.properties!.area_ha; });
  const used = r.classes.map((c, i) => ({ c, i })).filter(({ i }) => r.transitions_ha[i].some(Boolean) || r.transitions_ha.some((row) => row[i]));

  useEffect(() => {
    map.setPaintProperty('change-fill', 'fill-color', ['match', ['get', 'to_class'], ...r.classes.flatMap((c, i) => [c, colors[i]]), '#f43f5e'] as unknown as ExpressionSpecification);
    // ripple in, then settle
    const start = performance.now();
    let frame = requestAnimationFrame(function pulse(t) {
      const k = Math.min((t - start) / 1800, 1);
      map.setPaintProperty('change-line', 'line-width', 1 + 6 * (1 - k) * Math.abs(Math.sin(k * 9)));
      if (k < 1) frame = requestAnimationFrame(pulse);
    });
    const popup = new maplibregl.Popup({ closeButton: false });
    const move = (e: maplibregl.MapLayerMouseEvent) => {
      const p = e.features![0].properties;
      popup.setLngLat(e.lngLat).setText(`${p.from_class} to ${p.to_class}, ${p.area_ha} ha, ${Math.round(p.confidence * 100)}% confidence`).addTo(map);
    };
    const leave = () => popup.remove();
    map.on('mousemove', 'change-fill', move); map.on('mouseleave', 'change-fill', leave);
    return () => { cancelAnimationFrame(frame); popup.remove(); map.off('mousemove', 'change-fill', move); map.off('mouseleave', 'change-fill', leave); };
  }, [r]);

  useEffect(() => {
    const filter = only ? (['==', ['get', 'to_class'], only] as ExpressionSpecification) : null;
    map.setFilter('change-fill', filter); map.setFilter('change-line', filter);
  }, [only]);

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setYear((y) => (y >= 2023 ? 2018 : y + 1)), speed);
    return () => clearInterval(t);
  }, [playing, speed]);

  async function download(format: string) {
    const res = await fetch(`/api/export/${r.id}?format=${format}`, { method: 'POST' });
    if (!res.ok) return setMsg('Export failed');
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: `terrawatch-${r.id}.${format}` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function watch() {
    const res = await fetch('/api/watch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ region: r.region, threshold: 50 }) });
    if (!res.ok) return setMsg('Could not create the watch');
    setAlerts(await (await fetch('/api/alerts')).json());
    setMsg('Watching weekly, alert above 50 ha');
  }

  return (<>
    {part === 'compare' && <>
    <h2>Swipe: {r.a} and {r.b}</h2>
    <div className="frame"><img src={img(r.b, 'rgb')} alt={`${r.b}`} /><img src={img(r.a, 'rgb')} alt={`${r.a}`} style={{ clipPath: `inset(0 ${100 - swipe}% 0 0)` }} /></div>
    <input type="range" aria-label="Swipe position" value={swipe} onChange={(e) => setSwipe(+e.target.value)} />
    <h2>Land cover time-lapse: {year}</h2>
    <div className="frame">{[2018, 2019, 2020, 2021, 2022, 2023].map((y) => <img key={y} src={img(y, 'landcover')} alt="" style={{ opacity: y === year ? 1 : 0 }} />)}</div>
    <button onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>
    <select aria-label="Speed" value={speed} onChange={(e) => setSpeed(+e.target.value)}><option value={1500}>Slow</option><option value={900}>Normal</option><option value={450}>Fast</option></select>
    </>}
    {part === 'analysis' && <>
    <h2>Changed area by new class</h2>
    {Object.entries(totals).map(([c, ha]) => <button key={c} aria-pressed={only === c} onClick={() => setOnly(only === c ? '' : c)}>
      {c}: {Math.round(ha)} ha<span className="bar" style={{ width: `${(ha / Math.max(...Object.values(totals))) * 100}%`, background: colors[r.classes.indexOf(c)] }} /></button>)}
    <h2>From (row) to (column), ha</h2>
    <div className="scroll"><table><thead><tr><th />{used.map(({ c }) => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{used.map(({ c, i }) => <tr key={c}><th>{c}</th>{used.map(({ i: j }) => <td key={j}>{Math.round(r.transitions_ha[i][j])}</td>)}</tr>)}</tbody></table></div>
    </>}
    {part === 'reports' && <>
    <h2>Export and monitor</h2>
    {['pdf', 'geojson', 'csv', 'tif'].map((f) => <button key={f} onClick={() => download(f)}>Download {f}</button>)}
    <button onClick={watch}>Watch this region</button>
    <p role="status">{msg}</p>
    {alerts.map((a) => <p key={a.id}><b>{a.severity}</b> {a.message}</p>)}
    </>}
  </>);
}
