// READ: the top bar readings, route totals and the Readout / Coast profile / Side views cards.
import { test, expect } from "../fixtures/app.js";
import {
  view, text, press, freeMap, chooseMode, makeRoute, placeRoute, simBtn, setInput, setDepth,
  mapPoints, showWhole, canvasInfo, openDash, frames,
} from "../helpers/dash.js";

test.beforeEach(async ({ app }) => {
  await openDash(app);
});

const READS = ["st-seabed", "st-alt", "st-swath", "st-along"];
const reads = (page) => page.evaluate((ids) => ids.map((i) => document.getElementById(i).textContent.trim()), READS);

/* Sea points sorted by depth (shallowest first). */
async function seaByDepth(page) {
  return (await mapPoints(page, "sea")).sort((a, b) => a.depth - b.depth);
}

test("READ-01 Top bar readings follow the mouse", async ({ app, page }) => {
  test.skip(app.isTouch, "mouse hover");
  await setInput(app, page, "inp-depth", 2);
  const pts = await seaByDepth(page);
  /* two spots of clearly different depth, both within sonar range of a vehicle at 2 m */
  const ok = pts.filter((p) => p.depth > 4 && p.depth < 90);
  expect(ok.length).toBeGreaterThan(1);
  const a = ok[0], b = ok[ok.length - 1];
  expect(b.depth - a.depth).toBeGreaterThan(2);
  await page.mouse.move(a.x, a.y);
  await expect.poll(() => text(page, "st-mode")).toBe("cursor");
  await expect.poll(() => text(page, "st-seabed")).toBe(Math.round(a.depth) + " m");
  const ra = await reads(page);
  expect(ra[1]).toMatch(/^\d+\.\d m$/);
  expect(ra[2]).toMatch(/^\d+\.\d m$/);
  expect(ra[3]).toMatch(/^\d+\.\d\d \/ \d+\.\d\d m$/);
  await page.mouse.move(b.x, b.y);
  await expect.poll(() => text(page, "st-seabed")).toBe(Math.round(b.depth) + " m");
  const rb = await reads(page);
  expect(await text(page, "st-mode")).toBe("cursor");
  for (let i = 0; i < 4; i++) expect(rb[i], READS[i] + " changes").not.toBe(ra[i]);
});

test("READ-02 Readings follow the vehicle", async ({ app, page }) => {
  await setInput(app, page, "inp-speed", 2);
  await setInput(app, page, "inp-simspeed", 1000);
  await makeRoute(app, page, [0.3, 0.5, 0.7]);
  await press(app, page, "btn-sim");
  await expect(simBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => text(page, "st-mode")).toBe("vehicle");
  await app.openPanel("readout");
  await expect(page.locator("#ro-who")).toHaveText("vehicle");
  await expect(page.locator("#ro-name")).toHaveText("Vehicle position");
  const p0 = await text(page, "ro-coord");
  await expect.poll(() => text(page, "ro-coord")).not.toBe(p0);
  await press(app, page, "btn-sim");
  await expect(simBtn(page)).toHaveAttribute("aria-pressed", "false");
  /* Finish now: the readings sit at the end of the route */
  await press(app, page, "btn-inst");
  await expect.poll(() => text(page, "st-mode")).toBe("vehicle");
  const end = await text(page, "ro-coord");
  const lastWp = await page.locator("#wp-list .wp-row").last().locator(".ll").textContent();
  expect(end).toBe(lastWp);
});

test("READ-03 Readings update when settings change", async ({ app, page }) => {
  /* with a route: the vehicle readings change at once with Depth */
  await chooseMode(app, page, "btn-mode-wp");
  await placeRoute(app, page, [0.35, 0.65]);
  await expect.poll(() => text(page, "st-mode")).toBe("vehicle");
  const alt0 = await text(page, "st-alt");
  if (!(await page.locator("#inp-depth").isVisible())) await app.openPanel("panel");
  const plus = page.locator('button[aria-label="Increase Depth"]');
  if (await plus.isVisible()) await app.tap(plus);
  else await setDepth(page);
  await expect.poll(() => text(page, "st-alt"), { timeout: 3000 }).not.toBe(alt0);

  /* a spot read with a View click: Depth and Speed update it without moving the pointer */
  await press(app, page, "btn-clear");
  await setInput(app, page, "inp-depth", 2);
  await freeMap(app, page);
  const pts = (await seaByDepth(page)).filter((p) => p.depth > 8 && p.depth < 90);
  expect(pts.length).toBeGreaterThan(0);
  const p = pts[Math.floor(pts.length / 2)];
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => text(page, "st-mode")).toBe("pin");
  const r0 = await reads(page);
  await setInput(app, page, "inp-depth", 4);
  await expect.poll(() => text(page, "st-alt"), { timeout: 3000 }).not.toBe(r0[1]);
  const r1 = await reads(page);
  await setInput(app, page, "inp-speed", 3);
  await expect.poll(() => text(page, "st-along"), { timeout: 3000 }).not.toBe(r1[3]);
  expect(await text(page, "st-mode")).toBe("pin");
  expect(await text(page, "st-seabed")).toBe(r0[0]);
});

test("READ-04 Warnings in the readings", async ({ app, page }) => {
  test.skip(app.isTouch, "mouse hover");
  await showWhole(app, page);
  const pts = await seaByDepth(page);
  const shallow = pts.find((p) => p.depth > 3 && p.depth < 30);
  const deep = pts[pts.length - 1];
  expect(shallow, "a shallow sea spot").toBeTruthy();
  expect(deep.depth, "a spot deeper than the 100 m sonar range").toBeGreaterThan(150);

  /* below seabed: the vehicle deeper than the seabed */
  await setInput(app, page, "inp-depth", Math.ceil(shallow.depth) + 10);
  await page.mouse.move(shallow.x, shallow.y);
  const alt = page.locator("#st-alt");
  await expect(alt).toHaveText("below seabed");
  await expect(alt).toHaveClass(/\bdanger\b/);
  const red = await alt.evaluate((e) => getComputedStyle(e).color);

  /* out of range: the seabed far below the vehicle */
  await setInput(app, page, "inp-depth", 1);
  await page.mouse.move(deep.x, deep.y);
  await expect(page.locator("#st-swath")).toHaveText("out of range");
  await expect(alt).toHaveClass(/\bwarn\b/);
  const orange = await alt.evaluate((e) => getComputedStyle(e).color);
  expect(orange).not.toBe(red);
  const rgb = (c) => c.match(/\d+/g).map(Number);
  const [r1, g1] = rgb(red), [r2, g2] = rgb(orange);
  expect(r1, "red").toBeGreaterThan(g1 * 1.5);
  expect(r2, "orange: red above green").toBeGreaterThan(g2);
  expect(g2, "orange is greener than red").toBeGreaterThan(g1);
});

test("READ-05 Route totals", async ({ app, page }) => {
  const ids = ["st-track", "st-time", "st-area", "st-usable"];
  for (const id of ids) await expect(page.locator("#" + id)).toHaveText("—");
  await makeRoute(app, page, [0.3, 0.5, 0.7]);
  await expect(page.locator("#st-track")).toHaveText(/^\d+(\.\d+)? k?m$/);
  await expect(page.locator("#st-time")).toHaveText(/\d+ [hms]/);
  await expect(page.locator("#st-area")).toHaveText(/^\d+(\.\d+)? (m²|km²)$/);
  await expect(page.locator("#st-usable")).toHaveText(/^\d+%$/);
  await expect(page.locator("#st-area-lab")).toHaveText("Swept area (plan)");
  const t0 = await text(page, "st-time"), a0 = await text(page, "st-area"), track = await text(page, "st-track");
  /* faster: less time, same track */
  await setInput(app, page, "inp-speed", 2);
  await expect.poll(() => text(page, "st-time")).not.toBe(t0);
  expect(await text(page, "st-track")).toBe(track);
  /* deeper: a different swath, so a different swept area */
  await setInput(app, page, "inp-depth", 40);
  await expect.poll(() => text(page, "st-area")).not.toBe(a0);
});

test("READ-06 Readout card", async ({ app, page }) => {
  await app.openPanel("readout");
  await freeMap(app, page);
  await app.clickSea(0.5);
  await expect(page.locator("#ro-who")).toHaveText("pin");
  await expect(page.locator("#ro-coord")).toHaveText(/^\d+\.\d{3}°[NS] \d+\.\d{3}°[EW]$/);
  await expect(page.locator("#ro-depth")).toHaveText(/^\d+$/);
  await expect(page.locator("#ro-unit")).toHaveText("m deep");
  await expect(page.locator("#ro-src")).toHaveText(/\S/);
  await expect(page.locator("#ro-coast")).toHaveText(/(\d+(\.\d)? km from the nearest coast|At the coast)/);
  /* the depth matches the top bar */
  expect(await text(page, "st-seabed")).toBe((await text(page, "ro-depth")) + " m");
});

test("READ-07 Coast profile", async ({ app, page }) => {
  await app.openPanel("coastcard");
  const cv = page.locator("#sv-coast");
  await expect(cv).toBeVisible();
  await setInput(app, page, "inp-depth", 5);
  await freeMap(app, page);
  /* a spot a little offshore */
  const pts = (await mapPoints(page, "sea")).filter((p) => p.depth > 15 && p.depth < 200);
  expect(pts.length).toBeGreaterThan(0);
  const p = pts[Math.floor(pts.length / 2)];
  const blank = (await canvasInfo(page, "sv-coast")).hash;
  await page.mouse.click(p.x, p.y);
  await expect(page.locator("#coast-who")).toHaveText(/cursor|pin/);
  await expect.poll(async () => (await canvasInfo(page, "sv-coast")).hash).not.toBe(blank);
  const info = await canvasInfo(page, "sv-coast");
  expect(info.w).toBeGreaterThan(100);
  expect(info.painted).toBeGreaterThan(0.3);
  /* the vehicle depth line moves with Depth */
  const h0 = info.hash;
  await setInput(app, page, "inp-depth", 12);
  await expect.poll(async () => (await canvasInfo(page, "sv-coast")).hash).not.toBe(h0);
});

test("READ-08 Side views", async ({ app, page }) => {
  test.skip(app.isTouch, "mouse drag on the profile");
  await makeRoute(app, page, [0.3, 0.5, 0.7]);
  const btn = page.locator('.rail-btn[data-toggle="sv-panel"]');
  await app.tap(btn);
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#sv-panel")).toBeVisible();
  await frames(page, 3);
  for (const id of ["sv-cross", "sv-prof"]) {
    const c = await canvasInfo(page, id);
    expect(c.w, id + " has a size").toBeGreaterThan(100);
    expect(c.painted, id + " is drawn").toBeGreaterThan(0.2);
  }
  await expect(page.locator("#sv-where")).toHaveText("0 m along route");
  /* drag along the route profile: the readout point moves */
  const r = await page.locator("#sv-prof").boundingBox();
  const y = r.y + r.height / 2;
  await page.mouse.move(r.x + r.width * 0.3, y);
  await page.mouse.down();
  await expect.poll(() => text(page, "st-mode")).toBe("vehicle");
  const w1 = await text(page, "sv-where"), c1 = await text(page, "ro-coord");
  await page.mouse.move(r.x + r.width * 0.8, y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => text(page, "sv-where")).not.toBe(w1);
  expect(await text(page, "sv-where")).toMatch(/along route/);
  expect(await text(page, "ro-coord")).not.toBe(c1);
  /* and it closes */
  await app.tap(page.locator("#sv-close"));
  await expect(page.locator("#sv-panel")).toBeHidden();
  await expect(btn).toHaveAttribute("aria-pressed", "false");
});
