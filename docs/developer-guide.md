# Developer guide

The Coastline Survey Planner is a single-page web app for planning multibeam sonar (MBES) surveys on GEBCO bathymetry: it reads a bathymetry grid, draws it as a map, and lets the user plan routes and survey zones, simulate the sonar swath and read depths. **Stack:** static HTML, CSS and vanilla JavaScript, with no framework and no build step; a separate REST backend on Render handles accounts and stored uploads; the site is hosted as static files on Vercel. This guide is for developers and QA engineers. For operator procedures, see the [user guide](user-guide.md).

## Contents

1. [Quick orientation](#quick-orientation)
2. [Codebase map](#codebase-map)
3. [How the app starts](#how-the-app-starts)
4. [Styling and theming](#styling-and-theming)
5. [Common changes](#common-changes)
6. [Backend API](#backend-api)
7. [Run locally](#run-locally)
8. [Tests](#tests)
9. [Documentation media](#documentation-media)
10. [Deployment](#deployment)

## Quick orientation

| I want to… | Look in |
|---|---|
| Change the colours or the light/dark theme | `css/styles.css`: the `:root` block (light) and the two dark blocks below it. See [Change the colours](#change-the-colours). |
| Change the background of the sign-in and setup screens | `assets/bg/` and the "Wireframe-sea background" rule in `css/styles.css`. See [Change the background](#change-the-background). |
| Change the logo | `assets/brand/andromeida-logo.png`, used by 5 `<img>` tags in `index.html`. See [Change the logo](#change-the-logo). |
| Change the fonts | The Google Fonts `<link>` in `index.html`, `--font` / `--mono` in `css/styles.css`, and the canvas fonts in `js/app.js`. See [Change the fonts](#change-the-fonts). |
| Change the phone or tablet layout | `css/mobile-*.css` and `js/mobile-*.js`. See [Breakpoints](#breakpoints-and-the-phone-layout). |
| Change the sign-in, registration or verification screens | Markup: `#auth-overlay` in `index.html`. Logic and error messages: `js/auth.js`. Phone sizes: `css/mobile-auth.css`. |
| Change the backend URL | `API_BASE` in `js/auth.js` and `API_BASE_SURVEYS` in `js/app.js`. See [Change the backend URL](#change-the-backend-url). |
| Add or replace a sample region | `samples/manifest.json` and the `.nc` files beside it. See [samples/README.md](../samples/README.md). |
| Change the echosounder presets or default values | `SONAR_PRESETS`, `SONAR_LIM` and `applySonar()` in `js/app.js`. See [Change the echosounder presets](#change-the-echosounder-presets). |
| Change the survey pattern logic | The Mission planner part of `js/app.js` (`PAT`, `lineSet`, `spiralRings`, `msPath`, `GridRouter`, `missionRegen`). |
| Change the map colours, depth bands or legend | `SEA`, `LAND`, `PAL_SRC`, `BREAKS`, `BAND_LABELS`, `COL_BELOW`, `COL_RANGE`, `PLASMA` at the top of `js/app.js`; `--map-*` in `css/styles.css`. |
| Change the text of a panel, button or help | Static labels and ⓘ help texts: `index.html`. Map help lines (`VIEW_MSG`, `WP_MSG`, `ZONE_MSG` and their `_TOUCH` variants) and notifications (`mbesNotify(...)` calls): `js/app.js`. |
| Change the built-in place names on the map | `PLACES_BUILTIN` in `js/app.js` (about line 2207). |
| Change what is uploaded with a user grid | The `#btn-open` click handler (about line 2875) and `mbesUploadSession()` / `uploadOne()` in `js/app.js`. |
| Change how transparent the tiles and cards are | `--tile-pct`, `--tile-backdrop`, `--card-pct`, `--card-backdrop` in `css/styles.css`; try values live with `?tune` ([dev/tune.js](#developer-tools)). |
| Change what Vercel publishes | `.vercelignore`. See [Deployment](#deployment). |
| Change the backend keep-alive | `.github/workflows/keep_alive.yml`. See [Backend keep-alive](#backend-keep-alive). |

## Codebase map

The **Published** column shows whether Vercel serves the file to the browser (decided by `.vercelignore`). Everything marked "no" stays in git only.

### Application entry

| File | What it does | Why the app needs it | Published |
|---|---|---|---|
| `index.html` | The only page. Holds all markup: the sign-in overlay, the dashboard, the setup screen and the dialogs (see the table below). Loads the fonts, the 11 stylesheets and the 8 scripts in a fixed order, and applies the saved theme before the first paint. | Without it there is no app. It must stay at the repository root for Vercel. | yes |
| `favicon.ico` | 32 × 32 browser tab icon. The 64 px and Apple touch icons are in `assets/favicon/`. | Browsers request it from the root. | yes |

Main parts of `index.html`, top to bottom:

| Lines (approx.) | Element | Contents |
|---|---|---|
| 1–34 | `<head>` | Favicons, Google Fonts (Geist, Geist Mono), stylesheets, inline theme script (`localStorage` key `mbesTheme`). |
| 40–112 | `#auth-overlay` | `#screen-login`, `#screen-register`, `#screen-verify` ("Check your inbox"). Shown and hidden by `auth.js`. |
| 117–496 | `#app-root` | Hidden until the user is signed in. |
| 119–138 | `#topbar` | Logo, region name (`#tb-region`), user email, theme switch (`#theme-btn`), `#btn-setup`, `#logout-btn`. |
| 140–361 | `#map-wrap` | Three stacked canvases (`#cv-base` map, `#cv-cov` coverage, `#cv-ui` route and cursor), `#ms-summary` (mission summary card), `#leftdock` (`#toolrail` and the panels `#panel` Survey controls, `#mission` Mission planner, `#readout`, `#coastcard`), `#right` (`#layers` toolbar, `#sv-panel` Side views), `#v3d` (3D view), simulation progress (`#sim-edge`, `#sim-chip`), `#legend-dock`, `#drawer` (region data tables), `#loading` spinner. |
| 363–481 | `#setup` | Setup screen: tabs **Survey data** (`data-tab="data"`: sample, upload and recent-data tiles) and **Echosounder** (`data-tab="sonar"`: model cards and the `#sonar-editor`), and the footer (region name `#in-region`, places options, `#btn-open` Open dashboard). |
| 483–495 | `#stats` | Stats bar under the map. |
| 499–551 | `#terms-modal` | Data-usage terms dialog, shown before the first upload. |
| 554–563 | scripts | The 8 scripts, then the `?tune` loader for `dev/tune.js`. |

### Styling

Stylesheets load in this order (later files override earlier ones):

| # | File | What it styles | Applies to | Published |
|---|---|---|---|---|
| 1 | `css/styles.css` | The whole app: theme variables, reset, map layers, tool rail and panels, setup screen, tiles, echosounder cards and editor, top bar, terms modal, background image, ⓘ popovers, notifications, legend, stats bar. | All screen sizes | yes |
| 2 | `css/mobile-map.css` | Phone layout part 1: compact top bar and ⋯ menu, stats strip, folded Layers menu, Legend chip. | Phone layout | yes |
| 3 | `css/mobile-sheet.css` | Phone layout part 2: bottom tab bar and bottom sheet; side-panel variant for phones held sideways. | Phone layout | yes |
| 4 | `css/mobile-touch.css` | Crosshair placement mode. | Phone layout and touch-only screens | yes |
| 5 | `css/mobile-setup.css` | Setup screen: touch target sizes, phone layout of tabs, tiles and footer. | Touch screens and phone layout | yes |
| 6 | `css/mobile-auth.css` | Sign-in screens: 16 px inputs (no iOS zoom), 44 px targets, compact card. | Touch screens and phone layout | yes |
| 7 | `css/mobile-views.css` | Full-screen Side views and 3D view. | Phone layout (`html.msheet-on`) | yes |
| 8 | `css/waypoints.css` | Map click mode switch (View / Route / Zone), map cursor per mode, Waypoints list in the Mission planner. | All screen sizes | yes |
| 9 | `css/steppers.css` | − / + buttons on number fields. | Only markup added by `steppers.js` | yes |
| 10 | `css/mobile-keyboard.css` | Keeps fields visible above the on-screen keyboard. | Touch, while the keyboard is up (`html.mkb-on`) | yes |
| 11 | `css/mobile-land.css` | Phone held sideways: the floating side panel. Loaded last so it overrides 3, 2 and 9. | `html.mland-on` | yes |

The desktop layout is `css/styles.css` alone (plus `waypoints.css`); every `mobile-*.css` rule sits inside a phone-layout or touch media query, or needs a class that a mobile script sets. See [Styling and theming](#styling-and-theming).

### Application logic

Scripts load in this order at the end of `index.html`:

| # | File | What it does | Why the app needs it | Published |
|---|---|---|---|---|
| 1 | `js/auth.js` | Sign-in, registration and email-verification screens. Calls the backend auth endpoints, keeps the access token in memory only and the refresh token in `sessionStorage` (`mbes_rt`), and rotates it on refresh. Exposes `window.apiFetch()` (adds `Authorization: Bearer`, retries once after a refresh on 401). Fires `mbes:auth:ready` after a sign-in or session restore. Also holds the show/hide password buttons. | Every backend call goes through it; the planner does not start without it. Must load first. | yes |
| 2 | `js/app.js` | The planner (see the section table below). Starts on `mbes:auth:ready`. | All map, planning, simulation, setup and upload logic. | yes |
| 3 | `js/mobile-map.js` | Phone layout part 1: compact top bar with a ⋯ menu, stats strip, folded Layers menu, Legend chip. Moves existing elements and puts them back when the layout changes. | Phone layout. | yes |
| 4 | `js/mobile-sheet.js` | Phone layout part 2: bottom tab bar (Controls, Mission, Readout, Coast, Views) and a bottom sheet with peek / half / full heights; a side panel for phones held sideways (`html.mland-on`). Exposes `window.mbesSheet`. | Phone layout. | yes |
| 5 | `js/mobile-touch.js` | Crosshair placement mode for touch screens ("Add point here"). Pinch-zoom and two-finger pan are in `app.js`. Exposes `window.mbesCrosshair`. | Exact point placement on touch screens. | yes |
| 6 | `js/mobile-views.js` | Full-screen Side views and 3D view on phones. Exposes `window.mbesViews`. | Phone layout. | yes |
| 7 | `js/steppers.js` | − / + buttons on number fields on touch screens and in the phone layout. Nothing is added with a mouse on the desktop layout. Exposes `window.mbesSteppers`. | Number entry on touch screens. | yes |
| 8 | `js/mobile-keyboard.js` | Keeps the on-screen keyboard from breaking the layout (uses `visualViewport`, sets `html.mkb-on` and `--kb-h`). Exposes `window.mbesKb`. | Phones and touch tablets. | yes |

The mobile scripts talk to `app.js` through the DOM and through hooks that `app.js` puts on `window` (`mbesRelayout`, `mbesRefreshPanels`, `mbesRenderTools`, `mbesSetMode`, `mbesTapAt`, `mbesProbe`, `mbesReadAt`, `mbesView`). Three of them repeat the same phone-layout media query as `PHONE_MQ` (`mobile-map.js`, `mobile-sheet.js`, `mobile-touch.js`).

#### Sections of `js/app.js`

`app.js` (about 4100 lines) has one large function `_run()`, started from the `mbes:auth:ready` listener, and a few blocks after it. Line numbers are approximate; search for the function names.

| Lines | Section | Main names |
|---|---|---|
| 1–58 | Boot wrapper | `initApp`, the `mbes:auth:ready` listener, `_run()`; a start-up error is shown in `#setup-err`. |
| 60–105 | Constants and state | Echosounder values in use (`CROSS_DEG`, `ALONG_DEG`, `NUM_BEAMS`, `MAX_RANGE`, `V_SOUND`, `PING_MAX`, `VEH_MAX_DEPTH`); map constants and colours (`SCALE`, `MAX_ZOOM`, `BREAKS`, `BAND_LABELS`, `SEA`, `LAND`, `PAL_SRC`, `SRC` (GEBCO TID codes), `CL_LEVELS`, `COL_BELOW`, `COL_RANGE`, `PLASMA`); global state (`grid`, `view`, `waypoints`, `route`…). |
| 107–250 | Helpers, geometry, view | Formatters (`fmtDist`, `fmtArea`, `fmtTime`), `initGeo`, `mp` / `unmp` (map projection), `fitView`, `clampView`, `elevAt`, `nearestCoast`, `sonar()` (swath at a depth). |
| 252–584 | Map rendering | `buildBase`, `computeHeat`, `buildRoute`, `drawBase`, `drawCov`, `drawUi`, `requestDraw`, `setSizes`; repaint after a lost canvas context (from line 532). |
| 585–706 | Side views and Coast profile | `drawCross`, `drawProfile`, `drawCoast`. |
| 707–865 | 3D view | `open3d`, `draw3d`, two-finger rotate (`pinch3`). |
| 866–971 | Readout and panels | `updateReadCard`, `readoutAt`, `updateCbar`, `updateRouteStats`, `updateWpList`, `refreshPanels`. |
| 972–1450 | Map modes and Mission planner | `mode`, `setMode`, help lines (`VIEW_MSG`, `WP_MSG`, `ZONE_MSG`, `_TOUCH` variants), `PAT` (pattern names), zone geometry (`polyArea`, `hull`, `clipHalf`), patterns (`lineSet`, `spiralRings`, `bestHeading`), obstacles inside the zone (`msObstacles`, `MS_CLEAR`), `GridRouter`, `msPath`, `msMetrics`, `missionRegen`, `renderMission`. |
| 1451–1542 | Simulation | `stopSim`, progress bar and chip (`simProgStart`…), `startSim`, `instant`. |
| 1543–1668 | Pointer and touch input | Drag, pinch-zoom, two-finger pan, `tapAt`, `viewAt`, `profPick`. |
| 1669–1776 | Legend, region tables, layers, repaint | `buildLegend`, `buildTables`, `setLayer`, `setHeat`, `onParams`, `onTheme` (repaints when `data-theme` changes). |
| 1777–1894 | NetCDF readers | `ncParse` (classic NetCDF), `h5open` (NetCDF-4 through `h5wasm`, loaded on demand), `sniff`, `toGrid`, grid fingerprint (`sameGrid`). |
| 1895–2109 | Text grid readers | `TEXT_MAX_MB` (40), `parseXYZ`, `parseAsc`, `sniffText`, `readGridFile`. |
| 2110–2206 | Contours and statistics | `contourLevel`, `computeStats`. |
| 2207–2272 | Places, region load, echosounder apply | `PLACES_BUILTIN`, `normPlace`, `applyPlaces`, `loadRegion`, `applySonar`. |
| 2273–2442 | Setup: adding files | `addFiles` (pairing rules for elevation and TID), `showFiles`, `clearOwnFiles`. |
| 2443–2623 | Setup: sample regions | `initSamples` (reads `samples/manifest.json`), `loadSample`, `flagIfMissing`. |
| 2624–2966 | Setup: recent data, Open dashboard | `RECENT_THUMB`, recent-set cache (`RECENT_CACHE_SETS`, `RECENT_CACHE_BYTES`), `initRecent`, `loadRecent`, `restoreSessionSettings`, the `#btn-open` handler (consent, `loadRegion`, upload). |
| 2967–3232 | Tool rail and movable panels | `MAX_OPEN_TOOLS`, `renderTools`, `openTool`, `placeLegend`, `place3d`, `makeMovable`. |
| 3233–3263 | Setup chrome and tabs | `syncSetupChrome`, `setSetupTab`. |
| 3264–3622 | Echosounder models and editor | `SONAR_PRESETS`, session copy in `sessionStorage` (`mbesSonarModels`), `SONAR_LIM` and `sonarClamp`, `buildSonarCards`, `openSonarEditor`, the limit hints under each field (from line 3555). |
| 3623–3687 | Hooks for the mobile scripts | `window.mbesRelayout`, `mbesView`, …; end of `_run()`. |
| 3692–3772 | Backend base URL, notifications | `API_BASE_SURVEYS`, `_pill` (upload status), `mbesNotify` (toasts at the top centre). |
| 3773–3872 | Consent | `_fetchMe`, `mbesEnsureConsent`, `_showTermsModal`. |
| 3873–3985 | Upload | `mbesIsSampleSession`, `uploadOne`, `mbesUploadSession`, `loadSurveyList` (not called). |
| 3986–4021 | Theme toggle | `#theme-btn`, stores the choice in `localStorage` (`mbesTheme`). |
| 4022–end | ⓘ info popovers | One shared popover for every `<button class="info">`. |

Browser storage used by the app:

| Key | Storage | Set by | Holds |
|---|---|---|---|
| `mbesTheme` | `localStorage` | `app.js`, read by the inline script in `index.html` | `"light"` or `"dark"`. |
| `mbes_rt` | `sessionStorage` | `auth.js` | Refresh token. |
| `mbesSonarModels` | `sessionStorage` | `app.js` | Custom echosounder models and edits to presets. |
| `mbesViewsRotateHintOff` | `sessionStorage` | `mobile-views.js` | The "rotate the phone" hint was dismissed. |

`app.js` also removes an old `localStorage` key `mbesUploaded` at start-up.

### Assets

Files the site loads. All of `assets/` is published.

| Path | What it is | Used by |
|---|---|---|
| `assets/bg/waves-light.webp`, `waves-dark.webp` | 2400 × 1350 "wireframe sea" background, one per theme. | `css/styles.css`, rule `#auth-overlay, #setup`. Rendered by `tools/make_waves_bg.py`. |
| `assets/brand/andromeida-logo.png` | Andromeida wordmark (488 × 59). | `index.html`: 3 × `.auth-logo` (sign-in screens), `.tb-logo` (top bar), `.setup-logo` (setup screen). |
| `assets/favicon/favicon-64.png`, `apple-touch-icon.png` | 64 px icon and iOS home-screen icon. | `<link rel="icon">` and `<link rel="apple-touch-icon">` in `index.html`. |
| `assets/sonar/240_16_thumb.jpg` | Picture of the Cerulean Surveyor 240-16. | `thumb` of the preset in `SONAR_PRESETS` (`js/app.js`). |
| `assets/thumbs/recent-data.webp` | Generic picture on every "recent data" tile. | `RECENT_THUMB` in `js/app.js`. |
| `source-assets/` | Full-size originals: `240_16.jpg`, `ANDROMEIDA logo.png`, `thumbnail_survey.jpeg`. Not loaded by the site. [TODO: confirm that `thumbnail_survey.jpeg` is the original of `assets/thumbs/recent-data.webp`.] | Nothing at run time. **Not published.** |

### Data

| Path | What it is | Used by | Published |
|---|---|---|---|
| `samples/manifest.json` | The sample regions shown on the setup screen. `regions[]` entries: `id`, `name`, `subtitle`, `bounds` (display only), `elev` (file name, required), `tid` (file name or `null`), `size` (display only), `thumb` (image file name). | `initSamples()` in `app.js`. | yes |
| `samples/gebco_2026_*.nc` | GEBCO 2026 elevation grids and `_tid_` grids for Lakshadweep, Maharashtra coast and Gujarat coast. Fetched as static files; never uploaded (`mbesIsSampleSession()`). | `loadSample()` in `app.js`. | yes |
| `samples/thumb_*.jpg` | Tile pictures of the three regions. | `thumb` in the manifest. | yes |
| `docs/examples/places.json` | Example custom places file: `places[]` of `{ name, lat, lon, type, rank }`, `type` one of city, port, town, field, island; `rank` 1 (major) to 3 (minor). | Users pick it on the setup screen; `normPlace()` / `applyPlaces()` in `app.js`. | no |

User grids are never stored in the repository: they are read in the browser (`.nc`, `.nc4`, `.cdf`, `.asc`, `.xyz`, `.csv`, `.txt`) and uploaded to the backend (see [Backend API](#backend-api)).

### Deployment and operations

| File | What it does | Published |
|---|---|---|
| `.vercelignore` | Lists what Vercel must not publish. See [Deployment](#deployment). | no |
| `.gitignore` | Ignores `_preview*.html`, `.DS_Store`, `node_modules/`, `playwright-report/`, `test-results/`. | no |
| `.github/workflows/keep_alive.yml` | Pings the backend every 10 minutes so the Render service stays awake. See [Backend keep-alive](#backend-keep-alive). | no |

### Test suite

Playwright end-to-end tests. None of these files is published. See [Tests](#tests).

| Path | What it is |
|---|---|
| `playwright.config.js` | Device projects, the local server (`python3 -m http.server 4173`), Chrome channel, reporters, `SLOWMO`. |
| `package.json`, `package-lock.json` | Test tooling only (`@playwright/test`); the app has no npm dependencies. |
| `tests/e2e/*.spec.js` | One spec per area (`AUTH`, `SES`, `SET`, `REC`, `ECHO`, `MAP`, `MODE`, `SIM`, `ZONE`, `READ`, `UI`, `MOB`), plus `smoke-setup.spec.js`. |
| `tests/e2e/ui.spec.js-snapshots/` | Screenshot baselines for `ui.spec.js`. |
| `tests/fixtures/app.js` | The `app` test fixture. |
| `tests/fixtures/api-mock.js` | Mocked backend. |
| `tests/helpers/dash.js`, `tests/helpers/setup.js` | Dashboard helpers; sign-in and setup-screen helpers. |
| `tests/data/` | Small test grids (`.asc`, `.csv`, `.xyz`), broken files and places files. |

### Developer tools

| Path | What it is | Published |
|---|---|---|
| `dev/tune.js` | Live tuner for surface transparency. Loaded only when the URL contains `?tune` (loader at the end of `index.html`). Sliders set `--tile-pct` / `--tile-backdrop` (setup tiles) and `--card-pct` / `--card-backdrop` (dashboard cards) for the current theme, and shows the CSS lines to paste into `css/styles.css`. Works only on a local server. | no |
| `tools/` | Offline scripts for documentation media and the setup background: `docs-screenshots.spec.js` and `docs-screenshots.config.js`, `docs-videos.spec.js`, `docs-videos.config.js` and `docs-videos.sh`, `make_readme_anim.py`, `make_waves_bg.py`. See [tools/README.md](../tools/README.md). | no |

### Documentation

None of these files is published.

| Path | What it is |
|---|---|
| `README.md` | Project overview, quick start, documentation index. |
| `docs/user-guide.md` | Operator procedures. |
| `docs/developer-guide.md` | This guide. |
| `docs/images/` | Screenshots for the user guide and the README animation `mbes-survey.gif` (generated, see [tools/README.md](../tools/README.md)). |
| `docs/videos/` | Source copies of the video tutorials (`.mp4`). The user guide plays them from GitHub attachments. |
| `docs/mockups/` | Design mock-ups (`image.png`, `image copy*.png`). Not referenced by any page. |
| `samples/README.md` | How to add or replace a sample region. |
| `tests/README.md` | How to run, watch and write the tests. |
| `tools/README.md` | How to regenerate screenshots, videos, the README animation and the background. |

## How the app starts

1. **Page load.** The inline script in `<head>` reads `localStorage.mbesTheme` and sets `<html data-theme="light|dark">` before the first paint (default `light`).
2. **`auth.js` boots** on `DOMContentLoaded` (`_boot()`): it hides `#app-root`, then:
   - if the URL has `?token=` (link from the verification email), it calls `GET /api/verify-email/` and signs the user in;
   - otherwise, if `sessionStorage.mbes_rt` holds a refresh token, it calls `POST /api/token/refresh/` and `GET /api/me/` (email for the top bar);
   - otherwise it shows `#screen-login`.
3. **`mbes:auth:ready`.** After a sign-in or a restored session, `auth.js` shows `#app-root` and `#setup` and fires `mbes:auth:ready` on `document`.
4. **`app.js` starts.** Its listener calls `_run()`, which wires the dashboard, loads the sample manifest and the user's recent data, and builds the echosounder cards. The **setup screen** (`#setup`) is shown.
5. **Open dashboard.** On `#btn-open`, `app.js` asks for consent if user grids will be uploaded (`mbesEnsureConsent()`), applies the echosounder values (`applySonar()`), reads the grids (`loadRegion()`), hides `#setup` and draws the **dashboard**. User grids are then uploaded in the background (`mbesUploadSession()`).
6. **Mobile scripts** run at load time, independently of sign-in: each one watches its media query and switches its part of the phone layout on or off.

### Component diagram

```mermaid
flowchart LR
  subgraph Vercel["Vercel (static hosting)"]
    HTML["index.html, favicon.ico,<br/>css/, js/, assets/"]
    SAMPLES["samples/<br/>manifest.json + GEBCO .nc"]
  end

  subgraph Browser
    AUTH["auth.js<br/>sign-in, tokens, apiFetch()"]
    APP["app.js<br/>setup, grid readers, map, route, zone,<br/>simulation, readings, upload"]
    MOB["mobile-*.js, steppers.js<br/>phone and touch layout"]
  end

  FILES["User GEBCO files<br/>.nc / .asc / .xyz / .csv"]
  CDN["cdn.jsdelivr.net<br/>h5wasm (NetCDF-4 only)"]
  FONTS["Google Fonts<br/>Geist, Geist Mono"]
  API["Backend API (Render)<br/>coast-line-simulator-backend.onrender.com"]
  S3["Object storage<br/>presigned URLs"]
  GHA["GitHub Actions<br/>keep_alive.yml"]

  HTML --> AUTH & APP & MOB
  FONTS -.-> HTML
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

## Styling and theming

All colours, radii, shadows and fonts are CSS custom properties defined in `css/styles.css`. The other stylesheets use these variables and add only a few of their own (for example `--mmap-*` in `mobile-map.css`, `--mtouch-go-fg` in `mobile-touch.css`, `--kb-h` set by `mobile-keyboard.js`).

### Theme variables

Defined in `:root` (light) at the top of `css/styles.css`, and again for dark:

| Variable | Colours | Light | Dark |
|---|---|---|---|
| `--bg` | Page background, setup and loading screens; must match the edge of the background image | `#f7f8fa` | `#1c1e21` |
| `--surface`, `--surface2` | Card fills (translucent, solid) | `rgba(255,255,255,.94)`, `#ffffff` | `rgba(255,255,255,.06)`, `#26292d` |
| `--glass`, `--glass-floor`, `--glass-flat` | Translucent tiles and dashboard cards over the map | | |
| `--border`, `--border2`, `--line` | Borders and outlines | `#d6d9e3`, `#e9ebf1` | `#3a3e44`, `#2e3136` |
| `--fg`, `--fg2` | Text, secondary text | `#00153b`, `#5b6478` | `#eef0f3`, `#a9aeb7` |
| `--accent`, `--accent-fg` | Primary buttons and their text | `#15257b`, `#ffffff` | `#ffffff`, `#1c1e21` |
| `--accent2` | Selection (ticks, chosen tile border) | `#0e5e6a` | `#3fc4ad` |
| `--danger`, `--danger-fg`, `--warn` | Errors and warnings | `#b7341a`, `#8a5d05` (warn) | `#ee6a4a`, `#e8b04a` (warn) |
| `--measured` | Measured-data colour in the UI; keep in sync with `PAL_SRC` in `app.js` | `#c46f12` | `#f0a04b` |
| `--map-bg`, `--map-dot`, `--map-edge`, `--map-shade` | Map canvas background and edges (read by `mapTokens()` in `app.js`) | `#e6ebf1` … | `#202226` … |
| `--plot-bg` | Background of the Side views, Coast profile and 3D canvases | `#08233a` | (same) |
| `--scrim` | Dim layer behind dialogs | | |
| `--shadow`, `--shadow-lg` | Elevation | | |
| `--tile-pct`, `--tile-backdrop`, `--card-pct`, `--card-backdrop` | How solid the setup tiles and dashboard cards are, and their backdrop blur | `30%`, `14%` | `30%`, `14%` |
| `--r-sm`, `--r`, `--r-lg` | Corner radii (6, 8, 12 px) | | |
| `--font`, `--mono` | Text and number fonts | `'Geist'…`, `'Geist Mono'…` | (same) |

The bathymetry colours (`SEA`, `LAND`, `PAL_SRC`, `PLASMA` …) are not CSS variables: they are in `js/app.js` and encode depth, not branding.

### Light and dark theme

- `index.html` starts with `<html data-theme="light">`, and the inline script replaces it with the value saved in `localStorage` under `mbesTheme`.
- The theme switch `#theme-btn` (THEME TOGGLE block in `app.js`) flips `data-theme` on `<html>` and saves the choice.
- `app.js` watches the `data-theme` attribute (`MutationObserver` → `onTheme()`) and repaints the canvases.
- In CSS, dark values are written twice: under `:root[data-theme="dark"]` and under `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) … }`. Because the inline script always sets `data-theme`, the first form is the one that applies; keep both in step when you change a dark value.
- The logo is shown as a white silhouette on dark (`filter: brightness(0) invert(1)` on `.auth-logo`, `.setup-logo`, `.tb-logo`).

### Breakpoints and the phone layout

The **phone layout** (bottom sheet, compact top bar) is on when this media query matches. It is written out in each `mobile-*.css` file and as `PHONE_MQ` in `mobile-map.js`, `mobile-sheet.js` and `mobile-touch.js`; change all of them together:

```css
(max-width: 640px),
(pointer: coarse) and (orientation: portrait) and (max-width: 1100px),
(pointer: coarse) and (orientation: landscape) and (max-height: 500px),
(max-width: 950px) and (orientation: landscape) and (max-height: 500px)
```

| Screen | Layout | Files that apply |
|---|---|---|
| Desktop or laptop with a mouse, wider than 640 px | Desktop | `styles.css`, `waypoints.css` |
| Touch tablet held sideways (wider than 1100 px or taller than 500 px) | Desktop, with touch sizes, crosshair and steppers | + `mobile-setup.css`, `mobile-auth.css`, `mobile-touch.css`, `steppers.css`, `mobile-keyboard.css` |
| Phone upright, touch tablet upright up to 1100 px, any window up to 640 px wide | Phone (bottom sheet) | + `mobile-map.css`, `mobile-sheet.css`, `mobile-views.css` |
| Phone held sideways (height up to 500 px) | Phone with a side panel (`html.mland-on`) | + `mobile-land.css` |

The scripts set classes on `<html>` that many rules depend on: `mmap-on` (`mobile-map.js`), `msheet-on` and `mland-on` (`mobile-sheet.js`), `mtouch-xhair` (`mobile-touch.js`), `has-stp` (`steppers.js`), `mkb-on` (`mobile-keyboard.js`). `styles.css` also has smaller width tweaks (900, 880, 860, 720, 640 and 520 px) for the desktop layout.

### Fonts

Geist and Geist Mono are loaded from Google Fonts by a `<link>` in `index.html` and used through `--font` and `--mono`. The canvas text (map labels, scale bar, plots) names the fonts directly in `js/app.js` (`'Geist'`, `'Geist Mono'`), because canvases do not read CSS variables.

## Common changes

### Change the background

The sign-in screens (`#auth-overlay`) and the setup screen (`#setup`) show a still "wireframe sea" picture. The dashboard has no background image: its background is the map (`--map-bg`).

1. The rule is in `css/styles.css`, block "Wireframe-sea background":
   ```css
   #auth-overlay, #setup {
     background: var(--bg) url("../assets/bg/waves-light.webp") center bottom / cover no-repeat;
   }
   :root[data-theme="dark"] #auth-overlay,
   :root[data-theme="dark"] #setup { background-image: url("../assets/bg/waves-dark.webp"); }
   ```
   plus the same dark rule inside `@media (prefers-color-scheme: dark)`.
2. **To use your own image:** put a light and a dark version in `assets/bg/` (WebP or JPEG, about 2400 × 1350, under ~200 KB) and change the three `url(...)` values. The image is anchored at the bottom (`center bottom / cover`), and the page colour `--bg` fills any space above it, so the top edge of the image must be exactly `--bg` (light `#f7f8fa`, dark `#1c1e21`), or you must change `--bg` to match.
3. **To re-render the wave pictures:** `python3 tools/make_waves_bg.py` (both themes) or `python3 tools/make_waves_bg.py light|dark` (one theme). It needs NumPy and Pillow and writes `assets/bg/waves-<theme>.webp` (2400 × 1350, WebP quality 80). Colours and camera are in `THEMES` and the constants at the top of the script; the `bg` of each theme must equal `--bg`. **Known mismatch:** the script's dark `bg` is `#030914`, but `--bg` (dark) and the edge of the committed dark image are `#1c1e21`. Set `THEMES["dark"]["bg"]` to the CSS `--bg` before you re-render the dark image, or the image edge will show. See [tools/README.md](../tools/README.md#setup-background).
4. **To remove the picture:** delete the `url(...)` parts; the screens then show plain `--bg`.

The file sizes in the CSS comment above the rule (~65 KB light, ~105 KB dark) are out of date; the files are now about 193 KB and 118 KB.

### Change the colours

1. Edit the variables in `:root` at the top of `css/styles.css` for the light theme.
2. Edit the same variables in **both** dark blocks (`@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { … } }` and `:root[data-theme="dark"] { … }`).
3. If you change `--measured`, change `PAL_SRC.light.measured` / `PAL_SRC.dark.measured` in `js/app.js` too.
4. If you change `--bg`, re-render or replace the background images (see above).
5. Map, depth-band and plot colours are in `js/app.js` (`SEA`, `LAND`, `PAL_SRC`, `COL_BELOW`, `COL_RANGE`, `PLASMA`, and the axis colours `AX`, `GRID`, `YEL` near line 586).

### Change the logo

1. Replace `assets/brand/andromeida-logo.png` (keep a transparent background), or add a new file and change the `src` of the 5 `<img>` tags in `index.html` (3 × `.auth-logo`, `.tb-logo`, `.setup-logo`).
2. Update their `width` / `height` attributes to the new aspect ratio (now 488 × 59).
3. Sizes are set by height in `css/styles.css` ("Brand lockup"): `.auth-logo` 30 px, `.setup-logo` 22 px, `.tb-logo` 17 px.
4. On the dark theme the logo is turned white by `filter: brightness(0) invert(1)`. Remove that rule if the new logo has its own dark version.
5. Replace the favicons too: `favicon.ico`, `assets/favicon/favicon-64.png`, `assets/favicon/apple-touch-icon.png`.

### Change the fonts

1. Change the Google Fonts `<link>` in `index.html` (or self-host the fonts under `assets/` and add an `@font-face` rule).
2. Change `--font` and `--mono` in `:root` in `css/styles.css`.
3. Replace `'Geist'` and `'Geist Mono'` in the canvas `font` strings in `js/app.js` (search for `Geist`).

### Add a sample region

Follow [samples/README.md](../samples/README.md): put the GEBCO `.nc` files in `samples/`, add an entry to `samples/manifest.json` and, optionally, a `thumb` image. No code change is needed.

### Change the echosounder presets

1. Presets are in `SONAR_PRESETS` in `js/app.js` (about line 3270). Each entry has `id`, `name`, `sub` (line under the name), `thumb` (put the picture in `assets/sonar/`) and `vals` keyed by the editor field ids: `p-freq` (kHz), `p-along` (°), `p-cross` (°), `p-beams`, `p-range` (m), `p-rating` (m), `p-ping` (Hz), `p-sound` (m/s). The first entry is selected by default. Add only models with published figures.
2. The allowed range of each value is in `SONAR_LIM` (just below): `[min, max, unit, integer]`. The editor shows it as a hint and moves a value outside it to the nearest limit.
3. `applySonar()` (about line 2263) copies the fields into `CROSS_DEG`, `ALONG_DEG`, `NUM_BEAMS`, `MAX_RANGE`, `VEH_MAX_DEPTH`, `PING_MAX`, `V_SOUND`, with its own fallbacks and limits. Keep these limits equal to `SONAR_LIM`.
4. The defaults at the top of `app.js` (line 61–63) are used only until `applySonar()` runs.
5. Edited and custom models are kept per browser session in `sessionStorage` (`mbesSonarModels`); clear it, or use a new tab, to see a changed preset.

### Change the backend URL

1. Change `API_BASE` in `js/auth.js` (line 16).
2. Change `API_BASE_SURVEYS` in `js/app.js` (about line 3704).
3. Change the URL in `.github/workflows/keep_alive.yml`.
4. Make sure the new backend allows the site's origin (CORS).

### Add a new place list

- **For one user, without a code change:** write a JSON file like `docs/examples/places.json` (`{ "places": [ { "name", "lat", "lon", "type", "rank" } ] }`) and pick it in the places field on the setup screen. The **built-in** check box (`#chk-builtin`) decides whether the built-in list is shown too.
- **For everybody:** add entries to `PLACES_BUILTIN` in `js/app.js` (same fields). Only places inside the grid are drawn; `rank` 1 is drawn first.

### Change what Vercel publishes

1. Edit `.vercelignore`. Anything not listed there is published.
2. Keep `index.html`, `favicon.ico`, `css/`, `js/`, `assets/` and `samples/` published: the browser loads them.
3. A new top-level folder the browser does not need (tools, notes, originals) must be added to `.vercelignore`.

## Backend API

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

When the user opens the dashboard with their own grids, `mbesUploadSession()` uploads each grid (elevation, then TID) without blocking the dashboard: `POST /api/surveys/` with the file name, size and session metadata (region name, echosounder parameters, vehicle depth and speed, time zone, user agent), then a `PUT` of the file directly to the presigned `upload_url` (object storage; the code comments name it "Neon S3"), then `POST .../confirm/`. Recent sets are downloaded in the same way, straight from presigned URLs. Sample regions are never uploaded.

The planner has no plan export: waypoints and zones exist only in the open page. [TODO: describe how a plan reaches the GCS, if a mechanism exists outside this repo.]

## Run locally

The site needs an HTTP server (it fetches `samples/manifest.json` and the sample grids). From the repository root:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000/>. Any static server and port work; the test suite uses port 4173. Add `?tune` to the URL to load [dev/tune.js](#developer-tools).

Sign-in is required before the planner starts, and there is no offline mode. A local copy uses the same backend as production, because the URL is hard-coded in `js/auth.js` (`API_BASE`) and `js/app.js` (`API_BASE_SURVEYS`). To use another backend, see [Change the backend URL](#change-the-backend-url). [TODO: confirm that the backend's CORS settings allow `http://localhost:<port>` origins.] The backend is hosted on Render and may take some time to answer after a period of inactivity.

## Tests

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

## Documentation media

The screenshots in `docs/images/`, the video tutorials in `docs/videos/`, the README animation and the setup background in `assets/bg/` are generated by the scripts in `tools/`. See [tools/README.md](../tools/README.md) for how to regenerate them.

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
