// Local checks on the left-hand Original panes of the two demonstration recordings.
// Only a cropped in-memory test clip is passed to Chrome.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome' });
  try {
    for (const [i, file] of process.argv.slice(2).entries()) {
      const r = spawnSync(
        process.env.FFMPEG || 'ffmpeg',
        [
          '-loglevel',
          'error',
          '-i',
          file,
          '-vf',
          'crop=744:306:0:' + (i ? 378 : 268) + ',fps=10',
          '-an',
          '-c:v',
          process.env.H264_ENCODER || 'h264_mf',
          '-pix_fmt',
          'nv12',
          '-b:v',
          '2M',
          '-movflags',
          'frag_keyframe+empty_moov',
          '-f',
          'mp4',
          'pipe:1',
        ],
        { maxBuffer: 24e6 },
      );
      if (r.status) throw Error(r.stderr.toString());
      const p = await browser.newPage({ viewport: { width: 1088, height: 720 } });
      p.setDefaultTimeout(8000);
      const errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      await p.goto(pathToFileURL('dist/FrameRestore.html').href);
      await p.click('#pictureToggle');
      await p.click('#profiles>summary');
      await p.setInputFiles('#file', { name: 'probe.mp4', mimeType: 'video/mp4', buffer: r.stdout });
      await p.waitForFunction(() => video.currentTime > 0.08);
      await p.evaluate(() => video.pause());
      await p.click('#intervalProfile');
      await p.waitForFunction(() => profileBadge.textContent === 'Applied');
      for (const t of i ? [0.3, 1, 3.8, 10.5, 16.7, 22.2, 24.6, 27] : [1.2, 4.6, 6.7]) {
        const report = await p.evaluate(async (t) => {
          const jump = new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }));
          video.currentTime = t;
          await jump;
          const g = canvas.getContext('webgl2'),
            w = canvas.width,
            h = canvas.height;
          const read = () => {
            const buffer = new Uint8Array(w * h * 4);
            g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, buffer);
            let mean = 0,
              black = 0,
              count = 0;
            for (let j = 0; j < buffer.length; j += 4) {
              const value = FrameCore.lum(buffer[j], buffer[j + 1], buffer[j + 2]);
              mean += value;
              black += value < 3;
              count++;
            }
            return { luma: +(mean / count).toFixed(2), black: +((black / count) * 100).toFixed(2) };
          };
          const on = read(),
            info = calStatus.textContent;
          useCal.click();
          const off = read();
          useCal.click();
          const again = read();
          return { t, on, off, again, info, error: g.getError() };
        }, t);
        console.log(JSON.stringify(report));
        assert.equal(report.error, 0);
        assert.deepEqual(report.on, report.again);
        assert(report.on.black - report.off.black < 1);
      }
      assert.deepEqual(errors, []);
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
