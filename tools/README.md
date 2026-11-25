# tools

Offline scripts that make the documentation media and the setup-screen background.

None of these run in `npm test`, and none are published: `tools/` is listed in `.vercelignore`. Run them by hand from the repository root when the app's look changes, then commit the files they write.

| File | Makes | Used by |
| --- | --- | --- |
| `docs-screenshots.spec.js` | `docs/images/NN-name.png` screenshots | `docs/user-guide.md` |
| `docs-screenshots.config.js` | Playwright config for the screenshot spec only | `docs-screenshots.spec.js` |
| `docs-videos.spec.js` | Raw `.webm` recordings and trim marks in `test-results/docs-videos-clips/` | `docs-videos.sh` |
| `docs-videos.config.js` | Playwright config for the video spec only | `docs-videos.sh` |
| `docs-videos.sh` | `docs/videos/v1-…` to `v6-….mp4` tutorials | `docs/user-guide.md` (via GitHub attachments) |
| `make_readme_anim.py` | `docs/images/mbes-survey.gif` | `README.md` |
| `make_waves_bg.py` | `assets/bg/waves-light.webp`, `assets/bg/waves-dark.webp` | `css/styles.css` (sign-in and setup screens) |

Both Playwright configs start the same local server as `playwright.config.js` (`python3 -m http.server 4173` in the repository root) and use the Chrome channel in the light theme. The specs import the test fixture `tests/fixtures/app.js` (mocked backend, no network) and the helpers in `tests/helpers/`.

## Documentation screenshots

`docs-screenshots.spec.js` signs in with the mocked backend, opens the Maharashtra coast sample (its wide shallow shelf is inside the sonar's range, so the map shows depth colours) and walks through the app, saving a screenshot at each step. Toasts and the text caret are hidden before each shot.

It writes these files to `docs/images/`:

| File | Screen | Project |
| --- | --- | --- |
| `01-sign-in.png` | Sign-in screen | desktop |
| `03-sonar-setup.png` | Echosounder tab of the setup | desktop |
| `04-dashboard.png` | Dashboard after opening the sample | desktop |
| `07-simulation.png` | Manual route being simulated, mid-run | desktop |
| `11-check-inbox.png` | Check-your-inbox screen after registering | desktop |
| `12-sonar-editor.png` | Echosounder parameter editor | desktop |
| `13-data-terms.png` | Data use and terms dialog for an uploaded file pair | desktop |

The `IN_VIDEO` set lists screens that the user guide shows as a video instead: `02-region-select`, `05-manual-waypoints`, `06-survey-zone`, `08-readings`, `09-mobile` and `10-create-account`. The steps for those screens still run, so the later shots start from the right state, but no file is saved.

Run:

```bash
npx playwright test --config tools/docs-screenshots.config.js
```

Requirements: the npm dev dependencies (`npm install`), Google Chrome (the configs use `channel: "chrome"`) and `python3`. Screenshots larger than 400 KB (the setup screens with the wireframe background) are re-saved with a 256-colour palette when Pillow is installed (`pip install pillow`); without Pillow they are kept as they are.

Desktop shots are 1440 × 900 at scale 1; the phone project is 390 × 844 at scale 2. Each test skips the project it does not belong to, so about half of the tests show as skipped.

Re-running changes a few PNG bytes even when nothing changed in the app (palette quantisation, and the simulation shot depends on how far the run got). Commit the new files only when the screens really changed.

To add a screenshot:

1. Add a `test(...)` to the spec, or a step to an existing one, that brings the app to the screen. Call `desktopOnly(info)` or `phoneOnly(info)` first.
2. Call `await shot(page, "NN-name.png")`. Use the next free number.
3. Run the command above, check the image, and reference it from `docs/user-guide.md` as `images/NN-name.png`.

## Video tutorials

`docs-videos.spec.js` records one tutorial per test, at a human pace: the mouse glides to each target before it clicks, with short pauses. Playwright recordings show no system cursor, so the spec draws a cursor with a click ring (desktop) or a touch dot (phone). `clip.start()` and `clip.end()` mark the part of the recording to keep.

| Clip | Project | Shows |
| --- | --- | --- |
| `v1-create-account` | desktop | Register form filled in, Create account, check-your-inbox screen |
| `v2-setup` | desktop | Sign in, choose the Maharashtra sample, edit an echosounder preset's swath to 100°, open the dashboard |
| `v3-manual-route` | desktop | Route mode, four points, undo, one more point, simulate, Finish |
| `v4-survey-zone` | desktop | Zone mode, four corners, close the zone, overlap 40 %, lawnmower + cross-lines pattern, pattern comparison |
| `v5-readings` | desktop | Simulate a route with the Readout, Side views and 3D survey patch open, hover the along-route profile |
| `v6-phone` | phone | Bottom sheet tabs, Route mode, add points with the crosshair, simulate |

Desktop clips are 1280 × 800, the phone clip is 390 × 844. Which clip runs in which project is set by `grep` / `grepInvert` in `docs-videos.config.js`.

`docs-videos.sh` runs the spec, copies each recording next to its marks, then trims and converts it with `ffmpeg` to H.264 MP4 (no audio, `crf` 28, raised to 31 or 34 if the file is over 3 MB).

```bash
bash tools/docs-videos.sh                            # record and convert all clips
bash tools/docs-videos.sh v3-manual-route v6-phone   # only these clips
NO_RECORD=1 bash tools/docs-videos.sh                # convert the last recordings again
NO_RECORD=1 bash tools/docs-videos.sh v6-phone       # convert one recording again
```

Requirements: the npm dev dependencies, Google Chrome, Playwright's ffmpeg for recording (`npx playwright install ffmpeg`), and `ffmpeg`, `ffprobe` and `python3` on `PATH` for the conversion. The script stops if a clip's test did not pass.

Output: `docs/videos/<clip>.mp4`. The raw recordings (`<clip>.webm`) and their marks (`<clip>.json`) stay in `test-results/docs-videos-clips/` (git-ignored). A full run empties that folder first; a run with clip names replaces only those clips.

### Publishing a clip

GitHub does not play MP4 files from the repository inline, so the user guide links to GitHub attachments instead. After re-recording a clip:

1. Commit the new `docs/videos/<clip>.mp4`, so the repository copy matches the published one.
2. Open the GitHub web editor of any `.md` file, drag the MP4 into it, wait for the upload, copy the `https://github.com/user-attachments/assets/...` link it inserts, then cancel the edit.
3. In `docs/user-guide.md`, replace that clip's link. The link must be on its own line, one blank line under its `**▶ Video: ...**` line, for GitHub to show the player:

```markdown
**▶ Video: Plan a manual route**

https://github.com/user-attachments/assets/<id>
```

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
