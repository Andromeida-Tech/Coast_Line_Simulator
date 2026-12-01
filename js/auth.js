/**
 * auth.js  —  Authentication layer for MBES Survey Planner
 *
 * API contract (from backend reference):
 *   POST   /api/register/                 → 201 { message, email, [verified], [email_sent] }
 *   GET    /api/verify-email/?token=      → 200 { message, email, verified, active, admin_notified }
 *   POST   /api/activate-account/        → 200 { message, active }
 *   POST   /api/login/                   → 200 { access, refresh } | 403 { error, [code: "pending_activation"] }
 *   POST   /api/resend-verification/      → 200 { message, verified } | 400 { error, [code: "verification_off"] }
 *                                            | 404 { error, code: "no_account" } | 503 { error, code: "email_failed" } | 429
 *   POST   /api/token/refresh/            → 200 { access, refresh }
 *   POST   /api/logout/    (Bearer)       → 205
 *   GET    /api/password-reset/           → 200 { email_enabled }
 *   POST   /api/password-reset/           → 200 { message, email_enabled, [request_code] (email off) }
 *                                            | 404 { error, code: "no_account" } | 400/429 { error }
 *   POST   /api/password-reset/status/    → 200 { status, [token] (approved) }
 *          status: pending | approved | rejected | expired | used | cancelled
 *   POST   /api/password-reset/cancel/    → 200 { status: "cancelled" }
 *   POST   /api/password-reset/confirm/   → 200 { message } | 400 { error, code }
 *          code: invalid_token | mismatch | weak_password
 *   The reset email links to FRONTEND_URL/?reset=<token>.
 */

(function () {
  "use strict";

  /* ── Config ────────────────────────────────────────────────── */
  var API_BASE = "https://coast-line-simulator-backend.onrender.com";   // ← set your Render URL here

  var _COUNTRIES = [
    ["India", "+91"], ["Afghanistan", "+93"], ["Albania", "+355"], ["Algeria", "+213"],
    ["Argentina", "+54"], ["Australia", "+61"], ["Austria", "+43"], ["Bahrain", "+973"],
    ["Bangladesh", "+880"], ["Belgium", "+32"], ["Bhutan", "+975"], ["Brazil", "+55"],
    ["Cambodia", "+855"], ["Canada", "+1"], ["Chile", "+56"], ["China", "+86"],
    ["Colombia", "+57"], ["Costa Rica", "+506"], ["Croatia", "+385"], ["Cyprus", "+357"],
    ["Czech Republic", "+420"], ["Denmark", "+45"], ["Egypt", "+20"], ["Estonia", "+372"],
    ["Ethiopia", "+251"], ["Finland", "+358"], ["France", "+33"], ["Germany", "+49"],
    ["Ghana", "+233"], ["Greece", "+30"], ["Hong Kong", "+852"], ["Hungary", "+36"],
    ["Iceland", "+354"], ["Indonesia", "+62"], ["Iran", "+98"], ["Iraq", "+964"],
    ["Ireland", "+353"], ["Israel", "+972"], ["Italy", "+39"], ["Japan", "+81"],
    ["Jordan", "+962"], ["Kenya", "+254"], ["Kuwait", "+965"], ["Lebanon", "+961"],
    ["Malaysia", "+60"], ["Maldives", "+960"], ["Mauritius", "+230"], ["Mexico", "+52"],
    ["Morocco", "+212"], ["Myanmar", "+95"], ["Nepal", "+977"], ["Netherlands", "+31"],
    ["New Zealand", "+64"], ["Nigeria", "+234"], ["Norway", "+47"], ["Oman", "+968"],
    ["Pakistan", "+92"], ["Philippines", "+63"], ["Poland", "+48"], ["Portugal", "+351"],
    ["Qatar", "+974"], ["Romania", "+40"], ["Russia", "+7"], ["Saudi Arabia", "+966"],
    ["Singapore", "+65"], ["South Africa", "+27"], ["South Korea", "+82"], ["Spain", "+34"],
    ["Sri Lanka", "+94"], ["Sweden", "+46"], ["Switzerland", "+41"], ["Taiwan", "+886"],
    ["Thailand", "+66"], ["Turkey", "+90"], ["Ukraine", "+380"], ["United Arab Emirates", "+971"],
    ["United Kingdom", "+44"], ["United States", "+1"], ["Vietnam", "+84"]
  ];

  function _setupCountryPhone() {
    var select = document.getElementById("reg-country");
    var code = document.getElementById("reg-phone-code");
    if (!select || !code) return;

    select.innerHTML = "";
    _COUNTRIES.forEach(function (country) {
      var option = document.createElement("option");
      option.value = country[0];
      option.dataset.code = country[1];
      option.textContent = country[0] + " (" + country[1] + ")";
      option.selected = country[0] === "India";
      select.appendChild(option);
    });
    code.textContent = "+91";

    select.addEventListener("change", function () {
      var selected = select.options[select.selectedIndex];
      code.textContent = selected ? (selected.dataset.code || "") : "";
      document.getElementById("reg-phone").focus();
    });
  }

  function _fullPhoneNumber() {
    var phone = document.getElementById("reg-phone").value.trim();
    if (!phone) return "";
    var code = document.getElementById("reg-phone-code").textContent.trim();
    var normalized = phone.replace(/[\s()-]/g, "");
    if (normalized.startsWith("+")) return normalized;
    if (normalized.startsWith("00")) return "+" + normalized.slice(2);
    return code + normalized.replace(/^0+/, "");
  }

  /* ── Token state (access token lives only in memory) ───────── */
  var _accessToken = null;

  function _saveRefresh(token) {
    try { sessionStorage.setItem("mbes_rt", token); } catch (_) {}
  }
  function _getRefresh() {
    try { return sessionStorage.getItem("mbes_rt"); } catch (_) { return null; }
  }
  function _clearRefresh() {
    try { sessionStorage.removeItem("mbes_rt"); } catch (_) {}
  }

  /* ── Token refresh ─────────────────────────────────────────── */
  async function _tryRefresh() {
    var rt = _getRefresh();
    if (!rt) return false;
    try {
      var res = await fetch(API_BASE + "/api/token/refresh/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh: rt }),
      });
      if (!res.ok) { _clearRefresh(); return false; }
      var data = await res.json();
      _accessToken = data.access;
      /* ROTATE_REFRESH_TOKENS=True — always store the new refresh token */
      if (data.refresh) _saveRefresh(data.refresh);
      return true;
    } catch (_) { return false; }
  }

  /* ── Public authenticated fetch (use this everywhere in app.js) */
  window.apiFetch = async function (url, opts) {
    opts = opts || {};
    if (!_accessToken) throw new Error("Not authenticated");
    var isForm = opts.body instanceof FormData;
    var headers = Object.assign(
      { Authorization: "Bearer " + _accessToken },
      isForm ? {} : { "Content-Type": "application/json" },
      opts.headers || {}
    );
    var res = await fetch(url, Object.assign({}, opts, { headers: headers }));
    if (res.status === 401) {
      var ok = await _tryRefresh();
      if (!ok) { _showScreen("login"); return null; }
      headers["Authorization"] = "Bearer " + _accessToken;
      res = await fetch(url, Object.assign({}, opts, { headers: headers }));
    }
    return res;
  };

  /* Returns current access token (read-only, for app.js if needed) */
  window.getAccessToken = function () { return _accessToken; };

  /* ── Screen routing ────────────────────────────────────────── */
  function _showScreen(name) {
    var overlay = document.getElementById("auth-overlay");
    var appRoot = document.getElementById("app-root");

    if (name === "app") {
      overlay.hidden = true;
      appRoot.hidden = false;
    } else {
      overlay.hidden = false;
      appRoot.hidden = true;
      ["login", "register", "verify", "forgot", "reset"].forEach(function (s) {
        var el = document.getElementById("screen-" + s);
        if (el) el.hidden = (s !== name);
      });
      if (name === "login") _updateLoginReq();
    }
  }

  /* Move focus to a screen's title (tabindex="-1") so a screen reader starts
     there; no keyboard pops up on a phone. */
  function _focusTitle(id) {
    var h = document.getElementById(id);
    if (h) { try { h.focus({ preventScroll: false }); } catch (_) { h.focus(); } }
  }

  /* ── Error display ─────────────────────────────────────────── */
  function _setError(elId, msg) {
    var el = document.getElementById(elId);
    if (!el) return;
    el.textContent = msg || "";
    el.classList.toggle("visible", !!msg);
    /* "Verify your account" belongs to the sign-in error */
    if (elId === "login-error" && !msg) {
      var rs = document.getElementById("login-resend");
      if (rs) rs.hidden = true;
    }
  }

  function _setLoading(btnId, loading) {
    var btn = document.getElementById(btnId);
    if (!btn) return;
    btn.disabled = loading;
    if (loading) {
      btn.dataset.orig = btn.dataset.orig || btn.textContent;
      btn.textContent = "Please wait…";
    } else {
      btn.textContent = btn.dataset.orig || btn.textContent;
    }
  }

  /* Flatten DRF field-error objects into a readable string */
  function _flattenErrors(data) {
    if (typeof data === "string") return data;
    if (data && typeof data === "object") {
      return Object.entries(data)
        .map(function (kv) {
          var v = Array.isArray(kv[1]) ? kv[1].join(" ") : String(kv[1]);
          return kv[0] === "non_field_errors" ? v : kv[0] + ": " + v;
        })
        .join("  ·  ");
    }
    return "An error occurred.";
  }

  /* Messages for a request that gets no usable reply from the server */
  var NO_CONNECTION = "Could not connect to the server. Check your internet connection and try again.";
  function _badReply(res) {
    return { error: "The server sent an incorrect reply (HTTP " + res.status + "). Wait a minute and try again." };
  }
  /* The reply as JSON, or null when it is not JSON (e.g. a proxy's HTML error page) */
  async function _json(res) {
    try { return await res.json(); } catch (_) { return null; }
  }

  /* ── API calls ─────────────────────────────────────────────── */
  async function _register(email, password, password2, firstName, lastName, organization, phone, country) {
    var res = await fetch(API_BASE + "/api/register/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: email,
        password: password,
        password2: password2,
        first_name: firstName,
        last_name: lastName,
        organization: organization,
        phone: phone,
        country: country,
      }),
    });
    var data = await _json(res);
    if (!data) return [false, _badReply(res)];
    return [res.ok, data];
  }

  async function _login(email, password) {
    var res = await fetch(API_BASE + "/api/login/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password }),
    });
    var data = await _json(res);
    if (!data) return [false, _badReply(res), res.status];
    if (res.ok) {
      _accessToken = data.access;
      _saveRefresh(data.refresh);
    }
    return [res.ok, data, res.status];
  }

  async function _logout() {
    var rt = _getRefresh();
    if (rt && _accessToken) {
      try {
        await fetch(API_BASE + "/api/logout/", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + _accessToken,
          },
          body: JSON.stringify({ refresh: rt }),
        });
      } catch (_) {}
    }
    _accessToken = null;
    _clearRefresh();
    /* Drop app.js's cached /api/me/ so the next account starts clean
       and is asked for consent on its own terms. */
    if (window.mbesResetSession) window.mbesResetSession();
    document.getElementById("user-email").textContent = "";
    _showScreen("login");
  }

  /* ── Resend the verification email update ─────────────────────────── */
  /* POST /api/resend-verification/ → { ok, text }: text is the server's
     message (ok) or the error to show. */
  async function _resendVerification(email) {
    if (!email) return { ok: false, text: "Enter your email address." };
    var res, data;
    try {
      res = await fetch(API_BASE + "/api/resend-verification/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email }),
      });
      data = await _json(res);
    } catch (_) {
      return { ok: false, text: NO_CONNECTION };
    }
    if (res.status === 429) return { ok: false, text: TOO_MANY };
    if (!data) return { ok: false, text: _badReply(res).error };
    if (!res.ok) {
      return { ok: false, text: data.error || data.detail ||
        (res.status === 404 ? NO_ACCOUNT : _flattenErrors(data)) };
    }
    return { ok: true, text: data.message || ("We sent a new verification link to " + email + ".") };
  }

  /* #screen-verify parts: "send" = Email field + Send a new link (the link
     failed), "again" = Send the email again (after register), "" = neither */
  var _verifyEmail = "";
  var _activationToken = "";
  function _verifyMode(mode) {
    var scr = document.getElementById("screen-verify");
    _show([scr.querySelector('label[for="verify-email"]'), "verify-email", "verify-send"], mode === "send");
    _show(["verify-resend"], mode === "again");
    _show(["verify-activate"], false);
    _setError("verify-error", "");
    document.getElementById("verify-status").textContent = "";
  }
  async function _verifyResend(btnId, email) {
    _setError("verify-error", "");
    document.getElementById("verify-status").textContent = "";
    var btn = document.getElementById(btnId);
    if (btn.disabled) return;
    _setLoading(btnId, true);
    var r;
    try { r = await _resendVerification(email); }
    finally { _setLoading(btnId, false); }
    if (r.ok) document.getElementById("verify-status").textContent = r.text;
    else _setError("verify-error", r.text);
  }

  /* ── Verification redirect handler ────────────────────────── */
  async function _fetchCurrentUserEmail() {
    if (!_accessToken) return "";
    try {
      var res = await fetch(API_BASE + "/api/me/", {
        headers: { Authorization: "Bearer " + _accessToken },
      });
      if (!res.ok) return "";
      var user = await res.json();
      return user.email || "";
    } catch (_) {
      return "";
    }
  }

  async function _handleVerifyRedirect() {
    var params = new URLSearchParams(window.location.search);
    var token = params.get("token");
    if (!token) return false;

    _showScreen("verify");
    _verifyMode("");
    var info = document.getElementById("verify-info");
    if (info) info.textContent = "Verifying your email…";

    try {
      var res = await fetch(
        API_BASE + "/api/verify-email/?token=" + encodeURIComponent(token)
      );
      var data = await res.json();
      if (res.ok) {
        if (data.access && data.refresh) {
          _accessToken = data.access;
          _saveRefresh(data.refresh);
          if (info) info.textContent = "Email verified. Signing you in…";
          window.history.replaceState({}, "", window.location.pathname);
          setTimeout(async function () {
            var email = await _fetchCurrentUserEmail();
            _onLoginSuccess(email || data.email || null);
          }, 800);
        } else {
          document.getElementById("verify-title").textContent = "Email verified";
          document.getElementById("login-email").value = data.email || "";
          if (info) {
            info.textContent = data.admin_notified
              ? "Your account has been created. Our team will activate your account shortly. You can sign in once it is active."
              : "Your email is verified, but our team could not be notified. Please contact support to complete account activation.";
          }
          window.history.replaceState({}, "", window.location.pathname);
        }
      } else {
        if (info) {
          info.textContent = "❌ " + (data.error || data.detail || "Verification failed.");
          info.appendChild(document.createElement("br"));
          info.appendChild(document.createElement("br"));
          info.appendChild(document.createTextNode("Enter your email and we will send you a new link."));
        }
        _verifyMode("send");
        window.history.replaceState({}, "", window.location.pathname);
      }
    } catch (_) {
      if (info) info.textContent = "Network error. Try again.";
    }
    return true;
  }

  function _handleActivationRedirect() {
    var params = new URLSearchParams(window.location.search);
    var token = params.get("activate");
    if (!token) return false;

    _activationToken = token;
    _showScreen("verify");
    _verifyMode("");
    document.getElementById("verify-title").textContent = "Activate account";
    document.getElementById("verify-info").textContent =
      "A verified account is waiting for activation. Select Activate account to allow this user to sign in.";
    _show(["verify-activate"], true);
    return true;
  }

  /* ── Forgot / reset password ───────────────────────────────── */
  var NO_REACH = "Could not reach the server. Check your connection and try again.";
  var TOO_MANY = "Too many requests. Try again later.";
  var RESET_DONE = "Your password is changed. Sign in with the new password.";
  var NO_ACCOUNT = "There is no account with this email.";
  var HINT_ON = "Enter the email of your account. We will send you a link to set a new password.";
  var HINT_OFF = "Enter the email of your account. An administrator must approve the request.";
  var _resetToken = null;   /* from ?reset=<token> or an approved request; memory only */
  var _resetFromRequest = false;

  function _show(ids, on) {
    ids.forEach(function (id) {
      var el = typeof id === "string" ? document.getElementById(id) : id;
      if (el) el.hidden = !on;
    });
  }
  /* the email form on #screen-forgot (the error area is managed on its own) */
  function _forgotFormParts() {
    var scr = document.getElementById("screen-forgot");
    return ["forgot-hint", "forgot-email", "forgot-btn"]
      .concat([].slice.call(scr.querySelectorAll(".auth-label")));
  }
  /* buttons for a request waiting for approval (email off) */
  var FORGOT_REQ_PARTS = ["forgot-check", "forgot-again", "forgot-cancel-row"];
  function _resetFormParts() {
    var scr = document.getElementById("screen-reset");
    return ["reset-hint", "reset-error", "reset-btn"]
      .concat([].slice.call(scr.querySelectorAll(".auth-label, .pw-wrap")));
  }
  function _hidePasswords(scr) {
    /* set directly: a click on the eye would also focus (and on a phone
       open the keyboard for) the field */
    [].forEach.call(scr.querySelectorAll(".pw-toggle"), function (b) {
      var input = b.parentNode.querySelector("input");
      if (input) input.type = "password";
      b.setAttribute("aria-pressed", "false");
      b.setAttribute("aria-label", "Show password");
      b.title = "Show password";
    });
  }
  function _setBtnText(id, text) {
    var btn = document.getElementById(id);
    btn.dataset.orig = text;
    if (!btn.disabled) btn.textContent = text;
  }
  function _forgotStatus(text, email) {
    /* text may hold "{email}", shown in bold */
    var st = document.getElementById("forgot-status");
    st.textContent = "";
    if (!text) return;
    var parts = text.split("{email}");
    st.appendChild(document.createTextNode(parts[0]));
    if (parts.length > 1) {
      var b = document.createElement("strong");
      b.textContent = email || "";
      st.appendChild(b);
      st.appendChild(document.createTextNode(parts[1]));
    }
  }

  /* #screen-forgot back to the plain email form */
  function _forgotShowForm() {
    _setError("forgot-error", "");
    _forgotStatus("");
    _show(["forgot-off"].concat(FORGOT_REQ_PARTS), false);
    _show(_forgotFormParts(), true);
    _setLoading("forgot-btn", false);
    document.getElementById("forgot-btn").disabled = false;
    _setBtnText("forgot-btn", "Send reset link");
    document.getElementById("forgot-hint").textContent = HINT_ON;
    _checkResetEmail();
  }

  /* ════ Email off: request + administrator approval ════════════
     When the server cannot send email, "Send" makes a request that an
     administrator approves. The request is kept in this browser
     (localStorage "mbes_reset_req" = { email, request_code, sent_at }) and
     checked with POST /api/password-reset/status/ each time #screen-forgot
     opens or "Check now" is pressed. Approved → #screen-reset with the token. */
  var REQ_KEY = "mbes_reset_req";
  var REQ_MAX_AGE = 7 * 24 * 3600 * 1000;
  var RESET_OFF = "Password reset by email is turned off on this server. Send a request. An administrator must approve it.";
  var REQ_SENT = "Request sent. An administrator must approve it. You can close this page. " +
    "Come back to Forgot password on this browser and device to set a new password.";
  var REQ_PENDING = "Your request for {email} is waiting for approval.";
  var REQ_REJECTED = "Your request was not approved. Contact your administrator.";
  var REQ_EXPIRED = "Your request has expired. Send a new request.";
  var REQ_APPROVED = "Your request was approved. Set a new password.";
  var REQ_CANCELLED = "This request was cancelled. Send a new request.";
  var REQ_USED = "This request was already used. Send a new request.";
  var REQ_RETRY = "The page was open too long. Try again.";
  var REQ_STATES = ["pending", "approved", "rejected", "expired", "used", "cancelled"];

  function _reqLoad() {
    var r = null;
    try { r = JSON.parse(localStorage.getItem(REQ_KEY) || "null"); } catch (_) { r = null; }
    if (!r || !r.request_code) { if (r) _reqClear(); return null; }
    if (!(Date.now() - Number(r.sent_at) < REQ_MAX_AGE)) { _reqClear(); return null; }
    return r;
  }
  function _reqSave(r) { try { localStorage.setItem(REQ_KEY, JSON.stringify(r)); } catch (_) {} }
  function _reqClear() { try { localStorage.removeItem(REQ_KEY); } catch (_) {} }

  /* the small note under "Forgot password?" on sign-in */
  function _updateLoginReq() {
    var el = document.getElementById("login-req");
    if (el) el.hidden = !_reqLoad();
  }

  /* the server says it cannot send email (GET on open, or the POST reply) */
  function _showResetOff() {
    var off = document.getElementById("forgot-off");
    off.textContent = RESET_OFF;
    off.hidden = false;
    document.getElementById("forgot-hint").textContent = HINT_OFF;
    _setBtnText("forgot-btn", "Send request");
  }

  /* one state of a saved request on #screen-forgot */
  function _forgotRequestView(text, email, buttons) {
    _show(_forgotFormParts().concat(["forgot-off"]), false);
    _show(FORGOT_REQ_PARTS, false);
    _show(buttons || [], true);
    _forgotStatus(text, email);
  }

  function _requestSent(email, data) {
    _reqSave({ email: email, request_code: data.request_code, sent_at: Date.now() });
    _forgotRequestView(REQ_SENT, email, ["forgot-check"]);
    _focusTitle("forgot-title");
  }

  /* POST /api/password-reset/status/ → { status, token } or { error } */
  async function _fetchStatus(code) {
    var res = null, data = null;
    try {
      res = await fetch(API_BASE + "/api/password-reset/status/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_code: code }),
      });
      data = await _json(res);
    } catch (_) {
      return { error: NO_REACH };
    }
    if (!data) return _badReply(res);
    if (!res.ok) return { error: data.error || data.detail || (res.status === 429 ? TOO_MANY : _flattenErrors(data)) };
    var st = data.status;
    var token = data.token;
    if (REQ_STATES.indexOf(st) < 0 || (st === "approved" && !token)) return _badReply(res);
    return { status: st, token: token };
  }

  /* the message for a request that can no longer be used */
  function _reqEndText(st) {
    return { rejected: REQ_REJECTED, expired: REQ_EXPIRED, used: REQ_USED, cancelled: REQ_CANCELLED }[st] || REQ_EXPIRED;
  }

  async function _checkRequest(req) {
    var checkBtn = document.getElementById("forgot-check");
    var keepFocus = document.activeElement === checkBtn;
    _setError("forgot-error", "");
    _setLoading("forgot-check", true);
    var r;
    try { r = await _fetchStatus(req.request_code); } finally { _setLoading("forgot-check", false); }
    var st = r.status, err = r.error;
    if (err) {
      /* unknown state: keep the request, let the user try again */
      _forgotRequestView("", req.email, ["forgot-check", "forgot-cancel-row"]);
      _setError("forgot-error", err);
      if (!keepFocus) _focusTitle("forgot-title");
      return;
    }
    if (st === "approved") { _openReset(r.token, true); return; }
    if (st === "pending") {
      _forgotRequestView(REQ_PENDING, req.email, ["forgot-check", "forgot-cancel-row"]);
    } else if (st === "used") {
      _reqClear();
      _forgotShowForm();
    } else {   /* rejected, expired, cancelled */
      _reqClear();
      _forgotRequestView(_reqEndText(st), req.email, ["forgot-again"]);
    }
    if (!(keepFocus && !checkBtn.hidden)) _focusTitle("forgot-title");
  }
  /* Cancel this request: tell the server (a lost reply does not matter),
     then forget it here. */
  async function _cancelRequest() {
    var req = _reqLoad();
    if (req) {
      _setLoading("forgot-check", true);
      try {
        await fetch(API_BASE + "/api/password-reset/cancel/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ request_code: req.request_code }),
        });
      } catch (_) { /* ignored */ }
      _setLoading("forgot-check", false);
    }
    _reqClear();
    _forgotShowForm();
    _focusTitle("forgot-title");
  }
  /* ════ end of email off ═══════════════════════════════════════ */

  /* Ask the server whether it can send reset emails; show the note if not. */
  async function _checkResetEmail() {
    try {
      var res = await fetch(API_BASE + "/api/password-reset/");
      var data = await _json(res);
      if (res.ok && data && data.email_enabled === false && !document.getElementById("forgot-btn").hidden) _showResetOff();
    } catch (_) { /* no reply: the send step reports the problem */ }
  }

  function _openForgot() {
    var typed = document.getElementById("login-email").value.trim();
    if (typed) document.getElementById("forgot-email").value = typed;
    _setError("login-error", "");
    var req = _reqLoad();
    _showScreen("forgot");
    if (req) {
      _setError("forgot-error", "");
      _forgotRequestView("Checking your request…", req.email, []);
      _focusTitle("forgot-title");
      _checkRequest(req);
      return;
    }
    _forgotShowForm();
    _focusTitle("forgot-title");
  }

  async function _sendResetLink() {
    var email = document.getElementById("forgot-email").value.trim();
    _setError("forgot-error", "");
    _forgotStatus("");
    if (!email) { _setError("forgot-error", "Enter your email address."); return; }

    _setLoading("forgot-btn", true);
    var res = null, data = null;
    try {
      res = await fetch(API_BASE + "/api/password-reset/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email }),
      });
      data = await _json(res);
    } catch (_) {
      _setError("forgot-error", NO_REACH);
      return;
    } finally {
      _setLoading("forgot-btn", false);
    }
    if (!data) { _setError("forgot-error", _badReply(res).error); return; }
    if (!res.ok) {
      /* 404 no_account: the form stays, nothing is saved */
      var noAccount = res.status === 404 && data.code === "no_account";
      _setError("forgot-error", data.error || data.detail ||
        (noAccount ? NO_ACCOUNT : res.status === 429 ? TOO_MANY : _flattenErrors(data)));
      return;
    }
    if (data.email_enabled === false) {
      if (data.request_code) _requestSent(email, data);
      else { _showResetOff(); _setError("forgot-error", _badReply(res).error); }
      return;
    }
    _show(_forgotFormParts().concat(["forgot-off"]), false);
    _forgotStatus("We sent a link to {email} to reset your password. " +
      "The link works for 1 hour. Check your spam folder too.", email);
    _focusTitle("forgot-title");
  }
  /* The backend signs out every old session after a reset, so a session
     kept in this tab is dropped here first. */
  function _signOutLocal() {
    if (!_accessToken && !_getRefresh()) return;
    _accessToken = null;
    _clearRefresh();
    if (window.mbesResetSession) window.mbesResetSession();
    var pill = document.getElementById("user-email");
    if (pill) pill.textContent = "";
  }

  function _openReset(token, fromRequest) {
    _signOutLocal();
    _resetToken = token;
    _resetFromRequest = !!fromRequest;
    document.getElementById("reset-note").textContent = fromRequest ? REQ_APPROVED : "";
    var scr = document.getElementById("screen-reset");
    _hidePasswords(scr);
    document.getElementById("reset-password").value = "";
    document.getElementById("reset-password2").value = "";
    _setError("reset-error", "");
    _setError("reset-expired", "");
    _setLoading("reset-btn", false);
    document.getElementById("reset-btn").disabled = false;
    _show(_resetFormParts(), true);
    _show(["reset-new-link"], false);
    document.getElementById("reset-new-link").textContent = "Send a new link";
    _showScreen("reset");
    _focusTitle("reset-title");
  }

  /* the token no longer works: the form goes, a "send again" button shows */
  function _resetEnd(text, buttonText) {
    _resetToken = null;
    _resetFromRequest = false;
    document.getElementById("reset-note").textContent = "";
    _show(_resetFormParts(), false);
    _setError("reset-expired", text);
    var again = document.getElementById("reset-new-link");
    again.textContent = buttonText;
    again.hidden = false;
    _focusTitle("reset-title");
  }

  async function _resetExpired() {
    if (!_resetFromRequest) {
      _resetEnd("This reset link is not valid or has expired.", "Send a new link");
      return;
    }
    /* From an approved request: its token lasts 1 hour, the approval 24 hours.
       Ask again; while still approved the server gives a fresh token. */
    _resetToken = null;
    var req = _reqLoad();
    if (!req) { _resetEnd(REQ_EXPIRED, "Send a new request"); return; }
    _setLoading("reset-btn", true);
    var r;
    try { r = await _fetchStatus(req.request_code); } finally { _setLoading("reset-btn", false); }
    if (r.error) { _setError("reset-error", r.error); return; }   /* the request is kept; submit asks again */
    if (r.status === "approved") {
      _resetToken = r.token;
      _setError("reset-error", REQ_RETRY);
      return;
    }
    if (r.status === "pending") { _resetFromRequest = false; _openForgot(); return; }
    _reqClear();
    _resetEnd(_reqEndText(r.status), "Send a new request");
  }

  async function _confirmReset() {
    var p1 = document.getElementById("reset-password").value;
    var p2 = document.getElementById("reset-password2").value;
    _setError("reset-error", "");
    if (!p1 || !p2) { _setError("reset-error", "Enter the new password in both fields."); return; }
    if (p1 !== p2) { _setError("reset-error", "The passwords do not match."); return; }
    if (!_resetToken) { _resetExpired(); return; }

    _setLoading("reset-btn", true);
    var res = null, data = null;
    try {
      res = await fetch(API_BASE + "/api/password-reset/confirm/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: _resetToken, password: p1, password2: p2 }),
      });
      data = await _json(res);
    } catch (_) {
      _setError("reset-error", NO_REACH);
      return;
    } finally {
      _setLoading("reset-btn", false);
    }
    if (!data) { _setError("reset-error", _badReply(res).error); return; }
    if (res.ok) {
      _resetToken = null;
      if (_resetFromRequest) _reqClear();
      _resetFromRequest = false;
      _hidePasswords(document.getElementById("screen-reset"));
      document.getElementById("reset-password").value = "";
      document.getElementById("reset-password2").value = "";
      document.getElementById("login-password").value = "";
      _setError("login-error", "");
      document.getElementById("login-note").textContent = RESET_DONE;
      _showScreen("login");
      _focusTitle("login-title");
      return;
    }
    if (data.code === "invalid_token") { await _resetExpired(); return; }
    /* mismatch / weak_password / anything else: the server's words */
    _setError("reset-error", data.error || data.detail || _flattenErrors(data));
  }

  /* ── Reset link: /?reset=<token> ───────────────────────────── */
  function _handleResetRedirect() {
    var params = new URLSearchParams(window.location.search);
    var token = params.get("reset");
    if (!token) return false;
    /* take the token out of the address bar and history at once */
    params.delete("reset");
    var q = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (q ? "?" + q : "") + window.location.hash);
    _openReset(token);
    return true;
  }

  /* ── Post-login: show app, set user pill ───────────────────── */
  // function _onLoginSuccess(email) {
  //   if (email) {
  //     document.getElementById("user-email").textContent = email;
  //   }
  //   _showScreen("app");
  //   /* Notify app.js that auth is ready, in case it needs to do post-login work */
  //   document.dispatchEvent(new CustomEvent("mbes:auth:ready"));
  // }

  function _onLoginSuccess(email) {
  /* A different account may have been signed in a moment ago. */
  if (window.mbesResetSession) window.mbesResetSession();

  if (email) {
    document.getElementById("user-email").textContent = email;
  }

  _showScreen("app");

  // First screen after login should always be Setup
  var setup = document.getElementById("setup");
  if (setup) {
    setup.hidden = false;
  }

  console.log("[AUTH] Login successful. Starting app.");

  requestAnimationFrame(function () {
    document.dispatchEvent(
      new CustomEvent("mbes:auth:ready")
    );
  });
}

  /* ── Wire DOM events ───────────────────────────────────────── */
  function _wireEvents() {
    _setupCountryPhone();

    /* ---- Login ---- */
    document.getElementById("login-btn").addEventListener("click", async function () {
      var email    = document.getElementById("login-email").value.trim();
      var password = document.getElementById("login-password").value;
      _setError("login-error", "");
      if (!email || !password) {
        _setError("login-error", "Enter your email and password.");
        return;
      }
      _setLoading("login-btn", true);
      var result;
      try {
        result = await _login(email, password);
      } catch (_) {
        /* no reply at all: offline, server down, or the request was blocked */
        result = [false, { error: NO_CONNECTION }];
      } finally {
        _setLoading("login-btn", false);
      }
      var ok = result[0], data = result[1];
      if (ok) {
        _onLoginSuccess(email);
      } else {
        /* 403 = unverified, 400/401 = bad credentials */
        var msg = data.error || data.detail || _flattenErrors(data);
        _setError("login-error", msg);
        /* not verified yet: offer a new verification link */
        if (result[2] === 403 && /not verified/i.test(String(data.error || data.detail || "")))
          _show(["login-resend"], true);
      }
    });

    /* ---- Sign-in: Verify the account (email from the Email field) ---- */
    document.getElementById("login-resend-btn").addEventListener("click", async function () {
      var btn = this;
      if (btn.disabled) return;
      var email = document.getElementById("login-email").value.trim();
      document.getElementById("login-note").textContent = "";
      _setLoading("login-resend-btn", true);
      var r;
      try { r = await _resendVerification(email); }
      finally { _setLoading("login-resend-btn", false); }
      if (r.ok) {
        _setError("login-error", "");   /* also hides this link */
        document.getElementById("login-note").textContent = r.text;
      } else {
        _setError("login-error", r.text);
        _show(["login-resend"], true);
      }
    });

    /* ---- Register ---- */
    document.getElementById("register-btn").addEventListener("click", async function () {
      var email     = document.getElementById("reg-email").value.trim();
      var password  = document.getElementById("reg-password").value;
      var password2 = document.getElementById("reg-password2").value;
      var firstName = document.getElementById("reg-first").value.trim();
      var lastName  = document.getElementById("reg-last").value.trim();
      var org       = document.getElementById("reg-org").value.trim();
      var phone     = _fullPhoneNumber();
      var country   = document.getElementById("reg-country").value.trim();
      _setError("register-error", "");
      if (!email || !password || !firstName || !lastName || !country) {
        _setError("register-error", "First name, last name, country, email and password are required.");
        return;
      }
      if (password !== password2) {
        _setError("register-error", "Passwords do not match.");
        return;
      }
      _setLoading("register-btn", true);
      var result;
      try {
        result = await _register(email, password, password2, firstName, lastName, org, phone, country);
      } catch (_) {
        result = [false, { error: NO_CONNECTION }];
      } finally {
        _setLoading("register-btn", false);
      }
      var ok = result[0], data = result[1];
      if (ok) {
        var title = document.getElementById("verify-title");
        var info  = document.getElementById("verify-info");
        if (data.verified) {
          title.textContent = "Account created";
          info.textContent = data.active
            ? "Your account is ready. You can sign in now."
            : data.admin_notified
              ? "Your email is verified. Our team will activate your account shortly. You can sign in once it is active."
              : "Your email is verified, but our team could not be notified. Please contact support to complete account activation.";
          document.getElementById("login-email").value = email;
          _verifyMode("");
        } else {
          title.textContent = "Check your inbox";
          if (data.email_sent === false) {
            /* the account exists but the server could not send the email */
            info.textContent = data.message ||
              "Your account is created, but the verification email could not be sent. Select Send the email again.";
          } else {
            info.innerHTML = "We sent a verification link to<br><strong></strong><br><br>" +
              "Click the link in the email, then sign in here.";
            info.querySelector("strong").textContent = email;
          }
          _verifyEmail = email;
          document.getElementById("login-email").value = email;
          _verifyMode("again");
        }
        _showScreen("verify");
      } else {
        _setError("register-error", data.error || _flattenErrors(data));
      }
    });

    /* ---- Logout ---- */
    document.getElementById("logout-btn").addEventListener("click", function () {
      _logout();
    });

    /* ---- Screen switches ---- */
    document.getElementById("go-register").addEventListener("click", function () {
      _setError("login-error", "");
      _showScreen("register");
    });
    document.getElementById("go-login").addEventListener("click", function () {
      _setError("register-error", "");
      _showScreen("login");
    });
    document.getElementById("go-login-from-verify").addEventListener("click", function () {
      _showScreen("login");
    });
    document.getElementById("verify-activate").addEventListener("click", async function () {
      var btn = this;
      if (btn.disabled || !_activationToken) return;
      _setError("verify-error", "");
      _setLoading("verify-activate", true);
      var res, data;
      try {
        res = await fetch(API_BASE + "/api/activate-account/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: _activationToken }),
        });
        data = await _json(res);
      } catch (_) {
        _setError("verify-error", NO_CONNECTION);
        _setLoading("verify-activate", false);
        return;
      }
      _setLoading("verify-activate", false);
      if (!data) {
        _setError("verify-error", _badReply(res).error);
      } else if (!res.ok) {
        _setError("verify-error", data.error || data.detail || _flattenErrors(data));
      } else {
        _activationToken = "";
        document.getElementById("verify-title").textContent = "Account activated";
        document.getElementById("verify-info").textContent =
          data.message || "Account activated. The user can now sign in.";
        _show(["verify-activate"], false);
        window.history.replaceState({}, "", window.location.pathname);
      }
    });
    document.getElementById("verify-resend").addEventListener("click", function () {
      _verifyResend("verify-resend", _verifyEmail);
    });
    document.getElementById("verify-send").addEventListener("click", function () {
      _verifyResend("verify-send", document.getElementById("verify-email").value.trim());
    });
    document.getElementById("verify-email").addEventListener("keydown", function (e) {
      if (e.key === "Enter") document.getElementById("verify-send").click();
    });

    /* ---- Forgot / reset password ---- */
    document.getElementById("go-forgot").addEventListener("click", _openForgot);
    document.getElementById("forgot-btn").addEventListener("click", _sendResetLink);
    document.getElementById("forgot-back").addEventListener("click", function () {
      _setError("forgot-error", "");
      _showScreen("login");
      _focusTitle("login-title");
    });
    /* email off: a request waiting for approval */
    document.getElementById("forgot-check").addEventListener("click", function () {
      var req = _reqLoad();
      if (req) _checkRequest(req); else _forgotShowForm();
    });
    document.getElementById("forgot-cancel").addEventListener("click", _cancelRequest);
    document.getElementById("forgot-again").addEventListener("click", function () {
      _reqClear();
      _forgotShowForm();
      document.getElementById("forgot-email").focus();
    });
    document.getElementById("login-req-check").addEventListener("click", _openForgot);
    document.getElementById("reset-btn").addEventListener("click", _confirmReset);
    document.getElementById("reset-new-link").addEventListener("click", _openForgot);
    document.getElementById("reset-back").addEventListener("click", function () {
      _resetToken = null;
      _resetFromRequest = false;
      _showScreen("login");
      _focusTitle("login-title");
    });
    document.getElementById("forgot-email").addEventListener("keydown", function (e) {
      if (e.key === "Enter") document.getElementById("forgot-btn").click();
    });
    ["reset-password", "reset-password2"].forEach(function (id) {
      document.getElementById(id).addEventListener("keydown", function (e) {
        if (e.key === "Enter") document.getElementById("reset-btn").click();
      });
    });
    /* the "password is changed" note stays until the user types */
    ["login-email", "login-password"].forEach(function (id) {
      document.getElementById(id).addEventListener("input", function () {
        document.getElementById("login-note").textContent = "";
      });
    });

    /* ---- Enter key on login fields ---- */
    ["login-email", "login-password"].forEach(function (id) {
      document.getElementById(id).addEventListener("keydown", function (e) {
        if (e.key === "Enter") document.getElementById("login-btn").click();
      });
    });
    ["reg-email", "reg-password", "reg-password2"].forEach(function (id) {
      document.getElementById(id).addEventListener("keydown", function (e) {
        if (e.key === "Enter") document.getElementById("register-btn").click();
      });
    });
  }

  /* ── Boot ──────────────────────────────────────────────────── */
  async function _boot() {
    /* Hide app immediately while we check auth status */
    var appRoot = document.getElementById("app-root");
    if (appRoot) appRoot.hidden = true;

    _wireEvents();

    /* 1a. Password reset link: /?reset=<token> */
    if (_handleResetRedirect()) return;

    /* 1b. Admin activation link: /?activate=<signed token> */
    if (_handleActivationRedirect()) return;

    /* 1c. Handle /index.html?token=... verification redirect */
    var handled = await _handleVerifyRedirect();
    if (handled) return;

    /* 2. Try to restore session via stored refresh token */
    var restored = await _tryRefresh();
    if (restored) {
      /* Fetch user email for the pill */
      var restoredEmail = await _fetchCurrentUserEmail();
      if (restoredEmail) {
        document.getElementById("user-email").textContent = restoredEmail;
      }

      // _showScreen("app");
      // document.dispatchEvent(new CustomEvent("mbes:auth:ready"));
      _showScreen("app");

    var setup = document.getElementById("setup");
    if (setup) {
      setup.hidden = false;
    }

    requestAnimationFrame(function () {
      document.dispatchEvent(
        new CustomEvent("mbes:auth:ready")
      );
    });

    } else {
      _showScreen("login");
    }
  }

  /* Run after DOM is ready */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", _boot);
  } else {
    _boot();
  }

})();

/* Show / hide password on the sign-in and register screens. One listener for
   every .pw-toggle; each field is switched on its own, and fields go back to
   hidden when the screen changes or the form is sent. */
(function () {
  function setShown(btn, on) {
    var input = btn.parentNode.querySelector("input");
    if (!input) return;
    input.type = on ? "text" : "password";
    btn.setAttribute("aria-pressed", String(on));
    btn.setAttribute("aria-label", on ? "Hide password" : "Show password");
    btn.title = on ? "Hide password" : "Show password";
  }
  function hideAll() {
    Array.prototype.forEach.call(document.querySelectorAll(".pw-toggle"), function (b) { setShown(b, false); });
  }
  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest(".pw-toggle");
    if (btn) {
      var input = btn.parentNode.querySelector("input");
      setShown(btn, btn.getAttribute("aria-pressed") !== "true");
      if (input) input.focus();
      return;
    }
    /* sending a form or moving between the auth screens hides them again */
    if (e.target.closest && e.target.closest("#login-btn, #register-btn, #go-login, #go-register, #reset-btn, #reset-back, #forgot-back, .auth-footer a, .auth-footer button")) hideAll();
  });
})();

