/* steppers.js: - / + buttons on number fields (phones and tablets).

   On a touch screen ((pointer: coarse)) or in the phone layout (html.mmap-on)
   the often-tuned number fields get a − and a + button. A press sets the
   field's value and fires "input" then "change", exactly as typing does, so
   app.js reacts the same way. Tapping the number itself still lets the user
   type an exact value (inputmode gives the number pad).

   Step rules per field: bands ([upTo, step] pairs: the step used below upTo)
   or a ladder of fixed values; the input's own min / max clamp everything.

   With a mouse on a desktop layout nothing is added. Turning off (layout
   change) puts the original markup back: the survey-control tiles only gain
   two buttons and a class; form fields get the input moved back out of the
   wrapper. A MutationObserver re-adds the buttons if a field is re-rendered.

   window.mbesSteppers = { on(), refresh(), next(id, dir) } for tests. */
(function () {
  "use strict";

  function bands(list) {
    return function (v, dir) {
      for (var i = 0; i < list.length; i++) { var b = list[i]; if (dir > 0 ? v < b[0] - 1e-9 : v <= b[0] + 1e-9) return b[1]; }
      return list[list.length - 1][1];
    };
  }
  var INF = 1e15;
  /* hi: an upper limit for fields without a max attribute (app.js clamps there too) */
  var CFG = {
    /* Survey controls */
    "inp-depth":    { step: bands([[20, 1], [100, 5], [INF, 10]]), dec: 0 },
    "inp-speed":    { step: bands([[3, 0.1], [INF, 0.5]]), dec: 1 },
    "inp-simspeed": { ladder: [1, 5, 10, 25, 50, 100, 200, 500, 1000] },
    "inp-stripx":   { ladder: [1, 2, 3, 5, 10, 20, 50, 100, 200] },
    /* Mission planner */
    "ms-hdg-deg":   { step: bands([[INF, 5]]), dec: 0, wrap: true },
    "ms-space-m":   { step: bands([[20, 1], [100, 5], [500, 10], [INF, 50]]), dec: 0 },
    "ms-overlap":   { step: bands([[INF, 5]]), dec: 0 },
    "ms-turn":      { step: bands([[10, 1], [INF, 5]]), dec: 0 },
    "ms-cross":     { step: bands([[INF, 0.5]]), dec: 1 },
    /* Echosounder editor */
    "p-along":      { step: bands([[2, 0.1], [INF, 0.5]]), dec: 1 },
    "p-cross":      { step: bands([[INF, 5]]), dec: 0 },
    "p-range":      { step: bands([[20, 1], [100, 5], [INF, 10]]), dec: 0, hi: 5000 },
    "p-rating":     { ladder: [50, 100, 200, 300, 500, 1000, 1500, 2000, 3000, 6000] },
    "p-ping":       { step: bands([[1, 0.1], [INF, 0.5]]), dec: 1, hi: 200 },
    "p-sound":      { step: bands([[INF, 5]]), dec: 0 }
  };
  var IDS = Object.keys(CFG);
  var ICON = {
    dn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 12h12"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg>'
  };
  var HOLD_DELAY = 400, HOLD_EVERY = 90, HOLD_MIN = 45;

  var root = document.documentElement;
  var coarseMq = window.matchMedia ? window.matchMedia("(pointer: coarse)") : null;
  var recs = {};          /* id -> { inp, kind: "tile" | "field", host, dn, up, im, onVal } */
  var on = false, obs = null, syncTimer = 0, rewrapQueued = false;

  /* ── step logic ─────────────────────────────────────────────────── */
  function limits(inp) {
    var c = CFG[inp.id], lo = parseFloat(inp.min), hi = parseFloat(inp.max);
    if (!isFinite(lo)) lo = -Infinity;
    if (!isFinite(hi)) hi = c.hi != null ? c.hi : Infinity;
    if (c.ladder) { lo = Math.max(lo, c.ladder[0]); hi = Math.min(hi, c.ladder[c.ladder.length - 1]); }
    return { lo: lo, hi: hi };
  }
  function current(inp) {
    var v = parseFloat(inp.value);
    if (!isFinite(v)) v = parseFloat(inp.defaultValue);
    if (!isFinite(v)) v = limits(inp).lo;
    return isFinite(v) ? v : 0;
  }
  function round(n, dec) { return +n.toFixed(dec == null ? 6 : dec); }
  function next(inp, dir) {
    var c = CFG[inp.id], L = limits(inp), v = current(inp), n;
    if (c.ladder) {
      var a = c.ladder, i;
      if (dir > 0) { n = a[a.length - 1]; for (i = 0; i < a.length; i++) if (a[i] > v + 1e-9) { n = a[i]; break; } }
      else { n = a[0]; for (i = a.length - 1; i >= 0; i--) if (a[i] < v - 1e-9) { n = a[i]; break; } }
    } else {
      var s = c.step(v, dir), k = v / s;
      /* go to the next multiple of the step in that direction (0.55 + 0.1 -> 0.6) */
      n = dir > 0 ? (Math.floor(k + 1e-6) + 1) * s : (Math.ceil(k - 1e-6) - 1) * s;
      if (c.wrap) {
        if (n > L.hi + 1e-9) n = L.lo;
        else if (n < L.lo - 1e-9) n = Math.floor(L.hi / s + 1e-6) * s;
      }
      n = round(n, c.dec);
    }
    return Math.min(L.hi, Math.max(L.lo, n));
  }
  function canStep(inp, dir) {
    if (CFG[inp.id].wrap) return true;
    var L = limits(inp), v = parseFloat(inp.value);
    if (!isFinite(v)) return true;
    return dir > 0 ? v < L.hi - 1e-9 : v > L.lo + 1e-9;
  }

  /* ── one press ──────────────────────────────────────────────────── */
  function stepOnce(rec, dir) {
    var inp = rec.inp;
    if (!canStep(inp, dir)) return false;
    var n = next(inp, dir), s = String(n);
    if (s === inp.value) { sync(rec); return false; }
    inp.value = s;
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    inp.dispatchEvent(new Event("change", { bubbles: true }));
    sync(rec);
    return true;
  }
  function sync(rec) {
    if (!rec.dn) return;
    var dnOk = canStep(rec.inp, -1), upOk = canStep(rec.inp, 1);
    if (rec.dn.disabled === dnOk) rec.dn.disabled = !dnOk;
    if (rec.up.disabled === upOk) rec.up.disabled = !upOk;
  }
  function syncAll() { IDS.forEach(function (id) { if (recs[id]) sync(recs[id]); }); }

  /* ── press and hold ─────────────────────────────────────────────── */
  function labelOf(inp) {
    var sv = inp.closest(".sv"), t = "";
    if (sv && sv.querySelector(".k")) t = sv.querySelector(".k").textContent;
    else {
      var lab = inp.id && document.querySelector('label[for="' + inp.id + '"]');
      if (lab) for (var n = lab.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) t += n.nodeValue;
    }
    t = t.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
    return t || inp.getAttribute("aria-label") || inp.id;
  }
  function makeBtn(rec, dir) {
    var b = document.createElement("button"), name = labelOf(rec.inp);
    b.type = "button";
    b.className = "stp-btn " + (dir > 0 ? "stp-up" : "stp-dn");
    b.innerHTML = dir > 0 ? ICON.up : ICON.dn;
    b.setAttribute("aria-label", (dir > 0 ? "Increase " : "Decrease ") + name);
    b.setAttribute("aria-controls", rec.inp.id);
    var hold = null, viaPointer = false, clearFlag = 0;
    function stop() {
      if (!hold) return;
      clearTimeout(hold.t); hold = null;
      b.classList.remove("pressed");
    }
    function tick() {
      if (!hold) return;
      if (!stepOnce(rec, dir)) { stop(); return; }
      hold.n++;
      hold.t = setTimeout(tick, Math.max(HOLD_MIN, HOLD_EVERY - hold.n * 3));
    }
    b.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();             /* the input keeps / does not take focus: no keyboard */
      stop();
      viaPointer = true; clearTimeout(clearFlag);
      if (b.disabled) return;
      b.classList.add("pressed");
      stepOnce(rec, dir);
      hold = { n: 0, id: e.pointerId, t: setTimeout(tick, HOLD_DELAY) };
    });
    function end(e) {
      if (hold && e.pointerId !== hold.id) return;
      stop();
      clearTimeout(clearFlag);
      clearFlag = setTimeout(function () { viaPointer = false; }, 700);
    }
    b.addEventListener("pointerup", end);
    b.addEventListener("pointercancel", end);
    b.addEventListener("pointerleave", end);
    b.addEventListener("lostpointercapture", end);
    b.addEventListener("mousedown", function (e) { e.preventDefault(); });
    b.addEventListener("contextmenu", function (e) { e.preventDefault(); });   /* long press menu */
    b.addEventListener("click", function (e) {
      e.preventDefault();
      if (viaPointer) { viaPointer = false; clearTimeout(clearFlag); return; }   /* already stepped on pointerdown */
      stepOnce(rec, dir);           /* keyboard (Enter / Space) or a scripted click */
    });
    rec.stops = (rec.stops || []).concat(stop);
    return b;
  }

  /* ── wrap / unwrap ──────────────────────────────────────────────── */
  function wrap(inp) {
    var id = inp.id, old = recs[id];
    if (old && old.inp === inp && inp.isConnected && old.host.isConnected &&
        (old.kind === "tile" ? old.dn.parentNode === old.host : inp.parentNode === old.host)) return;
    if (old) unwrap(id);
    if (inp.closest(".stp") || (inp.closest(".sv") && inp.closest(".sv").classList.contains("stp-tile"))) return;
    var c = CFG[id], rec = { inp: inp, im: inp.getAttribute("inputmode") };
    var fine = c.ladder ? false : (c.dec > 0);
    inp.setAttribute("inputmode", fine ? "decimal" : "numeric");
    var sv = inp.closest(".sv");
    if (sv && sv.querySelector(".v")) {
      /* Survey controls tile: [−] label / value [+], buttons are direct children */
      rec.kind = "tile"; rec.host = sv;
      rec.dn = makeBtn(rec, -1); rec.up = makeBtn(rec, 1);
      sv.insertBefore(rec.dn, sv.firstChild);
      sv.appendChild(rec.up);
      sv.classList.add("stp-tile");
    } else {
      rec.kind = "field";
      var w = document.createElement("span");
      w.className = "stp";
      rec.host = w;
      rec.dn = makeBtn(rec, -1); rec.up = makeBtn(rec, 1);
      inp.parentNode.insertBefore(w, inp);
      w.appendChild(rec.dn); w.appendChild(inp); w.appendChild(rec.up);
    }
    rec.onVal = function () { sync(rec); };
    inp.addEventListener("input", rec.onVal);
    inp.addEventListener("change", rec.onVal);
    recs[id] = rec;
    sync(rec);
  }
  function unwrap(id) {
    var rec = recs[id];
    if (!rec) return;
    delete recs[id];
    (rec.stops || []).forEach(function (f) { f(); });
    var inp = rec.inp, focused = document.activeElement === inp;
    inp.removeEventListener("input", rec.onVal);
    inp.removeEventListener("change", rec.onVal);
    if (rec.im == null) inp.removeAttribute("inputmode"); else inp.setAttribute("inputmode", rec.im);
    if (rec.kind === "tile") {
      if (rec.dn.parentNode) rec.dn.parentNode.removeChild(rec.dn);
      if (rec.up.parentNode) rec.up.parentNode.removeChild(rec.up);
      rec.host.classList.remove("stp-tile");
      if (!rec.host.classList.length) rec.host.removeAttribute("class");
    } else {
      var w = rec.host;
      if (w.parentNode && inp.parentNode === w) w.parentNode.insertBefore(inp, w);
      if (w.parentNode) w.parentNode.removeChild(w);
      if (focused) try { inp.focus({ preventScroll: true }); } catch (_) {}
    }
  }
  function wrapAll() {
    IDS.forEach(function (id) {
      var inp = document.getElementById(id);
      if (inp && inp.type === "number") wrap(inp);
      else if (recs[id]) unwrap(id);
    });
  }

  /* ── on / off ───────────────────────────────────────────────────── */
  function wanted() { return !!((coarseMq && coarseMq.matches) || root.classList.contains("mmap-on")); }
  function queueRewrap() {
    if (rewrapQueued) return;
    rewrapQueued = true;
    setTimeout(function () { rewrapQueued = false; if (on) wrapAll(); }, 0);
  }
  function start() {
    if (on) return;
    on = true;
    root.classList.add("has-stp");
    wrapAll();
    if (window.MutationObserver) {
      obs = new MutationObserver(function (list) {
        for (var i = 0; i < list.length; i++) {
          var m = list[i];
          if (m.addedNodes.length || m.removedNodes.length) { queueRewrap(); return; }
        }
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }
    /* app.js sometimes writes values (loading a model, the depth max) without events */
    syncTimer = setInterval(syncAll, 600);
  }
  function stop() {
    if (!on) return;
    on = false;
    if (obs) { obs.disconnect(); obs = null; }
    clearInterval(syncTimer);
    IDS.forEach(unwrap);
    root.classList.remove("has-stp");
  }
  function update() { if (wanted()) start(); else stop(); }

  if (coarseMq) {
    if (coarseMq.addEventListener) coarseMq.addEventListener("change", update);
    else if (coarseMq.addListener) coarseMq.addListener(update);
  }
  if (window.MutationObserver) new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("resize", update);
  window.addEventListener("orientationchange", update);
  document.addEventListener("focusin", function (e) { var r = e.target && recs[e.target.id]; if (r) sync(r); });

  window.mbesSteppers = {
    on: function () { return on; },
    refresh: function () { update(); if (on) { wrapAll(); syncAll(); } },
    next: function (id, dir) { var i = document.getElementById(id); return i && CFG[id] ? next(i, dir) : null; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", update);
  else update();
})();
