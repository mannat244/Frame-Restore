# Validation / benchmark record

## Actual executed results
- Node 24.24.0: 8/8 unit tests passed (after correcting histogram percentile evaluation, and changing a floating-point geometry assertion to tolerance).
- Dependency-free build succeeds; all JS source syntax checked.
- Linux Mesa llvmpipe LLVM 19.1.7 (software rendering), native EGL/GLES: five GLSL programs compiled and linked. Actual shader execution passed defined gates on synthetic 640×360 fixture with known clean reference. Original-mode compositor returned pixel-identical RGBA; ROI outside feather zone was unchanged.
- Synthetic mean absolute error, 8-bit RGB channel units (lower is better): halo surround 46.3935 → 25.9826 (~44.0% reduction); bright core 8.4319 → 8.3787; far region 23.0017 → 17.5608. See tests/fixtures/results.json and clean/degraded/restored PNGs. These are results on one controlled fixture, not a universal rating.
- Owner sample metadata from ffprobe: H.264, 1920×1080 at 24fps and AAC. The shader was run on frames sampled at 0.8s, 3.0s and 4.4s, downscaled to 960×540 for inspection. Conservative automatic output reduces some halos but leaves the very bright late background mostly unchanged; that is not a successful automatic reconstruction of the original screen. The absence of the clean source makes intended luminance unknowable. Manual veil was added as an opt-in control after inspection. The owner's media is not distributed in the source zip.

## Not executed / remaining acceptance gates
The local Chromium launcher and Playwright browser binary were missing, Electron was unavailable, and there was no physical GPU accessible. Consequently actual browser playback/seek/volume/fullscreen/context-loss integration, H.264/AAC decode, audible A/V sync, and sustained 60s GPU benchmark were not tested. EGL establishes shader correctness but not WebGL-specific runtime compatibility or throughput. No FPS or latency claims for RTX 3050 are warranted. Automatic glare and exposure discrimination remains an imperfect heuristic; quality on real footage varies.

## Reproduce on target Windows laptop
1. Open dist/FrameRestore.html in Chrome or Edge, enable hardware acceleration, select a local 1080p/24 or 30fps clip at least 60s long.
2. Use the same file segment and display size for both Original and Enhanced. Start with capture profile, 75% strength, Balanced. Pause during setup.
3. Play for 5s warmup then 60s, copy Diagnostics at start/end (browser frame counters), record observed drops, any stutter and A/V sync. Compute interval drops / total. GPU timer sample is last available result; CPU p95 is rolling last 240 submissions. These are not equivalent to total frame latency.
4. Repeat Original, Performance, Quality and Auto, then test 720p/60 where available. Record Windows version, browser version, GPU renderer, power mode and video codec. Aim for under 1% drops and p95 enhancement GPU cost under 12–16ms (targets only).
5. Test pause, seek, resize, full-screen, drag/drop replacement, profile, independent filters, ROI, audio/volume, speed and a bad file. Look for pumping across genuine cuts and fades. Inspect comparison at matching timestamps; avoid treating artistic bright scenes as faults.
