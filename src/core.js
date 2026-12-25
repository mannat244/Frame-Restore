(function (root) {
  'use strict';
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, Number.isFinite(x) ? x : a));
  const lin = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const smooth = (previous, next, dt, tau = 0.45) =>
    previous + (next - previous) * (1 - Math.exp(-Math.max(0, dt) / tau));
  const step = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const modes = {
    capture: { tone: 1, halo: 1, detail: 0.65 },
    cinema: { tone: 0.18, halo: 0.23, detail: 0.25 },
    lecture: { tone: 1, halo: 0.9, detail: 0.9 },
    projector: { tone: 0, halo: 0, detail: 0.4 },
    original: { tone: 0, halo: 0, detail: 0 },
  };
  const empty = () => ({
    shadows: 0,
    highlights: 0,
    floor: 0,
    halo: 0,
    detail: 0,
    haze: 0,
    ambient: 0,
    confidence: 0,
    status: 'Waiting for frame',
  });
  // Detect only long near-black border strips, not renderer padding. Require visible interior.
  function detectBars(p, w, h, roi) {
    if (!p || w < 16 || h < 16 || roi.some((x, i) => x !== [0, 0, 1, 1][i])) return roi;
    const black = (x, y) => {
      const i = (y * w + x) * 4;
      return Math.max(p[i], p[i + 1], p[i + 2]) <= 8;
    };
    const row = (y) => {
      let n = 0;
      for (let x = 0; x < w; x++) n += black(x, y);
      return n / w > 0.97;
    };
    const col = (x) => {
      let n = 0;
      for (let y = 0; y < h; y++) n += black(x, y);
      return n / h > 0.97;
    };
    if (row(Math.floor(h / 2)) || col(Math.floor(w / 2))) return roi;
    let b = 0,
      t = 0,
      l = 0,
      r = 0;
    while (b < Math.floor(h * 0.24) && row(b)) b++;
    while (t < Math.floor(h * 0.24) && row(h - 1 - t)) t++;
    while (l < Math.floor(w * 0.24) && col(l)) l++;
    while (r < Math.floor(w * 0.24) && col(w - 1 - r)) r++;
    // Require approximately symmetric bars; avoid removing scene edges.
    if (Math.min(b, t) < 2 || Math.abs(b - t) > 3) {
      b = 0;
      t = 0;
    }
    if (Math.min(l, r) < 2 || Math.abs(l - r) > 3) {
      l = 0;
      r = 0;
    }
    return [l / w, t / h, 1 - r / w, 1 - b / h];
  }
  // Estimate a low-frequency backdrop only when isolated lettering sits on a
  // smooth dark field. An isolated corner watermark is insufficient evidence.
  // Texture rows follow WebGL (bottom up), while the selected rectangle is top down.
  function cardObservation(pixels, s) {
    if (!s || s.median > 102 || s.high > 165 || s.n < 1800) return null;
    const { w, h, roi, n } = s;
    const cols = 16,
      rows = 10,
      size = cols * rows;
    const bins = Array.from({ length: size }, () => []);
    const support = new Uint16Array(size),
      valid = new Uint8Array(w * h);
    const x0 = Math.max(0, Math.ceil(roi[0] * w - 0.5)),
      x1 = Math.min(w, Math.floor(roi[2] * w - 0.5) + 1);
    const y0 = Math.max(0, Math.ceil((1 - roi[3]) * h - 0.5)),
      y1 = Math.min(h, Math.floor((1 - roi[1]) * h - 0.5) + 1);
    const width = x1 - x0,
      height = y1 - y0;
    if (width < 48 || height < 30) return null;
    let strokes = 0,
      ink = 0,
      background = 0,
      rough = 0,
      pairs = 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const j = y * w + x,
          k = j * 4,
          r = pixels[k],
          g = pixels[k + 1],
          b = pixels[k + 2];
        const top = Math.max(r, g, b),
          span = top - Math.min(r, g, b);
        const u = (x - x0 + 0.5) / width,
          v = (y - y0 + 0.5) / height;
        const tile = Math.floor(v * rows) * cols + Math.floor(u * cols);
        // Do not admit colored or white text to the illumination estimate.
        if (top > 148 || span > 42) {
          if ((top > 168 || (top > 130 && span > 68)) && v > 0.09 && v < 0.91 && u > 0.055 && u < 0.945) {
            ink++;
            // Haze, defocus and faces can make broad, smooth patches of color.
            // Require pronounced edges in multiple interior tiles, away from corner badges.
            if (u > 0.115 && u < 0.885 && x >= 2 && x < w - 2 && y >= 2 && y < h - 2) {
              const channel = r === top ? 0 : g === top ? 1 : 2;
              const k0 = k + channel;
              const neighbor = Math.min(
                pixels[k0 - 8],
                pixels[k0 + 8],
                pixels[k0 - w * 8],
                pixels[k0 + w * 8],
              );
              if (top - neighbor > 56) {
                support[tile]++;
                strokes++;
              }
            }
          }
          continue;
        }
        const code = 1 + Math.round(lum(r, g, b));
        valid[j] = code;
        bins[tile].push(code - 1);
        background++;
        if (x > x0 && valid[j - 1]) {
          pairs++;
          if (Math.abs(valid[j - 1] - code) > 7) rough++;
        }
        if (y > y0 && valid[j - w]) {
          pairs++;
          if (Math.abs(valid[j - w] - code) > 7) rough++;
        }
      }
    if (
      strokes < Math.max(ink * 0.12, n * 0.0015) ||
      background < n * 0.78 ||
      ink < n * 0.002 ||
      ink > n * 0.145 ||
      pairs === 0 ||
      rough > pairs * 0.09
    )
      return null;
    let occupied = 0,
      patches = 0,
      uniform = 0;
    const medians = new Float32Array(size).fill(-1);
    for (let i = 0; i < size; i++) {
      if (support[i] >= 2) occupied++;
      const a = bins[i];
      if (a.length < Math.max(5, (n / size) * 0.3)) continue;
      a.sort((a, b) => a - b);
      medians[i] = a[Math.floor((a.length - 1) * 0.45)];
      patches++;
      if (a[Math.floor(a.length * 0.9)] - a[Math.floor(a.length * 0.1)] < 17) uniform++;
    }
    if (occupied < 3 || patches < size * 0.8 || uniform < patches * 0.72) return null;
    // Interpolate through missing tiles then soften the grid to prevent visible seams.
    const map = new Float32Array(size);
    let scatter = 0;
    for (let i = 0; i < size; i++) {
      const x = i % cols,
        y = Math.floor(i / cols);
      let sum = 0,
        weight = 0;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          if (y + dy < 0 || y + dy >= rows || x + dx < 0 || x + dx >= cols) continue;
          const z = medians[i + dy * cols + dx];
          if (z < 0) continue;
          const wt = (3 - Math.abs(dx)) * (3 - Math.abs(dy));
          sum += z * wt;
          weight += wt;
        }
      map[i] = weight ? sum / weight : s.median;
      if (medians[i] >= 0) scatter += Math.abs(medians[i] - map[i]);
    }
    const score =
      step(0.72, 0.9, uniform / patches) *
      (1 - step(0.025, 0.09, rough / pairs)) *
      (1 - step(5, 11, scatter / patches)) *
      step(0.0015, 0.006, ink / n);
    if (score < 0.4) return null;
    return { map, score, cols, rows };
  }
  // Accurate low-end statistics without three pow() calls per analysis pixel.
  const linearByte = Float32Array.from({ length: 256 }, (_, i) => lin(i / 255));
  function stats(pixels, w, h, roi = [0, 0, 1, 1]) {
    const codes = new Uint32Array(256),
      hist = new Float64Array(128),
      darkHist = new Float64Array(128),
      localDark = Array.from({ length: 35 }, () => new Uint16Array(32)),
      localCount = new Uint32Array(35),
      gray = new Float32Array(w * h);
    let n = 0,
      sum = 0,
      clip = 0,
      bright = 0,
      mid = 0,
      sat = 0,
      gradient = 0,
      near = 0;
    if (!pixels || pixels.length < w * h * 4 || w < 1 || h < 1) return null;
    roi = detectBars(pixels, w, h, roi);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4,
          r = linearByte[pixels[i]],
          g = linearByte[pixels[i + 1]],
          b = linearByte[pixels[i + 2]];
        const L = lum(r, g, b);
        gray[y * w + x] = L;
        if (
          (x + 0.5) / w < roi[0] ||
          (x + 0.5) / w > roi[2] ||
          1 - (y + 0.5) / h < roi[1] ||
          1 - (y + 0.5) / h > roi[3]
        )
          continue;
        const mx = Math.max(r, g, b),
          mn = Math.min(r, g, b);
        codes[Math.round(lum(pixels[i], pixels[i + 1], pixels[i + 2]))]++;
        hist[Math.min(127, Math.floor(L * 128))]++;
        darkHist[Math.min(127, Math.floor(mn * 128))]++;
        const tx = Math.min(6, Math.floor((((x + 0.5) / w - roi[0]) / (roi[2] - roi[0])) * 7)),
          ty = Math.min(4, Math.floor(((1 - (y + 0.5) / h - roi[1]) / (roi[3] - roi[1])) * 5)),
          ti = ty * 7 + tx;
        localDark[ti][Math.min(31, Math.floor(mn * 32))]++;
        localCount[ti]++;
        n++;
        sum += L;
        clip += Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) >= 254 ? 1 : 0;
        bright += mx > 0.45 ? 1 : 0;
        mid += L > 0.025 && L < 0.3 ? 1 : 0;
        sat += (mx - mn) / Math.max(mx, 0.001);
        if (x > 0) gradient += Math.abs(L - gray[y * w + x - 1]);
        if (y > 0) gradient += Math.abs(L - gray[(y - 1) * w + x]);
      }
    if (!n) return null;
    for (let y = 2; y < h - 2; y++)
      for (let x = 2; x < w - 2; x++) {
        const v = gray[y * w + x];
        if (
          v < 0.025 ||
          v > 0.28 ||
          (x + 0.5) / w < roi[0] ||
          (x + 0.5) / w > roi[2] ||
          1 - (y + 0.5) / h < roi[1] ||
          1 - (y + 0.5) / h > roi[3]
        )
          continue;
        const mx = Math.max(
          gray[y * w + x - 2],
          gray[y * w + x + 2],
          gray[(y - 2) * w + x],
          gray[(y + 2) * w + x],
        );
        if (mx > v + 0.12) near++;
      }
    const p = (q) => {
      let s = 0;
      for (let i = 0; i < hist.length; i++) {
        s += hist[i];
        if (s >= q * n) return (i + 0.5) / 128;
      }
      return 1;
    };
    let dc = 0,
      dcSum = 0;
    for (let i = 0; i < 128; i++) {
      dcSum += darkHist[i];
      if (dcSum >= n * 0.1) {
        dc = (i + 0.5) / 128;
        break;
      }
    }
    const regionFloors = [];
    for (let ti = 0; ti < 35; ti++) {
      if (localCount[ti] < 4) continue;
      let z = 0;
      for (let i = 0; i < 32; i++) {
        z += localDark[ti][i];
        if (z >= localCount[ti] * 0.12) {
          regionFloors.push((i + 0.5) / 32);
          break;
        }
      }
    }
    regionFloors.sort((a, b) => a - b);
    const regionalDark = regionFloors[Math.floor(regionFloors.length / 2)] || 0;
    const percentiles = {
      p01: p(0.01),
      p05: p(0.05),
      p10: p(0.1),
      p50: p(0.5),
      p90: p(0.9),
      p95: p(0.95),
      p99: p(0.99),
    };
    for (let i = 0; i < hist.length; i++) hist[i] /= n;
    const whiteCoverage = codes.subarray(220).reduce((sum, n) => sum + n, 0) / n;
    const level = (q) => {
      let count = 0;
      for (let i = 0; i < 256; i++) if ((count += codes[i]) >= q * n) return i;
      return 255;
    };
    const result = {
      codes,
      whiteCoverage,
      low: level(0.05),
      median: level(0.5),
      high: level(0.95),
      ...percentiles,
      dark10: dc,
      regionalDark,
      roi,
      w,
      h,
      mean: sum / n,
      clip: clip / n,
      bright: bright / n,
      mid: mid / n,
      saturation: sat / n,
      edge: gradient / n,
      near: near / n,
      hist,
      gray,
      n,
    };
    result.card = cardObservation(pixels, result);
    return result;
  }
  // A sparse survey personalizes the exposure thresholds, never the individual pixels.
  // Bounded, stratified samples cover long and short files. Keep only summary values.
  function surveyTimes(duration) {
    if (!Number.isFinite(duration) || duration <= 0) return [];
    const count = clamp(Math.ceil(duration / 30), Math.min(12, Math.max(1, Math.floor(duration * 2))), 120);
    return Array.from({ length: count }, (_, i) => (duration * (i + 0.5)) / count);
  }
  function summarize(levels) {
    if (levels.length < 6) return null;
    const a = levels.slice().sort((a, b) => a - b);
    const at = (q) => a[Math.floor(q * (a.length - 1))];
    return { low: at(0.1), median: at(0.5), high: at(0.9), count: a.length };
  }
  function exposure(s, profile, reference) {
    const scale = profile === 'capture' ? 1 : profile === 'cinema' ? 0.2 : profile === 'lecture' ? 0.55 : 0;
    if (!s || !scale) return { shadows: 0, highlights: 0 };
    // Use encoded luma percentiles here. The first linear histogram bin alone covers 0–21.
    const span = s.high - s.low;
    const reliable = step(5, 26, span);
    const pivot = reference ? clamp((reference.median - 112) * 0.24, -14, 14) : 0;
    const shadows =
      0.96 *
      scale *
      reliable *
      step(3, 20, s.median) *
      (1 - step(40 + pivot, 106 + pivot, s.median)) *
      (1 - step(28, 68, s.low));
    // Require broad, bright coverage. Suppress isolated lamps, credits and saturated single channels.
    const broad = step(138 + pivot, 208 + pivot, s.median) * step(193, 240, s.high);
    const patch = 0.68 * step(0.08, 0.28, s.whiteCoverage);
    // A smaller near-white area can be uncomfortable on a lifted, bright exposure.
    // Require a raised lower percentile so that fire and neon retain their contrast.
    const glare = 0.52 * step(0.022, 0.072, s.whiteCoverage) * step(108, 138, s.median) * step(24, 64, s.low);
    const highlights = 0.21 * scale * reliable * Math.max(broad, patch, glare);
    return { shadows, highlights };
  }
  function target(s, profile = 'capture', reference = null) {
    if (!s || profile === 'original') return empty();
    const m = modes[profile] || modes.capture,
      range = Math.max(s.p99 - s.p05, s.bright > 0.002 ? 0.2 : 0);
    // Automatic card treatment is scoped to this scene and never persisted as calibration.
    if (s.card && profile === 'capture') {
      return {
        ...empty(),
        card: { ...s.card, amount: s.card.score * 0.78 },
        status: 'Title background',
        confidence: s.card.score,
      };
    }
    const light = exposure(s, profile, reference);
    if (range < 0.035 || (s.mean < 0.008 && s.bright < 0.002))
      return { ...empty(), ...light, status: light.shadows ? 'Shadow detail' : 'Flat frame' };
    const white = step(0.25, 0.65, s.p50),
      sparse = step(0.002, 0.018, s.bright) * (1 - step(0.25, 0.65, s.bright));
    const contrast = step(0.04, 0.18, range);
    const confidence = clamp(contrast * (1 - white) * (0.3 + 0.7 * sparse));
    // A conservative black-floor estimate; never assume a bright slide is black.
    const floor = Math.min(0.045, Math.max(0, s.p10 - 0.008) * 0.36) * confidence * m.tone;
    // Halo requires both bright source and adjacent intermediate pixels.
    const halo = (0.1 + 0.4 * step(0.002, 0.045, s.near)) * sparse * contrast * (1 - white) * m.halo;
    // Modest luminance/chroma contrast recovery for a diffuse veil; high-key scenes are protected.
    const haze = clamp(
      (0.1 * step(0.009, 0.045, s.dark10) +
        0.17 * step(0.015, 0.13, s.p10) +
        0.07 * step(0.025, 0.13, s.regionalDark)) *
        step(0.025, 0.13, s.p95 - s.p05) *
        (1 - 0.8 * white) *
        m.tone,
      0,
      0.24,
    );
    // Weak spatial gradients and a high dark floor suggest soft, veiled footage.
    // Back off sharpening and shadow lift instead of amplifying the veil and noise.
    const soft = (1 - step(0.012, 0.031, s.edge)) * step(23, 54, s.low) * (1 - step(130, 166, s.median));
    light.shadows *= 1 - 0.85 * soft;
    const cinema = profile === 'cinema';
    const evidence = cinema ? step(0.015, 0.055, s.dark10) * step(0.025, 0.075, s.p10) : 1;
    return {
      ...light,
      floor: floor * (cinema ? evidence : 1) * (1 - light.shadows * 0.85),
      halo: halo * (cinema ? evidence : 1),
      haze: haze * (cinema ? evidence : 1) * (1 - light.shadows * 0.8) * (1 - light.highlights * 4),
      ambient: s.p05,
      detail: 0.36 * m.detail * (1 - 0.85 * soft) * contrast * (1 - 0.5 * white) * (cinema ? evidence : 1),
      confidence,
      status:
        light.highlights > 0.02
          ? 'Bright scene'
          : soft > 0.45
            ? 'Soft scene'
            : light.shadows > 0.08
              ? 'Dark scene'
              : 'Balanced scene',
    };
  }
  class Controller {
    constructor() {
      this.reset();
    }
    reset() {
      this.previous = null;
      this.t = null;
      this.params = empty();
    }
    update(s, t, profile, reference, allowCards = true) {
      const next = target(!allowCards && s?.card ? { ...s, card: null } : s, profile, reference);
      let cut = false,
        transition = false;
      if (!s) {
        this.reset();
        return this.params;
      }
      const dt = this.t === null ? 0 : t - this.t;
      if (this.previous && this.previous.gray.length === s.gray.length && dt > 0 && dt < 1.1) {
        let hist = 0,
          diff = 0;
        for (let i = 0; i < s.hist.length; i++) hist += Math.abs(s.hist[i] - this.previous.hist[i]);
        for (let i = 0; i < s.gray.length; i++) diff += Math.abs(s.gray[i] - this.previous.gray[i]);
        diff /= s.gray.length;
        // A dark-to-dark cut can have a small change in mean linear light.
        // Compare encoded tones as well, requiring both a redistribution of
        // brightness and spatial change to avoid reacting to mere motion.
        let overlap = 0;
        for (let i = 0; i < 256; i += 8) {
          let oldCount = 0,
            newCount = 0;
          for (let j = i; j < i + 8; j++) {
            oldCount += this.previous.codes[j];
            newCount += s.codes[j];
          }
          overlap += Math.min(oldCount / this.previous.n, newCount / s.n);
        }
        cut = (hist > 0.85 && diff > 0.19) || (diff > 0.105 && overlap < 0.73 && hist > 0.5);
        transition = !cut && Math.abs(s.mean - this.previous.mean) > 0.035 && hist > 0.22;
      }
      // Do not crossfade a background model onto faces, or lift a title
      // with the preceding shot's shadow gain, even on a low-contrast cut.
      const card = next.card,
        prior = this.params.card;
      if (card || prior) {
        if (card && prior && !cut && dt >= 0 && dt < 0.65) {
          let drift = 0;
          for (let i = 0; i < card.map.length; i++) drift += Math.abs(card.map[i] - prior.map[i]);
          if (drift / card.map.length < 8) {
            card.map = card.map.map((value, i) => smooth(prior.map[i], value, dt, 0.42));
            card.amount = smooth(prior.amount, card.score, dt, 0.33);
          }
        }
        this.params = next;
        this.previous = s;
        this.t = t;
        return next;
      }
      if (transition) {
        next.shadows *= 0.55;
        next.highlights *= 0.55;
        next.floor *= 0.25;
        next.halo *= 0.45;
        next.haze *= 0.35;
        next.status = 'Transition — gentle correction';
      }
      if (!this.previous || cut || dt < 0 || dt > 1.1) {
        this.params = { ...next, status: cut ? 'Scene cut — reset' : next.status };
      } else {
        const p = { ...next };
        for (const k of ['shadows', 'highlights', 'floor', 'halo', 'haze', 'ambient', 'detail', 'confidence'])
          p[k] =
            Math.abs(next[k] - this.params[k]) < 0.001
              ? this.params[k]
              : smooth(this.params[k], next[k], dt, transition ? 0.2 : 0.45);
        this.params = p;
      }
      this.previous = s;
      this.t = t;
      return this.params;
    }
  }
  // Fit a low-frequency radial pattern to 7x5 tile medians. No per-frame gain map.
  function radialObservation(s) {
    if (!s || s.clip > 0.12) return null;
    const { w, h, gray, roi } = s,
      tiles = Array.from({ length: 35 }, () => []);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let u = ((x + 0.5) / w - roi[0]) / (roi[2] - roi[0]),
          v = (1 - (y + 0.5) / h - roi[1]) / (roi[3] - roi[1]);
        if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
        tiles[Math.floor(v * 5) * 7 + Math.floor(u * 7)].push(gray[y * w + x]);
      }
    const pts = [];
    for (let j = 0; j < 35; j++) {
      let a = tiles[j];
      if (a.length < 4) continue;
      a.sort((x, y) => x - y);
      const x = (((j % 7) + 0.5) / 7) * 2 - 1,
        y = ((Math.floor(j / 7) + 0.5) / 5) * 2 - 1;
      pts.push({ x: (x * x + y * y) / 2, y: a[Math.floor(a.length / 2)] });
    }
    if (pts.length < 28) return null;
    const avg = (a, k) => a.reduce((t, p) => t + p[k], 0) / a.length,
      ax = avg(pts, 'x'),
      ay = avg(pts, 'y');
    let xx = 0,
      xy = 0,
      yy = 0;
    for (const p of pts) {
      xx += (p.x - ax) ** 2;
      xy += (p.x - ax) * (p.y - ay);
      yy += (p.y - ay) ** 2;
    }
    const slope = xy / Math.max(xx, 1e-9),
      center = ay - slope * ax,
      r2 = (xy * xy) / Math.max(xx * yy, 1e-9);
    if (r2 < 0.8 || slope > -0.006 || center < 0.008 || center > 0.94) return null;
    return { center, slope: -slope, r2 };
  }
  class FieldEstimator {
    constructor() {
      this.reset();
    }
    reset() {
      this.samples = [];
      this.last = -Infinity;
      this.veil = 0;
      this.falloff = 0;
      this.confidence = 0;
    }
    update(s, t) {
      if (t < this.last) this.last = -Infinity;
      if (t - this.last < 0.8) return;
      this.last = t;
      const o = radialObservation(s);
      if (!o) return;
      // Do not count the same brightness repeatedly as independent evidence.
      const bucket = Math.floor(o.center / 0.08);
      const prev = this.samples.findIndex((x) => x.bucket === bucket);
      if (prev >= 0) {
        const p = this.samples[prev];
        if (Math.abs(p.slope - o.slope) > 0.08) return;
        this.samples[prev] = {
          bucket,
          center: 0.8 * p.center + 0.2 * o.center,
          slope: 0.8 * p.slope + 0.2 * o.slope,
        };
      } else this.samples.push({ ...o, bucket });
      if (this.samples.length < 4) return;
      const a = this.samples,
        lo = Math.min(...a.map((x) => x.center)),
        hi = Math.max(...a.map((x) => x.center));
      if (lo > 0.18 || hi < 0.45 || hi - lo < 0.35) return;
      const cx = a.reduce((v, p) => v + p.center, 0) / a.length,
        sy = a.reduce((v, p) => v + p.slope, 0) / a.length;
      let xx = 0,
        xy = 0;
      for (const p of a) {
        xx += (p.center - cx) ** 2;
        xy += (p.center - cx) * (p.slope - sy);
      }
      const gain = xy / Math.max(xx, 1e-9),
        b = (sy - gain * cx) / Math.max(1 - gain, 0.1);
      const err = Math.sqrt(
        a.reduce((v, p) => v + (p.slope - (gain * p.center + b * (1 - gain))) ** 2, 0) / a.length,
      );
      if (gain < -0.035 || gain > 0.65 || b < -0.012 || b > 0.16 || err > 0.025) return;
      this.confidence = clamp((1 - err / 0.025) * 0.65);
      this.veil = smooth(this.veil, clamp(b, 0, 0.1) * this.confidence, 0.8, 2.5);
      this.falloff = smooth(this.falloff, clamp(gain, 0, 0.5) * this.confidence, 0.8, 2.5);
    }
  }
  // A robust, low-order additive black-field model. Coordinates normalized to the reference ROI.
  const basis = (u, v) => [1, u, v, u * u, u * v, v * v];
  const predict = (coeff, u, v) =>
    clamp(
      basis(u, v).reduce((a, x, i) => a + x * coeff[i], 0),
      0,
      0.3,
    );
  const quantile = (a, q) => {
    if (!a.length) return 0;
    a.sort((x, y) => x - y);
    return a[Math.floor((a.length - 1) * q)];
  };
  function solve6(A, b) {
    const m = A.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < 6; i++) {
      let k = i;
      for (let j = i + 1; j < 6; j++) if (Math.abs(m[j][i]) > Math.abs(m[k][i])) k = j;
      if (Math.abs(m[k][i]) < 1e-9) return null;
      [m[k], m[i]] = [m[i], m[k]];
      let p = m[i][i];
      for (let j = i; j < 7; j++) m[i][j] /= p;
      for (let k = 0; k < 6; k++)
        if (k !== i) {
          let f = m[k][i];
          for (let j = i; j < 7; j++) m[k][j] -= f * m[i][j];
        }
    }
    return m.map((r) => r[6]);
  }
  function fitBlackProfile(s, { name = 'Local black reference', provisional = false } = {}) {
    if (!s || s.p50 > 0.17 || s.bright > 0.2 || s.clip > 0.18) return null;
    const { w, h, gray, roi } = s;
    const bins = Array.from({ length: 63 }, () => []);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const u = ((x + 0.5) / w - roi[0]) / (roi[2] - roi[0]),
          v = (1 - (y + 0.5) / h - roi[1]) / (roi[3] - roi[1]);
        if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
        const z = gray[y * w + x];
        if (z > 0.25) continue; // lettering / logos
        bins[Math.floor(v * 7) * 9 + Math.floor(u * 9)].push(z);
      }
    const pts = [];
    for (let i = 0; i < 63; i++) {
      const a = bins[i];
      if (a.length < 8) continue;
      const q = quantile(a, 0.32);
      if (q > Math.max(0.1, s.p50 * 2.0 + 0.02)) continue;
      const u = (((i % 9) + 0.5) / 9) * 2 - 1,
        v = ((Math.floor(i / 9) + 0.5) / 7) * 2 - 1;
      pts.push({ x: basis(u, v), y: q, u, v });
    }
    if (pts.length < 38) return null;
    let c = [s.p50, 0, 0, 0, 0, 0];
    // Robust Huber IRLS; prevents bright remaining text and one dark badge from controlling the fit.
    for (let it = 0; it < 5; it++) {
      const A = Array.from({ length: 6 }, () => Array(6).fill(0)),
        b = Array(6).fill(0);
      for (const p of pts) {
        let res = Math.abs(p.y - p.x.reduce((n, x, i) => n + x * c[i], 0)),
          weight = it === 0 ? 1 : Math.min(1, 0.012 / Math.max(res, 0.00001));
        for (let i = 0; i < 6; i++) {
          b[i] += weight * p.x[i] * p.y;
          for (let j = 0; j < 6; j++) A[i][j] += weight * p.x[i] * p.x[j];
        }
      }
      for (let i = 0; i < 6; i++) A[i][i] += 0.0001;
      c = solve6(A, b);
      if (!c || c.some((x) => !Number.isFinite(x))) return null;
    }
    const rmse = Math.sqrt(pts.reduce((n, p) => n + (p.y - predict(c, p.u, p.v)) ** 2, 0) / pts.length);
    if (rmse > 0.04 || c.some((x) => Math.abs(x) > 0.45)) return null;
    return {
      version: 1,
      name,
      provisional,
      coeff: c,
      roi: [...roi],
      aspect: w / h,
      coverage: pts.length / 63,
      rmse,
      samples: 1,
    };
  }
  function isProfile(p) {
    return (
      p?.version === 1 &&
      typeof p.name === 'string' &&
      p.name.length <= 150 &&
      Array.isArray(p.coeff) &&
      p.coeff.length === 6 &&
      p.coeff.every((x) => Number.isFinite(x) && Math.abs(x) <= 0.45) &&
      Array.isArray(p.roi) &&
      p.roi.length === 4 &&
      p.roi.every((x) => Number.isFinite(x) && x >= 0 && x <= 1) &&
      p.roi[2] - p.roi[0] > 0.08 &&
      p.roi[3] - p.roi[1] > 0.08 &&
      Number.isFinite(p.aspect) &&
      p.aspect > 0 &&
      p.aspect < 10 &&
      Number.isFinite(p.rmse) &&
      p.rmse >= 0 &&
      p.rmse <= 0.04 &&
      Number.isFinite(p.coverage) &&
      p.coverage >= 0.6 &&
      p.coverage <= 1 &&
      Number.isInteger(p.samples) &&
      p.samples >= 1 &&
      p.samples <= 10000
    );
  }
  function calibrationScale(s, profile) {
    if (!s || !isProfile(profile)) return 0;
    // In new scenes, reduce correction if observed dark samples are already below the reference field.
    const a = [],
      { w, h, gray } = s,
      r = profile.roi;
    for (let y = 0; y < h; y += 2)
      for (let x = 0; x < w; x += 2) {
        let u = ((x + 0.5) / w - r[0]) / (r[2] - r[0]),
          v = (1 - (y + 0.5) / h - r[1]) / (r[3] - r[1]);
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        const b = predict(profile.coeff, u * 2 - 1, v * 2 - 1);
        if (b > 0.006) a.push(gray[y * w + x] / b);
      }
    if (a.length < 12) return 0;
    const low = quantile(a, 0.12);
    // Near-black reference-like frames get near-full scale; bright content gets conservative reduction.
    return clamp(Math.min(low * 0.94, 1 - 0.3 * step(1.4, 5, low)), 0, 1);
  }
  class CalibrationLearner {
    constructor() {
      this.reset();
    }
    reset() {
      this.candidate = null;
      this.count = 0;
      this.last = -Infinity;
    }
    observe(s, t) {
      if (!s || s.p50 > 0.12 || s.bright < 0.003 || s.bright > 0.16 || s.p95 - s.p05 < 0.05) return null;
      if (t < this.last || t - this.last > 2) {
        this.reset();
      }
      if (t - this.last < 0.22) return null;
      this.last = t;
      const p = fitBlackProfile(s, { name: 'Auto-learned black title card' });
      if (!p || p.rmse > 0.018 || p.coverage < 0.78) return null;
      if (
        !this.candidate ||
        this.candidate.coeff.reduce((n, x, i) => n + Math.abs(x - p.coeff[i]), 0) > 0.045
      ) {
        this.candidate = p;
        this.count = 1;
        return null;
      }
      this.candidate = {
        ...p,
        coeff: p.coeff.map((x, i) => (x + this.candidate.coeff[i] * this.count) / (this.count + 1)),
        samples: ++this.count,
      };
      return this.count >= 3 ? this.candidate : null;
    }
  }
  function fit(w, h, W, H) {
    const z = Math.min(W / w, H / h);
    return { width: w * z, height: h * z, x: (W - w * z) / 2, y: (H - h * z) / 2 };
  }
  function tone(y, floor) {
    return clamp((y - floor * (1 - y)) / (1 + floor * 0.08));
  }
  function formatClock(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const t = Math.floor(seconds),
      h = Math.floor(t / 3600),
      m = Math.floor((t % 3600) / 60),
      s = t % 60;
    return h > 0
      ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
      : m + ':' + String(s).padStart(2, '0');
  }
  function subtitleTime(s) {
    const a = s.trim().replace(',', '.').split(':');
    if (a.length < 2 || a.length > 3 || a.some((x) => !/^\d+(?:\.\d+)?$/.test(x))) return NaN;
    return a.reduce((n, x) => n * 60 + Number(x), 0);
  }
  function parseSubtitles(input) {
    if (typeof input !== 'string' || input.length > 2e6) throw Error('Subtitle file is too large or invalid');
    const blocks = input
        .replace(/^\uFEFF/, '')
        .replace(/\r\n?/g, '\n')
        .split(/\n[ \t]*\n+/),
      cues = [];
    for (const block of blocks) {
      const lines = block.split('\n'),
        i = lines.findIndex((x) => x.includes('-->'));
      if (i < 0) continue;
      if (lines[0].startsWith('NOTE') || lines[0].startsWith('STYLE')) continue;
      const [a, b] = lines[i].split('-->'),
        start = subtitleTime(a),
        end = subtitleTime((b || '').trim().split(/\s/)[0]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || start < 0) continue;
      const text = lines
        .slice(i + 1)
        .join('\n')
        .replace(/<\/?(?:b|i|u|c(?:\.[^>]*)?|v(?: [^>]*)?)>/gi, '')
        .trim();
      if (text) cues.push({ start, end, text: text.slice(0, 2000) });
      if (cues.length >= 20000) break;
    }
    return cues.sort((a, b) => a.start - b.start || a.end - b.end);
  }
  function cueAt(cues, t) {
    // Binary search, with bounded backwards search for overlapping cues.
    let lo = 0,
      hi = cues.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cues[mid].start <= t) lo = mid + 1;
      else hi = mid;
    }
    const out = [];
    for (let i = lo - 1; i >= 0 && i >= lo - 32; i--)
      if (cues[i].end > t && cues[i].start <= t) out.unshift(cues[i].text);
    return out.join('\n');
  }
  function resumePoint(record, duration) {
    return Number.isFinite(record) && Number.isFinite(duration) && record >= 15 && duration - record > 25
      ? record
      : 0;
  }
  // The backing store uses physical pixels without a fixed 2x DPR cap.
  function renderSize(width, height, dpr = 1, maxWidth = 8192, maxHeight = 8192, maxPixels = 33554432) {
    const W = Math.max(1, width),
      H = Math.max(1, height),
      scale = Math.min(Math.max(0.1, dpr), maxWidth / W, maxHeight / H, Math.sqrt(maxPixels / (W * H)));
    return {
      width: Math.max(1, Math.min(maxWidth, Math.round(W * scale))),
      height: Math.max(1, Math.min(maxHeight, Math.round(H * scale))),
      scale,
    };
  }
  class AutoHide {
    constructor({
      delay = 2500,
      now = () => performance.now(),
      setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
      clearTimer = (id) => globalThis.clearTimeout(id),
      enabled,
      apply,
    }) {
      this.delay = delay;
      this.now = now;
      this.setTimer = setTimer;
      this.clearTimer = clearTimer;
      this.enabled = enabled;
      this.apply = apply;
      this.timer = null;
      this.last = 0;
      this.hidden = false;
    }
    reveal() {
      if (this.timer !== null) this.clearTimer(this.timer);
      this.timer = null;
      this.last = this.now();
      this.hidden = false;
      this.apply(false);
      if (this.enabled()) this.arm();
    }
    arm() {
      this.timer = this.setTimer(() => {
        this.timer = null;
        if (!this.enabled()) return;
        const left = this.delay - (this.now() - this.last);
        if (left > 0) {
          this.timer = this.setTimer(() => this.expire(), left);
          return;
        }
        this.expire();
      }, this.delay);
    }
    expire() {
      if (!this.enabled()) {
        this.reveal();
        return;
      }
      this.hidden = true;
      this.apply(true);
    }
  }
  const api = {
    surveyTimes,
    summarize,
    exposure,
    clamp,
    lin,
    lum,
    smooth,
    step,
    stats,
    target,
    Controller,
    FieldEstimator,
    radialObservation,
    detectBars,
    fitBlackProfile,
    isProfile,
    calibrationScale,
    CalibrationLearner,
    predict,
    fit,
    tone,
    modes,
    formatClock,
    subtitleTime,
    parseSubtitles,
    cueAt,
    resumePoint,
    renderSize,
    AutoHide,
  };
  if (typeof module !== 'undefined') module.exports = api;
  root.FrameCore = api;
})(globalThis);
