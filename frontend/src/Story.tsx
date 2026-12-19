import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { map } from './MapView';
import { loadCauvery } from './Cauvery';
import { globeView, useStore } from './store';

const still = { left: 0, top: 0, right: 0, bottom: 0 };
const cams = [
  { center: [60, 15], zoom: 0, pitch: 0, bearing: 0 },
  { center: [79, 22], zoom: 3.4, pitch: 0, bearing: 0 },
  { center: [78.6, 10.9], zoom: 6.2, pitch: 25, bearing: 0 },
  { center: [78.69, 10.83], zoom: 10.6, pitch: 50, bearing: -15 },
  { center: [78.69, 10.83], zoom: 11.4, pitch: 55, bearing: 20 },
  { center: [78.69, 10.83], zoom: 12.2, pitch: 60, bearing: -30 },
] as const;

/** Leave the story and open the analysis tool at Trichy. */
function enter(fast: boolean) {
  const set = useStore.getState().set;
  set({ picked: true, layer: 'ai', playing: false });
  loadCauvery();
  map.flyTo({ center: [78.69, 10.83], zoom: 12, pitch: 50, bearing: -15, duration: fast ? 1500 : 4000, padding: still, essential: true });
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

  useEffect(() => {  // loader counter, held at 90% until the map is ready
    const t0 = performance.now();
    let raf = 0;
    const f = (t: number) => {
      const k = Math.min((t - t0) / 2400, 1), cap = useStore.getState().ready ? 1 : 0.9;
      setPct(Math.round(Math.min(k, cap) * 100));
      if (!(k >= 1 && cap === 1)) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, []);
  useEffect(() => { if (pct >= 100 && phase === 'load') setPhase('ready'); }, [pct, phase]);

  useEffect(() => {
    Promise.all([2018, 2023].map((y) => fetch(`/api/stats/trichy_${y}`).then((r) => r.json())))
      .then((s) => setBuilt(s.map((c) => c.find((x: { name: string }) => x.name === 'Built-up')?.pct ?? 0))).catch(() => {});
  }, []);

  useEffect(() => { document.body.classList.toggle('story-on', live && phase === 'story'); }, [live, phase]);

  useEffect(() => {  // camera, layers and timeline follow the chapter
    if (!ready || phase !== 'story' || !live) return;
    const c = cams[chapter];
    map.flyTo({ center: [...c.center], zoom: chapter === 0 ? v.zoom : c.zoom, pitch: c.pitch, bearing: c.bearing,
      padding: { left: v.pad, top: 0, right: 0, bottom: 0 }, duration: 2800, essential: true });
    if (chapter >= 3) loadCauvery();
    set({ layer: 'ai', playing: chapter === 4, year: chapter === 4 ? 2018 : 2023 });
  }, [chapter, phase, ready, live]);

  const go = (i: number) => box.current?.scrollTo({ top: i * box.current.clientHeight, behavior: 'smooth' });
  const chapters: [string, string, string][] = [
    ['One planet.', 'Always changing.', 'Satellites see every field, forest and river. AI turns those pictures into change you can measure.'],
    ['From orbit to', 'India.', 'A subcontinent of farmland, forest, rivers and fast-growing cities.'],
    ['Tamil Nadu,', 'the Cauvery delta.', 'The state’s rice bowl is fed by one river.'],
    ['Trichy, where', 'the river splits.', 'Srirangam sits on an island between the Cauvery and the Kollidam.'],
    ['Six years.', 'One change map.', `Built-up land grows from ${built[0]}% to ${built[1]}% of the tile, 2018 to 2023 (synthetic demo data).`],
    ['Now,', 'your turn.', 'Draw an area, run change detection, export the report.'],
  ];

  return (<>
    <AnimatePresence>
      {live && phase !== 'story' && (
        <motion.div key="load" className="loader" exit={{ opacity: 0, transition: { duration: 0.9 } }}>
          <small>TerraWatch · Land Cover Change</small>
          <div className="count">{String(pct).padStart(3, '0')}</div>
          <p>Scanning Earth…</p>
          {phase === 'ready' && <motion.button initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} onClick={() => setPhase('story')}>Enter</motion.button>}
        </motion.div>
      )}
    </AnimatePresence>
    {live && phase === 'story' && (<>
      <div style={{ opacity: chapter === 0 ? 1 : 0, transition: 'opacity 1.2s' }}><div className="halo" style={{ left: v.cx, width: v.d * 1.25, height: v.d * 1.25 }} /></div>
      <div ref={box} className="story" onScroll={() => { const el = box.current!, i = Math.round(el.scrollTop / el.clientHeight); if (i !== useStore.getState().chapter) set({ chapter: i }); }}>
        {chapters.map(([a, b, text], i) => (
          <section key={a}>
            <motion.div className="chap" initial={{ opacity: 0, y: 60 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ root: box, amount: 0.5 }} transition={{ duration: 0.8 }}>
              <span className="label">0{i + 1} · Chapter</span>
              <h2>{a}<br /><em>{b}</em></h2>
              <p>{text}</p>
              {i === 0 && <span className="scroll-cue">Scroll ↓</span>}
              {i === 5 && <button className="cta" onClick={() => enter(false)}>Open the analysis tool →</button>}
            </motion.div>
          </section>
        ))}
      </div>
      <nav className="dots" aria-label="Chapters">{chapters.map(([a], i) => <button key={a} aria-label={`Chapter ${i + 1}`} className={i === chapter ? 'on' : ''} onClick={() => go(i)} />)}</nav>
      <div className="bignum">0{chapter + 1}<span>/06</span></div>
      <button className="skip" onClick={() => enter(true)}>Skip intro →</button>
    </>)}
  </>);
}
