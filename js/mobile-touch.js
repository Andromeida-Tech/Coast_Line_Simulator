/* mobile-touch.js — map touch controls on phones, part 3 of the phone layout.
   Works with mobile-touch.css. Pinch-zoom, two-finger pan and the bigger
   zone-corner handles live in app.js (the #cv-ui pointer handlers); this file
   adds the crosshair placement mode (phone layout only, PHONE_MQ):
     - a round button under the Layers button toggles it;
     - a fixed crosshair sits in the middle of the free map area (between the
       stats strip and the top of the bottom sheet, --m-sheet-h; in landscape
       between the rail and the side panel, --m-sheet-w), with a glass
       label showing lat/lon and the seabed depth under it;
     - a bar above the sheet: "Add point here" ("Add corner here" in Survey
       zone mode), Undo (the existing #btn-undo) and Done.
   "Add point here" goes through window.mbesTapAt, i.e. exactly the code a tap
   on the map runs. Taps on the map keep working while the mode is on (quick
   use, as in the mock-up); the crosshair is for precise placement, where a
   finger would hide the spot. The hint in the bar says so. */
(function () {
  "use strict";
  /* phone layout: phones (both ways up; landscape = rail + side panel, see
     mobile-sheet.js), and portrait touch tablets (same list in mobile-*.css) */
  var PHONE_MQ = "(max-width: 640px), (pointer: coarse) and (orientation: portrait) and (max-width: 1100px), (pointer: coarse) and (orientation: landscape) and (max-height: 500px), (max-width: 950px) and (orientation: landscape) and (max-height: 500px)";
  var MQ = window.matchMedia(PHONE_MQ);
  var $ = function (id) { return document.getElementById(id); };
  var ui = null, active = false, raf = 0, last = "";

  function svg(path) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + path + "</svg>"; }
  function make(tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; return n; }

  function build() {
    if (ui) return ui;
    var wrap = $("map-wrap"); if (!wrap) return null;
    ui = {};
    ui.fab = make("button", "mmap-round mtouch-fab",
      svg('<circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>'));
    ui.fab.type = "button"; ui.fab.id = "mtouch-fab";
    ui.fab.setAttribute("aria-pressed", "false");
    ui.fab.setAttribute("aria-label", "Place points with a crosshair");
    ui.fab.title = "Place points with a crosshair";

    ui.cross = make("div", "mtouch-cross", "<i></i>"); ui.cross.setAttribute("aria-hidden", "true");
    ui.label = make("div", "mtouch-coords"); ui.label.setAttribute("aria-live", "polite");

    ui.bar = make("div", "mtouch-bar");
    ui.bar.setAttribute("role", "toolbar"); ui.bar.setAttribute("aria-label", "Crosshair placement");
    ui.hint = make("p", "mtouch-hint", "Move the map to aim the crosshair. Tapping the map still adds points too.");
    var row = make("div", "mtouch-row");
    ui.add = make("button", "mtouch-add", svg('<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>') + "<span>Add point here</span>");
    ui.add.type = "button"; ui.add.id = "mtouch-add";
    ui.undo = make("button", "mtouch-ib", svg('<path d="M9 14L4 9l5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 9h10a6 6 0 0 1 0 12h-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'));
    ui.undo.type = "button"; ui.undo.id = "mtouch-undo"; ui.undo.setAttribute("aria-label", "Undo the last point"); ui.undo.title = "Undo";
    ui.done = make("button", "mtouch-done", "Done");
    ui.done.type = "button"; ui.done.id = "mtouch-done";
    row.appendChild(ui.add); row.appendChild(ui.undo); row.appendChild(ui.done);
    ui.bar.appendChild(ui.hint); ui.bar.appendChild(row);

    [ui.fab, ui.cross, ui.label, ui.bar].forEach(function (n) { wrap.appendChild(n); });

    ui.fab.addEventListener("click", function () { setActive(!active); });
    ui.done.addEventListener("click", function () { setActive(false); ui.fab.focus(); });
    ui.undo.addEventListener("click", function () { var u = $("btn-undo"); if (u) u.click(); refresh(true); });
    ui.add.addEventListener("click", function () {
      var c = centre(); if (!c || !window.mbesTapAt) return;
      window.mbesTapAt(c.x, c.y); refresh(true);
    });
    return ui;
  }

  /* the centre of the visible map: under the stats strip, above the sheet */
  function centre() {
    var wrap = $("map-wrap"); if (!wrap) return null;
    var r = wrap.getBoundingClientRect(), top = r.top, bottom = r.bottom;
    var st = $("stats");
    if (st && !st.hidden && st.offsetParent !== null) { var sr = st.getBoundingClientRect(); if (sr.height > 0) top = Math.max(top, sr.bottom); }
    var cs = getComputedStyle(document.documentElement);
    var sheetH = parseFloat(cs.getPropertyValue("--m-sheet-h")) || 0;
    var sheetW = parseFloat(cs.getPropertyValue("--m-sheet-w")) || 0;   /* landscape: side panel at the right */
    bottom = Math.min(bottom, window.innerHeight - sheetH);
    if (bottom - top < 40) bottom = top + 40;
    var left = r.left, right = Math.min(r.right, window.innerWidth - sheetW);
    if (right - left < 40) right = left + 40;
    return { x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2), wrap: r };
  }

  function refresh(force) {
    if (!active || !ui) return;
    var c = centre(); if (!c) return;
    var lx = c.x - c.wrap.left, ly = c.y - c.wrap.top;
    ui.cross.style.left = lx + "px"; ui.cross.style.top = ly + "px";
    ui.label.style.left = lx + "px"; ui.label.style.top = (ly + 40) + "px";
    var v = window.mbesView ? window.mbesView() : null;
    var key = [c.x, c.y, v && v.cx, v && v.cy, v && v.z, v && v.mode, v && v.zoneClosed, v && v.wps, v && v.zone].join("|");
    if (!force && key === last) return;
    last = key;
    var p = window.mbesProbe ? window.mbesProbe(c.x, c.y) : null;
    ui.label.textContent = !p ? "" : !p.inside ? p.text + " · outside the grid"
      : p.text + " · " + (p.land ? "land" : Math.round(p.depth) + " m");
    var zone = v && v.mode === "zone";
    ui.add.lastChild.textContent = zone ? (v.zoneClosed ? "Zone closed" : "Add corner here") : "Add point here";
    ui.add.disabled = !p || !p.inside || (zone ? v.zoneClosed : p.land);
    ui.undo.setAttribute("aria-label", zone ? "Undo the last corner" : "Undo the last point");
    ui.hint.textContent = zone
      ? (v.zoneClosed ? "The zone is closed. Drag a corner to reshape it, or Undo to reopen it."
                      : "Move the map to aim the crosshair. Tapping the map still adds corners too.")
      : "Move the map to aim the crosshair. Tapping the map still adds points too.";
  }

  function loop() { raf = 0; if (!active) return; refresh(false); raf = requestAnimationFrame(loop); }

  function setActive(on) {
    on = !!on && MQ.matches;
    if (on === active) return;
    active = on;
    document.documentElement.classList.toggle("mtouch-xhair", on);
    if (ui) ui.fab.setAttribute("aria-pressed", on ? "true" : "false");
    if (on) {
      if (window.mbesSheet && window.mbesSheet.snap) { try { window.mbesSheet.snap("peek"); } catch (e) { /* sheet not ready */ } }
      last = ""; refresh(true);
      if (!raf) raf = requestAnimationFrame(loop);
    } else if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  /* rAF keeps the label live while panning; these also cover browsers (and
     headless runs) where frames are sparse */
  function nudge() { if (active) refresh(false); }

  function init() {
    if (!build()) return;
    var cv = $("cv-ui");
    if (cv) ["pointermove", "pointerup", "wheel"].forEach(function (t) { cv.addEventListener(t, nudge, { passive: true }); });
    window.addEventListener("resize", nudge);
    if (window.MutationObserver) new MutationObserver(nudge).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    var onMQ = function () { if (!MQ.matches) setActive(false); };
    if (MQ.addEventListener) MQ.addEventListener("change", onMQ); else if (MQ.addListener) MQ.addListener(onMQ);
    document.addEventListener("keydown", function (e) { if (active && e.key === "Escape") setActive(false); });
  }

  window.mbesCrosshair = { set: setActive, active: function () { return active; }, centre: centre, refresh: function () { refresh(true); } };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
