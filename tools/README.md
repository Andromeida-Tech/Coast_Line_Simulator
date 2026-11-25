# tools

Offline scripts that make the README animation and the setup-screen background.

None of these are published: `tools/` is listed in `.vercelignore`. Run them by hand from the repository root when the app's look changes, then commit the files they write.

| File | Makes | Used by |
| --- | --- | --- |
| `make_readme_anim.py` | `docs/images/mbes-survey.gif` | `README.md` |
| `make_waves_bg.py` | `assets/bg/waves-light.webp`, `assets/bg/waves-dark.webp` | `css/styles.css` (sign-in and setup screens) |

> [!IMPORTANT]
> **The screenshot and video tools are on a separate branch.** The scripts that make the user-guide screenshots and the video tutorials use the test fixtures, so they are on the [`qa-playwright-tests`](https://github.com/yusuf00hasan/Coast_Line_Simulator/tree/qa-playwright-tests) branch with the tests. See [tools/README.md on that branch](https://github.com/yusuf00hasan/Coast_Line_Simulator/blob/qa-playwright-tests/tools/README.md).

## README animation

`make_readme_anim.py` draws the animation at the top of `README.md`: an ROV moves along a survey line, its multibeam sonar swath sweeps the seabed, and the soundings build up into a point cloud coloured by depth (yellow for shallow to indigo for deep). It draws at 2× and scales down for smooth edges, then quantises every frame to one shared palette so the background does not flicker.

```bash
python3 -I tools/make_readme_anim.py
```

Output: `docs/images/mbes-survey.gif` (about 630 KB, 90 frames). The output is deterministic (fixed random seed), so an unchanged script gives the same file.

Requirements: `python3`, Pillow and NumPy (`pip install pillow numpy`). The DejaVu Sans font is used when found; otherwise Pillow's default font.

Main constants at the top of the script:

| Constant | Meaning |
| --- | --- |
| `W`, `H`, `SS` | Output size (760 × 380) and supersampling factor |
| `SURF`, `ROV_Y` | Screen y of the sea surface and of the vehicle |
| `X0`, `X1` | Start and end x of the survey line |
| `TRAVEL`, `HOLD`, `FADE` | Frames moving, holding the finished cloud, and fading out |
| `MS` | Milliseconds per frame (the last hold frame is 900 ms) |
| `ACROSS` | Number of beams across the swath |
| `RAMP` | Depth colour ramp, shallow to deep |

Background, wireframe and vehicle colours are set in `background()` and `draw_rov()`; the seabed shape is `seabed()`.

## Setup background

`make_waves_bg.py` renders the wireframe-sea background of the sign-in and setup screens once, as a still image per theme: a triangulated terrain from 4-octave value noise, with hidden lines removed, crests lit and the far mesh fading into fog. It draws at 2× and scales down.

```bash
python3 -I tools/make_waves_bg.py           # both themes
python3 -I tools/make_waves_bg.py light     # one theme: light or dark
```

Output: `assets/bg/waves-light.webp` and `assets/bg/waves-dark.webp`, 2400 × 1350, WebP quality 80.

`css/styles.css` uses them on `#auth-overlay` and `#setup`: `background: var(--bg) url("../assets/bg/waves-light.webp") center bottom / cover no-repeat`, with `waves-dark.webp` for `:root[data-theme="dark"]` and for `prefers-color-scheme: dark` when the theme is not forced to light. The browser loads only the image for the active theme.

Each theme's `bg` in the script's `THEMES` table must equal `--bg` in `css/styles.css` for that theme, so the image edges blend into the page. Check this before re-rendering: the light theme matches (`#f7f8fa`), but the dark entry in the script is `#030914` while the dark `--bg` (and the committed `waves-dark.webp`) is `#1c1e21`.

Requirements: `python3`, Pillow (with WebP support) and NumPy.
