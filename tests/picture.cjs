// Drive the standalone player on exact, uncompressed neutral ramps through the real GL passes.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
(async () => {
  const b = await chromium.launch({ channel: process.env.BROWSER || 'chrome', headless: true });
  try {
    const page = await b.newPage();
    await page.goto(pathToFileURL(process.argv[2] || 'dist/FrameRestore.html').href);
    const result = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 90;
      const engine = new FrameEngine(c),
        g = engine.g;
      const input = document.createElement('canvas');
      input.width = c.width;
      input.height = c.height;
      const ctx = input.getContext('2d');
      Object.assign(input, { videoWidth: 160, videoHeight: 90 });
      const ramp = (lo, hi, profile = 'capture', roi = [0, 0, 1, 1]) => {
        for (let x = 0; x < 160; x++) {
          let val = Math.round(lo + ((hi - lo) * x) / 159);
          ctx.fillStyle = 'rgb(' + val + ',' + val + ',' + val + ')';
          ctx.fillRect(x, 0, 1, 90);
        }
        engine.upload(input, 'balanced');
        const s = engine.analyse(roi),
          p = FrameCore.target(s, profile);
        const z = [0, 0, 0, 0];
        engine.render({
          mode: 1,
          strength: 0.75,
          params: { ...p, detail: p.detail * 0.85 },
          roi,
          split: 0.5,
          gamma: 1,
          lift: 0,
          denoise: 0,
          manualVeil: 0,
          fieldRect: s.roi,
          fieldVeil: 0,
          fieldFalloff: 0,
          calA: z,
          calB: z,
          calRect: roi,
          scaleMode: 'auto',
        });
        const bytes = new Uint8Array(640);
        g.readPixels(0, 45, 160, 1, g.RGBA, g.UNSIGNED_BYTE, bytes);
        const codes = Array.from({ length: 160 }, (_, x) => bytes[x * 4]);
        const error = g.getError();
        if (error) throw Error('GL ' + error);
        return {
          first: codes[0],
          mid: codes[80],
          last: codes[159],
          levels: new Set(codes).size,
          inversions: codes.filter((v, i) => v < codes[i - 1]).length,
          maxError: Math.max(...codes.map((v, x) => Math.abs(v - Math.round(lo + ((hi - lo) * x) / 159)))),
        };
      };
      return {
        gpu: engine.renderer,
        dark: ramp(0, 48),
        bright: ramp(192, 255),
        identity: ramp(0, 255, 'original'),
        black: ramp(0, 0),
        white: ramp(255, 255),
        region: ramp(0, 48, 'capture', [0.2, 0, 0.8, 1]),
      };
    });
    console.log(JSON.stringify(result, null, 2));
    for (const k of ['identity', 'black', 'white']) assert.equal(result[k].maxError, 0, k);
    if (!process.argv[2]) {
      assert(result.dark.mid >= 28 && result.dark.first === 0 && result.dark.levels >= 47);
      assert(result.bright.mid <= 218 && result.bright.last <= 248 && result.bright.levels >= 50);
      assert.equal(result.region.last, 48);
      assert(result.region.mid > 24);
      assert.equal(result.dark.inversions + result.bright.inversions, 0);
    }
  } finally {
    await b.close();
  }
})();
