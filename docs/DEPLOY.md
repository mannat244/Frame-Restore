# Deploy FrameRestore 0.8.0

The [live player](https://mannat244.github.io/Frame-Restore/) is served from the root of the `gh-pages` branch. The source lives on `main`. To publish an update, rebuild and test the site, then publish `public/index.html` as `index.html` alongside `.nojekyll` on `gh-pages`. Changes on `main` alone do not change the deployed version.

The release contains one self-contained page. Use **FrameRestore_v0.8.0_Deploy.zip** for hosting and **FrameRestore_v0.8.0_Source.zip** for development.

## Static site

1. Extract the deploy archive. The first file should be `index.html`.
2. Put that file in your site's public directory. A nested directory such as `/framerestore/` works too. If your host accepts a static site ZIP, select the deploy archive directly.
3. Serve the file as `text/html` over HTTPS. Enable ordinary transport compression if available. Keep the original markup intact. The build hashes its inline script and style, so HTML rewriting, injected scripts and automatic minification can interfere with playback.
4. Open the published URL in a fresh browser window and follow the checks below.

There is no server process, account, upload endpoint, routing rule, model, token or environment variable to provision. The page includes the demo, artwork, icons and shaders. Its content policy blocks outgoing connections. Local media uses browser blob URLs. The host still receives the ordinary request for the page.

## Deploy from the source repository

| Setting | Value |
| --- | --- |
| Project root | Directory containing `package.json` |
| Build | `npm run build` |
| Output directory | `public` |
| Runtime for the build | Node.js 18 or later |
| Runtime for visitors | Browser with video decoding and WebGL 2 for restoration |

The build uses Node's built-in modules. For a manual release, archive **the contents** of `public/` so the ZIP opens directly to `index.html`. The build also writes an identical offline copy to `dist/FrameRestore.html`.

## Release checks

- The landing image appears, both primary actions respond and the comparison divider can be dragged.
- **Play demo** runs for 12 seconds and loops. **C** and **O** change the view. Pausing makes controls visible again.
- Open a local recording, check **Picture → Playback diagnostics**, then try a subtitle file and fullscreen playback.
- Test a saved profile with the same recording. The example in [the README](../README.md#lighting-profiles-and-json) is for the demo.
- In browser network tools, the player should need only the initial HTML request. Local blob playback is expected.
- For use without a connection, save the standalone HTML and open that file. The hosted page has no service worker.

## Automated coverage

Run `npm ci --ignore-scripts`, `npm test` and `npm run test:browser` with Chrome installed. The [hosting test](../tests/landing.cjs) serves the real page from a temporary local HTTP endpoint at a nested URL. It checks nine viewport sizes, overlap, the pointer and keyboard divider, demo decoding, windowed controls, seek feedback, return home, local video and network requests.

The release was tested in desktop Chrome on Windows. Resized viewports test layout. Hardware performance and physical mobile browsers still need testing on each target device.
