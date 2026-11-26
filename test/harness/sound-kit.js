'use strict';
/*
 * A small signal-processing kit for game-sounds.html: decoding a recording,
 * short-time spectra and back, a WAV writer, and pictures (waveform above,
 * spectrogram below) to judge the result by eye.
 */
const RATE = 44100;

const DSP = (() => {
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let t = re[i];
        re[i] = re[j];
        re[j] = t;
        t = im[i];
        im[i] = im[j];
        im[j] = t;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (-2 * Math.PI) / len;
      const wr = Math.cos(ang);
      const wi = Math.sin(ang);
      const half = len >> 1;
      for (let i = 0; i < n; i += len) {
        let cr = 1;
        let ci = 0;
        for (let k = 0; k < half; k++) {
          const a = i + k;
          const b = a + half;
          const vr = re[b] * cr - im[b] * ci;
          const vi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - vr;
          im[b] = im[a] - vi;
          re[a] += vr;
          im[a] += vi;
          const ncr = cr * wr - ci * wi;
          ci = cr * wi + ci * wr;
          cr = ncr;
        }
      }
    }
  }

  function ifft(re, im) {
    const n = re.length;
    for (let i = 0; i < n; i++) im[i] = -im[i];
    fft(re, im);
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] = -im[i] / n;
    }
  }

  const hann = (n) => {
    const w = new Float32Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    return w;
  };

  /** Short-time spectra: { re[], im[], mag[] } per frame, frames `hop` apart, window `size`. */
  function stft(x, size, hop) {
    const w = hann(size);
    const frames = [];
    const pad = size; // so the first and last samples get full overlap
    const n = Math.ceil((x.length + pad) / hop);
    for (let f = 0; f < n; f++) {
      const start = f * hop - pad / 2;
      const re = new Float32Array(size);
      const im = new Float32Array(size);
      for (let i = 0; i < size; i++) {
        const s = start + i;
        re[i] = s >= 0 && s < x.length ? x[s] * w[i] : 0;
      }
      fft(re, im);
      const mag = new Float32Array(size / 2 + 1);
      for (let k = 0; k <= size / 2; k++) mag[k] = Math.hypot(re[k], im[k]);
      frames.push({ re, im, mag });
    }
    return frames;
  }

  /** Back from short-time spectra (after their re/im were changed) to samples. */
  function istft(frames, size, hop, length) {
    const w = hann(size);
    const out = new Float32Array(length);
    const norm = new Float32Array(length);
    const pad = size;
    for (let f = 0; f < frames.length; f++) {
      const re = Float32Array.from(frames[f].re);
      const im = Float32Array.from(frames[f].im);
      ifft(re, im);
      const start = f * hop - pad / 2;
      for (let i = 0; i < size; i++) {
        const s = start + i;
        if (s < 0 || s >= length) continue;
        out[s] += re[i] * w[i];
        norm[s] += w[i] * w[i];
      }
    }
    for (let i = 0; i < length; i++) if (norm[i] > 1e-6) out[i] /= norm[i];
    return out;
  }

  /** Scale a spectrum frame's bins by gains g[k] (real, 0..1), keeping the mirror half in step. */
  function applyGain(frame, g) {
    const size = frame.re.length;
    for (let k = 0; k <= size / 2; k++) {
      frame.re[k] *= g[k];
      frame.im[k] *= g[k];
      if (k > 0 && k < size / 2) {
        frame.re[size - k] *= g[k];
        frame.im[size - k] *= g[k];
      }
    }
  }

  function mono(buffer) {
    const n = buffer.length;
    const out = new Float32Array(n);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const d = buffer.getChannelData(c);
      for (let i = 0; i < n; i++) out[i] += d[i] / buffer.numberOfChannels;
    }
    return out;
  }

  async function load(name) {
    const res = await fetch('/' + name.split('/').map(encodeURIComponent).join('/'));
    if (!res.ok) throw new Error('cannot read ' + name + ': ' + res.status);
    const bytes = await res.arrayBuffer();
    const ac = new OfflineAudioContext(2, 1, RATE);
    return ac.decodeAudioData(bytes);
  }

  const peak = (x, from, to) => {
    let p = 0;
    for (let i = from || 0; i < (to === undefined ? x.length : to); i++) {
      const v = Math.abs(x[i]);
      if (v > p) p = v;
    }
    return p;
  };
  const rms = (x, from, to) => {
    from = from || 0;
    to = to === undefined ? x.length : to;
    let s = 0;
    for (let i = from; i < to; i++) s += x[i] * x[i];
    return Math.sqrt(s / Math.max(1, to - from));
  };
  const db = (v) => (v > 0 ? 20 * Math.log10(v) : -120);

  /** RMS over consecutive blocks of `block` samples. */
  function envelope(x, block) {
    const n = Math.floor(x.length / block);
    const out = new Float32Array(n);
    for (let b = 0; b < n; b++) out[b] = rms(x, b * block, (b + 1) * block);
    return out;
  }

  /** One-pole high-pass / low-pass pairs chained into a simple Butterworth-ish biquad. */
  function biquad(x, type, hz, q) {
    const w0 = (2 * Math.PI * hz) / RATE;
    const alpha = Math.sin(w0) / (2 * (q || Math.SQRT1_2));
    const c = Math.cos(w0);
    let b0, b1, b2;
    if (type === 'highpass') {
      b0 = (1 + c) / 2;
      b1 = -(1 + c);
      b2 = (1 + c) / 2;
    } else {
      b0 = (1 - c) / 2;
      b1 = 1 - c;
      b2 = (1 - c) / 2;
    }
    const a0 = 1 + alpha;
    const a1 = -2 * c;
    const a2 = 1 - alpha;
    const out = new Float32Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const y = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
      x2 = x1;
      x1 = x[i];
      y2 = y1;
      y1 = y;
      out[i] = y;
    }
    return out;
  }

  /** Mono 16-bit PCM in a RIFF container. */
  function wav(samples, rate) {
    rate = rate || RATE;
    const bytes = new Uint8Array(44 + samples.length * 2);
    const view = new DataView(bytes.buffer);
    const text = (at, s) => {
      for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i);
    };
    text(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    text(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    text(36, 'data');
    view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
    return bytes;
  }

  async function save(name, bytes) {
    const res = await fetch('/out/' + name, { method: 'POST', body: bytes });
    if (!res.ok) throw new Error('could not save ' + name);
  }

  /* ---------------------------------------------------------------- pictures */

  const HEAT = (() => {
    // black, deep blue, magenta, orange, pale yellow
    const stops = [
      [0, 0, 0, 0],
      [0.25, 30, 20, 110],
      [0.5, 170, 30, 120],
      [0.75, 245, 130, 30],
      [1, 255, 250, 200],
    ];
    const table = new Uint8Array(256 * 3);
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let s = 0;
      while (s < stops.length - 2 && t > stops[s + 1][0]) s++;
      const a = stops[s];
      const b = stops[s + 1];
      const k = (t - a[0]) / (b[0] - a[0]);
      for (let c = 0; c < 3; c++) table[i * 3 + c] = Math.round(a[c + 1] + (b[c + 1] - a[c + 1]) * k);
    }
    return table;
  })();

  /**
   * Waveform above, spectrogram below, with a time axis. Returns the element.
   * opts: { pps (px per second), t0, t1, maxHz, floorDb, marks: [{t, label, color}], spans: [{t0, t1, color}], title }
   */
  function picture(x, opts) {
    opts = opts || {};
    const t0 = opts.t0 || 0;
    const t1 = opts.t1 === undefined ? x.length / RATE : opts.t1;
    const pps = opts.pps || 200;
    const width = Math.max(50, Math.round((t1 - t0) * pps));
    const waveH = opts.waveH || 90;
    const specH = opts.specH || 200;
    const maxHz = opts.maxHz || 16000;
    const floorDb = opts.floorDb || -80;
    const wrap = document.createElement('div');
    wrap.style.cssText = 'margin:6px 8px 14px;';
    if (opts.title) {
      const h = document.createElement('div');
      h.textContent = opts.title;
      h.style.cssText = 'color:#fff;margin-bottom:2px;white-space:pre-wrap';
      wrap.append(h);
    }
    const c = document.createElement('canvas');
    c.width = width;
    c.height = waveH + specH + 16;
    const g = c.getContext('2d');
    g.fillStyle = '#111';
    g.fillRect(0, 0, c.width, c.height);
    // waveform
    const s0 = Math.floor(t0 * RATE);
    const spp = RATE / pps;
    const scale = opts.waveScale || 1 / Math.max(1e-4, peak(x, Math.max(0, s0), Math.min(x.length, Math.ceil(t1 * RATE))));
    g.fillStyle = '#7fd4ff';
    for (let px = 0; px < width; px++) {
      let lo = 1;
      let hi = -1;
      const a = Math.floor(s0 + px * spp);
      const b = Math.floor(s0 + (px + 1) * spp);
      for (let i = Math.max(0, a); i < Math.min(x.length, b); i++) {
        if (x[i] < lo) lo = x[i];
        if (x[i] > hi) hi = x[i];
      }
      if (hi < lo) continue;
      const y1 = waveH / 2 - hi * scale * (waveH / 2 - 2);
      const y2 = waveH / 2 - lo * scale * (waveH / 2 - 2);
      g.fillRect(px, y1, 1, Math.max(1, y2 - y1));
    }
    // spectrogram
    const size = opts.fft || 1024;
    const img = g.createImageData(width, specH);
    const w = hann(size);
    const re = new Float32Array(size);
    const im = new Float32Array(size);
    const bins = Math.floor((maxHz / (RATE / 2)) * (size / 2));
    for (let px = 0; px < width; px++) {
      const centre = Math.floor(s0 + (px + 0.5) * spp);
      for (let i = 0; i < size; i++) {
        const s = centre - size / 2 + i;
        re[i] = s >= 0 && s < x.length ? x[s] * w[i] : 0;
        im[i] = 0;
      }
      fft(re, im);
      for (let py = 0; py < specH; py++) {
        const k = Math.min(size / 2, Math.round(((specH - 1 - py) / (specH - 1)) * bins));
        const m = Math.hypot(re[k], im[k]) / (size / 4);
        const v = Math.max(0, Math.min(1, (db(m) - floorDb) / ((opts.topDb || 0) - floorDb)));
        const idx = Math.round(v * 255) * 3;
        const o = (py * width + px) * 4;
        img.data[o] = HEAT[idx];
        img.data[o + 1] = HEAT[idx + 1];
        img.data[o + 2] = HEAT[idx + 2];
        img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, waveH);
    // frequency guide lines
    g.font = '10px Consolas, monospace';
    for (const hz of [1000, 2000, 4000, 8000, 12000]) {
      if (hz >= maxHz) continue;
      const y = waveH + specH - 1 - (hz / maxHz) * (specH - 1);
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.fillRect(0, y, width, 1);
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.fillText(hz / 1000 + 'k', 2, y - 1);
    }
    // spans and marks
    for (const sp of opts.spans || []) {
      g.fillStyle = sp.color || 'rgba(90,255,120,0.22)';
      g.fillRect((sp.t0 - t0) * pps, 0, Math.max(1, (sp.t1 - sp.t0) * pps), waveH);
      if (sp.label) {
        g.fillStyle = '#fff';
        g.fillText(sp.label, (sp.t0 - t0) * pps + 1, 10);
      }
    }
    for (const m of opts.marks || []) {
      g.fillStyle = m.color || '#ff5';
      g.fillRect((m.t - t0) * pps, 0, 1, waveH + specH);
      if (m.label) g.fillText(m.label, (m.t - t0) * pps + 2, waveH - 3);
    }
    // time axis
    const step = pps >= 800 ? 0.01 : pps >= 300 ? 0.05 : pps >= 120 ? 0.1 : pps >= 50 ? 0.5 : 1;
    g.fillStyle = '#ccc';
    for (let t = Math.ceil(t0 / step) * step; t <= t1 + 1e-9; t += step) {
      const px = (t - t0) * pps;
      const major = Math.abs(t / (step * 5) - Math.round(t / (step * 5))) < 1e-6;
      g.fillRect(px, waveH + specH, 1, major ? 6 : 3);
      if (major) g.fillText(t.toFixed(step < 0.1 ? 2 : 1), px + 2, waveH + specH + 14);
    }
    wrap.append(c);
    return wrap;
  }

  return { fft, ifft, hann, stft, istft, applyGain, mono, load, peak, rms, db, envelope, biquad, wav, save, picture };
})();
