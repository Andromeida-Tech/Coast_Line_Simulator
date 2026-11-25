/* Video tutorials -> docs/videos/<name>.mp4 and .gif
   Run all of it with: bash dev/docs-videos.sh
   (this spec records one .webm per test; the script trims and converts them).
   Uses the test fixture (mocked backend, light theme). Not part of `npm test`.

   Each test is one tutorial, driven at a human pace: the mouse glides to each
   target before it clicks, with short pauses between steps. Playwright's
   recordings show no system cursor, so a drawn cursor (desktop) or a touch
   dot (phone) is added to the page. clip.start() / clip.end() mark the part
   of the recording to keep; the marks are written to
   test-results/docs-videos-clips/<name>.json for the script. */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { test as base, expect } from "../tests/fixtures/app.js";
import { view, setInput, chooseMode, freeMap, simBtn, openDash, mapPoints, clickAt, frames } from "../tests/helpers/dash.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/* outside the config's outputDir, which Playwright empties on every run */
const CLIPS = path.join(ROOT, "test-results", "docs-videos-clips");
const SAMPLE = "maharashtra";

/* clip: records when the tutorial starts and ends, relative to the start of
   the page's video, and writes { video, start, end } after the test. */
const test = base.extend({
  clip: async ({ page }, use, info) => {
    const t0 = Date.now();
    const c = { name: "", start: null, end: null };
    const api = {
      start(name) { c.name = name; c.start = (Date.now() - t0) / 1000; },
      end() { c.end = (Date.now() - t0) / 1000; },
    };
    await use(api);
    if (!c.name) return;
    if (c.end === null) api.end();
    /* where Playwright puts the finished recording (video: "on") */
    const video = info.outputPath("video.webm");
    fs.mkdirSync(CLIPS, { recursive: true });
    fs.writeFileSync(path.join(CLIPS, c.name + ".json"), JSON.stringify({ ...c, video, project: info.project.name, status: info.status }, null, 2));
  },
});

/* A drawn mouse cursor with a click ring, and a dot under each touch. */
async function showPointer(page) {
  await page.addInitScript(() => {
    const css = `
      #__vcur{position:fixed;left:0;top:0;width:22px;height:22px;z-index:2147483647;pointer-events:none;
        transform:translate(-100px,-100px);transition:none;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))}
      #__vcur svg{display:block;width:22px;height:22px}
      .__vring{position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;z-index:2147483646;
        pointer-events:none;border:3px solid rgba(255,170,0,.95);background:rgba(255,190,40,.25);
        animation:__vr .5s ease-out forwards}
      .__vtouch{position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;z-index:2147483647;
        pointer-events:none;background:rgba(40,40,40,.28);border:2px solid rgba(255,255,255,.85);
        box-shadow:0 0 0 1px rgba(0,0,0,.25)}
      .__vtouch.up{animation:__vt .35s ease-out forwards}
      @keyframes __vr{from{transform:scale(.4);opacity:1}to{transform:scale(1.4);opacity:0}}
      @keyframes __vt{from{transform:scale(1);opacity:1}to{transform:scale(1.5);opacity:0}}`;
    const put = () => {
      if (!document.body || document.getElementById("__vcur")) return;
      const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
      const cur = document.createElement("div"); cur.id = "__vcur"; cur.setAttribute("aria-hidden", "true");
      cur.innerHTML = '<svg viewBox="0 0 22 22"><path d="M3 2l14 9.5-6.2 1.2 3.6 6.6-2.6 1.4-3.6-6.6L3 18.5z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
      document.body.appendChild(cur);
      let dot = null;
      const touch = matchMedia("(pointer: coarse)").matches;
      if (touch) cur.style.display = "none";
      addEventListener("pointermove", (e) => {
        if (e.pointerType === "mouse") cur.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`;
        else if (dot) { dot.style.left = e.clientX + "px"; dot.style.top = e.clientY + "px"; }
      }, { capture: true, passive: true });
      addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse") {
          const r = document.createElement("div"); r.className = "__vring";
          r.style.left = e.clientX + "px"; r.style.top = e.clientY + "px";
          document.body.appendChild(r); setTimeout(() => r.remove(), 600);
        } else {
          if (dot) dot.remove();
          dot = document.createElement("div"); dot.className = "__vtouch";
          dot.style.left = e.clientX + "px"; dot.style.top = e.clientY + "px";
          document.body.appendChild(dot);
        }
      }, { capture: true, passive: true });
      const lift = () => { if (!dot) return; const d = dot; dot = null; d.classList.add("up"); setTimeout(() => d.remove(), 400); };
      addEventListener("pointerup", lift, { capture: true, passive: true });
      addEventListener("pointercancel", lift, { capture: true, passive: true });
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", put); else put();
  });
}

const wait = (page, ms) => page.waitForTimeout(ms);

/* ── mouse at a human pace ─────────────────────────────────── */
const mouse = { x: 640, y: 400 };
async function glide(page, x, y) {
  const d = Math.hypot(x - mouse.x, y - mouse.y);
  const n = Math.max(8, Math.min(28, Math.round(d / 28)));
  for (let i = 1; i <= n; i++) {
    const t = i / n, e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    await page.mouse.move(mouse.x + (x - mouse.x) * e, mouse.y + (y - mouse.y) * e);
    await wait(page, 14);
  }
  mouse.x = x; mouse.y = y;
}
async function centre(loc) {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
/* glide to an element, pause, click, pause */
async function hit(page, loc, after = 550) {
  await expect(loc).toBeVisible();
  const c = await centre(loc);
  await glide(page, c.x, c.y);
  await wait(page, 220);
  await page.mouse.click(c.x, c.y);
  await wait(page, after);
}
async function hitAt(page, p, after = 500) {
  await glide(page, p.x, p.y);
  await wait(page, 200);
  await page.mouse.click(p.x, p.y);
  await wait(page, after);
}
/* click a field and type into it, a key at a time */
async function type(page, loc, text, { clear = false, delay = 45 } = {}) {
  await hit(page, loc, 150);
  if (clear) { await page.keyboard.press("ControlOrMeta+A"); await wait(page, 120); }
  await page.keyboard.type(text, { delay });
  await wait(page, 250);
}

/* ── touch at a human pace ─────────────────────────────────── */
async function tap(page, loc, after = 600) {
  await expect(loc).toBeVisible();
  const c = await centre(loc);
  await page.touchscreen.tap(c.x, c.y);
  await wait(page, after);
}
/* one-finger drag (pans the map), through CDP touch events */
async function drag(page, cdp, a, b, steps = 18) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: a.x, y: a.y }] });
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }] });
    await wait(page, 22);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/* A desktop rail button (card toggle); opens its card when it is not open. */
const rail = (page, id) => page.locator(`.rail-btn[data-panel="${id}"], .rail-btn[data-toggle="${id}"]`).first();
async function openCard(page, id) {
  const b = rail(page, id);
  if ((await b.getAttribute("aria-pressed")) !== "true") await hit(page, b);
  await expect(b).toHaveAttribute("aria-pressed", "true");
}

/* Zoom the map (mouse wheel) onto shallow water, where the sonar reaches the
   seabed; returns the shallow sea points on screen. */
async function zoomShallow(page, { min = 15, max = 35, want = 200, steps = 6 } = {}) {
  for (let k = 0; k < 12; k++) {
    const pts = (await mapPoints(page, "sea", 48)).filter((p) => p.depth >= min && p.depth <= max);
    if (k >= steps && pts.length >= want) return pts;
    if (!pts.length) throw new Error("no shallow sea on screen");
    const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length, cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const c = pts.reduce((b, p) => (Math.hypot(p.x - cx, p.y - cy) < Math.hypot(b.x - cx, b.y - cy) ? p : b));
    await page.mouse.move(c.x, c.y);
    await page.mouse.wheel(0, -300);
    await wait(page, 250);
  }
  return (await mapPoints(page, "sea", 48)).filter((p) => p.depth >= min && p.depth <= max);
}
/* n shallow points spread left to right in the free part of the map */
async function routePoints(page, n) {
  const pts = await zoomShallow(page);
  const vp = page.viewportSize();
  const usable = pts.filter((p) => p.x > 480 && p.x < vp.width - 260 && p.y > 150 && p.y < vp.height - 200);
  expect(usable.length, "shallow points in the free map area").toBeGreaterThan(n * 3);
  usable.sort((a, b) => a.x - b.x);
  return Array.from({ length: n }, (_, i) => usable[Math.round((usable.length - 1) * (0.08 + 0.84 * i / (n - 1)))]);
}
/* nearest sea point (not land, inside the grid) to p, searching outwards */
async function seaNear(page, p) {
  return page.evaluate(({ x, y }) => {
    for (let r = 0; r <= 120; r += 6) for (let a = 0; a < 360; a += r ? 20 : 360) {
      const px = Math.round(x + r * Math.cos(a * Math.PI / 180)), py = Math.round(y + r * Math.sin(a * Math.PI / 180));
      const q = window.mbesProbe(px, py);
      if (q && q.inside && !q.land && q.depth > 0 && document.elementFromPoint(px, py) === document.getElementById("cv-ui")) return { x: px, y: py };
    }
    return null;
  }, p);
}
/* the mouse speed settings, typed off-camera before the clip starts */
async function quickSettings(app, page, { depth = 8, speed = 1, sim = 300 } = {}) {
  await setInput(app, page, "inp-depth", depth);
  await setInput(app, page, "inp-speed", speed);
  await setInput(app, page, "inp-simspeed", sim);
}

/* which tutorial runs in which project is set in docs-videos.config.js (grep),
   so no empty recordings are made for skipped tests */

test.beforeEach(async ({ page }) => {
  mouse.x = 640; mouse.y = 400;
  await showPointer(page);
});

/* ── 1. create an account ──────────────────────────────────── */
test.describe("signed out", () => {
  test.use({ signedIn: false, allowedConsole: [/status of 4\d\d/] });

  test("v1-create-account", async ({ app, page, clip }, info) => {
    await page.goto("/");
    await expect(page.locator("#screen-login")).toBeVisible();
    await frames(page, 3);
    clip.start("v1-create-account");
    await page.mouse.move(mouse.x, mouse.y);
    await wait(page, 900);
    await hit(page, page.locator("#go-register"), 800);
    await expect(page.locator("#screen-register")).toBeVisible();
    await type(page, page.locator("#reg-first"), "Asha");
    await type(page, page.locator("#reg-last"), "Rao");
    await type(page, page.locator("#reg-country"), "India");
    await type(page, page.locator("#reg-email"), "asha.rao@example.com", { delay: 35 });
    await type(page, page.locator("#reg-password"), "Survey-2026!", { delay: 35 });
    await type(page, page.locator("#reg-password2"), "Survey-2026!", { delay: 35 });
    await wait(page, 400);
    await hit(page, page.locator("#register-btn"), 300);
    await expect(page.locator("#screen-verify")).toBeVisible();
    await expect(page.locator("#verify-info strong")).toHaveText("asha.rao@example.com");
    await glide(page, mouse.x + 60, mouse.y + 140);
    await wait(page, 2600);
    clip.end();
  });

  /* ── 2. sign in and set up ───────────────────────────────── */
  test("v2-setup", async ({ app, page, clip }, info) => {
    await page.goto("/");
    await expect(page.locator("#screen-login")).toBeVisible();
    await frames(page, 3);
    clip.start("v2-setup");
    await page.mouse.move(mouse.x, mouse.y);
    await wait(page, 700);
    await type(page, page.locator("#login-email"), "asha.rao@example.com", { delay: 30 });
    await type(page, page.locator("#login-password"), "Survey-2026!", { delay: 30 });
    await hit(page, page.locator("#login-btn"), 300);
    await expect(page.locator("#setup")).toBeVisible();
    await expect(page.locator(".tile-sample").first()).toBeAttached();
    await wait(page, 900);
    /* Survey data: the Maharashtra coast sample */
    const tile = page.locator(`.tile-sample[data-id="${SAMPLE}"]`);
    await hit(page, tile, 300);
    await expect(page.locator(`.tile-sample.loaded[data-id="${SAMPLE}"]`)).toBeAttached({ timeout: 30_000 });
    await wait(page, 700);
    await hit(page, page.locator("#btn-setup-next"), 800);
    await expect(page.locator('.setup-pane[data-tab="sonar"]')).toBeVisible();
    /* Echosounder: edit the preset's across-track swath */
    await hit(page, page.locator('.sonar-card[data-sonar="cerulean-240-16"] .sonar-edit'), 900);
    await expect(page.locator("#sonar-editor")).toBeVisible();
    await type(page, page.locator("#p-cross"), "100", { clear: true, delay: 120 });
    await wait(page, 500);
    await hit(page, page.locator("#se-done"), 900);
    await expect(page.locator('.sonar-card[data-sonar="cerulean-240-16"] .tile-specs')).toContainText("100° swath");
    await hit(page, page.locator("#btn-open"), 200);
    await expect(page.locator("#setup")).toBeHidden({ timeout: 30_000 });
    await page.waitForFunction(() => { const v = window.mbesView && window.mbesView(); return v && v.mw > 1; }, null, { timeout: 30_000 });
    /* rest the cursor on open sea, so the stats bar shows a reading */
    const sea = await seaNear(page, { x: 515, y: 515 });
    await glide(page, sea ? sea.x : 515, sea ? sea.y : 515);
    await wait(page, 2200);
    clip.end();
  });
});

/* ── 3. a route by hand ───────────────────────────────────── */
test("v3-manual-route", async ({ app, page, clip }, info) => {
  await openDash(app, SAMPLE);
  await quickSettings(app, page, { sim: 1000 });
  const pts = await routePoints(page, 5);
  await frames(page, 3);
  clip.start("v3-manual-route");
  await page.mouse.move(mouse.x, mouse.y);
  await wait(page, 800);
  await hit(page, page.locator("#btn-mode-wp"), 700);
  await expect(page.locator("#btn-mode-wp")).toHaveAttribute("aria-pressed", "true");
  /* four points */
  for (let i = 0; i < 4; i++) {
    await hitAt(page, pts[i], 450);
    await expect.poll(async () => (await view(page)).wps).toBe(i + 1);
  }
  await wait(page, 400);
  /* undo the last one, then add a point further on */
  await hit(page, page.locator("#btn-undo"), 800);
  await expect.poll(async () => (await view(page)).wps).toBe(3);
  await hitAt(page, pts[4], 700);
  await expect.poll(async () => (await view(page)).wps).toBe(4);
  /* simulate for a few seconds, then finish at once */
  await hit(page, simBtn(page), 200);
  await expect(simBtn(page)).toHaveAttribute("aria-pressed", "true");
  await glide(page, mouse.x - 120, mouse.y + 60);
  await wait(page, 3200);
  const fin = page.locator("#sim-chip-finish");
  if (await fin.isVisible()) await hit(page, fin, 400);
  else await hit(page, simBtn(page), 400);
  await expect(simBtn(page)).toHaveAttribute("aria-pressed", "false", { timeout: 15_000 });
  await wait(page, 1800);
  clip.end();
});

/* ── 4. a survey zone ─────────────────────────────────────── */
test("v4-survey-zone", async ({ app, page, clip }, info) => {
  await openDash(app, SAMPLE);
  await setInput(app, page, "inp-depth", 8);
  for (let k = 0; k < 10; k++) await page.locator("#btn-zin").click();
  await wait(page, 400);
  /* corners in the free area right of the Mission planner card, on sea */
  const want = [{ x: 760, y: 190 }, { x: 1150, y: 165 }, { x: 1180, y: 560 }, { x: 790, y: 590 }];
  const corners = [];
  for (const p of want) {
    const q = await seaNear(page, p);
    expect(q, "a sea spot near a zone corner").not.toBeNull();
    corners.push(q);
  }
  await frames(page, 3);
  clip.start("v4-survey-zone");
  await page.mouse.move(mouse.x, mouse.y);
  await wait(page, 800);
  await hit(page, page.locator("#btn-mode-zone"), 600);
  await expect(page.locator("#btn-mode-zone")).toHaveAttribute("aria-pressed", "true");
  await openCard(page, "mission");
  await wait(page, 300);
  for (const p of corners) {
    const before = (await view(page)).zone;
    await hitAt(page, p, 400);
    await expect.poll(async () => (await view(page)).zone).toBe(before + 1);
  }
  await hit(page, page.locator("#btn-zone-close"), 400);
  await expect.poll(async () => (await view(page)).zoneClosed).toBe(true);
  await expect.poll(async () => (await view(page)).wps, { timeout: 30_000 }).toBeGreaterThan(0);
  await wait(page, 900);
  /* overlap 20 % -> 40 % */
  const ov = page.locator("#ms-overlap");
  await type(page, ov, "40", { clear: true, delay: 150 });
  await page.keyboard.press("Enter");
  await wait(page, 1200);
  /* pattern: lawnmower -> lawnmower + cross-lines */
  const pat = page.locator("#ms-pattern");
  await hit(page, pat, 300);
  await page.keyboard.press("Escape");
  await pat.selectOption("cross");
  await wait(page, 1400);
  /* compare the patterns */
  const sec = page.locator('#ms-res details.ms-sec[data-sec="cmp"]');
  /* the section may already be open (it remembers its state): then just point at it */
  if (!(await sec.evaluate((d) => d.open))) await hit(page, sec.locator("> summary"), 600);
  else { const c = await centre(sec.locator("> summary")); await glide(page, c.x, c.y); await wait(page, 600); }
  await expect.poll(() => sec.evaluate((d) => d.open)).toBe(true);
  const rows = page.locator("#ms-res .ms-pat");
  await rows.last().scrollIntoViewIfNeeded();
  await wait(page, 500);
  for (let i = 0; i < await rows.count(); i++) { const c = await centre(rows.nth(i)); await glide(page, c.x, c.y); await wait(page, 350); }
  await wait(page, 1500);
  clip.end();
});

/* ── 5. readings while a route is simulated ───────────────── */
test("v5-readings", async ({ app, page, clip }, info) => {
  await openDash(app, SAMPLE);
  await quickSettings(app, page, { sim: 250 });
  const pts = await routePoints(page, 4);
  await chooseMode(app, page, "btn-mode-wp");
  for (let i = 0; i < pts.length; i++) {
    await clickAt(app, page, pts[i]);
    await expect.poll(async () => (await view(page)).wps).toBe(i + 1);
  }
  await page.mouse.move(mouse.x, mouse.y);
  await frames(page, 3);
  clip.start("v5-readings");
  await wait(page, 800);
  await hit(page, simBtn(page), 900);
  await expect(simBtn(page)).toHaveAttribute("aria-pressed", "true");
  await openCard(page, "readout");
  await wait(page, 1300);
  await openCard(page, "sv-panel");
  await expect(page.locator("#sv-panel")).toBeVisible();
  await wait(page, 1300);
  const b3d = page.locator("#btn-3d");
  if (!(await b3d.isVisible())) await openCard(page, "panel");
  await hit(page, b3d, 2200);
  /* hover the along-route profile from start to end */
  const prof = page.locator("#sv-prof");
  await prof.scrollIntoViewIfNeeded();
  const pb = await prof.boundingBox();
  const y = pb.y + pb.height * 0.55;
  await glide(page, pb.x + 12, y);
  await wait(page, 400);
  for (let i = 0; i <= 40; i++) {
    await page.mouse.move(pb.x + 12 + (pb.width - 24) * i / 40, y);
    mouse.x = pb.x + 12 + (pb.width - 24) * i / 40; mouse.y = y;
    await wait(page, 70);
  }
  await wait(page, 1500);
  clip.end();
});

/* ── 6. phone layout ──────────────────────────────────────── */
test("v6-phone", async ({ app, page, clip }, info) => {
  await openDash(app, SAMPLE);
  await setInput(app, page, "inp-depth", 8);
  await setInput(app, page, "inp-simspeed", 400);
  for (let k = 0; k < 3; k++) await page.evaluate(() => document.getElementById("btn-zin").click());
  await freeMap(app, page);
  await freeMap(app, page);
  await frames(page, 3);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  const cdp = await page.context().newCDPSession(page);
  clip.start("v6-phone");
  await wait(page, 900);
  /* the bottom tabs */
  const tab = (id) => page.locator(`.msheet-tab[data-tab="${id}"]`);
  await tap(page, tab("mission"), 1000);
  await tap(page, tab("readout"), 1000);
  await tap(page, tab("panel"), 900);
  /* Route mode */
  await tap(page, page.locator("#btn-mode-wp"), 700);
  await expect(page.locator("#btn-mode-wp")).toHaveAttribute("aria-pressed", "true");
  await freeMap(app, page);
  /* the crosshair */
  await tap(page, page.locator("#mtouch-fab"), 900);
  await expect(page.locator("#mtouch-add")).toBeVisible();
  const cross = await centre(page.locator(".mtouch-cross"));
  const vp = page.viewportSize();
  for (let i = 0; i < 3; i++) {
    /* a shelf point (20-45 m) a little way from the crosshair, dragged under it */
    const pts = (await mapPoints(page, "sea", 40)).filter((p) => p.depth >= 20 && p.depth <= 45
      && p.x > 40 && p.x < vp.width - 60 && p.y > 160 && p.y < cross.y + 120);
    expect(pts.length, "shelf points on screen").toBeGreaterThan(3);
    const dist = (p) => Math.abs(Math.hypot(p.x - cross.x, p.y - cross.y) - 85);
    pts.sort((a, b) => dist(a) - dist(b));
    const t = pts[0];
    await drag(page, cdp, t, cross);
    await wait(page, 500);
    const q = await page.evaluate(({ x, y }) => window.mbesProbe(x, y), cross);
    expect(q && q.inside && !q.land, "crosshair on sea").toBe(true);
    await tap(page, page.locator("#mtouch-add"), 700);
    await expect.poll(async () => (await view(page)).wps).toBe(i + 1);
  }
  await tap(page, page.locator("#mtouch-done"), 800);
  /* Simulate */
  await tap(page, tab("panel"), 900);
  await tap(page, simBtn(page), 400);
  await expect(simBtn(page)).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => window.mbesSheet && window.mbesSheet.snap("peek"));
  await wait(page, 4000);
  clip.end();
});
