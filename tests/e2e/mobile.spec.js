// MOB: phone layout (bottom sheet in portrait, side panel in landscape).
import { test, expect } from "../fixtures/app.js";

test.beforeEach(async ({ app }) => {
  await app.openDashboard("maharashtra");
});

test("MOB-02 Each tab opens", async ({ app, page }, info) => {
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
