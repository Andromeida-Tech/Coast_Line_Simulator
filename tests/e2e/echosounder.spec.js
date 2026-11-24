/* ECHO: setup page, Echosounder step and options (sheet "Test Cases").
   Desktop: the editor has plain number fields (no − / + steppers). */
import { test, expect } from "../fixtures/app.js";
import { data, pickSample, goSonar, openDashboardNow, trackCanvasText, drawnTexts, resetDrawn } from "../helpers/setup.js";

const PRESET = "cerulean-240-16";
const DEFAULTS = { "p-freq": "240", "p-along": "4", "p-cross": "80", "p-beams": "16", "p-range": "100", "p-rating": "300", "p-ping": "10", "p-sound": "1500" };
const card = (page, id) => page.locator(`.sonar-card[data-sonar="${id}"]`);
const editor = (page) => page.locator("#sonar-editor");

async function toSonar(app, page) {
  await app.open();
  await pickSample(app, page, "maharashtra");
  await goSonar(app, page);
}
async function openEditor(app, page, id) {
  await app.tap(card(page, id).locator(".sonar-edit"));
  await expect(page.locator("#sonar-grid")).toHaveClass(/\bediting\b/);
  await expect(editor(page)).toBeVisible();
}
async function done(app, page) {
  await app.tap(page.locator("#se-done"));
  await expect(page.locator("#sonar-grid")).not.toHaveClass(/\bediting\b/);
}
async function frames(page, n = 3) {
  for (let i = 0; i < n; i++) await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
}
/* Hover a sea spot; returns the stats bar's altitude and swath numbers (m). */
async function readSwath(app, page) {
  for (let k = 0; k < 10; k++) {
    const p = await app.seaPoint(0.3 + k * 0.05);
    await page.mouse.move(p.x, p.y);
    await frames(page, 2);
    const alt = parseFloat(await page.locator("#st-alt").textContent());
    const sw = parseFloat(await page.locator("#st-swath").textContent());
    if (isFinite(alt) && isFinite(sw)) return { alt, sw };
  }
  throw new Error("no sea spot within sonar range found");
}
const expectedSwath = (alt, crossDeg, range = 100) =>
  2 * Math.min(alt * Math.tan((crossDeg / 2) * Math.PI / 180), Math.sqrt(range * range - alt * alt));
async function addRoute(app, page) {
  await app.openPanel("panel");
  await app.tap(page.locator("#btn-mode-wp"));
  await expect(page.locator("#btn-mode-wp")).toHaveAttribute("aria-pressed", "true");
  await app.clickSea(0.35);
  await app.clickSea(0.65);
  await expect.poll(() => page.evaluate(() => window.mbesView().wps)).toBe(2);
}

test("ECHO-01 Choose the preset echosounder", async ({ app, page }) => {
  await toSonar(app, page);
  /* start from another model, then choose the preset card */
  await app.tap(page.locator(".sonar-add"));
  await done(app, page);
  await expect(card(page, PRESET)).toHaveAttribute("aria-pressed", "false");
  await app.tap(card(page, PRESET).locator(".tile-thumb"));
  await expect(card(page, PRESET)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('.sonar-card[aria-pressed="true"]')).toHaveCount(1);
  await expect(page.locator("#p-freq")).toHaveValue("240");
});

test("ECHO-02 Edit a preset", async ({ app, page }) => {
  await toSonar(app, page);
  await openEditor(app, page, PRESET);
  await expect(page.locator("#se-kind")).toHaveText("Editing preset");
  /* desktop: plain fields, no steppers */
  await expect(editor(page).locator(".stp-btn, .stepper button, [data-step]")).toHaveCount(0);
  await page.locator("#p-cross").fill("40");
  await done(app, page);
  await expect(card(page, PRESET).locator(".tile-kind")).toHaveText("Echosounder · edited");
  await expect(card(page, PRESET).locator(".tile-specs")).toHaveText("240 kHz · 16 beams · 40° swath · 100 m");

  await openDashboardNow(app, page);
  const { alt, sw } = await readSwath(app, page);
  expect(sw).toBeCloseTo(expectedSwath(alt, 40), 0);
  expect(Math.abs(sw - expectedSwath(alt, 80))).toBeGreaterThan(0.5);
});

test("ECHO-03 Reset a preset to defaults", async ({ app, page }) => {
  await toSonar(app, page);
  await openEditor(app, page, PRESET);
  const edits = { "p-freq": "300", "p-along": "2", "p-cross": "120", "p-beams": "64", "p-range": "150", "p-rating": "500", "p-ping": "20", "p-sound": "1480" };
  for (const [id, v] of Object.entries(edits)) await page.locator("#" + id).fill(v);
  await expect(card(page, PRESET).locator(".tile-kind")).toHaveText("Echosounder · edited");
  await expect(page.locator("#se-reset")).toBeVisible();
  await app.tap(page.locator("#se-reset"));
  for (const [id, v] of Object.entries(DEFAULTS)) await expect(page.locator("#" + id)).toHaveValue(v);
  await expect(card(page, PRESET).locator(".tile-kind")).toHaveText("Echosounder");
  await done(app, page);
  await expect(card(page, PRESET).locator(".tile-specs")).toHaveText("240 kHz · 16 beams · 80° swath · 100 m");
});

test("ECHO-04 Add a custom echosounder", async ({ app, page }) => {
  await toSonar(app, page);
  const before = await page.locator(".sonar-card[data-sonar]:not(.sonar-add)").count();
  await app.tap(page.locator(".sonar-add"));
  await expect(editor(page)).toBeVisible();
  await expect(page.locator("#se-kind")).toHaveText("Editing custom echosounder");
  await expect(page.locator("#se-delete")).toBeVisible();
  await expect(page.locator("#se-reset")).toBeHidden();
  await page.locator("#se-name").fill("QA Custom 400");
  await page.locator("#p-freq").fill("400");
  await page.locator("#p-beams").fill("32");
  await done(app, page);

  const cards = page.locator(".sonar-card[data-sonar]:not(.sonar-add)");
  await expect(cards).toHaveCount(before + 1);
  const mine = cards.filter({ hasText: "QA Custom 400" });
  await expect(mine).toHaveCount(1);
  await expect(mine).toHaveAttribute("aria-pressed", "true");
  await expect(mine.locator(".tile-kind")).toHaveText("Custom");
  await expect(mine.locator(".tile-specs")).toHaveText("400 kHz · 32 beams · 80° swath · 100 m");
  await expect(card(page, PRESET)).toHaveAttribute("aria-pressed", "false");
});

test("ECHO-05 Delete a custom echosounder", async ({ app, page }) => {
  await toSonar(app, page);
  await app.tap(page.locator(".sonar-add"));
  await page.locator("#se-name").fill("QA Throwaway");
  await done(app, page);
  const mine = page.locator(".sonar-card").filter({ hasText: "QA Throwaway" });
  await expect(mine).toHaveCount(1);
  const id = await mine.getAttribute("data-sonar");

  await openEditor(app, page, id);
  await app.tap(page.locator("#se-delete"));
  await expect(page.locator("#sonar-grid")).not.toHaveClass(/\bediting\b/);
  await expect(page.locator(".sonar-card").filter({ hasText: "QA Throwaway" })).toHaveCount(0);
  await expect(card(page, PRESET)).toHaveAttribute("aria-pressed", "true");
});

test("ECHO-06 Value limits in the editor", async ({ app, page }) => {
  await toSonar(app, page);
  await openEditor(app, page, PRESET);
  const cross = page.locator("#p-cross"), sound = page.locator("#p-sound"), beams = page.locator("#p-beams");

  /* the hint shows the allowed range while typing */
  await cross.focus();
  await expect(page.locator("#p-cross-hint")).toHaveText("Allowed 5 – 170 °");
  await cross.fill("500"); await cross.blur();
  /* leaving the field changes it to the limit and the hint says so */
  await expect(page.locator("#p-cross-hint")).toHaveText("Changed to 170 °, the most allowed.");
  await sound.fill("1000"); await sound.blur();
  await beams.fill("1"); await beams.blur();
  /* above the maximum → the maximum; below the minimum → the minimum */
  await expect(cross).toHaveValue("170");
  await expect(sound).toHaveValue("1400");
  await expect(beams).toHaveValue("2");
  await cross.fill("1"); await cross.blur();
  await expect(cross).toHaveValue("5");
  await done(app, page);
  await expect(card(page, PRESET).locator(".tile-specs")).toHaveText("240 kHz · 2 beams · 5° swath · 100 m");
});

test("ECHO-08 Region name", async ({ app, page }) => {
  await app.open();
  await pickSample(app, page, "maharashtra");
  await page.locator("#in-region").fill("QA Konkan Bay");
  await openDashboardNow(app, page);
  await expect(page.locator("#tb-region")).toContainText("QA Konkan Bay");
  await expect(page.locator("#tb-region")).toBeVisible();
});

test.describe("map labels", () => {
  test.beforeEach(async ({ page }) => { await trackCanvasText(page); });
  const BUILTIN = ["Mumbai", "Ratnagiri", "Panaji", "Alibag", "Malvan", "Mumbai High"];

  test("ECHO-09 Ports and towns labels", async ({ app, page }) => {
    await app.open();
    await pickSample(app, page, "maharashtra");
    await expect(page.locator("#chk-builtin")).toBeChecked();
    await page.locator("#chk-builtin").uncheck();
    await openDashboardNow(app, page);
    await frames(page, 5);
    const drawn = await drawnTexts(page);
    expect(drawn.some((t) => / m$/.test(t)), "contour labels are drawn, so text is being tracked").toBe(true);
    expect(drawn.filter((t) => BUILTIN.includes(t))).toEqual([]);

    /* control: with the option on again the built-in labels do show */
    await app.tap(page.locator("#btn-setup"));
    await page.locator("#chk-builtin").check();
    await resetDrawn(page);
    await app.tap(page.locator("#btn-setup-cancel"));
    await expect(page.locator("#setup")).toBeHidden();
    await expect.poll(async () => (await drawnTexts(page)).includes("Mumbai")).toBe(true);
  });

  test("ECHO-10 Add a places.json file", async ({ app, page }) => {
    await app.open();
    await pickSample(app, page, "maharashtra");
    await page.locator("#in-places").setInputFiles(data("places.json"));
    await expect(page.locator("#places-status")).toHaveText("✓ 2 custom places");
    await expect(page.locator("#drop-places")).toHaveClass(/\bon\b/);
    await openDashboardNow(app, page);
    await expect.poll(async () => {
      const d = await drawnTexts(page);
      return ["QA Buoy Alpha", "QA Reef Beta"].every((n) => d.includes(n));
    }).toBe(true);
  });

  test("ECHO-11 Wrong places.json", async ({ app, page }) => {
    await app.open();
    await pickSample(app, page, "maharashtra");
    await page.locator("#in-places").setInputFiles(data("places-broken.json"));
    await expect(page.locator("#places-status")).toHaveText("✕ places.json");
    await expect(page.locator("#drop-places")).toHaveAttribute("title", /^places-broken\.json: .+/);
    await expect(page.locator("#drop-places")).not.toHaveClass(/\bon\b/);
    await openDashboardNow(app, page);
    await frames(page, 5);
    expect((await drawnTexts(page)).filter((t) => t.startsWith("QA "))).toEqual([]);
  });
});

test("ECHO-12 Open dashboard", async ({ app, page }) => {
  await toSonar(app, page);
  await openDashboardNow(app, page);
  await expect(page.locator("#tb-region")).toContainText("Maharashtra coast");
  await expect(page.locator("#cv-base")).toBeVisible();
  await expect(page.locator("#stats")).toBeVisible();
  const p = await app.seaPoint();
  const probe = await page.evaluate(({ x, y }) => window.mbesProbe(x, y), p);
  /* the map is the Maharashtra grid */
  expect(probe.lat).toBeGreaterThan(15.5); expect(probe.lat).toBeLessThan(20.5);
  expect(probe.lon).toBeGreaterThan(71.0); expect(probe.lon).toBeLessThan(74.5);
  await expect(page.locator("#btn-setup")).toBeVisible();
});

test("ECHO-13 Back to dashboard keeps the work", async ({ app, page }) => {
  await app.openDashboard("maharashtra");
  await addRoute(app, page);
  await app.tap(page.locator("#btn-zin"));
  await frames(page);
  const before = await page.evaluate(() => { const v = window.mbesView(); return { cx: v.cx, cy: v.cy, z: v.z, wps: v.wps, lastWp: v.lastWp }; });

  await app.tap(page.locator("#btn-setup"));
  await expect(page.locator("#setup")).toBeVisible();
  await expect(page.locator("#btn-setup-cancel")).toBeVisible();
  await app.tap(page.locator("#btn-setup-cancel"));
  await expect(page.locator("#setup")).toBeHidden();
  await frames(page);
  const after = await page.evaluate(() => { const v = window.mbesView(); return { cx: v.cx, cy: v.cy, z: v.z, wps: v.wps, lastWp: v.lastWp }; });
  expect(after).toEqual(before);
});

test("ECHO-14 Back to dashboard applies echosounder changes", async ({ app, page }) => {
  await app.openDashboard("maharashtra");
  await addRoute(app, page);
  await frames(page);
  const area0 = await page.locator("#st-area").textContent();
  const cov = () => page.evaluate(() => {
    let h = 0;
    for (const id of ["cv-base", "cv-cov", "cv-ui"]) {
      const c = document.getElementById(id), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) | 0;
    }
    return h;
  });
  const pix0 = await cov();

  await app.tap(page.locator("#btn-setup"));
  await goSonar(app, page);
  await openEditor(app, page, PRESET);
  await page.locator("#p-cross").fill("30");
  await done(app, page);
  await app.tap(page.locator("#btn-setup-cancel"));
  await expect(page.locator("#setup")).toBeHidden();
  await frames(page, 4);

  const pix1 = await cov();
  /* swept area follows the narrower swath */
  const area1 = await page.locator("#st-area").textContent();
  expect(area1).not.toBe(area0);
  const num = (t) => parseFloat(t) * (/km²/.test(t) ? 1e6 : 1);
  expect(num(area1)).toBeLessThan(num(area0));
  /* the swath reading uses the new angle */
  const { alt, sw } = await readSwath(app, page);
  expect(sw).toBeCloseTo(expectedSwath(alt, 30), 0);
  /* the route drawing (strips and colours) was rebuilt */
  expect(pix1).not.toBe(pix0);
});
