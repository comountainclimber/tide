<div align="center">

# TIDE

**an instrument disguised as weather**

[**Open the app →**](https://tide-livid.vercel.app)

[![Live: tide-livid.vercel.app](https://img.shields.io/badge/live-tide--livid.vercel.app-f4ede0?style=flat-square&labelColor=07060f)](https://tide-livid.vercel.app)
[![React 18](https://img.shields.io/badge/react-18-1a1a2e?style=flat-square&logo=react&logoColor=61dafb)](https://react.dev)
[![Vite 5](https://img.shields.io/badge/vite-5-1a1a2e?style=flat-square&logo=vite&logoColor=ffd062)](https://vitejs.dev)
[![Web Audio](https://img.shields.io/badge/web%20audio-api-1a1a2e?style=flat-square)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)

![TIDE — a peaceful tide pool of glowing voices at midnight](docs/screenshot.png)

</div>

---

A patient, atmospheric web-audio synth disguised as a glowing tide pool at
midnight. Six luminous voices drift in a real wave-equation fluid simulation.
Where they sit, what they touch, and how long they linger together is the
whole composition.

No play button. No knobs. No menus. Just a pool, six lights, and three
elements you can shape — **depth**, **drift**, and **mist**.

## How it feels

- **Tap** a sphere to wake it. Tap again to hush it.
- **Drag** it through the water to shape its voice — horizontal position is
  filter brightness, vertical position is pitch (quantized to a pentatonic
  scale so nothing sounds sour).
- Voices that drift close to each other gently **detune toward one another**,
  like real strings sympathizing across a soundboard. The patch matrix is
  spatial. Move them apart for cold intervals, together for warm beating.
- The whole pool **breathes** on a slow LFO (~12 s per cycle), swelling and
  receding the volume of every awake voice. Every ~75 seconds the underlying
  **key** drifts to a new tonal center, so a patch left alone will evolve on
  its own.
- The **share state ↗** button copies a URL that fully reproduces your patch —
  positions, awake voices, master settings.

## The six voices

| Sigil | Voice | Sound |
|---|---|---|
| `vespers` | **Sub** | triangle + sine fifth — the floor |
| `pelagic` | **Bell** | sine bell with an octave shimmer |
| `stratus` | **Air** | pink noise through a resonant band |
| `halcyon` | **Pad · TRI** | two detuned triangles, soft |
| `aurora` | **FM** | two-operator FM — chimes and bells |
| `murmur` | **Pad · SAW** | three detuned saws, lush |

## Master controls

| Control | What it does |
|---|---|
| **DEPTH** | Convolution reverb — how deep the room is |
| **DRIFT** | Tape-style cross-fed delay feedback |
| **MIST** | Atmospheric low-pass filter on the master bus |

## Stack

- **Vite 5** + **React 18** — no build-step gymnastics, just modules.
- **Web Audio API** — six voices (sub / bell / pink noise / pad-tri / FM / pad-saw)
  routed through a shared bus: per-voice biquad filter + gain → master dry +
  reverb (ConvolverNode with a generated impulse) + cross-fed ping-pong delay →
  master low-pass ("mist") → dynamics compressor → out.
- **Canvas 2D** — damped wave equation on a 160 × 90 grid, integrated each
  frame, bilinearly upscaled to the viewport, then composited with additive
  radial halos per orb, a top-down mist gradient, a vignette, and a base
  gradient whose hue subtly tracks the breath LFO and the current root key.
- **No backend.** Patch state lives entirely in `window.location.hash`,
  encoded base-36, so a shared link reproduces the full state offline.

## Run it locally

```bash
git clone git@github.com:comountainclimber/tide.git
cd tide
npm install
npm run dev
```

Open the printed URL (defaults to `http://localhost:5173`).

```bash
npm run build      # production bundle in dist/
npm run preview    # serve the built bundle
```

## Layout

```
src/
├── main.jsx          ── React entry (no StrictMode — would double-mount the AudioContext)
├── App.jsx           ── UI: wordmark, breath gauge, controls, orbs, info modal, URL state
├── tide.css          ── all styling
├── audio-engine.js   ── Engine + Voice + FX bus
└── fluid.js          ── Fluid (wave equation surface) + canvas renderer
```

## Deploy

Live at **[tide-livid.vercel.app](https://tide-livid.vercel.app)**. Any
static host works — Vercel, Netlify, GitHub Pages, etc. Just point it at the
repo and use:

```
build command:   npm run build
output dir:      dist
```

## Origin

Implemented from a Claude Design handoff bundle. The original prototype lived
in a single HTML file using in-browser Babel and namespaced globals on
`window.TIDE`. This repo is the same design ported to a clean Vite + React
project with ES-module bundling — visuals, audio, and interactions are
preserved 1:1.

---

<div align="center">
<sub>peaceful and atmospheric · tap, drag, listen · made with web audio + canvas + six lights</sub>
</div>
