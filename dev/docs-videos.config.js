/* Playwright config for the video tutorials (docs/videos/*.mp4 and *.gif).
   Not part of `npm test`: run it on purpose with
     bash dev/docs-videos.sh
   (runs this spec, then converts the recordings with ffmpeg).
   Same local server as playwright.config.js; backend mocked by tests/fixtures. */
import { defineConfig } from "@playwright/test";

const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: "docs-videos.spec.js",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  reporter: [["list"]],
  outputDir: "../test-results/docs-videos",
  use: {
    baseURL: BASE,
    channel: "chrome",
    colorScheme: "light",
    trace: "off",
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
    {
      name: "desktop",
      grepInvert: /v6-phone/,
      use: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, video: { mode: "on", size: { width: 1280, height: 800 } } },
    },
    {
      name: "phone",
      grep: /v6-phone/,
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, video: { mode: "on", size: { width: 390, height: 844 } } },
    },
  ],
});
