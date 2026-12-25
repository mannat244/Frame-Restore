// Optional asset authoring tool. Chrome encodes the sample locally, once per release.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const cat = (...xs) => Buffer.concat(xs);
function uint(v, n = Math.max(1, Math.ceil(Math.log2(v + 1) / 8))) {
  const b = Buffer.alloc(n);
  b.writeUIntBE(v, 0, n);
  return b;
}
function tag(id, ...parts) {
  const data = cat(
    ...parts.map((x) => (Buffer.isBuffer(x) ? x : typeof x === 'string' ? Buffer.from(x) : uint(x))),
  );
  let n = 1;
  while (data.length >= 2 ** (7 * n) - 1) n++;
  return cat(uint(id), uint(2 ** (7 * n) + data.length, n), data);
}
function webm(chunks, width, height, duration) {
  const head = tag(
    0x1a45dfa3,
    tag(0x4286, 1),
    tag(0x42f7, 1),
    tag(0x42f2, 4),
    tag(0x42f3, 8),
    tag(0x4282, 'webm'),
    tag(0x4287, 4),
    tag(0x4285, 2),
  );
  const t = Buffer.alloc(8);
  t.writeDoubleBE(duration);
  const info = tag(
    0x1549a966,
    tag(0x2ad7b1, 1000000),
    tag(0x4489, t),
    tag(0x4d80, 'FrameRestore'),
    tag(0x5741, 'FrameRestore'),
  );
  const tracks = tag(
    0x1654ae6b,
    tag(
      0xae,
      tag(0xd7, 1),
      tag(0x73c5, 1),
      tag(0x83, 1),
      tag(0x86, 'V_VP9'),
      tag(0xe0, tag(0xb0, width), tag(0xba, height)),
    ),
  );
  const clusters = [],
    cues = [];
  let pos = info.length + tracks.length;
  for (let i = 0; i < chunks.length; ) {
    const start = chunks[i].ms,
      blocks = [];
    do {
      const c = chunks[i++];
      blocks.push(tag(0xa3, 0x81, uint(c.ms - start, 2), c.key ? 128 : 0, Buffer.from(c.data, 'base64')));
    } while (i < chunks.length && !chunks[i].key);
    const cluster = tag(0x1f43b675, tag(0xe7, start), ...blocks);
    clusters.push(cluster);
    cues.push(tag(0xbb, tag(0xb3, start), tag(0xb7, tag(0xf7, 1), tag(0xf1, pos))));
    pos += cluster.length;
  }
  return cat(head, tag(0x18538067, info, tracks, ...clusters, tag(0x1c53bb6b, ...cues)));
}
(async () => {
  const browser = await chromium.launch({
    channel: process.env.BROWSER || 'chrome',
  });
  try {
    const p = await browser.newPage();
    await p.goto(pathToFileURL('src/rain.png').href);
    const { poster, frames } = await p.evaluate(async () => {
      const src = document.images[0];
      await src.decode();
      const c = document.createElement('canvas');
      c.width = src.naturalWidth;
      c.height = src.naturalHeight;
      const ctx = c.getContext('2d', { alpha: false });
      ctx.drawImage(src, 0, 0);
      const poster = c.toDataURL('image/webp', 0.933).split(',')[1];
      const width = (c.width = 1280),
        height = (c.height = 720),
        fps = 24,
        frames = [];
      const enc = new VideoEncoder({
        output(chunk) {
          const bytes = new Uint8Array(chunk.byteLength);
          chunk.copyTo(bytes);
          let str = '';
          for (let i = 0; i < bytes.length; i += 8192)
            str += String.fromCharCode(...bytes.subarray(i, i + 8192));
          frames.push({
            ms: Math.round(chunk.timestamp / 1000),
            key: chunk.type === 'key',
            data: btoa(str),
          });
        },
        error: console.error,
      });
      enc.configure({
        codec: 'vp09.00.31.08',
        width,
        height,
        bitrate: 780000,
        framerate: fps,
        latencyMode: 'quality',
      });
      let seed = 341;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const rain = Array.from({ length: 610 }, () => {
        const z = rnd() ** 3;
        return {
          x: rnd() * 1360,
          y: rnd() * 810,
          speed: 5 + Math.floor(18 * z),
          opacity: 0.05 + rnd() * 0.2,
          w: 0.5 + 1.25 * z,
        };
      });
      for (let i = 0; i < fps * 12; i++) {
        const t = i / (fps * 12);
        ctx.drawImage(src, 0, 0, width, height);
        const pulse = 0.5 - 0.5 * Math.cos(6 * Math.PI * t);
        const g = ctx.createRadialGradient(610, 425, 12, 610, 425, 440);
        g.addColorStop(0, 'rgba(245,137,64,' + 0.2 * pulse + ')');
        g.addColorStop(1, 'rgba(245,137,64,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
        for (const d of rain) {
          const y = ((d.y + t * 810 * d.speed) % 810) - 50,
            x = d.x - 0.036 * y + 5 * Math.sin(6.283185 * t + d.x);
          if (x > 703 && x < 1190 && y < 504 && d.w < 1.4) continue;
          ctx.strokeStyle = 'rgba(205,235,255,' + d.opacity + ')';
          ctx.lineWidth = d.w;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - 1, y + d.speed * 1.36);
          ctx.stroke();
        }
        // Vary veiling light and exposure so the live controller sees changing conditions.
        ctx.fillStyle = 'rgba(0,0,0,' + (0.45 - 0.42 * Math.cos(2 * Math.PI * t)) + ')';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = 'rgba(182,181,172,' + (0.11 + 0.085 * Math.cos(4 * Math.PI * t)) + ')';
        ctx.fillRect(0, 0, width, height);
        const frame = new VideoFrame(c, {
          timestamp: Math.round((i * 1e6) / fps),
        });
        enc.encode(frame, { keyFrame: i % 48 === 0 });
        frame.close();
        if (enc.encodeQueueSize > 6)
          await new Promise((resolve) => enc.addEventListener('dequeue', resolve, { once: true }));
      }
      await enc.flush();
      enc.close();
      return { poster, frames };
    });
    if (frames.length !== 288) throw Error('Incomplete encode');
    fs.writeFileSync('src/rain.webp', Buffer.from(poster, 'base64'));
    fs.writeFileSync('src/rain.webm', webm(frames, 1280, 720, 12000));
  } finally {
    await browser.close();
  }
})();
