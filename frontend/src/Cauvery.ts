import maplibregl from 'maplibre-gl';
import { map } from './MapView';

// Rough course, used only if OpenStreetMap (Overpass) cannot be reached.
const FALLBACK: [number, number][] = [[78.40, 10.93], [78.50, 10.90], [78.55, 10.875], [78.62, 10.855], [78.69, 10.835], [78.76, 10.80], [78.84, 10.79], [78.95, 10.80]];
let started = false;

/** Loads the real Cauvery/Kollidam waterways from OpenStreetMap and animates water flowing along them. */
export async function loadCauvery() {
  if (started) return;
  started = true;
  let lines: [number, number][][] = [];
  try {
    const q = '[out:json][timeout:20];way["waterway"="river"]["name"~"Cauvery|Kaveri|Kollidam|Coleroon"](10.70,78.35,10.98,79.05);out geom;';
    const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q) });
    const j = await res.json();
    lines = j.elements.filter((e: { geometry?: unknown }) => e.geometry)
      .map((e: { geometry: { lon: number; lat: number }[] }) => e.geometry.map((p) => [p.lon, p.lat] as [number, number]));
  } catch { /* fall back below */ }
  if (!lines.length) lines = [FALLBACK];
  const data: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: lines.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })) };
  map.addSource('cauvery', { type: 'geojson', data });
  map.addLayer({ id: 'cauvery-glow', type: 'line', source: 'cauvery', paint: { 'line-color': '#38bdf8', 'line-width': 14, 'line-blur': 12, 'line-opacity': 0.6 } });
  map.addLayer({ id: 'cauvery', type: 'line', source: 'cauvery', paint: { 'line-color': '#e0f2fe', 'line-width': 2.5, 'line-dasharray': [0, 4, 3] } });
  const seq = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
  let step = 0, last = 0;
  const tick = (t: number) => {
    if (t - last > 50) { last = t; map.setPaintProperty('cauvery', 'line-dasharray', seq[step++ % seq.length]); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  // landmarks along the river (approximate positions)
  const places: [string, number, number][] = [['Srirangam', 78.6893, 10.8625], ['Rockfort', 78.6963, 10.8281], ['Kallanai (Grand Anicut)', 78.8197, 10.8324]];
  places.forEach(([n, lon, lat]) => {
    const el = document.createElement('div');
    el.className = 'poi';
    el.innerHTML = `<i></i><span>${n}</span>`;
    new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(map);
  });
}
