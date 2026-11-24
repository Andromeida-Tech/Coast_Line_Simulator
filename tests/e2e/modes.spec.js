// MODE: what a click on the map does in View, Route and Zone.
import { test, expect } from "../fixtures/app.js";
import {
  view, text, press, freeMap, chooseMode, placeRoute, mapPoints, showWhole, clickAt,
  zoneCorners, countColour, frames,
} from "../helpers/dash.js";

test.beforeEach(async ({ app }) => {
  await app.openDashboard("maharashtra");
});

test("MODE-01 View is the default", async ({ app, page }) => {
  await expect(page.locator("#btn-mode-view")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#btn-mode-wp")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#btn-mode-zone")).toHaveAttribute("aria-pressed", "false");
  expect((await view(page)).mode).toBe("view");
});

test("MODE-02 View click reads a spot only", async ({ app, page }) => {
  await freeMap(app, page);
  const seabed0 = await text(page, "st-seabed");
  const p = await app.clickSea(0.5);
  await expect.poll(() => text(page, "st-mode")).toMatch(/pin|crosshair/);
  await expect.poll(() => text(page, "st-seabed")).toMatch(/\d+ m/);
  expect(seabed0).not.toBe(await text(page, "st-seabed"));
  /* a white ring marks the spot */
  await frames(page, 2);
  expect(await countColour(page, "cv-ui", [255, 255, 255], { tol: 20, around: p, r: 10 })).toBeGreaterThan(8);
  const v = await view(page);
  expect(v.wps).toBe(0);
  expect(v.zone).toBe(0);
  expect(v.mode).toBe("view");
});

test("MODE-03 View hint message", async ({ app, page }) => {
  await freeMap(app, page);
  await app.clickSea(0.5);
  await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(/View only reads the map.*choose Route/));
  await expect(page.locator("#toasts .toast-tx", { hasText: "View only reads the map" })).toBeVisible();
});

test("MODE-04 Route click adds waypoints", async ({ app, page }) => {
  await chooseMode(app, page, "btn-mode-wp");
  expect(await countColour(page, "cv-ui", [245, 197, 66], { tol: 30 })).toBe(0);
  await placeRoute(app, page, [0.3, 0.5, 0.7]);
  await expect.poll(() => text(page, "ms-wps-n")).toBe("3");
  /* the route is drawn (yellow dashes and waypoint dots) */
  await frames(page, 2);
  expect(await countColour(page, "cv-ui", [245, 197, 66], { tol: 30 })).toBeGreaterThan(50);
  await app.openPanel("mission");
  await expect(page.locator("#ms-wps-n")).toHaveText("3");
});

test("MODE-05 Route click on land", async ({ app, page }) => {
  await chooseMode(app, page, "btn-mode-wp");
  await freeMap(app, page);
  let land = await mapPoints(page, "land");
  if (!land.length) { await showWhole(app, page); land = await mapPoints(page, "land"); }
  expect(land.length, "land on screen").toBeGreaterThan(0);
  await clickAt(app, page, land[Math.floor(land.length / 2)]);
  await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(/That point is on land/));
  expect((await view(page)).wps).toBe(0);
});

test("MODE-06 Route click outside the grid", async ({ app, page }) => {
  await chooseMode(app, page, "btn-mode-wp");
  await showWhole(app, page);
  await freeMap(app, page);
  const out = await mapPoints(page, "outside");
  expect(out.length, "off-grid area on screen").toBeGreaterThan(0);
  await clickAt(app, page, out[Math.floor(out.length / 2)]);
  await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(/That point is outside the grid/));
  expect((await view(page)).wps).toBe(0);
});

test("MODE-07 Zone click adds corners", async ({ app, page }) => {
  await chooseMode(app, page, "btn-mode-zone");
  await press(app, page, "btn-zin");
  await press(app, page, "btn-zin");
  await freeMap(app, page);
  const corners = await zoneCorners(app, page);
  for (let i = 0; i < corners.length; i++) {
    await clickAt(app, page, corners[i]);
    await expect.poll(async () => (await view(page)).zone).toBe(i + 1);
  }
  const v = await view(page);
  expect(v.zoneClosed).toBe(false);
  expect(v.wps).toBe(0);
  /* corners and the outline in the zone colour */
  await page.mouse.move(5, 5);
  await frames(page, 2);
  expect(await countColour(page, "cv-ui", [0, 212, 170], { tol: 40 })).toBeGreaterThan(60);
  for (const c of corners.slice(1)) expect(await countColour(page, "cv-ui", [0, 212, 170], { tol: 40, around: c, r: 6 })).toBeGreaterThan(3);
  await expect(page.locator("#ms-hint")).toContainText("4 corners placed");
});

test("MODE-08 Cursor shape per mode", async ({ app, page }) => {
  test.skip(app.isTouch, "no cursor on touch screens");
  const p = await app.seaPoint(0.5);
  await page.mouse.move(p.x, p.y);
  const cursor = () => page.locator("#cv-ui").evaluate((e) => getComputedStyle(e).cursor);
  expect(await cursor()).toBe("grab");
  await chooseMode(app, page, "btn-mode-wp");
  await page.mouse.move(p.x, p.y);
  expect(await cursor()).toBe("crosshair");
  await chooseMode(app, page, "btn-mode-zone");
  await page.mouse.move(p.x, p.y);
  expect(await cursor()).toBe("crosshair");
  await chooseMode(app, page, "btn-mode-view");
  expect(await cursor()).toBe("grab");
});

test("MODE-09 Help text per mode", async ({ app, page }) => {
  const help = () => page.locator("#panel-help").evaluate((e) => e.textContent);
  const expectFor = {
    "btn-mode-view": /read a spot/,
    "btn-mode-wp": /add waypoints/,
    "btn-mode-zone": /corners of the survey zone/,
  };
  for (const id of ["btn-mode-wp", "btn-mode-zone", "btn-mode-view"]) {
    await chooseMode(app, page, id);
    const t = await help();
    expect(t).toMatch(expectFor[id]);
    if (app.isTouch) { expect(t).toMatch(/^Tap/); }
    else { expect(t).toMatch(/^Click/); expect(t).not.toMatch(/\b[Tt]ap\b|pinch/); }
  }
  /* the help opens from the (i) on Survey controls */
  const info = page.locator("#panel h2 .info");
  await app.tap(info);
  await expect(page.locator("#info-pop")).toContainText("read a spot");
  await expect(page.locator("#info-pop")).toBeVisible();
});
