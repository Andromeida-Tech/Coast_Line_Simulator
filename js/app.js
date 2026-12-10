/**
 * app.js  —  MBES Survey Planner core logic
 *
 * Depends on:  auth.js  (must load first — provides window.apiFetch)
 * Triggered:   listens for the "mbes:auth:ready" custom event fired by auth.js
 *              after successful login/session-restore, then self-initialises.
 *
 * All original logic is unchanged from mbes-planner_1.html.
 * The only additions are:
 *   1. Wrapped in a function that runs on "mbes:auth:ready"
 *   2. Survey upload wired to POST /api/surveys/ + PUT presigned URL
 *   3. "Save survey" button added to the Setup screen
 */
"use strict";

(function initApp() {
  /* ── Wait for auth before touching the DOM ─────────────────── */
  // document.addEventListener("mbes:auth:ready", function () {
  //   _run();
  // });

document.addEventListener("mbes:auth:ready", function () {
  console.log("[APP] Authentication ready");

  var setup = document.getElementById("setup");

  // The setup screen must be visible when the app first opens
  if (setup) {
    setup.hidden = false;
  }

  try {
    console.log("[APP] Starting MBES planner...");
    _run();
    console.log("[APP] MBES planner started successfully");
  } catch (err) {
    console.error("[APP] Startup failed:", err);

    // Never leave the user with an empty screen
    if (setup) {
      setup.hidden = false;
    }

    var errorBox = document.getElementById("setup-err");
    if (errorBox) {
      errorBox.textContent =
        "Application startup failed: " +
        (err && err.message ? err.message : String(err));
    }
  }
});


  /* ─────────────────────────────────────────────────────────────
     Everything below is the original IIFE body, verbatim.
     ───────────────────────────────────────────────────────────── */
  function _run() {


/* ---------- Sonar spec (Blue Robotics 240 kHz MBES) ---------- */
var CROSS_DEG = 80, ALONG_DEG = 4, NUM_BEAMS = 16, MAX_RANGE = 100, V_SOUND = 1500;
var PING_MAX = 10;       // Hz, assumed cap (not in the spec sheet)
var VEH_MAX_DEPTH = 300; // m, depth rating

/* ---------- Map constants ---------- */
var SCALE = 330, MPP = 110570 / SCALE;   // map px per degree of latitude (set per region), metres per map px
var MAX_SAMPLES = 20000, MAX_ZOOM = 1200;
var BREAKS = [10, 20, 50, 100, 200, 500, 1000, 2000];
var BAND_LABELS = ["0–10 m","10–20 m","20–50 m","50–100 m","100–200 m","200–500 m","500–1000 m","1000–2000 m","deeper than 2000 m"];
var SEA = { light: ["#e2f3f8","#c2e4ef","#97d0e4","#69b6d7","#3f95c5","#2a74ae","#1f5791","#173e6f","#102b51"],
            dark:  ["#d6edf5","#b3dbe9","#86c4dc","#5aa9cf","#3688ba","#256ba2","#1b5088","#143a68","#0d2848"] };
var LAND = { light: [200,195,185], dark: [44,51,56] };
var PAL_SRC = { light: { measured: "#c46f12", multi: "#12897f", predicted: "#b9c7d1", land: "#efede8" },
                dark:  { measured: "#f0a04b", multi: "#4fbdb2", predicted: "#2f3e49", land: "#161d22" } };
/* GEBCO Type Identifier (TID) codes. kind: measured = direct soundings, multi = combined or chart-derived, predicted = gravity or interpolated */
var SRC = {
  10: ["Single-beam sonar", "measured"], 11: ["Multibeam sonar", "measured"], 12: ["Seismic data", "measured"], 13: ["Isolated soundings", "measured"],
  14: ["Chart soundings (ENC)", "measured"], 15: ["Lidar", "measured"], 16: ["Satellite optical depth", "measured"], 17: ["Combined direct measurements", "measured"],
  40: ["Predicted from satellite gravity", "predicted"], 41: ["Interpolated by algorithm", "predicted"], 42: ["Chart contours (digitised)", "multi"],
  43: ["Other pre-generated grid", "predicted"], 44: ["Multiple sources", "multi"]
};
function srcInfo(code) { var s = SRC[code]; return s ? { name: s[0], kind: s[1], code: code } : { name: "Other source (code " + code + ")", kind: "predicted", code: code }; }
var CL_LEVELS = [0, 10, 20, 50, 100, 200, 500, 1000, 2000], CT_LABEL_LEVELS = [20, 50, 100, 200, 500, 1000, 2000];
var CL_ORDER = ["2000", "1000", "500", "200", "100", "50", "20", "10", "0"];
var COL_BELOW = "#e5482e", COL_RANGE = "#f0a82c";
var PLASMA = [[13,8,135],[84,2,163],[139,10,165],[185,50,137],[219,92,104],[244,136,73],[254,188,43],[240,249,33]];
var PML = 40, PMR = 8;   // route-profile plot margins (shared with click mapping)

/* ---------- DOM ---------- */
function $(id) { return document.getElementById(id); }
var wrap = $("map-wrap"), cvBase = $("cv-base"), cvCov = $("cv-cov"), cvUi = $("cv-ui");
var cBase = cvBase.getContext("2d"), cCov = cvCov.getContext("2d"), cUi = cvUi.getContext("2d");
var svCross = $("sv-cross"), svProf = $("sv-prof"), svCoast = $("sv-coast");
var baseCv = document.createElement("canvas");

/* ---------- State ---------- */
var grid, D, T, hasT = false, PLACES = [], contMP = {}, ctLabels = [], SEG = null, region = { name: "", files: "" }, stats = null;
var GEO, KX = 1, MW = 1, MH = 1, cssW = 1, cssH = 1, dpr = 1;
var view = { cx: 0, cy: 0, z: 1 }, zFit = 1, zCover = 1, touched = false, viewMode = "fill";
var layer = "depth", showContours = true, showLabels = true, heatMode = "depth";
var waypoints = [], route = null, nDone = 0, curS = 0;
var simRunning = false, animId = 0, readoutMode = "cursor", hover = null;
var drawFrame = null, pendingLayers = 0, paramTimer = 0, msgTimer = 0;
var BASE_LAYER = 1, COVERAGE_LAYER = 2, UI_LAYER = 4, COAST_CHART = 8;
var MAP_LAYERS = BASE_LAYER | COVERAGE_LAYER | UI_LAYER;
var DEFAULT_MSG = "<b>Click</b> the sea to add waypoints. <b>Drag</b> to pan, <b>scroll</b> to zoom. The yellow line runs from the nearest coast to the cursor. Strip display × only widens strips on screen.";

/* ---------- Helpers ---------- */
function num(id, def, lo, hi) { var v = parseFloat($(id).value); if (!isFinite(v)) v = def; return Math.min(hi, Math.max(lo, v)); }
function vehicleDepth() { return num("inp-depth", 15, 1, VEH_MAX_DEPTH); }
function vehicleSpeed() { return num("inp-speed", 0.5, 0.1, 10); }
function simMult()      { return num("inp-simspeed", 200, 1, 1000); }
function stripX()       { return num("inp-stripx", 1, 1, 200); }
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function hex(c) { return [parseInt(c.slice(1,3),16), parseInt(c.slice(3,5),16), parseInt(c.slice(5,7),16)]; }
function pack(rgb) { return (255 << 24) | (rgb[2] << 16) | (rgb[1] << 8) | rgb[0]; }
function mix(a, b, t) { return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t].map(Math.round); }
function isDark() {
  var a = document.documentElement.getAttribute("data-theme");
  if (a === "dark") return true; if (a === "light") return false;
  return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
}
function th() { return isDark() ? "dark" : "light"; }
function fmtDist(m) { return m < 1000 ? m.toFixed(0) + " m" : (m / 1000).toFixed(2) + " km"; }
function fmtArea(m2) { return m2 < 1e5 ? m2.toFixed(0) + " m²" : (m2 / 1e6).toFixed(3) + " km²"; }
function fmtTime(s) {
  if (s < 60) return s.toFixed(0) + " s";
  if (s < 3600) return Math.floor(s / 60) + " m " + Math.round(s % 60) + " s";
  return Math.floor(s / 3600) + " h " + Math.round((s % 3600) / 60) + " m";
}
function niceNum(m) {
  var p = Math.pow(10, Math.floor(Math.log(m) / Math.LN10)), f = m / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}
/* The map instructions sit behind the ⓘ on "Survey controls", and change
   with the map-click mode (View, Route or Zone). */
function setPanelHelp() {
  var h = $("panel-help"), t = noHover();
  if (h) h.innerHTML = mode === "zone" ? (t ? ZONE_MSG_TOUCH : ZONE_MSG) : mode === "view" ? (t ? VIEW_MSG_TOUCH : VIEW_MSG) : (t ? WP_MSG_TOUCH : WP_MSG);
  if (window.mbesInfoRefresh) window.mbesInfoRefresh();
}
function flash(text) {
  mbesNotify(text, { kind: "info", key: "flash", ms: 3500, html: true, scope: "dash" });
}
function plasma(u) {
  u = clamp(u, 0, 1); var f = u * (PLASMA.length - 1), i = Math.min(PLASMA.length - 2, f | 0), t = f - i;
  return mix(PLASMA[i], PLASMA[i + 1], t);
}
function heatCss(v, lo, hi) { var t = hi > lo ? (v - lo) / (hi - lo) : 0.5, c = plasma(1 - clamp(t, 0, 1)); return "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")"; }

/* ---------- Projection (map px: x east, y south) ---------- */
function initGeo(g) {
  GEO = { latTop: g.lat_top, latBot: g.lat_top - (g.rows - 1) * g.step, lonL: g.lon_left, lonR: g.lon_left + (g.cols - 1) * g.step };
  KX = Math.cos(((GEO.latTop + GEO.latBot) / 2) * Math.PI / 180);
  var latSpan = GEO.latTop - GEO.latBot, lonSpan = (GEO.lonR - GEO.lonL) * KX;
  SCALE = clamp(2000 / Math.max(latSpan, lonSpan, 0.05), 40, 1500); MPP = 110570 / SCALE;
  MW = Math.max(2, Math.round((GEO.lonR - GEO.lonL) * KX * SCALE)); MH = Math.max(2, Math.round((GEO.latTop - GEO.latBot) * SCALE));
}
function mp(lon, lat) { return [(lon - GEO.lonL) * KX * SCALE, (GEO.latTop - lat) * SCALE]; }
function unmp(x, y)   { return [GEO.lonL + x / (KX * SCALE), GEO.latTop - y / SCALE]; }
function toScr(mx, my) { return [(mx - view.cx) * view.z + cssW / 2, (my - view.cy) * view.z + cssH / 2]; }
function fromScr(sx, sy) { return [(sx - cssW / 2) / view.z + view.cx, (sy - cssH / 2) / view.z + view.cy]; }
/* The map fills the whole canvas by default ("fill"): zoomed so the region
   covers it, panels floating on top, and you pan to reach the rest. "whole"
   shows the entire region in the free area between the panels, as before.
   zFit stays the whole-region zoom: it is the zoom-out limit and the
   reference for how many place labels fit. */
function fitView(mode) {
  if (mode) viewMode = mode;
  // whole-region zoom: the grid inside the free area between the tool dock and the right column
  var wr = wrap.getBoundingClientRect();
  var dock = $("leftdock"), rcol = $("right");
  var lr = dock ? dock.getBoundingClientRect() : { right: wr.left };
  var rr = rcol ? rcol.getBoundingClientRect() : { left: wr.right };
  var padL = Math.max(0, lr.right - wr.left + 12), padR = Math.max(0, wr.right - rr.left + 12), availW = cssW - padL - padR;
  if (availW < 300) { padL = 0; padR = 0; availW = cssW; }
  var padT = 0, availH = cssH;
  var free = phoneFree(wr);
  if (free) { padL = free.l; padR = free.r; padT = free.t; availW = cssW - padL - padR; availH = cssH - padT - free.b; }
  zFit = Math.min(availW / MW, Math.max(1, availH - 24) / MH) * 0.95;
  zCover = Math.max(cssW / MW, cssH / MH);
  if (viewMode === "fill") { view.z = zCover; view.cx = MW / 2; view.cy = MH / 2; }
  else { view.z = zFit; view.cy = MH / 2 + (cssH / 2 - (padT + availH / 2)) / view.z; view.cx = MW / 2 + (cssW / 2 - (padL + availW / 2)) / view.z; }
  var b = $("btn-fit");
  if (b) { b.title = viewMode === "fill" ? "Show the whole region" : "Fill the map area"; b.setAttribute("aria-label", b.title); }
}
/* Phone layout (html.mmap-on, set by mobile-map.js): the part of the map
   canvas that no panel covers, as px from each edge of #map-wrap. In
   landscape the side panel covers --m-sheet-w px at the right (0 when it is
   closed) and the rail sits at the left; in portrait the bottom sheet covers
   --m-sheet-h px. For the sheet only its peek height counts (tab bar + 150,
   PEEK in mobile-sheet.js), so a fit with a raised sheet still matches the
   usual view. The stats strip floats over the top of the map. The zoom
   buttons (#right) float over the map, as in "fill". Null on desktop. */
function phoneFree(wr) {
  var html = document.documentElement;
  if (!html.classList.contains("mmap-on")) return null;
  var cs = getComputedStyle(html), vw = window.innerWidth, vh = window.innerHeight;
  var sheetW = parseFloat(cs.getPropertyValue("--m-sheet-w")) || 0, sheetH = parseFloat(cs.getPropertyValue("--m-sheet-h")) || 0;
  var tabs = $("msheet-tabs"), tr = tabs && tabs.getClientRects().length ? tabs.getBoundingClientRect() : null;   /* fixed: no offsetParent */
  if (sheetH && tr && tr.height) sheetH = Math.min(sheetH, tr.height + 150);
  var L = wr.left, R = Math.min(wr.right, vw - sheetW), T = wr.top, B = Math.min(wr.bottom, vh - sheetH);
  if (html.classList.contains("mland-on") && tr && tr.width && tr.right > L && tr.left <= L + 1) L = tr.right;   /* rail over the canvas */
  var st = $("stats");
  if (st && !st.hidden && st.offsetParent !== null) { var sr = st.getBoundingClientRect(); if (sr.height && sr.bottom > T && sr.bottom < B) T = sr.bottom + 6; }
  if (R - L < 120) { L = wr.left; R = wr.right; }
  if (B - T < 120) { T = wr.top; B = wr.bottom; }
  return { l: L - wr.left, r: wr.right - R, t: T - wr.top, b: wr.bottom - B };
}
/* Zoom never goes below the whole-region view. Panning keeps the map on
   screen: when it is larger than the canvas its edges cannot be dragged
   inside (no empty canvas); when smaller, it cannot be dragged off. */
function clampView() {
  view.z = clamp(view.z, zFit, MAX_ZOOM);
  function axis(c, size, span) { var a = span / 2 / view.z, b = size - a; return clamp(c, Math.min(a, b), Math.max(a, b)); }
  view.cx = axis(view.cx, MW, cssW); view.cy = axis(view.cy, MH, cssH);
}

/* ---------- Grid sampling ---------- */
function elevAt(lon, lat) {
  var fc = clamp((lon - grid.lon_left) / grid.step, 0, grid.cols - 1.001), fr = clamp((grid.lat_top - lat) / grid.step, 0, grid.rows - 1.001);
  var c0 = fc | 0, r0 = fr | 0, dx = fc - c0, dy = fr - r0, n = grid.cols, i = r0 * n + c0;
  return (D[i] * (1 - dx) + D[i + 1] * dx) * (1 - dy) + (D[i + n] * (1 - dx) + D[i + n + 1] * dx) * dy;
}
function seabedAt(lon, lat) { var e = elevAt(lon, lat); return e > 0 ? 0 : -e; }
function srcAt(lon, lat) {
  var fc = clamp((lon - grid.lon_left) / grid.step, 0, grid.cols - 1.001), fr = clamp((grid.lat_top - lat) / grid.step, 0, grid.rows - 1.001);
  return T[Math.round(fr) * grid.cols + Math.round(fc)];
}
function nearestCoast(lon, lat) {
  var kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 110.57, best = 1e18, qx0 = 0, qy0 = 0;
  for (var i = 0; i < SEG.length; i += 4) {
    var ax = (SEG[i] - lon) * kx, ay = (SEG[i + 1] - lat) * ky, dx = (SEG[i + 2] - SEG[i]) * kx, dy = (SEG[i + 3] - SEG[i + 1]) * ky;
    var l2 = dx * dx + dy * dy, t = l2 ? -(ax * dx + ay * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    var qx = ax + t * dx, qy = ay + t * dy, d2 = qx * qx + qy * qy;
    if (d2 < best) { best = d2; qx0 = qx; qy0 = qy; }
  }
  return { d: Math.sqrt(best), lon: lon + qx0 / kx, lat: lat + qy0 / ky };
}

/* ---------- Sonar model ---------- */
function sonar(seabedM, vd, speed) {
  var alt = seabedM - vd;
  if (alt <= 0.3) return { kind: "below", alt: alt, swathHalf: 0, swathTotal: 0 };
  if (alt >= MAX_RANGE) return { kind: "range", alt: alt, swathHalf: 0, swathTotal: 0 };
  var swathHalf = Math.min(alt * Math.tan(CROSS_DEG / 2 * Math.PI / 180), Math.sqrt(MAX_RANGE * MAX_RANGE - alt * alt));
  var slant = Math.sqrt(alt * alt + swathHalf * swathHalf), pingRate = Math.min(PING_MAX, V_SOUND / (2 * slant));
  var spacing = speed / pingRate, foot = 2 * alt * Math.tan(ALONG_DEG / 2 * Math.PI / 180);
  return { kind: "ok", alt: alt, swathHalf: swathHalf, swathTotal: swathHalf * 2, spacing: spacing, foot: foot, gap: spacing > foot };
}

/* ---------- Base (bathymetry / source) layer ---------- */
var baseImage = null, baseImageGrid = null;
function baseReady() {
  var ctx = baseCv.getContext("2d");
  return baseImage && baseImageGrid === grid && baseCv.width === baseImage.width &&
    baseCv.height === baseImage.height && ctx && !ctxLost(ctx);
}
function uploadBaseImage() {
  var ctx = baseCv.getContext("2d");
  if (!baseImage || baseImageGrid !== grid || !ctx || ctxLost(ctx)) return false;
  if (baseCv.width !== baseImage.width) baseCv.width = baseImage.width;
  if (baseCv.height !== baseImage.height) baseCv.height = baseImage.height;
  ctx.putImageData(baseImage, 0, 0);
  return true;
}
function buildBase() {
  if (!grid) return;
  var t = th(), vd = vehicleDepth(), sea = SEA[t].map(hex), ps = PAL_SRC[t];
  var plain = [], red = [], amb = [];
  sea.forEach(function (c) { plain.push(pack(c)); red.push(pack(mix(c, [214, 58, 40], 0.55))); amb.push(pack(mix(c, [236, 170, 40], 0.45))); });
  var landP = pack(layer === "depth" ? LAND[t] : hex(ps.land));
  var kc = { measured: pack(hex(ps.measured)), multi: pack(hex(ps.multi)), predicted: pack(hex(ps.predicted)) }, srcLut = new Uint32Array(256);
  for (var q = 0; q < 256; q++) srcLut[q] = kc[srcInfo(q).kind];
  var img = new ImageData(MW, MH), out = new Uint32Array(img.data.buffer);
  var n = grid.cols, c0a = new Int32Array(MW), dxa = new Float32Array(MW), x, y;
  for (x = 0; x < MW; x++) {
    var lon = GEO.lonL + (x + 0.5) / (KX * SCALE), fc = clamp((lon - grid.lon_left) / grid.step, 0, n - 1.001);
    c0a[x] = fc | 0; dxa[x] = fc - (fc | 0);
  }
  for (y = 0; y < MH; y++) {
    var lat = GEO.latTop - (y + 0.5) / SCALE, fr = clamp((grid.lat_top - lat) / grid.step, 0, grid.rows - 1.001);
    var r0 = fr | 0, dy = fr - r0, ra = r0 * n, rb = ra + n, ry = Math.round(fr) * n;
    for (x = 0; x < MW; x++) {
      var c = c0a[x], dx = dxa[x];
      var e = (D[ra + c] * (1 - dx) + D[ra + c + 1] * dx) * (1 - dy) + (D[rb + c] * (1 - dx) + D[rb + c + 1] * dx) * dy, col;
      if (e > 0) col = landP;
      else if (layer === "source") col = hasT ? srcLut[T[ry + c + (dx > 0.5 ? 1 : 0)]] : kc.predicted;
      else {
        var d = -e, b = 0; while (b < BREAKS.length && d >= BREAKS[b]) b++;
        col = d < vd + 0.3 ? red[b] : (d - vd >= MAX_RANGE ? amb[b] : plain[b]);
      }
      out[y * MW + x] = col;
    }
  }
  // Finish the next raster before replacing the current one. Keep its pixels so
  // a browser-discarded canvas can be restored without resampling the grid.
  baseImage = img; baseImageGrid = grid;
  uploadBaseImage();
}

/* ---------- Route, samples, heat ---------- */
function posAt(s, segment) {
  var segs = route.segs, g = segment;
  if (!g) {
    var lo = 0, hi = segs.length;
    while (lo + 1 < hi) {
      var mid = (lo + hi) >>> 1;
      if (segs[mid].cum <= s) lo = mid; else hi = mid;
    }
    g = segs[lo];
  }
  var t = clamp((s - g.cum) / g.len, 0, 1);
  var lon = g.lon1 + (g.lon2 - g.lon1) * t, lat = g.lat1 + (g.lat2 - g.lat1) * t, m = mp(lon, lat);
  return { lon: lon, lat: lat, mx: m[0], my: m[1], ux: g.fe, uy: -g.fn, nE: g.fn, nN: -g.fe, transit: g.transit, section: g.section };
}
function recolor() {
  if (!route) { updateCbar(); return; }
  var lo = route.hr.lo[heatMode], hi = route.hr.hi[heatMode];
  route.samples.forEach(function (s) { if (s.sp.kind === "ok") s.col = heatCss(heatMode === "depth" ? s.seabed : s.sp.alt, lo, hi); });
  updateCbar();
}
function computeHeat() {
  var lo = { depth: 1e9, alt: 1e9 }, hi = { depth: -1e9, alt: -1e9 };
  route.samples.forEach(function (s) {
    if (s.sp.kind !== "ok") return;
    lo.depth = Math.min(lo.depth, s.seabed); hi.depth = Math.max(hi.depth, s.seabed);
    lo.alt = Math.min(lo.alt, s.sp.alt); hi.alt = Math.max(hi.alt, s.sp.alt);
  });
  ["depth", "alt"].forEach(function (k) { if (lo[k] > hi[k]) { lo[k] = 0; hi[k] = 1; } if (hi[k] - lo[k] < 1) hi[k] = lo[k] + 1; });
  route.hr = { lo: lo, hi: hi };
}
function buildRoute(plannedPath) {
  route = null; nDone = 0; curS = 0;
  if (grid && waypoints.length >= 2) {
    var sections = plannedPath && plannedPath.plan.sections;
    var segs = [], cum = 0, i, section = 0;
    for (i = 0; i < waypoints.length - 1; i++) {
      if (sections && section + 1 < sections.length && i === sections[section + 1].start) section++;
      var a = waypoints[i], b = waypoints[i + 1];
      var kx = 111320 * Math.cos((a.lat + b.lat) / 2 * Math.PI / 180), ky = 110570;
      var e = (b.lon - a.lon) * kx, nn = (b.lat - a.lat) * ky;
      if (plannedPath) {
        e = plannedPath.pts[i + 1].x - plannedPath.pts[i].x;
        nn = plannedPath.pts[i + 1].y - plannedPath.pts[i].y;
      }
      var len = Math.hypot(e, nn);
      if (len < (b.generatedRun ? 1e-8 : b.transit ? 0.001 : 1)) continue;
      segs.push({ lon1: a.lon, lat1: a.lat, lon2: b.lon, lat2: b.lat, len: len, cum: cum, fe: e / len, fn: nn / len, transit: !!b.transit, section: section }); cum += len;
    }
    if (segs.length) {
      var total = cum, step = Math.max(5, total / MAX_SAMPLES), vd = vehicleDepth(), speed = vehicleSpeed();
      route = { segs: segs, total: total, n: 0, samples: [], cumArea: [0], okLen: 0, belowLen: 0, rangeLen: 0, transitLen: 0, maxSeabed: 0 };
      route.sectionCount = sections ? sections.length : 1;
      if (plannedPath) route.duration = msRouteSchedule(segs, speed, mission.turnRate);
      // End samples at leg boundaries so a footprint never bridges a turn or a transit.
      segs.forEach(function (g) {
        var count = Math.ceil(g.len / step), p0 = posAt(g.cum, g);
        for (var j = 0; j < count; j++) {
          var s0 = g.cum + g.len * j / count, s1 = g.cum + g.len * (j + 1) / count;
          var p1 = posAt(s1, g), pm = posAt((s0 + s1) / 2, g), seabed = seabedAt(pm.lon, pm.lat);
          var sp = g.transit ? { kind: "transit", swathHalf: 0 } : sonar(seabed, vd, speed), length = s1 - s0;
          route.samples.push({ s0: s0, s1: s1, x1: p0.mx, y1: p0.my, x2: p1.mx, y2: p1.my, nx: -pm.uy, ny: pm.ux, hw: sp.swathHalf / MPP, seabed: seabed, sp: sp, col: null });
          route.cumArea.push(route.cumArea[route.n] + (sp.kind === "ok" ? sp.swathTotal * length : 0));
          route.n++;
          if (g.transit) route.transitLen += length;
          else if (sp.kind === "ok") route.okLen += length;
          else if (sp.kind === "below") route.belowLen += length;
          else route.rangeLen += length;
          route.maxSeabed = Math.max(route.maxSeabed, seabed);
          p0 = p1;
        }
      });
      computeHeat(); recolor();
    }
  }
  if (!simRunning) setSimBtn(false);
  if (!route) updateCbar();
  refreshAll();
}

/* ---------- Drawing: map layers ---------- */
function setupCtx(ctx) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
function clStyle(lv, dark) {
  var src = layer === "source";
  if (lv === "0") return { c: dark ? "rgba(230,241,247,0.8)" : "rgba(14,29,41,0.85)", w: 1.2 };
  if (lv === "10" || lv === "20" || lv === "50") return { c: src ? (dark ? "rgba(255,255,255,0.45)" : "rgba(10,40,70,0.5)") : (dark ? "rgba(10,40,70,0.6)" : "rgba(10,40,70,0.55)"), w: 0.9 };
  if (lv === "200") return { c: src ? (dark ? "rgba(255,255,255,0.45)" : "rgba(10,40,70,0.5)") : (dark ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.72)"), w: 1.6 };
  return { c: src ? (dark ? "rgba(255,255,255,0.45)" : "rgba(10,40,70,0.5)") : (dark ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.72)"), w: 0.9 };
}
/* Map surroundings come from CSS (--map-bg plus a dot grid), so the canvas
   is cleared, not filled. The theme tokens are read once per theme. */
var mapTok = null;
function mapTokens() {
  if (!mapTok) { var cs = getComputedStyle(wrap); mapTok = { bg: cs.getPropertyValue("--map-bg").trim(), edge: cs.getPropertyValue("--map-edge").trim(), shade: cs.getPropertyValue("--map-shade").trim() }; }
  return mapTok;
}
function drawBase() {
  if (ctxLost(cBase) || (grid && !baseReady())) return;
  setupCtx(cBase); cBase.clearRect(0, 0, cssW, cssH);
  /* the dot grid moves and scales with the map, so it reads as part of it */
  var gs = 24 * Math.pow(2, ((Math.log(view.z) / Math.LN2) % 1 + 1) % 1);
  wrap.style.backgroundSize = gs + "px " + gs + "px";
  wrap.style.backgroundPosition = ((cssW / 2 - view.cx * view.z) % gs) + "px " + ((cssH / 2 - view.cy * view.z) % gs) + "px";
  if (!grid) return;
  /* the data area: a sheet with a soft shadow and a hairline edge */
  var T = mapTokens(), g0 = toScr(0, 0), g1 = toScr(MW, MH);
  cBase.save(); cBase.shadowColor = T.shade; cBase.shadowBlur = 28; cBase.shadowOffsetY = 6;
  cBase.fillStyle = T.bg; cBase.fillRect(g0[0], g0[1], g1[0] - g0[0], g1[1] - g0[1]); cBase.restore();
  var z = view.z, x0 = Math.max(0, view.cx - cssW / 2 / z), y0 = Math.max(0, view.cy - cssH / 2 / z);
  var x1 = Math.min(MW, view.cx + cssW / 2 / z), y1 = Math.min(MH, view.cy + cssH / 2 / z);
  if (x1 > x0 && y1 > y0) {
    var d = toScr(x0, y0); cBase.imageSmoothingEnabled = true; cBase.imageSmoothingQuality = "high";
    cBase.drawImage(baseCv, x0, y0, x1 - x0, y1 - y0, d[0], d[1], (x1 - x0) * z, (y1 - y0) * z);
    if (depthRangeLayer) {
      var lastSample = mp(GEO.lonR, GEO.latBot);
      depthRangeLayer.draw(cBase, g0, toScr(lastSample[0], lastSample[1]));
    }
  }
  cBase.strokeStyle = T.edge; cBase.lineWidth = 1;
  cBase.strokeRect(Math.round(g0[0]) - 0.5, Math.round(g0[1]) - 0.5, Math.round(g1[0] - g0[0]) + 1, Math.round(g1[1] - g0[1]) + 1);
  if (!showContours) return;
  var ox = cssW / 2 - view.cx * z, oy = cssH / 2 - view.cy * z, dark = isDark();
  cBase.lineJoin = "round"; cBase.lineCap = "round";
  CL_ORDER.forEach(function (lv) {
    var lines = contMP[lv]; if (!lines) return;
    var st = clStyle(lv, dark); cBase.strokeStyle = st.c; cBase.lineWidth = st.w; cBase.beginPath();
    lines.forEach(function (a) { for (var i = 0; i < a.length; i += 2) { var x = a[i] * z + ox, y = a[i + 1] * z + oy; if (i) cBase.lineTo(x, y); else cBase.moveTo(x, y); } });
    cBase.stroke();
  });
}
function drawCov() {
  setupCtx(cCov); cCov.clearRect(0, 0, cssW, cssH);
  if (!route || !nDone) return;
  var z = view.z, ox = cssW / 2 - view.cx * z, oy = cssH / 2 - view.cy * z, S = route.samples, sx = stripX();
  for (var i = 0; i < nDone; i++) {
    var q = S[i], hw = q.hw * z * sx, x1 = q.x1 * z + ox, y1 = q.y1 * z + oy, x2 = q.x2 * z + ox, y2 = q.y2 * z + oy, pad = hw + 30;
    if (q.sp.kind === "transit") continue;
    if ((x1 < -pad && x2 < -pad) || (x1 > cssW + pad && x2 > cssW + pad) || (y1 < -pad && y2 < -pad) || (y1 > cssH + pad && y2 > cssH + pad)) continue;
    var w = Math.max(hw, 2.5), nx = q.nx * w, ny = q.ny * w, k = q.sp.kind;
    cCov.fillStyle = k === "ok" ? q.col : (k === "below" ? COL_BELOW : COL_RANGE);
    cCov.beginPath(); cCov.moveTo(x1 + nx, y1 + ny); cCov.lineTo(x2 + nx, y2 + ny); cCov.lineTo(x2 - nx, y2 - ny); cCov.lineTo(x1 - nx, y1 - ny); cCov.closePath(); cCov.fill();
  }
}
function drawUi() {
  var c = cUi, p; setupCtx(c); c.clearRect(0, 0, cssW, cssH);
  if (!grid) return;
  var dark = isDark(), ink = dark ? "#e6f1f7" : "#0b1c2c", halo = dark ? "rgba(8,14,18,0.88)" : "rgba(255,255,255,0.88)";
  function ht(text, x, y, align, font) { c.font = font; c.textAlign = align; c.lineWidth = 3.5; c.lineJoin = "round"; c.strokeStyle = halo; c.strokeText(text, x, y); c.fillStyle = ink; c.fillText(text, x, y); }
  function onScr(x, y, m) { return x > -m && y > -m && x < cssW + m && y < cssH + m; }
  /* waypoint and distance labels win over place names: their boxes are
     reserved first, so a place label that would sit on one is skipped */
  /* The coast distance label: at the middle of the line when the text fits
     along it with room to spare, else just past the pointer end, on the
     line's extension (away from the coast), kept inside the map. Its box is
     reserved before the place names are placed. */
  function coastLabel(ct) {
    var a = mp(ct.clon, ct.clat), b = mp(ct.lon, ct.lat), pa = toScr(a[0], a[1]), pb = toScr(b[0], b[1]);
    var text = fmtDist(ct.d * 1000), font = "600 11px 'Geist Mono', ui-monospace, monospace";
    c.font = font; var w = c.measureText(text).width, hw = w / 2 + 3, len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]), x, y;
    if (len > w + 24) { x = (pa[0] + pb[0]) / 2; y = (pa[1] + pb[1]) / 2 - 7; }
    else {
      var ux = len > 0.5 ? (pb[0] - pa[0]) / len : 1, uy = len > 0.5 ? (pb[1] - pa[1]) / len : 0;
      /* centre of the box where the ray from the pointer leaves it, plus a gap */
      var r = Math.min(Math.abs(ux) > 1e-3 ? hw / Math.abs(ux) : 1e9, Math.abs(uy) > 1e-3 ? 8.5 / Math.abs(uy) : 1e9) + 7;
      x = clamp(pb[0] + ux * r, hw + 2, cssW - hw - 2); y = clamp(pb[1] + uy * r, 10, cssH - 10) + 4;
    }
    if (ct.who === "crosshair" || (!onScr(x, y, 0) && onScr(pb[0], pb[1], 0))) { x = pb[0]; y = pb[1] - 18; }
    x = clamp(x, hw + 6, cssW - hw - 6);
    y = clamp(y, 14, cssH - 6);
    return { pa: pa, pb: pb, text: text, font: font, x: x, y: y, box: [x - hw, y - 12, x + hw, y + 5] };
  }
  var ct = coastTarget(), keep = [], corner = selectedCornerIndex(), cornerLabel = null;
  var cornerStatus = "";
  if (corner >= 0) {
    var caption = ct ? fmtDist(ct.d * 1000) + " from coast" : "No coastline in this grid";
    cornerStatus = "Corner " + (corner + 1) + " · " + caption;
    var q = toScr(zone[corner].mx, zone[corner].my);
    var cornerFont = "600 11px 'Geist Mono', ui-monospace, monospace";
    c.font = cornerFont;
    var half = c.measureText(caption).width / 2 + 5;
    if (onScr(q[0], q[1], 0)) {
      cornerLabel = { x: clamp(q[0], half + 2, cssW - half - 2), y: q[1] < 30 ? q[1] + 25 : q[1] - 16, text: caption };
      keep.push([cornerLabel.x - half, cornerLabel.y - 12, cornerLabel.x + half, cornerLabel.y + 4]);
    }
  }
  var liveReading = $("ms-corner-reading");
  if (liveReading.textContent !== cornerStatus) liveReading.textContent = cornerStatus;
  if (showLabels) {
    c.font = "600 10px 'Geist Mono', ui-monospace, monospace";
    waypoints.forEach(function (w, k) {
      if (waypoints.length > 30 && k && k < waypoints.length - 1) return;
      var q = toScr(w.mx, w.my); keep.push([q[0] - 6, q[1] - 8, q[0] + 10 + c.measureText("WP" + (k + 1)).width, q[1] + 7]);
    });
    if (ct && corner < 0) { var cl = coastLabel(ct); keep.push(cl.box); }
  }
  if (showLabels) {
    var placed = keep.slice(), gate = PLACES.length > 25, zr = view.z / zFit, eL = toScr(0, 0)[0], eR = toScr(MW, 0)[0];
    function freeBox(x0, y0, x1, y1) { for (var k = 0; k < placed.length; k++) { var r = placed[k]; if (x0 < r[2] && x1 > r[0] && y0 < r[3] && y1 > r[1]) return false; } placed.push([x0, y0, x1, y1]); return true; }
    PLACES.forEach(function (t) {
      var rk = t.rank || 2;
      if (gate && ((rk === 2 && zr < 1.3) || (rk >= 3 && zr < 2.6))) return;
      var m = mp(t.lon, t.lat); p = toScr(m[0], m[1]); if (!onScr(p[0], p[1], 90)) return;
      var font = "600 " + (rk === 1 ? 13 : 12) + "px 'Geist', system-ui, sans-serif"; c.font = font;
      var wd = c.measureText(t.n).width, side = t.side;
      if (side < 0 && p[0] - 8 - wd < eL) side = 1; else if (side > 0 && p[0] + 8 + wd > eR) side = -1;
      var x0 = side < 0 ? p[0] - 8 - wd : p[0] + 8;
      if (!freeBox(x0, p[1] - 9, x0 + wd, p[1] + 7)) return;
      var field = t.type === "field" || t.type === "island";
      c.fillStyle = field ? halo : ink; c.strokeStyle = field ? ink : halo; c.lineWidth = field ? 2.2 : 2; c.beginPath(); c.arc(p[0], p[1], field ? 5 : 4, 0, Math.PI * 2); c.fill(); c.stroke();
      ht(t.n, side < 0 ? p[0] - 8 : p[0] + 8, p[1] + 4.5, side < 0 ? "right" : "left", font);
    });
    if (showContours) ctLabels.forEach(function (l) {
      var s = toScr(l.x, l.y); if (!onScr(s[0], s[1], 20)) return;
      c.font = "500 10.5px 'Geist Mono', ui-monospace, monospace"; var wd = c.measureText(l.t).width;
      if (!freeBox(s[0], s[1] - 8, s[0] + 8 + wd, s[1] + 8)) return;
      ht(l.t, s[0] + 4, s[1] + 4, "left", "500 10.5px 'Geist Mono', ui-monospace, monospace");
    });
  }
  if (zoneClosed && zonePlan() && depthBand && depthBand.preview) drawDepthPatches(c);
  if (zone.length && !widthDraft) {
    c.save(); c.lineWidth = 1.8; c.strokeStyle = "#00d4aa"; c.fillStyle = "rgba(0,212,170,0.12)"; c.beginPath();
    zone.forEach(function (z, k) { var q = toScr(z.mx, z.my); if (k) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); });
    if (zoneClosed) { c.closePath(); c.fill(); } else if (mode === "zone" && hover) { var hm = mp(hover.lon, hover.lat), hq = toScr(hm[0], hm[1]); c.lineTo(hq[0], hq[1]); }
    c.setLineDash(zoneClosed ? [] : [5, 4]); c.stroke(); c.setLineDash([]);
    zone.forEach(function (z, k) { var q = toScr(z.mx, z.my); c.fillStyle = k === corner ? "#ffe14a" : (k === 0 && !zoneClosed) ? "#ffffff" : "#00d4aa"; c.strokeStyle = "#0b1c2c"; c.lineWidth = 2; c.beginPath(); c.arc(q[0], q[1], touchUi ? (k === 0 ? 11 : 10) : (k === 0 ? 6 : 5), 0, 6.2832); c.fill(); c.stroke(); });
    if (mode === "zone" && zoneClosed) {
      zone.forEach(function (z, i) {
        var end = zone[(i + 1) % zone.length], q = toScr((z.mx + end.mx) / 2, (z.my + end.my) / 2);
        var size = touchUi ? 10 : 7;
        c.fillStyle = "#00d4aa"; c.strokeStyle = "#0b1c2c"; c.lineWidth = 1.5;
        c.fillRect(q[0] - size / 2, q[1] - size / 2, size, size);
        c.strokeRect(q[0] - size / 2, q[1] - size / 2, size, size);
      });
    }
    c.restore();
  }
  if (waypoints.length) {
    var mapped = route && nDone > 0;
    var dense = waypoints.length > 30; c.lineWidth = mapped || dense ? 1 : 1.6; c.strokeStyle = mapped ? "rgba(245,197,66,0.5)" : (dense ? "rgba(245,197,66,0.6)" : "rgba(245,197,66,0.95)"); c.setLineDash([6, 4]); c.beginPath();
    waypoints.forEach(function (w, k) { p = toScr(w.mx, w.my); if (k && !w.transit) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); });
    c.stroke(); c.setLineDash([]);
    if (route && route.transitLen) {
      c.strokeStyle = isDark() ? "#9acafb" : "#24527c"; c.setLineDash([2, 4]); c.beginPath();
      waypoints.forEach(function (w, k) { p = toScr(w.mx, w.my); if (k && w.transit) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); });
      c.stroke(); c.setLineDash([]);
    }
    waypoints.forEach(function (w, k) {
      if (waypoints.length > 30 && k && k < waypoints.length - 1) return;
      p = toScr(w.mx, w.my); c.fillStyle = "#f5c542"; c.strokeStyle = "#0b1c2c"; c.lineWidth = 2;
      c.beginPath(); c.arc(p[0], p[1], 4.5, 0, Math.PI * 2); c.fill(); c.stroke();
      c.font = "600 10px 'Geist Mono', ui-monospace, monospace"; c.textAlign = "left"; c.lineWidth = 3; c.strokeStyle = "rgba(6,13,22,0.85)"; c.strokeText("WP" + (k + 1), p[0] + 8, p[1] + 4); c.fillStyle = "#f5c542"; c.fillText("WP" + (k + 1), p[0] + 8, p[1] + 4);
    });
  }
  if (route) {
    var v = posAt(curS); p = toScr(v.mx, v.my);
    c.fillStyle = "#ffffff"; c.strokeStyle = "#0b1c2c"; c.lineWidth = 2; c.beginPath(); c.arc(p[0], p[1], 5.5, 0, Math.PI * 2); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0] + v.ux * 14, p[1] + v.uy * 14); c.strokeStyle = "#ffffff"; c.lineWidth = 2; c.stroke();
  }
  if (viewPin) {
    /* the spot read by the last View click: a ring with a dot */
    var vq = toScr(viewPin.mx, viewPin.my);
    c.beginPath(); c.arc(vq[0], vq[1], 7, 0, Math.PI * 2); c.lineWidth = 4.5; c.strokeStyle = "rgba(6,13,22,0.75)"; c.stroke();
    c.lineWidth = 2; c.strokeStyle = "#ffffff"; c.stroke();
    c.beginPath(); c.arc(vq[0], vq[1], 1.8, 0, Math.PI * 2); c.fillStyle = "#ffffff"; c.fill();
  }
  if (ct) {
    var cl = coastLabel(ct), pa = cl.pa, pb = cl.pb;
    /* dashed: a dark under-stroke and the yellow line, same dash pattern */
    c.lineCap = "round"; c.setLineDash([7, 5]);
    c.lineWidth = 4.5; c.strokeStyle = "rgba(6,13,22,0.75)"; c.beginPath(); c.moveTo(pa[0], pa[1]); c.lineTo(pb[0], pb[1]); c.stroke();
    c.lineWidth = 2.2; c.strokeStyle = "#ffe14a"; c.beginPath(); c.moveTo(pa[0], pa[1]); c.lineTo(pb[0], pb[1]); c.stroke();
    c.setLineDash([]); c.lineCap = "butt";
    c.fillStyle = "#ffe14a"; c.strokeStyle = "#0b1c2c"; c.lineWidth = 1.5; c.beginPath(); c.arc(pa[0], pa[1], 3.8, 0, Math.PI * 2); c.fill(); c.stroke();
    c.beginPath(); c.arc(pb[0], pb[1], 3.2, 0, Math.PI * 2); c.fill(); c.stroke();
    if (corner < 0) ht(cl.text, cl.x, cl.y, "center", cl.font);
  }
  if (widthDraft) drawFixedWidthPreview(c, widthDraft, toScr);
  else {
    if (mode === "zone") drawEdgeRuler(c, ht);
    if (zoneClosed && zonePlan() && depthBand) drawDepthPatchBadges(c, depthBand);
    if (zoneClosed && zonePlan() && mission && mission.res) {
      var selected = mission.res[msSel];
      if (selected.err && selected.path && selected.path.gaps && selected.path.gaps.length) {
        drawIncompleteSurvey(c, selected.path, mission.F, ht);
      } else if (selected.batch && selected.batch.preview) {
        var section = selected.batch.plan.sections[selected.batch.index];
        c.save();
        c.lineWidth = 3;
        c.strokeStyle = isDark() ? "#45efd4" : "#006b68";
        for (var j = section.start + 1; j <= section.end; j++) {
          var a = waypoints[j - 1], b = waypoints[j], from = toScr(a.mx, a.my), to = toScr(b.mx, b.my);
          c.setLineDash(b.transit ? [3, 4] : []);
          c.beginPath(); c.moveTo(from[0], from[1]); c.lineTo(to[0], to[1]); c.stroke();
        }
        c.restore();
      }
    }
  }
  if (cornerLabel) ht(cornerLabel.text, cornerLabel.x, cornerLabel.y, "center", cornerFont);
  var mpp = MPP / view.z, nice = niceNum(mpp * 110), len = nice / mpp, bx = 14, by = cssH - 16;
  /* scale bar: theme ink with a halo in the map background colour, so it
     reads both over the data and over the empty surroundings */
  var ink = isDark() ? "#e6f1f7" : "#1b2a3d", halo = mapTokens().bg, sl = nice >= 1000 ? (nice / 1000) + " km" : nice + " m";
  c.lineCap = "round"; c.lineJoin = "round"; c.beginPath(); c.moveTo(bx, by - 4); c.lineTo(bx, by); c.lineTo(bx + len, by); c.lineTo(bx + len, by - 4);
  c.strokeStyle = halo; c.lineWidth = 5; c.stroke(); c.strokeStyle = ink; c.lineWidth = 1.6; c.stroke();
  c.font = "500 10px 'Geist Mono', ui-monospace, monospace"; c.textAlign = "left";
  c.lineWidth = 3; c.strokeStyle = halo; c.strokeText(sl, bx, by - 8); c.fillStyle = ink; c.fillText(sl, bx, by - 8);
}
function paintLayers() {
  var layers = pendingLayers;
  drawFrame = null; pendingLayers = 0;
  if (layers & BASE_LAYER) drawBase();
  if (layers & COVERAGE_LAYER) drawCov();
  if (layers & UI_LAYER) drawUi();
  if (layers & COAST_CHART) drawCoast();
}
function queueLayers(layers) {
  pendingLayers |= layers;
  if (drawFrame === null) drawFrame = requestAnimationFrame(paintLayers);
}
function drawAll() {
  if (drawFrame !== null) cancelAnimationFrame(drawFrame);
  pendingLayers |= MAP_LAYERS;
  paintLayers();
}
function requestDraw() { queueLayers(MAP_LAYERS); }
function requestUi() { queueLayers(UI_LAYER | COAST_CHART); }
/* Keep a measurement when the pointer moves from the map into the editor. */
var firstZoneReading = null;
function zoneProbe() {
  if (zoneDrag >= 0 && zone[zoneDrag]) return { point: zone[zoneDrag], who: "corner " + (zoneDrag + 1) };
  if (zoneEdgeDrag && zoneEdgeDrag.pointer) {
    var a = zone[zoneEdgeDrag.edge], b = zone[(zoneEdgeDrag.edge + 1) % zone.length];
    var foot = edgeOffset(a, b, zoneEdgeDrag.pointer);
    if (foot) {
      var t = clamp(foot.t, 0, 1);
      return { point: pointLL(a.lon + t * (b.lon - a.lon), a.lat + t * (b.lat - a.lat)), who: "dragged edge" };
    }
  }
  if (hover) {
    if (!zone.length) firstZoneReading = { zone: zone, grid: grid, point: hover };
    return { point: hover, who: hoverBy };
  }
  if (zone.length) {
    var index = zone.length - 1;
    return { point: zone[index], who: "corner " + (index + 1) };
  }
  if (firstZoneReading && firstZoneReading.zone === zone && firstZoneReading.grid === grid) {
    return { point: firstZoneReading.point, who: "last reading" };
  }
  return null;
}
var selectedCorner = null, cornerPress = null, movedCorner = false;
function selectedCornerIndex() {
  return selectedCorner && mode === "zone" && !simRunning && !widthDraft ? zone.indexOf(selectedCorner) : -1;
}
function coastTarget() {
  var i = selectedCornerIndex();
  var probe = i >= 0 ? { point: selectedCorner, who: "corner " + (i + 1) } :
    mode === "zone" && !simRunning && (hover || zoneEdgeDrag) ? zoneProbe() : null;
  var t = probe ? probe.point : hover || viewPin;
  var who = probe ? probe.who : hover ? hoverBy : "pin";
  if (!t && route) { t = posAt(curS); who = "vehicle"; }
  if (!t || !SEG || !SEG.length) return null;
  var c = nearestCoast(t.lon, t.lat);
  return { lon: t.lon, lat: t.lat, clon: c.lon, clat: c.lat, d: c.d, veh: who === "vehicle", who: who };
}
/* Keep the last usable frame while layout is hidden. A backing-store write
   clears the canvas, even when assigning the value it already has. */
var mapSizeUnavailable = false;
function setSizes() {
  var r = wrap.getBoundingClientRect(), w = r.width, h = r.height;
  if (w < 1 || h < 1) { mapSizeUnavailable = true; return false; }
  if (mapSizeUnavailable) {
    mapSizeUnavailable = false;
    // A revealed canvas can have its previous dimensions but have lost pixels.
    if (grid) scheduleMapCheck();
  }
  var d = Math.min(window.devicePixelRatio || 1, 2);
  var pw = Math.max(1, Math.round(w * d)), ph = Math.max(1, Math.round(h * d));
  var changed = w !== cssW || h !== cssH || d !== dpr;
  [cvBase, cvCov, cvUi].forEach(function (c) {
    if (c.width !== pw) { c.width = pw; changed = true; }
    if (c.height !== ph) { c.height = ph; changed = true; }
    if (w !== cssW || !c.style.width) c.style.width = w + "px";
    if (h !== cssH || !c.style.height) c.style.height = h + "px";
  });
  cssW = w; cssH = h; dpr = d;
  if (!grid) return false;
  var cx = view.cx, cy = view.cy, zoom = view.z, fit = zFit;
  if (!touched) fitView(); else clampView();
  if (!changed && cx === view.cx && cy === view.cy && zoom === view.z && fit === zFit) return false;
  drawAll(); scheduleMapCheck();
  return true;
}

/* ── Keeping the map painted (fixes 1 and 4) ──────────────────────
   Browsers may throw canvas pictures away to save memory (phones when the
   app is in the background, laptops after sleep or a graphics reset). The
   page is told through "visibilitychange" / "pageshow" and the canvases'
   "contextlost" / "contextrestored"; on those, everything is repainted, and
   the stored map picture (baseCv) is rebuilt first if it was lost too. */
function ctxLost(ctx) { return !!(ctx && ctx.isContextLost && ctx.isContextLost()); }
// A canvas can lose its pixels while keeping both its dimensions and context.
// Check the detached terrain itself against its CPU copy, independently of the
// opaque map background, which is painted onto the visible canvas.
function repairBaseSource() {
  if (!baseImage || baseImageGrid !== grid) return false;
  if (!baseReady()) return uploadBaseImage();
  var ctx = baseCv.getContext("2d");
  for (var i = 1; i <= 3; i++) {
    var x = Math.floor(baseImage.width * i / 4), y = Math.floor(baseImage.height * (4 - i) / 4);
    var k = 4 * (y * baseImage.width + x), actual;
    try { actual = ctx.getImageData(x, y, 1, 1).data; } catch (_) { return false; }
    for (var ch = 0; ch < 4; ch++) {
      if (actual[ch] !== baseImage.data[k + ch]) return uploadBaseImage();
    }
  }
  return false;
}
var repaintQueued = false;
function repaintAll() {
  if (repaintQueued) return;
  repaintQueued = true;
  requestAnimationFrame(function () {
    repaintQueued = false;
    if (!grid || document.hidden || !wrap.clientWidth || !wrap.clientHeight) return;
    repairBaseSource();
    if (!setSizes()) drawAll();
    refreshPanels();
    scheduleMapCheck();
  });
}
document.addEventListener("visibilitychange", function () { if (!document.hidden) repaintAll(); });
window.addEventListener("pageshow", function () { repaintAll(); });
[cvBase, cvCov, cvUi, baseCv].forEach(function (c) {
  c.addEventListener("contextlost", function (e) { e.preventDefault(); });   /* ask for it back */
  c.addEventListener("contextrestored", function () { repaintAll(); });
});
/* Check only after resize or resume. Uniform terrain is healthy: look for the
   specific empty background color where the source contains a different color. */
var mapCheckT = 0;
function scheduleMapCheck() {
  clearTimeout(mapCheckT);
  mapCheckT = setTimeout(function () {
    if (!grid || document.hidden || !$("setup").hidden || !wrap.clientWidth || !wrap.clientHeight) return;
    if (repairBaseSource()) { drawAll(); return; }
    if (!baseReady() || ctxLost(cBase)) return;
    var g0 = toScr(0, 0), g1 = toScr(MW, MH);
    var x0 = Math.max(0, g0[0]), x1 = Math.min(cssW, g1[0]), y0 = Math.max(0, g0[1]), y1 = Math.min(cssH, g1[1]);
    if (x1 - x0 < 4 || y1 - y0 < 4) return;                       /* region not on screen */
    var bg = hex(mapTokens().bg), differentSource = false;
    for (var i = 1; i <= 3; i++) {
      var x = x0 + (x1 - x0) * i / 4, y = y0 + (y1 - y0) * (4 - i) / 4;
      var pixel;
      try { pixel = cBase.getImageData(Math.floor(x * dpr), Math.floor(y * dpr), 1, 1).data; } catch (_) { return; }
      if (!pixel[3]) { drawAll(); return; }
      if (pixel[0] !== bg[0] || pixel[1] !== bg[1] || pixel[2] !== bg[2]) return;
      var m = fromScr(x, y);
      var k = 4 * (clamp(Math.floor(m[1]), 0, MH - 1) * MW + clamp(Math.floor(m[0]), 0, MW - 1));
      if (baseImage.data[k] !== bg[0] || baseImage.data[k + 1] !== bg[1] || baseImage.data[k + 2] !== bg[2]) differentSource = true;
    }
    if (differentSource) drawAll();
  }, 300);
}

/* ---------- Side views ---------- */
function prepCanvas(cv, w, h) {
  w = w || Math.max(240, cv.clientWidth || 400);
  h = h || Math.max(100, cv.clientHeight || 150);
  var ctx = cv.getContext("2d"), pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (cv.width !== pw) cv.width = pw;
  if (cv.height !== ph) cv.height = ph;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineWidth = 1; ctx.textAlign = "start";
  ctx.fillStyle = "#060d16"; ctx.fillRect(0, 0, w, h);
  return { ctx: ctx, w: w, h: h };
}
function centreText(ctx, w, h, text) { ctx.fillStyle = "#7f96a8"; ctx.font = "12px 'Geist', system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText(text, w / 2, h / 2 + 4); }
var AX = "#7f96a8", GRID = "rgba(255,255,255,0.08)";

function drawCross() {
  var P = prepCanvas(svCross), ctx = P.ctx, w = P.w, h = P.h;
  if (!route) { centreText(ctx, w, h, "Add 2+ waypoints to see the beam fan"); $("lab-cross").textContent = ""; $("sv-where").textContent = "route start"; return; }
  var vd = vehicleDepth(), speed = vehicleSpeed(), p = posAt(curS);
  $("sv-where").textContent = fmtDist(curS) + " along route";
  var sp = sonar(seabedAt(p.lon, p.lat), vd, speed), tmax = sp.kind === "ok" ? clamp(sp.swathHalf * 1.5, 10, 300) : 40;
  var N = 120, prof = [], maxD = 0, i, kx = 111320 * Math.cos(p.lat * Math.PI / 180), ky = 110570;
  for (i = 0; i <= N; i++) { var t = -tmax + 2 * tmax * i / N, d = seabedAt(p.lon + t * p.nE / kx, p.lat + t * p.nN / ky); prof.push(d); if (d > maxD) maxD = d; }
  var dmax = Math.max(vd * 1.25, maxD * 1.05, 10), ml = 40, mr = 10, mt = 10, mb = 22, pw = w - ml - mr, ph = h - mt - mb;
  function X(t) { return ml + (t + tmax) / (2 * tmax) * pw; }
  function Y(d) { return mt + Math.min(d, dmax) / dmax * ph; }
  function terrain(t) { var f = clamp((t + tmax) / (2 * tmax) * N, 0, N - 0.001), j = f | 0; return prof[j] * (1 - (f - j)) + prof[j + 1] * (f - j); }
  ctx.fillStyle = "#08233a"; ctx.fillRect(ml, mt, pw, ph);
  var ys = niceNum(dmax / 4), xs = niceNum(tmax / 2.5), v;
  ctx.font = "10px 'Geist Mono', ui-monospace, monospace"; ctx.lineWidth = 1;
  for (v = ys; v < dmax; v += ys) { ctx.strokeStyle = GRID; ctx.beginPath(); ctx.moveTo(ml, Y(v)); ctx.lineTo(ml + pw, Y(v)); ctx.stroke(); ctx.fillStyle = AX; ctx.textAlign = "right"; ctx.fillText(v.toFixed(0), ml - 5, Y(v) + 3); }
  for (v = -Math.floor(tmax / xs) * xs; v <= tmax; v += xs) { ctx.strokeStyle = GRID; ctx.beginPath(); ctx.moveTo(X(v), mt); ctx.lineTo(X(v), mt + ph); ctx.stroke(); ctx.fillStyle = AX; ctx.textAlign = "center"; ctx.fillText((v > 0 ? "+" : "") + v.toFixed(0) + " m", X(v), h - 8); }
  ctx.beginPath(); ctx.moveTo(ml, mt + ph);
  for (i = 0; i <= N; i++) ctx.lineTo(X(-tmax + 2 * tmax * i / N), Y(prof[i]));
  ctx.lineTo(ml + pw, mt + ph); ctx.closePath(); ctx.fillStyle = "#6b4c26"; ctx.fill();
  if (!p.transit && sp.kind === "ok") {
    ctx.lineWidth = 1;
    for (var b = 0; b < NUM_BEAMS; b++) {
      var thb = (-CROSS_DEG / 2 + CROSS_DEG * b / (NUM_BEAMS - 1)) * Math.PI / 180, hitT = null, hitD = null, r;
      for (r = 0.2; r <= MAX_RANGE; r += 0.2) {
        var tt = r * Math.sin(thb), dd = vd + r * Math.cos(thb);
        if (Math.abs(tt) > tmax) { hitT = tt > 0 ? tmax : -tmax; hitD = vd + hitT / Math.tan(thb || 1e-9); break; }
        if (dd >= terrain(tt)) { hitT = tt; hitD = dd; break; }
      }
      var ended = hitT === null; if (ended) { hitT = MAX_RANGE * Math.sin(thb); hitD = vd + MAX_RANGE * Math.cos(thb); }
      ctx.strokeStyle = ended ? "rgba(0,212,170,0.25)" : "rgba(0,212,170,0.7)";
      ctx.beginPath(); ctx.moveTo(X(0), Y(vd)); ctx.lineTo(X(clamp(hitT, -tmax, tmax)), Y(hitD)); ctx.stroke();
    }
  }
  ctx.fillStyle = sp.kind === "below" ? COL_BELOW : "#ffffff"; ctx.fillRect(X(0) - 7, Y(vd) - 4, 14, 8);
  ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.beginPath(); ctx.moveTo(ml, mt + 0.5); ctx.lineTo(ml + pw, mt + 0.5); ctx.stroke();
  ctx.fillStyle = AX; ctx.textAlign = "right"; ctx.fillText("0 m", ml - 5, mt + 9);
  $("lab-cross").textContent = p.transit ? "Transit · sonar off" : sp.kind === "ok"
    ? "Seabed " + seabedAt(p.lon, p.lat).toFixed(0) + " m · altitude " + sp.alt.toFixed(1) + " m · swath " + sp.swathTotal.toFixed(1) + " m"
    : (sp.kind === "below" ? "Vehicle depth " + vd + " m is at or below the seabed here." : "Seabed more than " + MAX_RANGE + " m below the vehicle.");
}

function drawProfile() {
  var P = prepCanvas(svProf), ctx = P.ctx, w = P.w, h = P.h;
  if (!route) { centreText(ctx, w, h, "Add 2+ waypoints to see the route profile"); $("lab-prof").textContent = ""; return; }
  var vd = vehicleDepth(), S = route.samples, n = route.n, mt = 8, mb = 20, pw = w - PML - PMR, ph = h - mt - mb;
  var dmax = Math.max(vd, route.maxSeabed) * 1.1 + 1;
  function X(s) { return PML + s / route.total * pw; }
  function Y(d) { return mt + Math.min(d, dmax) / dmax * ph; }
  var stride = Math.max(1, Math.floor(n / pw)), i, v, ys = niceNum(dmax / 4), xs = niceNum(route.total / 5);
  ctx.fillStyle = "#08233a"; ctx.fillRect(PML, mt, pw, ph); ctx.font = "10px 'Geist Mono', ui-monospace, monospace"; ctx.lineWidth = 1;
  for (v = ys; v < dmax; v += ys) { ctx.strokeStyle = GRID; ctx.beginPath(); ctx.moveTo(PML, Y(v)); ctx.lineTo(PML + pw, Y(v)); ctx.stroke(); ctx.fillStyle = AX; ctx.textAlign = "right"; ctx.fillText(v.toFixed(0), PML - 5, Y(v) + 3); }
  for (v = 0; v <= route.total; v += xs) { ctx.strokeStyle = GRID; ctx.beginPath(); ctx.moveTo(X(v), mt); ctx.lineTo(X(v), mt + ph); ctx.stroke(); ctx.fillStyle = AX; ctx.textAlign = "center"; ctx.fillText(v >= 1000 ? (v / 1000).toFixed(v / xs < 10 && xs < 1000 ? 1 : 0) + " km" : v.toFixed(0) + " m", clamp(X(v), PML + 14, PML + pw - 14), h - 6); }
  ctx.beginPath(); ctx.moveTo(PML, mt + ph);
  for (i = 0; i < n; i += stride) ctx.lineTo(X((S[i].s0 + S[i].s1) / 2), Y(S[i].seabed));
  ctx.lineTo(PML + pw, mt + ph); ctx.closePath(); ctx.fillStyle = "#6b4c26"; ctx.fill();
  for (i = 0; i < n; i += stride) {
    var k = S[i].sp.kind; if (k === "ok" || k === "transit") continue;
    ctx.fillStyle = k === "below" ? "rgba(229,72,46,0.45)" : "rgba(240,168,44,0.4)";
    ctx.fillRect(X(S[i].s0), mt, Math.max(1, X(S[Math.min(n - 1, i + stride - 1)].s1) - X(S[i].s0)), ph);
  }
  // seabed line: grey where not yet surveyed, heat colour where mapped
  ctx.lineWidth = 3; ctx.lineCap = "round";
  var px0 = X((S[0].s0 + S[0].s1) / 2), py0 = Y(S[0].seabed);
  for (i = stride; i < n; i += stride) {
    var x1 = X((S[i].s0 + S[i].s1) / 2), y1 = Y(S[i].seabed);
    ctx.strokeStyle = S[i].sp.kind === "transit" ? "#9acafb" : i < nDone ? (S[i].sp.kind === "ok" ? S[i].col : (S[i].sp.kind === "below" ? COL_BELOW : COL_RANGE)) : "rgba(255,255,255,0.35)";
    ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(x1, y1); ctx.stroke(); px0 = x1; py0 = y1;
  }
  ctx.lineCap = "butt"; ctx.lineWidth = 1.4; ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(PML, Y(vd)); ctx.lineTo(PML + pw, Y(vd)); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = "#fff"; ctx.textAlign = "left"; ctx.fillText("vehicle " + vd + " m", PML + 4, Y(vd) - 4);
  ctx.strokeStyle = "#f5c542"; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(X(curS), mt); ctx.lineTo(X(curS), mt + ph); ctx.stroke();
  ctx.fillStyle = AX; ctx.textAlign = "right"; ctx.fillText("0 m", PML - 5, mt + 9);
  $("lab-prof").textContent = "Seabed line is heat-coloured once mapped · red = below seabed · amber = out of range";
}

/* ---------- Side view: coast -> cursor (or vehicle) ---------- */
var YEL = "#ffe14a";
/* touch screens have no cursor to move over the map */
function noHover() { return touchUi || !!(window.matchMedia && matchMedia("(hover: none)").matches); }
function drawCoast() {
  var P = prepCanvas(svCoast), ctx = P.ctx, w = P.w, h = P.h, t = coastTarget(), lab = $("lab-coast");
  if (!t) {
    $("coast-who").textContent = noHover() ? "crosshair" : "cursor";
    centreText(ctx, w, h, grid && (!SEG || !SEG.length) ? "No coastline in this grid" : noHover() ? "Turn on the crosshair to read a spot" : "Move the cursor over the map");
    lab.textContent = ""; return;
  }
  $("coast-who").textContent = t.who;
  if (t.d < 0.0005) { centreText(ctx, w, h, "At the coast"); lab.textContent = "0 m from coast"; return; }
  var N = clamp(Math.round(t.d / 0.2), 30, 260), prof = [], i, maxD = 0, e1 = elevAt(t.lon, t.lat);
  for (i = 0; i <= N; i++) { var f = i / N, d = seabedAt(t.clon + (t.lon - t.clon) * f, t.clat + (t.lat - t.clat) * f); prof.push(d); if (d > maxD) maxD = d; }
  var vd = vehicleDepth(), ml = 32, mr = 10, mt = 14, mb = 18, pw = w - ml - mr, ph = h - mt - mb, dmax = Math.max(maxD * 1.12, 10);
  function X(km) { return ml + km / t.d * pw; }
  function Y(d) { return mt + Math.min(d, dmax) / dmax * ph; }
  ctx.fillStyle = "#08233a"; ctx.fillRect(ml, mt, pw, ph); ctx.font = "10px 'Geist Mono', ui-monospace, monospace"; ctx.lineWidth = 1;
  var ys = niceNum(dmax / 3), xs = niceNum(t.d / 3), v;
  for (v = ys; v < dmax; v += ys) { ctx.strokeStyle = GRID; ctx.beginPath(); ctx.moveTo(ml, Y(v)); ctx.lineTo(ml + pw, Y(v)); ctx.stroke(); ctx.fillStyle = AX; ctx.textAlign = "right"; ctx.fillText(v.toFixed(0), ml - 4, Y(v) + 3); }
  var metreAxis = t.d < 1;
  if (metreAxis) xs = Math.max(xs, 0.001);
  for (v = 0; v <= t.d; v += xs) { ctx.strokeStyle = GRID; ctx.beginPath(); ctx.moveTo(X(v), mt); ctx.lineTo(X(v), mt + ph); ctx.stroke(); ctx.fillStyle = AX; ctx.textAlign = "center"; ctx.fillText(metreAxis ? String(Math.round(v * 1000)) : String(+v.toFixed(2)), clamp(X(v), ml + 6, ml + pw - 12), h - 5); }
  ctx.fillStyle = AX; ctx.textAlign = "right"; ctx.fillText(metreAxis ? "m" : "km", w - 2, h - 5);
  ctx.beginPath(); ctx.moveTo(ml, mt + ph);
  for (i = 0; i <= N; i++) ctx.lineTo(X(t.d * i / N), Y(prof[i]));
  ctx.lineTo(ml + pw, mt + ph); ctx.closePath(); ctx.fillStyle = "#6b4c26"; ctx.fill();
  if (vd < dmax) { ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(ml, Y(vd)); ctx.lineTo(ml + pw, Y(vd)); ctx.stroke(); ctx.setLineDash([]); }
  ctx.strokeStyle = YEL; ctx.lineWidth = 2; ctx.beginPath();
  for (i = 0; i <= N; i++) { var px = X(t.d * i / N), py = Y(prof[i]); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.stroke();
  // where the 10/20/50/100/200 m depths are reached
  [10, 20, 50, 100, 200].forEach(function (lv) {
    if (lv >= dmax) return;
    for (var k = 1; k <= N; k++) if (prof[k - 1] < lv && prof[k] >= lv) {
      var km = t.d * (k - 1 + (lv - prof[k - 1]) / (prof[k] - prof[k - 1])) / N, x = X(km);
      ctx.strokeStyle = "rgba(255,225,74,0.35)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, mt); ctx.lineTo(x, Y(lv)); ctx.stroke();
      ctx.fillStyle = YEL; ctx.beginPath(); ctx.arc(x, Y(lv), 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.textAlign = "center"; ctx.fillText(lv + " m", clamp(x, ml + 12, ml + pw - 12), mt - 3); return;
    }
  });
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(ml + pw, Y(prof[N]), 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = AX; ctx.textAlign = "right"; ctx.fillText("0", ml - 4, mt + 9);
  lab.textContent = fmtDist(t.d * 1000) + (e1 > 0 ? " inland of the coast" : " from coast · " + Math.round(-e1) + " m deep") + " · " + t.who;
}

/* ---------- 3D view of the surveyed patch ---------- */
var cv3 = $("cv-3d"), v3 = { az: 205 * Math.PI / 180, el: 40 * Math.PI / 180, dist: 1, mode: "follow", queued: false, drag: null, closed: false };
var whole3 = { az: v3.az, el: v3.el, zoom: 1, panX: 0, panY: 0, bounds: null };
function fitWholeRoute() {
  whole3.zoom = 1; whole3.panX = 0; whole3.panY = 0;
  whole3.az = 205 * Math.PI / 180; whole3.el = 40 * Math.PI / 180;
}
/* touch screens pinch where a mouse scrolls */
var coarse3d = window.matchMedia ? window.matchMedia("(pointer: coarse)") : { matches: false };
function hint3d() {
  if (v3.mode === "whole") return coarse3d.matches ? "drag to pan, pinch to zoom, twist to rotate" : "scroll to zoom at cursor, drag to pan, Shift-drag to rotate";
  return coarse3d.matches ? "drag to rotate, pinch to zoom" : "drag to rotate, scroll to zoom";
}
function update3dHelp() {
  var t = document.querySelector("#v3d .head h3 .info-text");
  var hint = hint3d();
  if (t) t.textContent = hint[0].toUpperCase() + hint.slice(1) + (v3.mode === "whole" ? ". Use Fit route to return to the overview." : ".");
}
update3dHelp();
if (coarse3d.addEventListener) coarse3d.addEventListener("change", function () { update3dHelp(); request3d(); });
function request3d() { if ($("v3d").hidden || v3.queued) return; v3.queued = true; requestAnimationFrame(draw3d); }
function open3d(on) { $("v3d").hidden = !on; var b = $("btn-3d"); b.setAttribute("aria-pressed", String(on)); b.title = on ? "Hide the 3D patch view" : "3D patch view"; placeLegend(); if (on) request3d(); }
function set3dMode(m) {
  v3.mode = m; p3 = {}; v3.pinch = null; v3.drag = null;
  $("btn-3d-follow").setAttribute("aria-pressed", m === "follow"); $("btn-3d-whole").setAttribute("aria-pressed", m === "whole");
  $("btn-3d-fit").hidden = m !== "whole";
  update3dHelp(); request3d();
}
var LX = -0.45, LY = -0.35, LZ = 0.82;
function shadeOf(a, b, c, d) {   // quad a,b,c,d (world xyz arrays) -> lambert 0..1
  var ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
  var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
  return Math.max(0, (nx * LX + ny * LY + nz * LZ) / l);
}

/* Clip a footprint in terrain-grid coordinates to one side of an edge. */
function clipSwath(poly, nx, ny, edge) {
  if (!poly.length) return poly;
  var clipped = [], prev = poly[poly.length - 1], a = prev[0] * nx + prev[1] * ny - edge;
  for (var p = 0; p < poly.length; p++) {
    var next = poly[p], b = next[0] * nx + next[1] * ny - edge;
    if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
      var t = a / (a - b);
      clipped.push([prev[0] + (next[0] - prev[0]) * t, prev[1] + (next[1] - prev[1]) * t]);
    }
    if (b >= 0) clipped.push(next);
    prev = next; a = b;
  }
  return clipped;
}

function swathTiles(samples, count, centre, mx, my, cell, n) {
  var tiles = new Array(n * n), mid = n / 2;
  for (var s = 0; s < count; s++) {
    var q = samples[s];
    if (q.sp.kind !== "ok") continue;
    var end = q;
    /* Consecutive samples with the same width and heading form one rectangle. */
    while (s + 1 < count) {
      var next = samples[s + 1];
      if (next.sp.kind !== "ok" || next.sp.swathHalf !== q.sp.swathHalf || next.nx !== q.nx || next.ny !== q.ny ||
          next.x1 !== end.x2 || next.y1 !== end.y2) break;
      end = next;
      s++;
    }
    var x0 = (q.x1 - centre[0]) * mx + mid, y0 = (q.y1 - centre[1]) * my + mid;
    var x1 = (end.x2 - centre[0]) * mx + mid, y1 = (end.y2 - centre[1]) * my + mid;
    var dx = q.nx * q.sp.swathHalf / cell, dy = q.ny * q.sp.swathHalf / cell;
    var i0 = Math.max(0, Math.floor(Math.min(x0, x1) - Math.abs(dx)));
    var i1 = Math.min(n - 1, Math.floor(Math.max(x0, x1) + Math.abs(dx)));
    var j0 = Math.max(0, Math.floor(Math.min(y0, y1) - Math.abs(dy)));
    var j1 = Math.min(n - 1, Math.floor(Math.max(y0, y1) + Math.abs(dy)));
    if (i0 > i1 || j0 > j1) continue;
    var footprint = [[x0 + dx, y0 + dy], [x1 + dx, y1 + dy], [x1 - dx, y1 - dy], [x0 - dx, y0 - dy]];
    for (var j = j0; j <= j1; j++) {
      var row = clipSwath(clipSwath(footprint, 0, 1, j), 0, -1, -j - 1);
      for (var i = i0; i <= i1; i++) {
        var tile = clipSwath(clipSwath(row, 1, 0, i), -1, 0, -i - 1);
        if (tile.length < 3) continue;
        var k = j * n + i;
        (tiles[k] || (tiles[k] = [])).push(tile);
      }
    }
  }
  return tiles;
}

/* In screen space, follow the depth gradient of the projected terrain face. */
function swathFill(ctx, face, lo, hi) {
  var a = face.vertices[0], b = face.vertices[1], c = face.vertices[2];
  var ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - a[0], vy = c[1] - a[1];
  var du = b[2] - a[2], dv = c[2] - a[2], det = ux * vy - uy * vx;
  if (Math.abs(det) < 1e-6 || face.hi - face.lo < 0.01) return heatCss((face.lo + face.hi) / 2, lo, hi);
  var gx = (du * vy - dv * uy) / det, gy = (dv * ux - du * vx) / det;
  var length2 = gx * gx + gy * gy, first = (face.lo - a[2]) / length2, last = (face.hi - a[2]) / length2;
  var fill = ctx.createLinearGradient(a[0] + gx * first, a[1] + gy * first, a[0] + gx * last, a[1] + gy * last);
  fill.addColorStop(0, heatCss(face.lo, lo, hi));
  for (var p = 1; p < PLASMA.length - 1; p++) {
    var depth = lo + (hi - lo) * p / (PLASMA.length - 1);
    if (depth > face.lo && depth < face.hi) fill.addColorStop((depth - face.lo) / (face.hi - face.lo), heatCss(depth, lo, hi));
  }
  fill.addColorStop(1, heatCss(face.hi, lo, hi));
  return fill;
}

function wholeRouteExtent() {
  if (route.extent3d) return route.extent3d;
  var west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  route.segs.forEach(function (g) {
    west = Math.min(west, g.lon1, g.lon2); east = Math.max(east, g.lon1, g.lon2);
    south = Math.min(south, g.lat1, g.lat2); north = Math.max(north, g.lat1, g.lat2);
  });
  var lon = (west + east) / 2, lat = (south + north) / 2, center = mp(lon, lat);
  var kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110570;
  var halfX = (east - west) * kx / 2, halfY = (north - south) * ky / 2;
  var mx = kx / (KX * SCALE), my = ky / SCALE;
  route.samples.forEach(function (s) {
    if (s.sp.kind !== "ok") return;
    var x = Math.max(Math.abs(s.x1 - center[0]), Math.abs(s.x2 - center[0])) * mx;
    var y = Math.max(Math.abs(s.y1 - center[1]), Math.abs(s.y2 - center[1])) * my;
    halfX = Math.max(halfX, x + Math.abs(s.nx) * s.sp.swathHalf);
    halfY = Math.max(halfY, y + Math.abs(s.ny) * s.sp.swathHalf);
  });
  // The full survey footprint is fixed for the lifetime of this route.
  route.extent3d = { bounds: [west, east, south, north], lon: lon, lat: lat,
    halfX: halfX, halfY: halfY, span: Math.max(1000, Math.max(halfX, halfY) * 2.4) };
  return route.extent3d;
}

function draw3d() {
  v3.queued = false;
  if (!grid || $("v3d").hidden) return;
  var w = Math.max(200, cv3.clientWidth), h = Math.max(120, cv3.clientHeight);
  var ctx = prepCanvas(cv3, w, h).ctx;
  var lab = $("lab-3d");
  $("btn-3d-fit").disabled = !route;
  if (!route) { whole3.bounds = null; centreText(ctx, w, h, "Add 2+ waypoints, then press Simulate or Instant"); lab.textContent = ""; return; }
  var vd = vehicleDepth(), vp = posAt(curS), lon0, lat0, span, i, j;
  if (v3.mode === "whole") {
    var extent = wholeRouteExtent(), bounds = extent.bounds;
    if (bounds !== whole3.bounds) {
      if (!whole3.bounds || bounds.some(function (n, i) { return n !== whole3.bounds[i]; })) fitWholeRoute();
      whole3.bounds = bounds;
    }
    lon0 = extent.lon; lat0 = extent.lat; span = extent.span;
  } else { lon0 = vp.lon; lat0 = vp.lat; span = num("inp-span", 3, 0.2, 200) * 1000; }
  var kx0 = 111320 * Math.cos(lat0 * Math.PI / 180), ky0 = 110570, half = span / 2;

  /* terrain nodes */
  var N = 56, M = N + 1, nX = new Float32Array(M * M), nY = new Float32Array(M * M), nD = new Float32Array(M * M), nL = new Uint8Array(M * M), dmin = 1e9, dmax = -1e9;
  for (j = 0; j <= N; j++) for (i = 0; i <= N; i++) {
    var k = j * M + i, x = -half + span * i / N, y = -half + span * j / N, e = elevAt(lon0 + x / kx0, lat0 + y / ky0);
    nX[k] = x; nY[k] = y; nL[k] = e > 0 ? 1 : 0; nD[k] = e > 0 ? 0 : -e;
    if (!nL[k]) { if (nD[k] < dmin) dmin = nD[k]; if (nD[k] > dmax) dmax = nD[k]; }
  }

  var cell = span / N;
  function faceDepth(col, row, u, v) {
    var k = row * M + col, a = nD[k], c = nD[k + M + 1];
    var mid = u >= v ? nD[k + 1] : nD[k + M];
    return a * (1 - Math.max(u, v)) + mid * Math.abs(u - v) + c * Math.min(u, v);
  }
  function meshDepth(x, y) {
    var gx = (x + half) / cell, gy = (y + half) / cell;
    if (gx < 0 || gx > N || gy < 0 || gy > N) return seabedAt(lon0 + x / kx0, lat0 + y / ky0);
    var col = Math.min(N - 1, Math.floor(gx)), row = Math.min(N - 1, Math.floor(gy));
    return faceDepth(col, row, gx - col, gy - row);
  }

  var cm = mp(lon0, lat0), S = route.samples;
  var covered = swathTiles(S, nDone, cm, kx0 / (KX * SCALE * cell), -ky0 / (SCALE * cell), cell, N);
  if (dmin > dmax) { dmin = 0; dmax = 1; }
  var veIn = parseFloat($("inp-ve").value), VE = isFinite(veIn) && veIn > 0 ? veIn : clamp(0.16 * span / Math.max(dmax - dmin, 3), 1, 150);
  function zOf(d) { return -(d - dmin) * VE; }

  /* camera */
  var zlow = zOf(dmax), zhigh = Math.max(0, zOf(vd)), zT = (zlow + zhigh) / 2;
  var camera = v3.mode === "whole" ? whole3 : v3;
  var ce = Math.cos(camera.el), se = Math.sin(camera.el), sa = Math.sin(camera.az), ca = Math.cos(camera.az);
  var fx = -ce * sa, fy = -ce * ca, fz = -se;
  var rl = Math.hypot(fy, fx) || 1, rx = fy / rl, ry = -fx / rl, ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx, focal = Math.min(h * 1.05, w * 0.7);
  var D = span * 1.5 * v3.dist;
  if (v3.mode === "whole") {
    zlow = Math.min(zlow, zOf(vd));
    if (nL.includes(1)) zhigh = Math.max(zhigh, zOf(0));
    zT = (zlow + zhigh) / 2;
    var halfHeight = (zhigh - zlow) / 2, halfX = extent.halfX, halfY = extent.halfY;
    // Keep the patch in front of the near plane, then fit the route and its
    // swaths to the actual viewport with room for markers around the edges.
    D = (Math.abs(fx) + Math.abs(fy)) * half + Math.abs(fz) * halfHeight + 1;
    for (var corner = 0; corner < 8; corner++) {
      var bx = corner & 1 ? halfX : -halfX, by = corner & 2 ? halfY : -halfY, bz = corner & 4 ? halfHeight : -halfHeight;
      var along = bx * fx + by * fy + bz * fz;
      var across = bx * rx + by * ry, up = bx * ux + by * uy + bz * uz;
      D = Math.max(D, 1 - along, focal * Math.abs(across) / (0.43 * w) - along, focal * Math.abs(up) / (0.39 * h) - along);
    }
  }
  var camx = ce * sa * D, camy = ce * ca * D, camz = zT + se * D;
  var o3 = [0, 0, 0];
  // Apply navigation to projected geometry so text, compass and legend keep their pixel size.
  var wholeView = v3.mode === "whole";
  var originX = w * (0.5 + (wholeView ? whole3.panX : 0)), originY = h * (0.54 + (wholeView ? whole3.panY : 0));
  var lens = focal * (wholeView ? whole3.zoom : 1);
  function P(x, y, z) { var dx = x - camx, dy = y - camy, dz = z - camz, dd = dx * fx + dy * fy + dz * fz; if (dd < 1) dd = 1; o3[0] = originX + lens * (dx * rx + dy * ry) / dd; o3[1] = originY - lens * (dx * ux + dy * uy + dz * uz) / dd; o3[2] = dd; return o3; }

  var cShallow = hex(SEA.dark[2]), cDeep = hex(SEA.dark[7]), cLand = [86, 94, 98], Q = [];
  var heatLo = Infinity, heatHi = -Infinity;
  var sx = new Float32Array(M * M), sy = new Float32Array(M * M), sz = new Float32Array(M * M), wz = new Float32Array(M * M);
  for (j = 0; j <= N; j++) for (i = 0; i <= N; i++) { var kk = j * M + i; wz[kk] = zOf(nD[kk]); P(nX[kk], nY[kk], wz[kk]); sx[kk] = o3[0]; sy[kk] = o3[1]; sz[kk] = o3[2]; }
  function W(kk) { return [nX[kk], nY[kk], wz[kk]]; }
  function projectSwath(polys, col, row, side, a, b, c) {
    var face = { vertices: [a, b, c].map(function (k) { return [sx[k], sy[k], nD[k]]; }), polys: [], lo: Infinity, hi: -Infinity };
    polys.forEach(function (poly) {
      var clipped = clipSwath(poly, side, -side, side * (col - row));
      if (clipped.length < 3) return;
      var projected = clipped.map(function (p) {
        var depth = faceDepth(col, row, p[0] - col, p[1] - row);
        face.lo = Math.min(face.lo, depth); face.hi = Math.max(face.hi, depth);
        P(p[0] * cell - half, p[1] * cell - half, zOf(depth));
        return [o3[0], o3[1]];
      });
      face.polys.push(projected);
    });
    if (!face.polys.length) return null;
    heatLo = Math.min(heatLo, face.lo); heatHi = Math.max(heatHi, face.hi);
    return face;
  }
  for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
    var a = j * M + i, b = a + 1, c = a + M + 1, d2 = a + M, land = nL[a] + nL[b] + nL[c] + nL[d2] >= 2;
    var sh = shadeOf(W(a), W(b), W(c), W(d2)), f = 0.5 + 0.6 * sh, base;
    if (land) base = cLand; else { var u = (dmax > dmin) ? clamp(((nD[a] + nD[b] + nD[c] + nD[d2]) / 4 - dmin) / (dmax - dmin), 0, 1) : 0.5; base = mix(cShallow, cDeep, u); }
    var footprints = !land && covered[j * N + i];
    var swath = footprints ? [projectSwath(footprints, i, j, 1, a, b, c), projectSwath(footprints, i, j, -1, a, c, d2)] : null;
    // Keep the swath colour range stable while panning. Only visible faces need painting.
    if (wholeView && (Math.max(sx[a], sx[b], sx[c], sx[d2]) < -1 || Math.min(sx[a], sx[b], sx[c], sx[d2]) > w + 1 ||
        Math.max(sy[a], sy[b], sy[c], sy[d2]) < -1 || Math.min(sy[a], sy[b], sy[c], sy[d2]) > h + 1)) continue;
    Q.push({ s: [sx[a], sy[a], sx[b], sy[b], sx[c], sy[c], sx[d2], sy[d2]], z: (sz[a] + sz[b] + sz[c] + sz[d2]) / 4, c: "rgb(" + Math.min(255, base[0] * f | 0) + "," + Math.min(255, base[1] * f | 0) + "," + Math.min(255, base[2] * f | 0) + ")", swath: swath });
  }
  Q.sort(function (m, n) { return n.z - m.z; });
  function fillQ(q) { var s = q.s; ctx.fillStyle = q.c; ctx.strokeStyle = q.c; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); ctx.lineTo(s[4], s[5]); ctx.lineTo(s[6], s[7]); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  Q.forEach(function (q) {
    fillQ(q);
    if (!q.swath) return;
    /* Paint coverage with its terrain tile so nearer terrain hides both. */
    q.swath.forEach(function (face) {
      if (!face) return;
      ctx.fillStyle = swathFill(ctx, face, heatLo, heatHi);
      ctx.beginPath();
      face.polys.forEach(function (poly) {
        ctx.moveTo(poly[0][0], poly[0][1]);
        for (var p = 1; p < poly.length; p++) ctx.lineTo(poly[p][0], poly[p][1]);
        ctx.closePath();
      });
      ctx.fill();
    });
  });

  /* sea-surface frame, drawn thin, for scale */
  var corners = [[-half, -half], [half, -half], [half, half], [-half, half]], cs = corners.map(function (p) { P(p[0], p[1], zOf(dmin) + 0); return [o3[0], o3[1]]; });
  ctx.strokeStyle = "rgba(255,255,255,0.18)"; ctx.lineWidth = 1; ctx.beginPath(); cs.forEach(function (p, n) { if (n) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); ctx.stroke();

  /* Drape the remaining survey track and the sonar-off connections over the mesh. */
  function drawTrackLegs(transit) {
    ctx.strokeStyle = transit ? "#9acafb" : "rgba(255,255,255,0.5)";
    ctx.lineWidth = 1.2; ctx.setLineDash(transit ? [2, 4] : [4, 4]); ctx.beginPath();
    route.segs.forEach(function (g) {
      if (g.transit !== transit || (!transit && g.cum + g.len <= curS)) return;
      var x = (g.lon1 - lon0) * kx0, y = (g.lat1 - lat0) * ky0;
      var dx = (g.lon2 - g.lon1) * kx0, dy = (g.lat2 - g.lat1) * ky0;
      var from = transit ? 0 : Math.max(0, (curS - g.cum) / g.len), to = 1;
      function clipAxis(start, delta) {
        if (!delta) return Math.abs(start) <= half;
        var a = (-half - start) / delta, b = (half - start) / delta;
        from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b));
        return to > from;
      }
      if (!clipAxis(x, dx) || !clipAxis(y, dy)) return;
      var steps = Math.max(1, Math.ceil((to - from) * Math.hypot(dx, dy) / cell));
      for (var k = 0; k <= steps; k++) {
        var t = from + (to - from) * k / steps, px = x + dx * t, py = y + dy * t;
        P(px, py, zOf(meshDepth(px, py)));
        if (k) ctx.lineTo(o3[0], o3[1]); else ctx.moveTo(o3[0], o3[1]);
      }
    });
    ctx.stroke(); ctx.setLineDash([]);
  }
  drawTrackLegs(false);
  if (route.transitLen) drawTrackLegs(true);

  /* vehicle, sonar fan, drop line */
  var xv = (vp.lon - lon0) * kx0, yv = (vp.lat - lat0) * ky0, dv = seabedAt(vp.lon, vp.lat), sp = sonar(dv, vd, vehicleSpeed()), zv = zOf(vd), zs = zOf(meshDepth(xv, yv));
  if (!vp.transit && sp.kind === "ok") {
    var el_ = [-sp.swathHalf, sp.swathHalf].map(function (off) { var x = xv + off * vp.nE, y = yv + off * vp.nN; return [x, y, zOf(meshDepth(x, y))]; });
    P(xv, yv, zv); var vs = [o3[0], o3[1]]; P(el_[0][0], el_[0][1], el_[0][2]); var l1 = [o3[0], o3[1]]; P(el_[1][0], el_[1][1], el_[1][2]); var l2 = [o3[0], o3[1]];
    ctx.fillStyle = "rgba(0,212,170,0.28)"; ctx.strokeStyle = "rgba(0,212,170,0.95)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(vs[0], vs[1]); ctx.lineTo(l1[0], l1[1]); ctx.lineTo(l2[0], l2[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  P(xv, yv, zs); var ps = [o3[0], o3[1]]; P(xv, yv, zv); var pv = [o3[0], o3[1]];
  ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(pv[0], pv[1]); ctx.lineTo(ps[0], ps[1]); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = sp.kind === "below" ? COL_BELOW : "#ffffff"; ctx.strokeStyle = "#0b1c2c"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(pv[0], pv[1], 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.font = "600 11px 'Geist Mono', ui-monospace, monospace"; ctx.textAlign = "left"; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(6,13,22,0.85)";
  var vehicleLabel = "ROV " + vd + " m" + (vp.transit ? " · transit" : "");
  ctx.strokeText(vehicleLabel, pv[0] + 10, pv[1] + 4); ctx.fillStyle = "#fff"; ctx.fillText(vehicleLabel, pv[0] + 10, pv[1] + 4);

  /* depth gauge at the south-west corner */
  P(-half, -half, 0); var g0 = [o3[0], o3[1]]; P(-half, -half, zOf(dmax)); var g1 = [o3[0], o3[1]];
  ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(g0[0], g0[1]); ctx.lineTo(g1[0], g1[1]); ctx.stroke();
  ctx.font = "10px 'Geist Mono', ui-monospace, monospace"; ctx.fillStyle = AX; ctx.textAlign = "right";
  ctx.fillText(dmin.toFixed(0) + " m", g0[0] - 5, g0[1] + 3); ctx.fillText(dmax.toFixed(0) + " m", g1[0] - 5, g1[1] + 3);

  /* compass */
  var nl = Math.hypot(ry, uy) || 1, cx0 = 28, cy0 = h - 30;
  ctx.strokeStyle = "#e6f1f7"; ctx.fillStyle = "#e6f1f7"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(cx0, cy0); ctx.lineTo(cx0 + 18 * ry / nl, cy0 - 18 * uy / nl); ctx.stroke();
  ctx.textAlign = "center"; ctx.fillText("N", cx0 + 28 * ry / nl, cy0 - 28 * uy / nl + 3);

  if (heatLo <= heatHi) {
    var key = heatCss((heatLo + heatHi) / 2, heatLo, heatHi);
    if (heatHi - heatLo >= 0.01) {
      key = ctx.createLinearGradient(12, 0, 112, 0);
      for (i = 0; i < PLASMA.length; i++) key.addColorStop(i / (PLASMA.length - 1), heatCss(i, 0, PLASMA.length - 1));
    }
    var offset = heatMode === "alt" ? vd : 0;
    var minLabel = +(heatLo - offset).toFixed(1), maxLabel = +(heatHi - offset).toFixed(1);
    ctx.fillStyle = "rgba(6,13,22,0.85)"; ctx.fillRect(6, 6, 134, 49);
    ctx.fillStyle = key; ctx.fillRect(12, 24, 100, 5);
    ctx.fillStyle = "#e6f1f7"; ctx.textAlign = "left";
    ctx.fillText(heatMode === "alt" ? "Swath altitude" : "Swath depth", 12, 19);
    ctx.fillText((minLabel === maxLabel ? minLabel : minLabel + "–" + maxLabel) + " m", 12, 44);
  }
  lab.textContent = "Window " + (span / 1000).toFixed(1) + " km · vertical ×" + VE.toFixed(VE < 10 ? 1 : 0) + " · seabed " + dmin.toFixed(0) + "–" + dmax.toFixed(0) + " m · " + hint3d();
  lab.title = lab.textContent;
}
var p3 = {};
function pinch3(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
    angle: Math.atan2(b.y - a.y, b.x - a.x) };
}
function begin3Gesture() {
  var points = Object.values(p3), camera = v3.mode === "whole" ? whole3 : v3;
  v3.pinch = null; v3.drag = null;
  if (points.length >= 2) {
    v3.pinch = pinch3(points[0], points[1]);
    v3.pinch.dist = v3.dist; v3.pinch.zoom = whole3.zoom;
    v3.pinch.panX = whole3.panX; v3.pinch.panY = whole3.panY; v3.pinch.az = whole3.az;
  } else if (points.length === 1) {
    var p = points[0];
    v3.drag = { x: p.x, y: p.y, rotate: p.rotate || v3.mode === "follow",
      az: camera.az, el: camera.el, panX: whole3.panX, panY: whole3.panY };
  }
}
// Keep the point under the initial cursor or pinch centre under its new position.
function zoomWholeAt(from, to, zoom, panX, panY, targetZoom) {
  var r = cv3.getBoundingClientRect();
  if (!r.width || !r.height) return;
  whole3.zoom = clamp(targetZoom, 0.25, 256);
  var factor = whole3.zoom / zoom;
  var x = (from.x - r.left) / r.width - 0.5, y = (from.y - r.top) / r.height - 0.54;
  whole3.panX = x + (panX - x) * factor + (to.x - from.x) / r.width;
  whole3.panY = y + (panY - y) * factor + (to.y - from.y) / r.height;
}
cv3.addEventListener("pointerdown", function (e) {
  if (e.button !== 0 && e.button !== 2) return;
  try { cv3.setPointerCapture(e.pointerId); } catch (_) {}
  p3[e.pointerId] = { x: e.clientX, y: e.clientY, rotate: e.shiftKey || e.button === 2 };
  begin3Gesture();
});
cv3.addEventListener("pointermove", function (e) {
  var point = p3[e.pointerId];
  if (!point) return;
  point.x = e.clientX; point.y = e.clientY;
  var g = v3.pinch;
  if (g) {
    var points = Object.values(p3), now = pinch3(points[0], points[1]);
    if (v3.mode === "whole") {
      zoomWholeAt(g, now, g.zoom, g.panX, g.panY, g.zoom * now.distance / g.distance);
      whole3.az = g.az + now.angle - g.angle;
    } else v3.dist = clamp(g.dist * g.distance / now.distance, 0.25, 4);
  } else if (v3.drag) {
    var drag = v3.drag, dx = point.x - drag.x, dy = point.y - drag.y;
    if (drag.rotate) {
      var camera = v3.mode === "whole" ? whole3 : v3;
      camera.az = drag.az - dx * 0.008; camera.el = clamp(drag.el + dy * 0.006, 0.12, 1.5);
    } else {
      var r = cv3.getBoundingClientRect();
      if (!r.width || !r.height) return;
      whole3.panX = drag.panX + dx / r.width; whole3.panY = drag.panY + dy / r.height;
    }
  }
  request3d();
});
function end3(e) { if (p3[e.pointerId]) { delete p3[e.pointerId]; begin3Gesture(); } }
cv3.addEventListener("pointerup", end3);
cv3.addEventListener("pointercancel", end3);
cv3.addEventListener("lostpointercapture", end3);
cv3.addEventListener("contextmenu", function (e) { if (v3.mode === "whole") e.preventDefault(); });
cv3.addEventListener("wheel", function (e) {
  e.preventDefault();
  if (v3.mode === "whole") {
    var at = { x: e.clientX, y: e.clientY };
    var delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? cv3.clientHeight : 1);
    zoomWholeAt(at, at, whole3.zoom, whole3.panX, whole3.panY, whole3.zoom * Math.exp(-delta * 0.0015));
  } else v3.dist = clamp(v3.dist * Math.exp(e.deltaY * 0.0012), 0.25, 4);
  request3d();
}, { passive: false });
cv3.addEventListener("dblclick", function () {
  if (v3.mode === "whole") fitWholeRoute();
  else { v3.az = 205 * Math.PI / 180; v3.el = 40 * Math.PI / 180; v3.dist = 1; }
  request3d();
});
$("btn-3d-fit").addEventListener("click", function () { fitWholeRoute(); request3d(); });

/* ---------- Readouts ---------- */
function updateReadCard(lon, lat, who, name) {
  var e = elevAt(lon, lat), P = PAL_SRC[th()];
  $("ro-who").textContent = who; $("ro-name").textContent = name || (who === "vehicle" ? "Vehicle position" : "Pointer");
  $("ro-coord").textContent = fmtLL(lat, lon);
  if (e > 0) { $("ro-depth").textContent = Math.round(e); $("ro-unit").textContent = "m above sea level"; $("ro-src").textContent = "Land"; $("ro-sw").style.background = P.land; }
  else {
    var s = srcInfo(hasT ? srcAt(lon, lat) : 40);
    $("ro-depth").textContent = Math.round(-e); $("ro-unit").textContent = "m deep";
    $("ro-src").textContent = s.name + (s.kind === "measured" ? " · measured" : ""); $("ro-sw").style.background = P[s.kind];
  }
  if (SEG && SEG.length) {
    var d = nearestCoast(lon, lat).d;
    $("ro-coast").innerHTML = "<b>" + fmtDist(d * 1000) + "</b>" + (e > 0 ? " inland from the coast" : " from the nearest coast");
  } else $("ro-coast").textContent = "Coast distance unavailable · no coastline in this grid.";
}
/* Pointer beyond the loaded grid: say so, and blank the numbers rather than
   repeat the edge cell. During a simulation the stats bar keeps the vehicle. */
function readoutOutside(lon, lat, stats) {
  $("ro-who").textContent = "cursor"; $("ro-name").textContent = "Outside the loaded map";
  $("ro-coord").textContent = fmtLL(lat, lon);
  $("ro-depth").textContent = "–"; $("ro-unit").textContent = "";
  $("ro-src").textContent = "No data here"; $("ro-sw").style.background = "transparent"; $("ro-coast").innerHTML = "";
  if (!stats) return;
  $("st-mode").textContent = "cursor";
  ["st-seabed", "st-alt", "st-swath", "st-along"].forEach(function (id) { $(id).textContent = "—"; $(id).className = "stat-val"; });
  $("st-along").title = ""; readoutMode = "cursor"; lastRead = null;
}
function readoutAt(lon, lat, mode, name) {
  var vd = vehicleDepth(), speed = vehicleSpeed(), e = elevAt(lon, lat), seabed = e > 0 ? 0 : -e, sp = sonar(seabed, vd, speed);
  $("st-mode").textContent = mode; $("st-seabed").textContent = e > 0 ? "land" : seabed.toFixed(0) + " m";
  var alt = $("st-alt"), sw = $("st-swath"), al = $("st-along");
  if (mode === "vehicle" && route && posAt(curS).transit) {
    alt.textContent = sp.alt.toFixed(1) + " m"; alt.className = "stat-val"; sw.textContent = "Transit"; al.textContent = "Sonar off"; al.className = "stat-val"; al.title = "";
  } else if (sp.kind === "below") { alt.textContent = "below seabed"; alt.className = "stat-val danger"; sw.textContent = "—"; al.textContent = "—"; al.className = "stat-val"; }
  else if (sp.kind === "range") { alt.textContent = sp.alt.toFixed(0) + " m"; alt.className = "stat-val warn"; sw.textContent = "out of range"; al.textContent = "—"; al.className = "stat-val"; }
  else {
    alt.textContent = sp.alt.toFixed(1) + " m"; alt.className = "stat-val"; sw.textContent = sp.swathTotal.toFixed(1) + " m";
    al.textContent = sp.spacing.toFixed(2) + " / " + sp.foot.toFixed(2) + " m";
    al.title = sp.gap ? "Pings are spaced wider than the " + ALONG_DEG + "° footprint: along-track gaps. Slow down or fly higher." : "Footprints overlap: no along-track gaps.";
    al.className = "stat-val" + (sp.gap ? " warn" : "");
  }
  readoutMode = mode; updateReadCard(lon, lat, mode, name);
  lastRead = mode === "vehicle" ? null : { lon: lon, lat: lat, mode: mode, name: name };
}
/* The last spot read by the cursor or crosshair (null if none), so a change
   of depth, speed or sonar settings updates its numbers without a new move.
   hoverBy: what set hover ("cursor" or "crosshair"), for the Side view label. */
var lastRead = null, hoverBy = "cursor";
function rereadPoint() {
  if (route && readoutMode === "vehicle") { var p = posAt(curS); readoutAt(p.lon, p.lat, "vehicle"); }
  else if (lastRead && !simRunning && (readoutMode === "cursor" || readoutMode === "crosshair" || readoutMode === "pin")) readoutAt(lastRead.lon, lastRead.lat, lastRead.mode, lastRead.name);
}
function updateCbar() {
  var kind = heatMode === "depth" ? "seabed depth" : "altitude above seabed";
  $("cbar-title").textContent = "Route heat";
  $("cbar-title").title = "Route colour: " + kind;
  $("legend-dock").classList.toggle("has-route", !!route);
  $("btn-heatlegend").disabled = !route;
  var stops = []; for (var i = 0; i <= 8; i++) { var c = plasma(1 - i / 8); stops.push("rgb(" + c[0] + "," + c[1] + "," + c[2] + ") " + (i * 12.5) + "%"); }
  $("cbar").style.background = "linear-gradient(90deg," + stops.join(",") + ")";
  if (route) {
    $("cbar-min").textContent = route.hr.lo[heatMode].toFixed(0) + " m"; $("cbar-max").textContent = route.hr.hi[heatMode].toFixed(0) + " m";
    $("cbar-mid").textContent = heatMode === "depth" ? "shallow → deep" : "close → high";
  } else { $("cbar-min").textContent = "—"; $("cbar-max").textContent = "—"; $("cbar-mid").textContent = ""; }
}
function updateRouteStats() {
  if (!route) { ["st-track", "st-time", "st-area", "st-usable"].forEach(function (id) { $(id).textContent = "—"; $(id).className = "stat-val"; }); $("st-area-lab").textContent = "Swept area"; return; }
  $("st-track").textContent = fmtDist(route.total); $("st-time").textContent = fmtTime(route.duration || route.total / vehicleSpeed());
  $("st-area").textContent = fmtArea(route.cumArea[nDone > 0 ? nDone : route.n]); $("st-area-lab").textContent = nDone > 0 ? "Swept area (so far)" : "Swept area (plan)";
  var pct = route.okLen / route.total * 100, u = $("st-usable"); u.textContent = pct.toFixed(0) + "%";
  u.className = "stat-val" + (pct < 99.5 ? (pct < 50 ? " danger" : " warn") : ""); u.title = "Below seabed: " + fmtDist(route.belowLen) + " · out of range: " + fmtDist(route.rangeLen);
  if (route.transitLen) u.title += " · sonar off during transit: " + fmtDist(route.transitLen);
}
/* play / stop: one round button; the icon swaps through aria-pressed (CSS) */
function setSimBtn(on) {
  $("btn-sim").setAttribute("aria-pressed", String(on));
  $("sim-label").textContent = on ? "Stop" : route && route.sectionCount > 1 ? "Simulate whole survey" : "Simulate";
}

/* Waypoints: the count sits in the transport strip; clicking it opens a small
   sub-card with each point's position, seabed depth there and leg length. */
function legLen(a, b) {
  var kx = 111320 * Math.cos((a.lat + b.lat) / 2 * Math.PI / 180), e = (b.lon - a.lon) * kx, n = (b.lat - a.lat) * 110570;
  return Math.sqrt(e * e + n * n);
}
function wpRow(w, i) {
  var e = grid ? elevAt(w.lon, w.lat) : NaN, dep = !isFinite(e) ? "—" : e > 0 ? "land" : Math.round(-e) + " m";
  var leg = i ? "leg " + fmtDist(legLen(waypoints[i - 1], w)) : "start";
  return '<div class="wp-row"><b>WP' + (i + 1) + '</b><span class="ll">' + fmtLL(w.lat, w.lon) + '</span>' +
    '<span class="wp-meta"><span title="Seabed depth at this waypoint">seabed <em>' + dep + '</em></span><span class="lg" title="Distance from the previous waypoint">' + leg + '</span></span></div>';
}
function updateWpList() {
  var n = waypoints.length, h = "";
  if (n > 12) {
    h = '<div class="wp-sum"><b>' + n + ' waypoints</b> from the ' + (zonePlan() ? PAT[msSel].toLowerCase() + " plan" : "route") + (route ? " · " + fmtDist(route.total) : "") + '</div>' +
        wpRow(waypoints[0], 0) + '<div class="wp-gap">⋯ ' + (n - 2) + ' more</div>' +
        wpRow(waypoints[n - 1], n - 1).replace(/<span class="lg"[^>]*>[^<]*<\/span>/, '<span class="lg">end</span>');
  } else waypoints.forEach(function (w, i) { h += wpRow(w, i); });
  if (!n) h = '<p class="hint wp-empty">No waypoints yet. Set <b>Map click</b> to <b>Route</b>, then ' + (noHover() ? "tap" : "click") + ' the sea.</p>';
  $("wp-list").innerHTML = h;
  $("ms-wps-n").textContent = n;
  /* the section opens by itself when the first waypoint comes, and closes when none are left */
  var sec = $("ms-wps"); if (n && !wpHad) sec.open = true; else if (!n) sec.open = false; wpHad = n > 0;
}
/* the Waypoints section opens by itself when the first waypoint comes */
var wpHad = false;
function refreshPanels() {
  drawCross(); drawProfile(); drawCoast(); request3d(); updateRouteStats(); rereadPoint();
}
function refreshAll() { updateWpList(); refreshPanels(); queueLayers(COVERAGE_LAYER | UI_LAYER); if (route) { var p = posAt(curS); readoutAt(p.lon, p.lat, "vehicle"); } }

/* ---------- Mission planner (survey zone → pattern → numbers) ---------- */
var mode = "view", planMode = "wp", msStale = false, viewPin = null, zone = [], zoneClosed = false, zoneDrag = -1, mission = null, msTimer = 0, msSel = "lawn";
var D2R = Math.PI / 180, PAT = { lawn: "Lawnmower", cross: "Lawnmower + cross-lines", spiral: "Spiral inward", perim: "Perimeter only" };
/* mode: what a click on the map does: "view" (read the spot), "wp" (Route:
   add a waypoint) or "zone" (add a zone corner). planMode: the last of "wp"
   and "zone" chosen, so the zone plan stays on show while in View.
   viewPin: the spot read by the last View click (a ring on the map).
   msStale: a setting changed, or the waypoints were edited, while the zone
   plan was not on show, so the closed zone's pattern must be rebuilt. */
function zonePlan() { return mode === "zone" || (mode === "view" && planMode === "zone"); }
var VIEW_MSG = "<b>Click</b> the map to read a spot. Choose <b>Route</b> to add waypoints, or <b>Zone</b> to plan a survey area. <b>Drag</b> to pan, <b>scroll</b> to zoom. The yellow line runs from the nearest coast to the cursor.";
var VIEW_MSG_TOUCH = "<b>Tap</b> the map to read a spot. Choose <b>Route</b> to add waypoints, or <b>Zone</b> to plan a survey area. <b>Drag</b> to pan, <b>pinch</b> to zoom. The yellow line runs from the nearest coast to the spot.";
var WP_MSG = DEFAULT_MSG, ZONE_MSG = "<b>Click</b> to place the corners of the survey zone (3 or more), then click the first corner or press Close zone. <b>Drag</b> empty sea to pan; drag a corner to reshape.";
/* the same help for touch screens (noHover(): a touch was used, or the
   screen has no hover); setPanelHelp() picks the right one */
var WP_MSG_TOUCH = "<b>Tap</b> the sea to add waypoints, or use the crosshair button for exact spots. <b>Drag</b> to pan, <b>pinch</b> to zoom. The yellow line runs from the nearest coast to the crosshair. Strip display × only widens strips on screen.";
var ZONE_MSG_TOUCH = "<b>Tap</b> to place the corners of the survey zone (3 or more), then tap the first corner or press Close zone. <b>Drag</b> empty sea to pan; drag a corner to reshape.";
function msHintText() {
  if (zoneClosed) {
    var result = mission && mission.res && mission.res[msSel], status = "Zone ready";
    if (mission && (mission.err || (result && result.err))) status = "Mission incomplete";
    return status + " · " + zone.length + " corners";
  }
  var t = noHover();
  if (mode === "view") return zone.length ? zone.length + " corner" + (zone.length > 1 ? "s" : "") + " placed. Choose Zone to place more." : "Choose Zone, then " + (t ? "tap" : "click") + " the map to place the corners of the survey zone.";
  if (!zone.length) return (t ? "Tap" : "Click") + " the map to place the corners of the survey zone.";
  return zone.length + " corner" + (zone.length > 1 ? "s" : "") + " placed" + (zone.length >= 3 ? (t ? ". Tap" : ". Click") + " the first corner or press Close zone." : (t ? ". Keep tapping the map." : ". Keep clicking the map."));
}
/* touch and mouse wording follow the last pointer used and the screen */
function updateZoneHint() {
  var hint = $("ms-hint"), text = msHintText();
  if (hint.textContent !== text) hint.textContent = text;
}
function syncTouchWording() { setPanelHelp(); updateZoneHint(); if (!waypoints.length) updateWpList(); }

function msFrame(points) {
  points = points || zone;
  var la = 0, lo = 0; points.forEach(function (z) { la += z.lat; lo += z.lon; }); la /= points.length; lo /= points.length;
  var F = { lat0: la, lon0: lo, kx: 111320 * Math.cos(la * D2R), ky: 110570 };
  F.pts = points.map(function (z) { return [(z.lon - lo) * F.kx, (z.lat - la) * F.ky]; });
  return F;
}
function msLL(F, x, y) { return { lon: F.lon0 + x / F.kx, lat: F.lat0 + y / F.ky }; }
function polyArea(p) { var a = 0; for (var i = 0, n = p.length; i < n; i++) { var q = p[(i + 1) % n]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; }
function inPoly(p, x, y) { var c = false; for (var i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }
function hull(P) {
  var p = P.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }); if (p.length < 3) return p;
  function cr(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
  var lo = [], up = [], i;
  for (i = 0; i < p.length; i++) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p[i]) <= 0) lo.pop(); lo.push(p[i]); }
  for (i = p.length - 1; i >= 0; i--) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p[i]) <= 0) up.pop(); up.push(p[i]); }
  lo.pop(); up.pop(); return lo.concat(up);
}
function clipHalf(P, a, n, d) {
  var out = [], m = P.length;
  for (var i = 0; i < m; i++) {
    var A = P[i], B = P[(i + 1) % m], sa = (A[0] - a[0]) * n[0] + (A[1] - a[1]) * n[1] - d, sb = (B[0] - a[0]) * n[0] + (B[1] - a[1]) * n[1] - d;
    if (sa >= 0) out.push(A);
    if ((sa >= 0) !== (sb >= 0)) { var t = sa / (sa - sb); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); }
  }
  return out;
}
function spiralRings(H, sp) {
  var rings = [], k, edges = H.map(function (a, i) { var b = H[(i + 1) % H.length], ex = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(ex, ey) || 1; return { a: a, n: [-ey / L, ex / L] }; });
  for (k = 0; k < 600; k++) {
    var d = sp * (k + 0.5), R = H.slice();
    for (var i = 0; i < edges.length && R.length >= 3; i++) R = clipHalf(R, edges[i].a, edges[i].n, d);
    if (R.length < 3 || Math.abs(polyArea(R)) < sp * sp) break; rings.push(R);
  }
  return rings;
}
function bestHeading(P) {
  var best = 0, bext = Infinity;
  for (var a = 0; a < 180; a += 3) {
    var th = a * D2R, dx = Math.sin(th), dy = Math.cos(th), lo = Infinity, hi = -Infinity;
    P.forEach(function (q) { var v = -q[0] * dy + q[1] * dx; if (v < lo) lo = v; if (v > hi) hi = v; });
    if (hi - lo < bext - 1e-6) { bext = hi - lo; best = th; }
  }
  return best;
}
function lineSet(P, th, sp) {
  var dx = Math.sin(th), dy = Math.cos(th), rp = P.map(function (q) { return [q[0] * dx + q[1] * dy, -q[0] * dy + q[1] * dx]; }), vmin = Infinity, vmax = -Infinity, i;
  rp.forEach(function (q) { if (q[1] < vmin) vmin = q[1]; if (q[1] > vmax) vmax = q[1]; });
  var ext = vmax - vmin, N = Math.max(1, Math.ceil(ext / sp)), step = ext / N, lines = [];
  if (N > 3000) return { N: N, lines: [] };
  for (var k = 0; k < N; k++) {
    var v = vmin + (k + 0.5) * step, xs = [];
    for (i = 0; i < rp.length; i++) { var a = rp[i], b = rp[(i + 1) % rp.length]; if ((a[1] <= v && b[1] > v) || (b[1] <= v && a[1] > v)) xs.push(a[0] + (v - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
    xs.sort(function (p, q) { return p - q; });
    var segs = []; for (var j = 0; j + 1 < xs.length; j += 2) if (xs[j + 1] - xs[j] > 2) segs.push([xs[j], xs[j + 1]]);
    if (segs.length) lines.push({ k: k, v: v, segs: segs });
  }
  return { N: N, lines: lines, dx: dx, dy: dy };
}
/* ── Obstacles inside the zone ───────────────────────────────
   Land, and water shallower than the vehicle depth plus MS_CLEAR, cannot be
   driven through. They are rasterised once per mission (capped at ~250k
   cells); survey lines and loops are cut where they enter them, and every
   move between pieces is routed around them. */
var MS_CLEAR = 2;   /* m of water kept under the vehicle */
function msObstacles(F, P, vd, rMin) {
  var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; P.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
  var r = Math.max(rMin, 5, Math.sqrt((x1 - x0) * (y1 - y0) / 250000)), Z = msRaster(P, r), W = Z.W, H = Z.H, N = W * H;
  var block = new Uint8Array(N), allowed = new Uint8Array(N), nb = 0, lim = -(vd + MS_CLEAR), ix, iy, i;
  for (iy = 0; iy < H; iy++) for (ix = 0; ix < W; ix++) {
    /* blocked if the centre or any corner is unsafe: keeps half a cell of clearance from the shore */
    i = iy * W + ix; var cx = Z.x0 + (ix + 0.5) * r, cy = Z.y0 + (iy + 0.5) * r, bad = false;
    for (var q = 0; q < 5 && !bad; q++) { var ll = msLL(F, cx + (q ? (q & 1 ? -0.5 : 0.5) * r : 0), cy + (q ? (q & 2 ? -0.5 : 0.5) * r : 0)); if (elevAt(ll.lon, ll.lat) >= lim) bad = true; }
    if (bad) { block[i] = 1; if (Z.mask[i]) nb++; }
  }
  /* moves may use free cells inside the zone, plus a one-cell rim so points on the outline are not cut off */
  for (iy = 0; iy < H; iy++) for (ix = 0; ix < W; ix++) {
    i = iy * W + ix; if (block[i]) continue;
    var inz = Z.mask[i];
    for (var dy = -1; !inz && dy <= 1; dy++) for (var dx = -1; !inz && dx <= 1; dx++) { var jx = ix + dx, jy = iy + dy; if (jx >= 0 && jy >= 0 && jx < W && jy < H && Z.mask[jy * W + jx]) inz = 1; }
    allowed[i] = inz;
  }
  return { r: r, W: W, H: H, x0: Z.x0, y0: Z.y0, block: block, allowed: allowed, blockedArea: nb * r * r, zoneCells: Z.n };
}
function msCell(O, x, y) { var ix = Math.floor((x - O.x0) / O.r), iy = Math.floor((y - O.y0) / O.r); return ix < 0 || iy < 0 || ix >= O.W || iy >= O.H ? -1 : iy * O.W + ix; }
/* Connected water cells within the drawn boundary and the selected seabed depth interval. */
var depthBand = null, depthRangeLayer = null, depthRangeTimer = 0;
function depthRange() {
  var min = $("ms-depth-min").valueAsNumber, max = $("ms-depth-max").valueAsNumber;
  return Number.isFinite(min) && Number.isFinite(max) && min >= 0 && max > min ? { min: min, max: max } : null;
}
function updateDepthRangeLayer() {
  var range = depthRange();
  if ($("ms-depth-filter").checked && grid && range) {
    depthRangeLayer = DepthRangeMap.get(grid, D, range.min, range.max);
  } else {
    depthRangeLayer = null;
    DepthRangeMap.clear();
  }
  queueLayers(BASE_LAYER);
}
function makeDepthBand(F, P, area, min, max) {
  var xs = P.map(function (p) { return p[0]; }), ys = P.map(function (p) { return p[1]; });
  var width = Math.max.apply(null, xs) - Math.min.apply(null, xs);
  var height = Math.max.apply(null, ys) - Math.min.apply(null, ys);
  var longest = Math.max(width, height);
  var r = Math.max(1, Math.min(grid.step * F.ky / 12, area / longest / 12), longest / 2048, Math.sqrt(width * height / 160000));
  var band = msRaster(P, r), labels = new Int32Array(band.mask.length), patches = [null];
  band.frame = F; band.min = min; band.max = max; band.labels = labels; band.patches = patches;
  band.depthAt = function (x, y) {
    var ll = msLL(F, x, y);
    return -elevAt(ll.lon, ll.lat);
  };
  band.matches = function (depth) { return depth > 0 && depth >= min && depth <= max; };
  band.includes = function (x, y, onSurveyPath) {
    var index = msCell(band, x, y), id = index >= 0 ? labels[index] : 0;
    if (!band.matches(band.depthAt(x, y))) return false;
    if (id > 0) return patches[id].selected;
    /* An exact polygon edge may fall in a cell whose centre lies outside.
       Survey paths have already been clipped to the polygon. */
    if (!onSurveyPath || (index >= 0 && band.mask[index])) return false;
    var col = Math.floor((x - band.x0) / r), row = Math.floor((y - band.y0) / r);
    for (var j = Math.max(0, row - 1); j <= Math.min(row + 1, band.H - 1); j++) {
      for (var i = Math.max(0, col - 1); i <= Math.min(col + 1, band.W - 1); i++) {
        id = labels[j * band.W + i];
        if (id > 0 && patches[id].selected) return true;
      }
    }
    return false;
  };
  var i;
  for (i = 0; i < labels.length; i++) {
    if (band.mask[i] && band.matches(band.depthAt(band.x0 + (i % band.W + 0.5) * r, band.y0 + (Math.floor(i / band.W) + 0.5) * r))) labels[i] = -1;
  }
  var queue = new Int32Array(labels.length), tail, id;
  function visit(index) {
    if (labels[index] === -1) { labels[index] = id; queue[tail++] = index; }
  }
  for (i = 0; i < labels.length; i++) {
    if (labels[i] !== -1) continue;
    id = patches.length; tail = 0; visit(i);
    for (var head = 0; head < tail; head++) {
      var n = queue[head], col = n % band.W;
      if (col > 0) visit(n - 1);
      if (col + 1 < band.W) visit(n + 1);
      if (n >= band.W) visit(n - band.W);
      if (n + band.W < labels.length) visit(n + band.W);
    }
    patches.push({ selected: false, size: tail, marker: queue[Math.floor(tail / 2)] });
  }
  return band;
}
function depthPatchPreview(band) {
  var canvas = document.createElement("canvas"); canvas.width = band.W; canvas.height = band.H;
  var ctx = canvas.getContext("2d"), pixels = ctx.createImageData(band.W, band.H);
  for (var i = 0; i < band.labels.length; i++) {
    var id = band.labels[i]; if (!id) continue;
    var active = band.patches[id].selected, offset = i * 4;
    pixels.data[offset] = active ? 0 : 96; pixels.data[offset + 1] = active ? 201 : 105;
    pixels.data[offset + 2] = active ? 169 : 125; pixels.data[offset + 3] = active ? 175 : 118;
  }
  ctx.putImageData(pixels, 0, 0); band.preview = canvas;
}
function depthBandScreen(band, x, y) {
  var ll = msLL(band.frame, x, y), p = mp(ll.lon, ll.lat);
  return toScr(p[0], p[1]);
}
function depthPatchBadge(band, id) {
  var i = band.patches[id].marker;
  var xy = depthBandScreen(band, band.x0 + (i % band.W + 0.5) * band.r, band.y0 + (Math.floor(i / band.W) + 0.5) * band.r);
  return { x: xy[0], y: xy[1], halfWidth: 14 + String(id).length * 4 };
}
function depthPatchBadgeAt(xy, band) {
  /* Badges are painted in id order. Pick the top one where they overlap. */
  for (var id = band.patches.length - 1; id > 0; id--) {
    var badge = depthPatchBadge(band, id);
    if (Math.abs(xy[0] - badge.x) <= badge.halfWidth && Math.abs(xy[1] - badge.y) <= 9) return id;
  }
  return 0;
}
function depthPatchAtScreen(xy) {
  var band = depthBand;
  if (!zoneClosed || !zonePlan() || !band) return 0;
  var badge = depthPatchBadgeAt(xy, band);
  if (badge) return badge;
  var p = pointAtScreen(xy), F = band.frame;
  var x = (p.lon - F.lon0) * F.kx, y = (p.lat - F.lat0) * F.ky;
  if (!inPoly(F.pts, x, y)) return 0;
  var cell = msCell(band, x, y);
  return cell >= 0 ? band.labels[cell] : 0;
}
function drawDepthPatches(c) {
  var band = depthBand;
  var a = depthBandScreen(band, band.x0, band.y0), b = depthBandScreen(band, band.x0 + band.W * band.r, band.y0 + band.H * band.r);
  c.save();
  c.beginPath();
  zone.forEach(function (z, i) { var p = toScr(z.mx, z.my); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); });
  c.closePath(); c.clip();
  c.translate(a[0], a[1]); c.scale((b[0] - a[0]) / band.W, (b[1] - a[1]) / band.H);
  c.imageSmoothingEnabled = false; c.drawImage(band.preview, 0, 0); c.restore();
}
function drawDepthPatchBadges(c, band) {
  c.save(); c.textAlign = "center"; c.textBaseline = "middle"; c.font = "600 12px sans-serif";
  for (var id = 1; id < band.patches.length; id++) {
    var badge = depthPatchBadge(band, id), selected = band.patches[id].selected;
    if (badge.x + badge.halfWidth < 0 || badge.x - badge.halfWidth > cssW || badge.y + 9 < 0 || badge.y - 9 > cssH) continue;
    c.fillStyle = selected ? "#00594d" : "#414955";
    c.fillRect(badge.x - badge.halfWidth, badge.y - 9, badge.halfWidth * 2, 18);
    c.fillStyle = "#fff"; c.fillText((selected ? "✓ P" : "− P") + id, badge.x, badge.y);
  }
  c.restore();
}
function syncDepthBand(F, P, area) {
  if (!$("ms-depth-survey").checked) { depthBand = null; return ""; }
  var range = depthRange();
  if (!range) {
    depthBand = null; return "Enter a minimum depth of zero or more and a greater maximum depth.";
  }
  var min = range.min, max = range.max;
  var key = JSON.stringify([F.lon0, F.lat0, P, min, max]);
  if (!depthBand || depthBand.grid !== grid || depthBand.key !== key) {
    depthBand = makeDepthBand(F, P, area, min, max);
    depthBand.grid = grid; depthBand.key = key; depthPatchPreview(depthBand);
    var list = $("ms-depth-patches"); list.replaceChildren();
    depthBand.patches.slice(1).forEach(function (patch, i) {
      var button = document.createElement("button");
      button.type = "button"; button.className = "btn"; button.value = i + 1;
      button.textContent = "Patch " + (i + 1) + " · " + fmtArea(patch.size * depthBand.r * depthBand.r);
      button.setAttribute("aria-pressed", String(patch.selected));
      list.appendChild(button);
    });
  }
  if (depthBand.patches.length === 1) return "No seabed in this zone matches the selected depth band.";
  if (!depthBand.patches.some(function (patch) { return patch && patch.selected; })) return "Select at least one depth patch.";
  return "";
}
function depthOptionsChanged() {
  if (zoneClosed && zonePlan()) missionRegen(); else renderMission();
  requestUi();
}
function toggleDepthPatch(id) {
  if (!depthBand || !zoneClosed || mode !== "zone" || simRunning) return;
  var patch = depthBand.patches[id];
  if (!patch) return;
  patch.selected = !patch.selected;
  depthPatchPreview(depthBand);
  depthOptionsChanged();
}
$("ms-depth-filter").addEventListener("change", function () { updateDepthRangeLayer(); renderDepthControls(); });
$("ms-depth-survey").addEventListener("change", depthOptionsChanged);
["ms-depth-min", "ms-depth-max"].forEach(function (id) {
  $(id).addEventListener("input", function () {
    clearTimeout(depthRangeTimer);
    depthRangeTimer = setTimeout(function () {
      updateDepthRangeLayer();
      if (zoneClosed && $("ms-depth-survey").checked) {
        if (!zonePlan()) msStale = true;
        depthOptionsChanged();
      } else renderDepthControls();
    }, 180);
  });
});
$("ms-depth-patches").addEventListener("click", function (event) {
  if (event.target.matches("button")) toggleDepthPatch(Number(event.target.value));
});
function msFree(O, x, y) { var c = msCell(O, x, y); return c < 0 || !O.block[c]; }
function msSurveyPoint(O, x, y) { return msFree(O, x, y) && (!O.band || O.band.includes(x, y, true)); }
/* Cut a polyline into the pieces that run over free water, in order; pieces shorter than minLen are dropped. */
function msSplitPolyline(pts, O, minLen) {
  var pieces = [], cur = null, tail = null, step = (O.band ? Math.min(O.r, O.band.r) : O.r) * 0.5;
  function len(c) { var L = 0; for (var k = 1; k < c.length; k++) L += Math.hypot(c[k][0] - c[k - 1][0], c[k][1] - c[k - 1][1]); return L; }
  function flush() { if (cur) { if (tail !== cur[cur.length - 1]) cur.push(tail); if (cur.length >= 2 && len(cur) >= minLen) pieces.push(cur); } cur = null; }
  for (var i = 0; i + 1 < pts.length; i++) {
    var A = pts[i], B = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / step));
    for (var k = i ? 1 : 0; k <= n; k++) {
      var t = k / n, p = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
      if (msSurveyPoint(O, p[0], p[1])) { if (!cur) cur = [p]; else if (k === n) cur.push(p); tail = p; }
      else flush();
    }
  }
  flush();
  return pieces;
}
/* Cut the parallel survey lines (in their own u/v frame) the same way. */
function msSplitLines(ls, O, minLen) {
  var cut = 0, step = (O.band ? Math.min(O.r, O.band.r) : O.r) * 0.5;
  ls.lines.forEach(function (L) {
    var out = [];
    L.segs.forEach(function (sg) {
      var a = sg[0], b = sg[1], n = Math.max(1, Math.ceil((b - a) / step)), start = null, last = null, pieces = 0;
      for (var k = 0; k <= n; k++) {
        var u = a + (b - a) * k / n, x = u * ls.dx - L.v * ls.dy, y = u * ls.dy + L.v * ls.dx;
        if (msSurveyPoint(O, x, y)) { if (start === null) start = u; last = u; }
        else if (start !== null) { if (last - start >= minLen) { out.push([start, last]); pieces++; } start = null; }
      }
      if (start !== null && last - start >= minLen) { out.push([start, last]); pieces++; }
      if (pieces !== 1) cut++;
    });
    L.segs = out;
  });
  ls.lines = ls.lines.filter(function (L) { return L.segs.length; });
  return cut;
}
/* Moves between two points over free water inside the zone: straight when
   that is clear, otherwise A* over the obstacle grid, then straightened. */
function GridRouter(O) {
  var W = O.W, H = O.H, N = W * H, g = new Float64Array(N), from = new Int32Array(N), seen = new Int32Array(N), shut = new Int32Array(N), stamp = 0;
  function cellCoord(value, origin) {
    var u = (value - origin) / O.r;
    // Rotating a sweep into map coordinates can put a boundary point a few ulps outside.
    return u < 0 && u > -1e-10 ? 0 : u;
  }
  function allowed(ix, iy) {
    return ix >= 0 && iy >= 0 && ix < W && iy < H && O.allowed[iy * W + ix] === 1;
  }
  function endpoint(p) {
    var x = Math.floor(cellCoord(p[0], O.x0)), y = Math.floor(cellCoord(p[1], O.y0));
    return allowed(x, y) ? y * W + x : -1;
  }
  function vis(A, B) {
    // Visit every cell the segment enters. At a grid corner use the same
    // diagonal-clearance rule as A*, including while straightening a detour.
    var ax = cellCoord(A[0], O.x0), ay = cellCoord(A[1], O.y0);
    var bx = cellCoord(B[0], O.x0), by = cellCoord(B[1], O.y0);
    var x = Math.floor(ax), y = Math.floor(ay), ex = Math.floor(bx), ey = Math.floor(by);
    if (!allowed(x, y) || !allowed(ex, ey)) return false;
    var dx = bx - ax, dy = by - ay, sx = Math.sign(dx), sy = Math.sign(dy);
    while (x !== ex || y !== ey) {
      var tx = x === ex ? Infinity : (x + (sx > 0 ? 1 : 0) - ax) / dx;
      var ty = y === ey ? Infinity : (y + (sy > 0 ? 1 : 0) - ay) / dy;
      if (Math.abs(tx - ty) < 1e-12) {
        if (!allowed(x + sx, y) || !allowed(x, y + sy)) return false;
        x += sx; y += sy;
      } else if (tx < ty) x += sx;
      else y += sy;
      if (!allowed(x, y)) return false;
    }
    return true;
  }
  function centre(c) { return [O.x0 + (c % W + 0.5) * O.r, O.y0 + (Math.floor(c / W) + 0.5) * O.r]; }
  function astar(s, t) {
    stamp++; var heap = [], tx = t % W, ty = Math.floor(t / W);
    function h(c) { var dx = Math.abs(c % W - tx), dy = Math.abs(Math.floor(c / W) - ty); return (dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy)); }
    function push(c, f) { heap.push([f, c]); var i = heap.length - 1; while (i) { var pi = (i - 1) >> 1; if (heap[pi][0] <= heap[i][0]) break; var tmp = heap[pi]; heap[pi] = heap[i]; heap[i] = tmp; i = pi; } }
    function pop() { var top = heap[0], end = heap.pop(); if (heap.length) { heap[0] = end; var i = 0; for (;;) { var l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; var tmp = heap[m]; heap[m] = heap[i]; heap[i] = tmp; i = m; } } return top; }
    seen[s] = stamp; g[s] = 0; from[s] = -1; push(s, h(s));
    while (heap.length) {
      var c = pop()[1]; if (shut[c] === stamp) continue; shut[c] = stamp; if (c === t) break;
      var cx = c % W, cy = Math.floor(c / W);
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; var nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        var nc = ny * W + nx; if (!O.allowed[nc] || shut[nc] === stamp) continue;
        if (dx && dy && (!O.allowed[cy * W + nx] || !O.allowed[ny * W + cx])) continue;   /* no squeezing past a corner */
        var ng = g[c] + (dx && dy ? Math.SQRT2 : 1);
        if (seen[nc] !== stamp || ng < g[nc]) { seen[nc] = stamp; g[nc] = ng; from[nc] = c; push(nc, ng + h(nc)); }
      }
    }
    if (shut[t] !== stamp) return null;
    var path = []; for (var c2 = t; c2 >= 0; c2 = from[c2]) path.unshift(centre(c2)); return path;
  }
  this.route = function (A, B) {
    if (vis(A, B)) return [];
    var s = endpoint(A), t = endpoint(B), cells = s >= 0 && t >= 0 ? astar(s, t) : null;
    if (!cells) return null;
    var P = [A].concat(cells, [B]), out = [], i = 0;
    while (i < P.length - 1) {
      var j = P.length - 1;
      while (j > i && !vis(P[i], P[j])) j--;
      if (j === i) return null;
      if (j < P.length - 1) out.push(P[j]);
      i = j;
    }
    return out;
  };
  this.connect = function (previous, destination, add) {
    var via = previous ? this.route(previous, destination) : [];
    if (via) via.forEach(function (q) { add(q[0], q[1], "link"); });
    add(destination[0], destination[1], via === null ? "gap" : "link");
  };
}
/* Cut the existing survey lines into common along-track blocks. Each block
   keeps the original line spacing. Only the outer ends get the planner's
   usual inset, so adjacent blocks meet without leaving a survey gap. */
function msSweepBlocks(ls, limit) {
  if (!limit) return [ls];
  var lo = Infinity, hi = -Infinity, longest = 0;
  ls.lines.forEach(function (line) { line.segs.forEach(function (seg) {
    var inset = seg[1] - seg[0] > 6 ? 1 : 0;
    lo = Math.min(lo, seg[0] + inset); hi = Math.max(hi, seg[1] - inset);
    longest = Math.max(longest, seg[1] - seg[0] - 2 * inset);
  }); });
  // Reserve the lateral step to the next parallel line as well as the
  // along-track sweep. This avoids creating slivers at the end of each
  // transect when a fresh boat anchor is one lane to the side.
  var lateral = ls.lines.length > 1 ? Math.abs(ls.lines[1].v - ls.lines[0].v) : 0;
  var span = lateral < limit ? limit * Math.sqrt(1 - (lateral / limit) * (lateral / limit)) : limit;
  if (longest <= span) return [ls];
  // Odd-lane blocks finish on alternating sides. At every second seam the
  // next section must be able to travel one block width to its first lane
  // and survey one more width, all from the previous endpoint.
  if (ls.lines.length > 1 && ls.lines.length % 2 && hi - lo > 2 * span) span /= 2;
  var blockCount = Math.ceil((hi - lo) / span);
  if (longest / limit > 3000 || !Number.isSafeInteger(blockCount)) return null;
  var width = (hi - lo) / blockCount, blocks = new Map(), pieces = 0;
  for (var line of ls.lines) {
    for (var seg of line.segs) {
      var inset = seg[1] - seg[0] > 6 ? 1 : 0, a = seg[0] + inset, b = seg[1] - inset;
      var first = Math.floor((a - lo) / width), last = Math.ceil((b - lo) / width) - 1;
      // Use the same complexity ceiling as the underlying line generator.
      if (pieces + last - first + 1 > 3000) return null;
      for (var i = first; i <= last; i++) {
        var start = Math.max(a, lo + i * width), end = Math.min(b, lo + (i + 1) * width);
        if (end <= start + 1e-8) continue;
        if (!blocks.has(i)) blocks.set(i, { dx: ls.dx, dy: ls.dy, lines: [], trimmed: true });
        var lines = blocks.get(i).lines, row = lines[lines.length - 1];
        if (!row || row.k !== line.k) { row = { k: line.k, v: line.v, segs: [] }; lines.push(row); }
        row.segs.push([start, end]); pieces++;
      }
    }
  }
  return Array.from(blocks.keys()).sort(function (a, b) { return a - b; }).map(function (i) { return blocks.get(i); });
}
function sweepSet(ls, add, router, lastPt, started, entryDirection) {
  var nodes = [], byK = {}, count = 0;
  ls.lines.forEach(function (L) { L.segs.forEach(function (s) { var a = s[0], b = s[1]; if (!ls.trimmed && b - a > 6) { a += 1; b -= 1; } var nd = { L: L, a: a, b: b, prev: [], next: [] }; nodes.push(nd); (byK[L.k] = byK[L.k] || []).push(nd); }); });
  nodes.forEach(function (nd) { var nx = byK[nd.L.k + 1]; if (nx) nx.forEach(function (m) { if (nd.a < m.b - 1 && m.a < nd.b - 1) { nd.next.push(m); m.prev.push(nd); } }); });
  var chains = [];
  nodes.forEach(function (nd) { if (nd.prev.length === 1 && nd.prev[0].next.length === 1) return; var ch = [nd], c = nd; while (c.next.length === 1 && c.next[0].prev.length === 1) { c = c.next[0]; ch.push(c); } chains.push(ch); });
  function xy(u, v) { return [u * ls.dx - v * ls.dy, u * ls.dy + v * ls.dx]; }
  var cur = lastPt, lastDirection;
  while (chains.length) {
    var best = null;
    chains.forEach(function (ch, ci) { [false, true].forEach(function (rev) { [0, 1].forEach(function (side) {
      if (entryDirection && (side ? -1 : 1) !== entryDirection) return;
      var nd = rev ? ch[ch.length - 1] : ch[0], pt = xy(side ? nd.b : nd.a, nd.L.v), d = Math.hypot(pt[0] - cur[0], pt[1] - cur[1]);
      // Enter a neighboring lane when possible instead of immediately
      // continuing the same survey line through a block boundary.
      if (!entryDirection && ls.trimmed && started() && ch.length > 1 && d < 1e-7) return;
      if (!best || d < best.d) best = { d: d, ci: ci, rev: rev, side: side };
    }); }); });
    var ch = chains.splice(best.ci, 1)[0], order = best.rev ? ch.slice().reverse() : ch, dir = best.side ? -1 : 1;
    order.forEach(function (nd) {
      var from = xy(dir > 0 ? nd.a : nd.b, nd.L.v), to = xy(dir > 0 ? nd.b : nd.a, nd.L.v);
      router.connect(started() ? cur : null, from, add);
      add(to[0], to[1], "line"); cur = to; lastDirection = dir; dir = -dir; count++;
    });
    entryDirection = null;
  }
  return { n: count, last: cur, lastDirection: lastDirection };
}
/* Follow a closed loop (a spiral ring, the zone outline) over free water:
   its free pieces in order, with routed moves between them. */
function msLoop(R, s0, O, router, add, minLen, previous) {
  var ring = []; for (var i = 0; i <= R.length; i++) ring.push(R[(s0 + i) % R.length]);
  var pieces = msSplitPolyline(ring, O, minLen), last = previous || null;
  pieces.forEach(function (pc) {
    router.connect(last, pc[0], add);
    for (var k = 1; k < pc.length; k++) add(pc[k][0], pc[k][1], "line");
    last = pc[pc.length - 1];
  });
  return { pieces: pieces.length, cut: pieces.length !== 1, last: last };
}
function msPath(pat, P, th, sp, crossMul, O, limits) {
  limits = limits || {};
  var reach = Infinity;
  if (limits.tetherLength != null) {
    var length = limits.tetherLength, depth = limits.vehicleDepth;
    if (!Number.isFinite(depth) || depth < 0 || !Number.isFinite(length) || length <= depth) {
      return { pts: [], err: "The tether must be longer than the vehicle depth to leave any horizontal survey reach." };
    }
    var ratio = depth / length;
    reach = length * Math.sqrt((1 - ratio) * (1 + ratio));
  }
  var path = msPatternPath(pat, P, th, sp, crossMul, O, reach);
  if (!path.err) path.plan = msRunPlan(path, limits.maxRuns, reach);
  return path;
}
function msPatternPath(pat, P, th, sp, crossMul, O, reach) {
  var pts = [], info = { passes: 0, nMain: 0, nCross: 0, err: "", note: "", cut: 0 };
  var loopIndex = pat === "perim" ? 0 : null, crossLine = false;
  function add(x, y, k) {
    var pt = { x: x, y: y, k: pts.length ? k : "start" };
    if (k === "line" && loopIndex !== null) pt.loop = loopIndex;
    if (k === "line" && crossLine) pt.cross = true;
    pts.push(pt);
  }
  function started() { return pts.length > 0; }
  var router = new GridRouter(O), minLen = Math.max(2 * O.r, 20);
  function checkConnections() {
    info.gaps = [];
    pts.forEach(function (p, i) { if (p.k === "gap") info.gaps.push(i); });
    if (!info.gaps.length) return;
    var count = info.gaps.length;
    var message = count === 1 ? "No safe route found between map markers 1A and 1B." :
      count + " connections have no safe route. Each numbered pair of map markers shows a gap.";
    info.err = "Mission incomplete. " + message + (O.band ? " Change the selected patches or split the zone." : " Adjust or split the zone.");
  }
  if (pat === "perim") {
    var lp = msLoop(P, 0, O, router, add, minLen); info.pts = pts;
    if (!lp.pieces) { info.err = O.band ? "No surveyable part of the zone outline crosses the selected depth patches." : "The whole zone outline runs over land or shallow water."; return info; }
    info.passes = 1; info.nMain = 1; info.cut = lp.cut ? 1 : 0; checkConnections(); return info;
  }
  if (pat === "spiral") {
    var H = hull(P); info.pts = pts;
    if (Math.abs(polyArea(H)) > Math.abs(polyArea(P)) * 1.01) { info.err = "Spiral only works on a convex zone (no inward notches). Use Lawnmower, or reshape the zone."; return info; }
    var rings = spiralRings(H, sp);
    rings.forEach(function (R, ringIndex) {
      loopIndex = ringIndex;
      var s0 = 0, prev = pts.length ? [pts[pts.length - 1].x, pts[pts.length - 1].y] : null;
      if (prev) { var bd = Infinity; R.forEach(function (q, i) { var d = Math.hypot(q[0] - prev[0], q[1] - prev[1]); if (d < bd) { bd = d; s0 = i; } }); }
      var lp = msLoop(R, s0, O, router, add, minLen, prev);
      if (!lp.pieces) return;
      if (lp.cut) info.cut++;
      info.passes++;
    });
    info.nMain = info.passes; if (!rings.length) info.err = "Zone is too narrow for a spiral at this spacing."; else if (!info.passes) info.err = O.band ? "No spiral ring crosses a surveyable part of the selected depth patches." : "The spiral rings all run over land or shallow water.";
    checkConnections(); return info;
  }
  var ls = lineSet(P, th, sp); info.pts = pts;
  if (ls.N > 3000) { info.err = "Needs " + ls.N + " lines. Increase the spacing or shrink the zone."; return info; }
  info.cut += msSplitLines(ls, O, minLen);
  if (!ls.lines.length) { info.err = O.band ? "No survey line fits the selected depth patches. Adjust line spacing, heading or depth limits." : "Every survey line runs over land or shallow water."; return info; }
  function surveyBlocks(lines, from) {
    var blocks = msSweepBlocks(lines, reach), result = { n: 0, last: from };
    if (!blocks) { info.err = "This tether reach would generate over 3,000 survey segments in one direction. Increase the tether length or reduce the zone."; return result; }
    // Keep the zigzag through adjoining regular blocks. Even-lane blocks
    // start at their far side so that they finish beside the next block.
    // Clipped or disconnected blocks retain their obstacle-aware ordering.
    var regular = blocks.length > 1 && lines.lines.length > 1 && blocks.every(function (block) {
      return block.lines.length === lines.lines.length && block.lines.every(function (row) { return row.segs.length === 1; });
    });
    var entryDirection = regular ? (lines.lines.length % 2 ? 1 : -1) : null;
    blocks.forEach(function (block) {
      var part = sweepSet(block, add, router, result.last, started, entryDirection);
      result.n += part.n; result.last = part.last;
      if (regular) entryDirection = -part.lastDirection;
    });
    return result;
  }
  var r1 = surveyBlocks(ls, P[0]); info.nMain = r1.n;
  if (info.err) return info;
  if (pat === "cross") {
    crossLine = true;
    var lc = lineSet(P, th + Math.PI / 2, sp * crossMul);
    if (lc.N > 3000) info.err = "Too many cross-lines. Increase the cross-line multiple.";
    else { info.cut += msSplitLines(lc, O, minLen); info.nCross = lc.lines.length ? surveyBlocks(lc, r1.last).n : 0; }
  }
  info.passes = info.nMain + info.nCross; checkConnections(); return info;
}
function drawIncompleteSurvey(ctx, path, frame, label) {
  function screen(p) {
    var ll = msLL(frame, p.x, p.y), m = mp(ll.lon, ll.lat);
    return toScr(m[0], m[1]);
  }
  ctx.save();
  ctx.beginPath(); ctx.strokeStyle = "#f5c542"; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
  path.pts.forEach(function (p) {
    var q = screen(p);
    if (p.k === "line") ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]);
  });
  ctx.stroke(); ctx.setLineDash([]);
  path.gaps.forEach(function (i, n) {
    [i - 1, i].forEach(function (index, side) {
      var q = screen(path.pts[index]);
      ctx.beginPath(); ctx.arc(q[0], q[1], 5, 0, Math.PI * 2);
      ctx.fillStyle = "#ff765c"; ctx.fill(); ctx.strokeStyle = "#281810"; ctx.lineWidth = 2; ctx.stroke();
      label((n + 1) + (side ? "B" : "A"), q[0] + (side ? 8 : -8), q[1] - 6,
        side ? "left" : "right", "bold 12px system-ui, sans-serif");
    });
  });
  ctx.restore();
}
function msSamples(F, P, vd, speed, band) {
  var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; P.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
  var A = Math.abs(polyArea(P)), cell = Math.max(20, Math.sqrt(A / 6000));
  var st = { n: 0, land: 0, below: 0, range: 0, ok: 0, dmin: Infinity, dmax: 0, dsum: 0, sw: [], altSum: 0, gx: 0, gy: 0, cell: cell, nsea: 0 };
  function sample(x, y) {
    st.n++; var ll = msLL(F, x, y), e = elevAt(ll.lon, ll.lat);
    if (e >= 0) { st.land++; return; }
    var sb = -e, sp = sonar(sb, vd, speed); st.nsea++; st.dsum += sb; if (sb < st.dmin) st.dmin = sb; if (sb > st.dmax) st.dmax = sb;
    if (sp.kind === "ok") { st.ok++; st.sw.push(sp.swathTotal); st.altSum += sp.alt; } else if (sp.kind === "below") st.below++; else st.range++;
    var hx = cell / F.kx, hy = cell / F.ky;
    st.gx += seabedAt(ll.lon + hx, ll.lat) - seabedAt(ll.lon - hx, ll.lat); st.gy += seabedAt(ll.lon, ll.lat + hy) - seabedAt(ll.lon, ll.lat - hy);
  }
  if (band) {
    var count = band.patches.reduce(function (total, patch) { return total + (patch && patch.selected ? patch.size : 0); }, 0);
    var stride = Math.max(1, Math.ceil(count / 6000)), rank = 0;
    for (var i = 0; i < band.labels.length; i++) {
      var id = band.labels[i];
      if (id && band.patches[id].selected && rank++ % stride === 0) {
        sample(band.x0 + (i % band.W + 0.5) * band.r, band.y0 + (Math.floor(i / band.W) + 0.5) * band.r);
      }
    }
  } else {
    for (var y = y0 + cell / 2; y < y1; y += cell) for (var x = x0 + cell / 2; x < x1; x += cell) {
      if (inPoly(P, x, y)) sample(x, y);
    }
  }
  st.sw.sort(function (a, b) { return a - b; });
  return st;
}
function msRaster(P, r) {
  var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; P.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
  var W = Math.ceil((x1 - x0) / r) + 1, H = Math.ceil((y1 - y0) / r) + 1, mask = new Uint8Array(W * H), n = 0;
  for (var iy = 0; iy < H; iy++) {
    var y = y0 + (iy + 0.5) * r, xs = [];
    for (var i = 0; i < P.length; i++) { var a = P[i], b = P[(i + 1) % P.length]; if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
    xs.sort(function (p, q) { return p - q; });
    for (var j = 0; j + 1 < xs.length; j += 2) { var c0 = Math.max(0, Math.ceil((xs[j] - x0) / r - 0.5)), c1 = Math.min(W - 1, Math.floor((xs[j + 1] - x0) / r - 0.5)); for (var c = c0; c <= c1; c++) { mask[iy * W + c] = 1; n++; } }
  }
  return { r: r, W: W, H: H, x0: x0, y0: y0, mask: mask, n: n };
}
function msTurnDegrees(previous, heading) {
  if (previous == null) return 0;
  var delta = Math.abs(((heading - previous + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
  return delta > 10 * D2R ? delta / D2R : 0;
}
function msRouteSchedule(segments, speed, turnRate) {
  var time = 0, previous = null;
  segments.forEach(function (leg) {
    var heading = Math.atan2(leg.fe, leg.fn);
    leg.moveAt = time + msTurnDegrees(previous, heading) / turnRate;
    leg.finishAt = leg.moveAt + leg.len / speed;
    time = leg.finishAt; previous = heading;
  });
  return time;
}
function msPlaybackDistance(segments, elapsed) {
  var lo = 0, hi = segments.length - 1;
  while (lo < hi) {
    var mid = (lo + hi) >>> 1;
    if (segments[mid].finishAt <= elapsed) lo = mid + 1; else hi = mid;
  }
  var leg = segments[lo];
  var fraction = clamp((elapsed - leg.moveAt) / (leg.finishAt - leg.moveAt), 0, 1);
  return leg.cum + leg.len * fraction;
}
function msMetrics(path, F, M) {
  var pts = path.pts, R = M.R, r = R.r, cov = new Uint8Array(R.W * R.H), lineLen = 0, linkLen = 0, gross = 0, turnDeg = 0, corners = 0, prevH = path.entryHeading, ds = 0.7 * r;
  for (var i = 1; i < pts.length; i++) {
    var a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy); if (L < 1e-8) continue;
    var hd = Math.atan2(dx, dy);
    var turn = msTurnDegrees(prevH, hd);
    if (turn) { turnDeg += turn; corners++; }
    prevH = hd; if (b.k === "line") lineLen += L; else linkLen += L;
    if (M.linksAreTransit && b.k !== "line") continue;
    var ux = dx / L, uy = dy / L, nx = -uy, ny = ux, ns = Math.max(1, Math.ceil(L / ds)), sl = L / ns;
    for (var s = 0; s < ns; s++) {
      var cx = a.x + ux * (s + 0.5) * sl, cy = a.y + uy * (s + 0.5) * sl, ll = msLL(F, cx, cy), sp = sonar(seabedAt(ll.lon, ll.lat), M.vd, M.speed);
      if (sp.kind !== "ok") continue; var h = sp.swathHalf; if (b.k === "line") gross += 2 * h * sl;
      for (var t = -h; t <= h + 1e-6; t += ds) { var ix = ((cx + nx * t - R.x0) / r) | 0, iy = ((cy + ny * t - R.y0) / r) | 0; if (ix >= 0 && iy >= 0 && ix < R.W && iy < R.H) cov[iy * R.W + ix] = 1; }
    }
  }
  var covN = 0; for (var q = 0; q < cov.length; q++) if (cov[q] && R.mask[q]) covN++;
  var total = lineLen + linkLen, tSurvey = total / M.speed, tTurn = turnDeg / M.turnRate, covered = covN * r * r, zoneA = R.n * r * r;
  var okShare = M.samp.n ? M.samp.ok / M.samp.n : 0;
  return { path: path, passes: path.passes, nMain: path.nMain, nCross: path.nCross, note: path.note, lineLen: lineLen, linkLen: linkLen, total: total, corners: corners, turnDeg: turnDeg,
    tSurvey: tSurvey, tTurn: tTurn, tTotal: tSurvey + tTurn, gross: gross, covered: covered, covPct: zoneA ? covered / zoneA : 0, covSurv: okShare > 0 ? Math.min(1, covered / (zoneA * okShare)) : 0,
    perSweepGross: path.passes ? gross / path.passes : 0, perSweepNet: path.passes ? covered / path.passes : 0, waste: gross > 0 ? Math.max(0, 1 - covered / gross) : 0,
    avgSwath: lineLen ? gross / lineLen : 0, avgLine: path.passes ? lineLen / path.passes : 0 };
}
function msRunLimits() {
  var length = $("ms-max-run-length"), count = $("ms-max-run-count");
  var tetherLength = length.value === "" ? null : length.valueAsNumber;
  var maxRuns = count.value === "" ? null : count.valueAsNumber;
  var invalidLength = length.validity.badInput || (tetherLength !== null && !(Number.isFinite(tetherLength) && tetherLength > 0));
  var invalidCount = count.validity.badInput || (maxRuns !== null && !(Number.isSafeInteger(maxRuns) && maxRuns >= 1));
  length.setAttribute("aria-invalid", String(invalidLength));
  count.setAttribute("aria-invalid", String(invalidCount));
  var errors = [];
  if (invalidLength) errors.push("Enter a tether length greater than zero metres.");
  if (invalidCount) errors.push("Enter a whole number of transects greater than zero.");
  var error = errors.join(" "), status = $("ms-limit-error");
  status.hidden = !error;
  if (status.textContent !== error) status.textContent = error;
  return { tetherLength: tetherLength, maxRuns: maxRuns, error: error };
}
function msPatternResult(path, frame, metrics) {
  if (path.err) return { err: path.err, path: path };
  var plan = path.plan;
  var result = msMetrics(path, frame, metrics);
  if (plan.sections.length > 1) result.batch = { plan: plan, metrics: metrics, index: -1, preview: null };
  result.cut = path.cut;
  result.runCount = plan.runs.length;
  result.longestRun = plan.longest;
  return result;
}
function msSelectMissionPart(index) {
  var result = mission && mission.res && mission.res[msSel], batch = result && result.batch;
  if (!batch || simRunning || index < -1 || index >= batch.plan.sections.length) return;
  batch.index = index;
  batch.preview = null;
  if (index >= 0) {
    var group = batch.plan.sections[index], part = msSortiePath(result.path, batch.plan, index);
    // The incoming turn belongs to the section that makes the connecting move.
    for (var j = group.start; j > 0; j--) {
      var a = result.path.pts[j - 1], b = result.path.pts[j];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-8) continue;
      part.entryHeading = Math.atan2(b.x - a.x, b.y - a.y);
      break;
    }
    var preview = msMetrics(part, mission.F, batch.metrics);
    preview.runCount = group.last - group.first + 1;
    preview.longestRun = 0;
    for (var i = group.first; i <= group.last; i++) preview.longestRun = Math.max(preview.longestRun, batch.plan.runs[i].length);
    batch.preview = preview;
  }
  renderMission();
  requestUi();
}
function clearSectionPreview() {
  var result = mission && mission.res && mission.res[msSel];
  if (result && result.batch && result.batch.preview) msSelectMissionPart(-1);
}
function missionRegen() {
  clearTimeout(msTimer); msStale = false;
  if (!(zonePlan() && zoneClosed && zone.length >= 3 && grid)) { mission = null; renderMission(); return; }
  var runLimits = msRunLimits();
  if (runLimits.error) { mission = { err: runLimits.error }; stopSim(); waypoints = []; buildRoute(); renderMission(); return; }
  var F = msFrame(), P = F.pts, A = Math.abs(polyArea(P));
  if (A < 2000) { depthBand = null; mission = { err: "The zone is too small (under 2,000 m²)." }; stopSim(); waypoints = []; buildRoute(); renderMission(); return; }
  var bandError = syncDepthBand(F, P, A);
  if (bandError) { mission = { err: bandError }; stopSim(); waypoints = []; buildRoute(); renderMission(); return; }
  var vd = vehicleDepth(), speed = vehicleSpeed(), samp = msSamples(F, P, vd, speed, depthBand), ov = num("ms-overlap", 20, 0, 80) / 100;
  if (!samp.ok) { mission = { err: "No part of this zone can be surveyed: it is land, shallower than the vehicle depth (" + vd + " m), or beyond the sonar range. Move the zone or change the Depth setting." }; stopSim(); waypoints = []; buildRoute(); renderMission(); return; }
  var basis = $("ms-space").value, manual = num("ms-space-m", 30, 2, 2000), refSw = basis === "p10" ? pct(samp.sw, 0.1) : pct(samp.sw, 0.5), spacing, warn = [];
  if (basis === "manual" || !samp.sw.length) { spacing = manual; if (!samp.sw.length && basis !== "manual") warn.push("No part of the zone can be surveyed at this vehicle depth, so the manual spacing is used."); }
  else spacing = Math.max(2, refSw * (1 - ov));
  var hm = $("ms-hdg").value, th;
  if (hm === "manual") th = num("ms-hdg-deg", 0, 0, 179) * D2R;
  else if (hm === "contour" && Math.hypot(samp.gx, samp.gy) > 1e-6 * samp.nsea) th = ((Math.atan2(-samp.gy, samp.gx) % Math.PI) + Math.PI) % Math.PI;
  else { th = bestHeading(P); if (hm === "contour") warn.push("The seabed is flat here, so the heading was chosen for the fewest lines."); }
  var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; P.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
  var r = Math.max(1.5, spacing / 10, Math.sqrt((x1 - x0) * (y1 - y0) / 2.5e6), A / (spacing * 1e6));
  if (depthBand) r = Math.min(r, depthBand.r);
  var M = { R: msRaster(P, r), vd: vd, speed: speed, samp: samp, band: depthBand, turnRate: num("ms-turn", 15, 1, 180) }, res = {}, crossMul = num("ms-cross", 5, 1.5, 50);
  if (depthBand) {
    var target = M.R; target.n = 0;
    for (var i = 0; i < target.mask.length; i++) {
      if (!target.mask[i]) continue;
      var x = target.x0 + (i % target.W + 0.5) * r, y = target.y0 + (Math.floor(i / target.W) + 0.5) * r;
      target.mask[i] = depthBand.includes(x, y) ? 1 : 0; target.n += target.mask[i];
    }
  }
  var O = msObstacles(F, P, vd, Math.max(r, spacing / 4));
  O.band = depthBand;
  if (O.blockedArea > 0) warn.push("The zone contains " + fmtArea(O.blockedArea) + " of land or water shallower than " + (vd + MS_CLEAR) + " m (vehicle depth + " + MS_CLEAR + " m). Survey lines stop there. The planner looks for detours through deeper water.");
  runLimits.vehicleDepth = vd;
  M.linksAreTransit = !!(depthBand || runLimits.tetherLength || runLimits.maxRuns);
  Object.keys(PAT).forEach(function (k) {
    res[k] = msPatternResult(msPath(k, P, th, spacing, crossMul, O, runLimits), F, M);
  });
  mission = { F: F, P: P, A: A, targetArea: M.R.n * r * r, band: depthBand, vd: vd, speed: speed, samp: samp, spacing: spacing, theta: th, ov: ov, basis: basis, refSw: refSw, res: res, warn: warn, r: r, blocked: O.blockedArea };
  mission.linksAreTransit = M.linksAreTransit;
  mission.hasSectionLimits = !!(runLimits.tetherLength || runLimits.maxRuns);
  mission.turnRate = M.turnRate;
  missionApply();
}
function missionApply() {
  if (!mission || !mission.res) { renderMission(); return; }
  var R = mission.res[msSel];
  stopSim();
  if (R && !R.err) {
    waypoints = R.path.pts.map(function (p) {
      var ll = msLL(mission.F, p.x, p.y), m = mp(ll.lon, ll.lat);
      return { lon: ll.lon, lat: ll.lat, mx: m[0], my: m[1], generatedRun: mission.linksAreTransit, transit: mission.linksAreTransit && p.k === "link" };
    });
  }
  else waypoints = [];
  buildRoute(R && !R.err && mission.hasSectionLimits ? R.path : null); renderMission();
}
var zoneEdgeDrag = null, rulerEdge = -1, lastEdgeTap = null;
var widthDraft = null, appliedWidthPlans = new WeakMap();

// Boundary indices always follow the original drawing direction, including around vertex zero.
function widthChain(first, last, count, alternate) {
  var indices = [];
  var forward = (last - first + count) % count, backward = (first - last + count) % count;
  var reversePath = first !== last && ((forward > backward) !== alternate);
  var start = reversePath ? last : first, length = reversePath ? backward : forward;
  for (var k = 0; k <= length + 1; k++) indices.push((start + k) % count);
  return indices;
}
// The two end-cap edges join the selected chain to the remaining boundary vertices.
function otherWidthSide(chain, count) {
  var other = [], next = chain[chain.length - 1] + 1;
  for (var i = 0; i < count - chain.length; i++) other.push((next + i) % count);
  return other;
}
function refreshWidthPreview() {
  var d = widthDraft;
  if (!d) return;
  var n = d.points.length, width = $("ms-adv-width").valueAsNumber;
  if (!d.closed) d.fixed = d.points.map(function (_, i) { return i; });
  d.preview = null; d.problemPoints = [];
  var msg;
  if (d.closed && n < 4) {
    msg = "A closed zone needs at least four corners for two separate sides.";
  } else if (d.pick) {
    msg = d.pickFirst === null ? "Pick the first edge of the side to replace. The remaining side stays fixed." :
      "Pick its last edge. For a single edge, pick the same edge again.";
  } else if (d.fixed.length < 2) {
    msg = d.closed ? "The fixed side needs at least two corners. Pick a shorter opposite side or switch paths." :
      "Click or tap to draw the side. All its points stay fixed.";
  } else {
    var F = msFrame(d.points), fixed = d.fixed.map(function (i) { return F.pts[i]; });
    var result = d.closed ? FixedWidthZone.replaceSide(F.pts, d.fixed, d.opposite, width, d.side) :
      FixedWidthZone.build(fixed, width, d.side);
    if (result.error) {
      msg = result.error;
      d.problemPoints = (result.problemIndices || []).map(function (i) { return d.points[d.fixed[i]]; });
    }
    else {
      var originals = new Map(F.pts.map(function (p, i) { return [p, d.points[i]]; }));
      function toPoint(p) {
        if (originals.has(p)) return originals.get(p);
        var ll = msLL(F, p[0], p[1]); return pointLL(ll.lon, ll.lat);
      }
      var polygon = result.polygon.map(toPoint);
      if (!polygon.every(insideZoneGrid)) msg = "The preview extends outside this map. Reduce the width or switch sides.";
      else if (Math.abs(polyArea(result.polygon)) < 2000) msg = "The survey zone needs at least 2,000 m². Extend the side or increase its width.";
      else {
        var longest = 0, handleEdge = 0;
        for (var j = 1; j < fixed.length; j++) {
          var length = Math.hypot(fixed[j][0] - fixed[j - 1][0], fixed[j][1] - fixed[j - 1][1]);
          if (length > longest) { longest = length; handleEdge = j - 1; }
        }
        var a = fixed[handleEdge], b = fixed[handleEdge + 1], oa = result.offset[handleEdge], ob = result.offset[handleEdge + 1];
        var normal = [(a[1] - b[1]) / longest, (b[0] - a[0]) / longest];
        d.preview = { polygon: polygon, offset: result.offset.map(toPoint),
          handle: toPoint([(oa[0] + ob[0]) / 2, (oa[1] + ob[1]) / 2]), handleAxis: [normal[0], -normal[1]],
          measurement: { frame: F, normal: normal } };
        msg = width + " m to the " + d.side + " of the arrows. Drag the width handle or edit the width. " +
          (d.closed ? "Apply to replace the opposite side." : "Add more points or apply the zone.");
      }
    }
  }
  $("ms-adv-opposite").parentElement.hidden = !d.closed;
  $("ms-adv-opposite").hidden = !d.closed;
  $("ms-adv-opposite").disabled = n < 4;
  $("ms-adv-switch").hidden = !d.lastPick;
  $("ms-adv-switch").disabled = !d.lastPick || d.lastPick.first === d.lastPick.last || !!d.pick;
  $("ms-adv-apply").disabled = !d.preview;
  $("ms-adv-opposite").setAttribute("aria-pressed", String(d.pick));
  $("ms-adv-left").setAttribute("aria-pressed", String(d.side === "left"));
  $("ms-adv-right").setAttribute("aria-pressed", String(d.side === "right"));
  $("ms-adv-status").textContent = msg;
  requestUi();
}
function showWidthTab(advanced) {
  $("ms-standard").hidden = advanced;
  $("ms-advanced").hidden = !advanced;
  $("ms-adv-begin").hidden = !!widthDraft;
  $("ms-width-editor").hidden = !widthDraft;
  ["standard", "advanced"].forEach(function (name) {
    var tab = $("ms-tab-" + name), selected = (name === "advanced") === advanced;
    tab.tabIndex = selected ? 0 : -1;
    tab.setAttribute("aria-selected", String(selected));
  });
}
function endWidthEditor() {
  widthDraft = null; showWidthTab(false); renderDepthControls(); requestUi();
}
function beginWidthEditor() {
  if (widthDraft || !grid) return;
  selectedCorner = null;
  setMode("zone");
  var prior = zoneClosed && appliedWidthPlans.get(zone);
  widthDraft = { points: zone.slice(), closed: zoneClosed, fixed: prior ? prior.fixed : [], opposite: prior ? prior.opposite : [],
    pick: zoneClosed && zone.length >= 4 && !prior, pickFirst: null, lastPick: null, preview: null,
    side: prior ? prior.side : zoneClosed && polyArea(msFrame().pts) < 0 ? "right" : "left" };
  if (prior) $("ms-adv-width").value = prior.width;
  showWidthTab(true); renderDepthControls(); refreshWidthPreview();
}
function startWidthPick() {
  var d = widthDraft;
  d.pick = true; d.pickFirst = null; d.lastPick = null;
  d.fixed = []; d.opposite = [];
  refreshWidthPreview();
}
function setWidthSides(d) {
  var p = d.lastPick;
  d.opposite = widthChain(p.first, p.last, d.points.length, p.alternate);
  d.fixed = otherWidthSide(d.opposite, d.points.length);
}
function widthMapTap(xy) {
  var d = widthDraft;
  if (d.pick) {
    var edge = zoneEdgeAt(xy, d.points, d.closed);
    if (edge < 0) { flash("Pick a point on the boundary edge."); return; }
    if (d.pickFirst === null) d.pickFirst = edge;
    else {
      d.lastPick = { first: d.pickFirst, last: edge, alternate: false };
      setWidthSides(d);
      d.pickFirst = null; d.pick = false;
    }
  } else if (!d.closed) {
    var p = pointAtScreen(xy), last = d.points[d.points.length - 1];
    if (last && Math.hypot(p.mx - last.mx, p.my - last.my) * view.z < 2) return;
    d.points.push(p);
  }
  refreshWidthPreview();
}
function startWidthDrag(xy) {
  var d = widthDraft;
  if (!d || !d.preview) return false;
  var handle = d.preview.handle, q = toScr(handle.mx, handle.my);
  if (Math.hypot(q[0] - xy[0], q[1] - xy[1]) > (touchUi ? 17 : 10)) return false;
  d.drag = { measurement: d.preview.measurement, down: xy, grab: pointAtScreen(xy),
    width: $("ms-adv-width").valueAsNumber, side: d.side };
  return true;
}
function moveWidthDrag(xy) {
  var d = widthDraft, g = d.drag, measure = g.measurement, F = measure.frame;
  if (Math.hypot(xy[0] - g.down[0], xy[1] - g.down[1]) < 3 && !g.moved) return;
  g.moved = true;
  var p = pointAtScreen(xy);
  var east = (p.lon - g.grab.lon) * F.kx, north = (p.lat - g.grab.lat) * F.ky;
  var signed = (g.side === "left" ? g.width : -g.width) + east * measure.normal[0] + north * measure.normal[1];
  d.side = signed >= 0 ? "left" : "right";
  $("ms-adv-width").value = Math.round(Math.abs(signed) * 10) / 10;
  refreshWidthPreview();
}
function cancelWidthDrag() {
  if (!widthDraft || !widthDraft.drag) return;
  widthDraft.side = widthDraft.drag.side; $("ms-adv-width").value = widthDraft.drag.width;
  widthDraft.drag = null; refreshWidthPreview();
}
$("ms-tab-advanced").addEventListener("click", function () { showWidthTab(true); });
$("ms-adv-begin").addEventListener("click", function () {
  beginWidthEditor();
  if (widthDraft) $("ms-adv-width").focus();
});
$("ms-tab-standard").addEventListener("click", endWidthEditor);
$("ms-planner-tabs").addEventListener("keydown", function (e) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
  e.preventDefault();
  var advanced = e.key === "End" || (e.key !== "Home" && $("ms-advanced").hidden);
  var tab = $(advanced ? "ms-tab-advanced" : "ms-tab-standard"); tab.click(); tab.focus();
});
$("ms-adv-opposite").addEventListener("click", function () {
  if (widthDraft && widthDraft.closed) startWidthPick();
});
$("ms-adv-switch").addEventListener("click", function () {
  if (!widthDraft || !widthDraft.lastPick) return;
  var d = widthDraft, choice = d.lastPick;
  choice.alternate = !choice.alternate;
  setWidthSides(d);
  refreshWidthPreview();
});
["left", "right"].forEach(function (side) {
  $("ms-adv-" + side).addEventListener("click", function () {
    if (widthDraft) { widthDraft.side = side; refreshWidthPreview(); }
  });
});
$("ms-adv-width").addEventListener("input", refreshWidthPreview);
$("ms-adv-cancel").addEventListener("click", function () { endWidthEditor(); $("ms-tab-standard").focus(); });
$("ms-adv-apply").addEventListener("click", function () {
  if (!widthDraft || !widthDraft.preview) return;
  zone = widthDraft.preview.polygon; zoneClosed = true; rulerEdge = -1; lastEdgeTap = null;
  var fixed = widthDraft.fixed.map(function (i) { return zone.indexOf(widthDraft.points[i]); });
  appliedWidthPlans.set(zone, { fixed: fixed, opposite: otherWidthSide(fixed, zone.length),
    side: widthDraft.side, width: $("ms-adv-width").valueAsNumber });
  endWidthEditor(); missionRegen(); requestUi();
  $("ms-tab-standard").focus();
  document.dispatchEvent(new Event("mbes:width-applied"));
});
function pointLL(lon, lat) {
  var m = mp(lon, lat);
  return { lon: lon, lat: lat, mx: m[0], my: m[1] };
}
function shiftPoint(p, east, north, kx) {
  return pointLL(p.lon + east / kx, p.lat + north / 110570);
}
function pointAtScreen(xy) {
  var m = fromScr(xy[0], xy[1]), ll = unmp(m[0], m[1]);
  return pointLL(ll[0], ll[1]);
}
function insideZoneGrid(p) { return p.mx >= 0 && p.mx <= MW && p.my >= 0 && p.my <= MH; }
function finishZoneEdit() {
  zoneDrag = -1; zoneEdgeDrag = null;
  if (zoneClosed) missionRegen(); else renderMission();
  requestUi();
}

/* Adjacent sides may share a corner. All other sides must stay disjoint. */
function validEdgeMove(points, original, kx) {
  if (!points.every(insideZoneGrid)) return false;
  var ref = original[0];
  function local(p) { return [(p.lon - ref.lon) * kx, (p.lat - ref.lat) * 110570]; }
  function orient(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
  var xy = points.map(local), n = xy.length;
  if (polyArea(xy) * polyArea(original.map(local)) <= 0) return false;
  for (var i = 0; i < n; i++) {
    var a = xy[i], b = xy[(i + 1) % n];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.1) return false;
    for (var j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      var c = xy[j], d = xy[(j + 1) % n];
      if (Math.min(a[0], b[0]) > Math.max(c[0], d[0]) || Math.min(c[0], d[0]) > Math.max(a[0], b[0]) ||
          Math.min(a[1], b[1]) > Math.max(c[1], d[1]) || Math.min(c[1], d[1]) > Math.max(a[1], b[1])) continue;
      if (orient(a, b, c) * orient(a, b, d) <= 0 && orient(c, d, a) * orient(c, d, b) <= 0) return false;
    }
  }
  return true;
}
function zoneEdgeAt(xy, points, closed) {
  points = points || zone;
  if (closed === undefined) closed = zoneClosed;
  var edge = -1, near = touchUi ? 20 : 9, count = closed ? points.length : points.length - 1;
  for (var i = 0; i < count; i++) {
    var p = points[i], next = points[(i + 1) % points.length];
    var a = toScr(p.mx, p.my), b = toScr(next.mx, next.my), dx = b[0] - a[0], dy = b[1] - a[1];
    if (!dx && !dy) continue;
    var t = clamp(((xy[0] - a[0]) * dx + (xy[1] - a[1]) * dy) / (dx * dx + dy * dy), 0, 1);
    var distance = Math.hypot(xy[0] - a[0] - dx * t, xy[1] - a[1] - dy * t);
    if (distance < near) { edge = i; near = distance; }
  }
  return edge;
}
function startZoneEdge(edge, xy) {
  var start = pointAtScreen(xy);
  zoneEdgeDrag = { edge: edge, start: start, pointer: start, down: xy, moved: false,
    original: zone.slice(), kx: msFrame().kx };
}
function moveZoneEdge(xy) {
  var g = zoneEdgeDrag;
  if (!g.moved && Math.hypot(xy[0] - g.down[0], xy[1] - g.down[1]) <= 4) return;
  g.moved = true;
  var points = g.original, i = g.edge, j = (i + 1) % points.length, p = pointAtScreen(xy);
  var dx = (points[j].lon - points[i].lon) * g.kx, dy = (points[j].lat - points[i].lat) * 110570;
  var len = Math.hypot(dx, dy);
  if (!len) return;
  var nx = -dy / len, ny = dx / len;
  var shift = (p.lon - g.start.lon) * g.kx * nx + (p.lat - g.start.lat) * 110570 * ny;
  var moved = points.slice();
  moved[i] = shiftPoint(points[i], nx * shift, ny * shift, g.kx);
  moved[j] = shiftPoint(points[j], nx * shift, ny * shift, g.kx);
  g.pointer = p;
  if (validEdgeMove(moved, points, g.kx)) zone = moved;
  requestUi();
}
function closeZone() {
  if (zone.length < 3) { flash("A zone needs at least 3 corners."); return; }
  selectedCorner = null;
  zoneClosed = true; missionRegen();
}
/* corners are bigger, and easier to grab, after a touch (touchUi) */
function zoneHit(xy) { var rad = touchUi ? 22 : 10; for (var i = zone.length - 1; i >= 0; i--) { var q = toScr(zone[i].mx, zone[i].my); if (Math.hypot(q[0] - xy[0], q[1] - xy[1]) < rad) return i; } return -1; }
function rulerEdgeCount() {
  return zoneClosed ? zone.length : Math.max(0, zone.length - 1);
}
function updateRulerEdges() {
  var count = rulerEdgeCount();
  var toggle = $("ms-ruler-toggle");
  toggle.hidden = mode !== "zone" || !count;
  if (toggle.hidden) {
    toggle.setAttribute("aria-expanded", "false");
    rulerEdge = -1;
  }
  $("ms-ruler").hidden = toggle.hidden || toggle.getAttribute("aria-expanded") !== "true";
  if (rulerEdge >= count) rulerEdge = -1;
  if (!count || mode !== "zone") lastEdgeTap = null;
  $("ms-ruler-clear").hidden = rulerEdge < 0;
  $("ms-ruler-help").hidden = rulerEdge >= 0;
  var status = rulerEdge < 0 ? "" : "Edge " + (rulerEdge + 1) + "–" + ((rulerEdge + 1) % zone.length + 1) + " selected";
  if ($("ms-ruler-selection").textContent !== status) $("ms-ruler-selection").textContent = status;
}
function selectRulerEdge(i) {
  rulerEdge = i;
  if (i >= 0) {
    selectedCorner = null;
    if ($("ms-standard").hidden) showWidthTab(false);
    var sheet = window.mbesSheet && window.mbesSheet.state();
    if (sheet && sheet.phone) {
      if (sheet.tab !== "mission" || sheet.snap === "peek") window.mbesSheet.open("mission", "half");
      if (sheet.missionView !== "planner") window.mbesSheet.missionView("planner");
    } else if ($("mission").hidden) openTool("mission");
    $("ms-ruler-toggle").setAttribute("aria-expanded", "true");
  }
  else $("ms-ruler-reading").textContent = "";
  lastEdgeTap = null;
  updateRulerEdges();
  requestUi();
}

/* Perpendicular offset to the edge's supporting line, including past an end. */
function edgeOffset(a, b, target) {
  var kx = 111320 * Math.cos((a.lat + b.lat) / 2 * Math.PI / 180), ky = 110570;
  var dx = (b.lon - a.lon) * kx, dy = (b.lat - a.lat) * ky;
  var px = (target.lon - a.lon) * kx, py = (target.lat - a.lat) * ky;
  var len2 = dx * dx + dy * dy;
  if (!len2) return null;
  var t = (px * dx + py * dy) / len2;
  return { t: t, lon: a.lon + t * (b.lon - a.lon), lat: a.lat + t * (b.lat - a.lat), metres: Math.hypot(px - t * dx, py - t * dy) };
}
function drawEdgeRuler(ctx, label) {
  var i = rulerEdge, reading = $("ms-ruler-reading");
  var probe = zoneProbe();
  if (i < 0 || i >= rulerEdgeCount() || !probe) { reading.textContent = ""; return; }
  var a = zone[i], b = zone[(i + 1) % zone.length], offset = edgeOffset(a, b, probe.point);
  if (!offset) { reading.textContent = "Choose an edge with two distinct corners."; return; }
  var start = toScr(a.mx, a.my), end = toScr(b.mx, b.my);
  function screen(lon, lat) { var m = mp(lon, lat); return toScr(m[0], m[1]); }
  function line(p, q) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
  var foot = screen(offset.lon, offset.lat), point = screen(probe.point.lon, probe.point.lat);
  var value = (offset.metres < 10 ? +offset.metres.toFixed(1) : Math.round(offset.metres)).toLocaleString() + " m";
  var extension = offset.t < 0 || offset.t > 1;
  reading.textContent = value + " at " + probe.who + (extension ? " · beyond edge end" : "");
  ctx.save();
  ctx.strokeStyle = isDark() ? "#ffb5fa" : "#9c167e";
  ctx.lineWidth = 3; line(start, end);
  ctx.lineWidth = 1.5; ctx.setLineDash([3, 4]);
  if (extension) line(offset.t < 0 ? start : end, foot);
  line(foot, point);
  ctx.setLineDash([]); ctx.beginPath(); ctx.arc(foot[0], foot[1], 3, 0, Math.PI * 2); ctx.stroke();
  label("Offset " + value, (point[0] + foot[0]) / 2, (point[1] + foot[1]) / 2 + 16, "center", "600 11px 'Geist Mono', monospace");
  ctx.restore();
}
$("ms-ruler-toggle").addEventListener("click", function () {
  var open = this.getAttribute("aria-expanded") === "true";
  this.setAttribute("aria-expanded", String(!open));
  selectRulerEdge(-1);
});
$("ms-ruler-clear").addEventListener("click", function () {
  selectRulerEdge(-1);
  $("ms-ruler-toggle").focus();
});
$("ms-ruler-next").addEventListener("click", function () {
  var count = rulerEdgeCount();
  if (count) selectRulerEdge((rulerEdge + 1) % count);
});
function setMode(m) {
  if (m !== "zone") selectedCorner = null;
  if (widthDraft && m !== "zone") endWidthEditor();
  /* View only reads: a running simulation carries on */
  if (simRunning && m !== "view") stopSim();
  mode = m; if (m !== "view") planMode = m; viewPin = null; setPanelHelp(); mbesNotifyDrop("flash");
  $("btn-mode-view").setAttribute("aria-pressed", m === "view"); $("btn-mode-wp").setAttribute("aria-pressed", m === "wp"); $("btn-mode-zone").setAttribute("aria-pressed", m === "zone");
  cvUi.classList.toggle("mode-view", m === "view");
  /* the pattern is rebuilt only when it is missing or out of date: a rebuild
     stops the simulation and resets its progress */
  if (m === "zone" && zoneClosed && (!mission || msStale)) missionRegen(); else renderMission();
  updateWpList(); requestUi();
}
function resetMission() { zone = []; zoneClosed = false; mission = null; msStale = false; zoneDrag = -1; zoneEdgeDrag = null; planMode = "wp"; setMode("view"); }
function msTime(s) { if (s < 172800) return fmtTime(s); var hr = Math.round(s / 3600); return Math.floor(hr / 24) + " d " + (hr % 24) + " h"; }
function tile(l, v, sub) { return '<div class="ms-tile"><div class="tl">' + l + '</div><div class="tv">' + v + '</div><div class="ts">' + (sub || "&nbsp;") + '</div></div>'; }
function row(k, v, cls) { return '<div class="k' + (cls ? " " + cls : "") + '">' + k + '</div><div class="v' + (cls ? " " + cls : "") + '">' + v + '</div>'; }
/* distances in the summary: short, and with thousands separators when long */
function msDist(m) { var k = m / 1000; return m < 1000 ? m.toFixed(0) + " m" : k < 10 ? k.toFixed(2) + " km" : k < 100 ? k.toFixed(1) + " km" : Math.round(k).toLocaleString("en-US") + " km"; }
/* Which summary sections are open survives the re-render after every change. */
var msOpen = { zone: false, pat: false, cmp: true };
function msSection(key, title, inner) {
  return '<details class="ms-sec" data-sec="' + key + '"' + (msOpen[key] ? " open" : "") + '><summary>' + title + '</summary><div class="ms-rows">' + inner + '</div></details>';
}
function renderDepthControls() {
  var highlightOn = $("ms-depth-filter").checked, survey = $("ms-depth-survey");
  if (!zoneClosed) survey.checked = false;
  if (!survey.checked) depthBand = null;
  var canLimitSurvey = zoneClosed && zonePlan(), limitOn = canLimitSurvey && survey.checked;
  $("ms-depth-survey-wrap").hidden = !canLimitSurvey;
  $("ms-depth-options").hidden = !highlightOn && !limitOn;
  var patchList = $("ms-depth-patches");
  patchList.hidden = mode !== "zone" || !!widthDraft || !limitOn || !depthBand || depthBand.patches.length <= 1;
  if (highlightOn || limitOn) {
    var range = depthRange(), patchCount = range && limitOn && depthBand ? depthBand.patches.length - 1 : 0;
    var status = [], details = [], matches = range && highlightOn && depthRangeLayer;
    $("ms-depth-swatch").hidden = !(matches && matches.count);
    if (!range) status.push("Enter a minimum depth of zero or more and a greater maximum depth.");
    else if (matches) {
      var hits = matches.count;
      status.push(hits ? hits.toLocaleString() + (hits === 1 ? " matching cell" : " matching cells") : "No matching cells on this map");
      details.push("Magenta highlights matching seabed cells across the map.");
    } else if (highlightOn) status.push(grid ? "Depth highlighting unavailable." : "Load a seabed grid to see matches.");
    if (range && grid) details.push("Grid spacing ≈ " + Math.round(grid.step * 110570) + " m north–south.");
    if (patchCount) {
      var selected = 0;
      for (var id = 1; id <= patchCount; id++) {
        var included = depthBand.patches[id].selected, button = patchList.children[id - 1];
        if (included) selected++;
        if (button.getAttribute("aria-pressed") !== String(included)) button.setAttribute("aria-pressed", String(included));
      }
      status.push(selected + " of " + patchCount + (patchCount === 1 ? " patch selected" : " patches selected"));
      var selectionHint = widthDraft ? "Close the width editor to select patches." : mode === "zone" ?
        "Select patches on the map." : "Choose Zone to select patches.";
      if (!selected) status.push(selectionHint);
      else details.push(selectionHint);
      details.push("Transits may cross other depths.");
    } else if (range && limitOn && mission && mission.err) {
      status.push(mission.err);
    }
    var tip = details.join(" "), tipText = $("ms-depth-details");
    if (tipText.textContent !== tip) tipText.textContent = tip;
    $("ms-depth-info").hidden = !tip;
    var message = status.join(" · ");
    if ($("ms-depth-status").textContent !== message) $("ms-depth-status").textContent = message;
  }
}
function msSectionControls(batch) {
  var count = batch.plan.sections.length, i = batch.index;
  var scope = i < 0 ? "Whole survey · " + count + " sections" : "Section " + (i + 1) + " of " + count;
  var progress = $("sim-section").textContent;
  var buttons = i < 0
    ? '<button type="button" class="btn" id="ms-inspect-sections" data-section-index="0">Inspect sections</button>'
    : '<button type="button" class="btn" data-section-index="-1">Whole survey</button>' +
      '<button type="button" class="btn" aria-label="Previous section"' + (i === 0 ? ' disabled' : ' data-section-index="' + (i - 1) + '"') + '>Previous</button>' +
      '<button type="button" class="btn" aria-label="Next section"' + (i + 1 === count ? ' disabled' : ' data-section-index="' + (i + 1) + '"') + '>Next</button>';
  return '<div class="ms-parts"><strong id="ms-section-scope" tabindex="-1" data-scope="' + scope + '">' +
    (simRunning && progress ? "Whole survey · " + progress : scope) + '</strong>' +
    '<fieldset id="ms-section-nav" aria-label="Inspect survey sections"' + (simRunning ? ' disabled' : '') + '>' + buttons + '</fieldset>' +
    (i >= 0 ? '<p class="hint">Simulate runs the whole survey.</p>' : '') + '</div>';
}
function msUpdateSectionProgress(index, count) {
  var label = $("sim-section"), text = index >= 0 && count > 1 ? "Section " + (index + 1) + " of " + count : "";
  if (label.textContent !== text) label.textContent = text;
  label.hidden = !text;
  var nav = $("ms-section-nav");
  if (nav) {
    nav.disabled = !!text;
    var scope = $("ms-section-scope"), heading = text ? "Whole survey · " + text : scope.dataset.scope;
    if (scope.textContent !== heading) scope.textContent = heading;
  }
}
function renderMission() {
  cvUi.tabIndex = mode === "zone" && zone.length && !widthDraft ? 0 : -1;
  updateRulerEdges(); renderDepthControls();
  var body = $("ms-body"); body.hidden = !zonePlan(); $("ms-modehint").hidden = zonePlan();
  $("ms-hdg-wrap").hidden = $("ms-hdg").value !== "manual"; $("ms-space-wrap").hidden = $("ms-space").value !== "manual"; $("ms-cross-wrap").hidden = msSel !== "cross";
  $("ms-pattern").value = msSel;
  $("btn-zone-close").hidden = zoneClosed;
  $("ms-zone-help").hidden = !zoneClosed;
  updateZoneHint();
  var res = $("ms-res"), cmp = $("ms-cmp"); res.innerHTML = ""; cmp.innerHTML = "";
  $("ms-summary").hidden = !(zonePlan() && mission);
  var incomplete = !!(zonePlan() && mission && (mission.err || (mission.res && mission.res[msSel].err)));
  $("ms-hint").classList.toggle("ms-attention", incomplete);
  $("btn-sim").disabled = incomplete;
  $("btn-inst").disabled = incomplete;
  var feedback = $("ms-section-feedback"), activeResult = mission && mission.res && mission.res[msSel];
  var hasLimits = $("ms-max-run-length").value !== "" || $("ms-max-run-count").value !== "";
  var feedbackText = "";
  if (zonePlan() && mission && hasLimits && $("ms-limit-error").hidden) {
    if (incomplete) feedbackText = mission.err || activeResult.err;
    else if (activeResult) {
      var sectionCount = activeResult.batch ? activeResult.batch.plan.sections.length : 1;
      feedbackText = sectionCount + (sectionCount === 1 ? " section" : " sections") + " · " + activeResult.runCount + (activeResult.runCount === 1 ? " transect" : " transects");
    }
  }
  if (feedback.textContent !== feedbackText) feedback.textContent = feedbackText;
  feedback.hidden = !feedbackText;
  feedback.classList.toggle("err", incomplete);
  if (!zonePlan() || !mission) { msWarnSync(null); return; }
  if (mission.err) { res.innerHTML = '<div class="ms-warn">' + mission.err + '</div>'; msWarnSync([]); return; }
  var m = mission, s = m.samp, batch = activeResult.batch, preview = batch && batch.preview, R = preview || activeResult, h = "";
  var okPct = s.n ? s.ok / s.n * 100 : 0, hdg = Math.round((m.theta / D2R % 180 + 180) % 180);
  if (batch && !R.err) h += msSectionControls(batch);
  if (R && !R.err) {
    var grossPerRun = R.runCount ? R.gross / R.runCount : 0, netPerRun = R.runCount ? R.covered / R.runCount : 0;
    h += '<div class="tiles">' + tile(preview ? "Section time" : "Total time", msTime(R.tTotal), "at " + m.speed + " m/s") +
      tile("Survey runs", R.runCount, "longest " + msDist(R.longestRun)) +
      tile("Area per run", fmtArea(grossPerRun), "net new " + fmtArea(netPerRun)) +
      tile("Zone coverage", (R.covPct * 100).toFixed(0) + "%", "track " + msDist(R.total)) + '</div>';
  }
  else if (R) h += '<div class="ms-warn">' + R.err + '</div>';
  var z = row("Zone area", fmtArea(m.A)) + (m.band ? row("Selected depth patches", fmtArea(m.targetArea)) : "") + row("Can be surveyed", okPct.toFixed(0) + (m.band ? "% of selected area" : "% of zone"));
  if (m.blocked > 0) z += row("Land / too shallow", fmtArea(m.blocked) + " (avoided)");
  z += row("Seabed depth", s.nsea ? s.dmin.toFixed(0) + " – " + (s.dsum / s.nsea).toFixed(0) + " – " + s.dmax.toFixed(0) + " m" : "—");
  z += row("Mean altitude", s.ok ? (s.altSum / s.ok).toFixed(1) + " m" : "—");
  z += row("Swath width", s.sw.length ? "median " + pct(s.sw, 0.5).toFixed(0) + " m (" + s.sw[0].toFixed(0) + "–" + s.sw[s.sw.length - 1].toFixed(0) + ")" : "—");
  z += row("Line spacing", m.spacing.toFixed(1) + " m" + (m.basis === "manual" ? " (manual)" : " · " + Math.round(m.ov * 100) + "% overlap"));
  var pt = "";
  if (R && !R.err) {
    if (msSel === "cross") pt += row("Sweep directions", R.nMain + " main + " + R.nCross + " cross");
    else if (msSel === "spiral" || msSel === "perim") pt += row(preview ? "Loops visited" : "Pattern loops", R.passes);
    if (msSel === "lawn" || msSel === "cross") pt += row("Heading", hdg + "° / " + ((hdg + 180) % 360) + "°");
    pt += row("Survey lines", msDist(R.lineLen)) + row("Turns and links", msDist(R.linkLen) + " · " + R.corners.toLocaleString("en-US") + " corners");
    if (R.cut) pt += row(msSel === "spiral" ? "Loops cut by obstacles" : msSel === "perim" ? "Outline cut by obstacles" : "Lines cut by obstacles", msSel === "perim" ? "yes" : R.cut.toLocaleString("en-US"));
    pt += row("Track length", msDist(R.total));
    pt += row("Track travel time", msTime(R.tSurvey)) + row("Turn time", msTime(R.tTurn));
    pt += row(preview ? "Section time" : "Total mission time", msTime(R.tTotal), "big");
    pt += row("Avg area per run", fmtArea(grossPerRun)) + row("Net new per run", fmtArea(netPerRun));
    pt += row("Coverage rate", (R.avgSwath * m.speed * 0.0036).toFixed(3) + " km²/h");
    pt += row("Zone coverage", (R.covPct * 100).toFixed(0) + "%", "big") + row("Of surveyable part", (R.covSurv * 100).toFixed(0) + "%");
    pt += row("Overlap / wasted swath", (R.waste * 100).toFixed(0) + "%");
    if (R.note) m.warn = m.warn.filter(function (w) { return w !== R.note; }).concat([R.note]);
  }
  /* compare: one row per pattern, its numbers on a second line that may wrap */
  var c = "";
  Object.keys(PAT).forEach(function (k) {
    var q = m.res[k], nm = PAT[k].replace("Lawnmower + cross-lines", "Lawn + cross").replace(" inward", "").replace(" only", "");
    var description = "Not possible for this zone", coverage = "—";
    if (!q.err) {
      coverage = (q.covPct * 100).toFixed(0) + "%";
      description = q.runCount.toLocaleString("en-US") + " runs · " + msDist(q.total) + " · " + msTime(q.tTotal).replace(/ \d+ s$/, "");
      if (q.batch) description += " · " + q.batch.plan.sections.length + " sections";
    }
    c += '<button type="button" class="ms-pat' + (k === msSel ? " pick" : "") + '" data-p="' + k + '" aria-pressed="' + (k === msSel) + '">' +
      '<span class="mp-top"><span class="mp-name">' + nm + '</span><span class="mp-cov">' + coverage + '</span></span>' +
      '<span class="mp-sub">' + description + '</span></button>';
  });
  h += msSection("cmp", "Compare patterns", c);
  h += msSection("zone", "Zone", z);
  if (pt) h += msSection("pat", PAT[msSel] + " details", pt);
  res.innerHTML = h;
  res.querySelectorAll("[data-section-index]").forEach(function (button) {
    button.addEventListener("click", function () {
      msSelectMissionPart(Number(button.dataset.sectionIndex));
      $("ms-section-scope").focus({ preventScroll: true });
    });
  });
  var warns = m.warn.slice();
  if (okPct < 50) warns.push("Over half of the zone is land, shallower than the vehicle depth, or beyond sonar range. Check the Depth setting.");
  else if (activeResult && !activeResult.err && activeResult.covSurv < 0.9 && (msSel === "lawn" || msSel === "cross")) warns.push("Gaps remain where the seabed is shallow and the swath narrows. Try Narrow swath (P10) or lower the overlap target to raise coverage.");
  msWarnSync(warns);
  Array.prototype.forEach.call(res.querySelectorAll(".ms-pat"), function (b) { b.addEventListener("click", function () { msSel = b.getAttribute("data-p"); missionApply(); }); });
  Array.prototype.forEach.call(res.querySelectorAll("details.ms-sec"), function (d) { d.addEventListener("toggle", function () { msOpen[d.getAttribute("data-sec")] = d.open; msFade(); }); });
  msFade();
}
/* Mission warnings show as notifications. The mission is recomputed on every
   change, so each warning is keyed by its wording with the numbers taken out:
   it updates in place as you drag a corner, goes when it no longer applies,
   and stays closed once you close it, until the zone is cleared. */
function msWarnSync(list) {
  if (list === null) { mbesNotifyDrop("ms:", true); mbesNotifyForget("ms:"); return; }
  var keep = {};
  list.forEach(function (w) { var k = "ms:" + w.replace(/\d[\d.,]*/g, "#").slice(0, 90); keep[k] = 1; mbesNotify(w, { kind: "warn", key: k, ms: 0, scope: "dash" }); });
  Object.keys(_nt.byKey).forEach(function (k) { if (k.indexOf("ms:") === 0 && !keep[k]) mbesNotifyDrop(k); });
}
/* a soft fade at the bottom while there is more to scroll */
function msFade() {
  var b = $("ms-sbody"); if (!b) return;
  requestAnimationFrame(function () { b.classList.toggle("more", b.scrollHeight - b.scrollTop - b.clientHeight > 4); });
}
function msDebounce() { clearTimeout(msTimer); msTimer = setTimeout(function () { if (zonePlan() && zoneClosed) missionRegen(); else renderMission(); }, 250); }
$("ms-sbody").addEventListener("scroll", msFade);
$("btn-mode-view").addEventListener("click", function () { setMode("view"); });
$("btn-mode-wp").addEventListener("click", function () { setMode("wp"); });
$("btn-mode-zone").addEventListener("click", function () { setMode("zone"); });
$("btn-zone-close").addEventListener("click", closeZone);
/* Collapse / expand any .card that has a .card-head.
   Bound on document in the CAPTURE phase so it fires before anything else
   on the way down — a drag handler or a stopPropagation() further in cannot
   swallow it, which is what made the old Mission summary button inert. */
document.addEventListener("click", function (e) {
  var btn = e.target.closest && e.target.closest(".card-min");
  if (!btn) return;
  var card = btn.closest(".card");
  if (!card) return;
  e.preventDefault();
  e.stopPropagation();
  var collapsed = card.classList.toggle("collapsed");
  btn.textContent = collapsed ? "+" : "\u2212";
  btn.title = collapsed ? "Expand" : "Collapse";
  btn.setAttribute("aria-expanded", String(!collapsed));
  /* Canvases inside have no size while collapsed, so redraw on expand. */
  if (!collapsed) requestAnimationFrame(function () { refreshPanels(); });
}, true);
$("btn-zone-clear").addEventListener("click", function () { stopSim(); zone = []; zoneClosed = false; mission = null; waypoints = []; buildRoute(); renderMission(); requestUi(); });
$("ms-pattern").addEventListener("change", function () { msSel = this.value; if (mission && mission.res) missionApply(); else renderMission(); });
["ms-hdg", "ms-space"].forEach(function (id) { $(id).addEventListener("change", msDebounce); });
["ms-hdg-deg", "ms-space-m", "ms-overlap", "ms-turn", "ms-cross"].forEach(function (id) { $(id).addEventListener("input", msDebounce); });
["ms-max-run-length", "ms-max-run-count"].forEach(function (id) {
  $(id).addEventListener("input", function () {
    var limits = msRunLimits();
    if (zoneClosed) msStale = true;
    if (limits.error && zonePlan() && zoneClosed) missionRegen();
    else msDebounce();
  });
  $(id).addEventListener("change", function () {
    if (msStale && zonePlan() && zoneClosed) missionRegen();
  });
});

window.__mbes = { get mission() { return mission; }, get zone() { return zone; }, inPoly: inPoly };
/* ---------- Simulation ---------- */
function stopSim() { var was = simRunning; simRunning = false; if (animId) cancelAnimationFrame(animId); animId = 0; setSimBtn(false); if (was) simProgEnd(route && curS >= route.total); }

/* ── Simulation progress ───────────────────────────────────────
   Three quiet signs while a simulation runs, nothing else on the map:
   a thin bar along the top edge of the map, a chip under the Map layers
   toolbar (% and real time left; hover or tap for distance, mission time
   and Finish now), and the Simulate button itself filling up. Redrawn
   about 8 times a second. */
var simProg = null;
function simProgStart() {
  mbesNotifyDrop("sim");
  $("sim-edge").hidden = false; $("sim-chip").hidden = false; $("sim-chip").classList.remove("open");
  $("btn-sim").classList.add("running");
  simProg = { last: 0, elapsed: 0 };
  simProgUpdate(true);
}
function simProgUpdate(force, currentPosition) {
  if (!simProg || !route) return;
  if (route.sectionCount > 1) {
    var section = (currentPosition || posAt(curS)).section;
    if (simProg.section !== section) {
      simProg.section = section;
      msUpdateSectionProgress(section, route.sectionCount);
    }
  }
  var now = performance.now(); if (!force && now - simProg.last < 120) return; simProg.last = now;
  var v = vehicleSpeed(), mult = simMult(), duration = route.duration || route.total / v;
  var elapsed = route.duration ? simProg.elapsed : curS / v;
  var f = elapsed / duration, pct = Math.floor(f * 100) + "%";
  var left = (duration - elapsed) / mult, leftTxt = left < 1 ? "finishing" : fmtTime(left) + " left";
  $("sim-edge").firstElementChild.style.width = (f * 100).toFixed(2) + "%";
  var chip = $("sim-chip");
  chip.querySelector(".sc-pct").textContent = pct;
  chip.querySelector(".sc-left").textContent = leftTxt;
  chip.querySelector(".sc-dist").textContent = fmtDist(curS) + " of " + fmtDist(route.total);
  chip.querySelector(".sc-time").textContent = "Mission time " + msTime(elapsed) + " of " + msTime(duration) + " \u00b7 " + mult + "\u00d7";
  var b = $("btn-sim"); b.style.setProperty("--p", f.toFixed(4)); $("sim-pct").textContent = pct;
  b.title = "Stop \u00b7 " + fmtDist(curS) + " of " + fmtDist(route.total) + " \u00b7 " + leftTxt;
}
function simProgEnd(done) {
  if (!simProg) return; simProg = null;
  msUpdateSectionProgress(-1, 0);
  $("sim-edge").hidden = true; $("sim-chip").hidden = true; $("sim-chip").classList.remove("open");
  var b = $("btn-sim"); b.classList.remove("running"); b.style.removeProperty("--p"); b.title = ""; $("sim-pct").textContent = "";
  if (done) mbesNotify("Simulation complete \u2713 " + fmtDist(route.total) + " \u00b7 mission time " + msTime(route.duration || route.total / vehicleSpeed()), { kind: "ok", key: "sim", ms: 6000, scope: "dash" });
  else mbesNotify("Simulation stopped at " + Math.floor(route && route.total ? curS / route.total * 100 : 0) + "%. Press Simulate to start again.", { kind: "info", key: "sim", ms: 4000, scope: "dash" });
}
$("sim-chip-stop").addEventListener("click", function (e) { e.stopPropagation(); stopSim(); });
$("sim-chip-finish").addEventListener("click", function (e) { e.stopPropagation(); instant(); });
/* Details (.sc-more) show on mouse hover / keyboard focus via CSS. Touch has no hover,
   so a tap on the chip toggles them; a tap elsewhere closes them. */
var simChipPtr = "";
$("sim-chip").addEventListener("pointerdown", function (e) { simChipPtr = e.pointerType; });
$("sim-chip").addEventListener("click", function () {
  if (simChipPtr === "touch") this.classList.toggle("open");
  simChipPtr = "";
});
document.addEventListener("pointerdown", function (e) {
  var chip = $("sim-chip");
  if (chip.classList.contains("open") && !chip.contains(e.target)) chip.classList.remove("open");
}, true);
/* Why there is no route to run, in words that fit what is on the map:
   zone corners not closed yet, a zone with no surveyable part, View clicks
   (they only read the map), one waypoint, or waypoints all on one spot. */
function noRouteMsg() {
  var tc = noHover() ? "tap" : "click";
  if (!waypoints.length && zone.length && !zoneClosed) {
    var how = zone.length >= 3 ? "Close the zone first (" + tc + " the first corner or press Close zone)." : "Place at least 3 zone corners, then close the zone.";
    return (mode === "zone" ? "" : "Choose <b>Zone</b>. ") + how;
  }
  if (!waypoints.length && zoneClosed && mission) {
    if (mission.err) return mission.err;
    var r = mission.res && mission.res[msSel]; if (r && r.err) return r.err + " Try another pattern.";
  }
  if (!waypoints.length) return "No route yet. Choose <b>Route</b> and " + tc + " the sea to add waypoints.";
  if (waypoints.length === 1) return "Add at least one more waypoint" + (mode === "wp" ? "." : ": choose <b>Route</b> and " + tc + " the sea.");
  return "The waypoints are all on the same spot. Add one further away.";
}
function startSim() {
  if (msStale && zonePlan() && zoneClosed) missionRegen();
  if (!route) { flash(noRouteMsg()); return; }
  stopSim(); clearSectionPreview(); nDone = 0; curS = 0; simRunning = true; setSimBtn(true); simProgStart();
  if (!v3.closed) open3d(true);
  var last = null;
  function step(ts) {
    if (!simRunning) return;
    if (last === null) last = ts;
    var dt = Math.min((ts - last) / 1000, 0.1); last = ts;
    var advance = dt * simMult();
    if (route.duration) {
      simProg.elapsed = Math.min(route.duration, simProg.elapsed + advance);
      curS = msPlaybackDistance(route.segs, simProg.elapsed);
    } else curS = Math.min(route.total, curS + vehicleSpeed() * advance);
    while (nDone < route.n && route.samples[nDone].s1 <= curS) nDone++;
    var p = posAt(curS); readoutAt(p.lon, p.lat, "vehicle"); refreshPanels(); queueLayers(COVERAGE_LAYER | UI_LAYER); simProgUpdate(false, p);
    if (curS >= route.total) { simProgUpdate(true); stopSim(); return; }
    animId = requestAnimationFrame(step);
  }
  animId = requestAnimationFrame(step);
}
function instant() {
  if (msStale && zonePlan() && zoneClosed) missionRegen();
  if (!route) { flash(noRouteMsg()); return; }
  clearSectionPreview(); nDone = route.n; curS = route.total; stopSim(); readoutMode = "vehicle";
  if (!v3.closed) open3d(true);
  refreshAll();
}

/* ---------- Map interaction ---------- */
/* Mouse/pen: drag pans, click adds a point, wheel zooms (unchanged).
   Touch: one finger pans/taps the same way; two fingers pinch-zoom about
   their midpoint and pan with it. A second finger cancels any one-finger
   drag or tap in progress, so a pinch never drops a stray point. */
var drag = null, touchPts = {}, pinch = null, touchUi = false;
function capture(e) { try { cvUi.setPointerCapture(e.pointerId); } catch (err) { /* synthetic or already-gone pointer */ } }
function localXY(e) { var r = cvUi.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function zoomAt(sx, sy, f) {
  var before = fromScr(sx, sy); view.z = clamp(view.z * f, zFit, MAX_ZOOM);
  view.cx = before[0] - (sx - cssW / 2) / view.z; view.cy = before[1] - (sy - cssH / 2) / view.z; touched = true; clampView(); requestDraw();
}
function touchIds() { return Object.keys(touchPts); }
function pinchGeom() { var ids = touchIds(), a = touchPts[ids[0]], b = touchPts[ids[1]]; return { d: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])), mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2 }; }
function pinchStart() {
  cancelWidthDrag();
  var g = pinchGeom(); pinch = { d: g.d, z: view.z, anchor: fromScr(g.mx, g.my) };
  drag = null; lastEdgeTap = null; cvUi.classList.add("dragging");
  if (zoneDrag >= 0 && !movedCorner) zoneDrag = -1;
  if (zoneDrag >= 0 || zoneEdgeDrag) finishZoneEdit();
  selectedCorner = null; requestUi();
}
function pinchMove() {
  var g = pinchGeom(); view.z = clamp(pinch.z * g.d / pinch.d, zFit, MAX_ZOOM);
  /* keep the map point that was under the fingers' midpoint under it */
  view.cx = pinch.anchor[0] - (g.mx - cssW / 2) / view.z; view.cy = pinch.anchor[1] - (g.my - cssH / 2) / view.z;
  touched = true; clampView(); requestDraw();
}
function touchUp(e) {
  if (e.pointerType !== "touch" || !touchPts[e.pointerId]) return false;
  delete touchPts[e.pointerId];
  if (!pinch) return false;
  var ids = touchIds();
  if (ids.length >= 2) { pinchStart(); return true; }
  pinch = null;
  /* the finger left on the glass carries on panning, never taps */
  if (ids.length === 1) { var p = touchPts[ids[0]]; drag = { x: p[2], y: p[3], cx: view.cx, cy: view.cy, moved: true }; }
  else cvUi.classList.remove("dragging");
  return true;
}
/* the tap/click action at canvas point xy: a waypoint, or a zone corner */
function tapAt(xy) {
  var m = fromScr(xy[0], xy[1]);
  if (mode === "view") { viewAt(m); return; }
  if (simRunning) { flash("Stop the simulation to edit waypoints."); return; }
  if (m[0] < 0 || m[1] < 0 || m[0] > MW || m[1] > MH) { flash("That point is outside the grid."); return; }
  if (mode === "zone") {
    if (widthDraft) { widthMapTap(xy); return; }
    var hit = zoneHit(xy);
    if (hit >= 0 && !(hit === 0 && !zoneClosed && zone.length >= 3) && !(depthBand && depthPatchBadgeAt(xy, depthBand))) {
      selectedCorner = zone[hit]; requestUi(); return;
    }
    var clearedCorner = selectedCornerIndex() >= 0;
    selectedCorner = null;
    if (zoneClosed) {
      var patch = depthPatchAtScreen(xy);
      if (patch) toggleDepthPatch(patch);
      else if (clearedCorner) requestUi();
      else flash("The zone is closed. Drag an edge to resize it, or press Clear zone.");
      return;
    }
    if (zone.length >= 3) { var q0 = toScr(zone[0].mx, zone[0].my); if (Math.hypot(q0[0] - xy[0], q0[1] - xy[1]) < (touchUi ? 22 : 14)) { closeZone(); return; } }
    var gz = unmp(m[0], m[1]); zone.push({ lon: gz[0], lat: gz[1], mx: m[0], my: m[1] }); renderMission(); requestUi(); return;
  }
  var g = unmp(m[0], m[1]);
  if (elevAt(g[0], g[1]) > 0) { flash("That point is on land. Pick a sea point."); return; }
  /* the waypoints are the closed zone's pattern: a Route click starts a new
     route, and the zone plan goes (Route and Zone share one set of waypoints) */
  if (zoneClosed) {
    zone = []; zoneClosed = false; mission = null; msStale = false; waypoints = []; renderMission();
    mbesNotify("New route started. The survey zone was cleared.", { kind: "info", key: "flash", ms: 4000, scope: "dash" });
  }
  waypoints.push({ lon: g[0], lat: g[1], mx: m[0], my: m[1] }); buildRoute();
}
/* View: read the spot at map point m (Readout card, stats bar, Side views)
   and mark it with a ring until the next click or a pan. Nothing is added. */
function viewAt(m) {
  var g = unmp(m[0], m[1]);
  if (m[0] < 0 || m[1] < 0 || m[0] > MW || m[1] > MH) { viewPin = null; requestUi(); readoutOutside(g[0], g[1], !simRunning); return; }
  viewPin = { lon: g[0], lat: g[1], mx: m[0], my: m[1] }; hover = { lon: g[0], lat: g[1] }; hoverBy = "cursor";
  if (simRunning) updateReadCard(g[0], g[1], "pin"); else readoutAt(g[0], g[1], "pin");
  requestUi();
  if (!waypoints.length && !zone.length) {
    mbesNotify("View only reads the map, nothing is added. To add waypoints, choose <b>Route</b>.", { kind: "info", key: "viewhint", ms: 5000, html: true, scope: "dash" });
  }
}
/* Touch browsers differ on whether two taps produce a native dblclick. */
function recordEdgeTap(e, edge) {
  if (e.pointerType !== "touch") return;
  var xy = localXY(e), previous = lastEdgeTap;
  if (previous && previous.edge === edge && e.timeStamp - previous.time <= 450 &&
      Math.hypot(xy[0] - previous.xy[0], xy[1] - previous.xy[1]) <= 20) {
    selectRulerEdge(edge);
  } else lastEdgeTap = { edge: edge, xy: xy, time: e.timeStamp };
}
cvUi.addEventListener("dblclick", function (e) {
  if (e.button !== 0 || !grid || mode !== "zone" || simRunning || widthDraft) return;
  var xy = localXY(e), edge = zoneEdgeAt(xy);
  if (edge < 0 || zoneHit(xy) >= 0 || (depthBand && depthPatchBadgeAt(xy, depthBand))) return;
  e.preventDefault();
  selectRulerEdge(edge);
});
cvUi.addEventListener("pointerdown", function (e) {
  if (e.button !== 0 || !grid) return;
  var wasTouch = touchUi; touchUi = e.pointerType === "touch"; if (wasTouch !== touchUi) { if (zone.length) requestUi(); syncTouchWording(); }
  capture(e);
  if (touchUi) {
    if (e.isPrimary) { touchPts = {}; pinch = null; }   /* a new gesture: drop any lost fingers */
    var xy0 = localXY(e); touchPts[e.pointerId] = [xy0[0], xy0[1], e.clientX, e.clientY];
    if (touchIds().length >= 2) { if (!pinch) pinchStart(); return; }
  }
  var edge = -1;
  if (widthDraft && !simRunning && startWidthDrag(localXY(e))) return;
  if (mode === "zone" && !simRunning && !widthDraft) {
    var xy = localXY(e);
    var wasSelected = selectedCornerIndex() >= 0;
    selectedCorner = null;
    if (wasSelected) requestUi();
    // The visible patch badge is above the zone handles, including at low zoom.
    if (!depthBand || !depthPatchBadgeAt(xy, depthBand)) {
      var zi = zoneHit(xy);
      if (zi >= 0 && !(zi === 0 && !zoneClosed && zone.length >= 3)) {
        lastEdgeTap = null; zoneDrag = zi; selectedCorner = zone[zi]; cornerPress = xy; movedCorner = false;
        requestUi(); return;
      }
      if (zi < 0) edge = zoneEdgeAt(xy);
      if (zoneClosed && edge >= 0) { startZoneEdge(edge, xy); return; }
    }
  }
  if (edge < 0) lastEdgeTap = null;
  drag = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy, moved: false, edge: edge, clearedCorner: wasSelected };
});
cvUi.addEventListener("pointermove", function (e) {
  if (!grid) return;
  if (e.pointerType === "touch" && touchPts[e.pointerId]) {
    var txy = localXY(e); touchPts[e.pointerId] = [txy[0], txy[1], e.clientX, e.clientY];
    if (pinch) { if (touchIds().length >= 2) pinchMove(); return; }
  }
  if (widthDraft && widthDraft.drag) { moveWidthDrag(localXY(e)); return; }
  if (zoneEdgeDrag) { moveZoneEdge(localXY(e)); return; }
  if (zoneDrag >= 0) {
    var zxy = localXY(e);
    if (!movedCorner && Math.hypot(zxy[0] - cornerPress[0], zxy[1] - cornerPress[1]) < 4) return;
    var zm = fromScr(zxy[0], zxy[1]);
    zm[0] = clamp(zm[0], 0, MW); zm[1] = clamp(zm[1], 0, MH);
    var zg = unmp(zm[0], zm[1]), zz = zone[zoneDrag];
    zz.mx = zm[0]; zz.my = zm[1]; zz.lon = zg[0]; zz.lat = zg[1];
    movedCorner = true; requestUi(); return;
  }
  if (drag) {
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 4) { drag.moved = true; cvUi.classList.add("dragging"); if (viewPin) { viewPin = null; requestUi(); } }
    if (drag.moved) { view.cx = drag.cx - dx / view.z; view.cy = drag.cy - dy / view.z; touched = true; clampView(); requestDraw(); }
    return;
  }
  var xy = localXY(e), m = fromScr(xy[0], xy[1]), g = unmp(m[0], m[1]);
  hover = (m[0] < 0 || m[1] < 0 || m[0] > MW || m[1] > MH) ? null : { lon: g[0], lat: g[1] };
  requestUi();
  /* off the grid there is no data: elevAt would clamp to the nearest edge cell */
  if (!hover) { readoutOutside(g[0], g[1], !simRunning); return; }
  hoverBy = "cursor";
  if (simRunning) { updateReadCard(g[0], g[1], "pointer"); return; }
  readoutAt(g[0], g[1], "cursor");
});
/* a finger lifting also fires pointerleave: keep a crosshair spot then */
cvUi.addEventListener("pointerleave", function () { hover = null; if (lastRead && lastRead.mode === "cursor") lastRead = null; requestUi(); });
cvUi.classList.toggle("mode-view", mode === "view");
cvUi.addEventListener("pointerup", function (e) {
  if (touchUp(e)) return;
  if (widthDraft && widthDraft.drag) { widthDraft.drag = null; return; }
  if (zoneEdgeDrag && !zoneEdgeDrag.moved) {
    recordEdgeTap(e, zoneEdgeDrag.edge);
    zoneEdgeDrag = null; requestUi(); return;
  }
  if (zoneDrag >= 0 && !movedCorner) { zoneDrag = -1; requestUi(); return; }
  if (zoneDrag >= 0 || zoneEdgeDrag) { lastEdgeTap = null; finishZoneEdit(); return; }
  var d = drag; drag = null; cvUi.classList.remove("dragging");
  if (!d || d.moved) { lastEdgeTap = null; return; }
  if (d.edge >= 0) { recordEdgeTap(e, d.edge); return; }
  var xy = localXY(e);
  if (!(d.clearedCorner && zoneClosed && !depthPatchAtScreen(xy))) tapAt(xy);
});
cvUi.addEventListener("keydown", function (e) {
  if (mode !== "zone" || widthDraft || simRunning || !zone.length) return;
  var i = selectedCornerIndex();
  if (e.key === "Escape") selectedCorner = null;
  else if (e.key === "ArrowRight") selectedCorner = zone[(i + 1) % zone.length];
  else if (e.key === "ArrowLeft") selectedCorner = zone[(i < 0 ? zone.length - 1 : i - 1 + zone.length) % zone.length];
  else return;
  e.preventDefault(); requestUi();
});
cvUi.addEventListener("pointercancel", function (e) {
  selectedCorner = null; requestUi();
  cancelWidthDrag();
  lastEdgeTap = null;
  touchUp(e);
  if (zoneEdgeDrag) zone = zoneEdgeDrag.original;
  if (zoneEdgeDrag || zoneDrag >= 0) finishZoneEdit();
  if (!pinch) { drag = null; cvUi.classList.remove("dragging"); }
});
cvUi.addEventListener("wheel", function (e) { e.preventDefault(); if (!grid) return; var xy = localXY(e); zoomAt(xy[0], xy[1], Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016))); }, { passive: false });

var profDown = false;
function profPick(e) {
  if (!route || simRunning) return;
  var r = svProf.getBoundingClientRect(); curS = clamp((e.clientX - r.left - PML) / (r.width - PML - PMR), 0, 1) * route.total;
  readoutMode = "vehicle"; refreshPanels(); queueLayers(UI_LAYER); var p = posAt(curS); readoutAt(p.lon, p.lat, "vehicle");
}
svProf.addEventListener("pointerdown", function (e) { profDown = true; svProf.setPointerCapture(e.pointerId); profPick(e); });
svProf.addEventListener("pointermove", function (e) { if (profDown) profPick(e); });
svProf.addEventListener("pointerup", function () { profDown = false; });
svProf.addEventListener("pointercancel", function () { profDown = false; });

/* ---------- Legend, tables, controls ---------- */
/* Legend strip on the map: a segmented depth bar with its band edges below,
   or colour chips for the measured-vs-predicted layer. Land is a chip in both. */
function buildLegend() {
  var t = th(), h = "";
  var lo = LAND[t], hi = t === "dark" ? [86, 94, 98] : [188, 182, 168];
  var land = '<span class="ls-chip"><i style="background:linear-gradient(90deg,rgb(' + lo.join(",") + '),rgb(' + hi.join(",") + '))"></i>Land</span>';
  if (layer === "depth") {
    h += '<span class="ls-label">Depth</span><div class="ls-depth"><div class="dbar">';
    SEA[t].forEach(function (c, i) { h += '<i style="background:' + c + '" title="' + BAND_LABELS[i] + '"></i>'; });
    h += '</div><div class="dticks">';
    ["0", "10", "20", "50", "100", "200", "500", "1k", "2k", "m"].forEach(function (k, i) { h += '<span style="left:' + (i / 9 * 100).toFixed(2) + '%">' + k + "</span>"; });
    h += '</div></div>' + land;
  } else {
    var P = PAL_SRC[t];
    h += '<span class="ls-label">Source</span>';
    h += '<span class="ls-chip" title="Soundings, optical"><i style="background:' + P.measured + '"></i>Measured</span>';
    h += '<span class="ls-chip"><i style="background:' + P.multi + '"></i>Combined</span>';
    h += '<span class="ls-chip" title="Predicted from satellite gravity"><i style="background:' + P.predicted + '"></i>Predicted</span>';
    h += '<span class="ls-chip"><i style="background:' + P.land + '"></i>Land</span>';
  }
  $("lg-base").innerHTML = h;
}
function fmt(v) { return v >= 10 ? String(Math.round(v)) : v.toFixed(1); }
function buildTables() {
  var S = stats, nm = region.name || "this region";
  $("dr-title").textContent = nm + " · data & notes";
  function cell(st) { return st ? '<td><span class="v">' + fmt(st.med) + '</span><span class="r">' + fmt(st.lo) + '–' + fmt(st.hi) + '</span></td>' : '<td class="na"><span class="v">–</span></td>'; }
  var h = '<thead><tr><th>Latitude band</th>' + S.levels.map(function (k) { return '<th>' + k + ' m</th>'; }).join("") + '</tr></thead><tbody>';
  S.bands.forEach(function (b) { h += '<tr><td class="rowname">' + b.name + '</td>' + S.levels.map(function (k) { return cell(b.km_to[k]); }).join("") + '</tr>'; });
  $("tbl-km").innerHTML = h + '</tbody>';
  h = '<thead><tr><th>Latitude band</th>' + S.dists.map(function (k) { return '<th>' + k + ' km</th>'; }).join("") + '</tr></thead><tbody>';
  S.bands.forEach(function (b) { h += '<tr><td class="rowname">' + b.name + '</td>' + S.dists.map(function (k) { var st = b.depth_at[k]; return st ? '<td><span class="v">' + Math.round(st.med) + '</span><span class="r">' + Math.round(st.lo) + '–' + Math.round(st.hi) + '</span></td>' : '<td class="na"><span class="v">–</span></td>'; }).join("") + '</tr>'; });
  $("tbl-depth").innerHTML = h + '</tbody>';
  if (hasT) {
    $("tid-intro").innerHTML = "Share of seabed cells in each depth zone that come from direct measurements. Overall, <b>" + S.pctMeasured.toFixed(1) + "%</b> of this sea area is measured, <b>" + S.pctMulti.toFixed(1) + "%</b> comes from combined or chart-derived sources and <b>" + S.pctPredicted.toFixed(1) + "%</b> is predicted (mostly from satellite gravity).";
    h = '<thead><tr><th>Depth zone</th><th>Sea cells</th><th>Measured</th><th>Combined</th><th>Predicted</th></tr></thead><tbody>';
    S.zones.forEach(function (z) {
      if (!z.cells) { h += '<tr><td class="rowname">' + z.name + '</td><td class="na"><span class="v">–</span></td><td class="na"><span class="v">–</span></td><td class="na"><span class="v">–</span></td><td class="na"><span class="v">–</span></td></tr>'; return; }
      h += '<tr><td class="rowname">' + z.name + '</td><td><span class="v">' + z.cells.toLocaleString() + '</span></td><td class="pct" style="--p:' + z.measured + '"><span class="v">' + Math.round(z.measured) + '%</span></td><td><span class="v">' + Math.round(z.multi) + '%</span></td><td><span class="v">' + Math.round(z.predicted) + '%</span></td></tr>';
    });
    $("tbl-tid").innerHTML = h + '</tbody>';
    $("tid-foot").innerHTML = S.measuredCells ? "Measured depths are shallow: half of them are shallower than <b>" + Math.round(S.p50) + " m</b> and 95% shallower than <b>" + Math.round(S.p95) + " m</b>." : "There are no directly measured cells in this region.";
    h = '<thead><tr><th>Code</th><th>Source</th><th>Sea cells</th><th>Share of sea</th></tr></thead><tbody>';
    S.codes.forEach(function (c) { h += '<tr><td class="rowname">' + c.code + '</td><td style="text-align:left">' + c.name + '</td><td><span class="v">' + c.cells.toLocaleString() + '</span></td><td><span class="v">' + c.pct.toFixed(1) + '%</span></td></tr>'; });
    $("tbl-codes").innerHTML = h + '</tbody>';
  } else {
    $("tid-intro").textContent = "No TID (source) file was loaded, so the measured-versus-predicted layer and these tables are not available. Load the TID grid from the same GEBCO download to enable them.";
    $("tbl-tid").innerHTML = ""; $("tid-foot").textContent = ""; $("tbl-codes").innerHTML = "";
  }
  var asec = grid.step * 3600, bb = GEO.latBot.toFixed(2) + "–" + GEO.latTop.toFixed(2) + "°N, " + GEO.lonL.toFixed(2) + "–" + GEO.lonR.toFixed(2) + "°E";
  $("src-text").textContent = "Files: " + region.files + ". Grid " + grid.cols + " × " + grid.rows + " cells, " + asec.toFixed(1) + " arc-second spacing (about " + Math.round(grid.step * 110570) + " m), covering " + bb + ". The map, depth lookups and the 3D view all read this grid at full resolution. Contours are traced from it in your browser. Distance from the coast is the straight-line distance to the 0 m contour (good to about one cell); creeks and inlets count as coast, and it is not sailing distance.";
}
function setLayer(l) {
  layer = l; $("btn-depth").setAttribute("aria-pressed", l === "depth"); $("btn-source").setAttribute("aria-pressed", l === "source");
  buildBase(); buildLegend(); requestDraw();
}
function setHeat(m) {
  heatMode = m; $("btn-heat-depth").setAttribute("aria-pressed", m === "depth"); $("btn-heat-alt").setAttribute("aria-pressed", m === "alt");
  recolor(); drawProfile(); queueLayers(COVERAGE_LAYER); request3d();
}
$("btn-sim").addEventListener("click", function () { if (simRunning) stopSim(); else startSim(); });
$("btn-inst").addEventListener("click", instant);
$("btn-undo").addEventListener("click", function () {
  if (simRunning) stopSim();
  if (widthDraft) {
    if (widthDraft.closed) startWidthPick();
    else { widthDraft.points.pop(); refreshWidthPreview(); }
    return;
  }
  if (zonePlan() && zone.length) {
    appliedWidthPlans.delete(zone); zone.pop();
    zoneClosed = false; mission = null; waypoints = []; buildRoute(); renderMission(); requestUi(); return;
  }
  if (waypoints.length) { if (zoneClosed) msStale = true; waypoints.pop(); buildRoute(); }
});
/* Clear removes the whole plan, route and survey zone, in any mode, and
   puts the map back in View, so a stray click adds nothing */
$("btn-clear").addEventListener("click", function () { stopSim(); waypoints = []; viewPin = null; zone = []; zoneClosed = false; mission = null; msStale = false; zoneDrag = -1; planMode = "wp"; buildRoute(); setMode("view"); });
$("btn-zin").addEventListener("click", function () { zoomAt(cssW / 2, cssH / 2, 1.6); });
$("btn-zout").addEventListener("click", function () { zoomAt(cssW / 2, cssH / 2, 1 / 1.6); });
/* Fit: from the filled view go to the whole region, and back again. After
   you pan or zoom, Fit returns to the filled view first. */
$("btn-fit").addEventListener("click", function () {
  var next = touched || viewMode === "whole" ? "fill" : "whole";
  touched = false; fitView(next); requestDraw();
});
$("btn-depth").addEventListener("click", function () { setLayer("depth"); });
$("btn-source").addEventListener("click", function () { setLayer("source"); });
$("btn-heat-depth").addEventListener("click", function () { setHeat("depth"); });
$("btn-heat-alt").addEventListener("click", function () { setHeat("alt"); });
$("chk-contours").addEventListener("change", function (e) { showContours = e.target.checked; queueLayers(BASE_LAYER | UI_LAYER); });
$("chk-labels").addEventListener("change", function (e) { showLabels = e.target.checked; queueLayers(UI_LAYER); });
$("btn-heatlegend").addEventListener("click", function () {
  var on = $("legend-dock").classList.toggle("heat-on"); this.setAttribute("aria-pressed", on);
  this.setAttribute("aria-label", on ? "Hide the route heat legend" : "Show the route heat legend");
});
$("btn-data").addEventListener("click", function () { $("drawer").hidden = false; });
$("btn-dr-close").addEventListener("click", function () { $("drawer").hidden = true; });
$("drawer").addEventListener("pointerdown", function (e) { if (e.target === $("drawer")) $("drawer").hidden = true; });
document.addEventListener("keydown", function (e) { if (e.key === "Escape") $("drawer").hidden = true; });
$("btn-3d").addEventListener("click", function () { v3.closed = !$("v3d").hidden; open3d($("v3d").hidden); });
$("btn-3d-close").addEventListener("click", function () { v3.closed = true; open3d(false); });
$("btn-3d-big").addEventListener("click", function () { if (v3dMove) v3dMove.reset(); var b = $("v3d").classList.toggle("big"); $("btn-3d-big").title = b ? "Shrink the 3D panel" : "Make the 3D panel fill the map area"; placeLegend(); request3d(); });
$("btn-3d-follow").addEventListener("click", function () { set3dMode("follow"); });
$("btn-3d-whole").addEventListener("click", function () { set3dMode("whole"); });
$("inp-span").addEventListener("input", request3d);
$("inp-ve").addEventListener("input", request3d);
var depthPaintPending = false;
function onParams(event) {
  if (event.target.id === "inp-depth") depthPaintPending = true;
  clearTimeout(paramTimer);
  paramTimer = setTimeout(function () {
    stopSim();
    if (depthPaintPending) { depthPaintPending = false; buildBase(); queueLayers(BASE_LAYER); }
    if (zonePlan() && zoneClosed) missionRegen(); else { if (zoneClosed) msStale = true; buildRoute(); }
  }, 150);
}
$("inp-depth").addEventListener("input", onParams);
$("inp-speed").addEventListener("input", onParams);
$("inp-stripx").addEventListener("input", function () { queueLayers(COVERAGE_LAYER); });
function onTheme() { mapTok = null; buildBase(); buildLegend(); requestDraw(); if (grid) rereadPoint(); }
if (window.matchMedia) { var mq = window.matchMedia("(prefers-color-scheme: dark)"); if (mq.addEventListener) mq.addEventListener("change", onTheme); }
new MutationObserver(onTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

/* ---------- NetCDF reading ---------- */
/* Classic NetCDF (CDF1/CDF2) is a plain header followed by big-endian arrays, so it is parsed here directly.
   NetCDF4/HDF5 files are read with the h5wasm library, loaded from a CDN only when such a file is used. */
function ncParse(buf) {
  var dv = new DataView(buf), u8 = new Uint8Array(buf), p = 4, i;
  if (u8[0] !== 67 || u8[1] !== 68 || u8[2] !== 70) throw new Error("not classic NetCDF");
  var ver = u8[3];
  function i32() { var v = dv.getInt32(p); p += 4; return v; }
  function str() { var n = i32(), s = ""; for (var k = 0; k < n; k++) s += String.fromCharCode(u8[p + k]); p += (n + 3) & ~3; return s; }
  var TS = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 4, 6: 8 };
  function vals(t, n) {
    var out;
    if (t === 2) { out = ""; for (var k = 0; k < n; k++) out += String.fromCharCode(u8[p + k]); }
    else { out = []; for (var k2 = 0; k2 < n; k2++) { var o = p + k2 * TS[t]; out.push(t === 1 ? dv.getInt8(o) : t === 3 ? dv.getInt16(o) : t === 4 ? dv.getInt32(o) : t === 5 ? dv.getFloat32(o) : dv.getFloat64(o)); } }
    p += (TS[t] * n + 3) & ~3; return out;
  }
  function attList() { var a = {}; i32(); var n = i32(); for (var k = 0; k < n; k++) { var nm = str(), t = i32(), c = i32(); a[nm] = vals(t, c); } return a; }
  var numrecs = i32(), dims = [], vars = {}, n;
  i32(); n = i32(); for (i = 0; i < n; i++) dims.push({ name: str(), len: i32() });
  var gatts = attList();
  i32(); n = i32();
  for (i = 0; i < n; i++) {
    var name = str(), nd = i32(), ids = [], k;
    for (k = 0; k < nd; k++) ids.push(i32());
    var atts = attList(), type = i32(), vsize = i32(), begin;
    if (ver === 2) { begin = Number(dv.getBigUint64(p)); p += 8; } else { begin = dv.getUint32(p); p += 4; }
    vars[name] = { name: name, dimids: ids, type: type, begin: begin, atts: atts, shape: ids.map(function (d) { return dims[d].len; }), dimNames: ids.map(function (d) { return dims[d].name; }) };
  }
  return { dv: dv, dims: dims, vars: vars, atts: gatts, numrecs: numrecs };
}
function ncRead(nc, v) {
  var cnt = 1, k; v.shape.forEach(function (s) { if (!s) throw new Error("record variables are not supported"); cnt *= s; });
  var dv = nc.dv, o = v.begin, a;
  if (v.type === 3) { a = new Int16Array(cnt); for (k = 0; k < cnt; k++) a[k] = dv.getInt16(o + k * 2); }
  else if (v.type === 1) { a = new Int8Array(cnt); for (k = 0; k < cnt; k++) a[k] = dv.getInt8(o + k); }
  else if (v.type === 4) { a = new Int32Array(cnt); for (k = 0; k < cnt; k++) a[k] = dv.getInt32(o + k * 4); }
  else if (v.type === 5) { a = new Float32Array(cnt); for (k = 0; k < cnt; k++) a[k] = dv.getFloat32(o + k * 4); }
  else if (v.type === 6) { a = new Float64Array(cnt); for (k = 0; k < cnt; k++) a[k] = dv.getFloat64(o + k * 8); }
  else throw new Error("unsupported data type " + v.type);
  return a;
}
function isHDF5(buf) { var u = new Uint8Array(buf, 0, 8); return u[0] === 0x89 && u[1] === 0x48 && u[2] === 0x44 && u[3] === 0x46; }
function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = function () { rej(new Error("could not load " + src + " (internet connection needed for NetCDF4/HDF5 files)")); }; document.head.appendChild(s); }); }
var h5Ready = null;
function h5open(buf, tag) {
  if (!h5Ready) h5Ready = loadScript("https://cdn.jsdelivr.net/npm/h5wasm@0.8.4/dist/iife/h5wasm.js").then(function () { return window.h5wasm.ready; });
  return h5Ready.then(function (mod) {
    var fn = "/" + tag + ".nc"; mod.FS.writeFile(fn, new Uint8Array(buf));
    return { f: new window.h5wasm.File(fn, "r"), fs: mod.FS, fn: fn };
  });
}
/* returns { names: [..], kind } quickly, for the file chooser */
/* ── Grid fingerprint ────────────────────────────────────────
   Used to decide whether an elevation file and a TID file belong to the
   same grid. Each file carries what can be known without reading all of
   it: the size from a NetCDF or Esri ASCII header, the corners from an
   Esri ASCII header, and the bounds GEBCO writes into its file names
   (…_n12.0_s7.9_w71.6_e74.2.nc). XYZ and NetCDF-4 files often carry
   nothing, and are checked when the dashboard opens instead. */
function nameExtent(name) {
  var m = /n(-?\d+(?:\.\d+)?)_s(-?\d+(?:\.\d+)?)_w(-?\d+(?:\.\d+)?)_e(-?\d+(?:\.\d+)?)/i.exec(name);
  return m ? { n: +m[1], s: +m[2], w: +m[3], e: +m[4] } : null;
}

/* true = same grid, false = different grids, null = cannot tell yet. */
function sameGrid(a, b) {
  if (!a || !b) return null;
  var known = false;
  if (a.cols && b.cols) {
    known = true;
    if (a.cols !== b.cols || a.rows !== b.rows) return false;
  }
  if (a.ext && b.ext) {
    known = true;
    var TOL = 0.02;           /* ~2 km: requested bounds vs actual cell corners */
    if (Math.abs(a.ext.n - b.ext.n) > TOL || Math.abs(a.ext.s - b.ext.s) > TOL ||
        Math.abs(a.ext.w - b.ext.w) > TOL || Math.abs(a.ext.e - b.ext.e) > TOL) return false;
  }
  return known ? true : null;
}

function sniff(file) {
  return sniffRaw(file).then(function (r) {
    var g = r.geo || {}, fromName = nameExtent(file.name);
    if (!g.ext && fromName) g.ext = fromName;
    r.geo = g;
    return r;
  });
}

function sniffRaw(file) {
  return file.slice(0, 1 << 19).arrayBuffer().then(function (b) {
    if (isHDF5(b)) { var tid = /tid/i.test(file.name); return { fmt: "hdf5", kind: tid ? "tid" : "elev", info: "NetCDF4/HDF5" }; }
    if (!isClassicNC(b)) {
      var dec = new TextDecoder("utf-8", { fatal: false }), head = dec.decode(b);
      if (file.size <= 4 * (1 << 19)) return sniffText(head, file);
      /* Large file: also read 64 KB at 25 %, 50 % and 75 % for the sign check. */
      return Promise.all([0.25, 0.5, 0.75].map(function (q) {
        var at = Math.floor(file.size * q);
        return file.slice(at, at + 65536).arrayBuffer().then(function (x) { return dec.decode(x); });
      })).then(function (extras) { return sniffText(head, file, extras); });
    }
    var nc = ncParse(b), names = Object.keys(nc.vars), kind = null, d;
    if (names.some(function (n) { return /^(elevation|z|bathymetry|depth|band1)$/i.test(n); })) kind = "elev";
    if (names.some(function (n) { return /^tid$/i.test(n); })) kind = "tid";
    if (!kind) throw new Error("no 'elevation' or 'tid' variable found");
    var v = nc.vars[kind === "tid" ? names.filter(function (n) { return /^tid$/i.test(n); })[0] : names.filter(function (n) { return /^(elevation|z|bathymetry|depth|band1)$/i.test(n); })[0]];
    return { fmt: "classic", kind: kind, info: v.shape[1] + " × " + v.shape[0] + " cells",
             geo: { cols: v.shape[1], rows: v.shape[0] } };
  });
}
/* -> { rows, cols, data (top row = north), latTop, lonLeft, step } */
function toGrid(lat, lon, raw, kind) {
  var rows = lat.length, cols = lon.length, i, r, c;
  if (raw.length !== rows * cols) throw new Error("grid shape does not match its lat/lon axes");
  var asc = lat[0] < lat[rows - 1];
  if (lon[0] > lon[cols - 1]) throw new Error("longitude runs west to east reversed; not supported");
  var out = kind === "tid" ? new Uint8Array(rows * cols) : new Int16Array(rows * cols);
  for (r = 0; r < rows; r++) { var sr = asc ? rows - 1 - r : r; for (c = 0; c < cols; c++) { var v = raw[sr * cols + c]; out[r * cols + c] = kind === "tid" ? (v < 0 ? 0 : v) : Math.round(v); } }
  return { rows: rows, cols: cols, data: out, latTop: Math.max(lat[0], lat[rows - 1]), lonLeft: lon[0], step: Math.abs(lon[1] - lon[0]) };
}
/* ═══════════════════════════════════════════════════════════════
   TEXT GRID FORMATS  —  XYZ (.xyz/.csv/.txt) and Esri ASCII (.asc)

   Text is far bulkier than NetCDF: roughly 27 bytes per cell for XYZ
   and 6 for Esri ASCII, against 2 for binary. Parsing also costs
   memory on top of the file itself, so these formats are capped.
   Above the cap we point people at a denser format rather than let
   the tab run out of memory.
   ═══════════════════════════════════════════════════════════════ */

var TEXT_MAX_MB = 40;

function isClassicNC(buf) {
  var b = new Uint8Array(buf, 0, 4);
  return b[0] === 0x43 && b[1] === 0x44 && b[2] === 0x46 && (b[3] === 1 || b[3] === 2);
}

function tooBigMessage(file, fmt) {
  var mb = (file.size / 1e6).toFixed(0);
  var denser = fmt === "asc"
    ? "Please upload it as NetCDF (.nc)"
    : "Please upload the same area as Esri ASCII (.asc) or NetCDF (.nc)";
  return file.name + " is " + mb + " MB. Text grids are limited to " + TEXT_MAX_MB +
    " MB because they take about 27 bytes per cell, against 2 for NetCDF. " +
    denser + " — GEBCO offers both on its download page — or convert this file " +
    "free at mygeodata.cloud.";
}

function isDelim(c) { return c === 44 || c === 59 || c === 9 || c === 32 || c === 13; }

/* Walk XYZ text calling cb(lon, lat, value) per valid row. No per-line
   allocation beyond the three number slices, so memory stays near the
   size of the text itself. */
function xyzScan(text, cb) {
  var len = text.length, i = 0;
  var firstNL = text.indexOf("\n");
  /* skip a header row if the first line contains letters */
  if (firstNL > 0 && /[A-Za-z]/.test(text.slice(0, Math.min(firstNL, 200)))) i = firstNL + 1;
  while (i < len) {
    var eol = text.indexOf("\n", i); if (eol < 0) eol = len;
    var a = i, v0 = 0, v1 = 0, v2 = 0, nv = 0;
    while (a < eol && nv < 3) {
      while (a < eol && isDelim(text.charCodeAt(a))) a++;
      var st = a;
      while (a < eol && !isDelim(text.charCodeAt(a))) a++;
      if (a > st) {
        var v = +text.slice(st, a);
        if (nv === 0) v0 = v; else if (nv === 1) v1 = v; else v2 = v;
        nv++;
      }
    }
    if (nv === 3 && v0 === v0 && v1 === v1 && v2 === v2) cb(v0, v1, v2);
    i = eol + 1;
  }
}

/* Two passes: the first learns the extent and spacing, the second fills
   the grid. Costs one extra scan but avoids holding every coordinate. */
function parseXYZ(text, kind) {
  var minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  var stepLon = Infinity, stepLat = Infinity;
  var pLon = NaN, pLat = NaN, n = 0;

  xyzScan(text, function (lo, la) {
    if (lo < minLon) minLon = lo;
    if (lo > maxLon) maxLon = lo;
    if (la < minLat) minLat = la;
    if (la > maxLat) maxLat = la;
    var d = Math.abs(lo - pLon); if (d > 0 && d < stepLon) stepLon = d;
    d = Math.abs(la - pLat);     if (d > 0 && d < stepLat) stepLat = d;
    pLon = lo; pLat = la; n++;
  });

  if (!n) throw new Error("no 'lon, lat, value' rows found — check the delimiter and column order");

  var step = Math.min(stepLon, stepLat);
  if (!isFinite(step) || step <= 0) throw new Error("could not work out the grid spacing; this may be scattered points rather than a grid");
  /* The app models one spacing for both axes, so reject rectangular cells. */
  if (isFinite(stepLon) && isFinite(stepLat) && Math.abs(stepLon - stepLat) > 0.01 * step)
    throw new Error("cells are not square (" + stepLon.toFixed(6) + "° by " + stepLat.toFixed(6) +
                    "°). If this file holds scattered soundings rather than a regular grid, it needs gridding first.");

  var cols = Math.round((maxLon - minLon) / step) + 1;
  var rows = Math.round((maxLat - minLat) / step) + 1;
  if (rows * cols !== n)
    throw new Error("not a complete regular grid: " + n.toLocaleString() + " points do not fill a " +
                    cols + " × " + rows + " grid (" + (rows * cols).toLocaleString() + " cells)");

  var out = kind === "tid" ? new Uint8Array(rows * cols) : new Int16Array(rows * cols);
  xyzScan(text, function (lo, la, z) {
    var ix = Math.round((lo - minLon) / step);
    var iy = Math.round((maxLat - la) / step);
    if (ix < 0 || ix >= cols || iy < 0 || iy >= rows) return;
    out[iy * cols + ix] = kind === "tid" ? (z < 0 ? 0 : z) : Math.round(z);
  });
  return { rows: rows, cols: cols, data: out, latTop: maxLat, lonLeft: minLon, step: step };
}

function parseAscHeader(text) {
  var head = {}, pos = 0, n = 0;
  while (n < 8) {
    var nl = text.indexOf("\n", pos); if (nl < 0) break;
    var m = /^\s*([A-Za-z_]+)\s+(-?[\d.]+(?:[eE][-+]?\d+)?)\s*$/.exec(text.slice(pos, nl));
    if (!m) break;
    head[m[1].toLowerCase()] = parseFloat(m[2]);
    pos = nl + 1; n++;
  }
  head._body = pos;
  return head;
}

function parseAsc(text, kind) {
  var h = parseAscHeader(text);
  var cols = h.ncols | 0, rows = h.nrows | 0, cell = h.cellsize;
  if (!cols || !rows || !cell) throw new Error("Esri ASCII header is missing ncols, nrows or cellsize");
  var xll = h.xllcorner != null ? h.xllcorner : (h.xllcenter - cell / 2);
  var yll = h.yllcorner != null ? h.yllcorner : (h.yllcenter - cell / 2);
  if (xll == null || yll == null || xll !== xll || yll !== yll)
    throw new Error("Esri ASCII header is missing xllcorner / yllcorner");
  var nodata = h.nodata_value != null ? h.nodata_value : -9999;

  var total = rows * cols;
  var out = kind === "tid" ? new Uint8Array(total) : new Int16Array(total);
  var i = h._body, len = text.length, k = 0;
  while (i < len && k < total) {
    while (i < len && text.charCodeAt(i) <= 32) i++;
    var st = i;
    while (i < len && text.charCodeAt(i) > 32) i++;
    if (i > st) {
      var v = +text.slice(st, i);
      out[k++] = (v === nodata || v !== v) ? 0 : (kind === "tid" ? (v < 0 ? 0 : v) : Math.round(v));
    }
  }
  if (k !== total) throw new Error("Esri ASCII: header promises " + total.toLocaleString() + " values but the file holds " + k.toLocaleString());

  /* Header corners describe the edge of the corner cell; the planner
     indexes cell centres, so shift by half a cell. */
  return { rows: rows, cols: cols, data: out,
           latTop: yll + (rows - 0.5) * cell, lonLeft: xll + 0.5 * cell, step: cell };
}

/* Decide what a non-binary file is, from a sample of its first bytes. */
function sniffText(sample, file, extras) {
  var tid = /tid/i.test(file.name);
  if (/^\s*ncols\s+\d+/i.test(sample)) {
    if (file.size > TEXT_MAX_MB * 1e6) throw new Error(tooBigMessage(file, "asc"));
    var h = parseAscHeader(sample);
    if (!h.ncols || !h.nrows) throw new Error("Esri ASCII header could not be read");
    var cell = h.cellsize,
        w0 = h.xllcorner != null ? h.xllcorner : h.xllcenter - cell / 2,
        s0 = h.yllcorner != null ? h.yllcorner : h.yllcenter - cell / 2;
    return { fmt: "asc", kind: tid ? "tid" : "elev",
             info: h.ncols + " × " + h.nrows + " cells, Esri ASCII",
             geo: { cols: h.ncols, rows: h.nrows,
                    ext: (cell && w0 === w0 && s0 === s0)
                      ? { w: w0, s: s0, e: w0 + h.ncols * cell, n: s0 + h.nrows * cell } : null } };
  }
  /* XYZ: look for a row of at least three numbers */
  var lines = sample.split("\n", 20000), ok = 0, pos = 0, neg = 0;   /* whole sample, not one grid row */
  for (var i = 0; i < lines.length; i++) {
    var f = lines[i].trim().split(/[,;\t ]+/);
    if (f.length < 3) continue;
    var a = +f[0], b = +f[1], c = +f[2];
    if (a === a && b === b && c === c) { ok++; if (c > 0) pos++; else if (c < 0) neg++; }
  }
  if (ok < 3) throw new Error("not a grid this planner can read (expected NetCDF, Esri ASCII, or rows of lon, lat, value)");
  if (file.size > TEXT_MAX_MB * 1e6) throw new Error(tooBigMessage(file, "xyz"));
  var out = { fmt: "xyz", kind: tid ? "tid" : "elev",
              info: "XYZ text, " + (file.size / 1e6).toFixed(1) + " MB" };
  /* Extra slices from deeper in the file. The head of a grid is one edge of
     the map, which may be all land, so judging the sign from it alone gives
     false alarms. Each slice starts mid-line, so its first line is dropped. */
  (extras || []).forEach(function (chunk) {
    var ls = chunk.split("\n"); ls.shift();
    for (var j = 0; j < ls.length; j++) {
      var g = ls[j].trim().split(/[,;\t ]+/);
      if (g.length < 3) continue;
      var v = +g[2];
      if (v === v) { if (v > 0) pos++; else if (v < 0) neg++; }
    }
  });
  /* Depth is usually positive-down; elevation is negative below sea level.
     A file with almost no negative values is therefore probably depth.
     Guessing wrong inverts the whole map, so say so rather than silently flip. */
  if (!tid && pos >= 20 && neg <= 0.02 * (pos + neg))
    out.warn = "Almost every value in " + file.name + " is positive. If this file stores depth " +
               "(positive downwards) rather than elevation, the map will come out inverted.";
  return out;
}

function readGridFile(entry) {
  if (entry.fmt === "xyz" || entry.fmt === "asc") {
    return entry.file.text().then(function (t) {
      return entry.fmt === "asc" ? parseAsc(t, entry.kind) : parseXYZ(t, entry.kind);
    });
  }
  return entry.file.arrayBuffer().then(function (buf) {
    var kind = entry.kind;
    if (isHDF5(buf)) {
      return h5open(buf, kind).then(function (h) {
        var f = h.f, keys = f.keys(), find = function (re) { return keys.filter(function (k) { return re.test(k); })[0]; };
        var vn = kind === "tid" ? find(/^tid$/i) : find(/^(elevation|z|bathymetry|depth|band1)$/i), la = find(/^(lat|latitude|y)$/i), lo = find(/^(lon|longitude|x)$/i);
        if (!vn || !la || !lo) throw new Error("could not find elevation/lat/lon in " + entry.file.name);
        var g = toGrid(Array.from(f.get(la).value), Array.from(f.get(lo).value), f.get(vn).value, kind); f.close(); try { h.fs.unlink(h.fn); } catch (e) {} return g;
      });
    }
    var nc = ncParse(buf), names = Object.keys(nc.vars), vn = names.filter(function (n) { return kind === "tid" ? /^tid$/i.test(n) : /^(elevation|z|bathymetry|depth|band1)$/i.test(n); })[0];
    var la = names.filter(function (n) { return /^(lat|latitude|y)$/i.test(n); })[0], lo = names.filter(function (n) { return /^(lon|longitude|x)$/i.test(n); })[0];
    if (!vn || !la || !lo) throw new Error("could not find elevation/lat/lon in " + entry.file.name);
    var v = nc.vars[vn]; if (v.shape.length !== 2 || !/^(lat|latitude|y)$/i.test(v.dimNames[0])) throw new Error("expected a [lat, lon] grid in " + entry.file.name);
    return toGrid(ncRead(nc, nc.vars[la]), ncRead(nc, nc.vars[lo]), ncRead(nc, v), kind);
  });
}

/* ---------- Contours (marching squares on the grid) ---------- */
function contourLevel(G, level) {
  var cols = G.cols, rows = G.rows, iso = -level, d = G.data, adj = new Map(), r, c;
  function link(a, b) { var x = adj.get(a); if (x) x.push(b); else adj.set(a, [b]); var y = adj.get(b); if (y) y.push(a); else adj.set(b, [a]); }
  for (r = 0; r < rows - 1; r++) for (c = 0; c < cols - 1; c++) {
    var i = r * cols + c, a = d[i] > iso ? 8 : 0, b = d[i + 1] > iso ? 4 : 0, cc = d[i + cols + 1] > iso ? 2 : 0, dd = d[i + cols] > iso ? 1 : 0, idx = a | b | cc | dd;
    if (idx === 0 || idx === 15) continue;
    var T = i * 2, B = (i + cols) * 2, L = i * 2 + 1, R = (i + 1) * 2 + 1;
    switch (idx) {
      case 1: case 14: link(L, B); break;
      case 2: case 13: link(B, R); break;
      case 3: case 12: link(L, R); break;
      case 4: case 11: link(T, R); break;
      case 6: case 9: link(T, B); break;
      case 7: case 8: link(L, T); break;
      case 5: case 10: {
        var mid = (d[i] + d[i + 1] + d[i + cols] + d[i + cols + 1]) / 4 > iso;
        if (idx === 5) { if (mid) { link(L, T); link(B, R); } else { link(T, R); link(L, B); } }
        else { if (mid) { link(T, R); link(L, B); } else { link(L, T); link(B, R); } }
      }
    }
  }
  function xy(id) {
    var dir = id & 1, i0 = id >> 1, r0 = (i0 / cols) | 0, c0 = i0 - r0 * cols, v0 = d[i0], v1 = dir ? d[i0 + cols] : d[i0 + 1], t = (iso - v0) / (v1 - v0);
    return dir ? [G.lonLeft + c0 * G.step, G.latTop - (r0 + t) * G.step] : [G.lonLeft + (c0 + t) * G.step, G.latTop - r0 * G.step];
  }
  var seen = new Set(), lines = [];
  function walk(start) {
    var line = [start], prev = -1, cur = start; seen.add(start);
    for (;;) {
      var nb = adj.get(cur), nxt = -1;
      for (var k = 0; k < nb.length; k++) if (nb[k] !== prev && !seen.has(nb[k])) { nxt = nb[k]; break; }
      if (nxt < 0) break;
      line.push(nxt); seen.add(nxt); prev = cur; cur = nxt;
    }
    if (line.length > 2 && adj.get(cur).indexOf(start) >= 0) line.push(start);
    return line;
  }
  adj.forEach(function (nb, id) { if (nb.length === 1 && !seen.has(id)) lines.push(walk(id)); });
  adj.forEach(function (nb, id) { if (!seen.has(id)) lines.push(walk(id)); });
  return lines.map(function (ln) { var f = new Float64Array(ln.length * 2); for (var k = 0; k < ln.length; k++) { var q = xy(ln[k]); f[k * 2] = q[0]; f[k * 2 + 1] = q[1]; } return f; });
}

/* ---------- Statistics for the data drawer ---------- */
function pct(sorted, q) { return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0; }
function summarize(arr, minN) { if (arr.length < (minN || 8)) return null; var s = Float64Array.from(arr).sort(); return { med: pct(s, 0.5), lo: pct(s, 0.1), hi: pct(s, 0.9), n: s.length }; }
function computeStats() {
  var cols = grid.cols, rows = grid.rows, n = cols * rows, i, r, c, latMid = (GEO.latTop + GEO.latBot) / 2;
  var dxk = grid.step * 111.32 * Math.cos(latMid * Math.PI / 180), dyk = grid.step * 110.57, dg = Math.hypot(dxk, dyk), dist = new Float32Array(n), v;
  for (i = 0; i < n; i++) dist[i] = D[i] > 0 ? 0 : 1e9;
  for (r = 0; r < rows; r++) for (c = 0; c < cols; c++) {
    i = r * cols + c; v = dist[i];
    if (c > 0 && dist[i - 1] + dxk < v) v = dist[i - 1] + dxk;
    if (r > 0) { if (dist[i - cols] + dyk < v) v = dist[i - cols] + dyk; if (c > 0 && dist[i - cols - 1] + dg < v) v = dist[i - cols - 1] + dg; if (c < cols - 1 && dist[i - cols + 1] + dg < v) v = dist[i - cols + 1] + dg; }
    dist[i] = v;
  }
  for (r = rows - 1; r >= 0; r--) for (c = cols - 1; c >= 0; c--) {
    i = r * cols + c; v = dist[i];
    if (c < cols - 1 && dist[i + 1] + dxk < v) v = dist[i + 1] + dxk;
    if (r < rows - 1) { if (dist[i + cols] + dyk < v) v = dist[i + cols] + dyk; if (c < cols - 1 && dist[i + cols + 1] + dg < v) v = dist[i + cols + 1] + dg; if (c > 0 && dist[i + cols - 1] + dg < v) v = dist[i + cols - 1] + dg; }
    dist[i] = v;
  }
  var span = GEO.latTop - GEO.latBot, bh = [0.1, 0.25, 0.5, 1, 2, 5, 10].filter(function (b) { return span / b <= 7.01; })[0] || 10;
  var bands = [], b0 = Math.floor(GEO.latBot / bh + 1e-9) * bh;
  for (var lo = b0; lo < GEO.latTop - 1e-9; lo = Math.round((lo + bh) * 1e6) / 1e6) {
    var a0 = Math.max(lo, GEO.latBot), a1 = Math.min(lo + bh, GEO.latTop);
    if ((a1 - a0) / bh < 0.3) continue;
    bands.push({ lo: a0, hi: a1, name: a0.toFixed(bh < 1 ? 2 : 1) + "–" + a1.toFixed(bh < 1 ? 2 : 1) + "°" + (a1 <= 0 ? "S" : "N"), kmArr: {}, dArr: {} });
  }
  var levels = [10, 20, 50, 100, 200], dists = [5, 25, 50, 100];
  bands.forEach(function (b) { levels.forEach(function (k) { b.kmArr[k] = []; }); dists.forEach(function (k) { b.dArr[k] = []; }); });
  var zones = [["0–20 m", 0, 20], ["20–50 m", 20, 50], ["50–200 m", 50, 200], ["200 m +", 200, 1e9]].map(function (z) { return { name: z[0], a: z[1], b: z[2], cells: 0, m: 0, mu: 0, p: 0 }; });
  var codeCount = {}, sea = 0, mHist = new Int32Array(12001), mCells = 0, kc = { measured: 0, multi: 0, predicted: 0 }, kindOf = [];
  for (i = 0; i < 256; i++) kindOf[i] = srcInfo(i).kind;
  for (r = 0; r < rows; r++) {
    var lat = GEO.latTop - r * grid.step, bi = -1, bk;
    for (bk = 0; bk < bands.length; bk++) if (lat >= bands[bk].lo - 1e-9 && lat <= bands[bk].hi + 1e-9) { bi = bk; break; }
    for (c = 0; c < cols; c++) {
      i = r * cols + c; if (D[i] > 0) continue;
      var dep = -D[i], dk = dist[i]; sea++;
      if (hasT) { var code = T[i], kd = kindOf[code]; codeCount[code] = (codeCount[code] || 0) + 1; kc[kd]++; if (kd === "measured") { mCells++; mHist[Math.min(12000, Math.round(dep))]++; }
        for (var z = 0; z < 4; z++) if (dep >= zones[z].a && dep < zones[z].b) { zones[z].cells++; if (kd === "measured") zones[z].m++; else if (kd === "multi") zones[z].mu++; else zones[z].p++; break; } }
      else for (var z2 = 0; z2 < 4; z2++) if (dep >= zones[z2].a && dep < zones[z2].b) { zones[z2].cells++; break; }
      if (bi >= 0 && dk < 1e8) {
        for (var li = 0; li < 5; li++) { var L = levels[li]; if (Math.abs(dep - L) <= Math.max(1, 0.08 * L)) bands[bi].kmArr[L].push(dk); }
        for (var di = 0; di < 4; di++) { var K = dists[di]; if (Math.abs(dk - K) <= Math.max(1.5, 0.06 * K)) bands[bi].dArr[K].push(dep); }
      }
    }
  }
  bands.forEach(function (b) { b.km_to = {}; b.depth_at = {}; levels.forEach(function (k) { b.km_to[k] = summarize(b.kmArr[k]); }); dists.forEach(function (k) { b.depth_at[k] = summarize(b.dArr[k]); }); delete b.kmArr; delete b.dArr; });
  function histPct(q) { var t = q * mCells, acc = 0; for (var k = 0; k < mHist.length; k++) { acc += mHist[k]; if (acc >= t) return k; } return 0; }
  zones.forEach(function (z) { if (z.cells) { z.measured = z.m / z.cells * 100; z.multi = z.mu / z.cells * 100; z.predicted = z.p / z.cells * 100; } });
  var codes = Object.keys(codeCount).map(function (k) { var s = srcInfo(+k); return { code: +k, name: s.name, cells: codeCount[k], pct: codeCount[k] / (sea || 1) * 100 }; }).sort(function (a, b) { return b.cells - a.cells; });
  return { levels: levels, dists: dists, bands: bands, zones: zones, codes: codes, seaCells: sea, measuredCells: mCells, p50: histPct(0.5), p95: histPct(0.95),
           pctMeasured: kc.measured / (sea || 1) * 100, pctMulti: kc.multi / (sea || 1) * 100, pctPredicted: kc.predicted / (sea || 1) * 100 };
}

/* ---------- Region loading ---------- */
var PLACES_BUILTIN = [{"name":"Okha","lat":22.47,"lon":69.07,"type":"port","rank":3},{"name":"Dwarka","lat":22.24,"lon":68.97,"type":"town","rank":2},{"name":"Porbandar","lat":21.64,"lon":69.6,"type":"town","rank":2},{"name":"Veraval","lat":20.91,"lon":70.37,"type":"port","rank":2},{"name":"Mangrol","lat":21.12,"lon":70.12,"type":"town","rank":3},{"name":"Diu","lat":20.71,"lon":70.98,"type":"town","rank":2},{"name":"Jafrabad","lat":20.87,"lon":71.37,"type":"town","rank":3},{"name":"Pipavav","lat":20.92,"lon":71.51,"type":"port","rank":2},{"name":"Bhavnagar","lat":21.77,"lon":72.15,"type":"port","rank":2},{"name":"Alang","lat":21.4,"lon":72.2,"type":"port","rank":3},{"name":"Dahej","lat":21.7,"lon":72.53,"type":"port","rank":3},{"name":"Hazira","lat":21.1,"lon":72.65,"type":"port","rank":2},{"name":"Surat","lat":21.17,"lon":72.83,"type":"city","rank":1},{"name":"Daman","lat":20.41,"lon":72.83,"type":"town","rank":2},{"name":"Kandla","lat":23.03,"lon":70.22,"type":"port","rank":1},{"name":"Mundra","lat":22.74,"lon":69.72,"type":"port","rank":1},{"name":"Mandvi","lat":22.83,"lon":69.35,"type":"town","rank":3},{"name":"Sikka","lat":22.43,"lon":69.83,"type":"port","rank":3},{"name":"Dahanu","lat":19.97,"lon":72.72,"type":"town","rank":2},{"name":"Vadhavan","lat":19.93,"lon":72.66,"type":"port","rank":3},{"name":"Vasai","lat":19.37,"lon":72.82,"type":"town","rank":2},{"name":"Mumbai","lat":18.94,"lon":72.83,"type":"city","rank":1},{"name":"JNPT","lat":18.95,"lon":72.95,"type":"port","rank":2},{"name":"Alibag","lat":18.64,"lon":72.87,"type":"town","rank":2},{"name":"Murud-Janjira","lat":18.3,"lon":72.96,"type":"town","rank":3},{"name":"Dighi","lat":18.18,"lon":73.0,"type":"port","rank":3},{"name":"Harihareshwar","lat":17.99,"lon":73.02,"type":"town","rank":3},{"name":"Dabhol","lat":17.59,"lon":73.17,"type":"port","rank":3},{"name":"Jaigad","lat":17.3,"lon":73.21,"type":"port","rank":3},{"name":"Ganpatipule","lat":17.14,"lon":73.27,"type":"town","rank":3},{"name":"Ratnagiri","lat":16.99,"lon":73.3,"type":"town","rank":2},{"name":"Vijaydurg","lat":16.57,"lon":73.33,"type":"town","rank":3},{"name":"Malvan","lat":16.06,"lon":73.46,"type":"town","rank":3},{"name":"Tarkarli","lat":16.01,"lon":73.47,"type":"town","rank":3},{"name":"Vengurla","lat":15.86,"lon":73.63,"type":"town","rank":3},{"name":"Panaji","lat":15.5,"lon":73.83,"type":"city","rank":2},{"name":"Mormugao","lat":15.41,"lon":73.8,"type":"port","rank":2},{"name":"Mumbai High","lat":19.42,"lon":71.33,"type":"field","rank":2},{"name":"Karwar","lat":14.81,"lon":74.13,"type":"port","rank":2},{"name":"Gokarna","lat":14.55,"lon":74.32,"type":"town","rank":3},{"name":"Honnavar","lat":14.28,"lon":74.44,"type":"town","rank":3},{"name":"Bhatkal","lat":13.97,"lon":74.56,"type":"town","rank":3},{"name":"Udupi (Malpe)","lat":13.35,"lon":74.7,"type":"town","rank":3},{"name":"Mangaluru","lat":12.87,"lon":74.84,"type":"port","rank":1},{"name":"Kasaragod","lat":12.5,"lon":74.99,"type":"town","rank":3},{"name":"Kannur","lat":11.87,"lon":75.37,"type":"town","rank":3},{"name":"Kozhikode","lat":11.26,"lon":75.78,"type":"city","rank":2},{"name":"Ponnani","lat":10.77,"lon":75.92,"type":"town","rank":3},{"name":"Kochi","lat":9.97,"lon":76.27,"type":"city","rank":1},{"name":"Alappuzha","lat":9.49,"lon":76.33,"type":"town","rank":3},{"name":"Kollam","lat":8.88,"lon":76.59,"type":"town","rank":2},{"name":"Thiruvananthapuram","lat":8.52,"lon":76.94,"type":"city","rank":2},{"name":"Vizhinjam","lat":8.38,"lon":77.0,"type":"port","rank":2},{"name":"Kanyakumari","lat":8.08,"lon":77.54,"type":"town","rank":2},{"name":"Thoothukudi","lat":8.76,"lon":78.13,"type":"port","rank":1},{"name":"Rameswaram","lat":9.29,"lon":79.31,"type":"town","rank":2},{"name":"Nagapattinam","lat":10.77,"lon":79.84,"type":"port","rank":3},{"name":"Karaikal","lat":10.92,"lon":79.84,"type":"port","rank":3},{"name":"Puducherry","lat":11.93,"lon":79.83,"type":"city","rank":2},{"name":"Chennai","lat":13.08,"lon":80.29,"type":"city","rank":1},{"name":"Ennore","lat":13.25,"lon":80.33,"type":"port","rank":3},{"name":"Krishnapatnam","lat":14.25,"lon":80.12,"type":"port","rank":2},{"name":"Machilipatnam","lat":16.17,"lon":81.14,"type":"port","rank":3},{"name":"Kakinada","lat":16.93,"lon":82.24,"type":"port","rank":2},{"name":"Visakhapatnam","lat":17.69,"lon":83.22,"type":"city","rank":1},{"name":"Gopalpur","lat":19.26,"lon":84.91,"type":"port","rank":3},{"name":"Puri","lat":19.81,"lon":85.83,"type":"town","rank":2},{"name":"Paradip","lat":20.32,"lon":86.61,"type":"port","rank":1},{"name":"Dhamra","lat":20.79,"lon":86.97,"type":"port","rank":3},{"name":"Haldia","lat":22.03,"lon":88.06,"type":"port","rank":2},{"name":"Kolkata","lat":22.57,"lon":88.36,"type":"city","rank":1},{"name":"Port Blair","lat":11.62,"lon":92.73,"type":"city","rank":2},{"name":"Kavaratti","lat":10.57,"lon":72.64,"type":"island","rank":2},{"name":"Agatti","lat":10.85,"lon":72.18,"type":"island","rank":3},{"name":"Minicoy","lat":8.28,"lon":73.05,"type":"island","rank":3},{"name":"Karachi","lat":24.86,"lon":67.01,"type":"city","rank":1},{"name":"Gwadar","lat":25.12,"lon":62.33,"type":"port","rank":2},{"name":"Chabahar","lat":25.29,"lon":60.64,"type":"port","rank":2},{"name":"Bandar Abbas","lat":27.18,"lon":56.27,"type":"port","rank":1},{"name":"Muscat","lat":23.59,"lon":58.41,"type":"city","rank":1},{"name":"Sohar","lat":24.36,"lon":56.75,"type":"port","rank":2},{"name":"Duqm","lat":19.67,"lon":57.7,"type":"port","rank":2},{"name":"Salalah","lat":17.02,"lon":54.09,"type":"port","rank":1},{"name":"Dubai","lat":25.27,"lon":55.3,"type":"city","rank":1},{"name":"Jebel Ali","lat":25.01,"lon":55.06,"type":"port","rank":2},{"name":"Abu Dhabi","lat":24.45,"lon":54.38,"type":"city","rank":2},{"name":"Doha","lat":25.29,"lon":51.53,"type":"city","rank":1},{"name":"Jeddah","lat":21.48,"lon":39.17,"type":"port","rank":1},{"name":"Aden","lat":12.79,"lon":45.03,"type":"port","rank":1},{"name":"Djibouti","lat":11.6,"lon":43.15,"type":"port","rank":1},{"name":"Mombasa","lat":-4.06,"lon":39.67,"type":"port","rank":1},{"name":"Dar es Salaam","lat":-6.82,"lon":39.29,"type":"port","rank":1},{"name":"Maputo","lat":-25.97,"lon":32.58,"type":"port","rank":2},{"name":"Durban","lat":-29.87,"lon":31.03,"type":"port","rank":1},{"name":"Colombo","lat":6.93,"lon":79.85,"type":"city","rank":1},{"name":"Galle","lat":6.03,"lon":80.22,"type":"town","rank":2},{"name":"Hambantota","lat":6.12,"lon":81.12,"type":"port","rank":2},{"name":"Trincomalee","lat":8.57,"lon":81.23,"type":"port","rank":2},{"name":"Jaffna","lat":9.67,"lon":80.01,"type":"town","rank":2},{"name":"Malé","lat":4.18,"lon":73.51,"type":"city","rank":1},{"name":"Chittagong","lat":22.34,"lon":91.83,"type":"port","rank":1},{"name":"Cox's Bazar","lat":21.45,"lon":91.98,"type":"town","rank":2},{"name":"Yangon","lat":16.77,"lon":96.15,"type":"port","rank":1},{"name":"Phuket","lat":7.88,"lon":98.39,"type":"town","rank":2},{"name":"Penang","lat":5.41,"lon":100.34,"type":"port","rank":2},{"name":"Port Klang","lat":3.0,"lon":101.39,"type":"port","rank":1},{"name":"Singapore","lat":1.29,"lon":103.85,"type":"city","rank":1},{"name":"Laem Chabang","lat":13.08,"lon":100.89,"type":"port","rank":2},{"name":"Cai Mep","lat":10.53,"lon":107.03,"type":"port","rank":2},{"name":"Da Nang","lat":16.07,"lon":108.22,"type":"port","rank":2},{"name":"Manila","lat":14.59,"lon":120.97,"type":"city","rank":1},{"name":"Jakarta","lat":-6.1,"lon":106.88,"type":"port","rank":1},{"name":"Surabaya","lat":-7.2,"lon":112.73,"type":"port","rank":2},{"name":"Hong Kong","lat":22.3,"lon":114.17,"type":"city","rank":1},{"name":"Shenzhen","lat":22.5,"lon":114.0,"type":"port","rank":1},{"name":"Kaohsiung","lat":22.62,"lon":120.3,"type":"port","rank":1},{"name":"Shanghai","lat":31.23,"lon":121.47,"type":"city","rank":1},{"name":"Ningbo","lat":29.87,"lon":121.55,"type":"port","rank":1},{"name":"Qingdao","lat":36.07,"lon":120.38,"type":"port","rank":1},{"name":"Busan","lat":35.1,"lon":129.04,"type":"port","rank":1},{"name":"Osaka","lat":34.65,"lon":135.43,"type":"city","rank":1},{"name":"Yokohama","lat":35.45,"lon":139.65,"type":"port","rank":1},{"name":"Tokyo","lat":35.65,"lon":139.78,"type":"city","rank":1},{"name":"Darwin","lat":-12.46,"lon":130.85,"type":"port","rank":2},{"name":"Fremantle","lat":-32.06,"lon":115.74,"type":"port","rank":1},{"name":"Brisbane","lat":-27.38,"lon":153.17,"type":"port","rank":2},{"name":"Sydney","lat":-33.86,"lon":151.21,"type":"city","rank":1},{"name":"Melbourne","lat":-37.84,"lon":144.92,"type":"port","rank":1},{"name":"Auckland","lat":-36.84,"lon":174.77,"type":"city","rank":1},{"name":"Wellington","lat":-41.29,"lon":174.78,"type":"city","rank":2},{"name":"Honolulu","lat":21.31,"lon":-157.87,"type":"city","rank":1},{"name":"Cape Town","lat":-33.92,"lon":18.43,"type":"port","rank":1},{"name":"Port Elizabeth (Gqeberha)","lat":-33.96,"lon":25.62,"type":"port","rank":2},{"name":"Lagos","lat":6.45,"lon":3.4,"type":"port","rank":1},{"name":"Tema","lat":5.62,"lon":0.02,"type":"port","rank":2},{"name":"Dakar","lat":14.68,"lon":-17.43,"type":"port","rank":1},{"name":"Casablanca","lat":33.6,"lon":-7.62,"type":"port","rank":1},{"name":"Tangier Med","lat":35.89,"lon":-5.5,"type":"port","rank":2},{"name":"Algiers","lat":36.77,"lon":3.06,"type":"port","rank":2},{"name":"Alexandria","lat":31.2,"lon":29.88,"type":"port","rank":1},{"name":"Port Said","lat":31.26,"lon":32.3,"type":"port","rank":1},{"name":"Suez","lat":29.96,"lon":32.55,"type":"port","rank":2},{"name":"Piraeus","lat":37.94,"lon":23.64,"type":"port","rank":1},{"name":"Istanbul","lat":41.01,"lon":28.98,"type":"city","rank":1},{"name":"Valencia","lat":39.45,"lon":-0.32,"type":"port","rank":1},{"name":"Barcelona","lat":41.35,"lon":2.17,"type":"port","rank":1},{"name":"Marseille","lat":43.3,"lon":5.35,"type":"port","rank":1},{"name":"Genoa","lat":44.4,"lon":8.92,"type":"port","rank":1},{"name":"Naples","lat":40.84,"lon":14.27,"type":"port","rank":2},{"name":"Lisbon","lat":38.7,"lon":-9.15,"type":"port","rank":1},{"name":"Le Havre","lat":49.48,"lon":0.11,"type":"port","rank":1},{"name":"Rotterdam","lat":51.95,"lon":4.14,"type":"port","rank":1},{"name":"Hamburg","lat":53.54,"lon":9.97,"type":"port","rank":1},{"name":"Southampton","lat":50.9,"lon":-1.4,"type":"port","rank":2},{"name":"Felixstowe","lat":51.96,"lon":1.35,"type":"port","rank":2},{"name":"Aberdeen","lat":57.14,"lon":-2.08,"type":"port","rank":2},{"name":"Gothenburg","lat":57.69,"lon":11.9,"type":"port","rank":2},{"name":"Oslo","lat":59.9,"lon":10.74,"type":"city","rank":2},{"name":"Bergen","lat":60.39,"lon":5.32,"type":"port","rank":2},{"name":"Stavanger","lat":58.97,"lon":5.73,"type":"port","rank":2},{"name":"Reykjavik","lat":64.15,"lon":-21.94,"type":"city","rank":2},{"name":"Ekofisk","lat":56.55,"lon":3.21,"type":"field","rank":2},{"name":"Troll","lat":60.65,"lon":3.72,"type":"field","rank":2},{"name":"Johan Sverdrup","lat":58.85,"lon":2.55,"type":"field","rank":2},{"name":"Brent","lat":61.07,"lon":1.72,"type":"field","rank":2},{"name":"New York","lat":40.68,"lon":-74.04,"type":"port","rank":1},{"name":"Boston","lat":42.35,"lon":-71.04,"type":"port","rank":2},{"name":"Halifax","lat":44.65,"lon":-63.57,"type":"port","rank":2},{"name":"Savannah","lat":32.08,"lon":-81.09,"type":"port","rank":2},{"name":"Miami","lat":25.77,"lon":-80.17,"type":"port","rank":1},{"name":"Galveston","lat":29.31,"lon":-94.79,"type":"port","rank":2},{"name":"Los Angeles","lat":33.75,"lon":-118.22,"type":"port","rank":1},{"name":"San Francisco","lat":37.8,"lon":-122.4,"type":"port","rank":1},{"name":"Seattle","lat":47.6,"lon":-122.34,"type":"port","rank":1},{"name":"Vancouver","lat":49.29,"lon":-123.11,"type":"port","rank":1},{"name":"Anchorage","lat":61.22,"lon":-149.89,"type":"port","rank":2},{"name":"Balboa","lat":8.95,"lon":-79.57,"type":"port","rank":1},{"name":"Cristóbal","lat":9.35,"lon":-79.9,"type":"port","rank":2},{"name":"Cartagena","lat":10.4,"lon":-75.53,"type":"port","rank":2},{"name":"Santos","lat":-23.96,"lon":-46.3,"type":"port","rank":1},{"name":"Rio de Janeiro","lat":-22.9,"lon":-43.17,"type":"port","rank":1},{"name":"Buenos Aires","lat":-34.6,"lon":-58.37,"type":"port","rank":1},{"name":"Valparaíso","lat":-33.04,"lon":-71.62,"type":"port","rank":2},{"name":"Callao","lat":-12.05,"lon":-77.15,"type":"port","rank":1}], placesCustom = [], dataKey = "", chosen = { elev: null, tid: null };
function tick(msg) { $("loading-text").textContent = msg; return new Promise(function (r) { setTimeout(r, 30); }); }
function normPlace(p) { return { n: p.name || p.n, lat: +p.lat, lon: +p.lon, type: p.type || "town", rank: p.rank || 2 }; }
function applyPlaces() {
  var all = ($("chk-builtin").checked ? PLACES_BUILTIN : []).concat(placesCustom).map(normPlace), seen = {};
  PLACES = [];
  if (!grid) return;
  all.forEach(function (p) {
    if (!isFinite(p.lat) || !isFinite(p.lon) || !p.n || p.lat > GEO.latTop || p.lat < GEO.latBot || p.lon < GEO.lonL || p.lon > GEO.lonR) return;
    var key = p.n + p.lat.toFixed(2) + p.lon.toFixed(2); if (seen[key]) return; seen[key] = 1;
    p.side = elevAt(p.lon + 0.06, p.lat) > 0 && elevAt(p.lon - 0.06, p.lat) <= 0 ? -1 : (elevAt(p.lon - 0.06, p.lat) > 0 && elevAt(p.lon + 0.06, p.lat) <= 0 ? 1 : -1);
    PLACES.push(p);
  });
  PLACES.sort(function (a, b) { return a.rank - b.rank; });
}
function fmtLL(lat, lon) { return Math.abs(lat).toFixed(3) + "°" + (lat < 0 ? "S" : "N") + " " + Math.abs(lon).toFixed(3) + "°" + (lon < 0 ? "W" : "E"); }
async function loadRegion() {
  $("loading").hidden = false; $("spinner").hidden = false;
  await tick("Reading elevation grid…");
  var E = await readGridFile(chosen.elev), TG = null;
  loadNote = "";
  if (chosen.tid) { await tick("Reading source (TID) grid…"); try { TG = await readGridFile(chosen.tid); if (TG.rows !== E.rows || TG.cols !== E.cols) { loadNote = "The TID grid is for a different area than the elevation grid (" + TG.cols + " × " + TG.rows + " cells against " + E.cols + " × " + E.rows + "), so it was ignored."; TG = null; } } catch (e) { TG = null; loadNote = "Could not read the TID grid (" + e.message + "), so it was ignored."; } }
  if (E.rows * E.cols > 40e6) throw new Error("This region has " + (E.rows * E.cols / 1e6).toFixed(0) + " million cells. Please pick a smaller area (up to about 4000 × 4000 cells).");
  stopSim(); waypoints = []; route = null; nDone = 0; curS = 0; hover = null; readoutMode = "cursor"; lastRead = null; resetMission();
  grid = { cols: E.cols, rows: E.rows, lat_top: E.latTop, lon_left: E.lonLeft, step: E.step }; D = E.data; T = TG ? TG.data : null; hasT = !!TG;
  initGeo(grid);
  updateDepthRangeLayer(); renderDepthControls();
  var names = [chosen.elev.file.name].concat(chosen.tid ? [chosen.tid.file.name] : []).join(" + ");
  region = { name: $("in-region").value.trim() || ("N" + GEO.latTop.toFixed(1) + " S" + GEO.latBot.toFixed(1) + " W" + GEO.lonL.toFixed(1) + " E" + GEO.lonR.toFixed(1)), files: names };
  $("region-name").textContent = region.name + " · " + grid.cols + " × " + grid.rows + " cells";
  var tbr = $("tb-region");
  if (tbr) tbr.textContent = region.name + " · " + grid.cols + " × " + grid.rows + " cells";
  var minE = 0; for (var i = 0; i < D.length; i += 7) if (D[i] < minE) minE = D[i];
  contMP = {}; ctLabels = []; var coast = [];
  var G = { rows: grid.rows, cols: grid.cols, data: D, latTop: grid.lat_top, lonLeft: grid.lon_left, step: grid.step };
  for (var li = 0; li < CL_LEVELS.length; li++) {
    var lv = CL_LEVELS[li]; if (lv > -minE + 1) continue;
    await tick("Tracing the " + lv + " m contour…");
    var lines = contourLevel(G, lv);
    contMP[String(lv)] = lines.map(function (ln) { var f = new Float32Array(ln.length); for (var k = 0; k < ln.length; k += 2) { var m = mp(ln[k], ln[k + 1]); f[k] = m[0]; f[k + 1] = m[1]; } return f; });
    if (lv === 0) lines.forEach(function (ln) { for (var k = 0; k + 3 < ln.length; k += 2) coast.push(ln[k], ln[k + 1], ln[k + 2], ln[k + 3]); });
    if (CT_LABEL_LEVELS.indexOf(lv) >= 0) {
      lines.filter(function (ln) { return ln.length >= 80; }).sort(function (a, b) { return b.length - a.length; }).slice(0, 2).forEach(function (ln) {
        var k = (Math.floor(ln.length / 2 * 0.4)) * 2, m = mp(ln[k], ln[k + 1]); ctLabels.push({ x: m[0], y: m[1], t: lv + " m" });
      });
    }
  }
  SEG = new Float64Array(coast);
  await tick("Computing statistics…");
  stats = computeStats();
  applyPlaces(); buildTables(); buildLegend();
  $("btn-source").disabled = !hasT; if (!hasT && layer === "source") setLayer("depth");
  buildBase(); touched = false; setSizes(); fitView("fill"); requestDraw();
  dataKey = chosen.elev.key + "|" + (chosen.tid ? chosen.tid.key : "");
  refreshAll(); updateWpList();
  var cLat = (GEO.latTop + GEO.latBot) / 2, cLon = (GEO.lonL + GEO.lonR) / 2; readoutAt(cLon, cLat, "cursor", "Region centre");
}
function applySonar() {
  function v(id, def, lo, hi) { var x = parseFloat($(id).value); if (!isFinite(x)) x = def; return Math.min(hi, Math.max(lo, x)); }
  CROSS_DEG = v("p-cross", 80, 5, 170); ALONG_DEG = v("p-along", 4, 0.1, 90); NUM_BEAMS = Math.round(v("p-beams", 16, 2, 512));
  MAX_RANGE = v("p-range", 100, 1, 5000); VEH_MAX_DEPTH = v("p-rating", 300, 1, 12000); PING_MAX = v("p-ping", 10, 0.1, 200); V_SOUND = v("p-sound", 1500, 1400, 1600);
  $("inp-depth").max = VEH_MAX_DEPTH;
}
/* True once the user picks or drops grid files, false again after those
   files have been saved. Re-opening the dashboard with only changed sonar
   parameters leaves it false, so nothing is re-sent. Picking the same file
   again flips it back to true — a deliberate re-upload still counts. */
var uploadPending = false;
var loadNote = "";   /* set by loadRegion, shown once the dashboard is up */

function fileKey(f) { return f.name + ":" + f.size + ":" + f.lastModified; }
function showFiles() {
  var up = $("tile-upload"), sum = $("tile-upload-summary"), nm = $("tile-upload-name"), clr = $("tile-clear");
  var e = chosen.elev && !chosen.elev.sample && !chosen.elev.saved ? chosen.elev : null;
  var t = chosen.tid && !chosen.tid.sample && !chosen.tid.saved ? chosen.tid : null;
  var mine = !!(e || t);
  if (up) {
    up.classList.toggle("has-files", mine);
    if (sum) {
      var lines = [];
      if (mine) {
        lines.push("Elevation: " + (e ? e.file.name : "none"));
        lines.push("TID: " + (t ? t.file.name : "none"));
        /* Rule 3: say so when the pairing can only be confirmed on open */
        if (e && t && sameGrid(e.geo, t.geo) === null) lines.push("(sizes checked when you open)");
      }
      sum.textContent = lines.join("\n");
    }
    if (nm) nm.textContent = !mine ? "Upload your grids"
      : !e ? "Elevation grid needed"
      : t ? "Elevation + TID" : "Elevation only";
  }
  if (clr) clr.hidden = !mine;
  /* Always clickable: pressing it with nothing loaded explains what is
     missing, which is friendlier than a dead button. */
  var b = $("btn-open");
  if (b) b.disabled = false;
  updateSetupNext();
}

/* ── Adding files: the pairing rules ─────────────────────────
   1. A pick with both an elevation and a TID file replaces everything.
   2. A pick with one kind replaces only that slot; the other file stays
      if it belongs to the same grid. If not, the elevation grid wins: a new
      elevation grid removes the old TID, a mismatched new TID is refused.
   3. "Same grid" uses the fingerprint above; if it cannot be told yet,
      both are kept and loadRegion checks them when the dashboard opens.
   4. Two files of the same kind in one pick: refuse it, change nothing.
   5. Samples and your own files never mix; nor do a recent set and new files.
   No timing is involved, so the order and speed of drops never matter. */
var ROLE = { elev: "elevation", tid: "TID" };

async function addFiles(list) {
  cancelRecentDownload(); selSeq++;
  $("setup-err").textContent = "";
  hideDataAlert();
  var notes = [], picked = { elev: [], tid: [] };

  for (var i = 0; i < list.length; i++) {
    var f = list[i];
    try {
      var r = await sniff(f);
      picked[r.kind].push({ file: f, kind: r.kind, info: r.info, key: fileKey(f), fmt: r.fmt, geo: r.geo });
      if (r.warn) notes.push(r.warn);
    } catch (e) { notes.push(f.name + ": " + e.message); }
  }

  /* Rule 4 */
  var dupe = picked.elev.length > 1 ? "elev" : picked.tid.length > 1 ? "tid" : null;
  if (dupe) {
    showDataAlert("You picked " + picked[dupe].length + " " + ROLE[dupe] + " grids at once (" +
      picked[dupe].map(function (x) { return x.file.name; }).join(", ") +
      "). Pick one elevation grid and, optionally, its TID grid. Nothing was changed.");
    return;
  }
  var E = picked.elev[0] || null, T = picked.tid[0] || null;
  if (!E && !T) { if (notes.length) showDataAlert(notes.join(" ")); return; }

  /* Rule 5: a selection that came from a sample is discarded outright */
  var base = window.mbesIsSampleSession(chosen) || isSavedSelection() ? { elev: null, tid: null }
                                                                      : { elev: chosen.elev, tid: chosen.tid };
  var next;
  if (E && T) {                                   /* Rule 1 */
    next = { elev: E, tid: T };
    if (sameGrid(E.geo, T.geo) === false) {
      next.tid = null;
      notes.push(T.file.name + " is for a different area than " + E.file.name +
                 ", so it was not used. Pick the TID grid that matches.");
    }
  } else {                                        /* Rules 2 and 3 */
    /* The elevation grid defines the region. A new elevation grid that does
       not match the current TID means you are changing region, so the TID
       goes. A new TID that does not match the current elevation grid is
       simply the wrong file, so it is refused and your elevation stays. */
    var add = E || T, kind = add.kind, other = kind === "elev" ? "tid" : "elev";
    var keep = base[other], fits = keep ? sameGrid(add.geo, keep.geo) : null;
    next = { elev: base.elev, tid: base.tid };
    if (fits === false && kind === "tid") {
      notes.push(add.file.name + " is for a different area than " + keep.file.name +
                 ", so it was not used. Pick the TID grid that matches.");
      showDataAlert(notes.join(" "));
      return;                                     /* nothing changed */
    }
    next[kind] = add;
    if (fits === false) {
      next.tid = null;
      notes.push("The TID grid " + keep.file.name + " is for a different area than " +
                 add.file.name + ", so it was removed. Add the matching TID grid if you need it.");
    }
  }
  if (!next.elev && next.tid)
    notes.push("That is a TID grid on its own. Add the elevation grid too — the planner cannot open without it.");

  chosen = next;
  clearSampleSelection();
  setAutoRegion("");
  uploadPending = true;
  if (notes.length) showDataAlert(notes.join(" "));
  showFiles();
}

/* Rule 6: start over */
function clearOwnFiles() {
  cancelRecentDownload(); selSeq++;
  chosen = { elev: null, tid: null };
  setAutoRegion("");
  uploadPending = false;
  hideDataAlert();
  showFiles();
}

$("in-files").addEventListener("change", function (e) {
  /* Copy the FileList into a real array BEFORE touching `value`.
     `input.files` is live: resetting the value empties that same list,
     so taking a reference and then clearing loses every file. */
  var picked = Array.prototype.slice.call(e.target.files);
  /* Clearing the input makes a later pick of the identical file fire
     `change` again — browsers suppress it when the value is unchanged. */
  e.target.value = "";
  addFiles(picked);
});
(function () {
  var tile = $("tile-upload");
  if (!tile) return;
  tile.addEventListener("click", function () { $("in-files").click(); });
  ["dragover", "dragenter"].forEach(function (ev) {
    tile.addEventListener(ev, function (e) { e.preventDefault(); tile.classList.add("dragover"); });
  });
  ["dragleave", "drop"].forEach(function (ev) {
    tile.addEventListener(ev, function () { tile.classList.remove("dragover"); });
  });
  tile.addEventListener("drop", function (e) {
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  });
  var x = $("data-alert-close");
  if (x) x.addEventListener("click", hideDataAlert);
  var clr = $("tile-clear");
  if (clr) clr.addEventListener("click", clearOwnFiles);
  var rg = $("in-region");
  if (rg) rg.addEventListener("input", function () { rg.removeAttribute("data-auto"); });
})();
$("in-places").addEventListener("change", function (e) {
  var f = e.target.files[0]; if (!f) return;
  f.text().then(function (t) {
    var j = JSON.parse(t), arr = Array.isArray(j) ? j : (j.places || []);
    placesCustom = arr.filter(function (p) { return p && (p.name || p.n) && isFinite(+p.lat) && isFinite(+p.lon); });
    $("places-status").textContent = "\u2713 " + placesCustom.length + " custom places";
    $("drop-places").title = f.name + " \u2014 click to replace";
    $("drop-places").classList.add("on");
  }).catch(function (err) {
    placesCustom = [];
    $("places-status").textContent = "\u2715 places.json";
    $("drop-places").title = f.name + ": " + err.message;
    $("drop-places").classList.remove("on");
  });
});
/* ── Sample regions ───────────────────────────────────────────
   Prepared GEBCO extracts served statically from /samples. They go
   through the same sniff() / `chosen` path as user-picked files, but
   every entry is tagged `sample: true`, which makes the upload layer
   skip them. Sample data never reaches S3 or the database.        */

function sampleUrl(f) { return "samples/" + f; }

function clearSampleSelection() {
  var rn = $("recent-note"); if (rn && !isSavedSelection()) rn.textContent = "";
  Array.prototype.forEach.call(
    document.querySelectorAll(".tile-sample, .tile-recent"),
    function (c) { c.classList.remove("loaded"); }
  );
}

/* One strip at the top of the Survey data step carries anything the user
   must act on, so the tiles themselves stay free of explanatory text. */
function showDataAlert(msg) {
  var box = $("data-alert"), txt = $("data-alert-text");
  if (!box || !txt) return;
  txt.textContent = msg;
  box.hidden = false;
}
function hideDataAlert() { var b = $("data-alert"); if (b) b.hidden = true; }

/* The region name box is filled in for you when you pick a sample. Remember
   that, so switching to another sample or to your own files replaces or
   clears it — but a name you typed yourself is never touched. */
function setAutoRegion(name) {
  var box = $("in-region");
  if (!box) return;
  var auto = box.getAttribute("data-auto");
  if (box.value.trim() && box.value !== auto) return;      /* user's own text */
  box.value = name || "";
  if (name) box.setAttribute("data-auto", name); else box.removeAttribute("data-auto");
}

async function fetchSampleFile(name, label) {
  var res = await fetch(sampleUrl(name), { cache: "force-cache" });
  if (!res.ok) throw new Error(label + " file is not available (" + res.status + ")");
  var blob = await res.blob();
  return new File([blob], name, { type: "application/octet-stream" });
}

async function loadSample(r, card) {
  cancelRecentDownload(); selSeq++;
  $("sample-err").textContent = "";
  $("setup-err").textContent = "";
  hideDataAlert();
  card.disabled = true;
  card.classList.add("loading");
  try {
    var ef = await fetchSampleFile(r.elev, "Elevation");
    var es = await sniff(ef);
    /* Replace the whole selection: never mix a sample with user files. */
    chosen = { elev: null, tid: null };
    chosen.elev = {
      file: ef, kind: "elev", info: es.info, fmt: es.fmt,
      key: "sample:" + r.id + ":elev", sample: true, sampleName: r.name,
    };
    if (r.tid) {
      try {
        var tf = await fetchSampleFile(r.tid, "TID");
        var ts = await sniff(tf);
        chosen.tid = {
          file: tf, kind: "tid", info: ts.info, fmt: ts.fmt,
          key: "sample:" + r.id + ":tid", sample: true, sampleName: r.name,
        };
      } catch (e) {
        /* TID is optional — carry on with elevation only. */
        $("sample-err").textContent = "Loaded without the TID grid (" + e.message + ").";
      }
    }
    setAutoRegion(r.name);
    uploadPending = false;          /* samples are never uploaded */
    showFiles();
    clearSampleSelection();
    card.classList.add("loaded");
    } catch (e) {
    $("sample-err").textContent = e.message;
  } finally {
    card.disabled = false;
    card.classList.remove("loading");
  }
}

async function flagIfMissing(r, card, btn) {
  try {
    var res = await fetch(sampleUrl(r.elev), { method: "HEAD" });
    if (res.status === 404) {
      card.classList.add("unavailable");
      btn.disabled = true;
    }
  } catch (e) { /* offline or file:// — let the click surface the error instead */ }
}

async function initSamples() {
  var grid = $("data-tiles");
  if (!grid) return;
  /* If the manifest cannot be read, the upload tile is left on its own
     rather than the whole step disappearing. */
  var manifest;
  try {
    var res = await fetch(sampleUrl("manifest.json"), { cache: "no-cache" });
    if (!res.ok) throw new Error(String(res.status));
    manifest = await res.json();
  } catch (e) { return; }

  var regions = (manifest && manifest.regions) || [];
  if (!regions.length) return;

  /* Replace only the sample tiles; the upload tile is markup, not generated. */
  Array.prototype.forEach.call(grid.querySelectorAll(".tile-sample"), function (n) { n.remove(); });

  regions.forEach(function (r) {
    if (!r || !r.id || !r.elev) return;
    var card = document.createElement("button");
    card.type = "button";
    card.className = "tile tile-sample";
    card.setAttribute("data-id", r.id);

    var thumb = document.createElement("span");
    thumb.className = "tile-thumb";
    if (r.thumb) {
      var img = document.createElement("img");
      img.src = sampleUrl(r.thumb);
      img.alt = "";
      img.loading = "lazy";
      thumb.appendChild(img);
    }

    /* Hidden until hover, so the resting tile shows only the region name. */
    var info = document.createElement("span");
    info.className = "tile-info";
    if (r.subtitle) {
      var sb = document.createElement("span");
      sb.textContent = r.subtitle;
      info.appendChild(sb);
    }
    if (r.bounds) {
      var bd = document.createElement("span");
      bd.className = "tile-bounds";
      bd.textContent = r.bounds;
      info.appendChild(bd);
    }
    thumb.appendChild(info);

    /* Label row + bold title under the image, as on the reference design. */
    var body = document.createElement("span");
    body.className = "tile-body";
    var meta = document.createElement("span");
    meta.className = "tile-meta";
    var kind = document.createElement("span");
    kind.textContent = "Sample region";
    var arrow = document.createElement("span");
    arrow.className = "tile-arrow";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "↗";
    meta.appendChild(kind);
    meta.appendChild(arrow);
    var nm = document.createElement("span");
    nm.className = "tile-name";
    nm.textContent = r.name || r.id;
    body.appendChild(meta);
    body.appendChild(nm);
    var tag = document.createElement("span");
    tag.className = "tile-tag"; tag.textContent = "Sample";
    body.appendChild(tag);

    card.appendChild(thumb);
    card.appendChild(body);
    /* Order: the upload tile (first in the markup), the user's recent
       sets, then the samples — samples always go last. */
    grid.appendChild(card);

    card.addEventListener("click", function () { loadSample(r, card); });
    flagIfMissing(r, card, card);
  });
}

/* ── Your recent data ─────────────────────────────────────────
   Sets the user uploaded in the last 7 days (the server applies the limit).
   Only their metadata is fetched to draw the tiles; a set's files are
   downloaded when its tile is clicked, then go through the same sniff() /
   `chosen` path as a sample. Entries are tagged `saved: true`: they are
   already stored, so opening the dashboard with them uploads nothing.  */
var RECENT_THUMB = "assets/thumbs/recent-data.webp";   /* generic picture for every set */
var recentReq = 0;

/* Downloads of recent sets follow three rules:
   1. last click wins: starting a download cancels the one still running;
   2. a download that finishes after the user chose something else (or
      opened the dashboard) never changes the selection or the settings;
   3. downloaded sets are kept for this page session (last 3 sets, up to
      ~150 MB), so picking one again is instant. Cleared on sign-in/out. */
var RECENT_CACHE_SETS = 3, RECENT_CACHE_BYTES = 150 * 1024 * 1024;
var recentCache = new Map();   /* group_id -> { sel: {elev, tid}, bytes }, oldest first */
var recentDl = null;           /* the download in progress: { gid, ctrl, card, prog } */
var selSeq = 0;                /* bumped whenever the user changes the data selection */

function recentCached(gid) { return recentCache.has(gid); }
function markCachedTiles() {
  Array.prototype.forEach.call(document.querySelectorAll(".tile-recent"), function (c) {
    var have = recentCache.has(c.getAttribute("data-group"));
    c.classList.toggle("is-cached", have);
    var ar = c.querySelector(".tile-arrow"); if (ar) ar.title = have ? "Downloaded: opens instantly" : "Downloads when you pick it";
  });
}
function cacheRecent(gid, sel, bytes) {
  recentCache.delete(gid); recentCache.set(gid, { sel: sel, bytes: bytes });
  var total = 0; recentCache.forEach(function (v) { total += v.bytes; });
  /* evict oldest first, but never the set just added */
  var it = recentCache.keys();
  while ((recentCache.size > RECENT_CACHE_SETS || total > RECENT_CACHE_BYTES) && recentCache.size > 1) {
    var k = it.next().value; if (k === gid) continue;
    total -= recentCache.get(k).bytes; recentCache.delete(k);
  }
  markCachedTiles();
}
function clearRecentCache() { recentCache.clear(); markCachedTiles(); }
function cancelRecentDownload() {
  var d = recentDl; if (!d) return;
  recentDl = null;
  try { d.ctrl.abort(); } catch (_) {}
  d.card.classList.remove("loading"); d.card.removeAttribute("aria-busy"); d.prog.hidden = true;
}

function isSavedSelection() { return !!((chosen.elev && chosen.elev.saved) || (chosen.tid && chosen.tid.saved)); }

function agoText(iso) {
  var d = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : d + " days ago";
}
function fmtBytes(n) { return !n ? "" : n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " KB" : (n / 1048576).toFixed(1) + " MB"; }

async function initRecent() {
  var grid = $("data-tiles"), req = ++recentReq;
  if (!grid || !window.apiFetch) return;
  var data = null;
  try {
    var res = await window.apiFetch(API_BASE_SURVEYS + "/api/surveys/recent/");
    if (res && res.ok) data = await res.json();
  } catch (e) { /* offline or signed out: the section simply stays hidden */ }
  if (req !== recentReq) return;                       /* a newer refresh won */
  var sets = (data && data.sets) || [];
  /* keep the tile that is currently in use marked as selected */
  var inUse = isSavedSelection() ? (chosen.elev && chosen.elev.savedGroup) : null;
  /* recent sets go right after the upload tile, before the samples,
     whichever of the two lists loads first */
  Array.prototype.forEach.call(grid.querySelectorAll(".tile-recent"), function (n) { n.remove(); });
  var before = grid.querySelector(".tile-sample");
  sets.forEach(function (st) { grid.insertBefore(recentTile(st, st.group_id === inUse), before); });
}

function recentTile(st, selected) {
  var elev = st.files.filter(function (f) { return f.role === "elevation"; })[0] || st.files[0];
  var hasTid = st.files.some(function (f) { return f.role === "tid"; });
  var card = document.createElement("button");
  card.type = "button";
  card.className = "tile tile-recent" + (selected ? " loaded" : "") + (recentCache.has(st.group_id) ? " is-cached" : "");
  card.setAttribute("data-group", st.group_id);

  var thumb = document.createElement("span");
  thumb.className = "tile-thumb recent-thumb";
  var img = document.createElement("img");
  img.src = RECENT_THUMB; img.alt = ""; img.loading = "lazy";
  img.addEventListener("error", function () { img.remove(); });   /* CSS fallback shows instead */
  thumb.appendChild(img);
  var badge = document.createElement("span");
  badge.className = "recent-badge";
  badge.textContent = hasTid ? "Elevation + TID" : "Elevation only";
  thumb.appendChild(badge);

  /* hover detail: the files, then the settings that session used */
  var info = document.createElement("span");
  info.className = "tile-info";
  function line(text, cls) { if (!text) return; var x = document.createElement("span"); if (cls) x.className = cls; x.textContent = text; info.appendChild(x); }
  st.files.forEach(function (f) { line((f.role === "tid" ? "TID " : "Elevation ") + f.name + (f.size ? " · " + fmtBytes(f.size) : ""), "tile-bounds recent-file"); });
  if (elev && elev.info) line(elev.info, "tile-bounds");
  var so = st.sonar || {}, sbits = [];
  if (so.frequency_khz) sbits.push(so.frequency_khz + " kHz");
  if (so.rx_beams) sbits.push(so.rx_beams + " beams");
  if (so.max_range_m) sbits.push(so.max_range_m + " m range");
  if (so.name || sbits.length) line((so.name ? so.name + (sbits.length ? ": " : "") : "") + sbits.join(" · "));
  var ve = st.vehicle || {};
  if (ve.depth_m || ve.speed_ms) line("Vehicle " + (ve.depth_m ? ve.depth_m + " m deep" : "") + (ve.depth_m && ve.speed_ms ? " · " : "") + (ve.speed_ms ? ve.speed_ms + " m/s" : ""));
  thumb.appendChild(info);
  var prog = document.createElement("span");
  prog.className = "recent-progress"; prog.hidden = true;
  thumb.appendChild(prog);

  var body = document.createElement("span");
  body.className = "tile-body";
  var meta = document.createElement("span");
  meta.className = "tile-meta";
  var kind = document.createElement("span");
  var left = Math.ceil((Date.parse(st.expires_at) - Date.now()) / 86400000);
  kind.textContent = "Uploaded " + agoText(st.uploaded_at) + (left <= 2 ? " · " + (left <= 1 ? "last day" : left + " days left") : "");
  kind.title = "Listed here until " + new Date(st.expires_at).toLocaleDateString();
  var arrow = document.createElement("span");
  arrow.className = "tile-arrow"; arrow.setAttribute("aria-hidden", "true"); arrow.textContent = "↗";
  meta.appendChild(kind); meta.appendChild(arrow);
  var nm = document.createElement("span");
  nm.className = "tile-name";
  /* no region name given: fall back to the file name, without its extension */
  nm.textContent = st.region || (elev && elev.name ? elev.name.replace(/\.[^.]+$/, "") : "") || "Your data";
  if (!st.region && elev) nm.title = elev.name;
  body.appendChild(meta); body.appendChild(nm);
  var tag = document.createElement("span");
  tag.className = "tile-tag"; tag.textContent = "You";
  body.appendChild(tag);

  card.appendChild(thumb); card.appendChild(body);
  arrow.title = recentCache.has(st.group_id) ? "Downloaded: opens instantly" : "Downloads when you pick it";
  card.addEventListener("click", function () { loadRecent(st, card, prog); });
  return card;
}

/* Put back the echosounder and vehicle settings a set was used with.
   A model that already has exactly those values is selected; otherwise a
   custom model is made from them (once: picking the set again reuses it).
   Older uploads without complete sonar values leave the selection alone. */
var SONAR_META = { "p-freq": "frequency_khz", "p-along": "along_track_deg", "p-cross": "across_track_deg",
                   "p-beams": "rx_beams", "p-range": "max_range_m", "p-rating": "depth_rating_m",
                   "p-ping": "ping_cap_hz", "p-sound": "sound_speed_ms" };
function restoreSessionSettings(st) {
  var so = st.sonar || {}, vals = {}, done = [];
  var complete = SONAR_IDS.every(function (k) { var x = Number(so[SONAR_META[k]]); vals[k] = x; return isFinite(x) && x > 0; });
  if (complete) {
    var hit = sonarModels.filter(function (m) { return sameVals(m.vals, vals); });
    /* prefer the model it was saved under, if that one still matches */
    var pick = hit.filter(function (m) { return so.name && m.name === so.name; })[0] || hit[0];
    if (!pick) {
      var day = new Date(st.uploaded_at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
      customSeq++;
      pick = { id: "custom-" + Date.now().toString(36) + customSeq, preset: false,
               name: (so.name || "Saved settings") + " · " + day, vals: copyVals(vals) };
      sonarModels.push(pick);
      buildSonarCards();
    }
    selectSonar(pick.id);
    done.push("echosounder " + pick.name);
  }
  var ve = st.vehicle || {}, dep = Number(ve.depth_m), spd = Number(ve.speed_ms);
  if (isFinite(dep) && dep > 0) { $("inp-depth").value = Math.min(dep, VEH_MAX_DEPTH); done.push("depth " + $("inp-depth").value + " m"); }
  if (isFinite(spd) && spd > 0) { $("inp-speed").value = spd; done.push("speed " + spd + " m/s"); }
  var note = $("recent-note");
  if (note) note.textContent = done.length ? "Restored the settings this data was used with: " + done.join(", ") + "." : "";
}

/* download one stored file, reporting progress on the tile */
async function fetchSaved(f, onBytes, signal) {
  var res = await fetch(f.url, { signal: signal });
  if (!res.ok) throw new Error(f.name + " could not be downloaded (" + res.status + ")");
  var total = +res.headers.get("content-length") || f.size || 0;
  if (!res.body || !res.body.getReader) { var b = await res.blob(); onBytes(b.size, total); return new File([b], f.name, { type: "application/octet-stream" }); }
  var reader = res.body.getReader(), parts = [], got = 0;
  for (;;) {
    var r = await reader.read();
    if (r.done) break;
    parts.push(r.value); got += r.value.length; onBytes(got, total);
  }
  return new File(parts, f.name, { type: "application/octet-stream" });
}

/* Make a set the selection (from a fresh download or from the cache). */
function applyRecent(st, card, sel) {
  selSeq++;
  chosen = { elev: sel.elev, tid: sel.tid };
  setAutoRegion(st.region || "");
  restoreSessionSettings(st);
  uploadPending = false;              /* already stored: nothing to upload */
  showFiles();
  clearSampleSelection();
  card.classList.add("loaded");
}
async function loadRecent(st, card, prog) {
  var gid = st.group_id;
  if (recentDl && recentDl.gid === gid) return;          /* already on its way */
  $("recent-err").textContent = ""; $("sample-err").textContent = ""; $("setup-err").textContent = "";
  var rn = $("recent-note"); if (rn) rn.textContent = "";
  hideDataAlert();
  cancelRecentDownload();                                  /* rule 1 */
  var hit = recentCache.get(gid);
  if (hit) {                                               /* rule 3: instant */
    recentCache.delete(gid); recentCache.set(gid, hit);    /* most recently used */
    applyRecent(st, card, hit.sel);
    return;
  }
  var mine = { gid: gid, ctrl: new AbortController(), card: card, prog: prog }, seq0 = selSeq;
  recentDl = mine;
  card.classList.add("loading"); card.setAttribute("aria-busy", "true");
  prog.hidden = false; prog.textContent = "Preparing…";
  try {
    var res = await window.apiFetch(API_BASE_SURVEYS + "/api/surveys/sets/" + encodeURIComponent(gid) + "/download/", { signal: mine.ctrl.signal });
    if (!res || !res.ok) {
      var msg = "This data could not be opened.";
      try { var j = await res.json(); if (j && j.error) msg = j.error; } catch (_) {}
      if (res && res.status === 404) initRecent();      /* it has expired: refresh the row */
      throw new Error(msg);
    }
    var links = (await res.json()).files || [];
    var grand = links.reduce(function (a, f) { return a + (f.size || 0); }, 0), done = 0;
    var next = { elev: null, tid: null };
    for (var i = 0; i < links.length; i++) {
      var f = links[i], base = done;
      var file = await fetchSaved(f, function (got, total) {
        var all = grand || total; prog.textContent = all ? "Downloading " + Math.min(99, Math.round((base + got) / all * 100)) + "%" : "Downloading…";
      }, mine.ctrl.signal);
      done += file.size;
      var sn = await sniff(file);
      var entry = { file: file, kind: sn.kind, info: sn.info, fmt: sn.fmt, geo: sn.geo,
                    key: "saved:" + gid + ":" + sn.kind, saved: true, savedGroup: gid };
      if (f.role === "tid" && sn.kind !== "tid") throw new Error(f.name + " is not a TID grid.");
      if (f.role === "elevation" && sn.kind !== "elev") throw new Error(f.name + " is not an elevation grid.");
      next[sn.kind] = entry;
    }
    if (!next.elev) throw new Error("The elevation grid of this set is missing.");
    cacheRecent(gid, next, done);                          /* rule 3 */
    /* rule 2: only if this is still the latest request and nothing else was
       chosen meanwhile, and the setup screen is still open */
    if (recentDl === mine && selSeq === seq0 && !$("setup").hidden) applyRecent(st, card, next);
  } catch (e) {
    if (e && e.name === "AbortError") return;              /* cancelled by a newer choice */
    if (recentDl === mine) $("recent-err").textContent = e.message;
  } finally {
    if (recentDl === mine) recentDl = null;
    if (!recentDl || recentDl.card !== card) { card.classList.remove("loading"); card.removeAttribute("aria-busy"); prog.hidden = true; }
  }
}

$("btn-open").addEventListener("click", async function () {
  $("setup-err").textContent = "";
  selSeq++;   /* rule 2: a set still downloading is kept for later, never applied now */

  if (!chosen.elev) {
    setSetupTab("data");
    showDataAlert("Add an elevation grid first \u2014 click the + tile to choose your files, or pick one of the sample regions.");
    return;
  }

  /* Sample data is never stored, and re-opening the dashboard after only
     changing sonar parameters sends nothing. Either way there is nothing
     to consent to, so the terms are shown exactly when data will be saved. */
  var usingSample = window.mbesIsSampleSession(chosen);
  var willUpload  = !usingSample && uploadPending;
  if (willUpload) {
    var agreed = await window.mbesEnsureConsent();
    if (!agreed) {
      $("setup-err").textContent =
        "You need to accept the data-usage terms to open the dashboard. " +
        "If the dialog did not appear, check your connection and try again.";
      return;
    }
  }

  try {
    applySonar();
    var key = chosen.elev.key + "|" + (chosen.tid ? chosen.tid.key : "");
    if (key !== dataKey) { await loadRegion(); }
    else { stopSim(); applyPlaces(); buildBase(); if (zonePlan() && zoneClosed) missionRegen(); else { if (zoneClosed) msStale = true; buildRoute(); } requestDraw(); }
    $("loading").hidden = true; $("setup").hidden = true; setSizes(); refreshPanels();
    /* The setup screen is gone now, so anything loadRegion had to say goes
       to the dashboard's message line, and stays long enough to read. */
    if (loadNote) mbesNotify("Note: " + loadNote, { kind: "warn", key: "loadnote", ms: 15000, scope: "dash" });

    /* Push this session's grids + parameters to the backend.
       Deliberately not awaited: the dashboard stays responsive.
       Skipped entirely for sample regions. */
    /* Claim the pending upload before awaiting it, so re-opening the
       dashboard while it is still in flight cannot start a second one.
       A failure hands the claim back and the next open retries. */
    if (willUpload) uploadPending = false;
    if (willUpload) window.mbesUploadSession(chosen, {
      region: $("in-region").value.trim(),
      sonar: {
        name:            activeModel().name,
        frequency_khz:   parseFloat($("p-freq").value) || null,
        along_track_deg: ALONG_DEG,
        across_track_deg: CROSS_DEG,
        rx_beams:        NUM_BEAMS,
        max_range_m:     MAX_RANGE,
        depth_rating_m:  VEH_MAX_DEPTH,
        ping_cap_hz:     PING_MAX,
        sound_speed_ms:  V_SOUND,
      },
      vehicle: { depth_m: vehicleDepth(), speed_ms: vehicleSpeed() },
      client: {
        opened_at: new Date().toISOString(),
        timezone: (Intl.DateTimeFormat().resolvedOptions().timeZone || ""),
        user_agent: navigator.userAgent,
      },
    }).then(function (saved) {
      if (!saved) uploadPending = true;
    });

  } catch (err) { $("loading").hidden = true; $("setup-err").textContent = err.message; console.error(err); }
});
/* What the route and the map depend on from the setup page: the sonar
   values (applySonar) and the place names. Taken when setup opens, so that
   "Back to dashboard" rebuilds only if something really changed. */
function setupKey() {
  return JSON.stringify([CROSS_DEG, ALONG_DEG, NUM_BEAMS, MAX_RANGE, VEH_MAX_DEPTH, PING_MAX, V_SOUND, vehicleDepth()]);
}
function placesKey() { return $("chk-builtin").checked + "|" + JSON.stringify(placesCustom); }
var setupSnap = null;
$("btn-setup").addEventListener("click", function () { setupSnap = grid ? { sonar: setupKey(), places: placesKey() } : null; $("setup").hidden = false; $("btn-setup-cancel").hidden = !grid; initRecent(); });
/* sonar edits apply live, so the panels and the readout catch up on return;
   when the sonar changed, the route (heat colours, usable %, swath) and a
   zone plan (line spacing follows the swath) are rebuilt as "Open
   dashboard" does. Nothing changed: the simulation keeps its progress. */
$("btn-setup-cancel").addEventListener("click", function () {
  $("setup").hidden = true;
  if (!grid) return;
  applySonar();
  var snap = setupSnap; setupSnap = null;
  var sonarChanged = !snap || snap.sonar !== setupKey(), placesChanged = !snap || snap.places !== placesKey();
  if (placesChanged) applyPlaces();
  if (sonarChanged) { stopSim(); buildBase(); if (zonePlan() && zoneClosed) missionRegen(); else { if (zoneClosed) msStale = true; buildRoute(); } }
  if (sonarChanged || placesChanged) requestDraw();
  refreshPanels();
});

/* ── Left tool rail ──────────────────────────────────────────
   The dashboard panels live behind icons now. Opening one widens the
   dock; #v3d and #ms-summary follow it through --left-offset, which is
   measured rather than hard-coded so it stays right at every breakpoint. */
var MAX_OPEN_TOOLS = 2;          /* two panels may be open at once */
var openTools = ["panel"];       /* longest-open first */

function syncDockOffset() {
  var dock = $("leftdock");
  if (!dock) return;
  var w = dock.getBoundingClientRect().width;
  wrap.style.setProperty("--left-offset", Math.round(10 + w + 10) + "px");
}

/* Legend strip: centred between the rail and the map's right edge (or the
   Side views card), whatever is open in the left column. It slides right
   only when its box would actually overlap the open tool panels, and
   narrows down to its minimum width before giving up (then it stays put,
   drawn above them). Phones lay it out in mobile-map.css instead. */
var LEGEND_GAP = 12, LEGEND_MAX_W = 500, V3D_MIN_W = 340;
function visEl(el) { return !!el && !el.hidden && el.offsetParent !== null; }
/* The 3D panel (desktop) runs from the left dock to the map's right edge,
   or to the Side views card while that is open (CSS). If even its minimum
   width does not fit there, it starts further left, over the map, rather
   than shrinking: --v3d-left. */
function place3d() {
  var v = $("v3d");
  if (!v) return;
  var phone = window.matchMedia("(max-width: 640px)").matches || document.documentElement.classList.contains("mmap-on");
  if (phone || v.hidden) { wrap.style.removeProperty("--v3d-left"); return; }
  var w = wrap.getBoundingClientRect(), sv = $("sv-panel"), rail = $("toolrail");
  var lo = parseFloat(getComputedStyle(wrap).getPropertyValue("--left-offset")) || 76;
  var hi = visEl(sv) ? sv.getBoundingClientRect().left - w.left - 10 : w.width - 10;
  var floor = visEl(rail) ? rail.getBoundingClientRect().right - w.left + 10 : 10;
  var ly = $("layers");
  wrap.style.setProperty("--v3d-big-top", (visEl(ly) ? Math.round(ly.getBoundingClientRect().bottom - w.top + 10) : 10) + "px");
  if (hi - lo >= V3D_MIN_W) wrap.style.removeProperty("--v3d-left");
  else wrap.style.setProperty("--v3d-left", Math.round(Math.max(floor, hi - V3D_MIN_W)) + "px");
}
/* While the 3D panel sits at the bottom of the map, the legend folds into
   a small chip at the bottom-left; a click opens the strip above it. */
var legendChip = null;
function ensureLegendChip(dock) {
  if (legendChip) return legendChip;
  legendChip = document.createElement("button");
  legendChip.type = "button"; legendChip.className = "lg-chip";
  legendChip.setAttribute("aria-expanded", "false");
  legendChip.title = "Show the map legend";
  legendChip.innerHTML = '<span class="lg-chip-bar" aria-hidden="true"></span>Legend';
  legendChip.addEventListener("click", function () {
    var open = dock.classList.toggle("lg-open");
    legendChip.setAttribute("aria-expanded", String(open));
    legendChip.title = open ? "Fold the map legend" : "Show the map legend";
    placeLegend();
  });
  document.addEventListener("pointerdown", function (e) {
    if (dock.classList.contains("lg-open") && !dock.contains(e.target)) { dock.classList.remove("lg-open"); legendChip.setAttribute("aria-expanded", "false"); legendChip.title = "Show the map legend"; }
  });
  dock.appendChild(legendChip);
  return legendChip;
}
function placeLegend() {
  place3d();
  var dock = $("legend-dock"), strip = dock && dock.querySelector(".legend-strip");
  if (!dock || !strip) return;
  function clear() { dock.style.left = dock.style.right = dock.style.width = dock.style.bottom = ""; dock.classList.remove("lg-compact", "lg-open"); }
  if (window.matchMedia("(max-width: 640px)").matches || document.documentElement.classList.contains("mmap-on")) return clear();
  var w = wrap.getBoundingClientRect(), v3 = $("v3d");
  var vis = visEl;
  if (vis(v3) && !v3.classList.contains("big") && !v3.classList.contains("moved")) {
    var chip = ensureLegendChip(dock), vr = v3.getBoundingClientRect(), tp0 = $("toolpanels");
    dock.classList.add("lg-compact");
    var cw = chip.offsetWidth || 96, ch = chip.offsetHeight || 32;
    /* bottom-left corner, above the scale bar; else just above the 3D panel */
    var cx = 10, cb = 40, ok = cx + cw + LEGEND_GAP <= vr.left - w.left;
    if (ok && vis(tp0)) { var tr = tp0.getBoundingClientRect(); if (tr.left - w.left < cx + cw && tr.bottom > w.bottom - cb - ch - LEGEND_GAP) ok = false; }
    if (!ok) { cx = Math.max(10, vr.left - w.left); cb = w.bottom - vr.top + 8; }
    dock.style.right = "auto";
    dock.style.left = Math.round(cx) + "px";
    dock.style.bottom = Math.round(cb) + "px";
    dock.style.width = Math.round(Math.max(Math.min(300, w.width - cx - 10), Math.min(LEGEND_MAX_W, w.width - cx - 10))) + "px";
    return;
  }
  dock.classList.remove("lg-compact", "lg-open"); dock.style.bottom = "";
  var s = strip.getBoundingClientRect();
  if (!s.height) return;                         /* hidden (big 3D view) */
  function hits(r) { return r.width > 0 && r.top < s.bottom + LEGEND_GAP && r.bottom > s.top - LEGEND_GAP; }
  var rail = $("toolrail"), tp = $("toolpanels"), sv = $("sv-panel");
  var lo = (vis(rail) ? rail.getBoundingClientRect().right : w.left) + LEGEND_GAP;
  var hi = w.right - 10;
  var minW = Math.min(300, window.innerWidth - 32);
  var width = Math.max(minW, Math.min(LEGEND_MAX_W, hi - lo));
  var x = lo + (hi - lo - width) / 2;            /* the resting place */
  /* the free band left by whatever the legend's row would touch */
  var a = lo, b = hi;
  if (vis(tp)) { var t = tp.getBoundingClientRect(); if (hits(t)) a = Math.max(a, t.right + LEGEND_GAP); }
  if (vis(sv)) { var r = sv.getBoundingClientRect(); if (hits(r)) b = Math.min(b, r.left - LEGEND_GAP); }
  if (x < a || x + width > b) {
    if (b - a >= width) x = Math.min(Math.max(x, a), b - width);   /* slide just clear */
    else if (b - a >= minW) { width = b - a; x = a; }             /* narrow to fit */
    /* no room at all: stay centred, drawn above the panels */
  }
  dock.style.right = "auto";
  dock.style.left = Math.round(x - w.left) + "px";
  dock.style.width = Math.round(width) + "px";
}
(function () {
  var t = 0;
  function soon() { clearTimeout(t); t = setTimeout(placeLegend, 30); }
  window.addEventListener("resize", soon);
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(soon);
    ["toolpanels", "toolrail", "sv-panel", "v3d", "map-wrap"].forEach(function (id) { if ($(id)) ro.observe($(id)); });
  }
  if (window.MutationObserver) {
    var mo = new MutationObserver(soon);
    ["toolpanels", "sv-panel", "v3d", "legend-dock"].forEach(function (id) {
      if ($(id)) mo.observe($(id), { attributes: true, attributeFilter: ["hidden", "class"] });
    });
    if ($("toolpanels")) mo.observe($("toolpanels"), { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] });
  }
  setTimeout(placeLegend, 0);
  /* the 3D canvas follows its panel's size */
  if (window.ResizeObserver && $("cv-3d")) new ResizeObserver(function () { request3d(); }).observe($("cv-3d"));
})();

function renderTools() {
  Array.prototype.forEach.call(document.querySelectorAll("#toolpanels > .card:not(.sub-card)"), function (c) {
    c.hidden = openTools.indexOf(c.id) < 0;
  });
  Array.prototype.forEach.call(document.querySelectorAll(".rail-btn[data-panel]"), function (b) {
    b.setAttribute("aria-pressed", String(openTools.indexOf(b.getAttribute("data-panel")) >= 0));
  });
  $("toolpanels").hidden = openTools.length === 0;
  requestAnimationFrame(function () {
    syncDockOffset();
    placeLegend();
    /* A canvas that was hidden has no size, so redraw once it is visible. */
    if (openTools.length) refreshPanels();
    queueLayers(UI_LAYER);
  });
}

/* Clicking an open tool closes it; opening a third pushes out the one
   that has been open longest, so at most two are ever shown. */
function toggleTool(id) {
  var i = openTools.indexOf(id);
  if (i >= 0) openTools.splice(i, 1);
  else {
    openTools.push(id);
    while (openTools.length > MAX_OPEN_TOOLS) openTools.shift();
  }
  if (widthDraft && openTools.indexOf("mission") < 0) endWidthEditor();
  renderTools();
}

/* Make sure a tool is open (no toggle). If that pushes one out, Survey
   controls stays, as its waypoint count is what asks for the Mission planner. */
function openTool(id) {
  if (openTools.indexOf(id) < 0) {
    openTools.push(id);
    while (openTools.length > MAX_OPEN_TOOLS) {
      var k = 0; while (k < openTools.length - 1 && (openTools[k] === "panel" || openTools[k] === id)) k++;
      openTools.splice(k, 1);
    }
  }
  renderTools();
}
Array.prototype.forEach.call(document.querySelectorAll(".rail-btn[data-panel]"), function (b) {
  b.addEventListener("click", function () { toggleTool(b.getAttribute("data-panel")); });
});
renderTools();

/* ── Movable panels ─────────────────────────────────────────────
   The Mission summary and the 3D view are dragged by their title bar to
   clear the view; they stay inside the map area, keep their size, and keep
   the place you gave them while hidden. Double-click the title bar to put
   one back. Buttons, inputs and switches in the bar work as before. */
function makeMovable(card, handle, opt) {
  opt = opt || {};
  handle.classList.add("drag-handle");
  handle.title = "Drag to move \u00b7 double-click to put back";
  var st = null;
  function bounds() { return wrap.getBoundingClientRect(); }
  function place(x, y) {
    var b = bounds(), w = card.offsetWidth, h = card.offsetHeight;
    x = Math.min(Math.max(0, x), Math.max(0, b.width - w));
    y = Math.min(Math.max(0, y), Math.max(0, b.height - h));
    card.style.left = Math.round(x) + "px"; card.style.top = Math.round(y) + "px";
  }
  function interactive(t) { return t.closest && t.closest("button, input, select, textarea, a, label, .seg, .info"); }
  handle.addEventListener("pointerdown", function (e) {
    if (e.button !== 0 || interactive(e.target) || (opt.can && !opt.can())) return;
    var b = bounds(), r = card.getBoundingClientRect();
    /* fix the size first: it may come from left/right/bottom rules */
    card.style.width = r.width + "px"; if (opt.keepHeight) card.style.height = r.height + "px";
    card.classList.add("moved", "dragging");
    st = { dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId };
    place(r.left - b.left, r.top - b.top);
    try { handle.setPointerCapture(e.pointerId); } catch (_) {}
    e.preventDefault();
  });
  handle.addEventListener("pointermove", function (e) {
    if (!st || e.pointerId !== st.id) return;
    var b = bounds(); place(e.clientX - b.left - st.dx, e.clientY - b.top - st.dy);
  });
  function end(e) {
    if (!st || (e && e.pointerId !== st.id)) return;
    st = null; card.classList.remove("dragging");
    if (opt.onMove) opt.onMove();
  }
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
  handle.addEventListener("lostpointercapture", end);
  function reset() {
    ["left", "top", "width", "height"].forEach(function (k) { card.style[k] = ""; });
    card.classList.remove("moved", "dragging");
    if (opt.onMove) opt.onMove();
  }
  handle.addEventListener("dblclick", function (e) { if (!interactive(e.target)) reset(); });
  /* a smaller window must not strand a moved panel off screen */
  window.addEventListener("resize", function () {
    if (card.classList.contains("moved") && !card.hidden) place(parseFloat(card.style.left) || 0, parseFloat(card.style.top) || 0);
  });
  return { reset: reset };
}
var msMove = makeMovable($("ms-summary"), $("ms-summary").querySelector(".card-head"));
var v3dMove = makeMovable($("v3d"), $("v3d").querySelector(".head"), {
  keepHeight: true,
  can: function () { return !$("v3d").classList.contains("big"); },   /* the enlarged view fills the area */
  onMove: function () { request3d(); },
});

/* Neat scrolling in the tool column: a thin bar (CSS), room for it only
   while it is needed, and a fade at whichever edge has more to see. */
(function () {
  var tp = $("toolpanels"); if (!tp) return;
  function upd() {
    var more = tp.scrollHeight - tp.clientHeight > 2;
    tp.classList.toggle("scrolls", more);
    tp.classList.toggle("fade-t", more && tp.scrollTop > 2);
    tp.classList.toggle("fade-b", more && tp.scrollHeight - tp.scrollTop - tp.clientHeight > 2);
  }
  tp.addEventListener("scroll", upd, { passive: true });
  if (window.ResizeObserver) { var ro = new ResizeObserver(upd); ro.observe(tp); Array.prototype.forEach.call(tp.children, function (c) { ro.observe(c); }); }
  if (window.MutationObserver) new MutationObserver(upd).observe(tp, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class"] });
  window.addEventListener("resize", upd);
  upd();
})();

/* Rail buttons with data-toggle open a panel on the right-hand side. They
   are plain on/off switches, separate from openTools, so they never count
   towards MAX_OPEN_TOOLS or push a left panel out. Hidden until clicked. */
function setRailToggle(id, on) {
  var card = $(id), b = document.querySelector('.rail-btn[data-toggle="' + id + '"]');
  if (!card) return;
  card.hidden = !on;
  if (b) b.setAttribute("aria-pressed", String(on));
  /* a canvas that was hidden has no size, so redraw once it is visible */
  if (on) requestAnimationFrame(function () { refreshPanels(); });
}
Array.prototype.forEach.call(document.querySelectorAll(".rail-btn[data-toggle]"), function (b) {
  var id = b.getAttribute("data-toggle");
  b.addEventListener("click", function () { setRailToggle(id, $(id).hidden); });
});
$("sv-close").addEventListener("click", function () { setRailToggle("sv-panel", false); });

/* ── Setup screen chrome ─────────────────────────────────────
   Setup covers the map, so the stats bar has nothing to report and the
   Setup button has nothing to open. An observer drives this so it stays
   correct whoever toggles #setup — app.js here, or auth.js on sign-in. */
function syncSetupChrome() {
  var open = !$("setup").hidden;
  var st = $("stats");     if (st) st.hidden = open;
  var bs = $("btn-setup"); if (bs) bs.hidden = open;
  requestAnimationFrame(function () { setSizes(); });
}
new MutationObserver(syncSetupChrome).observe($("setup"), { attributes: true, attributeFilter: ["hidden"] });
syncSetupChrome();

/* ── Setup tabs ──────────────────────────────────────────────
   The setup screen is three steps: the grids, which echosounder, then
   its parameters. All three panes stay in the DOM so existing element
   lookups keep working — only visibility changes. */
function setSetupTab(name) {
  Array.prototype.forEach.call(document.querySelectorAll(".setup-pane"), function (pane) {
    pane.hidden = pane.getAttribute("data-tab") !== name;
  });
  Array.prototype.forEach.call(document.querySelectorAll(".setup-tab"), function (b) {
    b.setAttribute("aria-selected", String(b.getAttribute("data-tab") === name));
  });
  var sc = $("setup"); if (sc) sc.scrollTop = 0;
  updateSetupNext();
}
Array.prototype.forEach.call(document.querySelectorAll(".setup-tab"), function (b) {
  b.addEventListener("click", function () { setSetupTab(b.getAttribute("data-tab")); });
});

/* ── Echosounder models ──────────────────────────────────────
   The Echosounder step lists models: the presets below, plus any custom
   ones made in this session. Each card selects its model; the pencil opens
   the parameter editor beside it. Models (custom ones and any edits to a
   preset) are kept for the browser session, so a refresh does not lose
   them. Only models with published figures belong in SONAR_PRESETS. */
var SONAR_PRESETS = [
  {
    id: "cerulean-240-16",
    name: "Cerulean Surveyor 240-16",
    sub: "240 kHz · 16-element receive array",
    thumb: "assets/sonar/240_16_thumb.jpg",
    vals: { "p-freq": 240, "p-along": 4, "p-cross": 80, "p-beams": 16,
            "p-range": 100, "p-rating": 300, "p-ping": 10, "p-sound": 1500 },
  },
];
var PENCIL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M14.5 6.5l3 3"/></svg>';
var SONAR_IDS = ["p-freq", "p-along", "p-cross", "p-beams", "p-range", "p-rating", "p-ping", "p-sound"];

/* Generic thumbnail for custom models: a transducer over a multibeam
   swath. Inline SVG so it follows the light/dark theme. */
var genericSeq = 0;
function genericSonarSVG() {
  var g = "sgf" + (++genericSeq), rays = "";
  for (var i = 0; i <= 8; i++) {
    var a = (-40 + i * 10) * Math.PI / 180;
    rays += '<line x1="160" y1="150" x2="' + (160 + Math.sin(a) * 128).toFixed(1) +
            '" y2="' + (150 + Math.cos(a) * 128).toFixed(1) + '"/>';
  }
  return '<svg class="sonar-generic" viewBox="0 0 320 320" aria-hidden="true">' +
    '<defs><linearGradient id="' + g + '" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="currentColor" stop-opacity=".42"/>' +
    '<stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>' +
    '<path d="M160 150 L77.7 248 A128 128 0 0 0 242.3 248 Z" fill="url(#' + g + ')"/>' +
    '<g class="sg-rays">' + rays + '</g>' +
    '<path class="sg-bed" d="M28 268 C78 254 118 284 170 270 S258 258 292 274"/>' +
    '<path class="sg-cable" d="M108 126 C84 126 76 98 46 92"/>' +
    '<rect class="sg-body" x="108" y="104" width="104" height="46" rx="11"/>' +
    '<rect class="sg-plate" x="120" y="94" width="80" height="14" rx="6"/>' +
    '<circle class="sg-led" cx="196" cy="127" r="4"/></svg>';
}

function sameVals(a, b) {
  return SONAR_IDS.every(function (k) { return Number(a[k]) === Number(b[k]); });
}
function copyVals(v) { var o = {}; SONAR_IDS.forEach(function (k) { o[k] = Number(v[k]); }); return o; }

var sonarModels = SONAR_PRESETS.map(function (p) {
  return { id: p.id, name: p.name, sub: p.sub, thumb: p.thumb, preset: true,
           base: copyVals(p.vals), vals: copyVals(p.vals) };
});
var activeSonar = sonarModels[0].id, sonarEditId = null, customSeq = 0;

function sonarById(id) { for (var i = 0; i < sonarModels.length; i++) if (sonarModels[i].id === id) return sonarModels[i]; return null; }
function activeModel() { return sonarById(activeSonar) || sonarModels[0]; }

function saveSonarSession() {
  try {
    sessionStorage.setItem("mbesSonarModels", JSON.stringify({
      active: activeSonar, seq: customSeq,
      models: sonarModels.map(function (m) { return { id: m.id, name: m.name, preset: m.preset, vals: m.vals }; }),
    }));
  } catch (e) {}
}
function loadSonarSession() {
  try {
    var o = JSON.parse(sessionStorage.getItem("mbesSonarModels") || "null");
    if (!o || !o.models) return;
    o.models.forEach(function (m) {
      if (m.preset) { var p = sonarById(m.id); if (p) p.vals = copyVals(m.vals); }
      else sonarModels.push({ id: m.id, name: m.name, preset: false, vals: copyVals(m.vals) });
    });
    customSeq = o.seq || 0;
    if (sonarById(o.active)) activeSonar = o.active;
  } catch (e) {}
}

function writeFields(vals) { SONAR_IDS.forEach(function (k) { if ($(k)) $(k).value = vals[k]; }); }
function readFields() {
  var o = {};
  SONAR_IDS.forEach(function (k) { var v = parseFloat($(k).value); o[k] = isFinite(v) ? v : activeModel().vals[k]; });
  return o;
}

function specLine(v) {
  return v["p-freq"] + " kHz · " + v["p-beams"] + " beams · " + v["p-cross"] + "° swath · " + v["p-range"] + " m";
}

function selectSonar(id) {
  activeSonar = id;
  writeFields(activeModel().vals);
  applySonar();
  refreshSonarCards();
  saveSonarSession();
}

/* The round → button above the footer goes on to the Echosounder step.
   Choosing a tile never moves on by itself, so the user can look at the
   choice, download another recent set, or set the options first. */
function updateSetupNext() {
  var nx = $("btn-setup-next"); if (!nx) return;
  var pane = document.querySelector('.setup-pane[data-tab="data"]');
  nx.hidden = !pane || pane.hidden;
  nx.disabled = !chosen.elev;
}
$("btn-setup-next").addEventListener("click", function () { if (chosen.elev) setSetupTab("sonar"); });

function buildSonarCards() {
  var g = $("sonar-grid"), editor = $("sonar-editor");
  if (!g) return;
  Array.prototype.forEach.call(g.querySelectorAll(".sonar-card"), function (n) { n.remove(); });

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function body(kindText, arrowText, nameText) {
    var bd = el("span", "tile-body"), meta = el("span", "tile-meta");
    var arrow = el("span", "tile-arrow", arrowText);
    arrow.setAttribute("aria-hidden", "true");
    meta.appendChild(el("span", "tile-kind", kindText));
    meta.appendChild(arrow);
    bd.appendChild(meta);
    bd.appendChild(el("span", "tile-name", nameText));
    return bd;
  }

  sonarModels.forEach(function (m) {
    /* A div, not a button: it holds the pencil button, and nesting buttons
       is invalid. role/tabindex/keydown restore button behaviour. */
    var card = el("div", "tile sonar-card");
    card.setAttribute("role", "button");
    card.setAttribute("tabindex", "0");
    card.setAttribute("data-sonar", m.id);

    var thumb = el("span", "tile-thumb " + (m.thumb ? "photo" : "generic"));
    if (m.thumb) {
      var img = el("img");
      img.src = m.thumb; img.alt = ""; img.loading = "lazy";
      thumb.appendChild(img);
    } else {
      thumb.insertAdjacentHTML("beforeend", genericSonarSVG());
    }
    var info = el("span", "tile-info");
    if (m.sub) info.appendChild(el("span", null, m.sub));
    info.appendChild(el("span", "tile-specs", specLine(m.vals)));
    thumb.appendChild(info);

    var ed = el("button", "sonar-edit");
    ed.type = "button";
    ed.title = "Edit parameters";
    ed.setAttribute("aria-label", "Edit " + m.name + " parameters");
    ed.innerHTML = PENCIL_SVG;

    card.appendChild(ed);
    card.appendChild(thumb);
    card.appendChild(body(m.preset ? "Echosounder" : "Custom", "↗", m.name));

    card.addEventListener("click", function () { if (!sonarEditId) selectSonar(m.id); });
    card.addEventListener("keydown", function (e) {
      if (e.target !== card || sonarEditId) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectSonar(m.id); }
    });
    ed.addEventListener("click", function (e) { e.stopPropagation(); openSonarEditor(m.id); });
    g.insertBefore(card, editor);
  });

  /* "+": the same dashed well and round + as the upload tile */
  var add = el("button", "tile tile-upload sonar-card sonar-add");
  add.type = "button";
  add.setAttribute("data-sonar", "add");
  var well = el("span", "tile-thumb"), plus = el("span", "tile-plus", "+");
  plus.setAttribute("aria-hidden", "true");
  well.appendChild(plus);
  add.appendChild(well);
  add.appendChild(body("Custom", "+", "Add your own echosounder"));
  add.addEventListener("click", addCustomSonar);
  g.insertBefore(add, editor);
  refreshSonarCards();
}

/* Selection, "edited" marks and names, without rebuilding the cards. */
function refreshSonarCards() {
  Array.prototype.forEach.call(document.querySelectorAll(".sonar-card[data-sonar]"), function (c) {
    var m = sonarById(c.getAttribute("data-sonar"));
    if (!m) return;
    var on = m.id === activeSonar;
    c.setAttribute("aria-pressed", String(on));
    c.classList.toggle("active", m.id === sonarEditId);
    var kind = c.querySelector(".tile-kind"), name = c.querySelector(".tile-name"), spec = c.querySelector(".tile-specs");
    if (kind) kind.textContent = m.preset ? (sameVals(m.vals, m.base) ? "Echosounder" : "Echosounder · edited") : "Custom";
    if (name) name.textContent = m.name;
    if (spec) spec.textContent = specLine(m.vals);
  });
}

function addCustomSonar() {
  customSeq++;
  var m = { id: "custom-" + Date.now().toString(36) + customSeq, preset: false,
            name: "Custom echosounder " + customSeq, vals: copyVals(activeModel().vals) };
  sonarModels.push(m);
  buildSonarCards();
  openSonarEditor(m.id);
}

/* ── Editor: the model card moves left, the parameters slide in ── */
var reduceMotion = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
var EASE = "cubic-bezier(.2,.7,.2,1)";

/* The layout changes at once; the animation is only decoration on top
   (FLIP: note where each card was, switch the layout, then glide it from
   the old place to the new one). The state never waits for an animation,
   so a throttled background tab cannot leave the editor half open. */
function sonarLayout(change, opening) {
  var g = $("sonar-grid"), editor = $("sonar-editor");
  var cards = [].slice.call(g.querySelectorAll(".sonar-card"));
  var first = cards.map(function (c) { return c.getBoundingClientRect(); });
  change();
  if (reduceMotion || !Element.prototype.animate) return;
  var shown = 0;
  cards.forEach(function (c, i) {
    if (!c.offsetParent) return;                         /* hidden in this layout */
    var f = first[i], l = c.getBoundingClientRect();
    if (!f.width) {                                      /* reappearing: rise in, staggered */
      c.animate([{ opacity: 0, transform: "translateY(10px) scale(.98)" }, { opacity: 1, transform: "none" }],
                { duration: 300, delay: 70 + (shown++) * 45, easing: EASE, fill: "backwards" });
      return;
    }
    var dx = f.left - l.left, dy = f.top - l.top, sx = f.width / (l.width || 1);
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5 || Math.abs(sx - 1) > 0.01)
      c.animate([{ transform: "translate(" + dx + "px," + dy + "px) scale(" + sx + ")", transformOrigin: "top left" },
                 { transform: "none", transformOrigin: "top left" }], { duration: 380, easing: EASE });
  });
  if (opening)
    editor.animate([{ opacity: 0, transform: "translateX(36px)" }, { opacity: 1, transform: "none" }],
                   { duration: 380, delay: 70, easing: EASE, fill: "backwards" });
}

function openSonarEditor(id) {
  if (sonarEditId) return;
  selectSonar(id);
  var m = activeModel();
  sonarEditId = id;
  var nm = $("se-name");
  nm.value = m.name;
  nm.readOnly = !!m.preset;            /* preset names are the real product names */
  $("se-kind").textContent = m.preset ? "Editing preset" : "Editing custom echosounder";
  $("se-reset").hidden = !m.preset;
  $("se-delete").hidden = !!m.preset;
  sonarLayout(function () {
    $("sonar-grid").classList.add("editing");
    refreshSonarCards();
  }, true);
  /* mouse only: on touch, focusing a field would pop the keyboard up at once */
  if (!(window.matchMedia && matchMedia("(pointer: coarse)").matches))
    setTimeout(function () { var f = m.preset ? $("p-freq") : $("se-name"); if (f) f.focus({ preventScroll: true }); }, 380);
}

function closeSonarEditor() {
  if (!sonarEditId) return;
  sonarLayout(function () {
    sonarEditId = null;
    $("sonar-grid").classList.remove("editing");
    refreshSonarCards();
  }, false);
  saveSonarSession();
}

/* Editing is live: each change updates the model, the card and the planner. */
SONAR_IDS.forEach(function (k) {
  if ($(k)) $(k).addEventListener("input", function () {
    activeModel().vals = readFields();
    applySonar();
    refreshSonarCards();
    saveSonarSession();
  });
});
$("se-name").addEventListener("input", function () {
  var m = activeModel();
  if (m.preset) return;
  m.name = this.value.trim() || "Custom echosounder";
  refreshSonarCards();
  saveSonarSession();
});
$("se-reset").addEventListener("click", function () {
  var m = activeModel();
  if (!m.preset) return;
  m.vals = copyVals(m.base);
  writeFields(m.vals); applySonar(); refreshSonarCards(); saveSonarSession();
});
$("se-delete").addEventListener("click", function () {
  var m = activeModel();
  if (m.preset) return;
  sonarModels = sonarModels.filter(function (x) { return x.id !== m.id; });
  sonarEditId = null;
  $("sonar-grid").classList.remove("editing");
  activeSonar = sonarModels[0].id;
  buildSonarCards();
  selectSonar(activeSonar);
});
$("se-done").addEventListener("click", closeSonarEditor);
$("se-close").addEventListener("click", closeSonarEditor);
$("sonar-editor").addEventListener("keydown", function (e) { if (e.key === "Escape") closeSonarEditor(); });

$("n-builtin").textContent = PLACES_BUILTIN.length; loadSonarSession(); buildSonarCards(); selectSonar(activeSonar); showFiles(); initSamples(); initRecent();
document.addEventListener("mbes:auth:ready", function () { cancelRecentDownload(); clearRecentCache(); initRecent(); });
$("logout-btn").addEventListener("click", function () { cancelRecentDownload(); clearRecentCache(); });   /* a later sign-in, possibly as someone else */
setPanelHelp(); updateCbar(); buildLegend(); setSizes();
if (window.matchMedia) { var hoverMq = matchMedia("(hover: none)"); if (hoverMq.addEventListener) hoverMq.addEventListener("change", syncTouchWording); else if (hoverMq.addListener) hoverMq.addListener(syncTouchWording); }
/* Hooks for the phone layout (mobile-map.js, mobile-sheet.js), which live
   outside this closure. relayout: after the layout around the map changes;
   refreshPanels: after a panel with canvases becomes visible; renderTools:
   re-apply the desktop rail state (after cards return to #toolpanels). */
window.mbesRelayout = function () { syncDockOffset(); placeLegend(); setSizes(); refreshPanels(); };
window.mbesRefreshPanels = function () { refreshPanels(); queueLayers(UI_LAYER); };
window.mbesRenderTools = function () { renderTools(); };
/* Map touch controls (mobile-touch.js). tapAt: run the map's tap/click
   action (waypoint or zone corner) at a viewport point; probe: what lies
   under a viewport point; view/mode/touchUi: read-only state. */
/* mbesSetMode("view" | "wp" | "zone"): the Map click mode (View, Route, Zone) */
window.mbesSetMode = function (m) { if (m === "view" || m === "wp" || m === "zone") { if (m !== mode) setMode(m); return true; } return false; };
window.mbesTapAt = function (clientX, clientY) { if (!grid) return false; var r = cvUi.getBoundingClientRect(); tapAt([clientX - r.left, clientY - r.top]); return true; };
window.mbesProbe = function (clientX, clientY) {
  if (!grid) return null; var r = cvUi.getBoundingClientRect(), m = fromScr(clientX - r.left, clientY - r.top), g = unmp(m[0], m[1]);
  var inside = !(m[0] < 0 || m[1] < 0 || m[0] > MW || m[1] > MH), e = inside ? elevAt(g[0], g[1]) : null;
  return { lon: g[0], lat: g[1], mx: m[0], my: m[1], inside: inside, land: inside && e > 0, depth: inside && e <= 0 ? -e : null, text: fmtLL(g[1], g[0]) };
};
/* Read the spot at a screen point, as a mouse move over the map does (for
   touch: the phone crosshair). mode is the "Readout at" word. Off the grid the
   numbers show "–". During a simulation the top bar keeps the vehicle and only
   the Readout card follows. mbesReadAt(null) stops it (hover cleared). */
window.mbesReadAt = function (clientX, clientY, mode) {
  if (!grid) return null;
  if (clientX == null) {
    hover = null; requestUi();
    /* crosshair off: hand the readings back to the vehicle, or blank them */
    if (readoutMode === "crosshair" && !simRunning) {
      if (route) { var pv = posAt(curS); readoutAt(pv.lon, pv.lat, "vehicle"); }
      else {
        $("st-mode").textContent = "cursor"; readoutMode = "cursor";
        ["st-seabed", "st-alt", "st-swath", "st-along"].forEach(function (id) { $(id).textContent = "—"; $(id).className = "stat-val"; });
        $("st-along").title = "";
      }
    }
    return null;
  }
  var r = cvUi.getBoundingClientRect(), m = fromScr(clientX - r.left, clientY - r.top), g = unmp(m[0], m[1]);
  mode = mode || "crosshair";
  hover = (m[0] < 0 || m[1] < 0 || m[0] > MW || m[1] > MH) ? null : { lon: g[0], lat: g[1] };
  requestUi();
  if (!hover) { readoutOutside(g[0], g[1], !simRunning); return null; }
  if (simRunning) updateReadCard(g[0], g[1], mode); else readoutAt(g[0], g[1], mode);
  return hover;
};
/* note who set hover and forget the crosshair spot when it stops */
(function () {
  var readAt = window.mbesReadAt;
  window.mbesReadAt = function (clientX, clientY, mode) {
    if (clientX == null) { if (lastRead && lastRead.mode !== "cursor") lastRead = null; hoverBy = "cursor"; }
    else hoverBy = "crosshair";
    return readAt.apply(this, arguments);
  };
})();
window.mbesView = function () { return { cx: view.cx, cy: view.cy, z: view.z, zFit: zFit, mw: MW, mh: MH, cssW: cssW, cssH: cssH, viewMode: viewMode, mode: mode, plan: zonePlan() ? "zone" : "wp", touchUi: touchUi, wps: waypoints.length, zone: zone.length, zoneClosed: zoneClosed, lastWp: waypoints.length ? { mx: waypoints[waypoints.length - 1].mx, my: waypoints[waypoints.length - 1].my } : null, lastCorner: zone.length ? { mx: zone[zone.length - 1].mx, my: zone[zone.length - 1].my } : null }; };
function resizeMap() { if (setSizes()) refreshPanels(); }
if (window.ResizeObserver) new ResizeObserver(resizeMap).observe(wrap);
else window.addEventListener("resize", resizeMap);

  /* ── END of original logic ───────────────────────────────────── */

  } /* end _run() */

})(); /* end initApp() */


/* ═══════════════════════════════════════════════════════════════
   SURVEY SAVE / LOAD  — wired to the backend API
   ═══════════════════════════════════════════════════════════════
   These functions run outside _run() so they can be called from
   event listeners added after auth initialises.

   Flow (matches /api/surveys/ contract exactly):
     1. POST /api/surveys/            → { survey_id, upload_url }
     2. PUT  <upload_url>             → 200 (direct to Neon S3)
     3. POST /api/surveys/<id>/confirm/ → { status: "confirmed" }
*/

var API_BASE_SURVEYS = "https://coast-line-simulator-backend.onrender.com";  // same URL as auth.js

/* ── Status pill (bottom-right) ─────────────────────────────── */
/* ── Notifications (top centre) ───────────────────────────────
   mbesNotify(text, { kind, key, ms, html })
     kind  "info" | "warn" | "error" | "ok"
     key   one notification per key: a new message with the same key
           updates it in place instead of stacking another
     ms    auto-hide after this long (hover pauses it); 0 = stays until closed
     html  text is trusted internal markup (default: plain text)
   mbesNotifyDrop(key) removes one; mbesNotifyDrop(prefix, true) all whose key starts with it.
   A notification the user closed stays closed for that key until
   mbesNotifyForget(key) is called (the mission warnings use this). */
var _nt = { box: null, byKey: {}, closed: {} };
var NT_ICON = { info: "i", warn: "!", error: "!", ok: "\u2713" };
function _ntBox() {
  if (!_nt.box) {
    _nt.box = document.createElement("div");
    _nt.box.id = "toasts"; _nt.box.setAttribute("aria-live", "polite");
    document.body.appendChild(_nt.box);
  }
  return _nt.box;
}
function mbesNotifyDrop(key, prefix) {
  Object.keys(_nt.byKey).forEach(function (k) {
    if (prefix ? k.indexOf(key) !== 0 : k !== key) return;
    var t = _nt.byKey[k]; delete _nt.byKey[k]; clearTimeout(t._timer);
    t.classList.add("out"); setTimeout(function () { t.remove(); }, 200);
  });
}
function mbesNotifyForget(prefix) { Object.keys(_nt.closed).forEach(function (k) { if (k.indexOf(prefix) === 0) delete _nt.closed[k]; }); }
function mbesNotify(text, o) {
  o = o || {};
  var kind = o.kind || "info", key = o.key || ("n" + Date.now() + Math.random()), ms = o.ms == null ? 5000 : o.ms;
  if (_nt.closed[key]) return null;
  var t = _nt.byKey[key];
  if (!t) {
    t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", kind === "warn" || kind === "error" ? "alert" : "status");
    t.innerHTML = '<span class="toast-ic" aria-hidden="true"></span><span class="toast-tx"></span><button type="button" class="toast-x" aria-label="Dismiss">\u00d7</button>';
    t.querySelector(".toast-x").addEventListener("click", function () { _nt.closed[key] = true; mbesNotifyDrop(key); });
    t.addEventListener("mouseenter", function () { clearTimeout(t._timer); });
    t.addEventListener("mouseleave", function () { if (t._ms) t._timer = setTimeout(function () { mbesNotifyDrop(key); }, 1800); });
    _nt.byKey[key] = t;
    _ntBox().appendChild(t);
    /* keep the stack short: the oldest self-hiding notices go first */
    var all = _ntBox().querySelectorAll(".toast:not(.out)");
    for (var i = 0; all.length - i > 4 && i < all.length; i++) { var k = all[i]._key; if (all[i]._ms && k) mbesNotifyDrop(k); }
  }
  t._key = key; t._ms = ms;
  t.className = "toast toast-" + kind;
  if (o.scope) t.setAttribute("data-scope", o.scope);   /* "dash": hidden while the setup screen is open */
  t.querySelector(".toast-ic").textContent = NT_ICON[kind] || "i";
  var tx = t.querySelector(".toast-tx");
  if (o.html) tx.innerHTML = text; else tx.textContent = text;
  clearTimeout(t._timer);
  if (ms) t._timer = setTimeout(function () { mbesNotifyDrop(key); }, ms);
  return t;
}
window.mbesNotify = mbesNotify; window.mbesNotifyDrop = mbesNotifyDrop; window.mbesNotifyForget = mbesNotifyForget;

/* upload progress, now a notification */
function _pill(msg, autoHideMs) {
  if (!msg) { mbesNotifyDrop("upload"); return; }
  var kind = /failed/i.test(msg) ? "error" : /saved/i.test(msg) ? "ok" : "info";
  mbesNotify(msg, { kind: kind, key: "upload", ms: autoHideMs || 0 });
}

/* ═══════════════════════════════════════════════════════════════
   CONSENT  — the dashboard only opens once the current terms are
   accepted. Acceptance is recorded server-side against the user,
   not in the browser, so it survives a new device or cleared cache.
   ═══════════════════════════════════════════════════════════════ */

var _me = null;

/* Called by auth.js on sign-in and sign-out. The cached /api/me/ result
   belongs to one account; without this it survives a logout and the next
   user inherits the previous user's consent state. */
window.mbesResetSession = function () {
  _me = null;
};

/* The upload skip-list was removed; clear it from browsers that still have it. */
try { localStorage.removeItem("mbesUploaded"); } catch (e) {}

async function _fetchMe() {
  try {
    var res = await window.apiFetch(API_BASE_SURVEYS + "/api/me/");
    if (!res || !res.ok) return null;
    _me = await res.json();
    return _me;
  } catch (e) { return null; }
}

/* Resolves true when the user has accepted the current terms. */
window.mbesEnsureConsent = async function () {
  var me = _me || await _fetchMe();
  if (!me) {
    /* Backend unreachable — do not open and try to upload later. */
    return false;
  }
  /* Deliberately shown every time, not just once per account: each
     dashboard session uploads a new copy of the data, so each one is
     consented to separately. Acceptance is still recorded server-side,
     which also satisfies the upload endpoint's terms check. */
  return await _showTermsModal(me.required_terms_version || "1.0");
};

function _showTermsModal(version) {
  return new Promise(function (resolve) {
    var modal  = document.getElementById("terms-modal");
    var chk    = document.getElementById("terms-agree");
    var accept = document.getElementById("terms-accept");
    var cancel = document.getElementById("terms-cancel");
    var err    = document.getElementById("terms-err");
    var label  = document.getElementById("terms-version-label");

    if (!modal) { resolve(false); return; }
    if (label) label.textContent = version;
    chk.checked = false;
    accept.disabled = true;
    err.textContent = "";
    modal.hidden = false;
    document.getElementById("terms-body").scrollTop = 0;

    function cleanup() {
      modal.hidden = true;
      chk.removeEventListener("change", onChk);
      accept.removeEventListener("click", onAccept);
      cancel.removeEventListener("click", onCancel);
      document.removeEventListener("keydown", onKey);
    }
    function onChk() { accept.disabled = !chk.checked; }
    function onKey(e) { if (e.key === "Escape") onCancel(); }
    function onCancel() { cleanup(); resolve(false); }

    async function onAccept() {
      if (!chk.checked) return;
      var orig = accept.textContent;
      accept.disabled = true;
      accept.textContent = "Saving…";
      err.textContent = "";
      var res = null;
      try {
        res = await window.apiFetch(API_BASE_SURVEYS + "/api/accept-terms/", {
          method: "POST",
          body: JSON.stringify({ version: version }),
        });
      } catch (e) { /* handled below */ }
      accept.textContent = orig;
      if (res && res.ok) {
        _me = null;              /* force a refresh on next read */
        cleanup();
        resolve(true);
      } else {
        err.textContent = "Could not record your acceptance. Check your connection and try again.";
        accept.disabled = false;
      }
    }

    chk.addEventListener("change", onChk);
    accept.addEventListener("click", onAccept);
    cancel.addEventListener("click", onCancel);
    document.addEventListener("keydown", onKey);
  });
}

/* ═══════════════════════════════════════════════════════════════
   SURVEY UPLOAD  — wired to the backend API

   Flow per file (matches the /api/surveys/ contract):
     1. POST /api/surveys/              -> { survey_id, upload_url }
     2. PUT  <upload_url>               -> 200 (direct to Neon S3)
     3. POST /api/surveys/<id>/confirm/ -> { status: "confirmed" }
   ═══════════════════════════════════════════════════════════════ */

/* True when any loaded grid came from the bundled sample regions.
   Sample data is read-only demo content: it is never uploaded to S3,
   never recorded in the database, and needs no data-usage consent. */
window.mbesIsSampleSession = function (chosen) {
  if (!chosen) return false;
  return !!((chosen.elev && chosen.elev.sample) || (chosen.tid && chosen.tid.sample));
};

/**
 * uploadOne(file, description, meta) -> survey_id
 * Throws with a readable message on any step failure.
 */
async function uploadOne(file, description, meta) {
  var res = await window.apiFetch(API_BASE_SURVEYS + "/api/surveys/", {
    method: "POST",
    body: JSON.stringify({
      file_name:   file.name,
      file_size:   file.size,
      description: description || "",
      meta:        meta || {},
    }),
  });
  if (!res || !res.ok) {
    var detail = "server error";
    try { var e = await res.json(); detail = e.error || detail; } catch (_) {}
    throw new Error(detail);
  }
  var payload = await res.json();

  var putRes = await fetch(payload.upload_url, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
  });
  if (!putRes.ok) throw new Error("storage rejected the file (" + putRes.status + ")");

  var conf = await window.apiFetch(
    API_BASE_SURVEYS + "/api/surveys/" + payload.survey_id + "/confirm/",
    { method: "POST" }
  );
  if (!conf || !conf.ok) throw new Error("upload could not be confirmed");

  return payload.survey_id;
}

/**
 * mbesUploadSession(chosen, meta)
 *   chosen — { elev: {file, key, info}, tid: {...}|null } from the setup screen
 *   meta   — plain object describing the session (region, sonar, ...)
 * Fire-and-forget: never rejects, reports through the status pill.
 */
window.mbesUploadSession = async function (chosen, meta) {
  if (!chosen || !chosen.elev) return false;

  /* Second, independent guard. The caller already skips sample
     sessions; this makes it impossible for a UI change to leak one. */
  if (window.mbesIsSampleSession(chosen)) {
    console.info("[MBES] sample region — nothing uploaded.");
    return false;
  }

  /* Every dashboard session is recorded, so the same grid uploaded twice
     produces two rows. That is intentional: the sonar parameters and the
     plan differ between sessions. */
  var jobs = [];
  if (chosen.elev) jobs.push({ role: "elevation", entry: chosen.elev });
  if (chosen.tid)  jobs.push({ role: "tid",       entry: chosen.tid  });
  if (!jobs.length) return false;

  var groupId = (window.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : String(Date.now()) + "-" + Math.random().toString(16).slice(2);

  for (var i = 0; i < jobs.length; i++) {
    var job = jobs[i];
    var label = jobs.length > 1 ? " (" + (i + 1) + "/" + jobs.length + ")" : "";
    _pill("Uploading " + job.role + " grid…" + label);
    try {
      var fullMeta = Object.assign({}, meta, {
        role:     job.role,
        group_id: groupId,
        file:     { name: job.entry.file.name, size: job.entry.file.size, info: job.entry.info || "" },
      });
      await uploadOne(job.entry.file, (meta && meta.region) || "", fullMeta);
    } catch (e) {
      _pill("Survey upload failed: " + e.message, 8000);
      console.warn("[MBES] upload failed", e);
      return false;
    }
  }
  _pill("Survey data saved ✓", 4000);
  return true;
};

/**
 * loadSurveyList() — the user's saved surveys, newest first.
 */
async function loadSurveyList() {
  var res = await window.apiFetch(API_BASE_SURVEYS + "/api/surveys/list/");
  if (!res || !res.ok) return [];
  return await res.json();
}


/* ═══════════════════════════════════════════════════════════════
   THEME TOGGLE
   Light is the default (set on <html> in index.html). The choice is
   stored per browser; app.js already watches the data-theme
   attribute and repaints the map, so nothing else is needed here.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  function current() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }
  function relabel() {
    var b = document.getElementById("theme-btn");
    if (!b) return;
    var dark = current();
    b.setAttribute("aria-checked", String(dark));
    b.title = dark ? "Switch to light mode" : "Switch to dark mode";
  }
  function wire() {
    var b = document.getElementById("theme-btn");
    if (!b) return;
    relabel();
    b.addEventListener("click", function () {
      var next = current() ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("mbesTheme", next); } catch (e) {}
      relabel();
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wire);
  } else {
    wire();
  }
})();


/* ═══════════════════════════════════════════════════════════════
   ⓘ INFO POPOVERS
   Any <button class="info"> with a hidden <span class="info-text"> shows
   that text in one shared popover. Mouse: hover. Touch: tap, tap again or
   tap elsewhere to close. Keyboard: focus shows it, Esc closes. The
   popover lives on <body>, so panels with overflow cannot clip it.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  var pop = null, current = null, pinned = false, showT = 0, hideT = 0, quiet = false;
  var hoverable = !!(window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches);

  function ensure() {
    if (pop) return pop;
    pop = document.createElement("div");
    pop.id = "info-pop"; pop.className = "info-pop"; pop.hidden = true;
    pop.setAttribute("role", "tooltip");
    pop.addEventListener("pointerenter", function () { clearTimeout(hideT); });
    pop.addEventListener("pointerleave", function () { if (!pinned) hideSoon(); });
    document.body.appendChild(pop);
    return pop;
  }
  function textOf(btn) { var t = btn.querySelector(".info-text"); return t ? t.innerHTML : ""; }
  function place(btn) {
    var r = btn.getBoundingClientRect(), m = 8;
    pop.style.left = "0px"; pop.style.top = "0px";
    var w = pop.offsetWidth, h = pop.offsetHeight;
    var left = Math.min(innerWidth - w - m, Math.max(m, r.left + r.width / 2 - w / 2));
    var below = r.bottom + 9, above = r.top - h - 9;
    var useBelow = below + h <= innerHeight - m || above < m;
    pop.style.left = left + "px";
    pop.style.top = (useBelow ? below : above) + "px";
    pop.setAttribute("data-side", useBelow ? "below" : "above");
    pop.style.setProperty("--arrow-x", Math.max(12, Math.min(w - 12, r.left + r.width / 2 - left)) + "px");
  }
  function show(btn, pin) {
    ensure(); clearTimeout(hideT); clearTimeout(showT);
    if (current && current !== btn) current.setAttribute("aria-expanded", "false");
    current = btn; pinned = !!pin;
    pop.innerHTML = textOf(btn);
    pop.hidden = false;
    place(btn);
    btn.setAttribute("aria-expanded", "true");
    btn.setAttribute("aria-describedby", "info-pop");
  }
  function hide() {
    clearTimeout(hideT); clearTimeout(showT);
    if (pop) pop.hidden = true;
    if (current) { current.setAttribute("aria-expanded", "false"); current.removeAttribute("aria-describedby"); }
    current = null; pinned = false;
  }
  function hideSoon() { clearTimeout(hideT); hideT = setTimeout(hide, 160); }
  function infoOf(t) { return t && t.closest ? t.closest(".info") : null; }

  document.addEventListener("pointerover", function (e) {
    var b = infoOf(e.target);
    if (!hoverable || !b || pinned) return;
    clearTimeout(hideT); clearTimeout(showT);
    showT = setTimeout(function () { show(b, false); }, 110);
  });
  document.addEventListener("pointerout", function (e) {
    var b = infoOf(e.target);
    if (!hoverable || !b) return;
    clearTimeout(showT);
    if (!pinned && !(pop && e.relatedTarget && pop.contains(e.relatedTarget))) hideSoon();
  });
  /* capture phase: the ⓘ must not also toggle the label, card or panel it sits in */
  document.addEventListener("click", function (e) {
    var b = infoOf(e.target);
    if (b) {
      e.preventDefault(); e.stopPropagation();
      if (current === b && pinned) hide(); else show(b, true);
      return;
    }
    if (pop && !pop.hidden && !pop.contains(e.target)) hide();
  }, true);
  document.addEventListener("focusin", function (e) { var b = infoOf(e.target); if (b && !pinned && !quiet) show(b, false); });
  document.addEventListener("focusout", function (e) { var b = infoOf(e.target); if (b && !pinned) hideSoon(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && pop && !pop.hidden) {
      /* hand focus back to the ⓘ without that focus re-opening it */
      var c = current; hide();
      if (c) { quiet = true; c.focus({ preventScroll: true }); quiet = false; }
    }
  });
  addEventListener("scroll", function () { if (current && pop && !pop.hidden) place(current); }, true);
  addEventListener("resize", function () { if (current && pop && !pop.hidden) place(current); });
  window.mbesInfoRefresh = function () { if (current && pop && !pop.hidden) { pop.innerHTML = textOf(current); place(current); } };
})();
