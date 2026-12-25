// Optional local regression probe. Supply the interval, logo wipe and daylight wipe PNGs in order.
// The latter two are evaluated on their Original portions only. Never treat the other side as raw input.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' });
  try {
    const page = await browser.newPage();
    const input = process.argv.slice(2);
    assert.equal(input.length, 3);
    await page.goto(pathToFileURL(process.env.PLAYER || 'dist/FrameRestore.html').href);
    await page.evaluate(() => {
      const el = document.createElement('input');
      el.type = 'file';
      el.multiple = true;
      el.id = 'examples';
      document.body.appendChild(el);
    });
    await page.setInputFiles('#examples', input);
    const results = await page.evaluate(async () => {
      const output = [];
      for (const [i, f] of [...examples.files].entries()) {
        const image = await createImageBitmap(f);
        const [left, top, w, h] = [
          [0, 22, 1490, 616],
          [0, 80, 733, 565],
          [0, 80, 510, 555],
        ][i];
        const source = document.createElement('canvas');
        Object.assign(source, { width: w, height: h, videoWidth: w, videoHeight: h });
        const ctx = source.getContext('2d');
        ctx.drawImage(image, left, top, w, h, 0, 0, w, h);
        const original = ctx.getImageData(0, 0, w, h).data;
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        const engine = new FrameEngine(cv),
          g = engine.g;
        engine.upload(source, 'balanced');
        const roi = [0, 0, 1, 1],
          s = engine.analyse(roi);
        const controller = new FrameCore.Controller();
        const inspect = () => {
          const p = controller.params;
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
          const pixels = new Uint8Array(w * h * 4);
          g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, pixels);
          const luma = (a, j) => FrameCore.lum(a[j], a[j + 1], a[j + 2]);
          function box(x, y, dx, dy) {
            let a = 0,
              b = 0;
            for (let u = x; u < x + dx; u++)
              for (let v = y; v < y + dy; v++) {
                a += luma(original, (v * w + u) * 4);
                b += luma(pixels, ((h - 1 - v) * w + u) * 4);
              }
            return [a, b].map((n) => +(n / dx / dy).toFixed(1));
          }
          let err = 0,
            n = 0;
          for (let j = 0; j < w * h; j++) {
            const k = j * 4;
            if (original[k] > 145 && original[k] - original[k + 2] > 75) {
              const l = ((h - 1 - Math.floor(j / w)) * w + (j % w)) * 4;
              for (let c = 0; c < 3; c++) err += Math.abs(original[k + c] - pixels[l + c]);
              n++;
            }
          }
          return {
            scene: p.status,
            shadow: p.shadows,
            amount: p.card?.amount,
            hotspot: i === 0 ? box(755, 85, 110, 90) : box(485, 60, 120, 90),
            edge: box(35, 60, 100, 100),
            letterError: n ? +(err / n / 3).toFixed(2) : null,
          };
        };
        controller.update(s, 0, 'capture');
        const first = inspect();
        for (let k = 1; k <= 6; k++) controller.update(s, k * 0.21, 'capture');
        const last = inspect();
        const { low, median, high, edge, bright, clip, roi: region } = s;
        output.push({ low, median, high, edge, bright, clip, region, card: s.card?.score, first, last });
        engine.dispose();
        image.close();
      }
      return output;
    });
    console.log(JSON.stringify(results, null, 2));
    if (!process.env.PLAYER) {
      for (const { first, last } of results.slice(0, 2)) {
        assert.equal(first.shadow, 0);
        assert.equal(last.scene, 'Title background');
        assert(last.letterError < 1);
        assert(last.hotspot[1] < last.hotspot[0] * 0.65);
      }
      assert.equal(results[2].last.scene, 'Balanced scene');
    }
  } finally {
    await browser.close();
  }
})();
