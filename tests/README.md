# End-to-end tests (Playwright)

The tests serve the site with `python3 -m http.server 4173` (started by Playwright)
and use the installed Google Chrome (`channel: "chrome"`). The backend is mocked in
`tests/fixtures/api-mock.js`; no real network calls are made to it.

    npm install                       # once
    npx playwright test --project=desktop              # quick run: desktop only (use this while you work)
    npm test                          # full run: all specs, all 7 device projects (before a merge)
    npx playwright test --project=phone-upright        # one other device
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

## Test cases

All test cases are listed in the **[QA test sheet](https://docs.google.com/spreadsheets/d/17xnQup7gsOsoluVhMijDmwWVlwVXzf3LLOS9eC-zY18/edit?gid=1495010412#gid=1495010412)**: every test ID, what it checks, and how the tests are distributed across the areas of the app. Start there to see what is covered.

The sign-in, registration and verification tests are in `auth.spec.js` (AUTH-01 to AUTH-13); the password reset tests are in `password-reset.spec.js` (AUTH-14 to AUTH-33). See the [developer guide](../docs/developer-guide.md#tests) for the full prefix table.

Each Playwright test is named after its row in the sheet, for example `test("AUTH-02 Sign in with a wrong password", ...)`, so `npx playwright test -g "AUTH-02"` runs exactly that case.

To add a test case:

1. Add a row to the [QA test sheet](https://docs.google.com/spreadsheets/d/17xnQup7gsOsoluVhMijDmwWVlwVXzf3LLOS9eC-zY18/edit?gid=1495010412#gid=1495010412) with the next free ID for its area (for example `SIM-13`), a title, the steps and the expected result.
2. Add the test to the spec file for that area (see the prefix table in the [developer guide](../docs/developer-guide.md#tests)). Name it `"<ID> <title>"`, the same as the sheet.
3. Import `{ test, expect }` from `tests/fixtures/app.js` and use the `app` fixture (see "Writing tests" above). Mock any new backend reply with `apiOverrides`.
4. Run it on desktop while you work: `npx playwright test -g "<ID>" --project=desktop`. Before a merge, run it on all devices (`npx playwright test -g "<ID>"`), then `npm test`.
5. Update the row's status in the sheet.

## Ways to slow down and follow a test run

### 1. Slow motion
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

**Which one to use:** use **UI mode** (3) to understand what a test does. Use **slow motion** (1) to watch a run from start to end.
