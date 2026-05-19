// Fluid surface — damped wave equation on a coarse grid, rendered with bilinear
// sampling + per-orb radial glows overlaid on top. Orbs continuously inject ripple
// energy proportional to their voice's amplitude.

export class Fluid {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cols = 160;
    this.rows = 90;
    this.h = new Float32Array(this.cols * this.rows);
    this.v = new Float32Array(this.cols * this.rows);
    this._tmp = new Float32Array(this.cols * this.rows);
    this._frame = 0;
    this._dpr = Math.min(2, window.devicePixelRatio || 1);
    // Smoothed RGB offsets applied to base gradient. Driven by current key.
    this.keyTint = [0, 0, 0];
    this._resize();
    this._onResize = () => this._resize();
    window.addEventListener('resize', this._onResize);
    this._off = document.createElement('canvas');
    this._off.width = this.cols;
    this._off.height = this.rows;
    this._offCtx = this._off.getContext('2d');
    this._img = this._offCtx.createImageData(this.cols, this.rows);
  }

  destroy() {
    window.removeEventListener('resize', this._onResize);
  }

  _resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.canvas.width = w * this._dpr;
    this.canvas.height = h * this._dpr;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.W = w; this.H = h;
  }

  idx(i, j) { return j * this.cols + i; }

  // x,y in 0..1 — drop a ripple
  poke(x, y, amount) {
    const i = Math.max(1, Math.min(this.cols - 2, Math.floor(x * this.cols)));
    const j = Math.max(1, Math.min(this.rows - 2, Math.floor(y * this.rows)));
    for (let dj = -2; dj <= 2; dj++) {
      for (let di = -2; di <= 2; di++) {
        const w = Math.exp(-(di * di + dj * dj) / 2);
        this.h[this.idx(i + di, j + dj)] += amount * w;
      }
    }
  }

  step(_dt) {
    const cols = this.cols, rows = this.rows;
    const h = this.h, v = this.v;
    const c = 0.22;   // wave speed factor
    const damp = 0.992;
    for (let j = 1; j < rows - 1; j++) {
      for (let i = 1; i < cols - 1; i++) {
        const k = j * cols + i;
        const avg = (h[k - 1] + h[k + 1] + h[k - cols] + h[k + cols]) * 0.25;
        v[k] = (v[k] + (avg - h[k]) * c) * damp;
      }
    }
    for (let k = 0; k < h.length; k++) h[k] += v[k];
  }

  // Render. orbs: [{x,y,hue,glow}]
  render(orbs, breath, mist, keyTintTarget) {
    const cols = this.cols, rows = this.rows;
    const img = this._img.data;
    const h = this.h;
    // Smooth lerp toward the target key tint (slow — keys drift every ~75s)
    if (keyTintTarget) {
      for (let i = 0; i < 3; i++) {
        this.keyTint[i] += (keyTintTarget[i] - this.keyTint[i]) * 0.025;
      }
    }
    const kr = this.keyTint[0], kg = this.keyTint[1], kb = this.keyTint[2];
    // Breath tint: warmer at high tide, cooler at low tide.
    const bShift = breath - 0.5;
    const br = bShift * 5;
    const bg = bShift * 3;
    const bb = -bShift * 4;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        const u = i / cols, v = j / rows;
        let r = 12 + v * 6 + kr + br;
        let g = 10 + v * 8 + kg + bg;
        let b = 28 + (1 - v) * 18 + kb + bb;
        let tintR = 0, tintG = 0, tintB = 0, tintW = 0;
        for (let oi = 0; oi < orbs.length; oi++) {
          const o = orbs[oi];
          const dx = u - o.x, dy = v - o.y;
          const d2 = dx * dx + dy * dy;
          const w = Math.exp(-d2 * 22) * (0.35 + o.glow * 1.2);
          const c = hueRGB(o.hue);
          tintR += c[0] * w; tintG += c[1] * w; tintB += c[2] * w; tintW += w;
        }
        if (tintW > 0) {
          r += tintR * 0.18;
          g += tintG * 0.18;
          b += tintB * 0.18;
        }
        const hh = h[k];
        const ripple = Math.tanh(hh * 1.4);
        // specular highlight on positive ripples
        r += ripple * 26;
        g += ripple * 30;
        b += ripple * 40;
        const lift = (breath - 0.5) * 5;
        r += lift; g += lift; b += lift;

        const p = k * 4;
        img[p] = clamp255(r);
        img[p + 1] = clamp255(g);
        img[p + 2] = clamp255(b);
        img[p + 3] = 255;
      }
    }
    this._offCtx.putImageData(this._img, 0, 0);

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this._dpr, this._dpr);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, this.W, this.H);
    ctx.drawImage(this._off, 0, 0, this.W, this.H);

    ctx.globalCompositeOperation = 'lighter';
    for (const o of orbs) {
      const x = o.x * this.W, y = o.y * this.H;
      const r = 220 + o.glow * 260;
      const c = hueRGB(o.hue);
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      const a = 0.05 + o.glow * 0.22;
      grad.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${a})`);
      grad.addColorStop(0.4, `rgba(${c[0]},${c[1]},${c[2]},${a * 0.4})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Mist overlay (top-down fog tied to master 'mist' value)
    ctx.globalCompositeOperation = 'source-over';
    const mistAlpha = 0.18 + mist * 0.22;
    const mistGrad = ctx.createLinearGradient(0, 0, 0, this.H);
    mistGrad.addColorStop(0, `rgba(8,6,18,${mistAlpha})`);
    mistGrad.addColorStop(0.5, `rgba(8,6,18,${mistAlpha * 0.35})`);
    mistGrad.addColorStop(1, `rgba(8,6,18,0)`);
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, 0, this.W, this.H);

    // Vignette
    const vg = ctx.createRadialGradient(
      this.W / 2, this.H / 2, Math.min(this.W, this.H) * 0.4,
      this.W / 2, this.H / 2, Math.max(this.W, this.H) * 0.75
    );
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, this.W, this.H);

    ctx.restore();
    this._frame++;
  }
}

function clamp255(v) { return v < 0 ? 0 : v > 255 ? 255 : v | 0; }

export function hueRGB(h) {
  // hue 0..360 → soft pastel rgb
  const s = 0.55, l = 0.68;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (h % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0, g = 0, b = 0;
  if (hp < 1)      { r = c; g = x; }
  else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; }
  else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; }
  else             { r = c; b = x; }
  const m = l - c / 2;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
