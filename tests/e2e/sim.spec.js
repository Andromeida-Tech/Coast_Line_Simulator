// SIM: the route and its simulation (Simulate / Stop, Finish now, progress, Undo, Clear).
import { test, expect } from "../fixtures/app.js";
import { view, text, press, freeMap, chooseMode, makeRoute, placeRoute, simBtn, setInput, canvasInfo, closedZone, openDash } from "../helpers/dash.js";

test.beforeEach(async ({ app }) => {
  await openDash(app);
});

const running = (page) => expect(simBtn(page)).toHaveAttribute("aria-pressed", "true");
const stopped = (page) => expect(simBtn(page)).toHaveAttribute("aria-pressed", "false");

/* A slow playback, so a run lasts long enough to watch and stop. */
async function slowRoute(app, page, fracs = [0.3, 0.5, 0.7]) {
  await setInput(app, page, "inp-simspeed", 20);
  await makeRoute(app, page, fracs);
}

test("SIM-01 Simulate and Stop", async ({ app, page }) => {
  await slowRoute(app, page);
  await expect.poll(() => text(page, "ms-wps-n")).toBe("3");
  await press(app, page, "btn-sim");
  await running(page);
  await expect(page.locator("#sim-label")).toHaveText("Stop");
  await page.waitForTimeout(400);
  await press(app, page, "btn-sim");
  await stopped(page);
  await expect(page.locator("#sim-label")).toHaveText("Simulate");
  await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(/^Simulation stopped at \d+%\. Press Simulate to start again\.$/));
});

test("SIM-02 Simulate again after Stop", async ({ app, page }) => {
  await slowRoute(app, page);
  await press(app, page, "btn-sim");
  await running(page);
  await press(app, page, "btn-sim");
  await stopped(page);
  await press(app, page, "btn-sim");
  await running(page);
  await press(app, page, "btn-sim");
  await stopped(page);
  expect(await app.messages()).not.toContainEqual(expect.stringMatching(/Place at least 2 waypoints/));
});

test("SIM-03 Simulate with nothing placed", async ({ app, page }) => {
  await press(app, page, "btn-sim");
  await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(/^No route yet\. Choose Route and click the sea/));
  await stopped(page);
  await expect(page.locator("#sim-chip")).toBeHidden();
});

test("SIM-04 Simulate with one waypoint", async ({ app, page }) => {
  await makeRoute(app, page, [0.5]);
  await press(app, page, "btn-sim");
  await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(/Add at least one more waypoint/));
  await stopped(page);
});

test("SIM-05 Simulation ends by itself", async ({ app, page }) => {
  /* fast: 10 m/s at 1000x, on a short route */
  await setInput(app, page, "inp-speed", 10);
  await setInput(app, page, "inp-simspeed", 1000);
  await makeRoute(app, page, [0.45, 0.5]);
  await press(app, page, "btn-sim");
  await running(page);
  await expect(simBtn(page)).toHaveAttribute("aria-pressed", "false", { timeout: 20_000 });
  await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(/^Simulation complete/));
  await expect(page.locator("#st-area-lab")).toHaveText("Swept area (so far)");
  /* a new run starts from the beginning */
  await setInput(app, page, "inp-simspeed", 20);
  await press(app, page, "btn-sim");
  await running(page);
  await expect(page.locator("#sim-chip .sc-pct")).toHaveText(/^\d%$|^1\d%$/);
  await press(app, page, "btn-sim");
  await stopped(page);
});

test("SIM-06 Finish now (instant)", async ({ app, page }) => {
  await makeRoute(app, page, [0.3, 0.5, 0.7]);
  const cov0 = await canvasInfo(page, "cv-cov");
  await press(app, page, "btn-inst");
  await stopped(page);
  /* the whole route is surveyed: swath strips painted, readings at the vehicle at the end */
  await expect.poll(async () => (await canvasInfo(page, "cv-cov")).painted).toBeGreaterThan(cov0.painted);
  await expect(page.locator("#st-area-lab")).toHaveText("Swept area (so far)");
  await expect.poll(() => text(page, "st-mode")).toBe("vehicle");
  const v = await page.evaluate(() => { const w = window.mbesView(); return w.lastWp; });
  const veh = await page.evaluate(() => document.getElementById("ro-coord").textContent);
  expect(v).not.toBeNull();
  expect(veh.length).toBeGreaterThan(0);

  /* the same from the chip while a run is going */
  await setInput(app, page, "inp-simspeed", 5);
  await press(app, page, "btn-sim");
  await running(page);
  await page.locator("#sim-chip").hover();
  await page.locator("#sim-chip-finish").click();
  await stopped(page);
  await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(/^Simulation complete/));
});

test("SIM-07 Progress bar, chip and button fill", async ({ app, page }) => {
  test.skip(app.isPhone, "phones have no progress bar or chip (SIM-08)");
  /* the default view covers a route of a few hundred km: run at about 0.8% a second */
  await setInput(app, page, "inp-speed", 2);
  await setInput(app, page, "inp-simspeed", 1000);
  await makeRoute(app, page, [0.3, 0.5, 0.7]);
  await expect(page.locator("#sim-edge")).toBeHidden();
  await expect(page.locator("#sim-chip")).toBeHidden();
  await press(app, page, "btn-sim");
  await running(page);
  await expect(page.locator("#sim-edge")).toBeVisible();
  await expect(page.locator("#sim-chip")).toBeVisible();
  await expect(simBtn(page)).toHaveClass(/\brunning\b/);
  const prog = () => page.evaluate(() => ({
    bar: parseFloat(document.querySelector("#sim-edge > i").style.width) || 0,
    chip: parseInt(document.querySelector("#sim-chip .sc-pct").textContent, 10),
    btn: parseFloat(document.getElementById("btn-sim").style.getPropertyValue("--p")) || 0,
  }));
  /* any progress is enough; a busy machine (all tests at once) runs the simulation slower */
  await expect.poll(async () => (await prog()).bar, { timeout: 20_000 }).toBeGreaterThan(0.1);
  const p = await prog();
  expect(p.chip).toBeGreaterThanOrEqual(0);
  expect(p.btn).toBeGreaterThan(0);
  expect(Math.abs(p.bar - p.btn * 100)).toBeLessThan(5);
  await expect(page.locator("#sim-chip .sc-left")).toHaveText(/left|finishing/);
  /* details show on hover */
  const more = page.locator("#sim-chip .sc-more");
  await page.mouse.move(5, 300);
  await expect(more).toBeHidden();
  await page.locator("#sim-chip").hover();
  await expect(more).toBeVisible();
  await expect(page.locator("#sim-chip .sc-dist")).toHaveText(/ of /);
  await expect(page.locator("#sim-chip .sc-time")).toContainText("Mission time");
  /* it keeps going up */
  await expect.poll(async () => (await prog()).bar, { timeout: 20_000 }).toBeGreaterThan(p.bar);
  await page.locator("#sim-chip-stop").click();
  await stopped(page);
  await expect(page.locator("#sim-edge")).toBeHidden();
  await expect(page.locator("#sim-chip")).toBeHidden();
  await expect(simBtn(page)).not.toHaveClass(/\brunning\b/);
});

test("SIM-09 Undo the last waypoint", async ({ app, page }) => {
  await makeRoute(app, page, [0.3, 0.5, 0.7]);
  await press(app, page, "btn-undo");
  await expect.poll(async () => (await view(page)).wps).toBe(2);
  await expect.poll(() => text(page, "ms-wps-n")).toBe("2");
});

test("SIM-10 Clear everything", async ({ app, page }) => {
  await makeRoute(app, page, [0.3, 0.5, 0.7]);
  await press(app, page, "btn-clear");
  await expect.poll(async () => (await view(page)).wps).toBe(0);
  const v = await view(page);
  expect(v.zone).toBe(0);
  expect(v.zoneClosed).toBe(false);
  expect(v.mode).toBe("view");
  await expect(page.locator("#btn-mode-view")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#st-track")).toHaveText("—");
});

test("SIM-11 A click in View during a simulation", async ({ app, page }) => {
  await slowRoute(app, page);
  await press(app, page, "btn-sim");
  await running(page);
  await chooseMode(app, page, "btn-mode-view");
  await running(page);
  await freeMap(app, page);
  await app.clickSea(0.2);
  await page.waitForTimeout(300);
  await running(page);
  expect((await view(page)).wps).toBe(3);
  /* the readout card follows the click; the top bar keeps the vehicle */
  await expect.poll(() => text(page, "st-mode")).toBe("vehicle");
  await press(app, page, "btn-sim");
  await stopped(page);
});

test("SIM-12 Route click after a closed zone", async ({ app, page }) => {
  const z = await closedZone(app, page);
  expect((await view(page)).zoneClosed).toBe(true);
  await chooseMode(app, page, "btn-mode-wp");
  await freeMap(app, page);
  await app.clickSea(0.5);
  await expect.poll(() => app.messages()).toContainEqual("New route started. The survey zone was cleared.");
  const v = await view(page);
  expect(v.zone).toBe(0);
  expect(v.zoneClosed).toBe(false);
  expect(v.wps).toBe(1);
  expect(z.corners.length).toBeGreaterThanOrEqual(3);
});
