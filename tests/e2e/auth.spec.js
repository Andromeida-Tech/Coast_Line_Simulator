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
      await expect(info).toContainText("send you a new link");
      await expect(page.locator("#verify-email")).toBeVisible();
      await expect(page.locator("#verify-send")).toHaveText("Send a new link");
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

/* Resend the verification email (POST /api/resend-verification/): from
   "Check your inbox" after register, from a failed verification link, and
   from the sign-in error for an unverified email. */
test.describe("new verification link", () => {
  /* one pattern: Playwright reads a longer array here as [value, options] */
  test.use({ signedIn: false, allowedConsole: [/status of [45]\d\d|net::ERR_/] });

  const RESEND = "**/api/resend-verification/";
  const resendCalls = (app) => app.api.calls.filter((c) => c.method === "POST" && c.path === "/api/resend-verification/");

  async function registerNew(page, email = "new@example.com") {
    await openSignIn(page);
    await page.locator("#go-register").click();
    await fillRegister(page, { email });
    await page.locator("#register-btn").click();
    await expect(page.locator("#screen-verify")).toBeVisible();
  }

  async function openFailedLink(page) {
    await page.route("**/api/verify-email/*", (route) => route.fulfill({
      status: 400, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ error: "Invalid or expired token" }),
    }));
    await page.goto("/?token=expired-token");
    await expect(page.locator("#screen-verify")).toBeVisible();
    await expect(page.locator("#verify-info")).toContainText("Invalid or expired token");
    await expect(page.locator("#verify-send")).toBeVisible();
  }

  test("AUTH-34 Send the verification email again from Check your inbox", async ({ app, page }) => {
    await registerNew(page);
    const btn = page.locator("#verify-resend");
    await expect(btn).toBeVisible();
    await expect(btn).toHaveText("Send the email again");
    await expect(page.locator("#verify-email")).toBeHidden();
    await expect(page.locator("#verify-send")).toBeHidden();

    /* hold the reply to see the button disabled while the request runs */
    let release;
    const held = new Promise((r) => { release = r; });
    await page.route(RESEND, async (route) => { await held; await route.fallback(); });
    const req = page.waitForRequest((r) => r.url().endsWith("/api/resend-verification/") && r.method() === "POST");
    await btn.click();
    expect((await req).postDataJSON()).toEqual({ email: "new@example.com" });
    await expect(btn).toBeDisabled();
    release();

    await expect(page.locator("#verify-status")).toHaveText(
      "We sent a new verification link to new@example.com. The link works for 24 hours.");
    await expect(btn).toBeEnabled();
    await expect(btn).toHaveText("Send the email again");
    await expect(page.locator("#verify-error")).toBeHidden();
    expect(resendCalls(app)).toHaveLength(1);
    expect(app.unmockedCalls()).toEqual([]);
  });

  test.describe("email cannot be sent", () => {
    test.use({ apiOverrides: { "/api/resend-verification/": () => json(503, { error: "Could not send the email. Try again later.", code: "email_failed" }) } });
    test("AUTH-35 Send the email again when the server cannot send it", async ({ app, page }) => {
      await registerNew(page);
      await page.locator("#verify-resend").click();
      await expect(page.locator("#verify-error")).toBeVisible();
      await expect(page.locator("#verify-error")).toHaveText("Could not send the email. Try again later.");
      await expect(page.locator("#verify-status")).toHaveText("");
      await expect(page.locator("#verify-resend")).toBeEnabled();
    });
  });

  test("AUTH-36 Ask for a new link from an expired verification link", async ({ app, page }) => {
    await openFailedLink(page);
    await expect(page.locator("#verify-info")).not.toContainText("Return to sign-in");
    await expect(page.locator("#verify-resend")).toBeHidden();
    await expect(page.locator("#go-login-from-verify")).toBeVisible();

    /* no email typed: nothing is sent */
    await page.locator("#verify-send").click();
    await expect(page.locator("#verify-error")).toHaveText("Enter your email address.");
    expect(resendCalls(app)).toHaveLength(0);

    await page.locator("#verify-email").fill("late@example.com");
    const req = page.waitForRequest((r) => r.url().endsWith("/api/resend-verification/") && r.method() === "POST");
    await page.locator("#verify-send").click();
    expect((await req).postDataJSON()).toEqual({ email: "late@example.com" });
    await expect(page.locator("#verify-status")).toHaveText(
      "We sent a new verification link to late@example.com. The link works for 24 hours.");
    await expect(page.locator("#verify-error")).toBeHidden();
    await expect(page.locator("#verify-send")).toBeEnabled();

    await page.locator("#go-login-from-verify").click();
    await expect(page.locator("#screen-login")).toBeVisible();
  });

  test("AUTH-37 Ask for a new verification link for an email with no account", async ({ app, page }) => {
    await openFailedLink(page);
    await page.locator("#verify-email").fill("nobody@example.com");
    await page.locator("#verify-send").click();
    await expect(page.locator("#verify-error")).toHaveText("There is no account with this email.");
    await expect(page.locator("#verify-status")).toHaveText("");
  });

  test.describe("verification off", () => {
    test.use({ apiOverrides: { "/api/resend-verification/": () => json(400, {
      error: "Email verification is turned off on this server. You can sign in.", code: "verification_off" }) } });
    test("AUTH-38 Ask for a new verification link when verification is turned off", async ({ app, page }) => {
      await openFailedLink(page);
      await page.locator("#verify-email").fill(EMAIL);
      await page.locator("#verify-send").click();
      await expect(page.locator("#verify-error")).toHaveText("Email verification is turned off on this server. You can sign in.");
    });
  });

  test.describe("too many requests", () => {
    test.use({ apiOverrides: { "/api/resend-verification/": () => json(429, { detail: "Request was throttled. Expected available in 3599 seconds." }) } });
    test("AUTH-39 Ask for a new verification link too many times", async ({ app, page }) => {
      await openFailedLink(page);
      await page.locator("#verify-email").fill(EMAIL);
      await page.locator("#verify-send").click();
      await expect(page.locator("#verify-error")).toHaveText("Too many requests. Try again later.");
      await expect(page.locator("#verify-send")).toBeEnabled();
    });
  });

  test("AUTH-40 Ask for a new verification link when the server cannot be reached", async ({ app, page }) => {
    await openFailedLink(page);
    await page.route(RESEND, (route) => route.abort("internetdisconnected"));
    await page.locator("#verify-email").fill(EMAIL);
    await page.locator("#verify-send").click();
    await expect(page.locator("#verify-error")).toHaveText(/Could not connect to the server/);
    await expect(page.locator("#verify-send")).toBeEnabled();
    await expect(page.locator("#verify-send")).toHaveText("Send a new link");
  });

  test.describe("sign-in, email not verified", () => {
    test.use({ apiOverrides: { "/api/login/": () => json(403, { error: "Email not verified" }) } });
    test("AUTH-41 Send a new verification link from the sign-in error", async ({ app, page }) => {
      await openSignIn(page);
      const link = page.locator("#login-resend-btn");
      await expect(link).toBeHidden();
      await page.locator("#login-email").fill("unverified@example.com");
      await page.locator("#login-password").fill("correct-horse");
      await page.locator("#login-btn").click();

      await expect(page.locator("#login-error")).toHaveText("Email not verified");
      await expect(link).toBeVisible();
      await expect(link).toHaveText("Send a new verification link");

      /* the email typed in the Email field is used */
      await page.locator("#login-email").fill("other@example.com");
      const req = page.waitForRequest((r) => r.url().endsWith("/api/resend-verification/") && r.method() === "POST");
      await link.click();
      expect((await req).postDataJSON()).toEqual({ email: "other@example.com" });
      await expect(page.locator("#login-note")).toHaveText(
        "We sent a new verification link to other@example.com. The link works for 24 hours.");
      await expect(page.locator("#login-error")).toBeHidden();
      await expect(link).toBeHidden();
      await expect(page.locator("#screen-login")).toBeVisible();
      expect(resendCalls(app)).toHaveLength(1);
    });

    test("AUTH-42 Sign-in errors other than not verified show no new-link button", async ({ app, page }) => {
      await page.route("**/api/login/", (route) => route.fulfill({
        status: 400, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ non_field_errors: ["Invalid credentials"] }),
      }));
      await openSignIn(page);
      await page.locator("#login-email").fill(EMAIL);
      await page.locator("#login-password").fill("wrong-password");
      await page.locator("#login-btn").click();
      await expect(page.locator("#login-error")).toHaveText("Invalid credentials");
      await expect(page.locator("#login-resend-btn")).toBeHidden();
    });
  });

  test.describe("register, email not sent", () => {
    const MSG = "Your account is created, but the verification email could not be sent. Select Send the email again.";
    test.use({ apiOverrides: { "/api/register/": () => json(201, { message: MSG, email: "new@example.com", email_sent: false }) } });
    test("AUTH-43 Register when the verification email could not be sent", async ({ app, page }) => {
      await registerNew(page);
      await expect(page.locator("#verify-title")).toContainText("Check your inbox");
      await expect(page.locator("#verify-info")).toHaveText(MSG);
      await expect(page.locator("#verify-info")).not.toContainText("We sent a verification link to");
      /* Send the email again works from here */
      await page.locator("#verify-resend").click();
      await expect(page.locator("#verify-status")).toHaveText(
        "We sent a new verification link to new@example.com. The link works for 24 hours.");
    });
  });
});
