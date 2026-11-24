import { defineConfig } from "@playwright/test";

const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}`;

/* Touch projects: isMobile + hasTouch make Chromium report (pointer: coarse). */
const touch = (width, height) => ({
  viewport: { width, height },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
});

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  /* slow motion makes every test longer, so allow more time while it is on */
  timeout: process.env.SLOWMO ? 600_000 : 60_000,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE,
    channel: "chrome",
    colorScheme: "light",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    /* Slow motion for watching a run: SLOWMO=500 npx playwright test --headed
       waits 500 ms after every click, key press and other browser action. */
    launchOptions: { slowMo: Number(process.env.SLOWMO || 0) },
  },
  webServer: {
    command: `python3 -m http.server ${PORT} --bind 127.0.0.1`,
    url: BASE + "/index.html",
    reuseExistingServer: true,
    stdout: "ignore",
    stderr: "ignore",
    timeout: 30_000,
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "laptop-small", use: { viewport: { width: 1280, height: 720 } } },
    { name: "tablet-upright", use: touch(820, 1180) },
    { name: "tablet-sideways", use: touch(1180, 820) },
    { name: "phone-upright", use: touch(390, 844) },
    { name: "phone-sideways", use: touch(844, 390) },
    { name: "phone-small", use: touch(360, 740) },
  ],
});
