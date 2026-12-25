// Use only the bundled demo for public screenshots.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
(async () => {
  const b = await chromium.launch({ channel: process.env.BROWSER || 'chrome' });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    p.setDefaultTimeout(7000);
    await p.goto(pathToFileURL('public/index.html').href);
    await p.screenshot({ path: 'docs/landing.jpg', quality: 92 });
    await p.click('#demo');
    await p.waitForFunction(() => video.currentTime > 0.1);
    await p.evaluate(() => {
      video.pause();
      video.currentTime = 2.2;
    });
    await p.waitForFunction(() => !video.seeking && !divider.hidden);
    await p.mouse.move(0, 0);
    await p.screenshot({ path: 'docs/playback.jpg', quality: 90 });
    await p.click('#pictureToggle');
    await p.locator('#profiles>summary').click();
    await p.setInputFiles('#calFile', 'examples/demo-16x9.json');
    await p.waitForFunction(() => profileBadge.textContent === 'Applied');
    await p.evaluate(() => {
      drawer.scrollTop = profiles.offsetTop - 74;
    });
    await p.mouse.move(0, 0);
    await p.waitForTimeout(200);
    await p.locator('#drawer').screenshot({ path: 'docs/profile.png' });
    await p.click('#clearCal');
    await p.locator('#jsonTools>summary').click();
    await p.fill('#pasteProfile', require('node:fs').readFileSync('examples/demo-16x9.json', 'utf8'));
    await p.click('#applyJSON');
    assert.equal(await p.textContent('#profileBadge'), 'Applied');
    console.log('Verified the README example through both JSON workflows');
  } finally {
    await b.close();
  }
})();
