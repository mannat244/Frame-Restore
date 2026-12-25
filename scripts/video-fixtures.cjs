// Optional test media generator. Requires a local FFmpeg build with lavfi and H.264.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const dest = path.resolve(__dirname, '../tests/fixtures');
const encoder = process.env.H264_ENCODER || (process.platform === 'win32' ? 'h264_mf' : 'libx264');
const pixel = encoder === 'h264_mf' ? 'nv12' : 'yuv420p';
function create(name, source, filter, rate, long = false) {
  const output = path.join(dest, name + '.mp4');
  if (fs.existsSync(output)) return;
  const args = ['-n', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=' + source];
  if (!long) args.push('-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo');
  args.push('-vf', filter, '-c:v', encoder, '-pix_fmt', pixel, '-b:v', rate);
  if (long) args.push('-g', '10');
  else args.push('-c:a', 'aac', '-shortest');
  const result = spawnSync(process.env.FFMPEG || 'ffmpeg', [...args, output], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw Error('Unable to encode ' + name + '. Check your local FFmpeg build and H264_ENCODER.');
}
function createCut() {
  const file = path.join(dest, 'cut.mp4');
  if (fs.existsSync(file)) return;
  const input = Buffer.alloc(320 * 160 * 3 * 96);
  for (let frame = 0; frame < 96; frame++)
    for (let y = 0; y < 160; y++)
      for (let x = 0; x < 320; x++) {
        const i = ((frame * 160 + y) * 320 + x) * 3;
        const glow = 25 + Math.round(60 * Math.max(0, 1 - Math.hypot(x - 182, y - 40) / 170));
        const stroke = x > 96 && x < 225 && x % 20 < 8 && y > 67 && y < 101;
        const shade = frame < 48 ? glow : y < 60 ? 80 : 170;
        input[i] = input[i + 1] = input[i + 2] = shade;
        if (frame < 48 && stroke) {
          input[i] = 226;
          input[i + 1] = 61;
          input[i + 2] = 33;
        }
      }
  const args = [
    '-n',
    '-loglevel',
    'error',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    '-s',
    '320x160',
    '-r',
    '24',
    '-i',
    'pipe:0',
    '-c:v',
    encoder,
    '-pix_fmt',
    pixel,
    '-b:v',
    '400k',
    file,
  ];
  const result = spawnSync(process.env.FFMPEG || 'ffmpeg', args, { input });
  if (result.status !== 0) throw result.error || Error(result.stderr.toString());
}
createCut();
create('motion', 'size=640x360:rate=24:duration=36', 'fade=in:0:150,fade=out:500:120:color=white', '850k');
create(
  'long',
  'size=192x108:rate=1:duration=10800',
  'fade=in:0:1200,fade=out:7800:3000:color=white',
  '10k',
  true,
);
create(
  'fullhd',
  'size=1920x1080:rate=24:duration=70',
  'fade=in:0:240,fade=out:1200:420:color=white',
  '3300k',
);
