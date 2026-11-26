# Developer guide

![HTML5](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?logo=css&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-vanilla-F7DF1E?logo=javascript&logoColor=black)
![Build](https://img.shields.io/badge/build-none-lightgrey)
![Django](https://img.shields.io/badge/Django-5-092E20?logo=django&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169E1?logo=postgresql&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-1.64.1-2EAD33?logo=playwright&logoColor=white)
![Vercel](https://img.shields.io/badge/frontend-Vercel-000000?logo=vercel&logoColor=white)
![Render](https://img.shields.io/badge/backend-Render-46E3B7?logo=render&logoColor=black)

The Coastline Survey Planner is a single-page web app for planning multibeam sonar (MBES) surveys on GEBCO bathymetry: it reads a bathymetry grid, draws it as a map, and lets the user plan routes and survey zones, simulate the sonar swath and read depths. A separate REST backend on Render handles accounts and stored uploads; the site is hosted as static files on Vercel. This guide is for frontend developers and QA engineers. For the backend, see the [backend guide](backend-guide.md). For operator procedures, see the [user guide](user-guide.md).

> [!NOTE]
> **No build step.** The frontend is plain HTML, CSS and JavaScript: no framework, no bundler, no npm dependencies. The files in the repository are exactly the files the browser loads. `package.json` exists only for the test tooling.

## Contents

1. [Tech stack](#tech-stack)
2. [Quick orientation](#quick-orientation)
3. [Codebase map](#codebase-map)
4. [How the app starts](#how-the-app-starts)
5. [Styling and theming](#styling-and-theming)
6. [Common changes](#common-changes)
7. [Backend API](#backend-api): [password reset](#password-reset), [email verification](#email-verification)
8. [Run locally](#run-locally)
9. [Tests](#tests): [add a new test case](#add-a-new-test-case), [add a new test area](#add-a-new-test-area), [when the backend API changes](#when-the-backend-api-changes)
10. [Documentation media](#documentation-media)
11. [Deployment](#deployment): [redeploying the frontend](#redeploying-the-frontend-checklist), [backend uptime](#backend-uptime)

## Tech stack

| Area | Technology | Notes |
|---|---|---|
| **Frontend** | HTML5, CSS3, vanilla JavaScript | No framework, no bundler, no build. One page (`index.html`), 11 stylesheets, 8 scripts. |
| | HTML 2D canvas | Map, coverage, route, Side views, Coast profile and 3D view are drawn on `<canvas>` elements. |
| | Google Fonts: Geist, Geist Mono | One `<link>` in `index.html`. |
| | [h5wasm](https://github.com/usnistgov/h5wasm) 0.8.4 from jsDelivr | Reads NetCDF-4 (HDF5) grids. Loaded on demand, only when such a file is opened (`h5open()` in `js/app.js`). Classic NetCDF and text grids are parsed by the app's own code. |
| | Browser storage | `localStorage` (theme, a pending password-reset request) and `sessionStorage` (refresh token, echosounder models). See [Browser storage](#application-logic). |
| **Backend** | Python 3.11.9, Django 5, Django REST Framework | Separate repository: [Coast_Line_Simulator_backend](https://github.com/yusuf00hasan/Coast_Line_Simulator_backend). See the [backend guide](backend-guide.md). |
| | SimpleJWT | Access token 30 min, refresh token 7 days, rotated and blacklisted after rotation. |
| | django-cors-headers | Allowed origins come from the `CORS_ALLOWED_ORIGINS` environment variable. |
| | boto3 | Neon object storage (S3-compatible, `us-east-2`; endpoint from `S3_ENDPOINT_URL`). The backend creates presigned URLs; the browser uploads and downloads grids directly. |
| | PostgreSQL on Neon, via psycopg | Pooled Neon host, `sslmode=require`. Without `DB_NAME` the backend falls back to SQLite for local work. |
| | gunicorn, whitenoise | WSGI server and static files of the Django admin. |
| | Email over SMTP (SendGrid) | Django's SMTP backend, for verification emails. Verification is switched by `EMAIL_VERIFICATION_ENABLED`, which is **off in production**: registration answers `verified: true`, the frontend shows "Account created", and no email is sent. |
| **Testing** | Playwright (`@playwright/test` 1.64.1) | End-to-end tests in the installed Google Chrome, 7 device projects, mocked backend. See [Tests](#tests). |
| | Django test runner | Backend tests (`accounts/tests.py`, `surveys/tests.py`). See [Testing in the backend guide](backend-guide.md#testing). |
| **Hosting and operations** | Vercel | Frontend, static files: <https://coastlinesimulator.vercel.app/> |
| | Render | Backend: <https://coast-line-simulator-backend.onrender.com> |
| | UptimeRobot (free plan) | Keeps the Render backend awake. See [Backend uptime](#backend-uptime). |
| | GitHub | Code. Frontend: [Coast_Line_Simulator](https://github.com/yusuf00hasan/Coast_Line_Simulator). Backend: [Coast_Line_Simulator_backend](https://github.com/yusuf00hasan/Coast_Line_Simulator_backend). |

## Quick orientation

| I want to… | Look in |
|---|---|
| Change the colours or the light/dark theme | `css/styles.css`: the `:root` block (light) and the two dark blocks below it. See [Change the colours](#change-the-colours). |
| Change the background of the sign-in and setup screens | `assets/bg/` and the "Wireframe-sea background" rule in `css/styles.css`. See [Change the background](#change-the-background). |
| Change the logo | `assets/brand/andromeida-logo.png`, used by 5 `<img>` tags in `index.html`. See [Change the logo](#change-the-logo). |
| Change the fonts | The Google Fonts `<link>` in `index.html`, `--font` / `--mono` in `css/styles.css`, and the canvas fonts in `js/app.js`. See [Change the fonts](#change-the-fonts). |
| Change the phone or tablet layout | `css/mobile-*.css` and `js/mobile-*.js`. See [Breakpoints](#breakpoints-and-the-phone-layout). |
| Change the sign-in, registration or verification screens | Markup: `#auth-overlay` in `index.html` (the verification screen is `#screen-verify`; the new-link button on the sign-in screen is `#login-resend`). Logic and error messages: `js/auth.js`. Phone sizes: `css/mobile-auth.css`. See [Email verification](#email-verification). |
| Change the Forgot password or Set a new password screens | Markup: `#screen-forgot` and `#screen-reset` (and the `#go-forgot` link and `#login-req` note on `#screen-login`) in `index.html`. Logic and messages: the "Forgot / reset password" part of `js/auth.js` (`REQ_*`, `RESET_*`, `HINT_ON`, `HINT_OFF`, `NO_ACCOUNT`, `TOO_MANY`, `NO_REACH`). Styles: `.auth-forgot`, `.auth-req`, `.auth-note` in `css/styles.css`. See [Password reset](#password-reset). |
| Change the backend URL | `API_BASE` in `js/auth.js` and `API_BASE_SURVEYS` in `js/app.js`. See [Change the backend URL](#change-the-backend-url). |
| Add or replace a sample region | `samples/manifest.json` and the `.nc` files beside it. See [samples/README.md](../samples/README.md). |
| Change the echosounder presets or default values | `SONAR_PRESETS`, `SONAR_LIM` and `applySonar()` in `js/app.js`. See [Change the echosounder presets](#change-the-echosounder-presets). |
| Change the survey pattern logic | The Mission planner part of `js/app.js` (`PAT`, `lineSet`, `spiralRings`, `msPath`, `GridRouter`, `missionRegen`). |
| Change the map colours, depth bands or legend | `SEA`, `LAND`, `PAL_SRC`, `BREAKS`, `BAND_LABELS`, `COL_BELOW`, `COL_RANGE`, `PLASMA` at the top of `js/app.js`; `--map-*` in `css/styles.css`. |
| Change the text of a panel, button or help | Static labels and ⓘ help texts: `index.html`. Map help lines (`VIEW_MSG`, `WP_MSG`, `ZONE_MSG` and their `_TOUCH` variants) and notifications (`mbesNotify(...)` calls): `js/app.js`. |
| Change the built-in place names on the map | `PLACES_BUILTIN` in `js/app.js` (about line 2207). |
| Change what is uploaded with a user grid | The `#btn-open` click handler (about line 2875) and `mbesUploadSession()` / `uploadOne()` in `js/app.js`. |
| Change how transparent the tiles and cards are | `--tile-pct`, `--tile-backdrop`, `--card-pct`, `--card-backdrop` in `css/styles.css`; try values live with `?tune` ([dev/tune.js](#developer-tools)). |
| Add a test case | The QA test sheet and `tests/e2e/`. See [Add a new test case](#add-a-new-test-case). |
| Change what Vercel publishes | `.vercelignore`. See [Deployment](#deployment). |
| Change how the backend is kept awake | UptimeRobot (outside this repository). See [Backend uptime](#backend-uptime). |

## Codebase map

The **Published** column shows whether Vercel serves the file to the browser (decided by `.vercelignore`). Everything marked "no" stays in git only.

### Application entry

| File | What it does | Why the app needs it | Published |
|---|---|---|---|
| `index.html` | The only page. Holds all markup: the sign-in overlay, the dashboard, the setup screen and the dialogs. Loads the fonts, the 11 stylesheets and the 8 scripts in a fixed order, and applies the saved theme before the first paint. | Without it there is no app. It must stay at the repository root for Vercel. | yes |
| `favicon.ico` | 32 × 32 browser tab icon. The 64 px and Apple touch icons are in `assets/favicon/`. | Browsers request it from the root. | yes |

### Styling

Stylesheets load in this order (later files override earlier ones). The desktop layout is `css/styles.css` alone (plus `waypoints.css`); every `mobile-*.css` rule sits inside a phone-layout or touch media query, or needs a class that a mobile script sets. See [Styling and theming](#styling-and-theming).

<details>
<summary><b>Stylesheet load order</b> (11 files)</summary>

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

</details>

### Application logic

Scripts load in this order at the end of `index.html`. `js/auth.js` must load first.

<details>
<summary><b>Script load order</b> (8 files)</summary>

| # | File | What it does | Why the app needs it | Published |
|---|---|---|---|---|
| 1 | `js/auth.js` | Sign-in, registration, email-verification, Forgot password (`#screen-forgot`) and Set a new password (`#screen-reset`) screens. Calls the backend auth endpoints, keeps the access token in memory only and the refresh token in `sessionStorage` (`mbes_rt`), and rotates it on refresh. Exposes `window.apiFetch()` (adds `Authorization: Bearer`, retries once after a refresh on 401). Fires `mbes:auth:ready` after a sign-in or session restore. Handles the verification link (`/?token=<token>`) and asks for a new verification link (`_resendVerification()`), the reset link (`/?reset=<token>`) and the request-and-approval reset (request saved in `localStorage` `mbes_reset_req`). Also holds the show/hide password buttons. | Every backend call goes through it; the planner does not start without it. Must load first. | yes |
| 2 | `js/app.js` | The planner. Starts on `mbes:auth:ready`. | All map, planning, simulation, setup and upload logic. | yes |
| 3 | `js/mobile-map.js` | Phone layout part 1: compact top bar with a ⋯ menu, stats strip, folded Layers menu, Legend chip. Moves existing elements and puts them back when the layout changes. | Phone layout. | yes |
| 4 | `js/mobile-sheet.js` | Phone layout part 2: bottom tab bar (Controls, Mission, Readout, Coast, Views) and a bottom sheet with peek / half / full heights; a side panel for phones held sideways (`html.mland-on`). Exposes `window.mbesSheet`. | Phone layout. | yes |
| 5 | `js/mobile-touch.js` | Crosshair placement mode for touch screens ("Add point here"). Pinch-zoom and two-finger pan are in `app.js`. Exposes `window.mbesCrosshair`. | Exact point placement on touch screens. | yes |
| 6 | `js/mobile-views.js` | Full-screen Side views and 3D view on phones. Exposes `window.mbesViews`. | Phone layout. | yes |
| 7 | `js/steppers.js` | − / + buttons on number fields on touch screens and in the phone layout. Nothing is added with a mouse on the desktop layout. Exposes `window.mbesSteppers`. | Number entry on touch screens. | yes |
| 8 | `js/mobile-keyboard.js` | Keeps the on-screen keyboard from breaking the layout (uses `visualViewport`, sets `html.mkb-on` and `--kb-h`). Exposes `window.mbesKb`. | Phones and touch tablets. | yes |

</details>

The mobile scripts talk to `app.js` through the DOM and through hooks that `app.js` puts on `window` (`mbesRelayout`, `mbesRefreshPanels`, `mbesRenderTools`, `mbesSetMode`, `mbesTapAt`, `mbesProbe`, `mbesReadAt`, `mbesView`). Three of them repeat the same phone-layout media query as `PHONE_MQ` (`mobile-map.js`, `mobile-sheet.js`, `mobile-touch.js`).

Browser storage used by the app:

| Key | Storage | Set by | Holds |
|---|---|---|---|
| `mbesTheme` | `localStorage` | `app.js`, read by the inline script in `index.html` | `"light"` or `"dark"`. |
| `mbes_rt` | `sessionStorage` | `auth.js` | Refresh token. |
| `mbes_reset_req` | `localStorage` | `auth.js` | A password-reset request waiting for administrator approval (email off): JSON `{ email, request_code, sent_at }`. Shared by all tabs of the browser; dropped after 7 days, on cancel, on reject/expiry/use, or after the reset. |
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
| `source-assets/` | Full-size originals: `240_16.jpg`, `ANDROMEIDA logo.png`, `thumbnail_survey.jpeg`. Not loaded by the site. | Nothing at run time. **Not published.** |

### Data

| Path | What it is | Used by | Published |
|---|---|---|---|
| `samples/manifest.json` | The sample regions shown on the setup screen. `regions[]` entries: `id`, `name`, `subtitle`, `bounds` (display only), `elev` (file name, required), `tid` (file name or `null`), `size` (display only), `thumb` (image file name). | `initSamples()` in `app.js`. | yes |
| `samples/gebco_2026_*.nc` | GEBCO 2026 elevation grids and `_tid_` grids for Lakshadweep, Maharashtra coast and Gujarat coast (about 12 MB together). Fetched as static files; never uploaded (`mbesIsSampleSession()`). | `loadSample()` in `app.js`. | yes |
| `samples/thumb_*.jpg` | Tile pictures of the three regions. | `thumb` in the manifest. | yes |
| `docs/examples/places.json` | Example custom places file: `places[]` of `{ name, lat, lon, type, rank }`, `type` one of city, port, town, field, island; `rank` 1 (major) to 3 (minor). | Users pick it on the setup screen; `normPlace()` / `applyPlaces()` in `app.js`. | no |

User grids are never stored in the repository: they are read in the browser (`.nc`, `.nc4`, `.cdf`, `.asc`, `.xyz`, `.csv`, `.txt`) and uploaded to the backend (see [Backend API](#backend-api)).

### Deployment and operations

| File | What it does | Published |
|---|---|---|
| `.vercelignore` | Lists what Vercel must not publish. See [Deployment](#deployment). | no |
| `.gitignore` | Ignores `_preview*.html`, `.DS_Store`, `node_modules/`, `playwright-report/`, `test-results/`. | no |
| `.github/workflows/keep_alive.yml` | An old GitHub Actions keep-alive job. **Not in use:** UptimeRobot keeps the backend awake. See [Backend uptime](#backend-uptime). | no |

There is no `vercel.json`: Vercel uses its defaults for static files.

### Test suite

Playwright end-to-end tests. None of these files is published. See [Tests](#tests).

| Path | What it is |
|---|---|
| `playwright.config.js` | Device projects, the local server (`python3 -m http.server 4173`), Chrome channel, reporters, `SLOWMO`. |
| `package.json`, `package-lock.json` | Test tooling only (`@playwright/test`); the app has no npm dependencies. |
| `tests/e2e/*.spec.js` | One spec per area (`AUTH`, `SES`, `SET`, `REC`, `ECHO`, `MAP`, `MODE`, `SIM`, `ZONE`, `READ`, `UI`, `MOB`), plus `password-reset.spec.js` (more `AUTH` cases) and `smoke-setup.spec.js`. |
| `tests/e2e/ui.spec.js-snapshots/` | Screenshot baselines for `ui.spec.js`. |
| `tests/fixtures/app.js` | The `app` test fixture. |
| `tests/fixtures/api-mock.js` | Mocked backend, including default replies for the five password-reset endpoints and for `POST /api/resend-verification/`. |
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
| `LICENSE` | MIT License. |
| `docs/user-guide.md` | Operator procedures. |
| `docs/developer-guide.md` | This guide (frontend). |
| `docs/backend-guide.md` | Backend guide: API, data model, settings, deployment on Render. |
| `docs/images/` | Screenshots for the user guide and the README animation `mbes-survey.gif` (generated, see [tools/README.md](../tools/README.md)). |
| `docs/videos/` | Source copies of the video tutorials (`.mp4`). The user guide plays them from GitHub attachments. |
| `docs/mockups/` | Design mock-ups (`image.png`, `image copy*.png`). Not referenced by any page. |
| `samples/README.md` | How to add or replace a sample region. |
| `tests/README.md` | How to run, watch and write the tests. |
| `tools/README.md` | How to regenerate screenshots, videos, the README animation and the background. |

## How the app starts

1. **Page load.** The inline script at the end of `<head>` (after the stylesheet links) reads `localStorage.mbesTheme` and sets `<html data-theme="light|dark">` before the first paint (default `light`).
2. **`auth.js` boots** on `DOMContentLoaded` (`_boot()`): it hides `#app-root`, then:
   - if the URL has `?reset=` (link from the password-reset email), it removes the token from the address bar, drops any session of the tab and shows `#screen-reset`;
   - if the URL has `?token=` (link from the verification email), it calls `GET /api/verify-email/` and signs the user in;
   - otherwise, if `sessionStorage.mbes_rt` holds a refresh token, it calls `POST /api/token/refresh/` and `GET /api/me/` (email for the top bar);
   - otherwise it shows `#screen-login`.
3. **`mbes:auth:ready`.** After a sign-in or a restored session, `auth.js` shows `#app-root` and `#setup` and fires `mbes:auth:ready` on `document`.
4. **`app.js` starts.** Its listener calls `_run()`, which wires the dashboard, loads the sample manifest and the user's recent data, and builds the echosounder cards. The **setup screen** (`#setup`) is shown.
5. **Open dashboard.** On `#btn-open`, `app.js` asks for consent if user grids will be uploaded (`mbesEnsureConsent()`), applies the echosounder values (`applySonar()`), reads the grids (`loadRegion()`), hides `#setup` and draws the **dashboard**. User grids are then uploaded in the background (`mbesUploadSession()`).
6. **Mobile scripts** run at load time, independently of sign-in: each one watches its media query and switches its part of the phone layout on or off.

> [!IMPORTANT]
> Keep the inline theme script inside `<head>`. It runs before the body is drawn, so the page appears in the saved theme at once. Moved to the end of `<body>` or into `app.js`, it would run after the first paint and dark-theme users would see a flash of the light theme.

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
  UR["UptimeRobot<br/>(free plan)"]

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
  UR -->|keeps the backend awake| API
```

## Styling and theming

All colours, radii, shadows and fonts are CSS custom properties defined in `css/styles.css`. The other stylesheets use these variables and add only a few of their own (for example `--mmap-*` in `mobile-map.css`, `--mtouch-go-fg` in `mobile-touch.css`, `--kb-h` set by `mobile-keyboard.js`).

### Theme variables

Defined in `:root` (light) at the top of `css/styles.css`, and again for dark.

<details>
<summary><b>Theme variable reference</b> (light and dark values)</summary>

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

</details>

The bathymetry colours (`SEA`, `LAND`, `PAL_SRC`, `PLASMA` …) are not CSS variables: they are in `js/app.js` and encode depth, not branding.

### Light and dark theme

- `index.html` starts with `<html data-theme="light">`, and the inline script replaces it with the value saved in `localStorage` under `mbesTheme`.
- The theme switch `#theme-btn` (THEME TOGGLE block in `app.js`) flips `data-theme` on `<html>` and saves the choice.
- `app.js` watches the `data-theme` attribute (`MutationObserver` → `onTheme()`) and repaints the canvases.
- In CSS, dark values are written twice: under `:root[data-theme="dark"]` and under `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) … }`. Because the inline script always sets `data-theme`, the first form is the one that applies; keep both in step when you change a dark value.
- The logo is shown as a white silhouette on dark (`filter: brightness(0) invert(1)` on `.auth-logo`, `.setup-logo`, `.tb-logo`).

### Breakpoints and the phone layout

The **phone layout** (bottom sheet, compact top bar) is on when this media query matches. It is written out in each `mobile-*.css` file and as `PHONE_MQ` in `mobile-map.js`, `mobile-sheet.js` and `mobile-touch.js`:

```css
(max-width: 640px),
(pointer: coarse) and (orientation: portrait) and (max-width: 1100px),
(pointer: coarse) and (orientation: landscape) and (max-height: 500px),
(max-width: 950px) and (orientation: landscape) and (max-height: 500px)
```

> [!WARNING]
> The phone-layout query is copied, not shared. If you change it, change every `mobile-*.css` file and the three `PHONE_MQ` constants together, or the CSS and the scripts will disagree about which layout is on.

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
2. **To use your own image:** put a light and a dark version in `assets/bg/` (WebP or JPEG, about 2400 × 1350, under ~200 KB) and change the three `url(...)` values. The image is anchored at the bottom (`center bottom / cover`), and the page colour `--bg` fills any space above it.
3. **To re-render the wave pictures:** `python3 tools/make_waves_bg.py` (both themes) or `python3 tools/make_waves_bg.py light|dark` (one theme). It needs NumPy and Pillow and writes `assets/bg/waves-<theme>.webp` (2400 × 1350, WebP quality 80). Colours and camera are in `THEMES` and the constants at the top of the script. See [tools/README.md](../tools/README.md#setup-background).
4. **To remove the picture:** delete the `url(...)` parts; the screens then show plain `--bg`.

> [!IMPORTANT]
> **`--bg` must match the background image.** The top edge of each image must be exactly the `--bg` colour of its theme (light `#f7f8fa`, dark `#1c1e21`), and the `bg` of each theme in `THEMES` in `tools/make_waves_bg.py` must equal `--bg`. Otherwise a visible line appears where the image ends on tall screens. If you change one, change the other.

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
3. Change `API_BASE` in `tests/fixtures/api-mock.js`, or the tests stop mocking the backend.
4. Change the monitored URL in UptimeRobot.
5. Make sure the new backend allows the site's origin (CORS): add it to the backend's `CORS_ALLOWED_ORIGINS`.

> [!IMPORTANT]
> **Both `API_BASE` constants must change together.** `js/auth.js` signs the user in and `js/app.js` sends the survey calls. If only one changes, sign-in works against one backend while uploads and recent data go to the other.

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

The table lists the endpoints the frontend calls. For the full API, the data model and the server settings, see the [API reference in the backend guide](backend-guide.md#api-reference).

| Method and path | Called from | Purpose |
|---|---|---|
| `POST /api/register/` | `auth.js` | Create an account; the backend emails a verification link. Verification on: `201 { message, email, email_sent }`; `email_sent: false` means the account exists but the email could not be sent (the planner shows the server's message on `#screen-verify`). Verification off: `201 { …, verified: true }`. |
| `GET /api/verify-email/?token=` | `auth.js` | Verify the email; returns tokens. |
| `POST /api/resend-verification/` | `auth.js` | `{ email }` → `200 { message, verified }`: a new 24-hour link (the old link stops working), or no new email when a link was sent less than 60 seconds ago or the email is already verified. `400` (empty email, or `code: "verification_off"`, the production answer at present), `404 no_account`, `503 email_failed`, `429` (5 per hour). The planner shows the server's `message` or `error`. |
| `POST /api/login/` | `auth.js` | Returns `{ access, refresh }`. `403 { error: "Email not verified" }` when verification is on and the email is not verified. |
| `POST /api/token/refresh/` | `auth.js` | Returns a new access token and a rotated refresh token. |
| `POST /api/logout/` | `auth.js` | Sign out. |
| `GET /api/me/` | `auth.js`, `app.js` | Current user and terms versions. |
| `GET /api/password-reset/` | `auth.js` | `{ email_enabled }`: on `#screen-forgot` open, picks **Send reset link** or **Send request** and the "turned off" note. |
| `POST /api/password-reset/` | `auth.js` | Email on: emails a link to `FRONTEND_URL/?reset=<token>`. Email off: returns a `request_code` for an administrator-approved request. `404 { error, code: "no_account" }` for an unknown email (the planner shows "There is no account with this email." and saves nothing); `429` when throttled. |
| `POST /api/password-reset/status/` | `auth.js` | State of a saved request (`pending`, `approved` with a `token`, `rejected`, `expired`, `used`, `cancelled`). |
| `POST /api/password-reset/cancel/` | `auth.js` | **Cancel this request**: `{ request_code }` → always `200 { status: "cancelled" }`. The planner forgets the request even if the call fails. |
| `POST /api/password-reset/confirm/` | `auth.js` | Sets the new password with `{ token, password, password2 }`; `400` with `code` `invalid_token`, `mismatch` or `weak_password`. The backend signs out every session. |
| `POST /api/accept-terms/` | `app.js` | Records acceptance of the data-usage terms before the first upload. |
| `GET /api/surveys/recent/` | `app.js` | The user's recently uploaded grid sets (setup screen, "recent data"). |
| `GET /api/surveys/sets/<group_id>/download/` | `app.js` | Presigned download URLs for one recent set. |
| `POST /api/surveys/` | `app.js` | Register one file; returns `{ survey_id, upload_url }`. |
| `POST /api/surveys/<id>/confirm/` | `app.js` | Confirm an upload. |

`app.js` also defines `loadSurveyList()` for `GET /api/surveys/list/`, but nothing calls it at present. `GET /api/health/` (public, answers `{"status":"ok"}`) is not called by the app; the UptimeRobot monitor calls it every 5 minutes. See [Backend uptime](#backend-uptime).

When the user opens the dashboard with their own grids, `mbesUploadSession()` uploads each grid (elevation, then TID) without blocking the dashboard: `POST /api/surveys/` with the file name, size and session metadata (region name, echosounder parameters, vehicle depth and speed, time zone, user agent), then a `PUT` of the file directly to the presigned `upload_url` (S3-compatible object storage, named "Neon S3" in the code comments and the backend settings), then `POST .../confirm/`. Recent sets are downloaded in the same way, straight from presigned URLs. Sample regions are never uploaded.

The backend refuses grid files larger than 40 MB (`MAX_UPLOAD_MB`), on register and again on confirm with the real stored size (`413`). The upload then fails with "Survey upload failed: File too large …" in the status pill; the dashboard still works with the grid. See [Size limits in the backend guide](backend-guide.md#size-limits).

The planner has no plan export, by design at present: waypoints and zones exist only in the open page, and nothing sends them to the GCS.

### Password reset

Both modes use the same two screens and are chosen by the backend's `EMAIL_VERIFICATION_ENABLED` (reported by `GET /api/password-reset/`). Production has email **off**, so it uses request and approval. The user-facing steps are in the [user guide](user-guide.md#forgotten-password); the backend side (tokens, throttles, the admin approval) is in the [backend guide](backend-guide.md#password-reset).

- **Email on (reset link).** **Forgot password?** → `#screen-forgot` (hint `HINT_ON`: "…We will send you a link to set a new password.") → **Send reset link** → `POST /api/password-reset/`. The screen then shows "We sent a link to <email> to reset your password. The link works for 1 hour. Check your spam folder too." The email links to `/?reset=<token>`; `_handleResetRedirect()` takes the token out of the URL with `history.replaceState` and opens `#screen-reset`. An `invalid_token` reply shows "This reset link is not valid or has expired." and **Send a new link**.
- **Unknown email (both modes).** A `404` with `code: "no_account"` shows `NO_ACCOUNT` ("There is no account with this email.") under the field. The form stays and nothing is saved.
- **Email off (request and approval).** `_showResetOff()` shows the "turned off" note, sets the hint to `HINT_OFF` ("Enter the email of your account. An administrator must approve the request.") and the button to **Send request**. The reply's `request_code` is saved in `localStorage` (`mbes_reset_req`). Each time `#screen-forgot` opens (or **Check now** is pressed), `_fetchStatus()` calls `POST /api/password-reset/status/`; `approved` comes with a `token` and opens `#screen-reset`; `rejected`, `expired` and `cancelled` show their message (`REQ_REJECTED`, `REQ_EXPIRED`, `REQ_CANCELLED`) and **Send a new request**. The sign-in screen shows "You have a password reset request. **Check it**" while a request is saved. Only the browser that sent the request can finish it. A reply with `email_enabled: false` and no `request_code` counts as an incorrect reply.
- **Cancel this request** (`_cancelRequest()`) calls `POST /api/password-reset/cancel/`, ignores a failed or lost reply, clears `mbes_reset_req` and shows the form again. The user can send a new request at once: the backend has no 60-second rule in this mode, and a new request expires the earlier ones.
- **Approved request, token expired.** The token from an approval lasts 1 hour, the approval 24 hours. If confirm answers `invalid_token` for a token that came from a request, `_resetExpired()` asks the status again: still `approved` gives a fresh token and "The page was open too long. Try again." (`REQ_RETRY`; the form and the typed passwords stay); `rejected`, `expired`, `cancelled` or `used` clear the request and show its message (`REQ_USED` is "This request was already used. Send a new request.") with **Send a new request**; `pending` goes back to `#screen-forgot`.
- **Tokens stay in memory.** The reset token (`_resetToken`) is never written to storage. Opening `#screen-reset` first drops the tab's own session (`_signOutLocal()`), because the backend blacklists every refresh token after a reset. A successful reset returns to `#screen-login` with "Your password is changed. Sign in with the new password."

### Email verification

Email verification is **off** in production (`EMAIL_VERIFICATION_ENABLED=False`): registration answers `verified: true`, the planner shows "Account created", and `POST /api/resend-verification/` answers `verification_off`. The rest of this section applies when the backend turns verification on. The user-facing steps are in the [user guide](user-guide.md#verify-your-email-address); the backend side is in the [backend guide](backend-guide.md#email-verification).

All of it is in `js/auth.js`. `_resendVerification(email)` calls `POST /api/resend-verification/` and returns `{ ok, text }`: the server's `message`, or the error to show. It shows "Enter your email address." for an empty email without a call, `NO_CONNECTION` ("Could not connect…") when the request fails, `TOO_MANY` for `429`, and otherwise the server's `error`.

| Where | Elements in `index.html` | Behaviour |
|---|---|---|
| **Check your inbox** (`#screen-verify`, after registration) | `#verify-resend` (**Send the email again**) | `_verifyMode("again")` shows the button. It resends to the registered email (`_verifyEmail`). If the register reply has `email_sent: false`, `#verify-info` shows the server's message ("Your account is created, but the verification email could not be sent. Select Send the email again.") instead of "We sent a verification link to…". Registration also fills `#login-email`. |
| Verification failed (`#screen-verify`, after `GET /api/verify-email/` refused the `?token=` link) | `#verify-email` (**Email**, with its label), `#verify-send` (**Send a new link**) | `_verifyMode("send")` shows the field and the button under "❌ <server error>" and "Enter your email and we will send you a new link." Enter in the field also sends. **Go to sign in** (`#go-login-from-verify`) stays. |
| Both `#screen-verify` modes | `#verify-error` (`role="alert"`), `#verify-status` (`role="status"`) | `_verifyResend()` puts the error in `#verify-error` and the server's message in `#verify-status`. `_verifyMode("")` hides the buttons and clears both. |
| Sign-in (`#screen-login`) | `#login-resend` with `#login-resend-btn` (**Send a new verification link**) | Shown under `#login-error` only for a `403` whose error contains "not verified". It uses the value of `#login-email`. Success clears the error (which also hides the button) and shows the message in `#login-note`; a failure shows the error and keeps the button. Any other sign-in error, or clearing `#login-error`, hides it. |

## Run locally

The site needs an HTTP server (it fetches `samples/manifest.json` and the sample grids). From the repository root:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000/>. Any static server works; the test suite uses port 4173. Add `?tune` to the URL to load [dev/tune.js](#developer-tools).

Sign-in is required before the planner starts, and there is no offline mode. A local copy uses the same backend as production, because the URL is hard-coded in `js/auth.js` (`API_BASE`) and `js/app.js` (`API_BASE_SURVEYS`). To use another backend, see [Change the backend URL](#change-the-backend-url).

> [!TIP]
> Open the site as `http://localhost:8000`, not `http://127.0.0.1:8000`. The production backend allows only the origins listed in its `CORS_ALLOWED_ORIGINS` (an exact list, no wildcards). On 2026-11-25 it allowed `http://localhost:8000` and `http://localhost:3000`, but not `127.0.0.1` or other ports. To use another origin (for example port 4173), add it to that value in the Render environment (see [CORS and CSRF](backend-guide.md#cors-and-csrf) in the backend guide).

The backend is hosted on Render and may take some time to answer after a period of inactivity.

## Tests

- **Tool:** Playwright, in the installed Google Chrome (`channel: "chrome"`).
- **Site:** served by `python3 -m http.server 4173`, started by Playwright.
- **Backend:** mocked in `tests/fixtures/api-mock.js`; no test calls the real API.
- **Console:** a test fails if the page logs a console error that the test does not allow.

### Run the tests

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

> [!TIP]
> For a quick run during normal work, use the desktop project only: `npx playwright test --project=desktop` (add a file or `-g "<ID>"` to narrow it). Run `npm test` (all device projects) before a merge or a release, or when you change the phone or touch layout.

Without Chrome installed, run `npx playwright install chromium` and remove `channel: "chrome"` from `playwright.config.js`.

### Device projects

Defined in `playwright.config.js`. Touch projects set `isMobile` and `hasTouch`, so `(pointer: coarse)` matches.

| Project | Viewport | Input |
|---|---|---|
| `desktop` | 1440 × 900 | mouse |
| `laptop-small` | 1280 × 720 | mouse |
| `tablet-upright` | 820 × 1180 | touch |
| `tablet-sideways` | 1180 × 820 | touch |
| `phone-upright` | 390 × 844 | touch |
| `phone-sideways` | 844 × 390 | touch |
| `phone-small` | 360 × 740 | touch |

### Test IDs

All test cases, their IDs and their distribution by area are in the **[QA test sheet](https://docs.google.com/spreadsheets/d/17xnQup7gsOsoluVhMijDmwWVlwVXzf3LLOS9eC-zY18/edit?gid=1495010412#gid=1495010412)**. Every test name starts with its ID from the sheet.

| Prefix | Spec | Area |
|---|---|---|
| `AUTH-xx` | `auth.spec.js`, `password-reset.spec.js` (AUTH-14 to AUTH-33) | sign-in, registration, email verification; Forgot password and Set a new password |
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

`smoke-setup.spec.js` holds one unnumbered smoke test.

### Sign-in and password reset tests

<details>
<summary>Password reset: AUTH-14 to AUTH-33 (<code>tests/e2e/password-reset.spec.js</code>)</summary>

| ID | Checks |
|---|---|
| AUTH-14 | The **Forgot password?** link and the Reset your password screen |
| AUTH-15 | Email on: send a reset link |
| AUTH-16, AUTH-22 to AUTH-25 | Email off: send a request, approved, rejected or expired, cancel, a failing check, a request older than 7 days |
| AUTH-17 | Errors: empty email, `429`, no network |
| AUTH-18 | The reset link and the address bar |
| AUTH-19 | An expired or used link |
| AUTH-20 | Passwords do not match, weak password |
| AUTH-21 | Phone layout with the on-screen keyboard (phone only) |
| AUTH-26 | Unknown email shows "There is no account with this email." and saves nothing (email on and off) |
| AUTH-27 | **Cancel this request** tells the server, also when the server cannot be reached |
| AUTH-28 | A new request right after Cancel |
| AUTH-29 | Email off: hint and button text |
| AUTH-30 | Approved request: reset token expired, request still approved |
| AUTH-31 | Approved request: reset token expired, request now expired, rejected, cancelled or used |
| AUTH-32 | The local-test link no longer exists |
| AUTH-33 | Neutral sign-in note: "You have a password reset request. Check it" |

</details>

<details>
<summary>Email verification resend: AUTH-34 to AUTH-43 (<code>tests/e2e/auth.spec.js</code>)</summary>

| ID | Checks |
|---|---|
| AUTH-34 | **Send the email again** on Check your inbox |
| AUTH-35 | The same, when the server cannot send the email |
| AUTH-36 | A new link from an expired verification link |
| AUTH-37 | An email with no account |
| AUTH-38 | Verification turned off |
| AUTH-39 | Too many requests (`429`) |
| AUTH-40 | The server cannot be reached |
| AUTH-41 | **Send a new verification link** from the sign-in error |
| AUTH-42 | Other sign-in errors show no new-link button |
| AUTH-43 | Registration when the verification email could not be sent (`email_sent: false`) |

</details>

### Default backend mocks for sign-in

`api-mock.js` gives these answers unless a test overrides them with `apiOverrides`. An email that starts with `nobody` (for example `nobody@example.com`) is treated as "no account". The mock exports `NO_ACCOUNT` (the 404 body) for tests that need it.

| Endpoint | Default answer | Other answers |
|---|---|---|
| `GET /api/password-reset/` | `{ email_enabled: true }` (email on) | Email-off tests override it |
| `POST /api/password-reset/` | `200` "We sent a link to <email>. The link works for 1 hour." | `400` empty email; `404 no_account` for `nobody…` |
| `POST /api/password-reset/status/` | `{ status: "pending" }` | |
| `POST /api/password-reset/cancel/` | `{ status: "cancelled" }` | `400` without a `request_code` |
| `POST /api/password-reset/confirm/` | success | |
| `POST /api/resend-verification/` | `200` "We sent a new verification link to <email>. The link works for 24 hours.", `verified: false` | `400` empty email; `404 no_account` for `nobody…` |

### Known flaky tests

| Test | Symptom | What to do |
|---|---|---|
| `READ-13 Messages (toasts)` (`readings.spec.js`) | Sometimes fails in a full run; passes when it runs alone (5 of 5 runs). It depends on how fast the toasts close. | Run it again alone: `npx playwright test --project=desktop -g "READ-13"`. Look for a fault only if it fails alone too. |

See [tests/README.md](../tests/README.md) for slow-motion and debug runs, and reports.

### Add a new test case

1. **Add the row to the sheet.** In the [QA test sheet](https://docs.google.com/spreadsheets/d/17xnQup7gsOsoluVhMijDmwWVlwVXzf3LLOS9eC-zY18/edit?gid=1495010412#gid=1495010412), add a row with the next free ID of the area (for example `SIM-13` after `SIM-12`), a title, the steps and the expected result. To find the last ID in the code: `grep -ho '"SIM-[0-9]*' tests/e2e/*.js | sort -V | tail -1`.

2. **Pick the spec file** for the prefix from the table above. Name the test `"<ID> <title>"`, exactly as in the sheet, so `-g "<ID>"` finds it.

3. **Write the test.** Import `test` and `expect` from the fixture (not from `@playwright/test`), and the helpers you need. A test in the style of `sim.spec.js`:

   ```js
   // SIM: the route and its simulation (Simulate / Stop, Finish now, progress, Undo, Clear).
   import { test, expect } from "../fixtures/app.js";
   import { view, text, press, makeRoute, openDash } from "../helpers/dash.js";

   test.beforeEach(async ({ app }) => {
     await openDash(app);            // sample "maharashtra", setup screen -> dashboard
   });

   test("SIM-13 Undo twice after three waypoints", async ({ app, page }) => {
     await makeRoute(app, page, [0.3, 0.5, 0.7]);   // Route mode, three clicks on the sea
     await press(app, page, "btn-undo");            // opens the right card on phones
     await press(app, page, "btn-undo");
     await expect.poll(async () => (await view(page)).wps).toBe(1);
     await expect.poll(() => text(page, "ms-wps-n")).toBe("1");
     expect(app.unmockedCalls()).toEqual([]);       // no backend call without a mock
   });
   ```

   Options are set per file or per `test.describe` block with `test.use({...})`:

   | Option | Default | What it does |
   |---|---|---|
   | `theme` | `"light"` | `localStorage.mbesTheme` before the page loads. |
   | `signedIn` | `true` | Puts a fake refresh token in `sessionStorage`; `false` starts on the sign-in screen. |
   | `recentSets` | `[]` | Sets returned by `GET /api/surveys/recent/`. Wrap the list with `sets(list)` from `tests/helpers/setup.js`. |
   | `apiOverrides` | `{}` | `{ "/api/path/": handler }` replaces the mocked reply for that path (a key ending in `*` matches a prefix). |
   | `allowedConsole` | `[]` | Console or page errors that must not fail the test. |

   The `app` fixture gives you:

   | Helper | What it does |
   |---|---|
   | `app.open()` | Opens the setup screen. |
   | `app.openDashboard(sample)` | Opens the dashboard with a sample region. |
   | `app.seaPoint(frac)`, `app.clickSea(frac)` | Finds or clicks a sea point along the map. |
   | `app.tap(locator)` | Click on mouse projects, tap on touch projects. |
   | `app.openPanel(id)` | Opens a side card, or the phone sheet tab. |
   | `app.messages()` | Toast texts so far; use with `expect.poll`. |
   | `app.unmockedCalls()`, `app.api.calls` | Backend calls without a mock, and all backend calls. |
   | `app.isTouch`, `app.isPhone`, `app.isLandscape` | The device type of the project. |

   Dashboard helpers are in `tests/helpers/dash.js`, sign-in and setup helpers in `tests/helpers/setup.js`.

   To skip a test on some devices, follow `ui.spec.js` and `mobile.spec.js`: `test.skip(info.project.name !== "desktop", "reason")` inside the test (`async ({ app, page }, info) => …`).

> [!WARNING]
> **Pass at most one entry in an array option.** Playwright reads an array option whose second item is an object as a `[value, options]` fixture tuple. A `RegExp` is an object, so `allowedConsole: [/a/, /b/]` silently becomes "allow `/a/`" with `/b/` taken as fixture options. Combine the patterns into one: `allowedConsole: [/status of [45]\d\d|net::ERR_/]`. For `recentSets`, use `sets(list)`, which wraps the list as `[list, {}]`.

4. **Mock a backend reply or a network failure.**
   - A different reply: use `apiOverrides` with the `json(status, body)` helper from `tests/helpers/setup.js`. Chrome logs failed requests (4xx, 5xx) as console errors, so allow them:

     ```js
     import { json } from "../helpers/setup.js";

     test.describe("wrong password", () => {
       test.use({
         signedIn: false,
         allowedConsole: [/status of 4\d\d/],
         apiOverrides: { "/api/login/": () => json(400, { non_field_errors: ["Invalid credentials"] }) },
       });
       test("AUTH-02 Sign in with a wrong password", async ({ app, page }) => { /* … */ });
     });
     ```
   - No answer at all (server down, no network): route the request to `abort()` inside the test, before the page sends it:

     ```js
     test.use({ allowedConsole: [/status of [45]\d\d|net::ERR_/] });

     test("AUTH-11 Sign in when the server cannot be reached", async ({ app, page }) => {
       await page.route("**/api/login/", (route) => route.abort("internetdisconnected"));
       // open the sign-in screen, submit, then expect "Could not connect to the server"
     });
     ```
   - Uploads and downloads of grids go to object storage, not to the API: use `serveS3(page, opts)` from `tests/helpers/setup.js` (see `recent.spec.js`).

5. **Run it** on the desktop project while you work. Before a merge, do a full run: the new test on all devices, then the whole suite:

   ```bash
   npx playwright test -g "SIM-13" --project=desktop   # quick run, normal work
   npx playwright test -g "SIM-13"                     # all device projects
   npm test                                            # full run
   ```

   Run a touch project too (for example `--project=phone-upright`) while you work: the phone layout moves controls into the bottom sheet.

6. **Debug a failing test.**

   | Want | Command |
   |---|---|
   | See the browser | `npx playwright test -g "SIM-13" --project=desktop --headed` |
   | Watch in slow motion (ms per action) | `SLOWMO=500 npx playwright test -g "SIM-13" --project=desktop --headed --workers=1` |
   | Step one action at a time | `npx playwright test -g "SIM-13" --project=desktop --debug` |
   | Time-travel through the steps | `npm run test:ui` |
   | Trace of a run | `npx playwright test -g "SIM-13" --trace on`, then `npx playwright show-report` and open **Trace** |

   Traces and screenshots of failed tests are kept anyway (`trace: "retain-on-failure"`) in `test-results/`. In headed, debug and UI runs the test name is shown in a strip at the top of the page (`SHOWTEST=1` or `SHOWTEST=0` forces it on or off). More in [tests/README.md](../tests/README.md).

7. **Screenshot baselines.** `UI-04` in `ui.spec.js` compares screens with pictures in `tests/e2e/ui.spec.js-snapshots/` (desktop project only, `<name>-desktop-linux.png`). After an intended visual change, re-record them with `npm run test:update` (or `npx playwright test tests/e2e/ui.spec.js --project=desktop --update-snapshots`), look at the new PNGs, and commit them with the change.

> [!CAUTION]
> `npm run test:update` re-records **every** baseline and accepts whatever the page shows. Run it only after you have checked that the difference is intended, and review the PNGs in the diff before you commit.

8. **Update the sheet:** set the row's status and, if the steps changed while you wrote the test, its steps and expected result.

### Add a new test area

1. Choose a new prefix (capitals, not in the table above), for example `PLACE-xx`.
2. Add the area and its first rows to the [QA test sheet](https://docs.google.com/spreadsheets/d/17xnQup7gsOsoluVhMijDmwWVlwVXzf3LLOS9eC-zY18/edit?gid=1495010412#gid=1495010412), starting at `-01`.
3. Create `tests/e2e/<area>.spec.js`. Start it with a one-line comment that names the prefix and the area, as the other specs do, and import from `../fixtures/app.js`. Playwright picks up every `*.spec.js` in `tests/e2e/`; no configuration change is needed.
4. Add the prefix, the spec file and the area to the prefix table in this section, and to the `tests/e2e/*.spec.js` row of the [test suite](#test-suite) map.

### When the backend API changes

The tests never reach the real backend: `tests/fixtures/api-mock.js` answers every call that `js/auth.js` and `js/app.js` make. Anything else gets a 404 and is recorded, so `app.unmockedCalls()` shows it.

- **New endpoint** used by the frontend: add a `[method, pathRegExp, handler]` entry to `handlers` in `mockApi()` with a realistic reply.
- **Changed reply** (new field, renamed field, new status code): update the handler, and `USER` if `/api/me/` changed.
- **New base URL:** change `API_BASE` at the top of `api-mock.js` together with the two constants in the app (see [Change the backend URL](#change-the-backend-url)).
- Then run `npm test` and check that no test reports unmocked calls.

## Documentation media

The screenshots in `docs/images/`, the video tutorials in `docs/videos/`, the README animation and the setup background in `assets/bg/` are generated by the scripts in `tools/`. See [tools/README.md](../tools/README.md) for how to regenerate them.

## Deployment

Where each part of the system runs, and how it is updated:

| Component | Where | How it deploys | URL |
|---|---|---|---|
| Frontend (this repository) | Vercel | Git push to the production branch. Static files from the repository root, no build command, no `vercel.json`; `.vercelignore` decides what is published. | <https://coastlinesimulator.vercel.app/> |
| Backend API | Render | From the [backend repository](https://github.com/yusuf00hasan/Coast_Line_Simulator_backend); `build.sh` installs, collects static files, migrates and applies the bucket CORS policy on every deploy. See the [backend guide](backend-guide.md#deployment). | <https://coast-line-simulator-backend.onrender.com> |
| Database | Neon (PostgreSQL) | Managed by Neon; the schema changes with the backend's Django migrations on each backend deploy. | (private) |
| Object storage for user grids | Neon object storage (S3-compatible, `us-east-2`) | Managed outside both repositories; the backend applies its CORS policy on each deploy (`setup_s3_cors`). | (private, presigned URLs) |
| Uptime | UptimeRobot (free plan) | Configured in UptimeRobot. See [Backend uptime](#backend-uptime). | |

`.vercelignore` decides what is published. Published: `index.html`, `favicon.ico`, `css/`, `js/`, `assets/` and `samples/`. Excluded:

- repository configuration: `.github/`, `.gitignore`, `.vercelignore`, `.claude/`
- documentation: `*.md`, `docs/`
- local tools and helpers: `tools/`, `dev/`, `_preview*.html`
- full-size originals: `source-assets/`
- test tooling: `tests/`, `playwright.config.js`, `package.json`, `package-lock.json`, `node_modules/`, `playwright-report/`, `test-results/`

Because `dev/` is excluded, `?tune` has no effect on the deployed site.

### Redeploying the frontend: checklist

1. **Branch.** Vercel deploys the production branch on every push; other branches get preview deployments. The Vercel project is `coast_line_simulator`, and its production branch is `main`.
2. **Run the tests** on the branch you merge (`npm test`) before you push to the production branch.
3. **`.vercelignore`.** Tests, docs, tools, `dev/` and originals must stay out. When you add a top-level file or folder, decide whether the browser needs it; if not, add it to `.vercelignore`.
4. **`index.html` stays at the repository root**, with `favicon.ico` beside it. There is no build step that could move or rename files: what is in git is what is served, so relative paths (`css/…`, `js/…`, `assets/…`, `samples/…`) must work from the root.
5. **Caching.** There are no cache-busting query strings on the CSS and JS links in `index.html`. Vercel serves the files with `cache-control: public, max-age=0, must-revalidate` and refreshes its CDN on each deployment, so browsers ask for new files on the next page load. A tab that stays open keeps running the old code until it is reloaded; if a user still sees old behaviour, ask for a hard reload (Ctrl+Shift+R, or Cmd+Shift+R on macOS). If you ever add long-lived caching headers, add a version query to every `<link>` and `<script>` (for example `js/app.js?v=2`) and raise it with each release.
6. **Backend URL.** `API_BASE` in `js/auth.js` and `API_BASE_SURVEYS` in `js/app.js` must point to the production backend, and to the same one. See [Change the backend URL](#change-the-backend-url).
7. **CORS.** The backend must allow the Vercel origin in `CORS_ALLOWED_ORIGINS` (exact origins, no wildcards). `https://coastlinesimulator.vercel.app` is allowed; preview deployment domains (`*.vercel.app`) are **not**, so sign-in fails on a preview unless you add its exact URL. A new custom domain must be added there too, and to `FRONTEND_URL` if verification emails should link to it.
8. **Sample files.** The three regions are about 12 MB together and are downloaded on demand by every user who picks one. Keep new sample grids small (a few MB), and update `samples/manifest.json` with them.
9. **Check the live site** after the deployment finishes: sign in, open a sample region, place a route and run a simulation, switch the theme, and look at one phone-sized window. Open the browser console and check for errors.
10. **Roll back** if something is wrong: in the Vercel dashboard, open **Deployments**, pick the last good production deployment and use **Promote to Production** (instant rollback), then fix the problem in git.

> [!NOTE]
> **Backend redeploys** (environment variables, migrations, the S3 CORS policy, Render settings) have their own checklist in the [backend guide](backend-guide.md#redeploying-checklist). Two backend settings show up in the frontend: a new `SECRET_KEY` signs every user out, and a higher `TERMS_VERSION` makes every user accept the data-usage terms again. A change to the API contract needs both: deploy the backend first, then the frontend that uses it, and update `tests/fixtures/api-mock.js` ([When the backend API changes](#when-the-backend-api-changes)).

### Backend uptime

The backend runs on Render, which puts an idle service to sleep. An **UptimeRobot** monitor (free plan) calls the backend at a regular interval, so it stays awake and the first sign-in is fast. The monitor is set up in UptimeRobot, not in this repository.

| Setting | Value |
|---|---|
| Monitored URL | <https://coast-line-simulator-backend.onrender.com/api/health/> |
| Friendly name | `coast-line-simulator-backend.onrender.com` |
| Interval | 5 minutes |
| Account owner | Yusuf Hasan |

`/api/health/` answers `{"status":"ok"}` without touching the database, so it keeps Render awake but not the Neon database. If the backend URL changes, change the monitor too.

The old GitHub Actions job `.github/workflows/keep_alive.yml` is not in use.

The backend itself (code, hosting configuration, object storage) is in the [backend repository](https://github.com/yusuf00hasan/Coast_Line_Simulator_backend). See the [backend guide](backend-guide.md).
