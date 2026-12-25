const test = require('node:test'),
  assert = require('node:assert/strict');
const C = require('../src/core.js'),
  P = require('../src/profiles.js');
const preset = require('../src/interval.json');
function sample(offset = 0) {
  const data = new Uint8Array(160 * 80 * 4);
  for (let y = 0; y < 80; y++)
    for (let x = 0; x < 160; x++) {
      const gray = 25 + Math.round(43 * Math.exp(-(((x - 94) / 52) ** 2 + ((y - 62) / 43) ** 2))) + offset;
      const ink = y > 29 && y < 42 && x > 52 && x < 105 && x % 9 < 4;
      data.set(ink ? [207, 63, 48, 255] : [gray, gray, gray, 255], (y * 160 + x) * 4);
    }
  return C.stats(data, 160, 80);
}
test('Interval grid has the right orientation and a compatible legacy fit', () => {
  assert(C.isProfile(preset));
  const p = P.read(P.serialize(preset));
  assert.deepEqual(p, preset);
  assert(P.texture(p).map[9 * 16 + 9] > P.texture(p).map[9]);
  assert(P.compatible(p, null, 1280 / 529));
  assert(!P.compatible(p, null, 16 / 9));
  assert(P.compatible(p, { roi: [0, 0.132, 1, 0.868] }, 16 / 9));
});
test('a stable title creates a profile, seeks and ordinary frames reset evidence', () => {
  const s = sample(),
    f = new P.Finder();
  assert.equal(f.observe(s, 0, 2), null);
  assert.equal(f.observe(s, 0.2, 2), null);
  assert.equal(f.observe(s, 0.4, 2), null);
  assert.equal(f.observe(null, 0.6, 2), null);
  assert.equal(f.observe(s, 1, 2), null);
  assert.equal(f.observe(s, 1.2, 2), null);
  assert.equal(f.observe(s, 1.4, 2), null);
  const p = f.observe(s, 1.6, 2);
  assert.equal(p.samples, 4);
  assert(p.grid);
  assert.equal(f.observe(s, 0.1, 2), null);
  assert.equal(f.observe(sample(9), 0.25, 2), null);
  assert.equal(f.count, 1);
});
test('profile strength backs off over black and mismatching titles', () => {
  const s = sample(),
    dark = C.stats(new Uint8Array(160 * 80 * 4), 160, 80);
  assert.equal(P.scale(dark, preset), 0);
  assert.equal(P.build(dark, 2, 'empty'), null);
  const card = C.target(s).card;
  assert.equal(P.matchCard(card, preset, 0), card);
  const far = { ...card, map: card.map.map(() => 2) };
  assert.equal(P.matchCard(far, preset, 1), far);
  const local = P.build(s, 2, 'test');
  assert(P.matchCard(card, local, 1).amount > card.amount);
});
test('assisted profile parses markdown, interpolates the map and round trips', () => {
  const a = {
    type: 'FrameRestore-grid-1',
    aspect: 2.4,
    levels: [
      [22, 54, 93, 68, 31],
      [22, 41, 71, 60, 27],
      [19, 26, 50, 36, 20],
    ],
  };
  const p = P.read('```json\n' + JSON.stringify(a) + '\n```');
  assert.equal(p.grid.length, 10);
  assert.equal(p.grid[0].length, 16);
  assert.deepEqual(JSON.parse(P.serialize(p)), a);
  assert(P.scale(sample(), p) >= 0);
  for (const value of [
    { ...a, aspect: -1 },
    { ...a, levels: [[4]] },
    { ...a, levels: a.levels.map((r) => r.map(() => 251)) },
    { ...a, command: 'never' },
    { ...a, usable: false },
    { ...preset, grid: [] },
  ]) {
    assert.throws(() => P.read(JSON.stringify(value)));
  }
  assert.throws(() => P.read('a'.repeat(70000)));
});
