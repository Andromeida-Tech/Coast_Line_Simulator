/* mobile-keyboard.js — the on-screen keyboard on phones and touch tablets.
   ─────────────────────────────────────────────────────────────────
   The keyboard goes over the page; it never changes the layout:
     - the viewport meta asks for interactive-widget=resizes-visual (Android
       Chrome then keeps the layout size, iOS Safari always does);
     - where a browser still shrinks the page (older Chrome, Firefox), the
       page can get wider than tall: while a field has focus on a phone held
       upright, mobile-sheet.js keeps the portrait layout anyway
       (window.mbesKb.holdPortrait(), checked in its landNow());
     - the keyboard height comes from window.visualViewport:
         kb = layout height - visualViewport.height - visualViewport.offsetTop
       While a field has focus and kb > 80 px, html.mkb-on is set and --kb-h
       (px) on <html>; mobile-keyboard.css lifts what must stay visible:
         dashboard sheet: sits on the keyboard (bottom = --kb-h), height
           capped to the room above it (mobile-sheet.js), tab bar hidden;
         setup page: the footer stays at the page bottom under the keyboard,
           unless the field is in it (Region: html.mkb-foot, footer lifted);
         sign-in: room below the card so the field and its button scroll up.
       The focused field is then scrolled into view above the keyboard
       inside its own scroller (sheet body, #setup, #auth-overlay).
     - when the field loses focus (and no other field takes it), or the
       keyboard goes down, everything is put back.
   Mouse / fine-pointer devices are not touched: nothing runs unless
   (pointer: coarse) matches when a field gets focus.
   window.mbesKb = { up(), height(), typing(), holdPortrait() }. */
(function () {
  "use strict";
  var html = document.documentElement;
  var COARSE = window.matchMedia ? window.matchMedia("(pointer: coarse)") : { matches: false };
  var MIN = 80, MARGIN = 12;
  var NOKB = /^(checkbox|radio|button|submit|reset|file|range|color|image|hidden)$/i;
  var field = null, up = false, kb = 0, offT = 0, revT = [];

  function vvp() { return window.visualViewport || null; }
  function isField(n) {
    if (!n || n.nodeType !== 1) return false;
    if (n.isContentEditable) return true;
    var t = n.tagName;
    if (t === "TEXTAREA" || t === "SELECT") return !n.disabled;
    if (t === "INPUT") return !n.disabled && !n.readOnly && !NOKB.test(n.type || "text");
    return false;
  }
  /* the real shape of the screen, not of the (maybe shrunk) viewport */
  function screenPortrait() {
    var so = window.screen && window.screen.orientation && window.screen.orientation.type;
    if (so) return so.indexOf("portrait") === 0;
    if (typeof window.orientation === "number") return Math.abs(window.orientation) !== 90;
    var s = window.screen || {};
    return !(s.width > s.height);
  }
  function measure() {
    var v = vvp();
    if (!v || !field) return 0;
    if (v.scale && Math.abs(v.scale - 1) > 0.05) return up ? kb : 0;   /* pinch zoom: keep what we had */
    var base = Math.max(window.innerHeight || 0, html.clientHeight || 0);
    return Math.max(0, Math.round(base - v.height - (v.offsetTop || 0)));
  }

  function sheetSync() {
    if (window.mbesSheet && typeof window.mbesSheet.keyboard === "function") {
      try { window.mbesSheet.keyboard(); } catch (e) { console.error(e); }
    }
  }
  function update() {
    var k = measure(), u = k > MIN;
    var changed = u !== up || (u && Math.abs(k - kb) > 1);
    var inFoot = u && !!(field && field.closest && field.closest(".setup-foot"));
    if (inFoot !== html.classList.contains("mkb-foot")) { html.classList.toggle("mkb-foot", inFoot); changed = true; }
    if (!changed) return;
    up = u; kb = u ? k : 0;
    if (u) html.style.setProperty("--kb-h", kb + "px");
    else html.style.removeProperty("--kb-h");
    html.classList.toggle("mkb-on", u);
    sheetSync();
    if (u) reveal();
  }

  /* the nearest ancestor that scrolls vertically */
  function scroller(n) {
    for (n = n && n.parentElement; n && n !== document.body && n !== html; n = n.parentElement) {
      var oy = getComputedStyle(n).overflowY;
      if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return null;
  }
  function shown(n) { return !!n && n.offsetParent !== null && n.getBoundingClientRect().height > 0; }
  /* scroll the focused field (and, on sign-in, its main button) to sit
     between the top of its scroller and the top of the keyboard */
  function revealNow() {
    var el = field;
    if (!el || !up || document.activeElement !== el) return;
    var foot = el.closest && el.closest(".setup-foot");
    if (foot) return;                       /* the lifted footer is already above the keyboard */
    var sc = scroller(el);
    if (!sc) return;
    var r = el.getBoundingClientRect(), sr = sc.getBoundingClientRect();
    var top = sr.top + MARGIN, bot = Math.min(sr.bottom, window.innerHeight - kb) - MARGIN;
    /* setup: the sticky footer covers the bottom of #setup when it is
       taller than the keyboard (short keyboards, landscape) */
    var sf = sc.querySelector(":scope > .setup-card > .setup-foot");
    if (sf && shown(sf)) bot = Math.min(bot, sf.getBoundingClientRect().top - MARGIN);
    var a = r.top, b = r.bottom;
    var box = el.closest && el.closest(".auth-box");
    if (box) {
      var btn = [].filter.call(box.querySelectorAll(".auth-btn:not(.secondary)"), shown)[0];
      if (btn) {
        var br = btn.getBoundingClientRect();
        if (br.top > r.top && br.bottom - a <= bot - top) b = Math.max(b, br.bottom);
      }
    }
    if (bot - top < b - a) b = a + (bot - top);       /* too tall: the field's top wins */
    var d = 0;
    if (b > bot) d = b - bot; else if (a < top) d = a - top;
    if (Math.abs(d) >= 1) sc.scrollTop += d;
  }
  /* run now and again once the keyboard and the sheet have settled */
  function reveal() {
    revT.forEach(clearTimeout);
    revT = [0, 60, 320].map(function (ms) { return setTimeout(revealNow, ms); });
  }

  function onFocusIn(e) {
    var t = e.target;
    if (!isField(t) || !COARSE.matches) return;
    clearTimeout(offT);
    var was = field;
    field = t;
    if (!was) sheetSync();                  /* typing starts: re-decide portrait/landscape */
    update();
    if (up) reveal();
  }
  function onFocusOut() {
    if (!field) return;
    clearTimeout(offT);
    /* wait a moment: focus may be moving to the next field, and the layout
       must not change between the tap-down and the click on a button */
    offT = setTimeout(function () {
      var a = document.activeElement;
      if (isField(a) && COARSE.matches) { field = a; update(); return; }
      field = null;
      update();
      sheetSync();
    }, 250);
  }

  function start() {
    var v = vvp();
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    if (v) {
      v.addEventListener("resize", function () { if (field) update(); if (up) reveal(); });
      v.addEventListener("scroll", function () { if (field) update(); });
    }
    /* a browser that shrinks the page instead: re-check on window resize */
    window.addEventListener("resize", function () { if (field) update(); });
  }

  window.mbesKb = {
    up: function () { return up; },
    height: function () { return up ? kb : 0; },
    typing: function () { return !!field; },
    /* true while typing on a phone held upright: the layout stays portrait */
    holdPortrait: function () { return !!field && COARSE.matches && screenPortrait(); },
  };
  start();
})();
