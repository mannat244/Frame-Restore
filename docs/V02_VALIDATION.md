# FrameRestore v0.2 — implementation and validation

The owner supplied comparison screenshots and a roughly 32-second recording from a Windows laptop. They demonstrated native browser playback and the RTX 3050 renderer in v0.1, roughly 24 processing callbacks/s, no decoder drops in the observed counters, and GPU render sample times below 1 ms on 1280×529 footage. These are user-observed v0.1 metrics, not a v0.2 benchmark.

## Changes
- Real new GLSL correction: anti-ringing budget based on luminance and estimated ambient floor; shadow soft toe, bounded negative sharpening, adaptive haze contrast curve; independent spatial additive centre veil and multiplicative edge falloff. Existing profile, strength and original bypass remain.
- The radial profile learner fits each candidate from medians of a 7×5 tile grid, requiring strong radial symmetry, at least four distinct brightness bins, both dark and bright observations, bounded regression residual and plausible coefficients. It accumulates across scenes, with slow smoothing; a user can override/reset. It is not a general optical calibration or a camera-aware neural model. It may never trigger on footage that lacks reliable evidence.
- Statistics exclude approximately symmetric near-black encoded border strips, not the UI's letterbox. Local dark-channel histograms supplement global dark-channel data; haze strength is bounded and protected on bright scenes.
- Side panel scrolling no longer moves the desktop video itself. No new external dependencies.

## Tests actually run
Node 24: 12/12 tests pass (8 prior + 4 new). All five GLSL programs compiled and linked via Mesa llvmpipe headless GLES. Original compositor is pixel-identical and ROI protection passes. Using deterministic synthetic 640×360 fixtures with known reference:
| Test | Before | After |
|---|---:|---:|
| Bright halo region MAE | 46.3935 | 32.8003 |
| Bright core MAE | 8.4319 | 8.2039 |
| Diffuse haze MAE | 11.705 | 7.434 |
| Dark hotspot + falloff MAE | 11.614 | 0.263 |
| Bright hotspot + falloff MAE | 6.291 | 0.332 |
| Clean-background reverse halo depth (v0.1 vs v0.2, same fixture) | 21.512 | 8.397 |

MAE and halo depth are in 8-bit RGB channel units (lower is better). The field results use **known manual coefficients** for the synthetic distortion, not blindly inferred values; auto field learning is separately tested in Node with a sequence of distinct synthetic brightness levels. De-bloom suppression is deliberately gentler than v0.1: the earlier halo fixture error reached 25.98, compared with 32.80 now. This is a tradeoff to reduce reverse halos and preserve shadows. One initial haze curve failed the ground-truth test and was replaced with a bounded contrast-expanding curve.

The owner recording was used for visual spot checks on cropped Original-side frames at approximately 18, 21 and 24 seconds; it is a screen recording, not lossless source footage. The automatic results are conservative, and manual spatial corrections can still darken useful areas if applied too strongly. No claim of actual optical ground truth. No owner media is included in the archive.

## Remaining gates
- Browser integration and v0.2 actual RTX performance remain to be tested on owner's Windows machine. The cloud browser binaries and physical GPU are not present. Native GLES tests do not establish browser compatibility or 60-second GPU throughput.
- Vignette extraction from arbitrary cinematic imagery is fundamentally ambiguous. Automatic correction does not force any assumed global appearance and manual field parameters are not measured.
- Real super-resolution, motion-aware denoising, calibrated asymmetric illumination mapping, HDR and automatic perspective tracking remain future work.
- This build uses standard GPU rendering and the same single media element. Existing v0.1 benchmark observations do not imply v0.2 performance.

Run `npm test`, `npm run build`, and on Linux with EGL/GLES, Python NumPy/Pillow/SciPy, `python scripts/fixture.py` then `python scripts/egl_test.py`. Test locally with original/enhanced paired views and diagnostics.
