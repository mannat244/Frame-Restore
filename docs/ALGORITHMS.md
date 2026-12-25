# How the player works

## One playback clock

The browser decodes the local file. A single video element owns playback time, audio, seeking and playback speed. The player schedules rendering with `requestVideoFrameCallback` where available. A fallback uses animation frames and skips identical media times. Original mode shows the underlying video directly. Wipe and side-by-side views sample the same decoded frame for both sides.

## Measuring a scene

[The renderer](../src/renderer.js) uploads decoded frames to a reusable WebGL 2 texture. It copies the picture to a 160-pixel-wide surface for analysis. During playback, [the controller](../src/app.js) generally requests a sample every 0.2 seconds of media time, increasing to 0.1 seconds for detected dark title cards. Buffered readback avoids waiting for the GPU on every frame. Initialization, paused adjustments and certain fallback paths read synchronously.

[The analysis code](../src/core.js) measures luminance distribution, clipping, contrast, edges and evidence of bright sources. It uses these measurements to adjust shadows, highlights, black level, glare and detail. Scene changes, seeks and file changes can invalidate earlier measurements. The small sample can miss fine details, and the player cannot infer a cinematographer's intentions.

## Uneven light and reference frames

A stable dark title can expose a projection's light pattern. [The finder](../src/profiles.js) looks for at least four compatible samples spanning half a second. It rejects weak fits or abrupt changes. An accepted profile can include a 16 × 10 map of gray levels and a six-coefficient surface fit. The compact assisted JSON format uses a 3 × 5 grid interpolated to the same map size.

The player checks the active picture's aspect ratio and adjusts the influence of a reference as the scene changes. Low shadow values reduce the contribution to protect dark areas. A manual reference takes precedence over automatic learning. [The profile checks](V070_VALIDATION.md) describe an example and its limits.

[Scan video](../src/survey.js) uses a separate muted element to seek through up to 120 points while playback is paused. It summarizes scene brightness and returns the strongest qualifying reference candidate, if any. This sparse scan cannot cover every shot.

## Rendering and performance

[The shaders](../src/shaders.js) estimate scattered light using reduced-resolution blur passes, adjust luminance, and apply optional spatial noise reduction and bounded sharpening. The selected screen rectangle is feathered into the surrounding picture. Projector display assist exposes manual gamma and lift. The player assumes decoded SDR RGB with 8-bit input. A higher precision intermediate target can reduce rounding during processing.

Auto quality begins at Balanced. It can move to Performance when the decoder drops frames and return to Balanced after a stable interval. The optional GPU timer covers rendering passes. CPU submission time also includes texture upload and analysis work. Neither measurement alone describes end-to-end playback latency.

## Demo versus actual video

The opening comparison uses a softened and desaturated copy of the artwork on the left. **Play demo** opens a locally encoded rain sequence in the same playback and analysis path used for a visitor's file. The original demo asset has no audio. Only a user choosing to share a frame with another tool takes the optional model-assisted workflow outside the player.
