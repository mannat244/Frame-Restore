# FrameRestore 0.7.0 lighting profiles

## Interval reference

The source was a 1490 × 671 screenshot. The 1490 × 616 picture beginning at y=22 was sampled at 160 × 66. Colored foreground and lettering were excluded from the map estimate. The 16 × 10 grid of smoothed background values ranges from 39 to 114 on the 8-bit gray scale. The peak lies toward the top, slightly right of center. The preview colors are relative to the minimum and maximum of this profile.

The [profile](../src/interval.json) contains an active-picture grid and a six-coefficient linear-light quadratic fallback. FrameRestore 0.6.0 loaded the file and used the fallback. Its fit covered 59 of 63 tiles with a root-mean-square residual of 0.01449 in approximate linear light. Version 0.7.0 uses the measured grid. The profile contains numbers, a label and fit metadata. No reference image or movie frames are included.

The estimate assumes the interval background was intended to be black. A screenshot can include processing, and a single dark card cannot determine multiplicative corner falloff or the intended grading of the entire movie.

## How to compare

Choose the matching video in Capture mode and click **Picture → Lighting profile → Use Interval**. Pause and switch **Apply profile** off and on. This isolates the profile's contribution. The Original button bypasses both the profile and ordinary correction. Compare the lettering, hair, faces, dark clothes and bright skies. Reduce reference strength if the picture gets too dark. An aspect check catches major mismatches but cannot identify a movie by its framing alone.

## Measurements

Chrome on Windows ran the standalone build against an H.264 test sequence made in memory from the interval crop at 744 × 308. Main strength was 75% and reference strength was 70%. Two 16 × 16 output patches were read at the same paused frame.

| Setting | Upper bright patch | Left patch | Difference |
| --- | ---: | ---: | ---: |
| Automatic correction alone | 44.8 | 15.7 | 29.1 |
| Automatic plus Interval profile | 36.2 | 14.8 | 21.4 |

The difference fell by about 26%. This is one measurement of spatial uniformity. It does not establish fidelity to a clean master.

An additional test used the original panes of the two supplied side-by-side demo recordings, cropped to 744 × 306 and re-encoded in memory. The comparison covered 11 paused times. The active frame's mean luma and near-black pixel fraction repeated to two decimals after an on–off–on cycle at all 11. The first iteration increased the near-black fraction at 3.8 seconds in the second recording. After adding a low-end roll-off and suppressing unsupported corrections, that frame measured 12.26% with luma below 3 both ways. The reference reduced mean luma by roughly 11 codes at 22.2 seconds. It cannot remove blur or recover missing detail. The original source movie and sustained full-length viewing remain unverified.

## Local and optional assisted workflow

The live detector needs four or more compatible samples over at least half a second. It rejects discontinuities, weak fits and substantial background changes. It learns at most one automatic profile for the selected file and region, with reduced weight. A manual profile has priority. The optional sparse scan offers its best qualifying sample for review. A dark title may never occur, or a short one may fall between samples.

For a model-assisted estimate use **Paste JSON or get a prompt**. The optional prompt asks for a small grid of 3 rows and 5 columns of integer gray levels, top to bottom and left to right. The player checks bounds, shape, adjacent differences and aspect, and resamples to 16 × 10. It rejects an unsuitable response. These estimates can be wrong. Sharing a saved frame externally is a separate user action. The tests used a synthetic JSON response and made no external requests.

## Reproduction

The standard unit and browser suites cover the profile workflow. All 37 Node tests passed. Chrome tests exercised automatic learning, successful and incompatible imports, screenshot fitting, the scan suggestion, guide visibility, applying and clearing a profile, saving a PNG, exporting and reimporting JSON, malformed paste rejection, and file changes. The 10,800-second synthetic timeline test sampled 120 frames and resumed at 1:30:00.

With FFMPEG set to a local executable, the optional commands below accept private inputs in their original geometry. The test encoder defaults to h264_mf on Windows. The supplied media are excluded from the archive.

```powershell
node tests/profile-browser.cjs interval.png
node tests/template-replay.cjs first.mp4 second.mp4
```
