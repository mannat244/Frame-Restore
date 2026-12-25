const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' });
  try {
    const page = await browser.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text());
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL('dist/FrameRestore.html').href);
    const check = await page.evaluate(async () => {
      const c = document.createElement('canvas');
      Object.assign(c, { width: 640, height: 320, videoWidth: 640, videoHeight: 320 });
      const ctx = c.getContext('2d');
      const paint = (title) => {
        if (title) {
          const gradient = ctx.createRadialGradient(365, 80, 0, 365, 80, 340);
          gradient.addColorStop(0, '#555555');
          gradient.addColorStop(1, '#191919');
          ctx.fillStyle = gradient;
          ctx.fillRect(0, 0, 640, 320);
          ctx.font = 'bold 58px sans-serif';
          ctx.fillStyle = '#e64523';
          ctx.fillText('FRAME', 218, 203);
        } else {
          ctx.fillStyle = '#505050';
          ctx.fillRect(0, 0, 640, 320);
          ctx.fillStyle = '#ada69e';
          ctx.fillRect(0, 120, 640, 200);
        }
      };
      paint(true);
      const cv = document.createElement('canvas');
      cv.width = 640;
      cv.height = 320;
      const engine = new FrameEngine(cv),
        g = engine.g;
      engine.upload(c, 'balanced');
      const roi = [0, 0, 1, 1],
        s = engine.analyse(roi),
        params = FrameCore.target(s);
      const z = [0, 0, 0, 0];
      function read() {
        engine.render({
          mode: 1,
          strength: 0.75,
          params,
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
        const a = new Uint8Array(4);
        g.readPixels(365, 239, 1, 1, g.RGBA, g.UNSIGNED_BYTE, a);
        return a[0];
      }
      const first = read();
      paint(false);
      engine.upload(c, 'balanced');
      const stale = read();
      engine.dispose();
      // Run an encoded title-to-daylight cut through the actual file-open and playback path.
      document.getElementById('pictureToggle').click();
      window.observed = [];
      const scene = document.getElementById('scene');
      const observer = new MutationObserver(() => {
        const value = scene.textContent;
        if (document.getElementById('video').currentTime > 0.12 && window.observed.at(-1) !== value)
          window.observed.push(value);
      });
      observer.observe(scene, { childList: true });
      document.getElementById('video').muted = true;
      return { first, stale };
    });
    console.log('Title at 85 and first frame after cut at 80', check);
    assert(check.first < 55);
    assert.equal(check.stale, 80);
    await page.setInputFiles('#file', 'tests/fixtures/cut.mp4');
    await page.waitForFunction(() => video.ended, null, { timeout: 15000 });
    const observed = await page.evaluate(() => window.observed);
    console.log('Detected', observed);
    assert(observed.includes('Title background'));
    assert.notEqual(observed.at(-1), 'Title background');
    assert.deepEqual(errors, []);
    console.log('PASS automatic detection and release in encoded playback');
  } finally {
    await browser.close();
  }
})();
