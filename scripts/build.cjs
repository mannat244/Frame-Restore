const fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve(__dirname, '..'),
  read = (n) => fs.readFileSync(path.join(root, 'src', n), 'utf8');
const bundled = read('index.html')
  .replace('/* CSS */', () =>
    read('style.css').replace(
      'rain.webp',
      () => 'data:image/webp;base64,' + fs.readFileSync(path.join(root, 'src/rain.webp')).toString('base64'),
    ),
  )
  .replace('/* JS */', () =>
    [
      'core.js',
      'profiles.js',
      'sample-profile.js',
      'shaders.js',
      'renderer.js',
      'icons.js',
      'survey.js',
      'preview.js',
      'app.js',
    ]
      .map((name) =>
        name === 'app.js'
          ? 'globalThis.IntervalProfile=' +
            JSON.stringify(JSON.parse(read('interval.json'))) +
            ';\n' +
            read(name).replace('/* DEMO */', () =>
              fs.readFileSync(path.join(root, 'src/rain.webm')).toString('base64'),
            )
          : read(name),
      )
      .join('\n'),
  );
// Pin executable content in the standalone document. Normalize line endings
// since HTML parsing normalizes CRLF before checking the inline hashes.
const crypto = require('node:crypto');
const html = bundled.replace(/\r\n?/g, '\n').replace(/(script|style)-src 'unsafe-inline'/g, (_, tag) => {
  const body = bundled
    .split('<' + tag + '>')[1]
    .split('</' + tag + '>')[0]
    .replace(/\r\n?/g, '\n');
  return tag + "-src 'sha256-" + crypto.createHash('sha256').update(body).digest('base64') + "'";
}).replace('<!doctype html>', () =>
  '<!doctype html>\n<!--\n' + fs.readFileSync(path.join(root, 'LICENSE'), 'utf8').trim().replace(/\r\n?/g, '\n') + '\n-->');
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'FrameRestore.html'), html);
fs.mkdirSync(path.join(root, 'public'), { recursive: true });
fs.writeFileSync(path.join(root, 'public', 'index.html'), html);
console.log('Built public/index.html and dist/FrameRestore.html (standalone, offline)');
