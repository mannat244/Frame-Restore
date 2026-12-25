# FrameRestore 0.6.0 automatic lighting

## Why these frames differed

The previous controller used a low median and a spread of values to infer hidden shadow detail. A smooth veil with some colored lettering could meet both conditions. In the original part of the logo example, the algorithm requested a shadow gain of 0.95. That made the dark field visibly grayer. In the daylight example the same controller requested zero shadow gain.

## Local measurements

The probes use the same source pixels for each version, with default Capture at 75% and exact output size. The first image uses the interval picture without the black bars. The two wipe screenshots use only their left portions, excluding the toolbar labels, divider and handle. No attempt was made to reconstruct the missing original halves. The inputs are screenshots and may contain earlier processing. All analysis stayed local.

The values below are average encoded luma on a 0–255 scale. The final column uses seven observations of each still spaced 0.21 media seconds apart to model a stable shot. This measures the response to a stationary picture, not a run of the original movie.

| Sample | Supplied | 0.5.0 | 0.6.0 first observation | 0.6.0 settled |
| --- | ---: | ---: | ---: | ---: |
| Interval, upper bright patch | 120.6 | 118.6 | 58.8 | 41.7 |
| Interval, left edge | 44.1 | 46.1 | 20.8 | 14.4 |
| Logo, dark patch above letters | 26.8 | 35.2 | 14.1 | 10.7 |
| Logo, left edge | 7.3 | 11.4 | 6.4 | 6.1 |
| Daylight, left sky | 163.3 | 158.3 | 158.3 | 158.3 |

The interval patch-to-edge gap dropped from 76.5 to 27.3. The average absolute channel change over saturated red/orange pixels selected by the test rounded to 0.00 in both title samples. This measure covers only the color mask, not every antialiased letter edge. A smaller brightness gap is useful when the intended background is uniform. No clean reference was supplied for the intended black level.

## What the player does

1. The source is sampled before enhancement. The detector rejects most bright or textured scenes. It looks for a predominantly low-texture dark field, sparse brighter or colorful regions across multiple interior tiles and a smooth background estimate. A corner badge alone is insufficient.
2. A 16 × 10 map uses the 45th percentile of eligible pixels per tile. It excludes bright and strongly colored pixels, fills gaps and smooths spatially. The map can follow an asymmetric hotspot. Its weight grows when consecutive estimates agree.
3. For a recognized title, the automatic exposure and ordinary haze, sharpening, halo and radial adjustments yield to the background map. The shader attenuates smooth pixels close to the expected background. It protects foreground color, texture and bright lettering. The default strength still blends with the original, so some residual unevenness remains.
4. A one-pixel GPU pass checks 160 positions against the current frame before using a cached map. Disagreement reduces or vetoes the correction. The next non-title observation immediately drops the map. Region, seek, profile and file changes invalidate it. Title observations are excluded from long-term lighting estimates and the optional scan.

## Two supplied screen recordings

The recordings contain the app, its controls and two versions of each shot. Measurements used the left Original panes only. Both crops are 744 × 306 starting at x=0, with y=268 and y=378 respectively. Screen recording, scaling and recompression limit any judgement about fine texture.

- In the 8.64-second daylight recording the change around 5.8 seconds redistributed the image without a large average brightness jump. The updated cut detector uses both pixel differences and changes in the encoded brightness distribution.
- The 28.50-second recording showed fire, a sudden bright outdoor exposure near 0.9 seconds, low-light faces and several short shots. A smaller bright patch can now receive a gentle reduction when the whole image has a raised brightness floor. This keeps sparse flames on dark surroundings from driving exposure alone.
- At approximately 22.7 seconds the first detector mistook a hazy face for lettering. It now requires multiple interior tiles with high-contrast strokes. Low gradients on lifted backgrounds reduce sharpening and automatic shadow gain. This is a precaution against exaggerating noise and blur. It cannot restore invisible subject detail.
- Offline sampling at 30 fps yielded 259 and 855 frames. None triggered title correction after the change. A separate headless Chrome replay substituted the Original pane at upload and ran the normal WebGL renderer and controller. Both files finished with zero browser-reported decoder drops and no fallback. This test checks adaptation and playback. The original source and the director's intended grade are unknown.

To repeat privately with the recordings in the same order, run `node tests/replay.cjs first.mp4 second.mp4`. For frame statistics set FPS to 30 and FFMPEG to a local FFmpeg executable, then run `node tests/recordings.cjs first.mp4 second.mp4`. Neither file is included in the archive.

A separate [60-second synthetic benchmark](v060-playback.json) ran fullscreen at 1920 × 1080, 24 fps on the RTX 3050 Laptop GPU under headless Chrome. The interval had zero dropped frames out of 1,440. Timing samples in the report describe CPU submission and GPU rendering only.

## Repeatable checks

Run the commands in [the README](../README.md). The extra optional command `node tests/frames.cjs interval.png logo-wipe.png daylight-wipe.png` expects the three original screenshot geometries in that order. Set PLAYER to the previous standalone HTML to inspect the baseline. The screenshots themselves are excluded from the source archive.

The synthetic tests cover off-center glow, colored lettering, a corner badge, textured shadows, profile overrides, temporal stability, and release on a cut. The transition test deliberately keeps an old map for the first frame of a different scene. It also plays a bundled four-second H.264 clip through normal file loading. This repeatable fixture replaces a generated browser recording whose end event was unreliable.

## Limits

Automatic detection uses local statistics. An intentional graphic gradient could resemble a recording defect. Faint lettering and very noisy images can escape detection. Ordinary scenes retain the existing more conservative controller and multi-scene radial estimator. This release does not infer absolute lighting across every scene from one title card. No original movie or clean reference was available, and continuous three-hour viewing and audio sync remain unverified.
