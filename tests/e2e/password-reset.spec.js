/* AUTH: forgot password and reset password (sheet "Test Cases").
   AUTH-13 is already used in auth.spec.js, so these start at AUTH-14.
   Email on:  AUTH-14, 15, 17 (forgot screen), 18-20 (reset link), 21 (phone).
   Email off (request + administrator approval): AUTH-16, 22-25.
   Later additions: AUTH-26 (unknown email), 27-28 (cancel), 29 (email-off texts),
   30-31 (approved request whose reset token expired), 32 (no local-test link),
   33 (sign-in note). */
import { test, expect } from "../fixtures/app.js";
import { json, calls } from "../helpers/setup.js";

const EMAIL = "qa@example.com";
const NEW_PW = "N3w-harbour-pass";
const DONE = "Your password is changed. Sign in with the new password.";
const HINT_ON = "Enter the email of your account. We will send you a link to set a new password.";
const HINT_OFF = "Enter the email of your account. An administrator must approve the request.";
const NO_ACCOUNT = "There is no account with this email.";
const LOGIN_REQ = "You have a password reset request. Check it";

/* Failed requests (4xx) and aborted ones are logged by Chrome as console errors. */
const HTTP_ERR = [/status of [45]\d\d|net::ERR_/];

async function openSignIn(page) {
  await page.goto("/");
  await expect(page.locator("#screen-login")).toBeVisible();
}

async function openForgot(page) {
  await openSignIn(page);
  await page.locator("#go-forgot").click();
  await expect(page.locator("#screen-forgot")).toBeVisible();
}

/* the reset link from the email; the token must leave the address bar at once */
async function openResetLink(page, token = "good-token") {
  await page.goto("/?reset=" + token);
  await expect(page.locator("#screen-reset")).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
}

/* records the body of every POST to the confirm endpoint */
function confirmRecorder(answer) {
  const bodies = [];
  const handler = (route, req) => { const b = req.postDataJSON(); bodies.push(b); return answer(b); };
  return { bodies, handler };
}

test.describe("forgot password", () => {
  test.use({ signedIn: false, allowedConsole: HTTP_ERR });

  test("AUTH-14 Forgot password link opens the reset screen", async ({ app, page }) => {
    await openSignIn(page);
    await page.locator("#login-email").fill(EMAIL);
    await page.locator("#go-forgot").click();

    await expect(page.locator("#screen-forgot")).toBeVisible();
    await expect(page.locator("#screen-login")).toBeHidden();
    await expect(page.locator("#forgot-title")).toHaveText("Reset your password");
    await expect(page.locator("#forgot-title")).toBeFocused();
    /* the email typed on sign-in comes along */
    const email = page.locator("#forgot-email");
    await expect(email).toHaveValue(EMAIL);
    await expect(email).toHaveAttribute("inputmode", "email");
    await expect(email).toHaveAttribute("autocomplete", "email");
    await expect(email).toHaveAttribute("autocapitalize", "off");
    await expect(email).toHaveAttribute("spellcheck", "false");
    await expect(page.locator("#screen-forgot").getByLabel("Email")).toHaveId("forgot-email");
    await expect(page.locator("#forgot-btn")).toHaveText("Send reset link");
    await expect(page.locator("#forgot-hint")).toHaveText(HINT_ON);
    /* the server is asked whether it can send email; it can, so no note */
    await expect.poll(() => calls(app, "GET", /^\/api\/password-reset\/$/).length).toBe(1);
    await expect(page.locator("#forgot-off")).toBeHidden();

    /* Esc changes nothing */
    await page.keyboard.press("Escape");
    await expect(page.locator("#screen-forgot")).toBeVisible();

    await page.locator("#forgot-back").click();
    await expect(page.locator("#screen-login")).toBeVisible();
    await expect(page.locator("#login-email")).toHaveValue(EMAIL);
    expect(app.unmockedCalls()).toEqual([]);
  });

  test.describe("email on", () => {
    let release;
    test.use({
      apiOverrides: {
        "/api/password-reset/": async (route, req) => {
          if (req.method() === "GET") return json(200, { email_enabled: true });
          await new Promise((r) => { release = r; });   /* hold the reply to see the busy button */
          return json(200, { message: "We sent a link to someone@example.com. The link works for 1 hour.", email_enabled: true });
        },
      },
    });

    test("AUTH-15 Reset link sent (email on)", async ({ app, page }) => {
      await openForgot(page);
      await page.locator("#forgot-email").fill("someone@example.com");
      await page.locator("#forgot-btn").click();

      await expect(page.locator("#forgot-btn")).toBeDisabled();
      await expect(page.locator("#forgot-btn")).toHaveText("Please wait…");
      await expect.poll(() => typeof release).toBe("function");
      release();

      const status = page.locator("#forgot-status");
      await expect(status).toHaveText(
        "We sent a link to someone@example.com to reset your password. " +
        "The link works for 1 hour. Check your spam folder too.");
      await expect(status).toHaveAttribute("aria-live", "polite");
      await expect(page.locator("#forgot-email")).toBeHidden();
      await expect(page.locator("#forgot-btn")).toBeHidden();
      await expect(page.locator("#forgot-error")).toBeHidden();
      expect(calls(app, "POST", /^\/api\/password-reset\/$/)).toHaveLength(1);

      await page.locator("#forgot-back").click();
      await expect(page.locator("#screen-login")).toBeVisible();

      /* opening it again starts with a fresh form */
      await page.locator("#go-forgot").click();
      await expect(page.locator("#forgot-email")).toBeVisible();
      await expect(page.locator("#forgot-btn")).toBeEnabled();
      await expect(status).toBeHidden();
    });
  });

  test.describe("errors", () => {
    let mode = "throttled";
    test.use({
      apiOverrides: {
        "/api/password-reset/": (route, req) => {
          if (req.method() === "GET") return json(200, { email_enabled: true });
          if (mode === "throttled") return json(429, { error: "Too many requests. Try again later." });
          if (mode === "bad400") return json(400, { error: "Enter your email address." });
          return route.abort("internetdisconnected");
        },
      },
    });

    test("AUTH-17 Empty email, too many requests, no network", async ({ app, page }) => {
      mode = "throttled";
      await openForgot(page);
      const err = page.locator("#forgot-error");
      const btn = page.locator("#forgot-btn");

      /* empty: asked in the browser, nothing sent */
      await page.locator("#forgot-email").fill("");
      await btn.click();
      await expect(err).toBeVisible();
      await expect(err).toHaveText("Enter your email address.");
      await page.waitForTimeout(200);
      expect(calls(app, "POST", /^\/api\/password-reset\/$/)).toHaveLength(0);

      /* 429 from the server (Enter key sends too) */
      await page.locator("#forgot-email").fill(EMAIL);
      await page.locator("#forgot-email").press("Enter");
      await expect(err).toHaveText("Too many requests. Try again later.");
      await expect(btn).toBeEnabled();
      await expect(btn).toHaveText("Send reset link");

      /* no reply at all */
      mode = "offline";
      await btn.click();
      await expect(err).toHaveText("Could not reach the server. Check your connection and try again.");
      await expect(btn).toBeEnabled();
      await expect(btn).toHaveText("Send reset link");
      await expect(page.locator("#forgot-email")).toBeVisible();
      await expect(page.locator("#forgot-status")).toBeHidden();

      /* the server's own 400 */
      mode = "bad400";
      await page.locator("#forgot-email").fill("not-an-email");
      await btn.click();
      await expect(err).toHaveText("Enter your email address.");
      await expect(btn).toBeEnabled();
    });
  });

  /* default mock: an email starting with "nobody" has no account (404 no_account) */
  test("AUTH-26 Unknown email shows an error and saves nothing (email on)", async ({ app, page }) => {
    await openForgot(page);
    await page.locator("#forgot-email").fill("nobody@example.com");
    await page.locator("#forgot-btn").click();
    await expect(page.locator("#forgot-error")).toHaveText(NO_ACCOUNT);
    await expect(page.locator("#forgot-email")).toBeVisible();
    await expect(page.locator("#forgot-email")).toHaveValue("nobody@example.com");
    await expect(page.locator("#forgot-btn")).toBeEnabled();
    await expect(page.locator("#forgot-btn")).toHaveText("Send reset link");
    await expect(page.locator("#forgot-status")).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem("mbes_reset_req"))).toBeNull();
    expect(app.unmockedCalls()).toEqual([]);
  });
});

test.describe("reset link", () => {
  test.use({ signedIn: false, allowedConsole: HTTP_ERR });

  test.describe("good link", () => {
    const rec = confirmRecorder(() => json(200, { message: DONE }));
    test.use({ apiOverrides: { "/api/password-reset/confirm/": rec.handler } });

    test("AUTH-18 Set a new password from the link", async ({ app, page }) => {
      rec.bodies.length = 0;
      await openResetLink(page, "good-token");
      await expect(page.locator("#reset-title")).toHaveText("Set a new password");
      await expect(page.locator("#reset-title")).toBeFocused();
      await expect(page.locator("#reset-hint")).toContainText("At least 8 characters");
      for (const id of ["#reset-password", "#reset-password2"]) {
        await expect(page.locator(id)).toHaveAttribute("autocomplete", "new-password");
        await expect(page.locator(id)).toHaveAttribute("type", "password");
      }
      const reset = page.locator("#screen-reset");
      await expect(reset.getByLabel("New password", { exact: true })).toHaveId("reset-password");
      await expect(reset.getByLabel("Repeat new password")).toHaveId("reset-password2");

      /* the eye works like on the other screens */
      const eye = page.locator("#screen-reset .pw-toggle").first();
      await page.locator("#reset-password").fill(NEW_PW);
      await eye.click();
      await expect(page.locator("#reset-password")).toHaveAttribute("type", "text");
      await eye.click();
      await expect(page.locator("#reset-password")).toHaveAttribute("type", "password");

      await page.locator("#reset-password2").fill(NEW_PW);
      await page.locator("#reset-btn").click();

      await expect(page.locator("#screen-login")).toBeVisible();
      const note = page.locator("#login-note");
      await expect(note).toHaveText(DONE);
      await expect(note).toHaveAttribute("role", "status");
      await expect(page.locator("#login-title")).toBeFocused();
      await expect(page.locator("#login-email")).toHaveValue("");
      expect(rec.bodies).toEqual([{ token: "good-token", password: NEW_PW, password2: NEW_PW }]);
      expect(new URL(page.url()).search).toBe("");

      /* the note stays until the user types */
      await page.waitForTimeout(300);
      await expect(note).toBeVisible();
      await page.locator("#login-email").type("q");
      await expect(note).toBeHidden();
      expect(app.unmockedCalls()).toEqual([]);
    });

    test("AUTH-18 Address bar keeps other parts of the link", async ({ app, page }) => {
      await page.goto("/?reset=good-token#top");
      await expect(page.locator("#screen-reset")).toBeVisible();
      const u = new URL(page.url());
      expect(u.search).toBe("");
      expect(u.hash).toBe("#top");
      expect(page.url()).not.toContain("good-token");
    });
  });

  test.describe("signed in in this tab", () => {
    test.use({ signedIn: true, apiOverrides: { "/api/password-reset/confirm/": () => json(200, { message: DONE }) } });
    test("AUTH-18 Reset link signs out the session in this tab first", async ({ app, page }) => {
      await openResetLink(page, "good-token");
      expect(await page.evaluate(() => sessionStorage.getItem("mbes_rt"))).toBeNull();
      await expect(page.locator("#app-root")).toBeHidden();
      expect(calls(app, "POST", /^\/api\/token\/refresh\/$/)).toHaveLength(0);
    });
  });

  test.describe("expired link", () => {
    const rec = confirmRecorder(() => json(400, { error: "Invalid or expired token.", code: "invalid_token" }));
    test.use({ apiOverrides: { "/api/password-reset/confirm/": rec.handler } });

    test("AUTH-19 Expired or used link", async ({ app, page }) => {
      rec.bodies.length = 0;
      await openResetLink(page, "old-token");
      await page.locator("#reset-password").fill(NEW_PW);
      await page.locator("#reset-password2").fill(NEW_PW);
      await page.locator("#reset-password2").press("Enter");

      const expired = page.locator("#reset-expired");
      await expect(expired).toBeVisible();
      await expect(expired).toHaveText("This reset link is not valid or has expired.");
      await expect(page.locator("#reset-password")).toBeHidden();
      await expect(page.locator("#reset-btn")).toBeHidden();
      expect(rec.bodies).toHaveLength(1);

      await page.locator("#reset-new-link").click();
      await expect(page.locator("#screen-forgot")).toBeVisible();
      await expect(page.locator("#forgot-email")).toBeVisible();
      await expect(page.locator("#forgot-btn")).toBeEnabled();
    });
  });

  test.describe("password problems", () => {
    let answer = "mismatch";
    const rec = confirmRecorder(() => answer === "mismatch"
      ? json(400, { error: "The passwords do not match.", code: "mismatch" })
      : json(400, { error: "This password is too common.", code: "weak_password" }));
    test.use({ apiOverrides: { "/api/password-reset/confirm/": rec.handler } });

    test("AUTH-20 Passwords do not match or password is weak", async ({ app, page }) => {
      rec.bodies.length = 0;
      await openResetLink(page);
      const err = page.locator("#reset-error");
      const p1 = page.locator("#reset-password"), p2 = page.locator("#reset-password2");

      /* empty, then different: refused in the browser, nothing sent */
      await page.locator("#reset-btn").click();
      await expect(err).toHaveText("Enter the new password in both fields.");
      await p1.fill(NEW_PW);
      await p2.fill(NEW_PW + "x");
      await page.locator("#reset-btn").click();
      await expect(err).toHaveText("The passwords do not match.");
      await page.waitForTimeout(200);
      expect(rec.bodies).toHaveLength(0);

      /* the server's own mismatch check */
      answer = "mismatch";
      await p2.fill(NEW_PW);
      await page.locator("#reset-btn").click();
      await expect.poll(() => rec.bodies.length).toBe(1);
      await expect(err).toHaveText("The passwords do not match.");

      /* weak password: the server's words, fields kept */
      answer = "weak";
      await p1.fill("password1");
      await p2.fill("password1");
      await page.locator("#reset-btn").click();
      await expect(err).toHaveText("This password is too common.");
      await expect(p1).toHaveValue("password1");
      await expect(p2).toHaveValue("password1");
      await expect(page.locator("#reset-btn")).toBeEnabled();
      await expect(page.locator("#reset-btn")).toHaveText("Change password");
      await expect(page.locator("#screen-reset")).toBeVisible();
      expect(rec.bodies).toHaveLength(2);
    });
  });
});

/* Email off: the request waits for an administrator. The server answers
   /api/password-reset/status/ with `state.status` (or fails, see `state.fail`). */
const REQ_KEY = "mbes_reset_req";
const SENT = "Request sent. An administrator must approve it. You can close this page. " +
  "Come back to Forgot password on this browser and device to set a new password.";
/* Each send makes a new request: rc-secret-1, rc-secret-2, ... An email starting
   with "nobody" has no account. `state.confirm` is a queue of answers for the
   confirm endpoint (empty: success). */
const state = { status: "pending", fail: null, token: "approved-token", sends: 0, confirm: [],
  statusBodies: [], confirmBodies: [], cancelBodies: [] };
const EXPIRED_TOKEN = { error: "Invalid or expired token.", code: "invalid_token" };
const emailOff = {
  "/api/password-reset/": (route, req) => {
    if (req.method() === "GET") return json(200, { email_enabled: false });
    if (/^nobody/i.test(req.postDataJSON().email || "")) return json(404, { error: NO_ACCOUNT, code: "no_account" });
    state.sends += 1;
    return json(200, { email_enabled: false, request_code: "rc-secret-" + state.sends,
      message: "Your request is sent. An administrator must approve it. Come back to Forgot password on this browser to check." });
  },
  "/api/password-reset/status/": (route, req) => {
    state.statusBodies.push(req.postDataJSON());
    if (state.fail === "offline") return route.abort("internetdisconnected");
    if (state.fail === "throttled") return json(429, { error: "Too many requests. Try again later." });
    return json(200, state.status === "approved" ? { status: "approved", token: state.token } : { status: state.status });
  },
  "/api/password-reset/cancel/": (route, req) => { state.cancelBodies.push(req.postDataJSON()); return json(200, { status: "cancelled" }); },
  "/api/password-reset/confirm/": (route, req) => {
    state.confirmBodies.push(req.postDataJSON());
    const a = state.confirm.shift();
    return a ? json(400, a) : json(200, { message: DONE });
  },
};
const readReq = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), REQ_KEY);
async function seedReq(page, { sentAt = Date.now(), email = EMAIL } = {}) {
  await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)),
    [REQ_KEY, { email, request_code: "rc-secret-1", sent_at: sentAt }]);
}

test.describe("email off: request and approval", () => {
  test.use({ signedIn: false, allowedConsole: HTTP_ERR, apiOverrides: emailOff });
  test.beforeEach(() => {
    Object.assign(state, { status: "pending", fail: null, token: "approved-token", sends: 0, confirm: [],
      statusBodies: [], confirmBodies: [], cancelBodies: [] });
  });

  test("AUTH-16 Reset when email is off: send a request and wait for approval", async ({ app, page }) => {
    await openForgot(page);
    const off = page.locator("#forgot-off");
    await expect(off).toHaveText("Password reset by email is turned off on this server. Send a request. An administrator must approve it.");
    await expect(page.locator("#forgot-btn")).toHaveText("Send request");
    await page.locator("#forgot-email").fill(EMAIL);
    await page.locator("#forgot-btn").click();

    const status = page.locator("#forgot-status");
    await expect(status).toHaveText(SENT);
    await expect(page.locator("#forgot-check")).toBeVisible();
    await expect(page.locator("#forgot-email")).toBeHidden();
    const saved = await readReq(page);
    expect(saved).toMatchObject({ email: EMAIL, request_code: "rc-secret-1" });
    expect(Date.now() - saved.sent_at).toBeLessThan(60_000);

    /* sign-in shows the waiting request */
    await page.locator("#forgot-back").click();
    await expect(page.locator("#login-req")).toBeVisible();
    await expect(page.locator("#login-req")).toHaveText(LOGIN_REQ);

    /* later, in a new visit: the screen asks the server about the request */
    await page.reload();
    await expect(page.locator("#login-req")).toBeVisible();
    await page.locator("#login-req-check").click();
    await expect(page.locator("#screen-forgot")).toBeVisible();
    await expect(status).toHaveText(`Your request for ${EMAIL} is waiting for approval.`);
    await expect(page.locator("#forgot-check")).toBeVisible();
    await expect(page.locator("#forgot-cancel")).toHaveText("Cancel this request");
    expect(state.statusBodies).toEqual([{ request_code: "rc-secret-1" }]);

    /* Check now asks again */
    await page.locator("#forgot-check").click();
    await expect.poll(() => state.statusBodies.length).toBe(2);
    await expect(status).toHaveText(`Your request for ${EMAIL} is waiting for approval.`);
    await expect(page.locator("#forgot-check")).toBeEnabled();
    expect(await readReq(page)).not.toBeNull();
    expect(app.unmockedCalls()).toEqual([]);
  });

  test("AUTH-22 Approved request: set a new password", async ({ app, page }) => {
    await openSignIn(page);
    await seedReq(page);
    state.status = "approved";
    await page.locator("#go-forgot").click();

    await expect(page.locator("#screen-reset")).toBeVisible();
    await expect(page.locator("#reset-note")).toHaveText("Your request was approved. Set a new password.");
    await expect(page.locator("#reset-title")).toBeFocused();
    await page.locator("#reset-password").fill(NEW_PW);
    await page.locator("#reset-password2").fill(NEW_PW);
    await page.locator("#reset-btn").click();

    await expect(page.locator("#screen-login")).toBeVisible();
    await expect(page.locator("#login-note")).toHaveText(DONE);
    expect(state.confirmBodies).toEqual([{ token: "approved-token", password: NEW_PW, password2: NEW_PW }]);
    expect(await readReq(page)).toBeNull();
    await expect(page.locator("#login-req")).toBeHidden();
  });

  test("AUTH-23 Rejected or expired request", async ({ app, page }) => {
    await openSignIn(page);
    const status = page.locator("#forgot-status");

    await seedReq(page);
    state.status = "rejected";
    await page.locator("#go-forgot").click();
    await expect(status).toHaveText("Your request was not approved. Contact your administrator.");
    await expect(page.locator("#forgot-again")).toHaveText("Send a new request");
    await expect(page.locator("#forgot-check")).toBeHidden();
    expect(await readReq(page)).toBeNull();
    await page.locator("#forgot-again").click();
    await expect(page.locator("#forgot-email")).toBeVisible();
    await expect(page.locator("#forgot-btn")).toBeVisible();
    await expect(status).toBeHidden();

    await page.locator("#forgot-back").click();
    await seedReq(page);
    state.status = "expired";
    await page.locator("#go-forgot").click();
    await expect(status).toHaveText("Your request has expired. Send a new request.");
    await expect(page.locator("#forgot-again")).toBeVisible();
    expect(await readReq(page)).toBeNull();

    /* used: the request is gone and the normal form shows */
    await page.locator("#forgot-back").click();
    await seedReq(page);
    state.status = "used";
    await page.locator("#go-forgot").click();
    await expect(page.locator("#forgot-email")).toBeVisible();
    await expect(status).toBeHidden();
    await expect.poll(() => readReq(page)).toBeNull();
  });

  test("AUTH-24 Cancel a request that waits for approval", async ({ app, page }) => {
    await openSignIn(page);
    await seedReq(page);
    await page.locator("#go-forgot").click();
    await expect(page.locator("#forgot-status")).toContainText("is waiting for approval");
    await page.locator("#forgot-cancel").click();
    await expect(page.locator("#forgot-email")).toBeVisible();
    await expect(page.locator("#forgot-btn")).toHaveText("Send request");
    await expect(page.locator("#forgot-cancel")).toBeHidden();
    expect(await readReq(page)).toBeNull();
    await page.locator("#forgot-back").click();
    await expect(page.locator("#login-req")).toBeHidden();
  });

  test("AUTH-25 Request check fails, or the request is too old", async ({ app, page }) => {
    await openSignIn(page);
    const err = page.locator("#forgot-error");

    await seedReq(page);
    state.fail = "offline";
    await page.locator("#go-forgot").click();
    await expect(err).toHaveText("Could not reach the server. Check your connection and try again.");
    await expect(page.locator("#forgot-check")).toBeVisible();
    expect(await readReq(page)).not.toBeNull();

    state.fail = "throttled";
    await page.locator("#forgot-check").click();
    await expect(err).toHaveText("Too many requests. Try again later.");
    await expect(page.locator("#forgot-check")).toBeEnabled();
    expect(await readReq(page)).not.toBeNull();

    /* the server answers again */
    state.fail = null;
    await page.locator("#forgot-check").click();
    await expect(err).toBeHidden();
    await expect(page.locator("#forgot-status")).toContainText("is waiting for approval");

    /* older than 7 days: dropped without asking the server */
    await page.locator("#forgot-back").click();
    await seedReq(page, { sentAt: Date.now() - 8 * 86400000 });
    const asked = state.statusBodies.length;
    await page.locator("#go-forgot").click();
    await expect(page.locator("#forgot-email")).toBeVisible();
    expect(await readReq(page)).toBeNull();
    expect(state.statusBodies.length).toBe(asked);
  });

  test("AUTH-26 Unknown email shows an error and saves nothing (email off)", async ({ app, page }) => {
    await openForgot(page);
    await expect(page.locator("#forgot-btn")).toHaveText("Send request");
    await page.locator("#forgot-email").fill("nobody@example.com");
    await page.locator("#forgot-btn").click();
    await expect(page.locator("#forgot-error")).toHaveText(NO_ACCOUNT);
    await expect(page.locator("#forgot-email")).toBeVisible();
    await expect(page.locator("#forgot-btn")).toBeEnabled();
    await expect(page.locator("#forgot-btn")).toHaveText("Send request");
    await expect(page.locator("#forgot-status")).toBeHidden();
    await expect(page.locator("#forgot-check")).toBeHidden();
    expect(await readReq(page)).toBeNull();
    expect(state.sends).toBe(0);
    await page.locator("#forgot-back").click();
    await expect(page.locator("#login-req")).toBeHidden();
  });

  test("AUTH-27 Cancel this request tells the server", async ({ app, page }) => {
    await openSignIn(page);
    await seedReq(page);
    await page.locator("#go-forgot").click();
    await expect(page.locator("#forgot-status")).toContainText("is waiting for approval");
    await page.locator("#forgot-cancel").click();
    await expect(page.locator("#forgot-email")).toBeVisible();
    expect(state.cancelBodies).toEqual([{ request_code: "rc-secret-1" }]);
    expect(await readReq(page)).toBeNull();
    expect(calls(app, "POST", /^\/api\/password-reset\/cancel\/$/)).toHaveLength(1);
    expect(app.unmockedCalls()).toEqual([]);
  });

  test.describe("cancel without a reply", () => {
    test.use({ apiOverrides: { ...emailOff, "/api/password-reset/cancel/": (route) => route.abort("internetdisconnected") } });
    test("AUTH-27 Cancel this request works when the server cannot be reached", async ({ app, page }) => {
      await openSignIn(page);
      await seedReq(page);
      await page.locator("#go-forgot").click();
      await expect(page.locator("#forgot-cancel")).toBeVisible();
      await page.locator("#forgot-cancel").click();
      await expect(page.locator("#forgot-email")).toBeVisible();
      await expect(page.locator("#forgot-error")).toBeHidden();
      expect(await readReq(page)).toBeNull();
    });
  });

  test("AUTH-28 Send a request again right after Cancel", async ({ app, page }) => {
    await openForgot(page);
    await page.locator("#forgot-email").fill(EMAIL);
    await page.locator("#forgot-btn").click();
    await expect(page.locator("#forgot-status")).toHaveText(SENT);
    expect(await readReq(page)).toMatchObject({ request_code: "rc-secret-1" });

    /* back later: still waiting; cancel it */
    await page.locator("#forgot-back").click();
    await page.locator("#login-req-check").click();
    await expect(page.locator("#forgot-cancel")).toBeVisible();
    await page.locator("#forgot-cancel").click();
    await expect(page.locator("#forgot-email")).toBeVisible();
    expect(state.cancelBodies).toEqual([{ request_code: "rc-secret-1" }]);

    /* a second Send at once (no 60-second wait) saves the new code */
    await page.locator("#forgot-email").fill(EMAIL);
    await page.locator("#forgot-btn").click();
    await expect(page.locator("#forgot-status")).toHaveText(SENT);
    expect(await readReq(page)).toMatchObject({ email: EMAIL, request_code: "rc-secret-2" });

    /* Check now works with the new code */
    state.statusBodies = [];
    await page.locator("#forgot-check").click();
    await expect(page.locator("#forgot-status")).toHaveText(`Your request for ${EMAIL} is waiting for approval.`);
    expect(state.statusBodies).toEqual([{ request_code: "rc-secret-2" }]);
    state.status = "approved";
    await page.locator("#forgot-check").click();
    await expect(page.locator("#screen-reset")).toBeVisible();
    expect(state.statusBodies.at(-1)).toEqual({ request_code: "rc-secret-2" });
  });

  test("AUTH-29 Email off: hint and button text match the request flow", async ({ app, page }) => {
    await openForgot(page);
    await expect(page.locator("#forgot-off")).toBeVisible();
    await expect(page.locator("#forgot-hint")).toHaveText(HINT_OFF);
    await expect(page.locator("#forgot-hint")).not.toContainText("link");
    await expect(page.locator("#forgot-btn")).toHaveText("Send request");
    /* still so after an error and after Cancel */
    await page.locator("#forgot-email").fill("nobody@example.com");
    await page.locator("#forgot-btn").click();
    await expect(page.locator("#forgot-error")).toHaveText(NO_ACCOUNT);
    await expect(page.locator("#forgot-hint")).toHaveText(HINT_OFF);
    await expect(page.locator("#forgot-btn")).toHaveText("Send request");
    await page.locator("#forgot-email").fill(EMAIL);
    await page.locator("#forgot-btn").click();
    await expect(page.locator("#forgot-status")).toHaveText(SENT);
    await page.locator("#forgot-back").click();
    await page.locator("#login-req-check").click();
    await page.locator("#forgot-cancel").click();
    await expect(page.locator("#forgot-hint")).toHaveText(HINT_OFF);
    await expect(page.locator("#forgot-btn")).toHaveText("Send request");
  });

  test("AUTH-30 Approved request: the reset token expired, the request is still approved", async ({ app, page }) => {
    await openSignIn(page);
    await seedReq(page);
    state.status = "approved";
    await page.locator("#go-forgot").click();
    await expect(page.locator("#screen-reset")).toBeVisible();

    /* the page stayed open past the token's hour: the server has a new token */
    state.confirm = [EXPIRED_TOKEN];
    state.token = "fresh-token";
    await page.locator("#reset-password").fill(NEW_PW);
    await page.locator("#reset-password2").fill(NEW_PW);
    await page.locator("#reset-btn").click();
    await expect(page.locator("#reset-error")).toHaveText("The page was open too long. Try again.");
    await expect(page.locator("#reset-password")).toBeVisible();
    await expect(page.locator("#reset-password")).toHaveValue(NEW_PW);
    await expect(page.locator("#reset-btn")).toBeEnabled();
    await expect(page.locator("#reset-expired")).toBeHidden();
    await expect(page.locator("#reset-new-link")).toBeHidden();
    expect(state.statusBodies).toEqual([{ request_code: "rc-secret-1" }, { request_code: "rc-secret-1" }]);
    expect(await readReq(page)).not.toBeNull();

    await page.locator("#reset-btn").click();
    await expect(page.locator("#screen-login")).toBeVisible();
    await expect(page.locator("#login-note")).toHaveText(DONE);
    expect(state.confirmBodies.map((b) => b.token)).toEqual(["approved-token", "fresh-token"]);
    expect(await readReq(page)).toBeNull();
    await expect(page.locator("#login-req")).toBeHidden();
  });

  for (const [st, text] of [
    ["expired", "Your request has expired. Send a new request."],
    ["rejected", "Your request was not approved. Contact your administrator."],
    ["cancelled", "This request was cancelled. Send a new request."],
    ["used", "This request was already used. Send a new request."],
  ]) {
    test(`AUTH-31 Approved request: the reset token expired, the request is now ${st}`, async ({ app, page }) => {
      await openSignIn(page);
      await seedReq(page);
      state.status = "approved";
      await page.locator("#go-forgot").click();
      await expect(page.locator("#screen-reset")).toBeVisible();

      state.confirm = [EXPIRED_TOKEN];
      state.status = st;
      await page.locator("#reset-password").fill(NEW_PW);
      await page.locator("#reset-password2").fill(NEW_PW);
      await page.locator("#reset-btn").click();
      await expect(page.locator("#reset-expired")).toHaveText(text);
      const again = page.locator("#reset-new-link");
      await expect(again).toBeVisible();
      await expect(again).toHaveText("Send a new request");
      await expect(page.locator("#reset-password")).toBeHidden();
      await expect(page.locator("#reset-btn")).toBeHidden();
      await expect(page.locator("#screen-reset")).not.toContainText("Send a new link");
      expect(await readReq(page)).toBeNull();

      await again.click();
      await expect(page.locator("#screen-forgot")).toBeVisible();
      await expect(page.locator("#forgot-email")).toBeVisible();
      await expect(page.locator("#forgot-btn")).toHaveText("Send request");
    });
  }

  test("AUTH-33 Sign-in note for a saved request is neutral", async ({ app, page }) => {
    await openSignIn(page);
    await seedReq(page);
    await page.reload();
    const note = page.locator("#login-req");
    await expect(note).toBeVisible();
    await expect(note).toHaveText(LOGIN_REQ);
    await expect(note).not.toContainText("waiting");
    await expect(note).not.toContainText("approv");
    /* the request may already be approved: the note leads straight to it */
    state.status = "approved";
    await page.locator("#login-req-check").click();
    await expect(page.locator("#screen-reset")).toBeVisible();
  });
});

test.describe("no local-test link", () => {
  /* an old server reply with a dev_token and no request_code */
  test.use({ signedIn: false, allowedConsole: HTTP_ERR, apiOverrides: {
    "/api/password-reset/": (route, req) => req.method() === "GET"
      ? json(200, { email_enabled: false })
      : json(200, { email_enabled: false, dev_token: "dev-123", message: "Email is off." }),
  } });

  test("AUTH-32 The local-test link no longer exists", async ({ app, page }) => {
    await openForgot(page);
    await expect(page.locator("#forgot-dev, #forgot-dev-link")).toHaveCount(0);
    await page.locator("#forgot-email").fill(EMAIL);
    await page.locator("#forgot-btn").click();
    /* no code means the reply is wrong: nothing is saved and no reset screen opens */
    await expect(page.locator("#forgot-error")).toContainText("The server sent an incorrect reply");
    await expect(page.locator("#screen-forgot")).not.toContainText("local test");
    await expect(page.locator("#screen-forgot")).not.toContainText("Set a new password now");
    await expect(page.locator("#screen-reset")).toBeHidden();
    await expect(page.locator("#forgot-email")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("mbes_reset_req"))).toBeNull();
  });
});

/* Phones: fake on-screen keyboard. The page's visualViewport is replaced by
   one whose height is the layout height minus window.__kb (px). */
test.describe("phone", () => {
  test.use({ signedIn: false });

  test("AUTH-21 Reset screens fit a phone with the keyboard", async ({ app, page }, testInfo) => {
    test.skip(testInfo.project.name !== "phone-upright", "phone-upright only");
    await page.addInitScript(() => {
      const t = new EventTarget();
      window.__kb = 0;
      const vv = {
        get width() { return innerWidth; },
        get height() { return innerHeight - window.__kb; },
        offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1,
        addEventListener: t.addEventListener.bind(t),
        removeEventListener: t.removeEventListener.bind(t),
        dispatchEvent: t.dispatchEvent.bind(t),
      };
      Object.defineProperty(window, "visualViewport", { configurable: true, get: () => vv });
    });
    const KB = 320;

    async function checkFits(screenSel) {
      const m = await page.evaluate((sel) => {
        const ov = document.getElementById("auth-overlay");
        const box = document.querySelector(sel + " .auth-box").getBoundingClientRect();
        const fields = [...document.querySelectorAll(sel + " .auth-input, " + sel + " .auth-btn")]
          .filter((n) => n.offsetParent !== null).map((n) => n.getBoundingClientRect().height);
        return { ow: ov.scrollWidth, cw: ov.clientWidth, dw: document.documentElement.scrollWidth,
          iw: innerWidth, left: box.left, right: box.right, minH: Math.min(...fields) };
      }, screenSel);
      expect(m.ow).toBeLessThanOrEqual(m.cw);
      expect(m.dw).toBeLessThanOrEqual(m.iw);
      expect(m.left).toBeGreaterThanOrEqual(0);
      expect(m.right).toBeLessThanOrEqual(m.iw);
      expect(m.minH).toBeGreaterThanOrEqual(44);
    }
    /* focus a field with the keyboard up: it (and its button) end above it */
    async function checkKeyboard(fieldSel, btnSel) {
      await page.evaluate(() => { window.__kb = 0; });
      await page.locator(fieldSel).tap();
      await page.evaluate((kb) => { window.__kb = kb; window.visualViewport.dispatchEvent(new Event("resize")); }, KB);
      await expect(page.locator("html")).toHaveClass(/\bmkb-on\b/);
      await expect.poll(async () => page.evaluate(({ f, b, kb }) => {
        const top = innerHeight - kb;
        const fr = document.querySelector(f).getBoundingClientRect();
        const br = document.querySelector(b).getBoundingClientRect();
        return fr.top >= 0 && fr.bottom <= top && br.bottom <= top;
      }, { f: fieldSel, b: btnSel, kb: KB })).toBe(true);
      await page.evaluate(() => { window.__kb = 0; document.activeElement.blur(); window.visualViewport.dispatchEvent(new Event("resize")); });
    }

    await openForgot(page);
    await checkFits("#screen-forgot");
    await expect(page.locator("#go-forgot")).toBeHidden();
    await checkKeyboard("#forgot-email", "#forgot-btn");

    /* a request waiting for approval (default mock: pending) */
    await seedReq(page);
    await page.locator("#forgot-back").click();
    await expect(page.locator("#login-req")).toBeVisible();
    await checkFits("#screen-login");
    await page.locator("#login-req-check").click();
    await expect(page.locator("#forgot-check")).toBeVisible();
    await checkFits("#screen-forgot");
    await page.locator("#forgot-cancel").click();

    await openResetLink(page);
    await checkFits("#screen-reset");
    await checkKeyboard("#reset-password", "#reset-btn");
    await checkKeyboard("#reset-password2", "#reset-btn");

    /* the "Forgot password?" link is a full touch target */
    await page.goto("/");
    const link = await page.locator("#go-forgot").boundingBox();
    expect(link.height).toBeGreaterThanOrEqual(44);
    await checkFits("#screen-login");
  });
});
