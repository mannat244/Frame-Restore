// Pass a local test file for a timed playback benchmark, or --scan for a long timeline test.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const b = await chromium.launch({ channel: process.env.BROWSER || 'chrome' });
  try {
    const page = await b.newPage({
      viewport: { width: 1920, height: 1080 },
      screen: { width: 1920, height: 1080 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto(pathToFileURL('dist/FrameRestore.html').href);
    await page.setInputFiles('#file', process.argv[2]);
    await page.waitForFunction(() => video.currentTime > 1 && !video.paused);
    if (process.argv.includes('--scan')) {
      await page.click('#pictureToggle');
      await page.click('#scan');
      const start = await page.evaluate(() => video.currentTime);
      await page.waitForSelector('#forgetScan', { timeout: 120000 });
      const result = await page.evaluate(() => ({
        duration: video.duration,
        paused: video.paused,
        position: video.currentTime,
        scan: scanNote.textContent,
      }));
      assert(result.paused && Math.abs(result.position - start) < 0.05);
      console.log(result);
      await page.evaluate(() => (video.currentTime = video.duration - 20));
      await page.waitForFunction(() => !video.seeking && video.currentTime > video.duration - 21);
      await page.click('#play');
      await page.waitForFunction(() => video.currentTime > video.duration - 18);
      console.log('After seek', await page.locator('#time').textContent());
      await page.evaluate(() => (video.currentTime = video.duration / 2));
      await page.waitForFunction(() => !video.seeking);
      await page.click('#play');
      await page.waitForFunction(() => video.paused);
      await page.reload();
      await page.setInputFiles('#file', process.argv[2]);
      await page.waitForFunction(() => !video.paused && Math.abs(video.currentTime - video.duration / 2) < 4);
      console.log('Resumed at', await page.locator('#time').textContent());
    } else {
      await page.click('#full');
      await page.waitForFunction(() => document.fullscreenElement && layout.classList.contains('autoHide'));
      const read = () =>
        page.evaluate(() => {
          const q = video.getVideoPlaybackQuality();
          return {
            t: video.currentTime,
            total: q.totalVideoFrames,
            dropped: q.droppedVideoFrames,
            stats: metrics.textContent,
          };
        });
      const start = await read();
      await page.waitForTimeout(60000);
      const end = await read();
      const frames = end.total - start.total,
        dropped = end.dropped - start.dropped;
      const report = {
        browser: b.version(),
        start,
        end,
        frames,
        dropped,
        percent: (dropped / frames) * 100,
        errors,
      };
      console.log(report);
      if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(report, null, 2) + '\n');
      assert(end.t - start.t > 59 && frames > 0);
      assert(end.stats.includes('Render callbacks'));
    }
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})();
