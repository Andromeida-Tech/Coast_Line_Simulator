/* SET: setup page, Survey data step (sheet "Test Cases"). */
import fs from "node:fs";
import { test, expect } from "../fixtures/app.js";
import { data, SAMPLES, recentSet, pickSample, openDashboardNow, sets } from "../helpers/setup.js";
import path from "node:path";

const next = (page) => page.locator("#btn-setup-next");
const upName = (page) => page.locator("#tile-upload-name");
const upSum = (page) => page.locator("#tile-upload-summary");
const alertBox = (page) => page.locator("#data-alert");

async function upload(page, ...files) {
  await page.locator("#in-files").setInputFiles(files);
}

test.describe("with recent sets", () => {
  test.use({ recentSets: sets([recentSet({ id: "r-new", region: "Newer", daysAgo: 1 }), recentSet({ id: "r-old", region: "Older", daysAgo: 3 })]) });

  test("SET-01 Tile order", async ({ app, page }) => {
    test.fail(true, "APP BUG: recent data tiles are placed before the sample tiles (initRecent inserts them before the first .tile-sample); the sheet expects upload, samples, then recent");
    await app.open();
    await expect(page.locator(".tile-recent")).toHaveCount(2);
    const order = await page.locator("#data-tiles > *").evaluateAll((els) => els.map((e) =>
      e.id === "tile-upload-wrap" ? "upload" : e.classList.contains("tile-sample") ? "sample" : e.classList.contains("tile-recent") ? "recent" : "other"));
    expect(order).toEqual(["upload", "sample", "sample", "sample", "recent", "recent"]);
  });

  test("SET-14 Small labels on tiles", async ({ app, page }) => {
    await app.open();
    const check = async (tile, text) => {
      const tag = tile.locator(".tile-tag");
      await expect(tag).toHaveText(new RegExp("^" + text + "$", "i"));
      const t = await tile.boundingBox(), g = await tag.boundingBox();
      /* bottom-right corner of the tile */
      expect(t.x + t.width - (g.x + g.width)).toBeGreaterThanOrEqual(0);
      expect(t.x + t.width - (g.x + g.width)).toBeLessThan(30);
      expect(t.y + t.height - (g.y + g.height)).toBeGreaterThanOrEqual(0);
      expect(t.y + t.height - (g.y + g.height)).toBeLessThan(30);
      expect(g.x).toBeGreaterThan(t.x + t.width / 2);
    };
    for (const tile of await page.locator(".tile-sample").all()) await check(tile, "sample");
    for (const tile of await page.locator(".tile-recent").all()) await check(tile, "you");
  });
});

test("SET-02 Choosing a tile does not jump to the next page", async ({ app, page }) => {
  await app.open();
  await pickSample(app, page, "lakshadweep");
  await page.waitForTimeout(500);
  await expect(page.locator('.setup-tab[data-tab="data"]')).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('.setup-pane[data-tab="data"]')).toBeVisible();
  await expect(page.locator('.setup-pane[data-tab="sonar"]')).toBeHidden();
  await expect(page.locator('.tile-sample[data-id="lakshadweep"]')).toHaveClass(/\bloaded\b/);
  await expect(page.locator(".tile-sample.loaded")).toHaveCount(1);
});

test("SET-03 Next button is disabled until data is chosen", async ({ app, page }) => {
  await app.open();
  await expect(next(page)).toBeVisible();
  await expect(next(page)).toBeDisabled();
  const faded = Number(await next(page).evaluate((b) => getComputedStyle(b).opacity));
  expect(faded).toBeLessThan(0.6);
  await pickSample(app, page, "maharashtra");
  await expect(next(page)).toBeEnabled();
  await expect.poll(() => next(page).evaluate((b) => Number(getComputedStyle(b).opacity))).toBe(1);
});

test("SET-04 Next button opens Echosounder", async ({ app, page }) => {
  await app.open();
  await pickSample(app, page, "maharashtra");
  await app.tap(next(page));
  await expect(page.locator('.setup-tab[data-tab="sonar"]')).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('.setup-pane[data-tab="sonar"]')).toBeVisible();
  await expect(page.locator("#sonar-grid .sonar-card").first()).toBeVisible();
});

test.describe("long tile list", () => {
  test.use({ recentSets: sets(Array.from({ length: 9 }, (_, i) => recentSet({ id: "r" + i, region: "Set " + i, daysAgo: i % 6 }))) });

  test("SET-05 Next button stays at the bottom of the window while scrolling", async ({ app, page }) => {
    await app.open();
    await expect(page.locator(".tile-recent")).toHaveCount(9);
    await pickSample(app, page, "maharashtra");
    const setup = page.locator("#setup");
    await setup.evaluate((s) => { s.scrollTop = 0; });
    const scrollable = await setup.evaluate((s) => s.scrollHeight - s.clientHeight);
    expect(scrollable, "the tile list must be long enough to scroll").toBeGreaterThan(100);

    const vh = page.viewportSize().height;
    const pos = () => next(page).boundingBox();
    /* top of the page and half way: pinned near the bottom of the window */
    for (const f of [0, 0.5]) {
      await setup.evaluate((s, f) => { s.scrollTop = (s.scrollHeight - s.clientHeight) * f; }, f);
      await page.waitForTimeout(100);
      const b = await pos();
      expect(b.y + b.height).toBeLessThanOrEqual(vh);
      expect(vh - (b.y + b.height)).toBeLessThan(80);
    }
    /* end of the page: it rests just above the footer */
    await setup.evaluate((s) => { s.scrollTop = s.scrollHeight; });
    await page.waitForTimeout(100);
    const b = await pos();
    const foot = await page.locator("#setup-err").boundingBox();
    const actions = await page.locator(".setup-actions").boundingBox();
    expect(b.y + b.height).toBeLessThanOrEqual(foot.y + 1);
    expect(foot.y - (b.y + b.height)).toBeLessThan(40);
    expect(b.y + b.height).toBeLessThan(actions.y);
  });
});

test("SET-06 Next button shows only on Survey data", async ({ app, page }) => {
  await app.open();
  await pickSample(app, page, "maharashtra");
  await expect(next(page)).toBeVisible();
  await app.tap(next(page));
  await expect(page.locator('.setup-pane[data-tab="sonar"]')).toBeVisible();
  await expect(next(page)).toBeHidden();
  await app.tap(page.locator('.setup-tab[data-tab="data"]'));
  await expect(next(page)).toBeVisible();
});

test("SET-07 Upload an elevation grid", async ({ app, page }) => {
  await app.open();
  /* every accepted format is read and named on the tile */
  const files = [
    data("grid_elev.xyz"),
    data("grid_elev.csv"),
    path.join(SAMPLES, "gebco_2026_n12.0_s7.9_w71.6_e74.2.nc"),
    data("grid_elev.asc"),
  ];
  for (const f of files) {
    await upload(page, f);
    await expect(upName(page)).toHaveText("Elevation only");
    await expect(upSum(page)).toContainText("Elevation: " + path.basename(f));
    await expect(page.locator("#tile-upload")).toHaveClass(/\bhas-files\b/);
    await expect(alertBox(page)).toBeHidden();
    await expect(next(page)).toBeEnabled();
  }
  /* it can be opened (own data: the data-use terms come first) */
  await app.tap(page.locator("#btn-open"));
  await expect(page.locator("#terms-modal")).toBeVisible();
  await page.locator("#terms-agree").check();
  await page.locator("#terms-accept").click();
  await openDashboardNow(app, page, { click: false });
  await expect(page.locator("#tb-region")).toContainText("40 × 40 cells");
  await expect.poll(() => app.api.calls.filter((c) => c.method === "POST" && c.path === "/api/surveys/").length).toBe(1);
  expect(app.unmockedCalls()).toEqual([]);
});

test("SET-08 Upload elevation and TID grids together", async ({ app, page }) => {
  await app.open();
  await upload(page, data("grid_elev.asc"), data("grid_tid.asc"));
  await expect(upName(page)).toHaveText("Elevation + TID");
  await expect(upSum(page)).toContainText("Elevation: grid_elev.asc");
  await expect(upSum(page)).toContainText("TID: grid_tid.asc");
  await expect(alertBox(page)).toBeHidden();
  await expect(next(page)).toBeEnabled();
});

test("SET-09 Upload a TID grid alone", async ({ app, page }) => {
  await app.open();
  await upload(page, data("grid_tid.asc"));
  await expect(alertBox(page)).toBeVisible();
  await expect(page.locator("#data-alert-text")).toContainText("Add the elevation grid too");
  await expect(upName(page)).toHaveText("Elevation grid needed");
  await expect(upSum(page)).toContainText("TID: grid_tid.asc");
  await expect(next(page)).toBeDisabled();
});

test("SET-10 Upload a file that is not a grid", async ({ app, page }) => {
  await app.open();
  for (const f of ["not-a-grid.png", "broken.asc"]) {
    await upload(page, data(f));
    await expect(alertBox(page)).toBeVisible();
    await expect(page.locator("#data-alert-text")).toContainText(f + ": not a grid this planner can read");
    await expect(upName(page)).toHaveText("Upload your grids");
    await expect(page.locator("#tile-upload")).not.toHaveClass(/\bhas-files\b/);
    await expect(page.locator("#tile-clear")).toBeHidden();
    await expect(next(page)).toBeDisabled();
    await page.locator("#data-alert-close").click();
    await expect(alertBox(page)).toBeHidden();
  }
});

test("SET-11 Upload a file that is too big", async ({ app, page }, testInfo) => {
  /* a 41 MB Esri ASCII file, made here (sparse) and never committed */
  const big = testInfo.outputPath("huge_grid.asc");
  const fd = fs.openSync(big, "w");
  fs.writeSync(fd, "ncols 4000\nnrows 4000\nxllcorner 72\nyllcorner 18\ncellsize 0.001\nNODATA_value -9999\n");
  fs.ftruncateSync(fd, 41 * 1e6);
  fs.closeSync(fd);

  await app.open();
  await upload(page, big);
  await expect(alertBox(page)).toBeVisible();
  const txt = page.locator("#data-alert-text");
  await expect(txt).toContainText("huge_grid.asc is 41 MB");
  await expect(txt).toContainText("limited to 40 MB");
  await expect(upName(page)).toHaveText("Upload your grids");
  await expect(next(page)).toBeDisabled();
});

test("SET-12 Clear own files", async ({ app, page }) => {
  await app.open();
  await upload(page, data("grid_elev.asc"), data("grid_tid.asc"));
  await expect(upName(page)).toHaveText("Elevation + TID");
  const clr = page.locator("#tile-clear");
  await expect(clr).toBeVisible();
  await app.tap(clr);
  await expect(upName(page)).toHaveText("Upload your grids");
  await expect(upSum(page)).toHaveText("");
  await expect(page.locator("#tile-upload")).not.toHaveClass(/\bhas-files\b/);
  await expect(clr).toBeHidden();
  await expect(next(page)).toBeDisabled();
});

test("SET-13 Sample tiles open", async ({ app, page }) => {
  test.setTimeout(120_000);
  await app.open();
  const ids = await page.locator(".tile-sample").evaluateAll((t) => t.map((x) => x.dataset.id));
  expect(ids).toEqual(["lakshadweep", "maharashtra", "gujarat"]);
  for (const id of ids) {
    await pickSample(app, page, id);
    await expect(page.locator(".tile-sample.loaded")).toHaveCount(1);
    await openDashboardNow(app, page);
    await expect(page.locator("#tb-region")).toContainText(/cells/);
    await app.tap(page.locator("#btn-setup"));
    await expect(page.locator("#setup")).toBeVisible();
    await app.tap(page.locator('.setup-tab[data-tab="data"]'));
  }
  /* samples are never uploaded */
  expect(app.api.calls.filter((c) => c.path === "/api/surveys/")).toHaveLength(0);
  expect(app.unmockedCalls()).toEqual([]);
});
