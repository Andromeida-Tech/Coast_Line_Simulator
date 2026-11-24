/* Dashboard helpers shared by the map / modes / sim / zone / readings / ui specs.
   Most take (app, page) from the `app` fixture in tests/fixtures/app.js. */
import { expect } from "../fixtures/app.js";

export const view = (page) => page.evaluate(() => window.mbesView());
export const text = (page, id) => page.evaluate((i) => document.getElementById(i).textContent.trim(), id);
export const simBtn = (page) => page.locator("#btn-sim");

/* Which card holds a control, so it can be reached when it is not on screen. */
export const CARD_OF = {
  "btn-mode-view": "panel", "btn-mode-wp": "panel", "btn-mode-zone": "panel",
  "btn-sim": "panel", "btn-inst": "panel", "btn-undo": "panel", "btn-clear": "panel",
  "btn-zin": "panel", "btn-zout": "panel", "btn-fit": "panel",
  "inp-depth": "panel", "inp-speed": "panel", "inp-simspeed": "panel",
  "btn-zone-close": "mission", "ms-pattern": "mission", "ms-hdg": "mission",
  "ms-space": "mission", "ms-overlap": "mission", "ms-hdg-deg": "mission", "ms-space-m": "mission",
};

/* Reach a control (opening its card when it is not on screen) and press it. */
export async function press(app, page, id) {
  const el = page.locator("#" + id);
  if (!(await el.isVisible())) await app.openPanel(CARD_OF[id] || "panel");
  await expect(el).toBeVisible();
  await app.tap(el);
}

/* Phones: fold the sheet / side panel so the map is free to click. */
export async function freeMap(app, page) {
  if (!app.isPhone) return;
  await page.evaluate(() => window.mbesSheet && window.mbesSheet.snap("peek"));
  await expect.poll(() => page.evaluate(() => window.mbesSheet.state().snap)).toBe("peek");
  await page.waitForTimeout(350); // the sheet slides for 260 ms
}

export async function chooseMode(app, page, id) {
  await press(app, page, id);
  await expect(page.locator("#" + id)).toHaveAttribute("aria-pressed", "true");
}

/* Click the sea at each frac and wait for each point to land. */
export async function placeRoute(app, page, fracs) {
  await freeMap(app, page);
  const start = (await view(page)).wps;
  for (let i = 0; i < fracs.length; i++) {
    await app.clickSea(fracs[i]);
    await expect.poll(async () => (await view(page)).wps).toBe(start + i + 1);
  }
}

/* Route mode + a route through the given sea fractions. */
export async function makeRoute(app, page, fracs = [0.3, 0.5, 0.7]) {
  await chooseMode(app, page, "btn-mode-wp");
  await placeRoute(app, page, fracs);
}

/* Type a value into a number field and fire `input` as typing does. */
export async function setInput(app, page, id, value) {
  const inp = page.locator("#" + id);
  if (!(await inp.isVisible())) await app.openPanel(CARD_OF[id] || "panel");
  await inp.fill(String(value));
  await inp.dispatchEvent("input");
  await inp.dispatchEvent("change");
}

/* Type a different depth into the field (5 m shallower, or deeper if shallow). */
export async function setDepth(page) {
  const inp = page.locator("#inp-depth");
  const d = Number(await inp.inputValue());
  const next = d > 6 ? d - 5 : d + 5;
  await inp.fill(String(next));
  await inp.dispatchEvent("input");
}

/* Points on a 24x24 grid over the visible map, by what lies there:
   "sea" | "land" | "outside" (beyond the loaded grid). Row-major order. */
export async function mapPoints(page, kind, N = 24) {
  return page.evaluate(({ kind, N }) => {
    const cv = document.getElementById("cv-ui"), r = cv.getBoundingClientRect(), out = [];
    const x0 = Math.max(0, r.left), y0 = Math.max(0, r.top);
    const x1 = Math.min(innerWidth, r.right), y1 = Math.min(innerHeight, r.bottom);
    for (let j = 1; j < N; j++) for (let i = 1; i < N; i++) {
      const x = Math.round(x0 + (x1 - x0) * i / N), y = Math.round(y0 + (y1 - y0) * j / N);
      if (document.elementFromPoint(x, y) !== cv) continue;
      const p = window.mbesProbe(x, y);
      if (!p) continue;
      const k = !p.inside ? "outside" : p.land ? "land" : p.depth > 0 ? "sea" : "";
      if (k === kind) out.push({ x, y, depth: p.depth });
    }
    return out;
  }, { kind, N });
}

/* Show the whole region (Fit toggles fill <-> whole), so the grid edge is on screen. */
export async function showWhole(app, page) {
  for (let k = 0; k < 2 && (await view(page)).viewMode !== "whole"; k++) {
    await press(app, page, "btn-fit");
    await page.waitForTimeout(100);
  }
  await expect.poll(async () => (await view(page)).viewMode).toBe("whole");
}

/* Metres per CSS pixel at the current zoom (from two probes 100 px apart). */
export async function metresPerPx(page) {
  return page.evaluate(() => {
    const x = innerWidth / 2, y = innerHeight / 2, a = window.mbesProbe(x, y), b = window.mbesProbe(x, y + 100);
    return Math.abs(a.lat - b.lat) * 110570 / 100;
  });
}

/* Four sea points around the middle of the visible sea, in drawing order
   (top-left, top-right, bottom-right, bottom-left), so the zone is a real area. */
export async function zoneCorners(app, page, size) {
  await app.seaPoint(0.5); // zooms in until enough sea is visible
  const pts = await app.seaPoints();
  const c = pts[Math.floor(pts.length / 2)];
  const d = size || Math.max(40, Math.min(120, Math.round(page.viewportSize().width / 12)));
  const near = (tx, ty) => pts.reduce((b, p) => (Math.hypot(p.x - tx, p.y - ty) < Math.hypot(b.x - tx, b.y - ty) ? p : b));
  return [near(c.x - d, c.y - d), near(c.x + d, c.y - d), near(c.x + d, c.y + d), near(c.x - d, c.y + d)];
}

export async function clickAt(app, page, p) {
  if (app.isTouch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

/* Zone mode, zoom in (`zoom` presses of +), place the four corners (stops early
   if a click closes it). Returns the corners clicked. At the default zoom the
   zone is a few km², so a pattern is rebuilt in well under a second. */
export async function drawZone(app, page, { zoom = 6 } = {}) {
  await chooseMode(app, page, "btn-mode-zone");
  for (let k = 0; k < zoom; k++) await press(app, page, "btn-zin");
  await freeMap(app, page);
  const corners = await zoneCorners(app, page);
  const used = [];
  for (const p of corners) {
    const before = (await view(page)).zone;
    await clickAt(app, page, p);
    used.push(p);
    await expect.poll(async () => { const v = await view(page); return v.zone > before || v.zoneClosed; }).toBe(true);
    if ((await view(page)).zoneClosed) break;
  }
  return used;
}

/* Draw and close a zone. Returns true when a pattern (waypoints) was built;
   false (with the mission card's reason in `why`) when it was not. */
export async function closedZone(app, page, opts) {
  const corners = await drawZone(app, page, opts);
  if (!(await view(page)).zoneClosed) await press(app, page, "btn-zone-close");
  await expect.poll(async () => (await view(page)).zoneClosed).toBe(true);
  await expect.poll(async () => (await view(page)).wps > 0
    || (await page.locator("#ms-res .ms-warn").count()) > 0).toBe(true);
  const ok = (await view(page)).wps > 0;
  const why = ok ? "" : await page.locator("#ms-res .ms-warn").first().textContent();
  return { ok, why, corners };
}

/* ---------- canvas pixels ---------- */

/* Share of painted (alpha > 0) pixels and a cheap hash of a canvas. */
export async function canvasInfo(page, id) {
  return page.evaluate((id) => {
    const cv = document.getElementById(id);
    if (!cv || !cv.width || !cv.height) return { w: 0, h: 0, painted: 0, hash: 0 };
    const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
    let n = 0, on = 0, hash = 0;
    for (let i = 0; i < d.length; i += 4 * 7) {
      n++; if (d[i + 3] > 0) on++;
      hash = (hash * 31 + d[i] * 7 + d[i + 1] * 3 + d[i + 2] + d[i + 3]) | 0;
    }
    return { w: cv.width, h: cv.height, painted: on / n, hash };
  }, id);
}

/* How many pixels are close to an [r,g,b] colour, optionally in a CSS-px box around (x, y). */
export async function countColour(page, id, rgb, { tol = 40, around = null, r = 12 } = {}) {
  return page.evaluate(({ id, rgb, tol, around, r }) => {
    const cv = document.getElementById(id), k = cv.width / cv.getBoundingClientRect().width;
    let x0 = 0, y0 = 0, w = cv.width, h = cv.height;
    if (around) {
      const b = cv.getBoundingClientRect();
      x0 = Math.max(0, Math.round((around.x - b.left - r) * k)); y0 = Math.max(0, Math.round((around.y - b.top - r) * k));
      w = Math.min(cv.width - x0, Math.round(2 * r * k)); h = Math.min(cv.height - y0, Math.round(2 * r * k));
    }
    const d = cv.getContext("2d").getImageData(x0, y0, w, h).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 200 && Math.abs(d[i] - rgb[0]) + Math.abs(d[i + 1] - rgb[1]) + Math.abs(d[i + 2] - rgb[2]) < tol) n++;
    }
    return n;
  }, { id, rgb, tol, around, r });
}

/* Record the texts drawn on the map overlay (#cv-ui), one list per frame:
   drawUi() starts each frame with a full clearRect. */
export async function recordMapText(page) {
  await page.evaluate(() => {
    if (window.__uiText) return;
    window.__uiText = [];
    const P = CanvasRenderingContext2D.prototype, fill = P.fillText, clear = P.clearRect;
    P.clearRect = function (x, y, w, h) {
      if (this.canvas && this.canvas.id === "cv-ui" && x === 0 && y === 0) window.__uiText = [];
      return clear.apply(this, arguments);
    };
    P.fillText = function (t, x, y) {
      if (this.canvas && this.canvas.id === "cv-ui") {
        window.__uiText.push({ t: String(t), x, y, font: this.font, align: this.textAlign, w: this.measureText(t).width });
      }
      return fill.apply(this, arguments);
    };
  });
}
export const mapTexts = (page) => page.evaluate(() => window.__uiText.slice());

/* Wait for the map to draw at least one more frame. */
export const frames = (page, n = 2) => page.evaluate((n) => new Promise((r) => {
  const f = (k) => (k ? requestAnimationFrame(() => f(k - 1)) : r());
  f(n);
}), n);

/* Pretend the tab was hidden and shown again (as switching apps does). */
export async function hideAndShow(page) {
  await page.evaluate(() => {
    const set = (h) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    set(true); set(false);
  });
}

/* WCAG contrast of an element's text colour against the first opaque background behind it. */
export async function contrast(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
    const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const fg = parse(getComputedStyle(el).color);
    let n = el, bg = null;
    while (n && n.nodeType === 1) { const c = parse(getComputedStyle(n).backgroundColor); if (c.a > 0.5) { bg = c; break; } n = n.parentElement; }
    if (!bg) bg = parse(getComputedStyle(document.body).backgroundColor);
    const a = lum(fg), b = lum(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }, selector);
}

export async function noSidewaysScroll(page) {
  const s = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth, iw: window.innerWidth }));
  expect(s.sw, "horizontal page scroll").toBeLessThanOrEqual(s.iw);
  expect(s.bw, "horizontal body scroll").toBeLessThanOrEqual(s.iw);
}

/* app.openDashboard() with one more try: with 4 workers busy building survey
   patterns the setup tiles can take longer than the fixture's 5 s wait. */
export async function openDash(app, sample = "maharashtra") {
  try { await app.openDashboard(sample); }
  catch (e) {
    if (!/tile-sample|toBeAttached|toBeVisible/.test(String(e && e.message))) throw e;
    await app.openDashboard(sample);
  }
}
