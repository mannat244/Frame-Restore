# Contributing to FrameRestore

The most useful reports describe **one moment** in a recording. A short, reproducible description is enough to start.

## Report a picture or playback problem

Include the browser version, operating system, renderer, picture mode, strength, video resolution, playback speed and approximate timestamp. Describe what happens with **O** and **C**, and whether **Play demo** reproduces it. A report about dropped frames is more useful with the dropped and total decoder counts from **Picture → Playback diagnostics**.

Remove identifying data from copied diagnostics, including custom profile names. Keep personal videos, subtitles, user profiles and copyrighted clips out of the repository. Try a short synthetic example when possible.

## Work on the code

From the repository root, use Node.js 18 or later and a locally installed Chrome.

```sh
npm ci --ignore-scripts
npm run dev
```

The development server binds to `127.0.0.1:8765`. It builds at startup. After a change, run `npm run build` again and refresh the page.

| Area | Start here |
| --- | --- |
| Layout, landing page and controls | [HTML](src/index.html), [CSS](src/style.css), [preview](src/preview.js), [icons](src/icons.js) |
| Playback, files, captions, shortcuts, settings and diagnostics | [app.js](src/app.js) |
| Scene detection, temporal smoothing and black reference fitting | [core.js](src/core.js) |
| Reference selection, JSON validation and interpolation | [profiles.js](src/profiles.js) |
| Sparse sampling across a long recording | [survey.js](src/survey.js) |
| WebGL resources, readback and rendering | [renderer.js](src/renderer.js), [shaders.js](src/shaders.js) |
| Standalone release and content policy hashes | [build.cjs](scripts/build.cjs) |

## Before sending a change

1. Keep the offline player usable by opening a single HTML file. Avoid remote assets, API calls, trackers and dependencies that require a connection during playback.
2. Add a focused regression test. For picture changes compare dark titles, daylight, rapid cuts and near-black detail, including disabling restoration. For UI changes check keyboard use, narrow screens, fullscreen and reduced motion.
3. Run `npm test`, then `npm run test:browser`. The browser suite rebuilds both standalone files. Set `BROWSER=msedge` to run against installed Edge instead.
4. For UI changes, run `npm run screenshots` and inspect the results in `docs/`. This uses only the bundled demo. Edit files in `src/` and rebuild both release copies so they stay identical.
5. Describe what changed, how to reproduce it, and which environments you tested. State what you could not verify.

### Optional media tests

The small synthetic clips are checked in. To generate the larger timeline and 1080p fixtures locally, set `FFMPEG` to an executable with lavfi and H.264 support and run `node scripts/video-fixtures.cjs`. Set `H264_ENCODER` to override the platform default. Then use `npm run test:scan` and `npm run test:playback`. The three-hour test uses a low-frame-rate synthetic timeline.

The landing artwork is an original generated still. [demo.cjs](scripts/demo.cjs) uses Chrome to encode the WebP poster and a silent VP9 rain sequence from it. The release assets are checked in, so ordinary builds do not require an encoder.
