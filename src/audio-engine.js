// TIDE audio engine — 6 voices + global FX bus.
// All voices route through: filter → gain → master bus → reverb/delay → compressor → out.
// No play button; audio context starts on first user gesture.

// Pentatonic scale (in semitones from root) — never sounds sour.
const PENT = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22];
// Root keeps drifting around so the piece evolves.
const ROOTS = [33, 36, 38, 40, 43]; // A1, C2, D2, E2, G2 (MIDI)

function midiToFreq(n) { return 440 * Math.pow(2, (n - 69) / 12); }

// ---- Reverb impulse (generated) ----
function makeReverbImpulse(ctx, seconds = 4, decay = 2.5) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
    }
  }
  return buf;
}

// ---- Noise source ----
function makeNoiseBuffer(ctx, color = 'pink', seconds = 4) {
  const rate = ctx.sampleRate;
  const len = rate * seconds;
  const buf = ctx.createBuffer(1, len, rate);
  const d = buf.getChannelData(0);
  if (color === 'white') {
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  } else if (color === 'pink') {
    // Paul Kellet's pink noise
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else { // brown
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    }
  }
  return buf;
}

// ---- Voice class ----
class Voice {
  constructor(engine, def) {
    this.engine = engine;
    this.ctx = engine.ctx;
    this.def = def;
    this.x = def.defaultX;
    this.y = def.defaultY;
    this.awake = false;
    this.targetGain = 0;
    this.currentGain = 0;
    this.detune = 0;
    this._buildNodes();
  }

  _buildNodes() {
    const ctx = this.ctx;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = this.def.filterType || 'lowpass';
    this.filter.Q.value = this.def.Q || 1;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.filter.connect(this.gain);
    this.dryOut = ctx.createGain(); this.dryOut.gain.value = 0.7;
    this.wetReverb = ctx.createGain(); this.wetReverb.gain.value = 0.6;
    this.wetDelay = ctx.createGain(); this.wetDelay.gain.value = 0.3;
    this.gain.connect(this.dryOut).connect(this.engine.dryBus);
    this.gain.connect(this.wetReverb).connect(this.engine.reverbSend);
    this.gain.connect(this.wetDelay).connect(this.engine.delaySend);

    this.sources = [];
    const kind = this.def.kind;
    if (kind === 'sub') {
      const a = ctx.createOscillator(); a.type = 'triangle';
      const b = ctx.createOscillator(); b.type = 'sine';
      b.detune.value = 1200 - 700;
      a.connect(this.filter); b.connect(this.filter);
      this.sources.push(a, b);
    } else if (kind === 'bell') {
      const a = ctx.createOscillator(); a.type = 'sine';
      const b = ctx.createOscillator(); b.type = 'sine';
      b.detune.value = 1200;
      const bGain = ctx.createGain(); bGain.gain.value = 0.25;
      a.connect(this.filter);
      b.connect(bGain).connect(this.filter);
      this.sources.push(a, b);
    } else if (kind === 'pad-saw') {
      const a = ctx.createOscillator(); a.type = 'sawtooth';
      const b = ctx.createOscillator(); b.type = 'sawtooth';
      b.detune.value = 7;
      const c = ctx.createOscillator(); c.type = 'sawtooth';
      c.detune.value = -9;
      const g = ctx.createGain(); g.gain.value = 0.33;
      a.connect(g); b.connect(g); c.connect(g);
      g.connect(this.filter);
      this.sources.push(a, b, c);
    } else if (kind === 'pad-tri') {
      const a = ctx.createOscillator(); a.type = 'triangle';
      const b = ctx.createOscillator(); b.type = 'triangle';
      b.detune.value = 5;
      const g = ctx.createGain(); g.gain.value = 0.5;
      a.connect(g); b.connect(g);
      g.connect(this.filter);
      this.sources.push(a, b);
    } else if (kind === 'noise') {
      const src = ctx.createBufferSource();
      src.buffer = makeNoiseBuffer(ctx, this.def.noiseColor || 'pink');
      src.loop = true;
      src.connect(this.filter);
      this.sources.push(src);
    } else if (kind === 'fm') {
      const carrier = ctx.createOscillator(); carrier.type = 'sine';
      const mod = ctx.createOscillator(); mod.type = 'sine';
      const modGain = ctx.createGain(); modGain.gain.value = 200;
      mod.connect(modGain).connect(carrier.frequency);
      carrier.connect(this.filter);
      this.sources.push(carrier, mod);
      this._fmMod = mod;
      this._fmModGain = modGain;
    }
  }

  start() {
    this.sources.forEach(s => { try { s.start(); } catch (e) { /* already started */ } });
  }

  awaken(on) {
    this.awake = on;
    this.targetGain = on ? this._gainCeiling() : 0;
  }

  _gainCeiling() {
    const map = { sub: 0.35, bell: 0.28, 'pad-saw': 0.18, 'pad-tri': 0.22, noise: 0.16, fm: 0.22 };
    return (map[this.def.kind] || 0.22);
  }

  setPos(x, y) { this.x = x; this.y = y; }

  // Snap a continuous Y value to a pentatonic frequency.
  _pitchedFreq() {
    const yInv = 1 - this.y;
    const range = this.def.range || 24;
    const semi = Math.round(yInv * range / 2) * 2;
    const root = this.engine.currentRoot + (this.def.octaveOffset || 0) * 12;
    const target = semi;
    let best = 0, bestDist = 1e9;
    for (let oct = -1; oct <= 3; oct++) {
      for (const p of PENT) {
        const v = p + oct * 12;
        const d = Math.abs(v - target);
        if (d < bestDist) { bestDist = d; best = v; }
      }
    }
    return midiToFreq(root + best);
  }

  tick(dt, breath) {
    const breathMul = 0.55 + 0.45 * breath;
    const tg = this.targetGain * breathMul;
    this.currentGain += (tg - this.currentGain) * Math.min(1, dt * 1.6);
    this.gain.gain.setTargetAtTime(this.currentGain, this.ctx.currentTime, 0.05);

    // Filter cutoff from X: 0→muffled, 1→bright
    const cutoff = 80 * Math.pow(70, this.x);
    this.filter.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.08);

    if (this.def.kind !== 'noise') {
      const freq = this._pitchedFreq();
      for (const s of this.sources) {
        if (s.frequency) {
          s.frequency.setTargetAtTime(freq * (this.def.freqMul || 1), this.ctx.currentTime, 0.15);
        }
      }
      for (const s of this.sources) {
        if (s.detune) {
          const base = s.__baseDetune ?? s.detune.value;
          if (s.__baseDetune == null) s.__baseDetune = base;
          s.detune.setTargetAtTime(s.__baseDetune + this.detune, this.ctx.currentTime, 0.2);
        }
      }
      if (this._fmModGain) {
        this._fmModGain.gain.setTargetAtTime(80 + (1 - this.y) * 600, this.ctx.currentTime, 0.2);
        if (this._fmMod && this._fmMod.frequency) {
          const ratio = 1.5 + this.x * 1.5;
          this._fmMod.frequency.setTargetAtTime(this._pitchedFreq() * ratio, this.ctx.currentTime, 0.2);
        }
      }
    }
  }
}

export class Engine {
  constructor() {
    this.ctx = null;
    this.voices = [];
    this.currentRoot = ROOTS[1];
    this._rootIndex = 1;
    this._lastRootChange = 0;
    this._lastTick = 0;
    this.breath = 0;
    this.depth = 0.55;
    this.drift = 0.35;
    this.mist = 0.5;
  }

  init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this._buildBus();
    this._buildVoices();
    this._lastTick = performance.now();
    this._loop();
  }

  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); }

  destroy() {
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this.ctx) {
      try { this.ctx.close(); } catch (e) { /* no-op */ }
    }
  }

  _buildBus() {
    const ctx = this.ctx;
    this.dryBus = ctx.createGain(); this.dryBus.gain.value = 0.85;
    this.reverbSend = ctx.createGain(); this.reverbSend.gain.value = 1;
    this.delaySend = ctx.createGain(); this.delaySend.gain.value = 1;

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = makeReverbImpulse(ctx, 5.5, 2.0);
    this.reverbWet = ctx.createGain(); this.reverbWet.gain.value = this.depth;
    this.reverbSend.connect(this.reverb).connect(this.reverbWet);

    // Delay (tape-ish ping-pong via two delays w/ cross feedback)
    this.delayL = ctx.createDelay(2.0); this.delayL.delayTime.value = 0.42;
    this.delayR = ctx.createDelay(2.0); this.delayR.delayTime.value = 0.61;
    this.delayFb = ctx.createGain(); this.delayFb.gain.value = this.drift;
    this.delayWet = ctx.createGain(); this.delayWet.gain.value = 0.6;
    this.delaySend.connect(this.delayL);
    this.delayL.connect(this.delayR);
    this.delayR.connect(this.delayFb);
    this.delayFb.connect(this.delayL);
    this.delayL.connect(this.delayWet);
    this.delayR.connect(this.delayWet);

    // Master color/atmosphere filter
    this.mistFilter = ctx.createBiquadFilter();
    this.mistFilter.type = 'lowpass';
    this.mistFilter.frequency.value = 12000;
    this.mistFilter.Q.value = 0.3;

    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16;
    this.comp.ratio.value = 3;
    this.comp.attack.value = 0.02;
    this.comp.release.value = 0.25;
    this.master = ctx.createGain(); this.master.gain.value = 0.85;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.8;
    this.analyserData = new Uint8Array(this.analyser.frequencyBinCount);

    this.dryBus.connect(this.mistFilter);
    this.reverbWet.connect(this.mistFilter);
    this.delayWet.connect(this.mistFilter);
    this.mistFilter.connect(this.comp);
    this.comp.connect(this.master);
    this.master.connect(this.analyser);
    this.master.connect(ctx.destination);
  }

  _buildVoices() {
    const defs = [
      { id: 'vespers', name: 'Vespers', kind: 'sub',     hue: 268, defaultX: 0.30, defaultY: 0.78, octaveOffset: -1, range: 12 },
      { id: 'pelagic', name: 'Pelagic', kind: 'bell',    hue: 198, defaultX: 0.55, defaultY: 0.58, range: 24 },
      { id: 'stratus', name: 'Stratus', kind: 'noise',   hue: 220, defaultX: 0.70, defaultY: 0.20, noiseColor: 'pink', filterType: 'bandpass', Q: 4 },
      { id: 'halcyon', name: 'Halcyon', kind: 'pad-tri', hue: 332, defaultX: 0.22, defaultY: 0.42, range: 24 },
      { id: 'aurora',  name: 'Aurora',  kind: 'fm',      hue: 158, defaultX: 0.74, defaultY: 0.65, range: 24 },
      { id: 'murmur',  name: 'Murmur',  kind: 'pad-saw', hue: 28,  defaultX: 0.45, defaultY: 0.30, range: 24 },
    ];
    this.voices = defs.map(d => new Voice(this, d));
    this.voices.forEach(v => v.start());
  }

  setDepth(v) { this.depth = v; if (this.reverbWet) this.reverbWet.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1); }
  setDrift(v) { this.drift = v; if (this.delayFb) this.delayFb.gain.setTargetAtTime(v * 0.78, this.ctx.currentTime, 0.1); }
  setMist(v) {
    this.mist = v;
    if (this.mistFilter) {
      const f = 400 * Math.pow(35, 1 - v); // mist↑ → cutoff↓
      this.mistFilter.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.15);
    }
  }

  _loop = () => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this._lastTick) / 1000);
    this._lastTick = now;

    // Breath LFO ~0.08 Hz
    const t = now / 1000;
    this.breath = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 0.08);

    // Root drift every ~75 s
    if (now - this._lastRootChange > 75000) {
      this._lastRootChange = now;
      this._rootIndex = (this._rootIndex + 1) % ROOTS.length;
      this.currentRoot = ROOTS[this._rootIndex];
    }

    // Neighbor coupling: voices near each other gently detune toward each other
    for (let i = 0; i < this.voices.length; i++) {
      let pull = 0;
      const a = this.voices[i];
      if (!a.awake) { a.detune = 0; continue; }
      for (let j = 0; j < this.voices.length; j++) {
        if (i === j) continue;
        const b = this.voices[j];
        if (!b.awake) continue;
        const dx = a.x - b.x, dy = a.y - b.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < 0.25) pull += (0.25 - d) * 60 * Math.sign(b.y - a.y);
      }
      a.detune = pull;
    }

    for (const v of this.voices) v.tick(dt, this.breath);

    if (this.analyser) this.analyser.getByteFrequencyData(this.analyserData);

    this._raf = requestAnimationFrame(this._loop);
  };
}
