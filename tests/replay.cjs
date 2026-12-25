// Optional private regression. Decode and crop the Original half in memory.
// The temporary canvas is substituted only at upload so the UI is not analyzed.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
(async () => {
  const b = await chromium.launch({ channel: process.env.BROWSER || 'chrome' });
  try {
    for (const [i, clip] of process.argv.slice(2).entries()) {
      const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
      const errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      await p.goto(pathToFileURL('dist/FrameRestore.html').href);
      await p.evaluate(
        (top) => {
          const crop = document.createElement('canvas');
          Object.assign(crop, { width: 744, height: 306, videoWidth: 744, videoHeight: 306 });
          const ctx = crop.getContext('2d');
          const upload = FrameEngine.prototype.upload,
            render = FrameEngine.prototype.render;
          const counts = (window.log = {
            frames: 0,
            cards: 0,
            brightestCut: 0,
            soft: 0,
            cutResets: 0,
            peakShadowLift: 0,
          });
          FrameEngine.prototype.upload = function (src, q) {
            ctx.drawImage(src, 0, top, 744, 306, 0, 0, 744, 306);
            return upload.call(this, crop, q);
          };
          FrameEngine.prototype.render = function (opts) {
            const p = opts.params;
            counts.frames++;
            if (p.card) counts.cards++;
            counts.brightestCut = Math.max(counts.brightestCut, p.highlights);
            counts.peakShadowLift = Math.max(counts.peakShadowLift, p.shadows);
            return render.call(this, opts);
          };
          const update = FrameCore.Controller.prototype.update;
          FrameCore.Controller.prototype.update = function (...args) {
            const p = update.apply(this, args);
            if (p.status === 'Soft scene') counts.soft++;
            if (p.status.startsWith('Scene cut')) counts.cutResets++;
            return p;
          };
          video.muted = true;
        },
        i ? 378 : 268,
      );
      await p.setInputFiles('#file', clip);
      await p.waitForFunction(() => video.ended, null, { timeout: 48000 });
      const report = await p.evaluate(() => ({
        ...window.log,
        seconds: video.duration,
        dropped: video.getVideoPlaybackQuality().droppedVideoFrames,
        failed: video.classList.contains('native'),
      }));
      console.log(report);
      assert(!report.failed && report.frames > 100);
      assert.equal(report.cards, 0);
      if (i) {
        assert(report.brightestCut > 0.02);
        assert(report.soft > 0);
      }
      assert.deepEqual(errors, []);
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
