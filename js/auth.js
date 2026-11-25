/**
 * auth.js  —  Authentication layer for MBES Survey Planner
 *
 * API contract (from backend reference):
 *   POST   /api/register/                 → 201 { message, email }
 *   GET    /api/verify-email/?token=      → 200 { message, access, refresh }
 *   POST   /api/login/                    → 200 { access, refresh }
 *   POST   /api/token/refresh/            → 200 { access, refresh }
 *   POST   /api/logout/    (Bearer)       → 205
 */

(function () {
  "use strict";

  /* ── Config ────────────────────────────────────────────────── */
  var API_BASE = "https://coast-line-simulator-backend.onrender.com";   // ← set your Render URL here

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
      ["login", "register", "verify"].forEach(function (s) {
        var el = document.getElementById("screen-" + s);
        if (el) el.hidden = (s !== name);
      });
    }
  }

  /* ── Error display ─────────────────────────────────────────── */
  function _setError(elId, msg) {
    var el = document.getElementById(elId);
    if (!el) return;
    el.textContent = msg || "";
    el.classList.toggle("visible", !!msg);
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
    if (!data) return [false, _badReply(res)];
    if (res.ok) {
      _accessToken = data.access;
      _saveRefresh(data.refresh);
    }
    return [res.ok, data];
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

  /* ── Verification redirect handler ────────────────────────── */
  async function _handleVerifyRedirect() {
    var params = new URLSearchParams(window.location.search);
    var token = params.get("token");
    if (!token) return false;

    _showScreen("verify");
    var info = document.querySelector("#screen-verify .auth-info");
    if (info) info.textContent = "Verifying your email…";

    try {
      var res = await fetch(
        API_BASE + "/api/verify-email/?token=" + encodeURIComponent(token)
      );
      var data = await res.json();
      if (res.ok) {
        /* Backend returns tokens on successful verification — log straight in */
        _accessToken = data.access;
        _saveRefresh(data.refresh);
        if (info) info.innerHTML = "✅ Email verified! Signing you in…";
        window.history.replaceState({}, "", window.location.pathname);
        setTimeout(function () { _onLoginSuccess(null); }, 800);
      } else {
        if (info) info.innerHTML =
          "❌ " + (data.error || data.detail || "Verification failed.") +
          "<br><br>Return to sign-in and request a new link.";
        window.history.replaceState({}, "", window.location.pathname);
      }
    } catch (_) {
      if (info) info.textContent = "Network error. Try again.";
    }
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
      var phone     = document.getElementById("reg-phone").value.trim();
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
          /* Email verification is disabled on the server: account is ready */
          title.textContent = "✅ Account created";
          info.textContent = "Your account is ready. You can sign in now.";
          document.getElementById("login-email").value = email;
        } else {
          title.textContent = "✉️ Check your inbox";
          info.innerHTML = "We sent a verification link to<br><strong></strong><br><br>" +
            "Click the link in the email, then sign in here.";
          info.querySelector("strong").textContent = email;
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

    /* 1. Handle /index.html?token=... verification redirect */
    var handled = await _handleVerifyRedirect();
    if (handled) return;

    /* 2. Try to restore session via stored refresh token */
    var restored = await _tryRefresh();
    if (restored) {
      /* Fetch user email for the pill */
      try {
        var res = await fetch(API_BASE + "/api/me/", {
          headers: { Authorization: "Bearer " + _accessToken },
        });
        if (res.ok) {
          var user = await res.json();
          document.getElementById("user-email").textContent = user.email || "";
        }
      } catch (_) {}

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
    if (e.target.closest && e.target.closest("#login-btn, #register-btn, #go-login, #go-register, .auth-footer a, .auth-footer button")) hideAll();
  });
})();

