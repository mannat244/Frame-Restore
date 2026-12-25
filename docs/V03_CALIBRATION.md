# v0.3: source-specific black-field calibration

The owner supplied a 7.07-second screen recording of an intentionally black title card around 9:48. The video surface was cropped and sampled at 160×66 RGBA from 0.5 s (no audio or interface content retained in the deliverable). This is the already-enhanced view at 50% overall strength, so the profile is an approximate preset, not a raw camera characterization.

The estimator samples robust tile quantiles from a 9×7 grid, excludes very bright samples, fits a quadratic in normalized x/y coordinates via 5 iterations of Huber-weighted least squares, validates coverage and residual, and evaluates a bounded additive luminance field. The estimated pattern is:

B(u,v) = clamp(0.088459 - 0.000388*u + 0.011645*v - 0.088250*u² + 0.001306*u*v - 0.022911*v², 0, 0.30), with u,v in [-1,1].

At the fitted centre, B≈0.08846 linear light (approximately 84/255 display-encoded grayscale). Coverage was 57/63 tiles (~90.5%); RMS fit residual 0.01113 in linear luminance. Corners predicted by the polynomial are clipped to zero, an extrapolation rather than a physical black measurement. The actual frame is not the clean ground truth and the title background might include an intentional artistic gradient. The user can overwrite the preset by fitting the raw frame directly.

Shader applies a subtractive luma correction with a soft floor, hue preservation, ROI restriction and user strength. The per-scene scale is derived from dark samples relative to B (12th percentile of luminance/reference ratios); when the scene is already darker, strength declines. Temporal smoothing reduces abrupt strength changes. Adjustments are conservative on bright scenes, and original bypass stays unchanged. Global floor and dehaze are reduced while a calibrated profile acts to avoid double correction. The existing radial estimator may learn multiplicative corner gain separately from varied brightness levels; a single black title card cannot identify gain.

There is no neural training. The opt-in automatic learner recognizes candidate sparse title cards across three consistent samples, then freezes the first fitted spatial map for the current file. Manually loaded profiles and raw reference fits are exportable/importable. No network or file upload. Profile clears when opening another file or changing ROI. The source-specific fit can fail if geometry/exposure shifts or title backgrounds are not truly black; auto learning is experimental.

## Verification actually run
- 14/14 Node tests, including black-field fitting, automatic three-sample learner, scale reduction when already black, malformed-profile rejection. Existing v0.2 tests remain.
- All 5 actual GLSL programs compiled and linked via headless Mesa llvmpipe; all previous shader tests pass.
- New synthetic test learned a quadratic from a title-card frame with a known spatial offset. Applied map on title and another held-out scene sharing the same *simulated* offset:
  - Black background MAE: 66.8641 → 17.0962 (74.4% error reduction).
  - Text core error after correction: 0.1325 RGB units.
  - Different scene MAE: 13.0562 → 0.5505 (95.8% error reduction).
  These are isolated shader tests at full calibration scale with known synthetic ground truth, not measured real-world automatic performance or proof of perfect recovery.
- Sample preset from recording fits with measured coefficients above. No original clean video or raw black title-card frame was available for verification. User must test actual v0.3 playback on their Windows laptop; cloud runtime has software GLES only, no executable interactive browser.
