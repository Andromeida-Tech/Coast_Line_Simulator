/* AUTH: sign-in, register and email verification (sheet "Test Cases"). */
import { test, expect } from "../fixtures/app.js";
import { json, USER, calls } from "../helpers/setup.js";

const EMAIL = "qa@example.com";

/* Failed requests (4xx) are logged by Chrome as console errors; that is expected here. */
const HTTP_ERR = [/status of 4\d\d/];

async function openSignIn(page) {
  await page.goto("/");
  await expect(page.locator("#screen-login")).toBeVisible();
  await expect(page.locator("#app-root")).toBeHidden();
}

async function fillRegister(page, { email = "new@example.com", pw = "Str0ng-pass!", pw2 = pw } = {}) {
  await page.locator("#reg-first").fill("Asha");
  await page.locator("#reg-last").fill("Patil");
  await page.locator("#reg-country").fill("India");
  await page.locator("#reg-email").fill(email);
  await page.locator("#reg-password").fill(pw);
  await page.locator("#reg-password2").fill(pw2);
}

test.describe("sign-in screen", () => {
  test.use({ signedIn: false, allowedConsole: HTTP_ERR });

  test("AUTH-01 Sign in with a correct email and password", async ({ app, page }) => {
    await openSignIn(page);
    await page.locator("#login-email").fill(EMAIL);
    await page.locator("#login-password").fill("correct-horse");
    await page.locator("#login-btn").click();

    await expect(page.locator("#auth-overlay")).toBeHidden();
    await expect(page.locator("#setup")).toBeVisible();
    await expect(page.locator('.setup-tab[data-tab="data"]')).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#user-email")).toHaveText(EMAIL);
    const login = app.api.calls.filter((c) => c.method === "POST" && c.path === "/api/login/");
    expect(login).toHaveLength(1);
    expect(app.unmockedCalls()).toEqual([]);
  });

  test.describe("wrong password", () => {
    test.use({ apiOverrides: { "/api/login/": () => json(400, { non_field_errors: ["Invalid credentials"] }) } });
    test("AUTH-02 Sign in with a wrong password", async ({ app, page }) => {
      await openSignIn(page);
      await page.locator("#login-email").fill(EMAIL);
      await page.locator("#login-password").fill("wrong-password");
      await page.locator("#login-btn").click();

      const err = page.locator("#login-error");
      await expect(err).toBeVisible();
      await expect(err).toHaveText("Invalid credentials");
      await expect(page.locator("#screen-login")).toBeVisible();
      await expect(page.locator("#app-root")).toBeHidden();
      await expect(page.locator("#login-btn")).toBeEnabled();
      await expect(page.locator("#login-btn")).toHaveText("Sign in");
      expect(await page.evaluate(() => sessionStorage.getItem("mbes_rt"))).toBeNull();
    });
  });

  test.describe("unverified email", () => {
    test.use({ apiOverrides: { "/api/login/": () => json(403, { error: "Email not verified" }) } });
    test("AUTH-03 Sign in with an email that is not verified", async ({ app, page }) => {
      await openSignIn(page);
      await page.locator("#login-email").fill("unverified@example.com");
      await page.locator("#login-password").fill("correct-horse");
      await page.locator("#login-btn").click();

      const err = page.locator("#login-error");
      await expect(err).toBeVisible();
      await expect(err).toContainText(/verif/i);
      await expect(page.locator("#screen-login")).toBeVisible();
      await expect(page.locator("#app-root")).toBeHidden();
    });
  });

  test("AUTH-04 Sign in with empty fields", async ({ app, page }) => {
    await openSignIn(page);
    await page.locator("#login-btn").click();
    const err = page.locator("#login-error");
    await expect(err).toBeVisible();
    await expect(err).toHaveText("Enter your email and password.");

    /* only one field filled: still asks, still nothing sent */
    await page.locator("#login-email").fill(EMAIL);
    await page.locator("#login-btn").click();
    await expect(err).toHaveText("Enter your email and password.");
    await page.waitForTimeout(300);
    expect(calls(app, "POST", /^\/api\/login\/$/)).toHaveLength(0);
    await expect(page.locator("#screen-login")).toBeVisible();
  });

  test("AUTH-05 Show and hide the password", async ({ app, page }) => {
    await openSignIn(page);
    const pw = page.locator("#login-password");
    const eye = page.locator("#screen-login .pw-toggle");
    await pw.fill("s3cret-value");
    await expect(pw).toHaveAttribute("type", "password");
    await expect(eye).toHaveAttribute("aria-pressed", "false");

    await eye.click();
    await expect(pw).toHaveAttribute("type", "text");
    await expect(pw).toHaveValue("s3cret-value");
    await expect(eye).toHaveAttribute("aria-pressed", "true");
    await expect(eye).toHaveAttribute("aria-label", "Hide password");

    await eye.click();
    await expect(pw).toHaveAttribute("type", "password");
    await expect(eye).toHaveAttribute("aria-pressed", "false");
    await expect(eye).toHaveAttribute("aria-label", "Show password");
    await expect(pw).toHaveValue("s3cret-value");
  });

  test("AUTH-06 Register a new account", async ({ app, page }) => {
    await openSignIn(page);
    await page.locator("#go-register").click();
    await expect(page.locator("#screen-register")).toBeVisible();
    await fillRegister(page, { email: "new@example.com" });
    await page.locator("#register-btn").click();

    await expect(page.locator("#screen-verify")).toBeVisible();
    await expect(page.locator("#verify-title")).toContainText("Check your inbox");
    await expect(page.locator("#verify-info")).toContainText("We sent a verification link to");
    await expect(page.locator("#verify-info strong")).toHaveText("new@example.com");

    const reg = app.api.calls.filter((c) => c.method === "POST" && c.path === "/api/register/");
    expect(reg).toHaveLength(1);
    await page.locator("#go-login-from-verify").click();
    await expect(page.locator("#screen-login")).toBeVisible();
  });

  test.describe("email taken", () => {
    test.use({ apiOverrides: { "/api/register/": () => json(400, { email: ["user with this email already exists."] }) } });
    test("AUTH-07 Register with an email already in use", async ({ app, page }) => {
      await openSignIn(page);
      await page.locator("#go-register").click();
      await fillRegister(page, { email: EMAIL });
      await page.locator("#register-btn").click();

      const err = page.locator("#register-error");
      await expect(err).toBeVisible();
      await expect(err).toContainText(/already exists/i);
      await expect(err).toContainText("email");
      await expect(page.locator("#screen-register")).toBeVisible();
      await expect(page.locator("#screen-verify")).toBeHidden();
    });
  });

  test.describe("weak password", () => {
    let registerCalls = 0;
    test.use({
      apiOverrides: {
        "/api/register/": () => { registerCalls++; return json(400, { password: ["This password is too short. It must contain at least 8 characters."] }); },
      },
    });
    test("AUTH-08 Register with a weak or mismatched password", async ({ app, page }) => {
      registerCalls = 0;
      await openSignIn(page);
      await page.locator("#go-register").click();
      const err = page.locator("#register-error");

      /* two different passwords: refused in the browser, nothing sent */
      await fillRegister(page, { pw: "Str0ng-pass!", pw2: "Str0ng-pass?" });
      await page.locator("#register-btn").click();
      await expect(err).toBeVisible();
      await expect(err).toHaveText("Passwords do not match.");
      expect(registerCalls).toBe(0);

      /* too short: the server's password rule is shown */
      await fillRegister(page, { pw: "abc", pw2: "abc" });
      await page.locator("#register-btn").click();
      await expect(err).toContainText("at least 8 characters");
      await expect(err).toContainText("password");
      expect(registerCalls).toBe(1);
      await expect(page.locator("#screen-register")).toBeVisible();
    });
  });

  test.describe("verify link", () => {
    test.use({
      apiOverrides: {
        "/api/verify-email/": (route, req) => {
          const t = new URL(req.url()).searchParams.get("token");
          return t === "good-token"
            ? json(200, { message: "Email verified successfully", access: "fake-access", refresh: "fresh-refresh" })
            : json(400, { error: "Invalid or expired token" });
        },
        /* once verified, the refresh token from the link works */
        "/api/token/refresh/": () => json(200, { access: "fake-access", refresh: "fresh-refresh" }),
        "/api/me/": () => json(200, USER),
      },
    });

    test("AUTH-09 Verify email from the link", async ({ app, page }) => {
      await page.goto("/?token=good-token");
      await expect(page.locator("#auth-overlay")).toBeHidden({ timeout: 10_000 });
      await expect(page.locator("#setup")).toBeVisible();
      expect(new URL(page.url()).search).toBe("");
      expect(await page.evaluate(() => sessionStorage.getItem("mbes_rt"))).toBe("fresh-refresh");
      const v = app.api.calls.filter((c) => c.path === "/api/verify-email/");
      expect(v).toHaveLength(1);
      /* the session is real: a reload stays signed in */
      await page.reload();
      await expect(page.locator("#setup")).toBeVisible();
      await expect(page.locator("#auth-overlay")).toBeHidden();
    });

    test("AUTH-10 Use an expired or wrong verification link", async ({ app, page }) => {
      await page.goto("/?token=expired-token");
      const info = page.locator("#screen-verify .auth-info");
      await expect(page.locator("#screen-verify")).toBeVisible();
      await expect(info).toContainText("Invalid or expired token");
      await expect(info).toContainText("request a new link");
      await expect(page.locator("#app-root")).toBeHidden();
      expect(new URL(page.url()).search).toBe("");
      await page.locator("#go-login-from-verify").click();
      await expect(page.locator("#screen-login")).toBeVisible();
    });
  });

  /* The server cannot be reached, or answers with something that is not JSON:
     the button must come back and a message must show (it used to stay at
     "Please wait…" until a reload). */
  test.describe("server not reachable", () => {
    /* one pattern: Playwright reads a longer array here as [value, options] */
    test.use({ allowedConsole: [/status of [45]\d\d|net::ERR_/] });

    test("AUTH-11 Sign in when the server cannot be reached", async ({ app, page }) => {
      await page.route("**/api/login/", (route) => route.abort("internetdisconnected"));
      await openSignIn(page);
      await page.locator("#login-email").fill(EMAIL);
      await page.locator("#login-password").fill("correct-horse");
      await page.locator("#login-btn").click();

      await expect(page.locator("#login-error")).toHaveText(/Could not connect to the server/);
      await expect(page.locator("#login-btn")).toBeEnabled();
      await expect(page.locator("#login-btn")).toHaveText("Sign in");
      await expect(page.locator("#screen-login")).toBeVisible();
      expect(await page.evaluate(() => sessionStorage.getItem("mbes_rt"))).toBeNull();
    });

    test("AUTH-12 Register when the server cannot be reached", async ({ app, page }) => {
      await page.route("**/api/register/", (route) => route.abort("internetdisconnected"));
      await openSignIn(page);
      await page.locator("#go-register").click();
      await fillRegister(page);
      await page.locator("#register-btn").click();

      await expect(page.locator("#register-error")).toHaveText(/Could not connect to the server/);
      await expect(page.locator("#register-btn")).toBeEnabled();
      await expect(page.locator("#register-btn")).toHaveText("Create account");
      await expect(page.locator("#screen-register")).toBeVisible();
    });

    test.describe("reply that is not JSON", () => {
      const html = () => ({ status: 502, contentType: "text/html", body: "<html><body>Bad gateway</body></html>" });
      test.use({ apiOverrides: { "/api/login/": html, "/api/register/": html } });

      test("AUTH-13 Sign in or register when the server sends an incorrect reply", async ({ app, page }) => {
        await openSignIn(page);
        await page.locator("#login-email").fill(EMAIL);
        await page.locator("#login-password").fill("correct-horse");
        await page.locator("#login-btn").click();
        await expect(page.locator("#login-error")).toHaveText(/incorrect reply \(HTTP 502\)/);
        await expect(page.locator("#login-btn")).toBeEnabled();
        await expect(page.locator("#login-btn")).toHaveText("Sign in");

        await page.locator("#go-register").click();
        await fillRegister(page);
        await page.locator("#register-btn").click();
        await expect(page.locator("#register-error")).toHaveText(/incorrect reply \(HTTP 502\)/);
        await expect(page.locator("#register-btn")).toBeEnabled();
        await expect(page.locator("#register-btn")).toHaveText("Create account");
      });
    });
  });
});
