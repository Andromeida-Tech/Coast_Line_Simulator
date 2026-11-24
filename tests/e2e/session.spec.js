/* SES: session handling (sheet "Test Cases").
   Sign-in state lives in sessionStorage ("mbes_rt" refresh token, per tab);
   the access token only in memory. */
import { test, expect } from "../fixtures/app.js";
import { mockApi } from "../fixtures/api-mock.js";
import { json, USER, recentSet, downloadOverride, serveS3, calls, sets } from "../helpers/setup.js";

const HTTP_ERR = [/status of 4\d\d/];

/* Sign in through the form (signedIn: false), so the stored token is the app's own. */
async function signInByForm(page) {
  await page.goto("/");
  await expect(page.locator("#screen-login")).toBeVisible();
  await page.locator("#login-email").fill(USER.email);
  await page.locator("#login-password").fill("correct-horse");
  await page.locator("#login-btn").click();
  await expect(page.locator("#setup")).toBeVisible();
  await expect(page.locator("#auth-overlay")).toBeHidden();
}

/* Back end for a real signed-in account: refresh and /api/me/ answer 200. */
const LIVE_SESSION = {
  "/api/token/refresh/": () => json(200, { access: "fake-access", refresh: "fake-refresh" }),
  "/api/me/": () => json(200, USER),
};

async function newTab(page) {
  const p2 = await page.context().newPage();
  await p2.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
  const api = await mockApi(p2, { signedIn: true });
  return { p2, api };
}

test.describe("signed in through the form", () => {
  test.use({ signedIn: false, apiOverrides: LIVE_SESSION });

  test("SES-01 Stay signed in after a reload", async ({ app, page }) => {
    await signInByForm(page);
    await page.reload();
    await expect(page.locator("#setup")).toBeVisible();
    await expect(page.locator("#auth-overlay")).toBeHidden();
    await expect(page.locator("#screen-login")).toBeHidden();
    await expect(page.locator("#user-email")).toHaveText(USER.email);
    expect(calls(app, "POST", /^\/api\/token\/refresh\/$/).length).toBeGreaterThanOrEqual(1);
  });

  test("SES-03 Signed out when the tab is closed", async ({ app, page }) => {
    await signInByForm(page);
    await page.close();                         /* close the tab… */
    const { p2, api } = await newTab(page);     /* …and open the site again */
    await p2.goto("/");
    await expect(p2.locator("#screen-login")).toBeVisible();
    await expect(p2.locator("#app-root")).toBeHidden();
    expect(api.calls.filter((c) => c.path === "/api/token/refresh/")).toHaveLength(0);
  });

  test("SES-04 New tab needs sign-in", async ({ app, page }) => {
    await signInByForm(page);
    const { p2 } = await newTab(page);
    await p2.goto("/");
    await expect(p2.locator("#screen-login")).toBeVisible();
    await expect(p2.locator("#app-root")).toBeHidden();
    /* the first tab is still signed in */
    await expect(page.locator("#setup")).toBeVisible();
    await p2.close();
  });

  test("SES-05 Sign out", async ({ app, page }) => {
    await signInByForm(page);
    const logoutReq = page.waitForRequest((r) => r.url().endsWith("/api/logout/") && r.method() === "POST");
    await page.locator("#logout-btn").click();
    const req = await logoutReq;
    expect(req.postDataJSON()).toEqual({ refresh: "fake-refresh" });
    expect(req.headers()["authorization"]).toBe("Bearer fake-access");

    await expect(page.locator("#screen-login")).toBeVisible();
    await expect(page.locator("#app-root")).toBeHidden();
    await expect(page.locator("#user-email")).toHaveText("");
    expect(await page.evaluate(() => sessionStorage.getItem("mbes_rt"))).toBeNull();

    const before = calls(app, "POST", /^\/api\/token\/refresh\/$/).length;
    await page.reload();
    await expect(page.locator("#screen-login")).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.locator("#app-root")).toBeHidden();
    expect(calls(app, "POST", /^\/api\/token\/refresh\/$/).length).toBe(before);
  });
});

test.describe("expired access token", () => {
  const SET = recentSet({ id: "g-ses02", region: "Session check" });
  let downloads = 0;
  const dl = downloadOverride([SET])["/api/surveys/sets/*"];
  test.use({
    recentSets: sets([SET]),
    allowedConsole: HTTP_ERR,
    apiOverrides: {
      /* the 30-minute access token has run out: first call 401, the retry works */
      "/api/surveys/sets/*": (route, req) => (++downloads === 1 ? json(401, { detail: "Given token not valid for any token type" }) : dl(route, req)),
    },
  });

  test("SES-02 Keep working past 30 minutes", async ({ app, page }) => {
    downloads = 0;
    await serveS3(page);
    await app.open();
    const refreshBefore = calls(app, "POST", /^\/api\/token\/refresh\/$/).length;
    const tile = page.locator('.tile-recent[data-group="g-ses02"]');
    await app.tap(tile);
    await expect(tile).toHaveClass(/\bloaded\b/, { timeout: 30_000 });

    expect(downloads).toBe(2);
    expect(calls(app, "POST", /^\/api\/token\/refresh\/$/).length).toBe(refreshBefore + 1);
    await expect(page.locator("#auth-overlay")).toBeHidden();
    await expect(page.locator("#recent-err")).toHaveText("");
    await expect(page.locator("#btn-setup-next")).toBeEnabled();
  });
});

test.describe("refresh token expired", () => {
  const SET = recentSet({ id: "g-ses06" });
  let refreshes = 0;
  test.use({
    recentSets: sets([SET]),
    allowedConsole: HTTP_ERR,
    apiOverrides: {
      /* boot works; 7 days later the refresh token is refused */
      "/api/token/refresh/": () => (++refreshes === 1 ? json(200, { access: "fake-access", refresh: "fake-refresh" }) : json(401, { detail: "Token is invalid or expired", code: "token_not_valid" })),
      "/api/surveys/sets/*": () => json(401, { detail: "Given token not valid for any token type" }),
    },
  });

  test("SES-06 Session ends after 7 days without use", async ({ app, page }) => {
    refreshes = 0;
    await app.open();
    await app.tap(page.locator('.tile-recent[data-group="g-ses06"]'));
    await expect(page.locator("#screen-login")).toBeVisible();
    await expect(page.locator("#app-root")).toBeHidden();
    expect(refreshes).toBe(2);
    expect(await page.evaluate(() => sessionStorage.getItem("mbes_rt"))).toBeNull();
  });
});
