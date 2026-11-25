/* Playwright config for the README screenshots (docs/images/*.png).
   Not part of `npm test`: run it on purpose with
     npx playwright test --config tools/docs-screenshots.config.js
   Same local server as playwright.config.js; backend mocked by tests/fixtures. */
import { defineConfig } from "@playwright/test";

const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: "docs-screenshots.spec.js",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: [["list"]],
  outputDir: "../test-results/docs-screenshots",
  use: {
    baseURL: BASE,
    channel: "chrome",
    colorScheme: "light",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `python3 -m http.server ${PORT} --bind 127.0.0.1`,
    cwd: "..",
    url: BASE + "/index.html",
    reuseExistingServer: true,
    stdout: "ignore",
    stderr: "ignore",
    timeout: 30_000,
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
    { name: "phone", use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
  ],
});
