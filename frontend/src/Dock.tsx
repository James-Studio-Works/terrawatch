import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { map } from './MapView';
import { useStore } from './store';

const Ico = ({ d }: { d: string }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
const years = [2018, 2019, 2020, 2021, 2022, 2023];

/** Floating map controls and a live camera readout. */
export default function Dock() {
  const { terrain, ready, set } = useStore();
  const [cam, setCam] = useState({ z: 0, lat: 0, lng: 0, pitch: 0 });
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const read = () => {
      const c = map.getCenter();
      setCam({ z: map.getZoom(), lat: c.lat, lng: c.lng, pitch: map.getPitch() });
    };
    read();
    map.on('move', read);
    return () => void map.off('move', read);
  }, [ready]);

  const btn = (label: string, d: string, onClick: () => void, on = false) => (
    <button className={on ? 'on' : ''} aria-label={label} title={label} onClick={onClick}>
      <Ico d={d} />
    </button>
  );

  return (
    <motion.div className="dock glass" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.75 }}>
      {btn('Zoom in', 'M12 5v14M5 12h14', () => map.zoomIn({ duration: 350 }))}
      {btn('Zoom out', 'M5 12h14', () => map.zoomOut({ duration: 350 }))}
      {btn('Reset north and tilt', 'M12 3l5 18-5-4-5 4z', () => map.easeTo({ bearing: 0, pitch: 0, duration: 800 }))}
      {btn('Tilt view', 'M3 17l9-12 9 12z', () => map.easeTo({ pitch: map.getPitch() > 20 ? 0 : 60, duration: 800 }))}
      {btn('3D terrain', 'M3 20l6-10 4 6 3-4 5 8z', () => set({ terrain: !terrain }), terrain)}
      {btn(
        flat ? 'Switch to globe' : 'Switch to flat map',
        'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
        () => { map.setProjection({ type: flat ? 'globe' : 'mercator' }); setFlat(!flat); },
        flat,
      )}
      {btn('Full screen', 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', () =>
        document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(),
      )}
      <output className="read">
        z {cam.z.toFixed(1)} · {Math.abs(cam.lat).toFixed(3)}°{cam.lat < 0 ? 'S' : 'N'}{' '}
        {Math.abs(cam.lng % 180).toFixed(3)}°{cam.lng < 0 ? 'W' : 'E'} · tilt {Math.round(cam.pitch)}°
      </output>
    </motion.div>
  );
}

/** Year timeline: plays Trichy land cover forward with a cross-fade. */
export function Timeline() {
  const { year, playing, tab, set } = useStore();
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      const y = useStore.getState().year;
      set({ year: y >= 2023 ? 2018 : y + 1, layer: 'ai' });
    }, 1300);
    return () => clearInterval(t);
  }, [playing]);

  return (
    <AnimatePresence>
      {tab !== 'home' && (
        <motion.div
          className="timeline glass"
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 40, opacity: 0 }}
        >
          <button
            className="play"
            aria-label={playing ? 'Pause' : 'Play'}
            onClick={() => set({ playing: !playing, layer: 'ai' })}
          >
            {playing ? '❚❚' : '▶'}
          </button>
          <div className="years">
            {years.map((y) => (
              <button
                key={y}
                className={y === year ? 'on' : ''}
                onClick={() => set({ year: y, layer: 'ai', playing: false })}
              >
                {y}
              </button>
            ))}
            <motion.i
              className="bar"
              animate={{ left: `${((year - 2018) / 6) * 100}%` }}
              transition={{ type: 'spring', stiffness: 220, damping: 26 }}
            />
          </div>
          <small>Trichy land-cover timeline · 2018–2023</small>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
