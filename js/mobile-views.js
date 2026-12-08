/* mobile-views.js — full-screen Side views and 3D on phones.
   ─────────────────────────────────────────────────────────────────
   Only while the phone layout is on (html.msheet-on, set by
   mobile-sheet.js; html.mmap-on by mobile-map.js). Nothing changes on
   desktop or on tablets in the desktop layout.

   3D:  ⤢ (#btn-3d-big) opens the 3D view full screen instead of making it
        bigger in place: #v3d gets .mviews-fs (a fixed overlay, see
        mobile-views.css) and .big (which stops app.js's title-bar drag).
        Its own ⤢ / ✕ are hidden; a "close full screen" ✕ takes their
        place. app.js redraws #cv-3d through its ResizeObserver.
   Side views: an expand button (⤢) in the card header moves #sv-panel
        out of the bottom sheet into a full-screen overlay (the sheet has
        a backdrop-filter, so a fixed child could not escape it), and back
        to the same spot on close. Charts are redrawn with
        window.mbesRefreshPanels() on open, on close and on resize.
   Both: ✕, Esc and the back gesture (history.pushState + popstate) close
        full screen. In portrait a one-line "Turn your phone sideways" hint
        shows until dismissed (sessionStorage).
   Ids and classes here are prefixed mviews-. */
(function () {
  "use strict";
  var HINT_KEY = "mbesViewsRotateHintOff";
  var root = document.documentElement;
  var openKind = null;          /* null | "3d" | "sv" */
  var pushed = false;           /* our history entry is on top */
  var wasBig = false, returnFocus = null;
  var svPlace = null, overlay = null, svX = null, svExp = null, v3X = null, hint = null;
  var refreshT = 0;

  function $(id) { return document.getElementById(id); }
  function phone() { return root.classList.contains("msheet-on"); }
  function call(fn) { if (typeof window[fn] === "function") { try { window[fn](); } catch (e) { console.error(e); } } }
  function hintOff() { try { return sessionStorage.getItem(HINT_KEY) === "1"; } catch (e) { return false; } }
  var hintDismissed = hintOff();

  var ICON_EXPAND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>';
  var ICON_ROTATE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7.5" y="3" width="9" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.5 14.5a8.5 8.5 0 0 0 7 6.4M20.5 9.5a8.5 8.5 0 0 0-5-6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M8.6 19.2l1.9 1.7-1.6 1.9M17.2 2.1l-1.7 1.4 1.5 1.9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function button(cls, label, html) {
    var b = document.createElement("button");
    b.type = "button"; b.className = cls;
    b.setAttribute("aria-label", label); b.title = label;
    b.innerHTML = html;
    return b;
  }

  /* ── build (once) ─────────────────────────────────────────────── */
  function build() {
    var sv = $("sv-panel"), head = sv && sv.querySelector(".card-head"), v3 = $("v3d");
    if (!sv || !head || !v3) return false;

    svExp = button("mviews-btn mviews-expand", "Open side views full screen", ICON_EXPAND);
    svExp.id = "mviews-sv-expand";
    svExp.addEventListener("click", function () { if (phone()) open("sv", svExp); });
    head.insertBefore(svExp, $("sv-close"));

    overlay = document.createElement("div");
    overlay.id = "mviews-sv"; overlay.className = "mviews-overlay";
    overlay.hidden = true;
    overlay.setAttribute("role", "dialog"); overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Side views, full screen");
    document.body.appendChild(overlay);

    svX = button("mviews-btn mviews-x", "Close full screen", ICON_X);
    svX.addEventListener("click", requestClose);
    v3X = button("mviews-btn mviews-x", "Close full screen", ICON_X);
    v3X.id = "mviews-3d-x";
    v3X.addEventListener("click", requestClose);

    hint = document.createElement("div");
    hint.className = "mviews-hint"; hint.setAttribute("role", "note");
    hint.innerHTML = '<span class="mviews-hint-ic">' + ICON_ROTATE + '</span><span class="mviews-hint-tx">Turn your phone sideways for wider charts</span>';
    var hx = button("mviews-hint-x", "Dismiss hint", ICON_X);
    hx.addEventListener("click", dismissHint);
    hint.appendChild(hx);

    /* ⤢ on a phone: full screen instead of bigger-in-place (capture, so
       app.js's own toggle does not run) */
    var big = $("btn-3d-big");
    if (big) big.addEventListener("click", function (e) {
      if (!phone()) return;
      e.stopImmediatePropagation(); e.preventDefault();
      if (openKind === "3d") requestClose(); else open("3d", big);
    }, true);

    /* the 3D view closed (or the side views hidden) from elsewhere */
    if (window.MutationObserver) {
      new MutationObserver(function () { if (openKind === "3d" && v3.hidden) requestClose(); })
        .observe(v3, { attributes: true, attributeFilter: ["hidden"] });
      new MutationObserver(function () {
        if (openKind && !phone()) requestClose();
        syncHint();
      }).observe(root, { attributes: true, attributeFilter: ["class"] });
    }
    return true;
  }

  /* ── open / close ─────────────────────────────────────────────── */
  function open(kind, from) {
    if (openKind || !phone()) return;
    returnFocus = from || document.activeElement;
    if (kind === "3d") {
      var v3 = $("v3d"); if (!v3 || v3.hidden) return;
      wasBig = v3.classList.contains("big");
      v3.classList.add("big", "mviews-fs");
      v3.setAttribute("role", "dialog"); v3.setAttribute("aria-modal", "true");
      v3.setAttribute("aria-label", "3D survey patch, full screen");
      v3.querySelector(".head").appendChild(v3X);
      v3.insertBefore(hint, $("v3d-viewport"));
      openKind = "3d";
      root.classList.add("mviews-fs-on", "mviews-fs-3d");
      v3X.focus({ preventScroll: true });
    } else {
      var sv = $("sv-panel"); if (!sv) return;
      if (!svPlace) svPlace = document.createComment(" mviews: #sv-panel ");
      sv.parentNode.insertBefore(svPlace, sv);
      sv.hidden = false;
      sv.classList.add("mviews-fs");
      sv.querySelector(".card-head").appendChild(svX);
      overlay.appendChild(sv);
      sv.insertBefore(hint, sv.querySelector(".card-head").nextSibling);
      overlay.hidden = false;
      openKind = "sv";
      root.classList.add("mviews-fs-on", "mviews-fs-sv");
      svX.focus({ preventScroll: true });
      refreshSoon(0); refreshSoon(80);
    }
    syncHint();
    try { history.pushState({ mviewsFs: kind }, ""); pushed = true; } catch (e) { pushed = false; }
    call("mbesRelayout");
  }

  function doClose() {
    var kind = openKind; if (!kind) return;
    openKind = null;
    root.classList.remove("mviews-fs-on", "mviews-fs-3d", "mviews-fs-sv");
    if (hint.parentNode) hint.parentNode.removeChild(hint);
    if (kind === "3d") {
      var v3 = $("v3d");
      v3.classList.remove("mviews-fs");
      if (!wasBig) v3.classList.remove("big");
      v3.removeAttribute("role"); v3.removeAttribute("aria-modal"); v3.removeAttribute("aria-label");
      if (v3X.parentNode) v3X.parentNode.removeChild(v3X);
    } else {
      var sv = $("sv-panel");
      sv.classList.remove("mviews-fs");
      if (svX.parentNode) svX.parentNode.removeChild(svX);
      /* back where it came from — unless the sheet already moved it
         (phone layout turned off while it was open) */
      if (overlay.contains(sv) && svPlace && svPlace.parentNode) svPlace.parentNode.insertBefore(sv, svPlace.nextSibling);
      if (svPlace && svPlace.parentNode) svPlace.parentNode.removeChild(svPlace);
      overlay.hidden = true;
      refreshSoon(0); refreshSoon(300);
    }
    call("mbesRelayout");
    var f = returnFocus; returnFocus = null;
    if (f && f.isConnected && f.offsetParent !== null) { try { f.focus({ preventScroll: true }); } catch (e) {} }
  }

  /* ✕ / Esc: close and drop our history entry */
  function requestClose() {
    if (!openKind) return;
    var ours = pushed && history.state && history.state.mviewsFs;
    pushed = false;
    doClose();
    if (ours) { try { history.back(); } catch (e) {} }
  }
  window.addEventListener("popstate", function () {
    if (!openKind) return;
    pushed = false;
    doClose();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !openKind) return;
    e.preventDefault(); e.stopImmediatePropagation();
    requestClose();
  }, true);

  /* ── charts follow the overlay's size ─────────────────────────── */
  function refreshSoon(ms) {
    setTimeout(function () { call("mbesRefreshPanels"); }, ms || 0);
  }
  window.addEventListener("resize", function () {
    if (!openKind) return;
    clearTimeout(refreshT);
    refreshT = setTimeout(function () { call("mbesRefreshPanels"); }, 80);
  });
  window.addEventListener("orientationchange", function () {
    if (openKind) setTimeout(function () { call("mbesRefreshPanels"); }, 200);
  });

  /* ── rotate hint ──────────────────────────────────────────────── */
  function syncHint() { root.classList.toggle("mviews-hint-off", hintDismissed); }
  function dismissHint() {
    hintDismissed = true;
    try { sessionStorage.setItem(HINT_KEY, "1"); } catch (e) {}
    syncHint();
    var x = openKind === "3d" ? v3X : svX;
    if (x && x.isConnected) x.focus({ preventScroll: true });
    /* the chart area grew: redraw (3D too, in case its ResizeObserver lags) */
    if (openKind) refreshSoon(0);
  }

  function start() { if (build()) syncHint(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();

  window.mbesViews = {
    open: function (kind) { open(kind === "3d" ? "3d" : "sv"); },
    close: requestClose,
    state: function () { return { open: openKind, hintDismissed: hintDismissed }; },
  };
})();
