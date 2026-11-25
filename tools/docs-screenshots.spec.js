/* README screenshots -> docs/images/NN-name.png
   Run: npx playwright test --config tools/docs-screenshots.config.js
   Uses the test fixture (mocked backend, light theme). Not part of `npm test`. */
import path from "node:path";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test, expect } from "../tests/fixtures/app.js";
import { view, press, setInput, chooseMode, freeMap, frames, simBtn, openDash, mapPoints, clickAt } from "../tests/helpers/dash.js";
import { pickSample, goSonar, SAMPLES, SAMPLE_FILES } from "../tests/helpers/setup.js";

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "docs", "images");
/* Maharashtra: its wide shallow shelf is inside the sonar's range, so the map
   shows depth colours instead of the "out of range" shading of deep water. */
const SAMPLE = "maharashtra";

/* Hide toasts and the caret, wait for paint, then save. */
/* Screens that the user guide shows as a video instead (tools/docs-videos.*):
   the flow still runs, so the later shots are right, but no file is saved. */
const IN_VIDEO = new Set(["02-region-select.png", "05-manual-waypoints.png", "06-survey-zone.png",
  "08-readings.png", "09-mobile.png", "10-create-account.png"]);

async function shot(page, name) {
  if (IN_VIDEO.has(name)) return;
  await page.addStyleTag({ content: "#toasts{visibility:hidden !important} *{caret-color:transparent !important}" });
  await page.mouse.move(0, 0).catch(() => {});
  await page.waitForTimeout(600);   // let panel/sheet transitions finish
  await frames(page, 3);
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, animations: "disabled" });
  shrink(file);
}

/* Files over 400 KB (the setup screens' wireframe background) are re-saved
   with a 256-colour palette when python3 + Pillow are installed; otherwise
   they are kept as they are. */
function shrink(file) {
  if (fs.statSync(file).size < 400_000) return;
  spawnSync("python3", ["-I", "-c",
    "import sys\nfrom PIL import Image\nf=sys.argv[1]\n" +
    "Image.open(f).convert('RGB').quantize(colors=256,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).save(f,optimize=True)",
    file], { stdio: "ignore" });
}

/* Zoom the map (mouse wheel) onto shallow water, where the sonar reaches the
   seabed, until shallow sea fills a fair part of the view. */
async function zoomShallow(page, { min = 15, max = 35, want = 200, steps = 6 } = {}) {
  for (let k = 0; k < 12; k++) {
    const pts = (await mapPoints(page, "sea", 48)).filter((p) => p.depth >= min && p.depth <= max);
    if (k >= steps && pts.length >= want) return pts;
    if (!pts.length) throw new Error("no shallow sea on screen");
    /* the shallow point closest to the middle of the shallow points */
    const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length, cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const c = pts.reduce((b, p) => (Math.hypot(p.x - cx, p.y - cy) < Math.hypot(b.x - cx, b.y - cy) ? p : b));
    await page.mouse.move(c.x, c.y);
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(250);
  }
  return (await mapPoints(page, "sea", 48)).filter((p) => p.depth >= min && p.depth <= max);
}

/* Route mode, then click shallow sea points spread across the view. */
async function shallowRoute(app, page, n = 4) {
  const pts = await zoomShallow(page);
  await chooseMode(app, page, "btn-mode-wp");
  const vp = page.viewportSize();
  /* a compact box right of the controls card, so the route is a few km long */
  const usable = pts.filter((p) => p.x > 520 && p.x < 1100 && p.y > 150 && p.y < vp.height - 220);
  usable.sort((a, b) => a.x - b.x);
  for (let i = 0; i < n; i++) {
    const p = usable[Math.round((usable.length - 1) * (0.1 + 0.8 * i / (n - 1)))];
    await clickAt(app, page, p);
    await expect.poll(async () => (await view(page)).wps).toBe(i + 1);
  }
}

const desktopOnly = (info) => test.skip(info.project.name !== "desktop", "desktop shot");
const phoneOnly = (info) => test.skip(info.project.name !== "phone", "phone shot");

test.describe("sign-in", () => {
  test.use({ signedIn: false, allowedConsole: [/status of 4\d\d/] });
  test("01 sign-in", async ({ app, page }, info) => {
    desktopOnly(info);
    await page.goto("/");
    await expect(page.locator("#screen-login")).toBeVisible();
    await page.locator("#login-email").fill("surveyor@example.com");
    await shot(page, "01-sign-in.png");
  });
});

test.describe("create account", () => {
  test.use({ signedIn: false, allowedConsole: [/status of 4\d\d/] });
  test("10 and 11 create account, check inbox", async ({ app, page }, info) => {
    desktopOnly(info);
    await page.goto("/");
    await expect(page.locator("#screen-login")).toBeVisible();
    await page.locator("#go-register").click();
    await expect(page.locator("#screen-register")).toBeVisible();
    const fields = {
      "reg-first": "Asha", "reg-last": "Rao", "reg-org": "Western Coast Survey Team",
      "reg-country": "India", "reg-phone": "+91 22 5550 0142",
      "reg-email": "asha.rao@example.com", "reg-password": "Survey-2026!", "reg-password2": "Survey-2026!",
    };
    for (const [id, v] of Object.entries(fields)) await page.locator("#" + id).fill(v);
    await page.locator("#reg-password2").blur();
    await shot(page, "10-create-account.png");

    /* the mocked POST /api/register/ answers 201 */
    await page.locator("#register-btn").click();
    await expect(page.locator("#screen-verify")).toBeVisible();
    await expect(page.locator("#verify-info strong")).toHaveText("asha.rao@example.com");
    await shot(page, "11-check-inbox.png");
  });
});

test("02 region select", async ({ app, page }, info) => {
  desktopOnly(info);
  await app.open();
  await pickSample(app, page, SAMPLE);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "02-region-select.png");
});

test("03 sonar setup", async ({ app, page }, info) => {
  desktopOnly(info);
  await app.open();
  await pickSample(app, page, SAMPLE);
  await goSonar(app, page);
  await shot(page, "03-sonar-setup.png");
});

test("12 sonar editor", async ({ app, page }, info) => {
  desktopOnly(info);
  await app.open();
  await pickSample(app, page, SAMPLE);
  await goSonar(app, page);
  await app.tap(page.locator('.sonar-card[data-sonar="cerulean-240-16"] .sonar-edit'));
  await expect(page.locator("#sonar-grid")).toHaveClass(/\bediting\b/);
  await expect(page.locator("#sonar-editor")).toBeVisible();
  await expect(page.locator("#p-cross")).toBeVisible();
  /* no field focused, so its range hint is not shown (the editor focuses
     its first field once it has slid in) */
  await page.waitForTimeout(800);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await shot(page, "12-sonar-editor.png");
});

test("13 data terms", async ({ app, page }, info) => {
  desktopOnly(info);
  await app.open();
  /* the Maharashtra sample pair, chosen as the user's own upload */
  const f = SAMPLE_FILES.maharashtra;
  await page.locator("#in-files").setInputFiles([path.join(SAMPLES, f.elev), path.join(SAMPLES, f.tid)]);
  await expect(page.locator("#tile-upload")).toHaveClass(/\bhas-files\b/);
  await expect(page.locator("#tile-upload-name")).toHaveText("Elevation + TID");
  await app.tap(page.locator("#btn-open"));
  await expect(page.locator("#terms-modal")).toBeVisible();
  await expect(page.locator("#terms-version-label")).not.toHaveText("—");
  await shot(page, "13-data-terms.png");
});

test("04 to 08 dashboard", async ({ app, page }, info) => {
  desktopOnly(info);
  await openDash(app, SAMPLE);
  await shot(page, "04-dashboard.png");

  /* 05: a manual route */
  await setInput(app, page, "inp-depth", 8);
  await setInput(app, page, "inp-speed", 1);
  await setInput(app, page, "inp-simspeed", 1000);
  await shallowRoute(app, page, 4);
  await expect.poll(async () => (await view(page)).wps).toBe(4);
  await shot(page, "05-manual-waypoints.png");

  /* 07: simulation of that route, mid-run */
  await press(app, page, "btn-sim");
  await expect(simBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => parseInt(await page.locator("#sim-chip .sc-pct").textContent(), 10), { timeout: 60_000 }).toBeGreaterThanOrEqual(40);
  await shot(page, "07-simulation.png");
  await press(app, page, "btn-sim");
  await expect(simBtn(page)).toHaveAttribute("aria-pressed", "false");

  /* 08: readings panels (Readout + Side views) with the vehicle partway */
  await app.openPanel("readout");
  const sv = page.locator('.rail-btn[data-toggle="sv-panel"]');
  if ((await sv.getAttribute("aria-pressed")) !== "true") await app.tap(sv);
  await expect(page.locator("#sv-panel")).toBeVisible();
  await shot(page, "08-readings.png");
  await app.tap(page.locator("#sv-close"));
  await expect(page.locator("#sv-panel")).toBeHidden();

  /* 06: survey zone with a generated lawnmower pattern (3D view and Readout closed) */
  if (await page.locator("#btn-3d-close").isVisible()) await app.tap(page.locator("#btn-3d-close"));
  const ro = page.locator('.rail-btn[data-panel="readout"]');
  if ((await ro.getAttribute("aria-pressed")) === "true") await app.tap(ro);
  await press(app, page, "btn-clear");
  await expect.poll(async () => (await view(page)).wps).toBe(0);
  /* corners placed by hand in the free area right of the Mission planner cards */
  await chooseMode(app, page, "btn-mode-zone");
  for (let k = 0; k < 6; k++) await press(app, page, "btn-zin");
  const corners = [{ x: 820, y: 200 }, { x: 1280, y: 170 }, { x: 1320, y: 620 }, { x: 860, y: 650 }];
  for (const p of corners) {
    const q = await page.evaluate(({ x, y }) => window.mbesProbe(x, y), p);
    expect(q && q.inside && !q.land, "zone corner on sea").toBe(true);
    const before = (await view(page)).zone;
    await clickAt(app, page, p);
    await expect.poll(async () => (await view(page)).zone).toBe(before + 1);
  }
  await press(app, page, "btn-zone-close");
  await expect.poll(async () => (await view(page)).zoneClosed).toBe(true);
  await expect.poll(async () => (await view(page)).wps, { timeout: 30_000 }).toBeGreaterThan(0);
  /* only the Mission planner open */
  await app.openPanel("mission");
  const pc = page.locator('.rail-btn[data-panel="panel"]');
  if ((await pc.getAttribute("aria-pressed")) === "true") await app.tap(pc);
  await shot(page, "06-survey-zone.png");
});

test("09 phone", async ({ app, page }, info) => {
  phoneOnly(info);
  await openDash(app, SAMPLE);
  await setInput(app, page, "inp-depth", 8);
  await setInput(app, page, "inp-simspeed", 20);
  await chooseMode(app, page, "btn-mode-wp");
  await freeMap(app, page);
  for (let k = 0; k < 3; k++) await press(app, page, "btn-zin");
  await freeMap(app, page);
  /* three shelf points (20-45 m) in the upper part of the map, above the half-open sheet */
  const vp = page.viewportSize();
  const pts = (await mapPoints(page, "sea", 40)).filter((p) => p.depth >= 20 && p.depth <= 45
    && p.x > 40 && p.x < vp.width - 100 && p.y > 230 && p.y < vp.height * 0.45);
  expect(pts.length, "shelf points on screen").toBeGreaterThan(10);
  pts.sort((a, b) => a.y - b.y);
  const pick = [pts[Math.floor(pts.length * 0.1)], pts[Math.floor(pts.length * 0.5)], pts[Math.floor(pts.length * 0.9)]];
  for (let i = 0; i < pick.length; i++) {
    await clickAt(app, page, pick[i]);
    await expect.poll(async () => (await view(page)).wps).toBe(i + 1);
  }
  await page.evaluate(() => window.mbesSheet.open("panel", "half"));
  await expect(page.locator("#panel")).toBeVisible();
  await shot(page, "09-mobile.png");
});
