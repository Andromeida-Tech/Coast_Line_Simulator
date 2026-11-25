# Developer guide

This guide is for developers and QA engineers who maintain the Coastline Survey Planner. For the operator procedures, see the [user guide](user-guide.md).

**Contents:** [Architecture](#architecture) · [Project structure](#project-structure) · [Development and testing](#development-and-testing) · [Deployment](#deployment)

## Architecture

The planner is a static single-page site. There is no build step and no framework: `index.html` loads plain CSS and plain JavaScript files in a fixed order, and all bathymetry processing (file parsing, contouring, survey patterns, simulation, 3D view) runs in the browser. A separate backend handles accounts and the storage of user-uploaded grids only.

### Browser modules

Scripts load in this order at the end of `index.html`:

| File | Role |
|---|---|
| `js/auth.js` | Sign-in, registration and email verification screens. Calls the backend auth endpoints, keeps the access token in memory only and the refresh token in `sessionStorage` (`mbes_rt`), and rotates it on refresh. Exposes `window.apiFetch()` (adds `Authorization: Bearer`, retries once after a refresh on 401). Fires the `mbes:auth:ready` event after a successful sign-in or session restore. |
| `js/app.js` | The planner. Starts on `mbes:auth:ready`. Contains the setup screen (sample regions, file upload, recent data, echosounder presets and editor, `places.json`), the grid readers, the map renderer, Route and Zone modes, the Mission planner (Lawnmower, Lawnmower + cross-lines, Spiral inward, Perimeter only), the simulation, the readings, Readout, Coast profile, Side views and 3D view, the notifications, the theme switch, terms acceptance and the upload of user grids. |
| `js/mobile-map.js` | Phone layout, part 1: compact top bar with a ⋯ menu, stats strip, folded Layers menu and Legend chip. |
| `js/mobile-sheet.js` | Phone layout, part 2: bottom tab bar (Controls, Mission, Readout, Coast, Views) and a bottom sheet with peek / half / full heights; a side-panel variant for phones held sideways. Exposes `window.mbesSheet`. |
| `js/mobile-touch.js` | Crosshair placement mode for touch screens ("Add point here"). Pinch-zoom and two-finger pan are in `app.js`. |
| `js/mobile-views.js` | Full-screen Side views and 3D view on phones. |
| `js/steppers.js` | − / + buttons on number fields on touch screens and in the phone layout. Nothing is added with a mouse on the desktop layout. |
| `js/mobile-keyboard.js` | Keeps the on-screen keyboard from breaking the layout on phones and touch tablets (uses `visualViewport`). |

Each `js/mobile-*.js` and `js/steppers.js` file has a matching stylesheet in `css/`; `css/styles.css` styles the whole app and `css/waypoints.css` the Map click mode switch and the waypoint list. `dev/tune.js` is loaded only when the URL contains `?tune` (local use; not published).

### Data sources

- **Sample regions.** `samples/manifest.json` lists the regions shown on the setup screen (Lakshadweep, Maharashtra coast, Gujarat coast). Each entry names a GEBCO 2026 elevation `.nc` file and a TID `.nc` file in `samples/`, fetched as static files. Samples are never uploaded and never recorded in the database (guarded twice by `mbesIsSampleSession()`).
- **User grids.** Files picked on the setup screen are read in the browser. Accepted: classic NetCDF (`.nc`, `.nc4`, `.cdf`), NetCDF-4/HDF5 (read with `h5wasm@0.8.4`, which is loaded from `cdn.jsdelivr.net` only when such a file is used), Esri ASCII (`.asc`) and XYZ text (`.xyz`, `.csv`, `.txt`; text grids are limited to 40 MB). A TID grid of the same area is optional and enables the measured-versus-predicted layer.
- **Places.** A built-in list of ports and towns (`PLACES_BUILTIN` in `app.js`) can be supplemented by a user `places.json` (example: `docs/examples/places.json`).

### Backend API

Base URL, hard-coded in two places: `API_BASE` in `js/auth.js` and `API_BASE_SURVEYS` in `js/app.js`:

```
https://coast-line-simulator-backend.onrender.com
```

| Method and path | Called from | Purpose |
|---|---|---|
| `POST /api/register/` | `auth.js` | Create an account; the backend emails a verification link. |
| `GET /api/verify-email/?token=` | `auth.js` | Verify the email; returns tokens. |
| `POST /api/login/` | `auth.js` | Returns `{ access, refresh }`. |
| `POST /api/token/refresh/` | `auth.js` | Returns a new access token and a rotated refresh token. |
| `POST /api/logout/` | `auth.js` | Sign out. |
| `GET /api/me/` | `auth.js`, `app.js` | Current user and terms versions. |
| `POST /api/accept-terms/` | `app.js` | Records acceptance of the data-usage terms before the first upload. |
| `GET /api/surveys/recent/` | `app.js` | The user's recently uploaded grid sets (setup screen, "recent data"). |
| `GET /api/surveys/sets/<group_id>/download/` | `app.js` | Presigned download URLs for one recent set. |
| `POST /api/surveys/` | `app.js` | Register one file; returns `{ survey_id, upload_url }`. |
| `POST /api/surveys/<id>/confirm/` | `app.js` | Confirm an upload. |

`app.js` also defines `loadSurveyList()` for `GET /api/surveys/list/`, but nothing calls it at present. `GET /api/health/` is used only by the keep-alive workflow.

When the user opens the dashboard with their own grids, `mbesUploadSession()` uploads each grid (elevation, then TID) without blocking the dashboard: `POST /api/surveys/` with the file name, size and session metadata (region name, echosounder parameters, vehicle depth and speed, time zone, user agent), then a `PUT` of the file directly to the presigned `upload_url` (object storage; the code comments name it "Neon S3"), then `POST .../confirm/`. Recent sets are downloaded in the same way, straight from presigned URLs.

The planner has no plan export: waypoints and zones exist only in the open page. [TODO: describe how a plan reaches the GCS, if a mechanism exists outside this repo.]

### Component diagram

```mermaid
flowchart LR
  subgraph Vercel["Vercel (static hosting)"]
    HTML["index.html, css/, js/, assets/"]
    SAMPLES["samples/<br/>manifest.json + GEBCO .nc"]
  end

  subgraph Browser
    AUTH["auth.js<br/>sign-in, tokens, apiFetch()"]
    APP["app.js<br/>grid readers, map, route, zone,<br/>simulation, readings, upload"]
    MOB["mobile-*.js, steppers.js<br/>phone and touch layout"]
  end

  FILES["User GEBCO files<br/>.nc / .asc / .xyz / .csv"]
  CDN["cdn.jsdelivr.net<br/>h5wasm (NetCDF-4 only)"]
  API["Backend API (Render)<br/>coast-line-simulator-backend.onrender.com"]
  S3["Object storage<br/>presigned URLs"]
  GHA["GitHub Actions<br/>keep_alive.yml"]

  HTML --> AUTH & APP & MOB
  SAMPLES -->|fetch| APP
  FILES -->|File API, parsed in browser| APP
  CDN -.->|on demand| APP
  AUTH -->|/api/login, /api/token/refresh, /api/me ...| API
  AUTH -->|mbes:auth:ready, apiFetch| APP
  APP -->|/api/surveys/*, /api/accept-terms| API
  API -->|presigned upload / download URLs| APP
  APP -->|PUT user grids / GET recent sets| S3
  MOB <-->|DOM, window.mbes* hooks| APP
  GHA -->|GET /api/health/ every 10 min| API
```

## Project structure

```
index.html                  the app (single page); must stay at the root for Vercel
favicon.ico                 browser tab icon
css/
  styles.css                whole-app styles (desktop and shared)
  waypoints.css             Map click modes and the Mission planner waypoint list
  steppers.css              − / + buttons on number fields
  mobile-map.css            phone layout: top bar, stats strip, layers, legend
  mobile-sheet.css          phone layout: bottom sheet and tab bar
  mobile-land.css           phone held sideways: side panel
  mobile-touch.css          crosshair placement mode
  mobile-views.css          full-screen Side views and 3D on phones
  mobile-setup.css          setup screen on phones
  mobile-auth.css           sign-in screens on phones
  mobile-keyboard.css       on-screen keyboard handling
js/
  auth.js                   sign-in, registration, tokens, apiFetch()
  app.js                    the planner
  mobile-map.js             phone layout, part 1
  mobile-sheet.js           phone layout, part 2 (bottom sheet)
  mobile-touch.js           crosshair placement on touch screens
  mobile-views.js           full-screen Side views and 3D on phones
  steppers.js               − / + buttons on touch screens
  mobile-keyboard.js        on-screen keyboard handling
assets/                     files the site loads: brand/, bg/, favicon/, sonar/, thumbs/
samples/                    sample GEBCO regions (.nc), manifest.json, thumbnails, README.md
tests/
  e2e/*.spec.js             Playwright specs (AUTH, SES, SET, REC, ECHO, MAP, MODE, SIM, ZONE, READ, UI, MOB)
  e2e/ui.spec.js-snapshots/ screenshot baselines for ui.spec.js
  fixtures/app.js           the `app` test fixture
  fixtures/api-mock.js      mocked backend
  helpers/dash.js           dashboard helpers
  helpers/setup.js          sign-in and setup-screen helpers
  data/                     small test grids and places files
  README.md                 how to run and write the tests
dev/
  tune.js                   surface-transparency tuner (open the site with ?tune)
  docs-screenshots.spec.js  generates the README screenshots
  docs-screenshots.config.js  Playwright config for those screenshots only
  docs-videos.spec.js       records the video tutorials
  docs-videos.config.js     Playwright config for those videos only
  docs-videos.sh            records and converts the videos (ffmpeg)
docs/
  images/                   screenshots and the README animation (generated)
  videos/                   video tutorials as .mp4 (generated; shown from GitHub attachments)
  examples/places.json      example custom places file
  mockups/                  design mock-ups
tools/make_waves_bg.py      offline script that renders assets/bg
tools/make_readme_anim.py   offline script that renders docs/images/mbes-survey.gif
source-assets/              full-size image originals (kept in git, not published)
.github/workflows/keep_alive.yml  pings the backend to keep it awake
playwright.config.js        test configuration (devices, local server)
package.json                test tooling only (@playwright/test)
.vercelignore               files kept in git but not published
```

## Development and testing

### Run locally

The site needs an HTTP server (it fetches `samples/manifest.json` and the sample grids). From the repository root:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000/>. Any static server and port work; the test suite uses port 4173.

Sign-in is required before the planner starts, and there is no offline mode. A local copy uses the same backend as production, because the URL is hard-coded in `js/auth.js` (`API_BASE`) and `js/app.js` (`API_BASE_SURVEYS`). To use another backend, change both constants. [TODO: confirm that the backend's CORS settings allow `http://localhost:<port>` origins.] The backend is hosted on Render and may take some time to answer after a period of inactivity.

### Tests

The end-to-end tests use Playwright with the installed Google Chrome (`channel: "chrome"`). They serve the site with `python3 -m http.server 4173` and mock the backend in `tests/fixtures/api-mock.js`, so they make no calls to the real API. A test also fails if the page logs a console error.

```bash
npm install                                   # once
npm test                                      # all specs on all device projects
npm run test:ui                               # Playwright UI mode
npm run test:update                           # re-record screenshot baselines (ui.spec.js)
npx playwright test --project=desktop         # one device project
npx playwright test tests/e2e/sim.spec.js     # one file
npx playwright test -g "SIM-05"               # one test by ID
npx playwright show-report                    # open the last HTML report
```

Without Chrome installed, run `npx playwright install chromium` and remove `channel: "chrome"` from `playwright.config.js`.

Device projects (`playwright.config.js`):

| Project | Viewport | Input |
|---|---|---|
| `desktop` | 1440 × 900 | mouse |
| `laptop-small` | 1280 × 720 | mouse |
| `tablet-upright` | 820 × 1180 | touch |
| `tablet-sideways` | 1180 × 820 | touch |
| `phone-upright` | 390 × 844 | touch |
| `phone-sideways` | 844 × 390 | touch |
| `phone-small` | 360 × 740 | touch |

Touch projects set `isMobile` and `hasTouch`, so `(pointer: coarse)` matches.

All test cases, their IDs and their distribution by area are listed in the **[QA test sheet](https://docs.google.com/spreadsheets/d/17xnQup7gsOsoluVhMijDmwWVlwVXzf3LLOS9eC-zY18/edit?gid=1495010412#gid=1495010412)**. Every test name starts with its ID from the sheet:

| Prefix | Spec | Area |
|---|---|---|
| `AUTH-xx` | `auth.spec.js` | sign-in, registration, email verification |
| `SES-xx` | `session.spec.js` | session handling (refresh token, restore, sign-out) |
| `SET-xx` | `setup-data.spec.js` | setup screen, Survey data step |
| `REC-xx` | `recent.spec.js` | recently uploaded data |
| `ECHO-xx` | `echosounder.spec.js` | echosounder step and options |
| `MAP-xx` | `map.spec.js` | map pan, zoom, fit, layers, legend, labels |
| `MODE-xx` | `modes.spec.js` | View / Route / Zone modes |
| `SIM-xx` | `sim.spec.js` | route and simulation |
| `ZONE-xx` | `zone.spec.js` | Mission planner survey zones |
| `READ-xx` | `readings.spec.js` | readings, Readout, Coast profile, Side views, 3D |
| `UI-xx` | `ui.spec.js` | look and feel: themes, sideways scroll, screenshot baselines |
| `MOB-xx` | `mobile.spec.js` | phones and tablets |

`smoke-setup.spec.js` holds one unnumbered smoke test. See [tests/README.md](../tests/README.md) for how to add a test case, the `app` fixture, slow-motion and debug runs, and reports.

### Documentation screenshots

The images in `docs/images/` come from `dev/docs-screenshots.spec.js`. It reuses the test fixture (mocked backend, light theme) and has its own config, so `npm test` does not run it:

```bash
npx playwright test --config dev/docs-screenshots.config.js
```

It writes `01`, `03`, `04`, `07`, `11`, `12` and `13` at 1440 × 900. The screens that the user guide shows as a video (`02`, `05`, `06`, `08`, `09`, `10`) are not saved; see `IN_VIDEO` in the spec. Files over 400 KB are reduced to a 256-colour palette when `python3` with Pillow is available; otherwise they are kept unchanged.

### Video tutorials

The clips in `docs/videos/` (`v1-create-account` to `v6-phone`) come from `dev/docs-videos.spec.js`, with its own config `dev/docs-videos.config.js`. `dev/docs-videos.sh` records them and converts each one to MP4 with `ffmpeg` (H.264, crf 28, 1280 × 800 desktop or 390 × 844 phone, under 3 MB):

```bash
npx playwright install ffmpeg            # once per machine: Playwright's video recorder
bash dev/docs-videos.sh                  # record and convert all clips
bash dev/docs-videos.sh v2-setup v6-phone   # only some clips
NO_RECORD=1 bash dev/docs-videos.sh      # convert the last recordings again
```

GitHub plays video in a Markdown page only from an uploaded attachment, not from a file in the repository. The MP4 files in `docs/videos/` are the source copies. After you record a clip again:

1. On GitHub, edit any Markdown file and drag the new MP4 into the editor. GitHub uploads it and inserts a `https://github.com/user-attachments/assets/...` link. Cancel the edit.
2. In `docs/user-guide.md`, replace the old link of that clip (under its **▶ Video** line) with the new one. The link must be on its own line to show as a player.
3. Commit the new MP4 and the changed guide.

Raw recordings stay in `test-results/docs-videos-clips/` (git-ignored).

### README animation

The README animation (`docs/images/mbes-survey.gif`) is drawn by `tools/make_readme_anim.py` (Python 3 with Pillow and NumPy):

```bash
python3 tools/make_readme_anim.py
```

## Deployment

The site is deployed on Vercel as static files from the repository root; there is no build command. The production site is <https://coastlinesimulator.vercel.app/>. [TODO: Vercel project name, and which branch deploys to production.]

`.vercelignore` decides what is published. Published: `index.html`, `favicon.ico`, `css/`, `js/`, `assets/` and `samples/`. Excluded:

- repository configuration: `.github/`, `.gitignore`, `.vercelignore`, `.claude/`
- documentation: `*.md`, `docs/`
- local tools and helpers: `tools/`, `dev/`, `_preview*.html`
- full-size originals: `source-assets/`
- test tooling: `tests/`, `playwright.config.js`, `package.json`, `package-lock.json`, `node_modules/`, `playwright-report/`, `test-results/`

Because `dev/` is excluded, `?tune` has no effect on the deployed site.

### Backend keep-alive

`.github/workflows/keep_alive.yml` ("Keep Render backend alive") runs on GitHub Actions with the cron `3-59/10 * * * *` (minutes 3, 13, 23, 33, 43 and 53 of every hour, UTC) and can also be started by hand (`workflow_dispatch`). It sends `GET https://coast-line-simulator-backend.onrender.com/api/health/` with a 90-second timeout. The job fails only if no HTTP response arrives at all (status `000`); any HTTP status counts as success. GitHub may run scheduled workflows late, and it disables them in repositories with no activity for 60 days.

The backend itself (code, hosting configuration, object storage) is not in this repository. [TODO: link to the backend repository and its deployment notes.]
