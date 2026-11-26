/* Fake backend for https://coast-line-simulator-backend.onrender.com.
   Every call used by js/auth.js and js/app.js has a canned answer; anything
   else gets a 404 JSON and is recorded in `unmocked` so a test can assert
   that nothing unexpected was called. */

export const API_BASE = "https://coast-line-simulator-backend.onrender.com";
export const USER = { id: 1, email: "qa@example.com", terms_accepted: true, required_terms_version: "1.0", accepted_terms_version: "1.0" };

/* POST /api/password-reset/ and /api/resend-verification/ for an email with no account */
export const NO_ACCOUNT = { error: "There is no account with this email.", code: "no_account" };

const json = (status, body) => ({ status, contentType: "application/json", body: body === undefined ? "" : JSON.stringify(body) });

/**
 * mockApi(page, { recent = [], signedIn = true, overrides = {} })
 *   recent    — sets returned by GET /api/surveys/recent/ ({ group_id, files:[{role,name,size}], ... })
 *   signedIn  — false makes /api/token/refresh/ and /api/me/ answer 401
 *   overrides — { "/api/path/": (route, request) => response | Promise }
 *               where response is a route.fulfill() options object, or the
 *               handler fulfils the route itself and returns undefined.
 *               Keys match the URL pathname exactly, or as a prefix if they end with "*".
 * Returns { calls, unmocked } (arrays of { method, path }).
 */
export async function mockApi(page, opts = {}) {
  const { recent = [], signedIn = true, overrides = {} } = opts;
  const calls = [];
  const unmocked = [];
  let surveyId = 100;

  const handlers = [
    ["POST", /^\/api\/login\/$/, () => json(200, { access: "fake-access", refresh: "fake-refresh" })],
    ["POST", /^\/api\/register\/$/, (req) => json(201, { message: "Check your email.", email: safeBody(req).email || USER.email })],
    ["GET", /^\/api\/verify-email\/$/, () => json(200, { message: "Verified", access: "fake-access", refresh: "fake-refresh" })],
    ["POST", /^\/api\/token\/refresh\/$/, () => signedIn ? json(200, { access: "fake-access", refresh: "fake-refresh" }) : json(401, { detail: "Token is invalid or expired" })],
    ["GET", /^\/api\/me\/$/, () => signedIn ? json(200, USER) : json(401, { detail: "Not authenticated" })],
    ["POST", /^\/api\/logout\/$/, () => ({ status: 205, body: "" })],
    ["POST", /^\/api\/accept-terms\/$/, (req) => json(200, { accepted: true, version: safeBody(req).version || "1.0" })],
    /* password reset: email on by default (override for the email-off case).
       An email starting with "nobody" has no account (404 no_account).
       status answers pending | approved (+ token) | rejected | expired | used | cancelled. */
    ["GET", /^\/api\/password-reset\/$/, () => json(200, { email_enabled: true })],
    ["POST", /^\/api\/password-reset\/$/, (req) => {
      const email = String(safeBody(req).email || "");
      if (!email) return json(400, { error: "Enter your email address." });
      if (/^nobody/i.test(email)) return json(404, NO_ACCOUNT);
      return json(200, { message: `We sent a link to ${email}. The link works for 1 hour.`, email_enabled: true });
    }],
    /* resend the verification email: a new link is sent; "nobody…" has no account (404) */
    ["POST", /^\/api\/resend-verification\/$/, (req) => {
      const email = String(safeBody(req).email || "");
      if (!email) return json(400, { error: "Enter your email address." });
      if (/^nobody/i.test(email)) return json(404, NO_ACCOUNT);
      return json(200, { message: `We sent a new verification link to ${email}. The link works for 24 hours.`, verified: false });
    }],
    ["POST", /^\/api\/password-reset\/status\/$/, () => json(200, { status: "pending" })],
    ["POST", /^\/api\/password-reset\/cancel\/$/, (req) => safeBody(req).request_code
      ? json(200, { status: "cancelled" })
      : json(400, { error: "request_code required" })],
    ["POST", /^\/api\/password-reset\/confirm\/$/, () => json(200, { message: "Your password is changed. Sign in with the new password." })],
    ["GET", /^\/api\/health\/$/, () => json(200, { status: "ok" })],
    ["GET", /^\/api\/surveys\/recent\/$/, () => json(200, { sets: recent })],
    ["GET", /^\/api\/surveys\/list\/$/, () => json(200, [])],
    ["GET", /^\/api\/surveys\/sets\/$/, () => json(200, { sets: recent })],
    ["GET", /^\/api\/surveys\/sets\/([^/]+)\/download\/$/, (req, m) => {
      const st = recent.find((s) => String(s.group_id) === decodeURIComponent(m[1]));
      if (!st) return json(404, { error: "This data has expired." });
      return json(200, { files: (st.files || []).map((f) => ({ ...f, url: f.url || `${API_BASE}/__files__/${encodeURIComponent(f.name)}` })) });
    }],
    ["POST", /^\/api\/surveys\/$/, () => { const id = ++surveyId; return json(201, { survey_id: id, upload_url: `${API_BASE}/__upload__/${id}` }); }],
    ["PUT", /^\/__upload__\/\d+$/, () => ({ status: 200, body: "" })],
    ["POST", /^\/api\/surveys\/(\d+)\/confirm\/$/, () => json(200, { status: "confirmed" })],
  ];

  const overrideFor = (path) => {
    if (overrides[path]) return overrides[path];
    for (const k of Object.keys(overrides)) if (k.endsWith("*") && path.startsWith(k.slice(0, -1))) return overrides[k];
    return null;
  };

  await page.route(`${API_BASE}/**`, async (route, request) => {
    const url = new URL(request.url());
    const method = request.method();
    const path = url.pathname;
    calls.push({ method, path });

    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: cors(request), body: "" });

    const ov = overrideFor(path);
    if (ov) {
      const r = await ov(route, request);
      if (r) return route.fulfill(withCors(r, request));
      return;
    }
    for (const [m, re, fn] of handlers) {
      if (m !== method) continue;
      const match = path.match(re);
      if (match) return route.fulfill(withCors(await fn(request, match), request));
    }
    unmocked.push({ method, path });
    return route.fulfill(withCors(json(404, { detail: "Not mocked: " + method + " " + path }), request));
  });

  return { calls, unmocked };
}

function safeBody(req) { try { return req.postDataJSON() || {}; } catch { return {}; } }
function cors(req) {
  return {
    "access-control-allow-origin": req.headers()["origin"] || "*",
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
  };
}
function withCors(r, req) { return { ...r, headers: { ...cors(req), ...(r.headers || {}) } }; }
