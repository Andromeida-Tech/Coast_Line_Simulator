/* mobile-touch.js — map touch controls on phones, part 3 of the phone layout.
   Works with mobile-touch.css. Pinch-zoom, two-finger pan and the bigger
   zone-corner handles live in app.js (the #cv-ui pointer handlers); this file
   adds the crosshair placement mode (MQ: the phone layout, PHONE_MQ, and
   any touch-only screen, i.e. landscape touch tablets in the desktop layout):
     - a round button under the Layers button toggles it;
     - a fixed crosshair sits in the middle of the free map area (phone:
       between the stats strip and the top of the bottom sheet, --m-sheet-h;
       in landscape between the rail and the side panel, --m-sheet-w;
       desktop layout: right of the left panels, left of Side views and
       above the 3D panel), with a glass label showing lat/lon and the
       seabed depth under it;
     - a bar above the sheet (desktop layout: at the bottom centre of the
       free map area, above the legend): "Add point here" ("Add corner
       here" in Zone mode; in View it switches to the plan on show, Route or Zone), Undo (the existing #btn-undo) and Done.
   Touch has no hover, so the crosshair stands in for the mouse: each time
   it or the view moves, window.mbesReadAt (app.js) reads the spot under it
   into the stats bar, the Readout card and the Side views, with "Readout
   at" = "crosshair". Turning the mode off clears that (mbesReadAt(null)).
   "Add point here" goes through window.mbesTapAt, i.e. exactly the code a tap
   on the map runs. Taps on the map keep working while the mode is on (quick
   use, as in the mock-up); the crosshair is for precise placement, where a
   finger would hide the spot. The hint in the bar says where the readings
   are. */
(function () {
  "use strict";
  /* phone layout: phones (both ways up; landscape = rail + side panel, see
     mobile-sheet.js), and portrait touch tablets (same list in mobile-*.css) */
  var PHONE_MQ = "(max-width: 640px), (pointer: coarse) and (orientation: portrait) and (max-width: 1100px), (pointer: coarse) and (orientation: landscape) and (max-height: 500px), (max-width: 950px) and (orientation: landscape) and (max-height: 500px)";
  /* the crosshair: phone layout, or a touch-only screen of any size */
  var MQ = window.matchMedia(PHONE_MQ + ", (pointer: coarse) and (hover: none)");
  var $ = function (id) { return document.getElementById(id); };
  var ui = null, active = false, raf = 0, last = "";

  /* the hint: where the readings are (the stats bar is at the top on
     phones, under the map in the desktop layout) */
  function hint(zone) {
    var where = document.documentElement.classList.contains("mmap-on") ? "The top bar" : "The bar under the map";
    return (zone ? "Move the map to aim the crosshair at the next corner. " : "Move the map to aim the crosshair. ") + where + " shows the readings here.";
  }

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
    ui.hint = make("p", "mtouch-hint", hint(false));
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
      /* View only reads the map: adding a point means Route */
      var v = window.mbesView ? window.mbesView() : null;
      if (v && v.mode === "view" && window.mbesSetMode) window.mbesSetMode(v.plan === "zone" ? "zone" : "wp");
      window.mbesTapAt(c.x, c.y); refresh(true);
    });
    return ui;
  }

  function shown(n) { return !!(n && !n.hidden && n.offsetParent !== null && n.getBoundingClientRect().height > 0); }

  /* the centre of the visible map: under the stats strip, above the sheet */
  function centre() {
    var wrap = $("map-wrap"); if (!wrap) return null;
    var r = wrap.getBoundingClientRect(), top = r.top, bottom = r.bottom;
    if (!document.documentElement.classList.contains("mmap-on")) return deskCentre(wrap, r);
    if (ui) { ui.bar.classList.remove("mtouch-tight"); ui.bar.classList.remove("mtouch-narrow"); }
    var st = $("stats");
    if (st && !st.hidden && st.offsetParent !== null) { var sr = st.getBoundingClientRect(); if (sr.height > 0) top = Math.max(top, sr.bottom); }
    var cs = getComputedStyle(document.documentElement);
    var sheetH = parseFloat(cs.getPropertyValue("--m-sheet-h")) || 0;
    var sheetW = parseFloat(cs.getPropertyValue("--m-sheet-w")) || 0;   /* landscape: side panel at the right */
    bottom = Math.min(bottom, window.innerHeight - sheetH);
    if (bottom - top < 40) bottom = top + 40;
    var left = r.left, right = Math.min(r.right, window.innerWidth - sheetW);
    if (right - left < 40) right = left + 40;
    /* landscape (short screen): the bar sits over the bottom of the map, so
       the crosshair is centred in the area above it; refresh() puts the
       label beside the crosshair when there is no room under it */
    var land = document.documentElement.classList.contains("mland-on"), free = null;
    if (land && ui && active && ui.bar.offsetHeight) {
      var barTop = window.innerHeight - (parseFloat(getComputedStyle(ui.bar).bottom) || 0) - ui.bar.offsetHeight;
      if (barTop - 8 - top >= 72) bottom = Math.min(bottom, barTop - 8);
      free = { top: top, bottom: bottom, left: left, right: right };
      ui.bar.classList.toggle("mtouch-narrow", ui.bar.offsetWidth < 330);   /* "Add here" */
    }
    if (bottom - top < 40) bottom = top + 40;
    return { x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2), wrap: r, free: free };
  }

  /* the coordinate label: 40 px under the crosshair; phone landscape: beside
     it (right, else left) when it would reach the bar (c.free from centre()) */
  function placeLabel(c) {
    var lx = c.x - c.wrap.left, ly = c.y - c.wrap.top, f = c.free, side = "";
    var L = ui.label, wrapIt = false;
    L.classList.remove("mtouch-wrap");
    if (f) {
      var full = Math.max(120, Math.round(f.right - f.left - 16));
      L.style.maxWidth = full + "px";
      var lw = L.offsetWidth, lh = L.offsetHeight || 26;
      if (c.y + 40 + lh > f.bottom + 4) {
        var fr = f.right;   /* the Layers + crosshair buttons at the right edge */
        [$("right"), ui.fab].forEach(function (n) {
          if (!shown(n)) return;
          var b = n.getBoundingClientRect();
          if (b.top < c.y + 32 && b.bottom > c.y - 32) fr = Math.min(fr, b.left);
        });
        var roomR = fr - 6 - (c.x + 40), roomL = c.x - 40 - (f.left + 6);
        if (lw <= roomR) side = "r";
        else if (lw <= roomL) side = "l";
        else if (Math.max(roomR, roomL) >= 90) {   /* on two or three lines beside it */
          side = roomR >= roomL ? "r" : "l"; wrapIt = true;
          L.style.maxWidth = Math.round(Math.max(roomR, roomL)) + "px";
        }
      }
    } else L.style.maxWidth = "";
    L.classList.toggle("mtouch-wrap", wrapIt);
    L.classList.toggle("mtouch-side", side === "r");
    L.classList.toggle("mtouch-side-l", side === "l");
    L.style.left = (side === "r" ? lx + 40 : side === "l" ? lx - 40 : lx) + "px";
    L.style.top = (side ? ly : ly + 40) + "px";
  }

  /* desktop layout (touch tablets in landscape): the free map area is
     right of the left dock (--left-offset from app.js), left of Side views
     and above the 3D panel (unless it was moved). The bar sits at the
     bottom of that area, above the legend strip; at that height only the
     rail and the open panels count, so it may use the empty space under
     short panels. The crosshair is centred in the area above the bar. */
  function deskCentre(wrap, r) {
    var top = r.top, L = r.left + (parseFloat(getComputedStyle(wrap).getPropertyValue("--left-offset")) || 0), R = r.right, B = r.bottom;
    var sv = $("sv-panel"), v3 = $("v3d"), lg = document.querySelector("#legend-dock .legend-strip");
    if (shown(sv)) R = Math.min(R, sv.getBoundingClientRect().left - 10);
    if (shown(v3) && !v3.classList.contains("moved")) B = Math.min(B, v3.getBoundingClientRect().top - 10);
    if (R - L < 200) { L = r.left; R = r.right; }   /* no room: the whole map */
    if (B - top < 120) B = r.bottom;
    var barB = B - 12;
    if (shown(lg)) { var lr = lg.getBoundingClientRect(); if (lr.bottom > B - 80 && lr.top < B) barB = Math.min(barB, lr.top - 10); }
    /* little height (3D panel open): drop the hint so that the crosshair
       still fits above the bar (130: the full bar's height, with margin) */
    var tight = barB - 130 - 8 - top < 180;
    if (ui) ui.bar.classList.toggle("mtouch-tight", tight);
    var barT = barB - (tight ? 66 : ((ui && ui.bar.offsetHeight) || 110)), bl = r.left;
    [$("toolrail"), $("toolpanels")].forEach(function (n) {
      if (!shown(n)) return;
      var nr = n.getBoundingClientRect();
      if (nr.bottom > barT && nr.top < barB) bl = Math.max(bl, nr.right);
    });
    if (R - bl < 200) bl = Math.max(r.left, R - 200);
    /* little width (left panel and Side views open): a shorter bar */
    if (ui) ui.bar.classList.toggle("mtouch-narrow", R - bl - 24 < 340);
    var crossB = barT - 8 - top >= 140 ? barT - 8 : B;
    return { x: Math.round((L + R) / 2), y: Math.round((top + crossB) / 2), wrap: r,
             bar: { l: Math.round(bl - r.left), r: Math.round(r.right - R), b: Math.round(r.bottom - barB) } };
  }

  function refresh(force) {
    if (!active || !ui) return;
    var c = centre(); if (!c) return;
    var lx = c.x - c.wrap.left, ly = c.y - c.wrap.top;
    ui.cross.style.left = lx + "px"; ui.cross.style.top = ly + "px";
    placeLabel(c);
    if (c.bar) {   /* desktop layout: mobile-touch.css reads these */
      ui.bar.style.setProperty("--mtouch-bl", c.bar.l + "px");
      ui.bar.style.setProperty("--mtouch-br", c.bar.r + "px");
      ui.bar.style.setProperty("--mtouch-bb", c.bar.b + "px");
    }
    var v = window.mbesView ? window.mbesView() : null;
    var key = [c.x, c.y, v && v.cx, v && v.cy, v && v.z, v && v.mode, v && v.plan, v && v.zoneClosed, v && v.wps, v && v.zone].join("|");
    if (!force && key === last) return;
    last = key;
    read(c);
    var p = window.mbesProbe ? window.mbesProbe(c.x, c.y) : null;
    ui.label.textContent = !p ? "" : !p.inside ? p.text + " · outside the grid"
      : p.text + " · " + (p.land ? "land" : Math.round(p.depth) + " m");
    placeLabel(c);   /* the new text may change its width */
    /* in View the Add button works for the plan on show (it switches to it) */
    var zone = !!v && (v.mode === "zone" || (v.mode === "view" && v.plan === "zone"));
    var short = ui.bar.classList.contains("mtouch-narrow");
    ui.add.lastChild.textContent = zone && v.zoneClosed ? "Zone closed" : short ? "Add here" : zone ? "Add corner here" : "Add point here";
    ui.add.disabled = !p || !p.inside || (zone ? v.zoneClosed : p.land);
    ui.undo.setAttribute("aria-label", zone ? "Undo the last corner" : "Undo the last point");
    ui.hint.textContent = zone ? (v.zoneClosed ? "The zone is closed. Drag a corner to reshape it, or Undo to reopen it." : hint(true)) : hint(false);
  }

  /* the readings under the crosshair: stats bar, Readout card, Side views */
  function read(c) {
    if (!active || !window.mbesReadAt) return;
    c = c || centre(); if (!c) return;
    try { window.mbesReadAt(c.x, c.y, "crosshair"); } catch (e) { /* no grid yet */ }
  }
  /* app.js clears the hover when a finger lifts (pointerleave); take the
     crosshair spot back once its handlers have run */
  var rt = 0;
  function reread() { if (active && !rt) rt = setTimeout(function () { rt = 0; read(); }, 0); }

  function loop() { raf = 0; if (!active) return; refresh(false); raf = requestAnimationFrame(loop); }

  function setActive(on) {
    on = !!on && MQ.matches;
    if (on === active) return;
    active = on;
    document.documentElement.classList.toggle("mtouch-xhair", on);
    if (ui) ui.fab.setAttribute("aria-pressed", on ? "true" : "false");
    if (on) {
      if (document.documentElement.classList.contains("mmap-on") && window.mbesSheet && window.mbesSheet.snap) { try { window.mbesSheet.snap("peek"); } catch (e) { /* sheet not ready */ } }
      last = ""; refresh(true);
      if (!raf) raf = requestAnimationFrame(loop);
    } else {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (window.mbesReadAt) { try { window.mbesReadAt(null); } catch (e) { /* no grid yet */ } }
    }
  }

  /* rAF keeps the label live while panning; these also cover browsers (and
     headless runs) where frames are sparse */
  function nudge() { if (active) refresh(false); }

  function init() {
    if (!build()) return;
    var cv = $("cv-ui");
    if (cv) ["pointermove", "pointerup", "wheel"].forEach(function (t) { cv.addEventListener(t, nudge, { passive: true }); });
    if (cv) ["pointerup", "pointerleave", "pointercancel"].forEach(function (t) { cv.addEventListener(t, reread, { passive: true }); });
    window.addEventListener("resize", nudge);
    if (window.MutationObserver) new MutationObserver(nudge).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    var onMQ = function () { if (!MQ.matches) setActive(false); };
    if (MQ.addEventListener) MQ.addEventListener("change", onMQ); else if (MQ.addListener) MQ.addListener(onMQ);
    document.addEventListener("keydown", function (e) { if (active && e.key === "Escape") setActive(false); });
  }

  window.mbesCrosshair = { set: setActive, active: function () { return active; }, centre: centre, refresh: function () { refresh(true); } };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
