# 0.4.1 focused repair
Root cause: v0.4's fullscreen .controls:focus-within selector overrides the hide style after clicking a control. The old cursor hide rule was also overridden by the stage cursor, and shortcuts ignored focused buttons. The patch removes the override, hides controls with visibility and inert, clears control focus upon idle expiry, handles keyboard/pointer activity and pause/seek/drawer state, and recognizes the browser's fullscreen geometry as well as the player fullscreen API.

Quality: v0.4 capped DPR and canvas long side, and Performance silently disabled cubic scaling. This patch snaps the fitted video rectangle to physical pixels, sizes the backing store to the real display within GPU/budget limits, leaves high-quality scaling enabled independent of restoration tier, uses exact-size copy and anti-aliased reduction, and uses optional RGBA16F intermediates to avoid premature quantization. Original/0% in single view bypasses the effects. Source video decoding remains browser-native and the WebGL source upload is RGBA8; HDR/10-bit fidelity cannot be guaranteed.

Tests:
- 20 Node tests, including timer activity/reset, pause behavior, static CSS/focus regression, and high-DPI backing dimensions.
- Mesa GLES: all 5 shader programs compile; previous glare, core, ROI, shadow, spatial and calibration tests pass.
- Actual float target glare fixture halo-region MAE 46.39 -> 34.72; core 8.43 -> 8.20.
- High-fidelity compositor exact-size random pixel image: byte-for-byte match.
- Checkerboard awkward downscale: mean absolute alias error 28.16 -> 3.88 (synthetic, approximately 86% less alias error; not a movie quality score).
- Near-black blue ramp preserves original sample values to within one 8-bit code value.
- No executable desktop browser or target Windows/RTX GPU in this execution environment. Fullscreen interaction tests are timer/code regressions, not a Windows end-to-end test. Browser and VLC may differ in decoding, colour management and HDR. User comparison in native mode is required before attributing all softness to FrameRestore.
