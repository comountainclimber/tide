# TIDE

An atmospheric web-audio synth disguised as a glowing tide pool at midnight.
Six luminous voices drift in a real wave-equation fluid simulation. Tap to
awaken one; drag it through the water to shape its voice.

## Stack

- Vite 5 + React 18
- WebAudio (Oscillators, BiquadFilter, ConvolverNode for reverb, cross-fed
  delays, dynamics compressor)
- Canvas 2D (damped wave equation on a 160×90 grid, upscaled with bilinear
  filtering, per-orb radial halos, breath/key tinted gradient, mist + vignette)

## Run

```bash
npm install
npm run dev
```

Then open the printed URL (defaults to `http://localhost:5173`).

```bash
npm run build      # production bundle in dist/
npm run preview    # serve the built bundle
```

## Interactions

- **Tap an orb** to awaken / hush it. Audio context unlocks on the first tap
  (autoplay policy).
- **Drag an orb** through the water to shape its sound.
  - Horizontal position → filter cutoff (`left = muffled, right = bright`)
  - Vertical position → pitch (`top = high, bottom = low`), quantized to a
    pentatonic scale so nothing sounds sour.
- Voices that drift close to each other gently pull each other's tuning — the
  patch matrix is spatial.
- Three master sliders on the right, disguised as natural elements:
  - **DEPTH** — convolution reverb wet level
  - **DRIFT** — tape-style delay feedback
  - **MIST** — atmospheric low-pass on the master bus
- Top-right **TIDE** gauge shows the slow master breath LFO (one cycle every
  ~12s) and the current root key. The root drifts every ~75s, so a patch left
  alone will evolve on its own.
- The bottom-right **share state ↗** button copies a URL that fully reproduces
  your current patch (positions, awake voices, master settings) via the hash.
- The `i` button opens an info modal explaining the metaphor; `Esc` closes it.

## Layout

```
src/
├── main.jsx          ── React entry
├── App.jsx           ── UI: wordmark, breath gauge, controls, orbs, modal
├── tide.css          ── all styling
├── audio-engine.js   ── 6 voices + global FX bus
└── fluid.js          ── wave-equation surface + canvas renderer
```

## Origin

Implemented from a Claude Design handoff bundle. The original prototype lived
in a single HTML file with in-browser Babel. This repo is the same design
ported to a clean Vite + React project — visuals, audio, and interactions are
preserved 1:1.
