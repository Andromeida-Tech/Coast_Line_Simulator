import { test, expect } from "../fixtures/app.js";

test.describe("setup screen", () => {
  test("loads signed in, Next waits for a tile, tile choice stays on Survey data", async ({ app, page }) => {
    await app.open();

    await expect(page.locator("#auth-overlay")).toBeHidden();
    await expect(page.locator("#user-email")).toHaveText("qa@example.com");

    const tiles = page.locator(".tile-sample");
    await expect(tiles).toHaveCount(3);
    await expect(tiles.first()).toBeVisible();

    const next = page.locator("#btn-setup-next");
    const dataTab = page.locator('.setup-tab[data-tab="data"]');
    const sonarTab = page.locator('.setup-tab[data-tab="sonar"]');
    const dataPane = page.locator('.setup-pane[data-tab="data"]');
    const sonarPane = page.locator('.setup-pane[data-tab="sonar"]');

    await expect(next).toBeVisible();
    await expect(next).toBeDisabled();
    await expect(dataTab).toHaveAttribute("aria-selected", "true");

    const tile = page.locator('.tile-sample[data-id="maharashtra"]');
    await tile.scrollIntoViewIfNeeded();
    await app.tap(tile);
    await expect(tile).toHaveClass(/\bloaded\b/, { timeout: 30_000 });

    /* choosing a tile never moves on by itself */
    await expect(dataTab).toHaveAttribute("aria-selected", "true");
    await expect(dataPane).toBeVisible();
    await expect(sonarPane).toBeHidden();
    await expect(next).toBeEnabled();

    await app.tap(next);
    await expect(sonarTab).toHaveAttribute("aria-selected", "true");
    await expect(sonarPane).toBeVisible();
    await expect(dataPane).toBeHidden();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, "horizontal page scroll").toBeLessThanOrEqual(0);

    expect(app.unmockedCalls()).toEqual([]);
  });
});
