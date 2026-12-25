(function (root) {
  'use strict';
  const C = root.FrameCore || require('./core.js');
  const rows = 10,
    cols = 16;
  const full = [0, 0, 1, 1];
  const grids = new WeakMap(),
    matches = new WeakMap();
  function build(s, aspect, name, provisional = false) {
    if (!s || s.median < 8 || (!s.card && (s.edge > 0.02 || s.high > 157))) return null;
    const p = C.fitBlackProfile(s, { name, provisional });
    if (!p || !C.isProfile(p)) return null;
    const r = s.roi;
    p.aspect = (aspect * (r[2] - r[0])) / (r[3] - r[1]);
    p.roi = [...full];
    p.activePicture = true;
    if (s.card)
      p.grid = Array.from({ length: rows }, (_, y) =>
        Array.from(s.card.map.slice((9 - y) * cols, (10 - y) * cols), Math.round),
      );
    return p;
  }
  function validGrid(matrix, h, w) {
    if (!Array.isArray(matrix) || matrix.length !== h) return false;
    for (let y = 0; y < h; y++) {
      const row = matrix[y];
      if (!Array.isArray(row) || row.length !== w) return false;
      for (let x = 0; x < w; x++) {
        const value = row[x];
        if (!Number.isInteger(value) || value < 0 || value > 150) return false;
        if ((y && Math.abs(value - matrix[y - 1][x]) > 70) || (x && Math.abs(value - row[x - 1]) > 70))
          return false;
      }
    }
    return matrix.some((row) => row.some((value) => value >= 8));
  }
  function interpolate(matrix, u, v) {
    const h = matrix.length,
      w = matrix[0].length;
    const x = C.clamp(u * w - 0.5, 0, w - 1),
      y = C.clamp(v * h - 0.5, 0, h - 1);
    const l = Math.floor(x),
      t = Math.floor(y);
    const at = (j) => matrix[j][l] * (1 - (x - l)) + matrix[j][Math.min(w - 1, l + 1)] * (x - l);
    return at(t) * (1 - (y - t)) + at(Math.min(h - 1, t + 1)) * (y - t);
  }
  function read(input) {
    if (typeof input !== 'string' || input.length > 65536) throw Error('Choose a JSON profile under 64 KB.');
    let p;
    try {
      p = JSON.parse(
        input
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/, ''),
      );
    } catch {
      throw Error('Paste one complete JSON object.');
    }
    if (p?.type === 'FrameRestore-grid-1') {
      if (p.usable === false)
        throw Error('The reference was marked unsuitable. Choose a clearer dark frame.');
      if (!validGrid(p.levels, 3, 5) || !Number.isFinite(p.aspect) || p.aspect < 0.2 || p.aspect > 6)
        throw Error('Expected an aspect ratio and 3 rows of 5 smooth brightness values from 0 to 150.');
      if (Object.keys(p).some((k) => !['type', 'aspect', 'levels'].includes(k)))
        throw Error('Unexpected field in the grid response.');
      return {
        type: p.type,
        aspect: p.aspect,
        levels: p.levels,
        name: 'Assisted estimate',
        provisional: true,
        activePicture: true,
        roi: [...full],
        grid: Array.from({ length: rows }, (_, y) =>
          Array.from({ length: cols }, (_, x) =>
            Math.round(interpolate(p.levels, (x + 0.5) / cols, (y + 0.5) / rows)),
          ),
        ),
      };
    }
    if (!C.isProfile(p) || !p.name.trim() || (p.grid !== undefined && !validGrid(p.grid, rows, cols)))
      throw Error('Invalid FrameRestore profile. The current profile is unchanged.');
    // Only retain recognized data. No commands, HTML or model-supplied settings.
    const { version, name, aspect, coeff, roi, coverage, rmse, samples, grid } = p;
    return {
      version,
      name,
      aspect,
      coeff,
      roi,
      coverage,
      rmse,
      samples,
      grid,
      provisional: p.provisional === true,
      activePicture: p.activePicture === true,
    };
  }
  function serialize(p) {
    return JSON.stringify(
      p.type === 'FrameRestore-grid-1' ? { type: p.type, aspect: p.aspect, levels: p.levels } : p,
      null,
      2,
    );
  }
  function texture(p) {
    if (!p?.grid) return null;
    if (!grids.has(p)) grids.set(p, { cols, rows, map: Float32Array.from(p.grid.slice().reverse().flat()) });
    return grids.get(p);
  }
  function rect(p, s) {
    return p.activePicture ? s?.roi || full : p.roi;
  }
  function aspectOf(fullAspect, s) {
    const [x, y, r, b] = s?.roi || full;
    return (fullAspect * (r - x)) / (b - y);
  }
  function compatible(p, s, aspect) {
    const a = p.activePicture ? aspectOf(aspect, s) : aspect;
    return Math.abs(a / p.aspect - 1) <= 0.085;
  }
  function scale(s, p) {
    if (!s || !p) return 0;
    if (!p.grid) return C.calibrationScale(s, p.activePicture ? { ...p, roi: s.roi } : p);
    const [x0, y0, x1, y1] = rect(p, s),
      ratios = [];
    for (let y = 0; y < s.h; y += 2)
      for (let x = 0; x < s.w; x += 2) {
        const u = ((x + 0.5) / s.w - x0) / (x1 - x0),
          v = (1 - (y + 0.5) / s.h - y0) / (y1 - y0);
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        const base = C.lin(interpolate(p.grid, u, v) / 255);
        if (base > 0.006) ratios.push(s.gray[y * s.w + x] / base);
      }
    if (ratios.length < 12) return 0;
    ratios.sort((a, b) => a - b);
    // Require support in the shadows. Limit extrapolation to brighter scenes.
    const low = ratios[Math.floor(ratios.length * 0.12)];
    return (
      C.clamp(low * 0.94) *
      C.step(0.025, 0.18, low) *
      (1 - 0.65 * C.step(1.3, 4, low)) *
      (1 - 0.72 * C.step(115, 205, s.median))
    );
  }
  function matchCard(card, p, strength) {
    if (!card || !p?.grid || strength <= 0) return card;
    const cached = matches.get(card);
    if (cached && cached.p === p && cached.strength === strength) return cached.output;
    const ref = texture(p).map;
    let diff = 0;
    for (let i = 0; i < ref.length; i++) diff += Math.abs(card.map[i] - ref[i]);
    const weight = strength * (1 - C.step(6, 24, diff / ref.length));
    if (weight <= 0) return card;
    const output = {
      ...card,
      map: card.map.map((x, i) => x + (ref[i] - x) * weight),
      amount: card.amount + (1 - card.amount) * weight,
      match: weight,
    };
    matches.set(card, { p, strength, output });
    return output;
  }
  class Finder {
    constructor() {
      this.reset();
    }
    reset() {
      this.start = null;
      this.last = null;
      this.count = 0;
      this.map = null;
    }
    observe(s, t, aspect) {
      if (!s?.card || s.card.score < 0.8 || s.median < 14) {
        this.reset();
        return null;
      }
      if (this.last !== null && t === this.last) return null;
      const incoming = s.card.map;
      if (
        this.last === null ||
        t < this.last ||
        t - this.last > 0.55 ||
        this.map.reduce((sum, x, i) => sum + Math.abs(incoming[i] - x), 0) / incoming.length > 4
      ) {
        this.start = t;
        this.count = 1;
        this.map = incoming.slice();
      } else {
        this.count++;
        this.map = this.map.map((x, i) => x + (incoming[i] - x) / this.count);
      }
      this.last = t;
      if (this.count < 4 || t - this.start < 0.5) return null;
      const p = build(
        { ...s, card: { ...s.card, map: this.map } },
        aspect,
        'Auto · ' + C.formatClock(this.start),
        true,
      );
      if (!p || p.rmse > 0.026 || p.coverage < 0.8) return null;
      p.samples = this.count;
      return p;
    }
  }
  function prompt(aspect) {
    return (
      'Review the supplied still for an offline video player. Use a frame only if it has an intentionally black, smooth, empty background with at most sparse text. If unsuitable or uncertain return only {"type":"FrameRestore-grid-1","usable":false}. Exclude black bars, UI, logos, letters and bright objects. Split the active picture into 3 equal rows, 5 equal columns. Estimate the underlying background at each cell center as a smooth neutral brightness, using integer 8-bit sRGB gray codes 0 to 150. Interpolate through text. Return only a JSON object with exactly three keys. "type" must be "FrameRestore-grid-1". "aspect" must be the active picture width divided by height as a number' +
      (aspect ? ' (expected about ' + aspect.toFixed(3) + ')' : '') +
      '. "levels" must contain 3 arrays of 5 integers, top row first, left to right. Do not supply commentary, commands, or invented detail.'
    );
  }
  root.FrameProfiles = {
    build,
    read,
    serialize,
    texture,
    rect,
    aspectOf,
    compatible,
    scale,
    matchCard,
    Finder,
    prompt,
  };
  if (typeof module !== 'undefined') module.exports = root.FrameProfiles;
})(globalThis);
