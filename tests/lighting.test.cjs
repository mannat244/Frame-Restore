const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/core.js');
function ramp(lo, hi) {
  const bytes = new Uint8Array(256 * 64 * 4);
  for (let i = 0; i < 256 * 64; i++) {
    const n = Math.round(lo + ((hi - lo) * (i % 256)) / 255);
    bytes.set([n, n, n, 255], i * 4);
  }
  return core.stats(bytes, 256, 64);
}
test('shadow and highlight estimates respond separately and ignore flat fields', () => {
  const dark = core.target(ramp(0, 48)),
    bright = core.target(ramp(192, 255));
  assert(dark.shadows > 0.7 && !dark.highlights);
  assert(bright.highlights > 0.18 && !bright.shadows);
  for (const code of [0, 12, 32, 200, 248, 255]) {
    const p = core.target(ramp(code, code));
    assert(!p.shadows && !p.highlights);
  }
});
test('reference changes threshold conservatively, cinema stays gentle, original/projector bypass', () => {
  const s = ramp(0, 140);
  const gain = core.target(s).shadows;
  assert(core.target(s, 'capture', { median: 190 }).shadows > gain);
  assert(core.target(s, 'capture', { median: 30 }).shadows < gain);
  assert(core.target(s, 'cinema').shadows < gain);
  for (const name of ['projector', 'original']) {
    assert.equal(core.target(s, name).shadows, 0);
    assert.equal(core.target(ramp(170, 255), name).highlights, 0);
  }
});
test('mixed exposures protect both ends without dimming isolated bright points', () => {
  function frame(count) {
    const data = new Uint8Array(100 * 50 * 4);
    for (let i = 0; i < 5000; i++) {
      const value = i % 100 < count ? 245 : 8 + (i % 50);
      data.set([value, value, value, 255], i * 4);
    }
    return core.target(core.stats(data, 100, 50));
  }
  const mixed = frame(24);
  assert(mixed.shadows > 0.4 && mixed.highlights > 0.1);
  assert.equal(frame(3).highlights, 0);
});
test('bounded scan spans a three-hour movie and short clips', () => {
  for (const n of [0, NaN, Infinity, -1]) assert.deepEqual(core.surveyTimes(n), []);
  for (const n of [0.2, 15, 3600, 10800, 60000]) {
    const times = core.surveyTimes(n);
    assert(times.length > 0 && times.length <= 120);
    assert(times.every((t, i) => t > 0 && t < n && (!i || t > times[i - 1])));
  }
  assert.deepEqual(core.surveyTimes(10800).slice(-1), [10755]);
  assert.equal(core.summarize([1, 3]), null);
  assert.equal(core.summarize([230, 219, 4, 3, 120, 127, 98]).median, 120);
});
test('new corrections stay finite through cuts, dropped frames, and seeks', () => {
  const controller = new core.Controller(),
    a = ramp(0, 48),
    b = ramp(198, 255);
  for (let i = 0; i < 200; i++) {
    const p = controller.update(i % 7 ? a : b, (i % 50) * 0.2, 'capture');
    assert(p.shadows >= 0 && p.shadows <= 0.96 && p.highlights >= 0 && p.highlights <= 0.21);
  }
  controller.reset();
  assert.equal(controller.params.shadows + controller.params.highlights, 0);
});
