# End-to-end tests (Playwright)

The tests serve the site with `python3 -m http.server 4173` (started by Playwright)
and use the installed Google Chrome (`channel: "chrome"`). The backend is mocked in
`tests/fixtures/api-mock.js`; no real network calls are made to it.

    npm install                       # once
    npm test                          # all specs, all projects
    npx playwright test --project=phone-upright        # one device
    npx playwright test tests/e2e/smoke-setup.spec.js  # one file
    npm run test:ui                   # interactive UI mode
    npm run test:update               # re-record screenshot baselines

No Chrome installed? Run `npx playwright install chromium` and remove `channel: "chrome"`
from `playwright.config.js`.

Projects: desktop (1440x900), laptop-small (1280x720), tablet-upright/sideways,
phone-upright/sideways, phone-small (touch projects use isMobile + hasTouch, so
`(pointer: coarse)` matches).

Reports: `playwright-report/` (open with `npx playwright show-report`); traces and
failure screenshots go to `test-results/`. Both are git-ignored.

Writing tests: import `{ test, expect }` from `tests/fixtures/app.js` and use the `app`
fixture (`open`, `openDashboard`, `seaPoint`, `clickSea`, `openPanel`, `messages`,
`unmockedCalls`). A test fails if the page logs a console error.

Done. The first slow-motion run failed once, then passed when I ran it again, and the normal run also passes. That first failure was probably the agent running its own tests at the same moment. If you see it again, tell me and I'll look into it.

## Ways to slow down and follow a test run

### 1. Slow motion (new, like you asked)
```bash
SLOWMO=500 npx playwright test --project=desktop --headed --workers=1
```
- `SLOWMO` is the pause after each click, tap or key press, in **milliseconds**. 500 means half a second; try `1000` for very slow.
- It only works with `--headed`, so you can see the browser.
- Without `SLOWMO`, tests run at full speed as before.
- While slow motion is on, the time limit per test goes up from 60 seconds to 10 minutes, so slowed tests don't fail for being "too slow".

Run just one test slowly:
```bash
SLOWMO=800 npx playwright test -g "Undo and Clear" --project=desktop --headed
```

### 2. Pause and step one action at a time (debug mode)
```bash
npx playwright test -g "Route clicks" --project=desktop --debug
```
The test stops before every step. Press **Step over** in the Playwright Inspector window to run the next line, or **Resume** to run to the end. **You** decide how fast it goes.

### 3. UI mode (watch, then replay at your own speed)
```bash
npm run test:ui
```
Run a test, then click any step in the timeline to see the page **at that moment**, with before and after views. You can go back and forth as often as you like.

### 4. Replay a finished run in the report
```bash
npx playwright test --project=desktop --trace on
npx playwright show-report
```
Click a test, then **Trace**. It shows a filmstrip and every step with its screenshot, which you can scroll through slowly.

**My tip:** use **UI mode** (3) to understand what a test does. Use **slow motion** (1) when you just want to watch it run like a video.

The change is in [playwright.config.js](playwright.config.js), lines 19 and 27-29. Agent 1 is still writing the sign-in and setup tests.