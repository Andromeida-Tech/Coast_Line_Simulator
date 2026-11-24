// MAP: the dashboard map (pan, zoom, fit, painting, layers, legend, labels, coast line).
import { test, expect } from "../fixtures/app.js";
import {
  view, text, press, freeMap, makeRoute, mapPoints, showWhole, canvasInfo, countColour,
  recordMapText, mapTexts, frames, hideAndShow, noSidewaysScroll,
} from "../helpers/dash.js";

test.beforeEach(async ({ app }) => {
  await app.openDashboard("maharashtra");
});

test("MAP-01 Dashboard opens with the map", async ({ app, page }) => {
  await expect(page.locator("#cv-ui")).toBeVisible();
  await expect(page.locator("#topbar")).toBeVisible();
  await expect(page.locator("#topbar img, #topbar .logo, #topbar svg").first()).toBeVisible();
  await expect(page.locator("#toolrail")).toBeVisible();
  await expect(page.locator("#layers")).toBeVisible();
  await expect(page.locator("#btn-mode-view")).toHaveAttribute("aria-pressed", "true");
  const v = await view(page);
  expect(v.mode).toBe("view");
  expect(v.wps).toBe(0);
  expect(v.zone).toBe(0);
  expect((await canvasInfo(page, "cv-base")).painted).toBeGreaterThan(0.9);
  await noSidewaysScroll(page);
});

test("MAP-02 Pan by dragging", async ({ app, page }) => {
  test.skip(app.isTouch, "mouse drag; touch drag is covered on touch projects");
  /* zoom in first: the filled view is held at the grid edges */
  await press(app, page, "btn-zin");
  await press(app, page, "btn-zin");
  const p = await app.seaPoint(0.5);
  const v0 = await view(page);
  const under0 = await page.evaluate(({ x, y }) => window.mbesProbe(x, y), p);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x - 60, p.y - 40, { steps: 6 });
  await page.mouse.move(p.x - 120, p.y - 80, { steps: 6 });
  await page.mouse.up();
  const v1 = await view(page);
  expect(Math.hypot(v1.cx - v0.cx, v1.cy - v0.cy)).toBeGreaterThan(0);
  /* the map point that was under the pointer moved with it */
  const under1 = await page.evaluate(({ x, y }) => window.mbesProbe(x, y), { x: p.x - 120, y: p.y - 80 });
  const px = (under1.mx - under0.mx) * v1.z, py = (under1.my - under0.my) * v1.z;
  expect(Math.abs(px), "x drift in px").toBeLessThan(3);
  expect(Math.abs(py), "y drift in px").toBeLessThan(3);
  /* a drag is not a click: nothing added, and View stays */
  expect(v1.wps).toBe(0);
  expect(v1.mode).toBe("view");
});

test("MAP-03 Zoom with the wheel, buttons and pinch", async ({ app, page }) => {
  // Pinch needs a touch screen: on desktop the wheel and the +/- buttons are checked.
  const p = await app.seaPoint(0.4);
  const before = await page.evaluate(({ x, y }) => window.mbesProbe(x, y), p);
  const z0 = (await view(page)).z;
  await page.mouse.move(p.x, p.y);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await view(page)).z).toBeGreaterThan(z0 * 1.2);
  /* it zoomed about the pointer: the same map point is still under it */
  const after = await page.evaluate(({ x, y }) => window.mbesProbe(x, y), p);
  const v = await view(page);
  expect(Math.hypot((after.mx - before.mx) * v.z, (after.my - before.my) * v.z)).toBeLessThan(2);

  await page.mouse.wheel(0, 200);
  await expect.poll(async () => (await view(page)).z).toBeLessThan(v.z);

  const z1 = (await view(page)).z;
  await press(app, page, "btn-zin");
  await expect.poll(async () => (await view(page)).z / z1).toBeCloseTo(1.6, 3);
  await press(app, page, "btn-zout");
  await expect.poll(async () => (await view(page)).z / z1).toBeCloseTo(1, 3);
  /* zooming out stops at the whole region */
  for (let k = 0; k < 8; k++) await press(app, page, "btn-zout");
  const vz = await view(page);
  expect(vz.z / vz.zFit).toBeCloseTo(1, 4);
});

test("MAP-04 Fit to map", async ({ app, page }) => {
  await press(app, page, "btn-zin");
  await press(app, page, "btn-zin");
  if (!app.isTouch) {
    const p = await app.seaPoint(0.5);
    await page.mouse.move(p.x, p.y); await page.mouse.down();
    await page.mouse.move(p.x + 150, p.y + 90, { steps: 8 }); await page.mouse.up();
  }
  /* first Fit: back to the filled view; second: the whole grid */
  await showWhole(app, page);
  const box = await page.evaluate(() => {
    const v = window.mbesView(), wr = document.getElementById("map-wrap").getBoundingClientRect();
    const toX = (mx) => (mx - v.cx) * v.z + v.cssW / 2 + wr.left, toY = (my) => (my - v.cy) * v.z + v.cssH / 2 + wr.top;
    const dock = document.getElementById("leftdock").getBoundingClientRect(), right = document.getElementById("right").getBoundingClientRect();
    return { l: toX(0), r: toX(v.mw), t: toY(0), b: toY(v.mh), free: { l: dock.right, r: right.left, t: wr.top, b: wr.bottom } };
  });
  expect(box.l).toBeGreaterThanOrEqual(box.free.l - 1);
  expect(box.r).toBeLessThanOrEqual(box.free.r + 1);
  expect(box.t).toBeGreaterThanOrEqual(box.free.t - 1);
  expect(box.b).toBeLessThanOrEqual(box.free.b + 1);
  /* and it uses the free part well (not a tiny map) */
  expect(Math.max((box.r - box.l) / (box.free.r - box.free.l), (box.b - box.t) / (box.free.b - box.free.t))).toBeGreaterThan(0.8);
});

test("MAP-05 Map stays painted", async ({ app, page }) => {
  const painted0 = (await canvasInfo(page, "cv-base")).painted;
  expect(painted0).toBeGreaterThan(0.9);
  /* the browser drops the canvas picture while the tab is away */
  await page.evaluate(() => { const c = document.getElementById("cv-base"); c.getContext("2d").clearRect(0, 0, c.width, c.height); });
  expect((await canvasInfo(page, "cv-base")).painted).toBe(0);
  await hideAndShow(page);
  await frames(page, 3);
  await expect.poll(async () => (await canvasInfo(page, "cv-base")).painted).toBeGreaterThan(0.9);
  /* and a plain hide/show keeps it drawn */
  await hideAndShow(page);
  await frames(page, 3);
  expect((await canvasInfo(page, "cv-base")).painted).toBeGreaterThan(0.9);
});

test("MAP-06 Layers on and off", async ({ app, page }) => {
  const base = async () => (await canvasInfo(page, "cv-base")).hash;
  const ui = async () => (await canvasInfo(page, "cv-ui")).hash;

  /* base layer: Depth <-> Measured vs predicted */
  const h0 = await base();
  await app.tap(page.locator("#btn-source"));
  await expect(page.locator("#btn-source")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#btn-depth")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(base).not.toBe(h0);
  await app.tap(page.locator("#btn-depth"));
  await expect(page.locator("#btn-depth")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(base).toBe(h0);

  /* contours and place labels */
  for (const id of ["chk-contours", "chk-labels"]) {
    const chk = page.locator("#" + id);
    await expect(chk).toBeChecked();
    const b0 = await base(), u0 = await ui();
    await app.tap(page.locator("label.ib-toggle", { has: chk }));
    await expect(chk).not.toBeChecked();
    await expect.poll(async () => (await base()) !== b0 || (await ui()) !== u0, id + " off changes the map").toBe(true);
    await app.tap(page.locator("label.ib-toggle", { has: chk }));
    await expect(chk).toBeChecked();
    await expect.poll(async () => (await base()) === b0 && (await ui()) === u0, id + " on restores the map").toBe(true);
  }

  /* route heat legend: off without a route; with one it shows and hides */
  await expect(page.locator("#btn-heatlegend")).toBeDisabled();
  await makeRoute(app, page, [0.35, 0.65]);
  await expect(page.locator("#btn-heatlegend")).toBeEnabled();
  const heat = page.locator("#legend-dock .ls-heat");
  await expect(heat).toBeVisible();
  await app.tap(page.locator("#btn-heatlegend"));
  await expect(heat).toBeHidden();
  await expect(page.locator("#btn-heatlegend")).toHaveAttribute("aria-pressed", "false");
  await app.tap(page.locator("#btn-heatlegend"));
  await expect(heat).toBeVisible();
});

test("MAP-07 Legend", async ({ app, page }) => {
  const strip = page.locator("#legend-dock .legend-strip");
  await expect(strip).toBeVisible();
  /* depth colours with their band edges, and land */
  expect(await page.locator("#lg-base .dbar i").count()).toBeGreaterThan(5);
  await expect(page.locator("#lg-base .dticks")).toContainText("100");
  await expect(page.locator("#lg-base")).toContainText("Land");
  await expect(page.locator("#legend-dock .ls-heat")).toBeHidden();

  /* with a route: the route heat bar with its range */
  await makeRoute(app, page, [0.35, 0.65]);
  await expect(page.locator("#legend-dock .ls-heat")).toBeVisible();
  await expect(page.locator("#cbar-min")).toHaveText(/\d+ m/);
  await expect(page.locator("#cbar-max")).toHaveText(/\d+ m/);

  /* with the 3D view at the bottom the legend folds into a chip that opens and closes it */
  await app.tap(page.locator("#btn-3d"));
  await expect(page.locator("#v3d")).toBeVisible();
  const chip = page.locator("#legend-dock .lg-chip");
  await expect(chip).toBeVisible();
  await expect(strip).toBeHidden();
  await app.tap(chip);
  await expect(chip).toHaveAttribute("aria-expanded", "true");
  await expect(strip).toBeVisible();
  await expect(page.locator("#legend-dock .ls-heat")).toBeVisible();
  await app.tap(chip);
  await expect(chip).toHaveAttribute("aria-expanded", "false");
  await expect(strip).toBeHidden();
});

/* place / contour label boxes as drawUi() reserves them */
function labelBoxes(texts) {
  const out = [];
  for (const t of texts) {
    if (/px 'Geist', system-ui/.test(t.font)) {
      const x0 = t.align === "right" ? t.x - t.w : t.x;
      out.push({ t: t.t, b: [x0, t.y - 13.5, x0 + t.w, t.y + 2.5] });
    } else if (/10\.5px/.test(t.font)) {
      out.push({ t: t.t, b: [t.x - 4, t.y - 12, t.x + 4 + t.w, t.y + 4] });
    }
  }
  return out;
}
function overlaps(boxes) {
  const bad = [], e = 0.6;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i].b, b = boxes[j].b;
    if (a[0] + e < b[2] && a[2] - e > b[0] && a[1] + e < b[3] && a[3] - e > b[1]) bad.push(boxes[i].t + " / " + boxes[j].t);
  }
  return bad;
}

test("MAP-08 Place labels do not overlap", async ({ app, page }) => {
  await recordMapText(page);
  let seen = 0;
  const check = async (step) => {
    await frames(page, 3);
    const boxes = labelBoxes(await mapTexts(page));
    seen = Math.max(seen, boxes.length);
    expect(overlaps(boxes), "overlapping labels after " + step).toEqual([]);
  };
  await press(app, page, "btn-fit"); await check("fit");
  for (let k = 0; k < 4; k++) { await press(app, page, "btn-zin"); await check("zoom in " + (k + 1)); }
  for (let k = 0; k < 4; k++) { await press(app, page, "btn-zout"); await check("zoom out " + (k + 1)); }
  expect(seen, "some place or contour labels were drawn").toBeGreaterThan(2);
});

test("MAP-09 Coast line from the nearest coast", async ({ app, page }) => {
  test.skip(app.isTouch, "pointer hover; touch uses the crosshair");
  await recordMapText(page);
  const p = await app.seaPoint(0.5);
  expect(await countColour(page, "cv-ui", [255, 225, 74], { tol: 30 })).toBe(0);
  await page.mouse.move(p.x, p.y);
  await frames(page, 3);
  /* a yellow dashed line, ending at the pointer */
  await expect.poll(() => countColour(page, "cv-ui", [255, 225, 74], { tol: 30 })).toBeGreaterThan(20);
  expect(await countColour(page, "cv-ui", [255, 225, 74], { tol: 30, around: p, r: 6 })).toBeGreaterThan(0);
  /* with its distance */
  const km = (await mapTexts(page)).filter((t) => /^\d+(\.\d)? km$/.test(t.t) && /^600 11px/.test(t.font));
  expect(km.length).toBe(1);
  /* the Readout card says the same distance */
  await app.openPanel("readout");
  await page.mouse.move(p.x, p.y + 1);
  await expect(page.locator("#ro-coast")).toContainText(km[0].t.replace(" km", ""));
});

test("MAP-10 Coast distance label on a short line", async ({ app, page }) => {
  test.skip(app.isTouch, "pointer hover; touch uses the crosshair");
  await showWhole(app, page);
  await recordMapText(page);
  /* a sea point right next to land, so the line is only a few pixels long */
  const near = await page.evaluate(() => {
    const cv = document.getElementById("cv-ui"), r = cv.getBoundingClientRect(), out = [];
    for (let y = r.top + 30; y < r.bottom - 30; y += 6) for (let x = r.left + 30; x < r.right - 30; x += 6) {
      if (document.elementFromPoint(x, y) !== cv) continue;
      const p = window.mbesProbe(x, y);
      if (!p || !p.inside || p.land) continue;
      const q = window.mbesProbe(x - 6, y), s = window.mbesProbe(x + 6, y);
      if ((q && q.land) || (s && s.land)) out.push({ x, y });
    }
    return out;
  });
  expect(near.length).toBeGreaterThan(0);
  let found = null;
  for (const p of near.slice(0, 40)) {
    await page.mouse.move(p.x, p.y);
    await frames(page, 2);
    const km = (await mapTexts(page)).filter((t) => /^\d+(\.\d)? km$/.test(t.t) && /^600 11px/.test(t.font));
    if (km.length) { found = { p, label: km[0] }; break; }
  }
  expect(found, "a distance label near the coast").not.toBeNull();
  /* beside the line end (the pointer), inside the map */
  const wr = await page.locator("#cv-ui").boundingBox();
  const lx = found.label.x + wr.x, ly = found.label.y + wr.y;
  expect(Math.hypot(lx - found.p.x, ly - found.p.y)).toBeLessThan(found.label.w / 2 + 30);
  expect(found.label.x - found.label.w / 2).toBeGreaterThanOrEqual(0);
  expect(found.label.x + found.label.w / 2).toBeLessThanOrEqual(wr.width);
});

test("MAP-11 Off-grid pointer", async ({ app, page }) => {
  test.skip(app.isTouch, "pointer hover; touch uses the crosshair");
  await showWhole(app, page);
  const out = await mapPoints(page, "outside");
  expect(out.length, "points outside the grid are on screen").toBeGreaterThan(0);
  await app.openPanel("readout");
  /* read a sea spot first, then leave the grid */
  const sea = (await mapPoints(page, "sea"))[0];
  await page.mouse.move(sea.x, sea.y);
  await expect.poll(() => text(page, "st-seabed")).toMatch(/\d+ m/);
  const o = out[Math.floor(out.length / 2)];
  await page.mouse.move(o.x, o.y);
  for (const id of ["st-seabed", "st-alt", "st-swath", "st-along"]) await expect.poll(() => text(page, id)).toMatch(/^[–—-]$/);
  await expect(page.locator("#ro-name")).toHaveText("Outside the loaded map");
  await expect(page.locator("#ro-depth")).toHaveText("–");
});
