// Smoke-test the production file at a nested URL on an ephemeral loopback port.
const { chromium } = require('playwright-core');
const http = require('node:http');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { once } = require('node:events');

(async () => {
  const html = fs.readFileSync('public/index.html');
  assert(html.equals(fs.readFileSync('dist/FrameRestore.html')));
  const server = http.createServer((req, res) => {
    if (req.url !== '/player/') {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let b;
  try {
    const url = 'http://127.0.0.1:' + server.address().port + '/player/';
    b = await chromium.launch({ channel: process.env.BROWSER || 'chrome' });
    const p = await b.newPage();
    const requests = [],
      errors = [];
    p.setDefaultTimeout(8500);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    await p.goto(url);
    assert(
      await p.evaluate(
        () =>
          controls.inert &&
          play.disabled &&
          !empty.hidden &&
          getComputedStyle(art).backgroundImage.includes('image/webp'),
      ),
    );
    const check = async (landing) => {
      for (const [width, height] of [
        [320, 568],
        [360, 740],
        [390, 844],
        [568, 320],
        [667, 375],
        [768, 1024],
        [800, 600],
        [1024, 700],
        [1380, 780],
      ]) {
        await p.setViewportSize({ width, height });
        const issues = await p.evaluate((landing) => {
          const issues = [];
          const check = landing
            ? [open2, demo, sampleSplit, pictureToggle, playlistToggle]
            : [play, full, quickMode, compare, cc, seek, pictureToggle, playlistToggle, returnHome];
          for (const el of check) {
            const box = el.getBoundingClientRect();
            if (
              !box.width ||
              box.left < -0.5 ||
              box.right > innerWidth + 0.5 ||
              box.top < 0 ||
              box.bottom > innerHeight + 0.5
            )
              issues.push('bounds ' + el.id);
            if (!el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)))
              issues.push('covered ' + el.id);
          }
          if (landing && sampleLabels.getBoundingClientRect().width) {
            const a = sampleLabels.getBoundingClientRect(),
              b = intro.getBoundingClientRect();
            if (a.right > b.left && a.left < b.right && a.top < b.bottom && a.bottom > b.top)
              issues.push('labels overlap prompt');
          }
          if ([controls, titlebar].some((el) => el.scrollWidth > el.clientWidth + 1)) issues.push('overflow');
          return issues;
        }, landing);
        assert.deepEqual(
          issues,
          [],
          width + 'x' + height + ' ' + (landing ? 'landing' : 'transport') + ' ' + issues.join(', '),
        );
      }
    };
    await check(true);
    await p.focus('#sampleSplit');
    await p.keyboard.press('ArrowRight');
    assert.equal(await p.getAttribute('#sampleSplit', 'aria-valuenow'), '55');
    await p.keyboard.press('Tab');
    const handle = await p.locator('#sampleSplit').boundingBox();
    await p.mouse.move(handle.x + 22, handle.height / 2);
    await p.mouse.down();
    await p.mouse.move(1104, 425, { steps: 3 });
    await p.mouse.up();
    assert.equal(await p.getAttribute('#sampleSplit', 'aria-valuenow'), '80');
    await p.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(['test'], 'test.mp4', { type: 'video/mp4' }));
      document.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt }));
      if (!document.body.classList.contains('dropping')) throw Error('missing drop feedback');
      document.dispatchEvent(new DragEvent('dragleave'));
    });
    await p.click('#demo');
    await p.waitForFunction(
      () => !video.paused && video.currentTime > 0.1 && video.duration === 12 && !divider.hidden,
    );
    await p.waitForFunction(
      () => controls.inert && titlebar.inert && getComputedStyle(controls).visibility === 'hidden',
    );
    await p.mouse.move(500, 350);
    await p.waitForFunction(() => !controls.inert && !titlebar.inert);
    await p.evaluate(() => video.pause());
    await check(false);
    await p.hover('#seek');
    await p.waitForTimeout(200);
    assert(await p.isVisible('#seekTip'));
    assert.match(await p.locator('#seek').evaluate((el) => getComputedStyle(el).backgroundSize), /6px/);
    await p.click('#quickMode');
    assert(await p.evaluate(() => video.classList.contains('native')));
    await p.click('#returnHome');
    assert(
      await p.evaluate(
        () => !empty.hidden && controls.inert && !video.getAttribute('src') && mode.value === '1',
      ),
    );
    await p.setInputFiles('#file', 'tests/fixtures/motion.mp4');
    await p.waitForFunction(() => video.currentTime > 0.05);
    assert(
      await p.evaluate(() => mode.value === '1' && divider.hidden && !video.classList.contains('native')),
    );
    await p.evaluate(() => video.pause());
    await p.click('#forward');
    await p.waitForFunction(() => video.currentTime >= 10);
    await p.click('#back');
    await p.waitForFunction(() => video.currentTime < 10);
    await p.click('#returnHome');
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, [url]);
    console.log(
      'PASS static hosting, nine viewports, drag/keyboard preview, demo, windowed fade, seek, bypass, home, local file, no extra HTTP requests',
    );
  } finally {
    await b?.close();
    server.close();
  }
})();
