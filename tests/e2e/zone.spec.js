// ZONE: the Mission planner's survey zone (close, pattern, options, corners, errors).
import { test, expect } from "../fixtures/app.js";
import {
  view, text, press, freeMap, chooseMode, placeRoute, simBtn, setInput, drawZone, closedZone,
  canvasInfo, metresPerPx, clickAt, openDash,
} from "../helpers/dash.js";

test.beforeEach(async ({ app }) => {
  await openDash(app);
});

const running = (page) => expect(simBtn(page)).toHaveAttribute("aria-pressed", "true");
const stopped = (page) => expect(simBtn(page)).toHaveAttribute("aria-pressed", "false");
const resText = (page) => page.locator("#ms-res").evaluate((e) => e.textContent);

/* A closed zone with a pattern, or skip (the zone landed where no pattern fits). */
async function patternZone(app, page) {
  const z = await closedZone(app, page);
  if (!z.ok) test.skip(true, "zone gave no pattern in this viewport: " + z.why);
  return z;
}

test("ZONE-01 Unclosed zone warns", async ({ app, page }) => {
  await drawZone(app, page);
  const v = await view(page);
  expect(v.zone).toBeGreaterThanOrEqual(3);
  expect(v.zoneClosed).toBe(false);
  await press(app, page, "btn-sim");
  await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(/^Close the zone first \(click the first corner or press Close zone\)\./));
  await stopped(page);
});

test("ZONE-02 Close the zone", async ({ app, page }) => {
  await drawZone(app, page);
  await press(app, page, "btn-zone-close");
  await expect.poll(async () => (await view(page)).zoneClosed).toBe(true);
  await expect(page.locator("#btn-zone-close")).toBeHidden();
  await expect.poll(async () => (await view(page)).wps > 0 || (await page.locator("#ms-res .ms-warn").count()) > 0).toBe(true);
  if ((await view(page)).wps === 0) test.skip(true, "zone gave no pattern: " + (await page.locator("#ms-res .ms-warn").first().textContent()));
  /* the summary shows numbers */
  await expect(page.locator("#ms-summary")).toBeVisible();
  const tiles = page.locator("#ms-res .ms-tile");
  await expect(tiles).toHaveCount(4);
  for (const k of ["Total time", "Sweeps", "Area per sweep", "Zone coverage"]) await expect(page.locator("#ms-res")).toContainText(k);
  await expect(page.locator("#ms-res .ms-tile .tv").first()).toHaveText(/\d/);
  await expect(page.locator("#ms-res .ms-tile", { hasText: "Zone coverage" }).locator(".tv")).toHaveText(/^\d+%$/);
  await expect(page.locator("#st-track")).toHaveText(/\d/);
});

test("ZONE-03 Closed zone runs", async ({ app, page }) => {
  await patternZone(app, page);
  /* fast (10 m/s at 1000x): each frame moves at most 0.1 s of playback, so slow frames under load still move > 0.001° */
  await setInput(app, page, "inp-speed", 10);
  await setInput(app, page, "inp-simspeed", 1000);
  await page.waitForTimeout(600);   // the pattern is rebuilt for the new speed
  await expect.poll(async () => (await view(page)).wps > 0).toBe(true);
  const n = (await view(page)).wps;
  await press(app, page, "btn-sim");
  await running(page);
  await expect.poll(() => text(page, "st-mode")).toBe("vehicle");
  /* it moves along the pattern */
  const pos0 = await text(page, "ro-coord");
  await expect.poll(() => text(page, "ro-coord"), { timeout: 15_000 }).not.toBe(pos0);
  expect((await view(page)).wps).toBe(n);
  await press(app, page, "btn-sim");
  await stopped(page);
});

test("ZONE-04 Change pattern, heading, spacing, overlap", async ({ app, page }) => {
  await patternZone(app, page);
  await app.openPanel("mission");
  const changes = async (label, act) => {
    const before = await resText(page), wps = (await view(page)).wps;
    await act();
    await expect.poll(() => resText(page), { message: label + ": summary updates", timeout: 20_000 }).not.toBe(before);
    return { before: wps, after: (await view(page)).wps };
  };
  /* pattern */
  const pat = await changes("pattern", () => page.locator("#ms-pattern").selectOption("spiral"));
  expect(pat.after).not.toBe(pat.before);
  await expect(page.locator("#ms-res")).toContainText("Spiral inward details");
  await changes("pattern back", () => page.locator("#ms-pattern").selectOption("lawn"));
  /* heading */
  await page.locator("#ms-hdg").selectOption("manual");
  await expect(page.locator("#ms-hdg-deg")).toBeVisible({ timeout: 20_000 });
  await changes("heading", () => setInput(app, page, "ms-hdg-deg", 90));
  await changes("heading 2", () => setInput(app, page, "ms-hdg-deg", 30));
  /* spacing */
  await page.locator("#ms-space").selectOption("manual");
  await expect(page.locator("#ms-space-m")).toBeVisible({ timeout: 20_000 });
  const sp = await changes("spacing", () => setInput(app, page, "ms-space-m", 400));
  await expect(page.locator("#ms-res")).toContainText("400.0 m (manual)");
  expect(sp.after).not.toBe(sp.before);
  await changes("spacing basis", () => page.locator("#ms-space").selectOption("med"));
  /* overlap */
  await changes("overlap", () => setInput(app, page, "ms-overlap", 50));
  await expect(page.locator("#ms-res")).toContainText("50% overlap");
});

test("ZONE-05 Drag a corner", async ({ app, page }) => {
  test.skip(app.isTouch, "mouse drag");
  const z = await patternZone(app, page);
  /* a corner nothing covers (the mission summary card floats over the map) */
  const free = await page.evaluate((cs) => cs.map((c) => document.elementFromPoint(c.x, c.y) === document.getElementById("cv-ui")), z.corners);
  const i = free.lastIndexOf(true);
  expect(i, "a corner not covered by a panel").toBeGreaterThanOrEqual(0);
  const c = z.corners[i];
  const corner = () => page.evaluate((i) => { const q = window.__mbes.zone[i]; return { mx: q.mx, my: q.my }; }, i);
  const c0 = await corner(), res0 = await resText(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 20, c.y + 15, { steps: 4 });
  await page.mouse.move(c.x + 40, c.y + 30, { steps: 4 });
  await page.mouse.up();
  const v = await view(page);
  const c1 = await corner();
  expect(Math.hypot(c1.mx - c0.mx, c1.my - c0.my) * v.z).toBeGreaterThan(40);
  expect(v.zone).toBe(z.corners.length);
  expect(v.zoneClosed).toBe(true);
  /* the pattern is rebuilt for the new shape */
  await expect.poll(() => resText(page)).not.toBe(res0);
});

test("ZONE-06 Zone too small", async ({ app, page }) => {
  /* an old route first: it must not be left to simulate */
  await chooseMode(app, page, "btn-mode-wp");
  await placeRoute(app, page, [0.4, 0.6]);
  await chooseMode(app, page, "btn-mode-zone");
  for (let k = 0; k < 20 && (await metresPerPx(page)) > 4; k++) await press(app, page, "btn-zin");
  expect(await metresPerPx(page)).toBeLessThanOrEqual(4);
  await freeMap(app, page);
  const pts = await app.seaPoints();
  const c = pts[Math.floor(pts.length / 2)];
  /* a 14 px triangle: under 2,000 m² at <= 4 m/px; corners stay clear of each other's 10 px grab circle */
  for (const p of [c, { x: c.x + 14, y: c.y }, { x: c.x, y: c.y + 14 }]) {
    const before = (await view(page)).zone;
    await clickAt(app, page, p);
    await expect.poll(async () => (await view(page)).zone).toBe(before + 1);
  }
  await press(app, page, "btn-zone-close");
  await expect.poll(async () => (await view(page)).zoneClosed).toBe(true);
  await expect(page.locator("#ms-res .ms-warn")).toHaveText("The zone is too small (under 2,000 m²).");
  expect((await view(page)).wps).toBe(0);
  await press(app, page, "btn-sim");
  await expect.poll(() => app.messages()).toContainEqual("The zone is too small (under 2,000 m²).");
  await stopped(page);
});

test("ZONE-07 Zone that cannot be surveyed", async ({ app, page }) => {
  /* the vehicle deeper than any seabed in a coastal zone */
  await setInput(app, page, "inp-depth", 300);
  const z = await closedZone(app, page);
  expect(z.ok, "no pattern for a vehicle at 300 m").toBe(false);
  const why = /^No part of this zone can be surveyed: it is land, shallower than the vehicle depth \(300 m\), or beyond the sonar range\./;
  await expect(page.locator("#ms-res .ms-warn").first()).toHaveText(why);
  expect((await view(page)).wps).toBe(0);
  await press(app, page, "btn-sim");
  await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(why));
  await stopped(page);
});

test("ZONE-08 Undo in View keeps the plan sensible", async ({ app, page }) => {
  const z = await patternZone(app, page);
  await chooseMode(app, page, "btn-mode-view");
  await press(app, page, "btn-undo");
  /* one corner goes, the rest of the zone stays (open again) */
  await expect.poll(async () => (await view(page)).zone).toBe(z.corners.length - 1);
  const v = await view(page);
  expect(v.zoneClosed).toBe(false);
  expect(v.wps).toBe(0);
  await press(app, page, "btn-sim");
  await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(/^Choose Zone\. Close the zone first/));
  await stopped(page);
});

test("ZONE-09 Switching to Zone does not rebuild for no reason", async ({ app, page }) => {
  await patternZone(app, page);
  await press(app, page, "btn-inst");
  await expect(page.locator("#st-area-lab")).toHaveText("Swept area (so far)");
  const wps = (await view(page)).wps, cov = (await canvasInfo(page, "cv-cov")).hash, res = await resText(page);
  await chooseMode(app, page, "btn-mode-view");
  await chooseMode(app, page, "btn-mode-zone");
  await page.waitForTimeout(400);
  expect((await view(page)).wps).toBe(wps);
  expect((await view(page)).zoneClosed).toBe(true);
  await expect(page.locator("#st-area-lab")).toHaveText("Swept area (so far)");
  expect((await canvasInfo(page, "cv-cov")).hash, "surveyed coverage kept").toBe(cov);
  expect(await resText(page)).toBe(res);
});

test("ZONE-10 Waypoints list in Mission planner", async ({ app, page }) => {
  await chooseMode(app, page, "btn-mode-wp");
  await placeRoute(app, page, [0.3, 0.5, 0.7]);
  await app.openPanel("mission");
  const sec = page.locator("#ms-wps");
  if (!(await sec.evaluate((d) => d.open))) await app.tap(sec.locator("summary"));
  await expect(sec).toHaveJSProperty("open", true);
  await expect(page.locator("#ms-wps-n")).toHaveText("3");
  const rows = page.locator("#wp-list .wp-row");
  await expect(rows).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    const r = rows.nth(i);
    await expect(r.locator("b")).toHaveText("WP" + (i + 1));
    await expect(r.locator(".ll")).toHaveText(/^\d+\.\d{3}°[NS] \d+\.\d{3}°[EW]$/);
    await expect(r.locator(".wp-meta")).toContainText(/seabed \d+ m/);
    await expect(r.locator(".lg")).toHaveText(i ? /^leg \d+(\.\d+)? k?m$/ : "start");
  }
});

test("ZONE-11 Long waypoint list is short", async ({ app, page }) => {
  await patternZone(app, page);
  const n = (await view(page)).wps;
  expect(n, "the pattern has more than 12 waypoints").toBeGreaterThan(12);
  await app.openPanel("mission");
  const sec = page.locator("#ms-wps");
  if (!(await sec.evaluate((d) => d.open))) await app.tap(sec.locator("summary"));
  await expect(page.locator("#wp-list .wp-sum")).toContainText(n + " waypoints");
  const rows = page.locator("#wp-list .wp-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.first().locator("b")).toHaveText("WP1");
  await expect(rows.last().locator("b")).toHaveText("WP" + n);
  await expect(rows.last().locator(".lg")).toHaveText("end");
  await expect(page.locator("#wp-list .wp-gap")).toHaveText("⋯ " + (n - 2) + " more");
});
