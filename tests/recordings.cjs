// Offline, numerical analysis of two side-by-side demonstration recordings.
// Only the Original video pane is sampled. The right pane already has effects.
const { spawnSync } = require('node:child_process');
const core = require('../src/core.js');
const assert = require('node:assert/strict');
const fps = Number(process.env.FPS || 10),
  w = 160,
  h = 66,
  size = w * h * 4;
for (const [index, path] of process.argv.slice(2).entries()) {
  const crop = index ? '744:306:0:378' : '744:306:0:268';
  const raw = spawnSync(
    process.env.FFMPEG || 'ffmpeg',
    [
      '-loglevel',
      'error',
      '-i',
      path,
      '-an',
      '-vf',
      'fps=' + fps + ',crop=' + crop + ',scale=160:66,vflip',
      '-pix_fmt',
      'rgba',
      '-f',
      'rawvideo',
      '-',
    ],
    { maxBuffer: 60e6 },
  );
  if (raw.error) throw raw.error;
  assert.equal(raw.status, 0, raw.stderr.toString());
  const ctl = new core.Controller();
  let last = null,
    card = 0,
    frames = 0;
  for (let k = 0; k < raw.stdout.length; k += size) {
    const s = core.stats(raw.stdout.subarray(k, k + size), w, h);
    const t = frames / fps;
    const p = ctl.update(s, t, 'capture');
    if (s.card) card++;
    const delta = last
      ? s.gray.reduce((sum, x, i) => sum + Math.abs(x - last.gray[i]), 0) / s.gray.length
      : 0;
    const sharp = [];
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const j = y * w + x;
        sharp.push(
          Math.abs(s.gray[j] - (s.gray[j - 1] + s.gray[j + 1] + s.gray[j - w] + s.gray[j + w]) * 0.25),
        );
      }
    sharp.sort((a, b) => a - b);
    if (delta > 0.07 || frames % 6 === 0 || s.card)
      console.log(
        [
          t.toFixed(1),
          s.low,
          s.median,
          s.high,
          Math.round(s.whiteCoverage * 100),
          Math.round(s.edge * 1000),
          Math.round(sharp[Math.floor(sharp.length * 0.9)] * 1000),
          Math.round(delta * 100),
          p.shadows.toFixed(2),
          p.highlights.toFixed(2),
          p.haze.toFixed(2),
          p.status,
        ].join(' '),
      );
    last = s;
    frames++;
  }
  console.log({ frames, card });
  assert.equal(card, 0, 'A non-title recording was treated as a title');
}
