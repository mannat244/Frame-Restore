# v0.4 validation and design decisions

- Default Capture 75%, based on v0.2 rather than automatic black-field calibration; retained adaptive tone/halo/haze, v0.2 multi-scene spatial estimation, and v0.3 explicitly selected calibration.
- Shared luminance-loss budget protects textured areas and near-white highlights. Flat surfaces can receive stronger correction, while the final pass limits reduction of texture.
- No temporal averaging of video pixels, no generative reconstruction.
- High-quality scaler is local-neighbourhood-clamped cubic interpolation; high quality automatically bypassed when not needed or in Performance mode.
- Original uses the browser video directly rather than a shader.
- Node: 17 tests (statistics, tone monotonicity, cut reset, bars, spatial estimate, title calibration, subtitle timing, resume, DOM bindings).
- Actual GLES 3 GLSL: all five programs compiled on Mesa llvmpipe. Synthetic halo, highlight core, ROI, original compositor identity, field correction and calibration regression tests pass.
- V0.4 production guard synthetic test: input shadow microcontrast 22 code values; unguarded 6; protected 22. Halo-region error 46.39 -> 34.78 code values, core error 8.43 -> 8.20. These are fixture-specific, not measured improvements on the user's full video. The guard intentionally trades some maximum halo subtraction for detail preservation. Bounded scaling test passed.
- See tests/fixtures/v04-results.json. Older fixture regressions isolate historical shader stages with guard off; production guard tested separately.
- A browser/Windows end-to-end run and target-device GPU stress test were unavailable in this execution environment. No claim of validated whole-feature-film throughput, native executable, or real detail reconstruction.
