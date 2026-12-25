const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const source = process.argv[2];
  let clip = 'tests/fixtures/cut.mp4';
  if (source) {
    const run = spawnSync(
      process.env.FFMPEG || 'ffmpeg',
      [
        '-loglevel',
        'error',
        '-loop',
        '1',
        '-i',
        source,
        '-vf',
        'crop=1490:616:0:22,scale=744:308',
        '-t',
        '4',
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
      { maxBuffer: 20e6 },
    );
    if (run.status !== 0) throw run.error || Error(run.stderr.toString());
    clip = { name: 'test.mp4', mimeType: 'video/mp4', buffer: run.stdout };
  }
  const b = await chromium.launch({ channel: process.env.BROWSER || 'chrome' });
  const p = await b.newPage({ viewport: { width: 1366, height: 820 } });
  p.setDefaultTimeout(8500);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  try {
    await p.goto(pathToFileURL('dist/FrameRestore.html').href);
    await p.click('#pictureToggle');
    await p.click('#profiles>summary');
    await p.setInputFiles('#file', clip);
    await p.waitForFunction(() => profileBadge.textContent === 'Learned');
    await p.evaluate(() => video.pause());
    console.log('Auto', await p.textContent('#calStatus'));
    const read = () =>
      p.evaluate(() => {
        const g = canvas.getContext('webgl2'),
          w = canvas.width,
          h = canvas.height;
        const at = (x, y) => {
          const pixels = new Uint8Array(16 * 16 * 4);
          g.readPixels(Math.floor(x * w), Math.floor((1 - y) * h), 16, 16, g.RGBA, g.UNSIGNED_BYTE, pixels);
          let sum = 0;
          for (let k = 0; k < pixels.length; k += 4)
            sum += FrameCore.lum(pixels[k], pixels[k + 1], pixels[k + 2]);
          return Math.round((sum / 256) * 10) / 10;
        };
        return { center: at(0.54, 0.19), edge: at(0.055, 0.19), error: g.getError() };
      });
    if (source) {
      await p.setInputFiles('#calFile', 'src/interval.json');
      await p.waitForFunction(() => calStatus.textContent.includes('Interval'));
      if (process.env.PROFILE_PREVIEW) {
        await p.locator('#profiles').evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await p.locator('#drawer').screenshot({ path: process.env.PROFILE_PREVIEW });
      }
      const applied = await read();
      await p.click('#useCal');
      const plain = await read();
      console.log('Template on', applied, 'Auto only', plain);
      assert.equal(applied.error, 0);
      assert(applied.center < plain.center);
      await p.click('#intervalProfile');
      assert(await p.isChecked('#useCal'));
      await p.setInputFiles('#imageFile', source);
      await p.waitForFunction(() => calStatus.textContent.includes('Image reference'));
      console.log('Image', await p.textContent('#mapInfo'));
    } else {
      await p.click('#intervalProfile');
      assert.match(await p.textContent('#toast'), /expects/);
    }
    if (source) {
      await p.click('#scan');
      await p.waitForFunction(() => !useCandidate.hidden);
      await p.click('#useCandidate');
      assert.match(await p.textContent('#calStatus'), /Scan/);
    }
    await p.click('#referenceTools>summary');
    await p.click('#showGuide');
    assert(await p.isVisible('#guide'));
    await p.click('#learnFrame');
    assert.match(await p.textContent('#calStatus'), /Paused/);
    const [save] = await Promise.all([p.waitForEvent('download'), p.click('#saveCal')]);
    const saved = fs.readFileSync(await save.path(), 'utf8');
    assert(JSON.parse(saved).grid);
    await p.click('#referenceTools>summary');
    await p.click('#jsonTools>summary');
    const paste = async (data) => {
      await p.fill('#pasteProfile', data);
      await p.click('#applyJSON');
    };
    await paste('bad json');
    assert.match(await p.textContent('#profileError'), /complete JSON/);
    assert.match(await p.textContent('#calStatus'), /Paused/);
    const response = {
      type: 'FrameRestore-grid-1',
      aspect: source ? 2.42 : 2,
      levels: [
        [25, 45, 72, 64, 38],
        [30, 40, 63, 54, 28],
        [24, 40, 52, 49, 29],
      ],
    };
    await paste(JSON.stringify(response));
    assert.match(await p.textContent('#calStatus'), /Assisted/);
    await paste(saved);
    assert.match(await p.textContent('#calStatus'), /Paused/);
    await p.click('#copyPrompt');
    const [png] = await Promise.all([p.waitForEvent('download'), p.click('#saveFrame')]);
    assert.equal(png.suggestedFilename(), 'FrameRestore-source.png');
    await p.click('#clearCal');
    assert(!(await p.isVisible('#profileMap')));
    await p.setInputFiles('#file', 'tests/fixtures/motion.mp4');
    await p.waitForFunction(() => video.currentTime > 0.2);
    assert(!(await p.isVisible('#profileMap')));
    assert.deepEqual(errors, []);
    console.log(
      'PASS auto, compatibility, frame learning, guides, PNG, JSON, invalid input, profile reset, no requests',
    );
  } catch (e) {
    console.error(
      errors,
      await p.evaluate(() => [
        calStatus.textContent,
        toast.textContent,
        scene.textContent,
        video.currentTime,
        profileError.textContent,
      ]),
    );
    throw e;
  } finally {
    await b.close();
  }
})();
