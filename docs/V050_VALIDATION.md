# FrameRestore 0.5.0 web validation

## Scope and design

The v0.4.2 browser decoder and WebGL pipeline remain in place. Original or zero strength in Single video uses the video element directly. The UI, adaptive light controls, optional local scan, file lifecycle and analysis readback changed. The static lake illustration is embedded in the HTML and only appears on the welcome or error screen.

The old flat-frame test could reject dark but distinct shades because its first linear-light histogram bin represents roughly 22 different 8-bit gray codes. Near white, the earlier fidelity guard protected bright values while dehaze could increase them further. A second histogram now measures 256 encoded brightness levels inside the active picture. Low, median and high percentiles guide exposure and a separate count measures coverage at 220 or higher. Shadow gain and highlight attenuation can both be active. The broad-area threshold limits dimming around small bright lights. Flat inputs suppress automatic exposure changes. This is a heuristic for SDR camera captures. Deliberately dark scenes and bright artistic choices can still be misinterpreted.

The new shader adjusts RGB by the same luminance-dependent factor after the existing detail guard. Shadow gain falls exponentially with luminance, preserves zero and is capped for saturated channels. The highlight adjustment rolls in above 0.12 linear luma, with a gentler slope near white. Manual adjustments can override the conservative automatic limits up to the shader caps. Correction strength and the selected region still govern the final blend.

The controller smooths parameters between analysis samples, reduces the response during transitions and resets on scene cuts and seeks. This follows the temporal stability concerns described by [Aydin et al.](https://cgl.ethz.ch/publications/papers/paperAyd14b.php) and [Eilertsen et al.](https://www.cst.cam.ac.uk/~rkm38/pdfs/eilertsen2017tmo_star.pdf). The SDR curves and thresholds here are project-specific engineering choices.

The live path uses the presented frame timestamp and throttles analysis to about five samples per media second. See [the video frame callback reference](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback). It polls one outstanding pixel pack buffer through a GPU fence, following [WebGL asynchronous readback guidance](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices#use_non-blocking_async_data_readback). First frames, pauses, calibration, long gaps and fallback paths can still use synchronous readback.

Scan pauses the main video and uses a temporary muted, nonplaying video element with the same local blob URL. It takes an evenly spaced sample from the center of each timeline interval, at most 120 frames. For three hours this means one frame per 90 seconds. It can miss short shots. Useful medians shift live exposure thresholds by at most 14 code values, with six valid samples required. A separate radial estimator requires consistent evidence across different brightness levels. Nothing in the scan reconstructs clipped pixels. The scan is cancelled on playback, file switch or region reset and does not persist on disk.

## Measured picture behavior

The same 160 × 90 uncompressed grayscale ramps ran through the built shaders in headless Chrome on Windows, using the RTX 3050 Laptop GPU. Capture restoration was 75%, balanced quality, whole frame, exact output size. Each ramp used an independent cold start.

| Input | v0.4.2 midpoint | v0.5.0 midpoint | v0.5.0 endpoints | Distinct output levels |
| --- | ---: | ---: | --- | ---: |
| Dark 0–48 | 24 | 32 | 0–59 | 49 of 49 |
| Bright 192–255 | 227 | 205 | 172–236 | 63 of 64 |

Neither full-frame ramp had a brightness reversal. Flat black and white and the Original test ramp had zero maximum code error. The region test preserved an outside endpoint of 48 while lifting the interior midpoint to 32. A ramp crossing the selected mask can show a brightness transition at its feathered edge. Place the mask along the projection boundary. These measurements establish tone response, not perceived quality or a match to the source movie.

## Playback checks

- 26 Node tests passed, including the original 21 and new tests for low light, bright coverage, reference adaptation, bounded survey and temporal changes.
- The browser suite passed in Chrome 159.0.8154.113 and Edge 159.0.4402.78 using the built standalone file. It covers fullscreen button, F and double click, focus and cursor after a seek drag, pause, survey and cancellation, native bypass, comparison modes, region selection, WebGL loss and recovery, subtitles, same-size file changes, speed, mute, invalid input, clearing, saved controls, viewport widths 320–1440 and absence of HTTP requests.
- A 192 × 108, 1 fps, 10,800-second H.264 synthetic timeline completed 120 samples while retaining the paused position. Playback advanced after a seek to 2:59:40 and reopened at 1:30:00 after a midpoint pause and reload. This exercises timeline handling without waiting three hours.
- Fullscreen 1920 × 1080 at 24 fps, H.264 with a silent AAC track, 60-second measurement after startup. Chrome 159.0.8154.113 reported 1,440 frames and zero dropped frames. At the end the rolling CPU submit p95 was 3.10 ms and the most recent GPU render query was 0.80 ms. Neither value measures end-to-end display latency. Decoder counts come from direct before and after readings. The text diagnostics refresh once a second and can lag those counters. See [raw measurements](v050-playback.json).

## Still unverified

No owner movie, matched VLC comparison, physical monitor color measurement, audible synchronization test, continuous three-hour viewing or HDR/10-bit pipeline was evaluated. Browser tests use headless mode and the Fullscreen API. OS-level F11 behavior, the app-window launcher and other GPU families may differ. The most useful next comparison is the same raw capture paused at a shadow-heavy shot, a bright sky or white slide, and a title card. Use Original, Capture, and the previous build at matched output dimensions.
