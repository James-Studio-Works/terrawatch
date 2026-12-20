import { useEffect, useRef, useState } from 'react';
import maplibregl, { GeoJSONSource, Map } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Base, Pt, globeView, useStore } from './store';

const raster = (url: string, attribution: string, maxzoom = 18) => ({
  type: 'raster' as const, tiles: [url], tileSize: 256, maxzoom, attribution,
});
const bases: Record<Base, ReturnType<typeof raster>> = {
  satellite: raster(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    'Esri, Maxar, Earthstar Geographics',
  ),
  dark: raster('https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png', '© OpenStreetMap © CARTO'),
  light: raster('https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png', '© OpenStreetMap © CARTO'),
  terrain: raster('https://a.tile.opentopomap.org/{z}/{x}/{y}.png', '© OpenStreetMap, SRTM, OpenTopoMap', 17),
};
const s2 = (y: string) => raster(
  `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-${y}_3857/default/g/{z}/{y}/{x}.jpg`,
  `Sentinel-2 cloudless ${y} by EOX (Copernicus data)`,
  12,
);

export let map: Map;

export default function MapView() {
  const el = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [cursor, setCursor] = useState('');
  const { base, s2: opacity, points, closed, terrain, mode } = useStore();

  useEffect(() => {
    map = new maplibregl.Map({
      container: el.current!,
      center: [60, 15],
      zoom: globeView().zoom,
      minZoom: 1,
      maxZoom: 18,
      style: {
        version: 8,
        sources: {},
        layers: [],
        projection: { type: 'globe' },
        transition: { duration: 800, delay: 0 },
        sky: {
          'sky-color': '#0c4a6e',
          'sky-horizon-blend': 0.55,
          'horizon-color': '#7dd3fc',
          'horizon-fog-blend': 0.6,
          'fog-color': '#041824',
          'fog-ground-blend': 0.45,
          'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 4.5, 0.9, 7, 0],
        },
      },
    });
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120 }), 'bottom-left');

    map.on('load', () => {
      (['2018', '2023'] as const).forEach((y) => {
        map.addSource(y, s2(y));
        map.addLayer({ id: y, type: 'raster', source: y, paint: { 'raster-opacity': 0 } });
      });
      map.addSource('aoi', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'fill', type: 'fill', source: 'aoi',
        filter: ['==', '$type', 'Polygon'],
        paint: { 'fill-color': '#2dd4bf', 'fill-opacity': 0.16 },
      });
      map.addLayer({
        id: 'line', type: 'line', source: 'aoi',
        paint: { 'line-color': '#5eead4', 'line-width': 2.6, 'line-blur': 0.4 },
      });
      map.addLayer({
        id: 'dots', type: 'circle', source: 'aoi',
        filter: ['==', '$type', 'Point'],
        paint: {
          'circle-radius': 5.5,
          'circle-color': '#fff',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#2dd4bf',
        },
      });
      map.addSource('dem', {
        type: 'raster-dem',
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: 14,
      });
      // Trichy multi-year landcover overlays
      for (let y = 2018; y <= 2023; y++) {
        map.addSource(`trichy-${y}`, {
          type: 'image',
          url: `/api/layers/trichy_${y}/landcover.png`,
          coordinates: [[78.59, 10.93], [78.79, 10.93], [78.79, 10.73], [78.59, 10.73]],
        });
        map.addLayer({
          id: `trichy-${y}`,
          type: 'raster',
          source: `trichy-${y}`,
          paint: { 'raster-opacity': 0, 'raster-fade-duration': 0 },
        }, 'fill');
      }
      useStore.getState().set({ ready: true });
      setReady(true);
    });

    map.on('mousemove', (e) => setCursor(`${e.lngLat.lat.toFixed(4)}, ${e.lngLat.lng.toFixed(4)}`));
    map.on('click', (e) => {
      const { mode, points, closed, set } = useStore.getState();
      if (mode === 'none') return;
      const p: Pt = e.lngLat.toArray();
      const prev = closed ? [] : points;
      if (mode === 'rect') {
        if (!prev.length) return set({ points: [p], closed: false });
        const [a] = prev;
        return set({ points: [a, [p[0], a[1]], p, [a[0], p[1]]], closed: true, mode: 'none' });
      }
      if (prev.length > 2) {
        const f = map.project(prev[0]);
        if (Math.hypot(f.x - e.point.x, f.y - e.point.y) < 14) {
          return set({ closed: true, mode: 'none' });
        }
      }
      set({ points: [...prev, p], closed: false });
    });

    return () => map.remove();
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (map.getLayer('base')) { map.removeLayer('base'); map.removeSource('base'); }
    map.addSource('base', bases[base]);
    map.addLayer({ id: 'base', type: 'raster', source: 'base' }, '2018');
  }, [ready, base]);

  useEffect(() => {
    if (!ready) return;
    Object.entries(opacity).forEach(([id, v]) => map.setPaintProperty(id, 'raster-opacity', v));
  }, [ready, opacity]);

  useEffect(() => {
    if (!ready) return;
    map.setProjection({ type: terrain ? 'mercator' : 'globe' });
    map.setTerrain(terrain ? { source: 'dem', exaggeration: 1.6 } : null);
    map.easeTo({ pitch: terrain ? 62 : 0 });
  }, [ready, terrain]);

  useEffect(() => {
    if (!ready) return;
    const features: GeoJSON.Feature[] = points.map((c) => ({
      type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c },
    }));
    if (points.length > 1) {
      features.push({
        type: 'Feature',
        properties: {},
        geometry: closed
          ? { type: 'Polygon', coordinates: [[...points, points[0]]] }
          : { type: 'LineString', coordinates: points },
      });
    }
    (map.getSource('aoi') as GeoJSONSource).setData({ type: 'FeatureCollection', features });
  }, [ready, points, closed]);

  useEffect(() => {
    if (ready) map.getCanvas().style.cursor = mode === 'none' ? '' : 'crosshair';
  }, [ready, mode]);

  const picked = useStore((s) => s.picked);
  useEffect(() => {
    if (!ready || picked) return;
    const v = globeView();
    map.setPadding({ left: v.pad, top: 0, right: 0, bottom: 0 });
    map.jumpTo({ zoom: v.zoom, pitch: 0, bearing: 0 });
    let raf = 0, stop = false;
    const halt = () => { stop = true; };
    const spin = () => {
      if (stop || useStore.getState().picked) return;
      if (useStore.getState().chapter === 0 && !map.isEasing()) {
        const c = map.getCenter();
        map.setCenter([c.lng + 0.04, c.lat]);
      }
      raf = requestAnimationFrame(spin);
    };
    map.on('mousedown', halt);
    map.on('touchstart', halt);
    raf = requestAnimationFrame(spin);
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      map.off('mousedown', halt);
      map.off('touchstart', halt);
    };
  }, [ready, picked]);

  return (
    <>
      <div ref={el} className="map" aria-label="Map" />
      <output className="coords">{cursor}</output>
    </>
  );
}
