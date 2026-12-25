const test = require('node:test'),
  assert = require('node:assert/strict');
const C = require('../src/core.js');

test('soft-focus colored patches do not count as bright lettering', () => {
  const w = 160,
    h = 66,
    pixels = new Uint8Array(w * h * 4);
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) {
      const field = Math.exp(-(((x - 95) / 15) ** 2 + ((y - 42) / 19) ** 2));
      pixels.set(
        [70 + Math.floor(127 * field), 70 + Math.floor(70 * field), 70 + Math.floor(52 * field), 255],
        4 * (y * w + x),
      );
    }
  const stats = C.stats(pixels, w, h);
  assert(!stats.card);
  const p = C.target(stats);
  assert.equal(p.status, 'Soft scene');
  assert(p.detail < C.target({ ...stats, edge: 0.06 }).detail);
});
test('small near-white areas trigger highlight control only on broadly elevated exposure', () => {
  const elevated = { median: 140, low: 70, high: 223, whiteCoverage: 0.06 };
  assert(C.exposure(elevated, 'capture').highlights > 0.07);
  assert.equal(C.exposure({ ...elevated, median: 90, low: 10 }, 'capture').highlights, 0);
});
test('a moderate change in linear light still resets when tone distributions differ', () => {
  const create = (code) => C.stats(new Uint8Array(80 * 40 * 4).fill(code), 80, 40);
  const ctl = new C.Controller();
  ctl.update(create(23), 0, 'capture');
  assert.equal(ctl.update(create(106), 0.2, 'capture').status, 'Scene cut — reset');
});

function sample({ ink = true, texture = false, offset = 0, corner = false, base = 24 } = {}) {
  const w = 160,
    h = 76;
  const pixels = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const z =
        base +
        offset +
        Math.round(43 * Math.exp(-(((x - 91) / 53) ** 2 + ((y - 57) / 40) ** 2))) +
        (texture ? (x * 7 + y * 3) % 23 : 0);
      const marked = corner ? x < 19 && y > 70 : ink && y >= 24 && y <= 34 && x > 43 && x < 120 && x % 13 < 4;
      pixels.set(marked ? [218, 81, 54, 255] : [z, z, z, 255], 4 * (y * w + x));
    }
  return C.stats(pixels, w, h);
}
test('off-axis smooth glow, sparse color lettering and a shadow boost are distinguished', () => {
  const s = sample(),
    p = C.target(s);
  assert(p.card?.score > 0.8);
  assert.equal(p.shadows, 0);
  assert.equal(p.halo, 0);
  assert.equal(p.floor, 0);
  const map = p.card.map;
  assert(map[7 * 16 + 9] > map[2 * 16 + 9] + 12);
  assert(map[7 * 16 + 9] > map[7 * 16 + 1] + 15);
  assert.equal(map.length, 160);
});
test('texture, a corner watermark, a clean ramp, and a bright scene do not trigger the backdrop', () => {
  for (const opts of [{ texture: true }, { corner: true }, { ink: false }, { base: 130 }]) {
    assert.equal(sample(opts).card, null);
  }
});
test('automatic field respects profile and manual overrides', () => {
  const s = sample();
  for (const profile of ['original', 'cinema', 'projector', 'lecture']) assert(!C.target(s, profile).card);
  const ctl = new C.Controller();
  assert(!ctl.update(s, 0, 'capture', null, false).card);
  assert(ctl.update(s, 0.1, 'capture').card);
  assert(!ctl.update(s, 0.2, 'capture', null, false).card);
});
test('consistent frames strengthen correction, cuts and seeks release the field immediately', () => {
  const ctl = new C.Controller(),
    s = sample(),
    other = sample({ texture: true });
  const first = ctl.update(s, 0, 'capture');
  const next = ctl.update(sample({ offset: 1 }), 0.1, 'capture');
  assert(next.card.amount > first.card.amount);
  assert(!ctl.update(other, 0.2, 'capture').card);
  assert(ctl.params.shadows > 0);
  assert.equal(ctl.update(s, 0.3, 'capture').shadows, 0);
  ctl.reset();
  assert(!ctl.params.card);
  assert.equal(ctl.update(s, 0, 'capture').card.amount, first.card.amount);
});
