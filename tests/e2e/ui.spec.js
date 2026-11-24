// UI: look and feel across screens (themes, sideways scroll, console errors, screenshots).
import { test, expect } from "../fixtures/app.js";
import {
  view, press, freeMap, makeRoute, closedZone, canvasInfo, contrast, noSidewaysScroll, openDash, frames, setInput,
} from "../helpers/dash.js";

const bgLum = (page) => page.evaluate(() => {
  const m = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g).map(Number);
  return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
});

/* Texts that must stay readable (WCAG AA for normal text: 4.5) */
const SETUP_TEXT = [".setup-card h1", '.setup-tab[aria-selected="true"]'];
const DASH_TEXT = ["#panel h2", "#mode-k", "#btn-mode-view", "#st-mode", "#tb-region"];

async function readable(page, sels) {
  /* polled: colours fade for a moment after a theme switch */
  for (const s of sels) await expect.poll(() => contrast(page, s), { message: s + " contrast" }).toBeGreaterThanOrEqual(4.5);
}

test.describe("dark theme saved", () => {
  test.use({ theme: "dark" });

  test("UI-01 Light and dark mode", async ({ app, page }) => {
    /* dark, as saved: setup */
    await app.open();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("#theme-btn")).toHaveAttribute("aria-checked", "true");
    await expect.poll(() => bgLum(page)).toBeLessThan(0.25);
    await readable(page, SETUP_TEXT);
    /* dark: dashboard */
    await openDash(app);
    await expect.poll(() => bgLum(page)).toBeLessThan(0.25);
    await readable(page, DASH_TEXT);
    const mapDark = (await canvasInfo(page, "cv-base")).hash;

    /* switch to light in the top bar */
    await app.tap(page.locator("#theme-btn"));
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.locator("#theme-btn")).toHaveAttribute("aria-checked", "false");
    await expect.poll(() => bgLum(page)).toBeGreaterThan(0.75);
    await readable(page, DASH_TEXT);
    await expect.poll(async () => (await canvasInfo(page, "cv-base")).hash, "the map repaints in light colours").not.toBe(mapDark);
    expect(await page.evaluate(() => localStorage.getItem("mbesTheme"))).toBe("light");
    /* light: setup */
    await app.tap(page.locator("#btn-setup"));
    await expect(page.locator("#setup")).toBeVisible();
    await readable(page, SETUP_TEXT);
    /* and back to dark */
    await app.tap(page.locator("#theme-btn"));
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect.poll(() => bgLum(page)).toBeLessThan(0.25);
    await readable(page, SETUP_TEXT);
  });
});

test("UI-02 No sideways scrolling", async ({ app, page }) => {
  await app.open();
  await noSidewaysScroll(page);
  for (const tab of ["sonar", "data"]) {
    await app.tap(page.locator(`.setup-tab[data-tab="${tab}"]`));
    await expect(page.locator(`.setup-pane[data-tab="${tab}"]`)).toBeVisible();
    await noSidewaysScroll(page);
  }
  await openDash(app);
  await noSidewaysScroll(page);
  for (const id of ["mission", "readout", "coastcard"]) { await app.openPanel(id); await noSidewaysScroll(page); }
  await app.tap(page.locator('.rail-btn[data-toggle="sv-panel"]'));
  await noSidewaysScroll(page);
  await app.openPanel("panel");   // the 3D and Region data buttons sit in Survey controls
  await app.tap(page.locator("#btn-3d"));
  await expect(page.locator("#v3d")).toBeVisible();
  await noSidewaysScroll(page);
  await app.tap(page.locator("#btn-3d-big"));
  await noSidewaysScroll(page);
  await app.tap(page.locator("#btn-data"));
  await expect(page.locator("#drawer")).toBeVisible();
  await noSidewaysScroll(page);
});

test("UI-03 No browser errors", async ({ app, page }) => {
  // The app fixture fails the test on any console error or uncaught page error.
  await app.open();
  await app.tap(page.locator('.setup-tab[data-tab="sonar"]'));
  await app.tap(page.locator('.setup-tab[data-tab="data"]'));
  await openDash(app);
  for (const id of ["mission", "readout", "coastcard", "panel"]) await app.openPanel(id);
  await app.tap(page.locator('.rail-btn[data-toggle="sv-panel"]'));
  await app.tap(page.locator("#btn-source"));
  await app.tap(page.locator("#btn-depth"));
  await makeRoute(app, page, [0.3, 0.5, 0.7]);
  await setInput(app, page, "inp-simspeed", 1000);
  await press(app, page, "btn-sim");
  await page.waitForTimeout(500);
  await press(app, page, "btn-sim");
  await press(app, page, "btn-inst");
  await expect(page.locator("#v3d")).toBeVisible();
  await app.tap(page.locator("#btn-3d-whole"));
  await app.tap(page.locator("#btn-3d-big"));
  await app.tap(page.locator("#btn-3d-close"));
  await app.tap(page.locator("#btn-data"));
  await page.keyboard.press("Escape");
  await press(app, page, "btn-clear");
  await closedZone(app, page);
  await app.tap(page.locator("#theme-btn"));
  await frames(page, 3);
  await app.tap(page.locator("#theme-btn"));
  await app.tap(page.locator("#btn-setup"));
  await expect(page.locator("#setup")).toBeVisible();
  expect(app.unmockedCalls()).toEqual([]);
});

test.describe("screens look as designed", () => {
  /* The map canvases and toasts depend on timing and drawing, so they are hidden
     for the picture (a mask would also cover the panels floating over the map);
     the chrome around and over the map is compared. */
  const shot = {
    maxDiffPixelRatio: 0.02, animations: "disabled", caret: "hide",
    style: "#cv-base, #cv-cov, #cv-ui { visibility: hidden !important; } #toasts { display: none !important; }",
  };

  test("UI-04 Screens look as designed", async ({ app, page }, info) => {
    test.skip(info.project.name !== "desktop", "baselines are kept for the desktop size");
    await app.open();
    await page.mouse.move(0, 0);
    await expect(page).toHaveScreenshot("setup.png", shot);

    await openDash(app);
    await page.mouse.move(0, 0);
    await frames(page, 3);
    await expect(page).toHaveScreenshot("dashboard.png", shot);

    await app.openPanel("mission");
    await page.mouse.move(0, 0);
    await frames(page, 3);
    await expect(page).toHaveScreenshot("controls-mission.png", shot);

    await app.tap(page.locator("#btn-data"));
    await expect(page.locator("#drawer")).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(page).toHaveScreenshot("drawer.png", shot);
  });
});
