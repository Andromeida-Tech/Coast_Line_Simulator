// Dashboard end-to-end tests: what a surveyor does once a sample region is open.
import { test, expect } from "../fixtures/app.js";

/* ---------- helpers (kept local to this spec) ---------- */

const view = (page) => page.evaluate(() => window.mbesView());
const text = (page, id) => page.evaluate((i) => document.getElementById(i).textContent.trim(), id);

/* Which card holds a control, so it can be reached on phones (bottom sheet). */
const CARD_OF = {
  "btn-mode-view": "panel", "btn-mode-wp": "panel", "btn-mode-zone": "panel",
  "btn-sim": "panel", "btn-inst": "panel", "btn-undo": "panel", "btn-clear": "panel",
  "btn-zin": "panel", "btn-zout": "panel", "btn-fit": "panel",
  "inp-depth": "panel", "btn-zone-close": "mission",
};

/* Reach a control (opening its card when it is not on screen) and press it. */
async function press(app, page, id) {
  const el = page.locator("#" + id);
  if (!(await el.isVisible())) await app.openPanel(CARD_OF[id] || "panel");
  await expect(el).toBeVisible();
  await app.tap(el);
}

/* Phones: fold the sheet / side panel so the map is free to click. */
async function freeMap(app, page) {
  if (!app.isPhone) return;
  await page.evaluate(() => window.mbesSheet && window.mbesSheet.snap("peek"));
  await expect.poll(() => page.evaluate(() => window.mbesSheet.state().snap)).toBe("peek");
  await page.waitForTimeout(350); // the sheet slides for 260 ms
}

async function chooseMode(app, page, id) {
  await press(app, page, id);
  await expect(page.locator("#" + id)).toHaveAttribute("aria-pressed", "true");
}

/* Click the sea at each frac and wait for each point to land. */
async function placeRoute(app, page, fracs) {
  await freeMap(app, page);
  for (let i = 0; i < fracs.length; i++) {
    await app.clickSea(fracs[i]);
    await expect.poll(async () => (await view(page)).wps).toBe(i + 1);
  }
}

const simPressed = (page) => page.locator("#btn-sim");

test.describe("dashboard", () => {
  test.beforeEach(async ({ app }) => {
    await app.openDashboard("maharashtra");
  });

  test("opens the dashboard with the map and default View mode", async ({ app, page }) => {
    await expect(page.locator("#cv-ui")).toBeVisible();
    await expect(page.locator("#topbar")).toBeVisible();
    await expect(page.locator("#topbar img, #topbar .logo, #topbar svg").first()).toBeVisible();
    await expect(page.locator("#btn-mode-view")).toHaveAttribute("aria-pressed", "true");
    const v = await view(page);
    expect(v.mode).toBe("view");
    expect(v.wps).toBe(0);
    expect(v.zone).toBe(0);
    const scroll = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(scroll.sw).toBeLessThanOrEqual(scroll.iw);
  });

  test("View clicks read the spot and add nothing", async ({ app, page }) => {
    await freeMap(app, page);
    await app.clickSea(0.5);
    await expect.poll(() => text(page, "st-mode")).toMatch(/pin|crosshair/);
    expect((await view(page)).wps).toBe(0);
    expect((await view(page)).mode).toBe("view");
    await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(/View only reads the map/));
  });

  test("Route clicks add waypoints and Simulate/Stop work without the false warning", async ({ app, page }) => {
    await chooseMode(app, page, "btn-mode-wp");
    await placeRoute(app, page, [0.3, 0.5, 0.7]);
    await expect.poll(() => text(page, "ms-wps-n")).toBe("3");

    await press(app, page, "btn-sim");
    await expect(simPressed(page)).toHaveAttribute("aria-pressed", "true");
    await press(app, page, "btn-sim");
    await expect(simPressed(page)).toHaveAttribute("aria-pressed", "false");
    expect(await app.messages()).not.toContainEqual(expect.stringMatching(/Place at least 2 waypoints/));

    await press(app, page, "btn-sim");
    await expect(simPressed(page)).toHaveAttribute("aria-pressed", "true");
    await press(app, page, "btn-sim");
    await expect(simPressed(page)).toHaveAttribute("aria-pressed", "false");
  });

  test("Simulate with nothing placed explains what to do", async ({ app, page }) => {
    await press(app, page, "btn-sim");
    await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(/No route yet/));
    await expect(simPressed(page)).toHaveAttribute("aria-pressed", "false");
  });

  test("Zone: unclosed zone warns, closed zone builds a pattern and runs", async ({ app, page }) => {
    await chooseMode(app, page, "btn-mode-zone");
    await press(app, page, "btn-zin");
    await press(app, page, "btn-zin");
    await freeMap(app, page);
    for (const p of await zoneCorners(app, page)) {
      const before = (await view(page)).zone;
      if (app.isTouch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y);
      await expect.poll(async () => { const v = await view(page); return v.zone > before || v.zoneClosed; }).toBe(true);
      if ((await view(page)).zoneClosed) break;
    }
    expect((await view(page)).zone).toBeGreaterThanOrEqual(3);

    if (!(await view(page)).zoneClosed) {
      await press(app, page, "btn-sim");
      await expect.poll(() => app.messages()).toContainEqual(expect.stringMatching(/Close the zone first/));
      await expect(simPressed(page)).toHaveAttribute("aria-pressed", "false");
      await press(app, page, "btn-zone-close");
    }
    await expect.poll(async () => (await view(page)).zoneClosed).toBe(true);

    // The pattern is built at once, or the mission card says why it cannot be.
    await expect.poll(async () => (await view(page)).wps > 0
      || (await page.locator("#ms-res .ms-warn").count()) > 0).toBe(true);
    if ((await view(page)).wps === 0) {
      const why = await page.locator("#ms-res .ms-warn").first().textContent();
      test.skip(true, "zone gave no pattern in this viewport: " + why);
    }

    await press(app, page, "btn-sim");
    await expect(simPressed(page)).toHaveAttribute("aria-pressed", "true");
    await press(app, page, "btn-sim");
    await expect(simPressed(page)).toHaveAttribute("aria-pressed", "false");
  });

  test("Undo and Clear", async ({ app, page }) => {
    await chooseMode(app, page, "btn-mode-wp");
    await placeRoute(app, page, [0.3, 0.5, 0.7]);
    await press(app, page, "btn-undo");
    await expect.poll(async () => (await view(page)).wps).toBe(2);
    await press(app, page, "btn-clear");
    await expect.poll(async () => (await view(page)).wps).toBe(0);
    await expect(page.locator("#btn-mode-view")).toHaveAttribute("aria-pressed", "true");
    expect((await view(page)).mode).toBe("view");
  });

  test("Changing Depth updates the readings at once", async ({ app, page }) => {
    await chooseMode(app, page, "btn-mode-wp");
    await placeRoute(app, page, [0.35, 0.65]);
    await expect.poll(() => text(page, "st-mode")).toBe("vehicle");
    const alt0 = await text(page, "st-alt");

    if (!(await page.locator("#inp-depth").isVisible())) await app.openPanel("panel");
    const plus = page.locator('button[aria-label="Increase Depth"]');
    if (await plus.isVisible()) await app.tap(plus);
    else await setDepth(page);
    await expect.poll(() => text(page, "st-alt"), { timeout: 3000 }).not.toBe(alt0);
  });

  test("bottom sheet / side panel opens each tab", async ({ app, page }, info) => {
    test.skip(!app.isPhone, "phone layout only");
    for (const id of ["panel", "mission", "readout", "coastcard"]) {
      await app.openPanel(id);
      await expect(page.locator("#" + id)).toBeVisible();
      if (app.isLandscape) {
        await expect(page.locator("#msheet")).toBeVisible();
        expect((await page.evaluate(() => window.mbesSheet.state())).side).toBe(true);
      }
    }
    if (info.project.name === "phone-sideways") {
      await app.openPanel("panel");
      await page.waitForTimeout(350);
      const s = await page.evaluate(() => { const b = document.getElementById("msheet-body"); return { sh: b.scrollHeight, ch: b.clientHeight }; });
      expect.soft(s.sh, "Survey controls should fit without scrolling").toBeLessThanOrEqual(s.ch + 2);
    }
  });
});

/* Type a different depth into the field (5 m shallower, or deeper if shallow). */
async function setDepth(page) {
  const inp = page.locator("#inp-depth");
  const d = Number(await inp.inputValue());
  const next = d > 6 ? d - 5 : d + 5;
  await inp.fill(String(next));
  await inp.dispatchEvent("input");
}

/* Four sea points around the middle of the visible sea, in drawing order
   (top-left, top-right, bottom-right, bottom-left), so the zone is a real area. */
async function zoneCorners(app, page) {
  await app.seaPoint(0.5); // zooms in until enough sea is visible
  const pts = await app.seaPoints();
  const c = pts[Math.floor(pts.length / 2)];
  const d = Math.max(40, Math.min(120, Math.round(page.viewportSize().width / 12)));
  const near = (tx, ty) => pts.reduce((b, p) => (Math.hypot(p.x - tx, p.y - ty) < Math.hypot(b.x - tx, b.y - ty) ? p : b));
  return [near(c.x - d, c.y - d), near(c.x + d, c.y - d), near(c.x + d, c.y + d), near(c.x - d, c.y + d)];
}
