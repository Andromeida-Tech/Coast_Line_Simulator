/* REC: setup page, recent data tiles (sheet "Test Cases").
   Sets come from GET /api/surveys/recent/; a tile's files download on click
   from presigned URLs (faked on s3.example.test, served from samples/). */
import { test, expect } from "../fixtures/app.js";
import { json, recentSet, downloadOverride, serveS3, sets, goSonar, pickSample } from "../helpers/setup.js";

const A = recentSet({ id: "set-a", region: "Ratnagiri shelf", daysAgo: 1, sample: "maharashtra" });
const B = recentSet({ id: "set-b", region: "Atoll survey", daysAgo: 3, sample: "lakshadweep", tid: false });
const C = recentSet({ id: "set-c", region: "", daysAgo: 6, sample: "lakshadweep" });
const ALL = [A, B, C];

const tile = (page, gid) => page.locator(`.tile-recent[data-group="${gid}"]`);
const dlCalls = (app, gid) => app.api.calls.filter((c) => c.path === `/api/surveys/sets/${gid}/download/`).length;
const pseudo = (loc, sel, which) => loc.locator(sel).evaluate((e, w) => getComputedStyle(e, w).content, which);

test.describe("recent sets", () => {
  test.use({ recentSets: sets(ALL), apiOverrides: downloadOverride(ALL) });

  test("REC-01 Recent sets from the last 7 days show", async ({ app, page }) => {
    await app.open();
    const tiles = page.locator(".tile-recent");
    await expect(tiles).toHaveCount(3);
    /* one tile per set, in the server's order (newest first) */
    expect(await tiles.evaluateAll((t) => t.map((x) => x.dataset.group))).toEqual(["set-a", "set-b", "set-c"]);
    await expect(tile(page, "set-a").locator(".tile-name")).toHaveText("Ratnagiri shelf");
    await expect(tile(page, "set-a").locator(".tile-meta")).toContainText("Uploaded yesterday");
    await expect(tile(page, "set-b").locator(".tile-meta")).toContainText("Uploaded 3 days ago");
    await expect(tile(page, "set-c").locator(".tile-meta")).toContainText("Uploaded 6 days ago · last day");
    /* no region name: the file name stands in */
    await expect(tile(page, "set-c").locator(".tile-name")).toHaveText("gebco_2026_n12.0_s7.9_w71.6_e74.2");
    await expect(tile(page, "set-a").locator(".recent-badge")).toHaveText("Elevation + TID");
    await expect(tile(page, "set-b").locator(".recent-badge")).toHaveText("Elevation only");
    /* nothing downloads until a tile is chosen */
    expect(dlCalls(app, "set-a") + dlCalls(app, "set-b") + dlCalls(app, "set-c")).toBe(0);
  });

  test("REC-02 Open a recent set", async ({ app, page }) => {
    await serveS3(page, { delay: () => 700 });
    await app.open();
    const t = tile(page, "set-a"), prog = t.locator(".recent-progress");
    await app.tap(t);
    await expect(prog).toBeVisible();
    await expect(prog).toHaveText(/Preparing…|Downloading/);
    await expect(prog).toHaveText(/Downloading \d+%/, { timeout: 10_000 });
    await expect(t).toHaveClass(/\bloaded\b/, { timeout: 30_000 });
    await expect(prog).toBeHidden();
    await expect(page.locator(".tile-recent.loaded, .tile-sample.loaded")).toHaveCount(1);
    await expect(page.locator("#in-region")).toHaveValue("Ratnagiri shelf");
    await expect(page.locator("#btn-setup-next")).toBeEnabled();
    expect(dlCalls(app, "set-a")).toBe(1);
  });

  test("REC-03 Last clicked tile wins", async ({ app, page }) => {
    await serveS3(page, { delay: (gid) => (gid === "set-a" ? 2500 : 0) });
    await app.open();
    await app.tap(tile(page, "set-a"));
    await expect(tile(page, "set-a").locator(".recent-progress")).toBeVisible();
    await app.tap(tile(page, "set-b"));
    await expect(tile(page, "set-b")).toHaveClass(/\bloaded\b/, { timeout: 30_000 });
    /* A's late answer never takes over */
    await page.waitForTimeout(3500);
    await expect(tile(page, "set-b")).toHaveClass(/\bloaded\b/);
    await expect(tile(page, "set-a")).not.toHaveClass(/\bloaded\b/);
    await expect(tile(page, "set-a")).not.toHaveClass(/\bloading\b/);
    await expect(page.locator("#in-region")).toHaveValue("Atoll survey");
    await expect(page.locator("#recent-err")).toHaveText("");
  });

  test("REC-04 Downloaded set shows ⚡ and opens at once", async ({ app, page }) => {
    const s3 = await serveS3(page);
    await app.open();
    const t = tile(page, "set-b");
    await app.tap(t);
    await expect(t).toHaveClass(/\bloaded\b/, { timeout: 30_000 });
    await pickSample(app, page, "maharashtra");
    await expect(t).not.toHaveClass(/\bloaded\b/);
    await expect(t).toHaveClass(/\bis-cached\b/);
    expect(await pseudo(t, ".tile-arrow", "::after")).toBe('"⚡"');
    await expect(t.locator(".tile-arrow")).toHaveAttribute("title", "Downloaded: opens instantly");

    const api0 = dlCalls(app, "set-b"), hits0 = s3.hits.length;
    await app.tap(t);
    await expect(t).toHaveClass(/\bloaded\b/, { timeout: 1000 });
    await expect(page.locator('.tile-sample[data-id="maharashtra"]')).not.toHaveClass(/\bloaded\b/);
    expect(dlCalls(app, "set-b")).toBe(api0);
    expect(s3.hits.length).toBe(hits0);
  });

  test("REC-05 Not yet downloaded set shows a round ↓", async ({ app, page }) => {
    await app.open();
    const t = tile(page, "set-a");
    await expect(t).not.toHaveClass(/\bis-cached\b/);
    const after = await t.locator(".tile-thumb").evaluate((e) => {
      const s = getComputedStyle(e, "::after");
      return { content: s.content, radius: s.borderTopLeftRadius, w: s.width, h: s.height };
    });
    expect(after.content).toBe('"↓"');
    expect(after.radius).toBe("50%");
    expect(after.w).toBe(after.h);
    await expect(t.locator(".tile-arrow")).toHaveAttribute("title", "Downloads when you pick it");
  });
});

const R8 = recentSet({
  id: "set-r8", region: "Saved settings", daysAgo: 2, sample: "lakshadweep", tid: false,
  sonar: { name: "QA Deep 400", frequency_khz: 400, along_track_deg: 2, across_track_deg: 120, rx_beams: 64,
           max_range_m: 150, depth_rating_m: 500, ping_cap_hz: 15, sound_speed_ms: 1510 },
  vehicle: { depth_m: 25, speed_ms: 1.2 },
});

test.describe("set with saved settings", () => {
  test.use({ recentSets: sets([R8]), apiOverrides: downloadOverride([R8]) });

  test("REC-08 Saved settings come back with a set", async ({ app, page }) => {
    await serveS3(page);
    await app.open();
    await app.tap(tile(page, "set-r8"));
    await expect(tile(page, "set-r8")).toHaveClass(/\bloaded\b/, { timeout: 30_000 });
    await expect(page.locator("#recent-note")).toContainText("Restored the settings this data was used with");
    await expect(page.locator("#recent-note")).toContainText("depth 25 m");
    await expect(page.locator("#recent-note")).toContainText("speed 1.2 m/s");
    await goSonar(app, page);
    const sel = page.locator('.sonar-card[aria-pressed="true"]');
    await expect(sel).toHaveCount(1);
    await expect(sel.locator(".tile-name")).toContainText("QA Deep 400");
    await expect(sel.locator(".tile-specs")).toHaveText("400 kHz · 64 beams · 120° swath · 150 m");
    await expect(page.locator("#p-cross")).toHaveValue("120");
    await expect(page.locator("#p-freq")).toHaveValue("400");
    await expect(page.locator("#inp-depth")).toHaveValue("25");
    await expect(page.locator("#inp-speed")).toHaveValue("1.2");
  });
});

test.describe("expired set", () => {
  let listCalls = 0;
  test.use({
    allowedConsole: [/status of 404/],
    apiOverrides: {
      /* the set is listed first; once its 7 days are up the server drops it */
      "/api/surveys/recent/": () => (++listCalls === 1 ? json(200, { days: 7, sets: [A] }) : json(200, { days: 7, sets: [] })),
      "/api/surveys/sets/*": () => json(404, { error: "This data is no longer available." }),
    },
  });

  test("REC-06 Expired set", async ({ app, page }) => {
    listCalls = 0;
    await app.open();
    await expect(tile(page, "set-a")).toBeVisible();
    await app.tap(tile(page, "set-a"));
    await expect(page.locator("#recent-err")).toHaveText(/no longer available/i);
    await expect(tile(page, "set-a")).toHaveCount(0);
    expect(listCalls).toBe(2);
    await expect(page.locator("#btn-setup-next")).toBeDisabled();
  });
});

test.describe("network drop", () => {
  test.use({
    recentSets: sets([A]),
    apiOverrides: downloadOverride([A]),
    allowedConsole: [/ERR_INTERNET_DISCONNECTED|Failed to load resource/],
  });

  test("REC-07 Download fails half way", async ({ app, page }) => {
    /* the link is handed out, then the connection drops during the file download */
    await serveS3(page, { abort: () => true });
    await app.open();
    const t = tile(page, "set-a");
    await app.tap(t);
    const err = page.locator("#recent-err");
    await expect(err).not.toHaveText("", { timeout: 15_000 });
    await expect(err).toBeVisible();
    /* the tile is back to normal */
    await expect(t).not.toHaveClass(/\bloading\b/);
    await expect(t).not.toHaveClass(/\bloaded\b/);
    await expect(t).not.toHaveAttribute("aria-busy", "true");
    await expect(t.locator(".recent-progress")).toBeHidden();
    expect(await pseudo(t, ".tile-thumb", "::after")).toBe('"↓"');
    await expect(page.locator("#btn-setup-next")).toBeDisabled();
  });
});
