import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { map } from './MapView';
import { loadCauvery } from './Cauvery';
import { globeView, useStore } from './store';

const still = { left: 0, top: 0, right: 0, bottom: 0 };
const cams = [
  { center: [60, 15], zoom: 0, pitch: 0, bearing: 0 },
  { center: [79, 22], zoom: 3.5, pitch: 0, bearing: 0 },
  { center: [78.6, 10.9], zoom: 6.3, pitch: 22, bearing: 0 },
  { center: [78.69, 10.83], zoom: 10.7, pitch: 48, bearing: -12 },
  { center: [78.69, 10.83], zoom: 11.5, pitch: 55, bearing: 18 },
  { center: [78.69, 10.83], zoom: 12.3, pitch: 58, bearing: -28 },
] as const;

/** Leave the story and open the analysis tool at Trichy. */
function enter(fast: boolean) {
  const set = useStore.getState().set;
  set({ picked: true, layer: 'ai', playing: false });
  loadCauvery();
  map.flyTo({
    center: [78.69, 10.83], zoom: 12.2, pitch: 52, bearing: -15,
    duration: fast ? 1400 : 4200, padding: still, essential: true,
  });
  map.once('moveend', () => set({ tab: 'analysis' }));
}

export default function Story() {
  const { tab, picked, ready, chapter, set } = useStore();
  const [phase, setPhase] = useState<'load' | 'ready' | 'story'>('load');
  const [pct, setPct] = useState(0);
  const [built, setBuilt] = useState<number[]>([0, 0]);
  const box = useRef<HTMLDivElement>(null);
  const live = tab === 'home' && !picked;
  const v = globeView();

  useEffect(() => {
    const t0 = performance.now();
    let raf = 0;
    const f = (t: number) => {
      const k = Math.min((t - t0) / 2400, 1);
      const cap = useStore.getState().ready ? 1 : 0.9;
      setPct(Math.round(Math.min(k, cap) * 100));
      if (!(k >= 1 && cap === 1)) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, []);
  useEffect(() => { if (pct >= 100 && phase === 'load') setPhase('ready'); }, [pct, phase]);

  useEffect(() => {
    Promise.all([2018, 2023].map((y) => fetch(`/api/stats/trichy_${y}`).then((r) => r.json())))
      .then((s) => setBuilt(s.map((c) => c.find((x: { name: string }) => x.name === 'Built-up')?.pct ?? 0)))
      .catch(() => setBuilt([28, 38]));
  }, []);

  useEffect(() => {
    document.body.classList.toggle('story-on', live && phase === 'story');
  }, [live, phase]);

  useEffect(() => {
    if (!ready || phase !== 'story' || !live) return;
    const c = cams[chapter];
    map.flyTo({
      center: [...c.center],
      zoom: chapter === 0 ? v.zoom : c.zoom,
      pitch: c.pitch, bearing: c.bearing,
      padding: { left: v.pad, top: 0, right: 0, bottom: 0 },
      duration: 3000, essential: true,
    });
    if (chapter >= 3) loadCauvery();
    set({ layer: 'ai', playing: chapter === 4, year: chapter === 4 ? 2018 : 2023 });
  }, [chapter, phase, ready, live]);

  const go = (i: number) => box.current?.scrollTo({ top: i * box.current.clientHeight, behavior: 'smooth' });

  // Real context drawn from published studies (GHSL urban growth, Cauvery basin green-cover reports)
  const chapters: [string, string, string][] = [
    ['One planet.', 'Always changing.', 'Satellites watch every field, forest and river. AI turns those pictures into change you can measure and act on.'],
    ['From orbit to', 'India.', 'A subcontinent of farmland, forest, rivers and cities that are expanding faster than almost anywhere else on Earth.'],
    ['Tamil Nadu &', 'the Cauvery.', 'The state’s rice bowl is fed by one river. Green cover across the wider Cauvery basin has fallen sharply over five decades (IISc / NGT).'],
    ['Trichy, where', 'the river splits.', 'Srirangam sits on an island between the Cauvery and the Kollidam. Built-up area in Tiruchirappalli grew ~377% from 1975–2020 (GHSL studies).'],
    ['Six years.', 'One change map.', `On this demo tile, built-up rises from ${built[0].toFixed(0)}% to ${built[1].toFixed(0)}% (2018→2023). Real city-scale growth has been even stronger over longer periods.`],
    ['Now,', 'your turn.', 'Draw an area, run change detection, export the report. Live Sentinel-2 search is available for any bbox.'],
  ];

  return (<>
    <AnimatePresence>
      {live && phase !== 'story' && (
        <motion.div key="load" className="loader" exit={{ opacity: 0, transition: { duration: 0.9 } }}>
          <small>TerraWatch · Land Cover Change</small>
          <div className="count">{String(pct).padStart(3, '0')}</div>
          <p>Scanning Earth…</p>
          {phase === 'ready' && (
            <motion.button initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} onClick={() => setPhase('story')}>
              Enter
            </motion.button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
    {live && phase === 'story' && (<>
      <div style={{ opacity: chapter === 0 ? 1 : 0, transition: 'opacity 1.3s' }}>
        <div className="halo" style={{ left: v.cx, width: v.d * 1.28, height: v.d * 1.28 }} />
      </div>
      <div
        ref={box}
        className="story"
        onScroll={() => {
          const el = box.current!;
          const i = Math.round(el.scrollTop / el.clientHeight);
          if (i !== useStore.getState().chapter) set({ chapter: i });
        }}
      >
        {chapters.map(([a, b, text], i) => (
          <section key={a}>
            <motion.div
              className="chap"
              initial={{ opacity: 0, y: 60 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ root: box, amount: 0.5 }}
              transition={{ duration: 0.85 }}
            >
              <span className="label">0{i + 1} · Chapter</span>
              <h2>{a}<br /><em>{b}</em></h2>
              <p>{text}</p>
              {i === 0 && <span className="scroll-cue">Scroll ↓</span>}
              {i === 5 && <button className="cta" onClick={() => enter(false)}>Open the analysis tool →</button>}
            </motion.div>
          </section>
        ))}
      </div>
      <nav className="dots" aria-label="Chapters">
        {chapters.map(([a], i) => (
          <button key={a} aria-label={`Chapter ${i + 1}`} className={i === chapter ? 'on' : ''} onClick={() => go(i)} />
        ))}
      </nav>
      <div className="bignum">0{chapter + 1}<span>/06</span></div>
      <button className="skip" onClick={() => enter(true)}>Skip intro →</button>
    </>)}
  </>);
}
