const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');
const clip = fs.readFileSync('tests/fixtures/motion.mp4');
const file = (name) => ({ name, mimeType: 'video/mp4', buffer: clip });
(async () => {
  const b = await chromium.launch({ channel: process.env.BROWSER || 'chrome', headless: true });
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  p.setDefaultTimeout(7500);
  const errors = [],
    requests = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const click = (id) => p.click('#' + id),
    key = (k) => p.keyboard.press(k),
    wait = (fn) => p.waitForFunction(fn);
  const visible = (id) => p.isVisible('#' + id);
  const idle = () =>
    wait(
      () =>
        controls.inert &&
        getComputedStyle(controls).visibility === 'hidden' &&
        getComputedStyle(stage).cursor === 'none' &&
        !controls.contains(document.activeElement),
    );
  try {
    await p.goto(pathToFileURL('dist/FrameRestore.html').href);
    assert(await visible('pictureToggle'));
    await click('shortcuts');
    await key('Escape');
    await p.setInputFiles('#file', [file('One.mp4'), file('Two.mp4')]);
    await wait(() => !video.paused && video.currentTime > 0.5);
    await click('full');
    await wait(() => !!document.fullscreenElement);
    await idle();
    await p.mouse.move(170, 200);
    await wait(() => !controls.inert);
    const r = await p.locator('#seek').boundingBox();
    await p.mouse.move(r.x + r.width * 0.15, r.y + 9);
    await p.mouse.down();
    await p.mouse.move(r.x + r.width * 0.33, r.y + 9, { steps: 5 });
    await p.mouse.up();
    await wait(() => video.currentTime > 10 && !video.seeking);
    await idle();
    await key('Space');
    await wait(() => video.paused && !controls.inert);
    await p.waitForTimeout(2700);
    assert(await visible('controls'));
    await key('f');
    await wait(() => !document.fullscreenElement);
    await p.dblclick('#stage');
    await wait(() => !!document.fullscreenElement && video.paused);
    await key('f');
    await wait(() => !document.fullscreenElement);
    console.log('PASS fullscreen, seek drag, idle, focus, pause, F and double click');
    await click('pictureToggle');
    await click('scan');
    await wait(() => !forgetScan.hidden);
    assert.match(await p.textContent('#scanNote'), /12 samples/);
    assert(await p.evaluate(() => video.paused && video.currentTime > 10));
    await p.evaluate(() => {
      scan.click();
      scan.click();
    });
    assert.equal(await p.textContent('#scan'), 'Scan again');
    await click('forgetScan');
    await p.locator('#shadows').press('End');
    assert.equal(await p.textContent('#shadowsVal'), '100%');
    await p.locator('#strength').press('Home');
    await wait(() => video.classList.contains('native'));
    await key('o');
    await wait(() => !video.classList.contains('native'));
    await key('c');
    assert(await visible('divider'));
    const d = await p.locator('#divider').boundingBox();
    await p.mouse.move(d.x + 8, d.y + 60);
    await p.mouse.down();
    await p.mouse.move(d.x - 140, d.y + 60, { steps: 4 });
    await p.mouse.up();
    assert(+(await p.inputValue('#split')) < 45);
    await p.selectOption('#mode', '3');
    assert(await visible('labels'));
    await click('reset');
    assert.equal(await p.inputValue('#shadows'), '0');
    await click('closeDrawer');
    console.log('PASS scan, cancellation, shadow controls, original, wipe drag, dual view and reset');
    await p.setInputFiles('#subtitleFile', {
      name: 'local.srt',
      mimeType: 'text/plain',
      buffer: Buffer.from('1\n00:00:00,000 --> 00:00:35,000\nLocal text'),
    });
    await wait(() => subtitleText.textContent === 'Local text');
    await click('cc');
    assert(!(await visible('subtitleText')));
    await click('mute');
    assert(await p.evaluate(() => video.muted));
    await p.selectOption('#speed', '1.5');
    await click('next');
    await wait(() => video.currentTime > 0.25 && !video.paused && filename.textContent === 'Two.mp4');
    assert(
      await p.evaluate(
        () => video.playbackRate === 1.5 && subtitleText.hidden && !cc.classList.contains('active'),
      ),
    );
    await click('play');
    await wait(() => video.paused);
    await click('pictureToggle');
    await p.locator('#highlights').press('End');
    await p.reload();
    assert.equal(await p.inputValue('#highlights'), '100');
    assert.equal(await p.inputValue('#speed'), '1.5');
    await p.setInputFiles('#file', {
      name: 'broken.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('invalid'),
    });
    await wait(() => emptyTitle.textContent.includes('Unable'));
    await p.setInputFiles('#file', file('Next.mp4'));
    await wait(() => !video.paused && !video.classList.contains('native'));
    await p.evaluate(() => {
      window.loss = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
      loss.loseContext();
    });
    await wait(() => video.classList.contains('native') && !video.paused);
    await p.waitForTimeout(400);
    await p.evaluate(() => loss.restoreContext());
    await wait(() => !video.classList.contains('native') && !video.paused);
    await click('pictureToggle');
    await p.locator('summary').filter({ hasText: 'Illumination' }).click();
    await click('roi');
    await p.mouse.move(340, 160);
    await p.mouse.down();
    await p.mouse.move(800, 445, { steps: 5 });
    await p.mouse.up();
    await wait(() => roibox.hidden && !stage.classList.contains('selecting'));
    console.log('PASS WebGL context loss, native fallback, recovery and screen selection');
    await click('playlistToggle');
    await click('clearQueue');
    await wait(() => emptyTitle.textContent.includes('Drop') && play.disabled);
    await click('closeDrawer');
    console.log(
      'PASS subtitles, mute, speed, switching same-size files, persistence, invalid files and clear',
    );
    for (const width of [320, 375, 600, 800, 900, 1080, 1440]) {
      await p.setViewportSize({ width, height: 640 });
      assert(
        await p.evaluate(() => [titlebar, controls].every((el) => el.scrollWidth <= el.clientWidth + 1)),
        String(width),
      );
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log('PASS widths 320–1440, no external requests or errors in ' + b.version());
  } catch (e) {
    console.error(
      errors,
      await p.evaluate(() => [
        document.querySelector('#status').textContent,
        document.querySelector('#toast').textContent,
        document.activeElement.id,
      ]),
    );
    throw e;
  } finally {
    await b.close();
  }
})();
