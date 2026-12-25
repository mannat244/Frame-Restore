# FrameRestore

**[▶ Open the live demo](https://mannat244.github.io/Frame-Restore/)** · [Download for offline use](https://github.com/mannat244/Frame-Restore/raw/refs/heads/main/dist/FrameRestore.html) · [MIT license](LICENSE)

**A local video player for recordings of screens, stages and projected images.**

A lecture slide is bright enough to read, but the speaker disappears into shadow. A film cuts from a dark street to a white sky, and the brightness setting that helped one shot ruins the next. FrameRestore adjusts the picture as you watch. Drag a divider over the same frame to see what changed.

[Choose a picture mode](#choose-a-picture-mode) · [Set up your GPU](#set-up-your-gpu) · [Use a JSON profile](#lighting-profiles-and-json) · [Build and deploy](#build-and-deploy)

![FrameRestore opening screen with a draggable illustrative comparison of a rainy street portrait](docs/landing.jpg)

**One HTML file.** No account, installer, API key or model download. Playback works offline. Your source video stays unchanged.

## Try it in a minute

1. [Launch FrameRestore](https://mannat244.github.io/Frame-Restore/) in desktop Chrome or Edge. For offline use, open [FrameRestore.html](dist/FrameRestore.html) in this repository, choose **Download raw file** and open the saved HTML.
2. Choose **Play demo** or drag in a local video. The landing picture is a simulated comparison. The silent 12-second demo runs through the actual restoration engine, with changing exposure and falling rain.
3. Press **C** to switch between a single picture and a draggable comparison. Pause and slide across a face, small lettering or a shadow. Press **O** for the original.
4. Open **Picture** to tune the result. Click **×** in the top bar to close the playlist and return home.

> FrameRestore changes what you see during playback. It can export lighting profiles and save a source frame. It does not encode a restored movie.

## Choose a picture mode

| What you’re watching | Start in Picture → Picture mode | What to check |
| --- | --- | --- |
| A camera recording of a projection, including CAM or HDTC material | **Capture restoration** | Start at 75% strength. Compare a dark shot and a bright one before adding a lighting profile. |
| A classroom lecture, conference talk or training video | **Presentation recovery** | Check small text on white slides. If the room surrounds the screen, use **Illumination and region → Select screen**. |
| A home movie, concert or stage performance | **Cinema · detail first** | Watch faces and dark clothing. Raise **Lift shadows** a little if texture disappears. |
| A screen recording or film that already looks good | **Cinema · detail first** or **Original** | Check that intentional darkness, skin tones and fine edges still look natural. |
| Anything being watched on a dim projector | **Projector display assist** | Adjust **Projector preferences → Gamma** and **Shadow lift** for the viewing room. |

### Tune a difficult recording

- **Dark faces and bright skies in the same shot** — Leave **Adapt to scene lighting** on. Move **Lift shadows** and **Reduce highlights** separately. Check hair and clouds at the same paused moment.
- **A bright patch stays in the same place** — Find a dark title or blank slide and make a [lighting profile](#lighting-profiles-and-json). A lamp moving through a scene is a poor reference.
- **Noisy shadows or harsh edges** — Try **Correction controls → Spatial noise reduction**. If letters acquire bright outlines, reduce strength or turn off **Subtle detail enhancement**.
- **Long recordings** — Live analysis starts during playback. **Scan video** pauses playback and samples up to 120 points across the file. It can suggest a reference, but brief scenes may fall between samples. Press Play to continue.
- **A change made things worse** — Toggle **Restore**, then try **Reset picture**. You can also switch between wipe and side-by-side comparisons in **View**.

<details>
<summary>See the actual player in comparison mode</summary>

![A paused frame of the built-in demo with original on the left, live WebGL output on the right and playback controls below](docs/playback.jpg)

The slider changes which side of the same frame you see. Drag it across the subject before judging the result.

</details>

## Set up your GPU

**Restoration needs WebGL 2.** An integrated GPU can work. If your laptop also has a dedicated NVIDIA GPU, try it when higher-resolution playback drops frames. FrameRestore runs inside the browser, so assign the GPU to the **browser executable**. The player needs no CUDA installation. If playback is smooth already, you can keep the current GPU.

1. **Enable browser acceleration.** Open `chrome://settings/system` in Chrome or `edge://settings/system` in Edge. Search for **Use graphics acceleration when available**, enable it and relaunch. [Edge acceleration guidance](https://learn.microsoft.com/en-us/troubleshoot/microsoft-edge/performance/edge-high-cpu-memory)
2. **Choose the GPU in Windows.** In **Settings → System → Display → Graphics**, select or add the desktop browser you actually use (`chrome.exe` or `msedge.exe`). Choose **Options → High performance**, confirm the listed GPU and save. [Windows graphics preferences](https://support.microsoft.com/en-us/windows/hardware/display-graphics/optimizations-for-windowed-games-in-windows-11)
3. **For NVIDIA laptops**, open **NVIDIA Control Panel → Manage 3D settings → Program Settings**. Select or add the browser. If the preferred processor menu is available, choose **High-performance NVIDIA processor** and apply. Windows per-app preferences take priority on Windows 10 20H1 and later, so use step 2 if that menu is missing or has no effect. [NVIDIA GPU selection](https://www.nvidia.com/content/Control-Panel-Help/vLatest/en-us/mergedProjects/3D%20Settings/Setting_the_Preferred_Graphics_Processor.htm) · [Program settings](https://www.nvidia.com/content/Control-Panel-Help/vLatest/en-us/mergedProjects/nv3d/Manage_3D_Settings_%28reference%29.htm)
4. **Close and restart the entire browser.** Play a video and open **Picture → Playback diagnostics**. Look at the renderer, dropped frames and quality tier. Some browsers expose only a generic renderer name. Check WebGL status in `chrome://gpu` or `edge://gpu` if needed.

If playback still stutters, try **Picture → Playback quality → GPU quality → Performance** and **Scaling → Fast linear scaling**. Compare using the same scene. If the original also stutters, the bottleneck may be decoding. When WebGL 2 is unavailable, the player can still play supported files in original mode.

## Lighting profiles and JSON

A lighting profile describes **where unwanted light falls across the screen**. For example, a projector may leave a gray patch above center even when it is showing black. A profile lets the player estimate that pattern and reduce it when the current frame supports the correction.

<img align="right" src="docs/profile.png" width="255" alt="Lighting profile panel showing an estimated glow map, reference strength, import and export controls">

### Create a profile locally

1. Open the video in **Capture restoration**. If the recording includes walls or an audience, select the screen region first.
2. Under **Picture → Lighting profile**, leave **Find a reference during playback** on. Keep **Adapt to scene lighting**, **Spatial correction** and **Auto-detect uneven lighting** enabled. A **Learned** badge means the player found a stable dark title. It may never find one in a particular recording.
3. To choose one yourself, pause on an interval card, a black slide or sparse credits. Pick a frame where the background **should be black** and the glow is visible. Avoid faces, fades, subtitles and night scenes with real lighting.
4. Open **Learn from a frame → Use current frame**. Alternatively, use **Open image** with a clean PNG, JPEG or WebP from the same setup. **Show alignment guides** helps check the selected area and estimated hotspot.
5. Toggle **Apply profile** on the same frame. This isolates the profile’s effect while keeping ordinary restoration active. Start at 70% **Reference strength** and lower it if black clothing loses texture.
6. Select **Export JSON** before changing files or selecting a new region. Both actions clear the current calibration. **Clear** pauses automatic learning until you switch **Find a reference during playback** back on.

<br clear="right">

### Import or paste a profile

Open the matching video first and wait for a frame. Use **Picture → Lighting profile → Import JSON**, or drop a single JSON file on the player. For text, open **Paste JSON or get a prompt**, paste the object and choose **Apply JSON**.

Try [demo-16x9.json](examples/demo-16x9.json) with **Play demo**. It is a synthetic example for learning the controls. The built-in [Interval profile](src/interval.json) was measured from a different, roughly 2.42∶1 recording. **Use Interval** is specific to that setup.

<details>
<summary>Copy a working 16∶9 example and understand its fields</summary>

```json
{
  "type": "FrameRestore-grid-1",
  "aspect": 1.777778,
  "levels": [
    [22, 28, 34, 37, 29],
    [20, 25, 31, 33, 26],
    [16, 20, 24, 25, 21]
  ]
}
```

- `aspect` is the active picture width divided by its height, excluding black bars.
- `levels` holds three rows of five background brightness estimates, top to bottom and left to right. Values are integer gray levels from 0 to 150. Higher numbers represent brighter unwanted glow.
- The player checks the shape, range, neighboring values and aspect ratio, then interpolates the grid to 16 × 10. A full version 1 profile can also contain six fitted coefficients, a region and fit measurements.
- A matching aspect ratio cannot identify the recording. Make a new profile if the camera, zoom, crop or screen position changed. Keep JSON files under 64 KB.

</details>

### Optional model assistance

In **Paste JSON or get a prompt**, choose **Save frame** and **Copy prompt**. The saved PNG is the full original frame, including anything outside a selected screen region. Review it before sharing. If you choose to consult a vision model, provide that still and the [prompt](docs/Optional_Prompt.txt), then paste its JSON response back into the player. A response with `"usable": false` means you should find a better frame.

FrameRestore never sends a frame to a service. Sharing one yourself with an external model is a separate privacy decision. Local measurement works without a model.

## Playback shortcuts

| Key or control | Action |
| --- | --- |
| Ctrl + O or ⌘ + O | Open one or more videos |
| Space or click the picture | Play or pause |
| ← / → | Seek 10 seconds |
| ↑ / ↓ or M | Change volume or mute |
| O | Switch between the original and restored image |
| C | Toggle the draggable comparison |
| F or double-click | Toggle fullscreen |
| ? | Show keyboard shortcuts |
| CC | Open SRT or WebVTT subtitles, then toggle visibility. Shift-click to replace the track. |

Drag videos and subtitles in together, or use **Playlist → Add videos**. Controls fade after 2.5 seconds during playback. Move the pointer or pause to bring them back.

## Privacy and limits

- Files stay on the device. The player makes no external API requests. Browser storage can remember settings and up to 30 playback positions using file metadata. Turn off **Playlist → Remember playback position** to clear those records.
- Browser decoding determines file support. H.264/AAC MP4 and WebM are good first tests. A filename extension alone cannot tell you which codecs are inside.
- Processing targets SDR using 8-bit decoded input. It cannot reconstruct clipped highlights, missing text or detail lost to severe blur. HDR accuracy is unverified.
- A profile can reduce fixed glare without fixing every shot. Compare a title, a face in shadow and a daylight scene before reusing one. See the [profile measurements and limitations](docs/V070_VALIDATION.md).

## Build and deploy

**For static hosting**, publish the contents of [public/](public/). Everything the player needs is inside `index.html`. It works at the domain root or a subdirectory. [Deployment guide](docs/DEPLOY.md)

**For development**, use Node.js 18+ at the repository root. The build and unit tests use Node alone.

```sh
npm run build
npm test
npm run dev
```

Open `http://127.0.0.1:8765/`. To run browser tests with an installed Chrome, install the development dependencies with `npm ci --ignore-scripts` and run `npm run test:browser`.

## Help improve FrameRestore

A useful issue can be as simple as “At 00:42 the projector goes from a dark slide to a white slide, and the top line of text disappears.” Include the browser, picture mode, whether Original has the same issue and whether the built-in demo reproduces it. Review copied diagnostics for identifying details before posting.

[Contributing and code map](CONTRIBUTING.md) · [How the algorithms work](docs/ALGORITHMS.md)
