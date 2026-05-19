// TIDE — atmospheric synth UI.
// The canvas (fluid + audio) is rendered behind. This file owns:
//  - drag interactions for orbs
//  - tiny editorial labels + ambient HUD
//  - persistence via URL hash
//  - the three master controls disguised as natural elements: DEPTH / DRIFT / MIST

import { useEffect, useRef, useState, useCallback } from 'react';
import { Engine } from './audio-engine.js';
import { Fluid, hueRGB } from './fluid.js';

// --- URL state ---------------------------------------------------------------
function encodeState(state) {
  // Compact: a=active bits, p=pos pairs (2 chars 0-99 each), m=master triplet
  const a = state.voices.map(v => (v.awake ? 1 : 0)).join('');
  const p = state.voices.map(v => {
    const xx = Math.round(v.x * 99).toString(36).padStart(2, '0');
    const yy = Math.round(v.y * 99).toString(36).padStart(2, '0');
    return xx + yy;
  }).join('');
  const m = [state.depth, state.drift, state.mist]
    .map(x => Math.round(x * 99).toString(36).padStart(2, '0'))
    .join('');
  return `a=${a}&p=${p}&m=${m}`;
}

function decodeState(hash) {
  try {
    const q = new URLSearchParams(hash.replace(/^#/, ''));
    const a = q.get('a') || '';
    const p = q.get('p') || '';
    const m = q.get('m') || '';
    return { a, p, m };
  } catch {
    return null;
  }
}

// --- Tiny components ---------------------------------------------------------

function Orb({ voice, breath, onPointerDown, isDragging }) {
  const { x, y, awake, currentGain, def } = voice;
  const { hue } = def;
  const size = 64 + (awake ? 8 : 0) + breath * 4;
  const core = awake ? currentGain * 4.5 : 0.0;
  const rgb = hueRGB(hue);
  const tint = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  return (
    <div
      className={'orb' + (awake ? ' awake' : '') + (isDragging ? ' dragging' : '')}
      style={{
        left: `calc(${x * 100}% - ${size / 2}px)`,
        top: `calc(${y * 100}% - ${size / 2}px)`,
        width: size,
        height: size,
        '--tint': tint,
        '--core': core,
      }}
      onPointerDown={(e) => onPointerDown(e, voice)}
    >
      <div className="orb-halo"></div>
      <div className="orb-ring"></div>
      <div className="orb-core"></div>
    </div>
  );
}

// A radial "tide" gauge that shows the master breath phase.
function BreathGauge({ breath, root }) {
  const r = 36;
  const c = 42;
  const angle = breath * Math.PI * 2 - Math.PI / 2;
  const ex = c + Math.cos(angle) * r * 0.78;
  const ey = c + Math.sin(angle) * r * 0.78;
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const noteName = NAMES[root % 12];
  return (
    <div className="breath-gauge">
      <svg width="84" height="84" viewBox="0 0 84 84">
        <circle cx={c} cy={c} r={r} fill="none" stroke="rgba(244,237,224,.12)" strokeWidth="1" />
        <circle cx={c} cy={c} r={r * 0.78} fill="none" stroke="rgba(244,237,224,.06)" strokeWidth="1" strokeDasharray="2 3" />
        <line x1={c} y1={c} x2={ex} y2={ey} stroke="rgba(244,237,224,.55)" strokeWidth="1" />
        <circle cx={ex} cy={ey} r="2" fill="#f4ede0" />
      </svg>
      <div className="breath-label">
        <div className="bl-row"><span>TIDE</span><span className="num">{Math.round(breath * 100).toString().padStart(2, '0')}</span></div>
        <div className="bl-row"><span>KEY</span><span className="num">{noteName}</span></div>
      </div>
    </div>
  );
}

// A "natural element" slider: a thin vertical column with a draggable bead.
function NaturalSlider({ label, sub, value, onChange, vertical = true }) {
  const ref = useRef(null);
  const [dragging, setDragging] = useState(false);

  const update = useCallback((e) => {
    const r = ref.current.getBoundingClientRect();
    const v = vertical
      ? 1 - Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))
      : Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    onChange(v);
  }, [vertical, onChange]);

  const onPD = (e) => {
    e.preventDefault();
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    update(e);
  };
  const onPM = (e) => {
    if (!dragging) return;
    update(e);
  };
  const onPU = (e) => {
    setDragging(false);
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* no-op */ }
  };

  return (
    <div className={'nslider ' + (vertical ? 'vert' : 'horz') + (dragging ? ' active' : '')}>
      <div className="ns-label">
        <span className="ns-name">{label}</span>
        <span className="ns-num">{Math.round(value * 99).toString().padStart(2, '0')}</span>
      </div>
      <div
        className="ns-track"
        ref={ref}
        onPointerDown={onPD}
        onPointerMove={onPM}
        onPointerUp={onPU}
        onPointerCancel={onPU}
      >
        <div className="ns-fill" style={{ height: `${value * 100}%` }}></div>
        <div className="ns-bead" style={{ bottom: `calc(${value * 100}% - 6px)` }}></div>
        {[0.25, 0.5, 0.75].map(t => (
          <div key={t} className="ns-tick" style={{ bottom: `${t * 100}%` }}></div>
        ))}
      </div>
      <div className="ns-sub">{sub}</div>
    </div>
  );
}

// Top-corner brand
function Wordmark() {
  return (
    <div className="wordmark">
      <span className="wm-name">TIDE</span>
      <span className="wm-sep" aria-hidden="true">|</span>
      <span className="wm-meta">atmospheric synthesis</span>
    </div>
  );
}

function InfoModal({ onClose }) {
  return (
    <div className="info-scrim" onClick={onClose}>
      <div className="info-modal" onClick={(e) => e.stopPropagation()}>
        <button className="info-close" aria-label="close" onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 14 14">
            <path d="M2 2 L12 12 M12 2 L2 12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        </button>

        <div className="info-head">
          <div className="info-eyebrow">an instrument disguised as weather</div>
          <h2 className="info-title">TIDE</h2>
          <p className="info-lede">
            A patient, atmospheric synth. Six luminous voices drift in a pool of water.
            Where they sit, what they touch, and how long they linger together is the
            whole composition.
          </p>
        </div>

        <div className="info-body">
          <section>
            <h3>The pool</h3>
            <p>
              Each glowing sphere is a voice. <b>Tap</b> one to awaken it; tap again to
              hush it. <b>Drag</b> it through the water to shape its sound — horizontal
              position changes the filter (left = muffled, right = bright), vertical
              position changes the pitch (top = high, bottom = low). Pitch is quantized
              to a pentatonic scale so nothing sounds sour.
            </p>
          </section>

          <section>
            <h3>The six voices</h3>
            <dl className="voice-list">
              <div><dt>Sub</dt><dd>triangle + sine fifth — the floor</dd></div>
              <div><dt>Bell</dt><dd>sine bell with an octave shimmer</dd></div>
              <div><dt>Air</dt><dd>pink noise through a resonant band</dd></div>
              <div><dt>Pad · TRI</dt><dd>two detuned triangles, soft</dd></div>
              <div><dt>FM</dt><dd>two-operator FM — chimes and bells</dd></div>
              <div><dt>Pad · SAW</dt><dd>three detuned saws, lush</dd></div>
            </dl>
          </section>

          <section>
            <h3>Currents between voices</h3>
            <p>
              When two awake voices drift close to each other, they gently pull each
              other's tuning — like real strings sympathizing across a soundboard.
              The patch matrix is spatial. Move them apart for cold intervals, together
              for warm beating.
            </p>
          </section>

          <section>
            <h3>Master controls</h3>
            <dl className="voice-list">
              <div><dt>Depth</dt><dd>reverb — how deep the room is</dd></div>
              <div><dt>Drift</dt><dd>tape-style delay feedback</dd></div>
              <div><dt>Mist</dt><dd>atmospheric low-pass on the bus</dd></div>
            </dl>
          </section>

          <section>
            <h3>The breath</h3>
            <p>
              The dial in the top-right shows the tide — a slow LFO (~12s per cycle)
              that swells and recedes the volume of every awake voice. Every ~75
              seconds the underlying root <span className="mono">KEY</span> drifts to
              a new tonal center, so a patch left alone will evolve on its own.
            </p>
          </section>

          <section>
            <h3>Share</h3>
            <p>
              Press <span className="pill">share state ↗</span> to copy a URL that
              reproduces your exact patch — positions, awake voices, master settings.
            </p>
          </section>
        </div>

        <div className="info-foot">
          <span>esc to close</span>
          <span>tide · {new Date().getFullYear()}</span>
        </div>
      </div>
    </div>
  );
}

// Tiny per-root color shift applied to the background gradient. Subtle
// offsets in RGB (±5 ish) — enough to feel a different mood without being a
// theme change.
function keyTintForRoot(midi) {
  const pc = ((midi % 12) + 12) % 12;
  const map = {
    0:  [ 5, -1, -2],  // C  — warm pink-violet
    2:  [-3,  2,  2],  // D  — teal
    4:  [ 4,  1, -4],  // E  — amber-indigo
    7:  [-5,  3,  0],  // G  — cool cyan-green
    9:  [-2, -3,  4],  // A  — deep blue-violet
  };
  return map[pc] || [0, 0, 0];
}

// Used while engine is still initializing (frame 0)
function seedVoices() {
  return [
    { x: 0.30, y: 0.78, awake: false, def: { hue: 268, id: 'vespers' } },
    { x: 0.55, y: 0.58, awake: false, def: { hue: 198, id: 'pelagic' } },
    { x: 0.70, y: 0.20, awake: false, def: { hue: 220, id: 'stratus' } },
    { x: 0.22, y: 0.42, awake: false, def: { hue: 332, id: 'halcyon' } },
    { x: 0.74, y: 0.65, awake: false, def: { hue: 158, id: 'aurora' } },
    { x: 0.45, y: 0.30, awake: false, def: { hue: 28,  id: 'murmur' } },
  ];
}

// --- Main app ---------------------------------------------------------------

export default function App() {
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const fluidRef = useRef(null);
  const [, setTick] = useState(0);
  const [dragId, setDragId] = useState(null);
  const [breath, setBreath] = useState(0.5);
  const [depth, setDepth] = useState(0.55);
  const [drift, setDrift] = useState(0.35);
  const [mist, setMist] = useState(0.50);
  const [, setHasAwoken] = useState(false);
  const [shareFlash, setShareFlash] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  // Esc closes the info modal
  useEffect(() => {
    if (!infoOpen) return;
    const h = (e) => { if (e.key === 'Escape') setInfoOpen(false); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [infoOpen]);

  // Initialize engine + fluid lazily after first paint
  useEffect(() => {
    const engine = new Engine();
    engineRef.current = engine;
    // AudioContext starts suspended (autoplay policy) — first tap calls resume().
    try { engine.init(); } catch (e) { /* will retry on first tap */ }
    const fluid = new Fluid(canvasRef.current);
    fluidRef.current = fluid;

    // Apply master URL state immediately (orb state is applied once voices exist)
    const dec = decodeState(window.location.hash);
    if (dec && dec.m && dec.m.length >= 6) {
      const d1 = parseInt(dec.m.slice(0, 2), 36) / 99;
      const d2 = parseInt(dec.m.slice(2, 4), 36) / 99;
      const d3 = parseInt(dec.m.slice(4, 6), 36) / 99;
      if (!isNaN(d1)) setDepth(d1);
      if (!isNaN(d2)) setDrift(d2);
      if (!isNaN(d3)) setMist(d3);
    }

    let last = performance.now();
    let raf;
    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const e = engineRef.current;
      const f = fluidRef.current;
      const orbs = (e && e.voices.length ? e.voices : seedVoices()).map(v => ({
        x: v.x, y: v.y, hue: v.def?.hue ?? v.hue,
        glow: e ? (v.currentGain * 5 + (v.awake ? 0.15 : 0)) : (v.awake ? 0.3 : 0),
      }));
      if (f) {
        if (e) {
          for (const v of e.voices) {
            if (!v.awake) continue;
            const amp = v.currentGain;
            if (amp > 0.005) {
              const k = 0.65 + Math.sin(now / 1000 * 4 + v.def.hue) * 0.4;
              f.poke(v.x, v.y, amp * 0.06 * k);
            }
          }
        }
        f.step(dt);
        const tint = e ? keyTintForRoot(e.currentRoot) : [0, 0, 0];
        f.render(orbs, e ? e.breath : 0.5, mistRef.current, tint);
      }
      setBreath(e ? e.breath : 0.5);
      setTick(t => (t + 1) & 0xffff);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      fluid.destroy();
      engine.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Apply URL voice state after engine builds voices (one-shot)
  const appliedHashRef = useRef(false);
  useEffect(() => {
    if (appliedHashRef.current) return;
    const e = engineRef.current;
    if (!e || !e.voices.length) return;
    appliedHashRef.current = true;
    const dec = decodeState(window.location.hash);
    if (!dec) return;
    if (dec.a) {
      for (let i = 0; i < e.voices.length; i++) {
        if (dec.a[i] === '1') e.voices[i].awaken(true);
      }
      if (dec.a.includes('1')) setHasAwoken(true);
    }
    if (dec.p && dec.p.length >= e.voices.length * 4) {
      for (let i = 0; i < e.voices.length; i++) {
        const xx = parseInt(dec.p.slice(i * 4, i * 4 + 2), 36) / 99;
        const yy = parseInt(dec.p.slice(i * 4 + 2, i * 4 + 4), 36) / 99;
        if (!isNaN(xx) && !isNaN(yy)) e.voices[i].setPos(xx, yy);
      }
    }
  });

  // Apply master values to engine
  useEffect(() => { engineRef.current?.setDepth(depth); }, [depth]);
  useEffect(() => { engineRef.current?.setDrift(drift); }, [drift]);
  const mistRef = useRef(mist);
  useEffect(() => {
    mistRef.current = mist;
    engineRef.current?.setMist(mist);
  }, [mist]);

  // Voice drag
  const dragState = useRef(null);
  const onOrbPointerDown = useCallback((e, voice) => {
    e.stopPropagation();
    e.preventDefault();
    const eng = engineRef.current;
    eng.init();
    eng.resume();
    dragState.current = {
      voice,
      id: voice.def.id,
      startX: e.clientX, startY: e.clientY,
      origX: voice.x, origY: voice.y,
      moved: false,
      pointerId: e.pointerId,
    };
    setDragId(voice.def.id);
    e.currentTarget.setPointerCapture(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e) => {
    const d = dragState.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / window.innerWidth;
    const dy = (e.clientY - d.startY) / window.innerHeight;
    if (Math.abs(dx) > 0.005 || Math.abs(dy) > 0.005) d.moved = true;
    const nx = Math.max(0.04, Math.min(0.96, d.origX + dx));
    const ny = Math.max(0.06, Math.min(0.94, d.origY + dy));
    d.voice.setPos(nx, ny);
    setTick(t => (t + 1) & 0xffff);
  }, []);

  const onPointerUp = useCallback(() => {
    const d = dragState.current;
    if (!d) return;
    if (!d.moved) {
      d.voice.awaken(!d.voice.awake);
      setHasAwoken(true);
    }
    dragState.current = null;
    setDragId(null);
  }, []);

  // Share state to URL
  useEffect(() => {
    const writeURL = () => {
      const e = engineRef.current;
      if (!e) return;
      const s = encodeState({
        voices: e.voices,
        depth, drift, mist,
      });
      history.replaceState(null, '', '#' + s);
    };
    const t = setInterval(writeURL, 1200);
    return () => clearInterval(t);
  }, [depth, drift, mist]);

  const onShare = async () => {
    const e = engineRef.current;
    if (e) {
      const s = encodeState({ voices: e.voices, depth, drift, mist });
      history.replaceState(null, '', '#' + s);
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShareFlash(true);
      setTimeout(() => setShareFlash(false), 1500);
    } catch { /* clipboard unavailable */ }
  };

  const engine = engineRef.current;
  const voices = engine?.voices ?? [];

  return (
    <div
      className="tide-root"
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <canvas ref={canvasRef} className="fluid-canvas"></canvas>

      <div className="overlay">
        <Wordmark />

        <div className="readouts">
          <button
            className="info-btn"
            aria-label="About TIDE"
            onClick={() => setInfoOpen(true)}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <circle cx="7" cy="7" r="6" stroke="currentColor" strokeWidth="1" />
              <circle cx="7" cy="3.6" r="0.9" fill="currentColor" />
              <path d="M7 6 V10.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          </button>
          <BreathGauge breath={breath} root={engine?.currentRoot ?? 36} />
        </div>

        {infoOpen && <InfoModal onClose={() => setInfoOpen(false)} />}

        <div className="controls">
          <NaturalSlider label="DEPTH" sub="reverb" value={depth} onChange={setDepth} />
          <NaturalSlider label="DRIFT" sub="delay"  value={drift} onChange={setDrift} />
          <NaturalSlider label="MIST"  sub="filter" value={mist}  onChange={setMist} />
        </div>

        <div className="bottom-bar">
          <div className="legend">
            <span className="leg-bit"><kbd>tap</kbd> awaken</span>
            <span className="leg-bit"><kbd>drag</kbd> shape voice</span>
            <span className="leg-bit">
              <kbd className="arrow">
                <svg width="14" height="10" viewBox="0 0 14 10" fill="none">
                  <path d="M1 5 L4 2 M1 5 L4 8 M1 5 H13 M13 5 L10 2 M13 5 L10 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </kbd>
              filter
            </span>
            <span className="leg-bit">
              <kbd className="arrow">
                <svg width="10" height="14" viewBox="0 0 10 14" fill="none">
                  <path d="M5 1 L2 4 M5 1 L8 4 M5 1 V13 M5 13 L2 10 M5 13 L8 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </kbd>
              pitch
            </span>
          </div>
          <button className={'share ' + (shareFlash ? 'flash' : '')} onClick={onShare}>
            {shareFlash ? 'link copied' : 'share state ↗'}
          </button>
        </div>

        {voices.map(v => (
          <Orb
            key={v.def.id}
            voice={v}
            breath={breath}
            onPointerDown={onOrbPointerDown}
            isDragging={dragId === v.def.id}
          />
        ))}
      </div>
    </div>
  );
}
