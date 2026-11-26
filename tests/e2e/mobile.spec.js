// MOB: phones and tablets (bottom sheet, side panel, crosshair, - / + buttons).
// Each test runs only on the screen sizes its row in the QA sheet lists.
import { test, expect } from "../fixtures/app.js";
import { openDash, view, text, frames } from "../helpers/dash.js";

const TOUCH = ["tablet-upright", "tablet-sideways", "phone-upright", "phone-sideways", "phone-small"];
const only = (info, sizes) => test.skip(!sizes.includes(info.project.name), "applies to " + sizes.join(", "));

test.beforeEach(async ({ app }, info) => {
  if (!TOUCH.includes(info.project.name)) return;   // the tests skip there; no need to load
  await openDash(app);
});

/* ---------- real touch gestures (CDP touch events -> pointer events, pointerType "touch") ---------- */
async function cdp(page) {
  if (!page.__cdp) page.__cdp = await page.context().newCDPSession(page);
  return page.__cdp;
}
/* Drag one finger from a to b slowly, then hold still a moment so no flick is read. */
async function touchDrag(page, a, b, { steps = 16, hold = 6 } = {}) {
  const c = await cdp(page);
  const pt = (x, y) => [{ x: Math.round(x), y: Math.round(y), id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(a.x, a.y) });
  for (let i = 1; i <= steps; i++) {
    await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps) });
    await page.waitForTimeout(16);
  }
  for (let i = 0; i < hold; i++) {
    await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(b.x + (i % 2), b.y) });
    await page.waitForTimeout(20);
  }
  await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(b.x, b.y) });
  await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
/* Press and hold one finger on a point for ms. */
async function touchHold(page, p, ms) {
  const c = await cdp(page);
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: Math.round(p.x), y: Math.round(p.y), id: 1 }] });
  await page.waitForTimeout(ms);
  await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
const centreOf = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const sheetState = (page) => page.evaluate(() => window.mbesSheet.state());
const settle = (page) => page.waitForTimeout(350);   // the sheet slides for 260 ms

/* Tap a tab in the phone tab bar (bottom bar, or the rail when sideways). */
async function tapTab(app, page, id) {
  const tab = page.locator(`.msheet-tab[data-tab="${id}"]`);
  await expect(tab).toBeVisible();
  const s = await sheetState(page);
  /* tapping the open tab toggles peek/half: only tap it when it is not open yet */
  if (!(s.tab === id && s.open && s.snap !== "peek")) await app.tap(tab);
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await settle(page);
}

/* Survey controls on screen (sheet tab on phones, the rail's card on a sideways tablet). */
async function showControls(app, page) {
  if (app.isPhone) await tapTab(app, page, "panel");
  else await app.openPanel("panel");
  await expect(page.locator("#panel")).toBeVisible();
}

test("MOB-01 Phone layout: map first and bottom sheet", async ({ app, page }, info) => {
  only(info, ["tablet-upright", "phone-upright", "phone-small"]);
  const vp = page.viewportSize();
  expect(app.isPhone).toBe(true);
  expect(app.isLandscape).toBe(false);
  /* the map fills the screen; no desktop rail; the sheet and tabs at the bottom */
  const map = await page.locator("#map-wrap").boundingBox();
  expect(map.width).toBeGreaterThanOrEqual(vp.width - 1);
  expect(map.y + map.height).toBeGreaterThanOrEqual(vp.height - 2);
  await expect(page.locator("#toolrail")).toBeHidden();
  const tabs = await page.locator("#msheet-tabs").boundingBox();
  expect(tabs.y + tabs.height).toBeGreaterThanOrEqual(vp.height - 2);
  expect(tabs.width).toBeGreaterThanOrEqual(vp.width - 2);
  expect((await sheetState(page)).snap).toBe("peek");
  const peekH = (await sheetState(page)).height;
  expect(peekH).toBeLessThanOrEqual(150);
  expect(peekH).toBeGreaterThan(60);

  /* a long panel (Views), so the three heights differ */
  await tapTab(app, page, "sv-panel");
  const grab = page.locator("#msheet .msheet-grab");
  const top = (await page.locator("#topbar").boundingBox()).height;
  const dragTo = async (y, want) => {
    const g = await centreOf(grab);
    await touchDrag(page, g, { x: g.x, y });
    await settle(page);
    await expect.poll(async () => (await sheetState(page)).snap, "drag to y=" + y).toMatch(new RegExp("^(" + want + ")$"));
    const s = await sheetState(page), box = await page.locator("#msheet").boundingBox();
    expect(Math.abs(box.height - s.height), "the sheet sits at its snap height").toBeLessThan(3);
    return s.height;
  };
  const hPeek = await dragTo(vp.height - 20, "peek");
  /* to the top: "full". On a tall tablet a short panel already fits at half
     height, and then the sheet keeps it at "half" (full = half). */
  const hFull = await dragTo(top + 10, "full|half");
  const hHalf = await dragTo(vp.height * 0.5, "half");
  expect(hPeek).toBeLessThan(hHalf);
  expect(hHalf).toBeLessThanOrEqual(hFull);
  /* full grows to fit the content, but never covers the top bar */
  expect(vp.height - (tabs.height + hFull), "full stays under the top bar").toBeGreaterThanOrEqual(top - 2);
  await dragTo(vp.height - 20, "peek");
});

test("MOB-02 Each tab opens", async ({ app, page }, info) => {
  only(info, ["tablet-upright", "phone-upright", "phone-sideways", "phone-small"]);
  expect(app.isPhone).toBe(true);
  for (const id of ["panel", "mission", "readout", "coastcard", "sv-panel"]) {
    await tapTab(app, page, id);
    await expect(page.locator("#" + id)).toBeVisible();
    await expect(page.locator("#msheet")).toBeVisible();
    const s = await sheetState(page);
    expect(s.tab).toBe(id);
    expect(s.open).toBe(true);
    if (app.isLandscape) expect(s.side).toBe(true);
    /* only the chosen card shows */
    for (const other of ["panel", "mission", "readout", "coastcard", "sv-panel"]) if (other !== id) await expect(page.locator("#" + other)).toBeHidden();
  }
  if (info.project.name === "phone-sideways") {
    await tapTab(app, page, "panel");
    const s = await page.evaluate(() => { const b = document.getElementById("msheet-body"); return { sh: b.scrollHeight, ch: b.clientHeight }; });
    expect.soft(s.sh, "Survey controls should fit without scrolling").toBeLessThanOrEqual(s.ch + 2);
  }
});

test("MOB-03 Controls sheet at half height", async ({ app, page }, info) => {
  only(info, ["tablet-upright", "phone-upright", "phone-small"]);
  await tapTab(app, page, "panel");
  expect((await sheetState(page)).snap).toBe("half");
  const fit = () => page.evaluate(() => {
    const body = document.getElementById("msheet-body"), b = body.getBoundingClientRect();
    const rows = [...document.getElementById("panel").children].filter((n) => n.getBoundingClientRect().height > 0);
    const last = rows[rows.length - 1].getBoundingClientRect();
    return { lastBottom: last.bottom, lastTop: last.top, bodyBottom: b.bottom, bodyTop: b.top, sh: body.scrollHeight, ch: body.clientHeight, cls: rows[rows.length - 1].className };
  });
  let f = await fit();
  if (info.project.name === "phone-small" && f.lastBottom > f.bodyBottom + 1) {
    /* 360x740: the last row may sit below the fold, but the sheet scrolls to show it */
    expect(f.sh).toBeGreaterThan(f.ch);
    await page.locator("#msheet-body").evaluate((b) => { b.scrollTop = b.scrollHeight; });
    await frames(page, 2);
    f = await fit();
  }
  expect(f.lastBottom, "last row (" + f.cls + ") not cut off").toBeLessThanOrEqual(f.bodyBottom + 1);
  expect(f.lastTop).toBeGreaterThanOrEqual(f.bodyTop - 1);
});

test("MOB-04 Phone held sideways layout", async ({ app, page }, info) => {
  only(info, ["phone-sideways"]);
  const vp = page.viewportSize();
  expect(app.isLandscape).toBe(true);
  /* the tabs on a slim rail at the left */
  const rail = await page.locator("#msheet-tabs").boundingBox();
  expect(rail.x).toBeLessThan(20);
  expect(rail.height).toBeGreaterThan(rail.width);
  expect(rail.width).toBeLessThan(110);
  for (const id of ["panel", "mission", "readout", "coastcard", "sv-panel"]) {
    await tapTab(app, page, id);
    await expect(page.locator("#" + id)).toBeVisible();
    /* a rounded side panel at the right */
    const r = await page.locator("#msheet").boundingBox();
    expect(r.x + r.width, id + ": at the right edge").toBeGreaterThan(vp.width - 24);
    expect(r.x, id + ": right of the rail").toBeGreaterThan(rail.x + rail.width);
    const radii = await page.locator("#msheet").evaluate((e) => { const s = getComputedStyle(e); return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius]; });
    expect(radii, id + ": all four corners rounded").toEqual(["20px", "20px", "20px", "20px"]);
  }
});

test("MOB-05 Side panel fits its content", async ({ app, page }, info) => {
  only(info, ["phone-sideways"]);
  for (const id of ["panel", "readout", "coastcard"]) {
    await tapTab(app, page, id);
    /* measure once the tab is open and the panel has stopped moving */
    await expect(page.locator("#" + id)).toBeVisible();
    await settle(page);
    const m = await page.evaluate(() => {
      const sheet = document.getElementById("msheet"), body = document.getElementById("msheet-body"), grab = sheet.querySelector(".msheet-grab");
      const kids = [...body.children].filter((n) => n.offsetParent !== null && n.getBoundingClientRect().height > 0);
      const top = Math.min(...kids.map((n) => n.getBoundingClientRect().top)), bot = Math.max(...kids.map((n) => n.getBoundingClientRect().bottom));
      const cs = getComputedStyle(body);
      /* count the grab handle only when it sits above the content (sideways it is a strip down the side) */
      const grabAbove = grab && grab.getBoundingClientRect().bottom <= body.getBoundingClientRect().top + 1;
      const content = (grabAbove ? grab.offsetHeight : 0) + (bot - top) + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      return { sheetH: sheet.getBoundingClientRect().height, content, sh: body.scrollHeight, ch: body.clientHeight, maxH: parseFloat(getComputedStyle(sheet).maxHeight) };
    });
    if (m.sh <= m.ch + 2) {
      /* not scrolling: the card is only as tall as its content */
      expect(Math.abs(m.sheetH - m.content), id + ": card height follows its content").toBeLessThan(16);
    } else {
      /* taller than the screen: it stops at the free height and scrolls */
      expect(id, "Controls needs no scrolling").not.toBe("panel");
      expect(m.sheetH).toBeGreaterThanOrEqual(m.maxH - 2);
    }
  }
});

test("MOB-08 Crosshair mode", async ({ app, page }, info) => {
  only(info, TOUCH);
  /* zoom in first: at the fitted view (phone held sideways) the map has no room to move */
  await showControls(app, page);
  for (let k = 0; k < 3; k++) await app.tap(page.locator("#btn-zin"));
  await page.evaluate(() => window.mbesSheet && window.mbesSheet.snap("peek"));
  await settle(page);
  const fab = page.locator("#mtouch-fab");
  await expect(fab).toBeVisible();
  await app.tap(fab);
  await expect(fab).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".mtouch-cross")).toBeVisible();
  await expect(page.locator("#mtouch-add")).toBeVisible();
  await expect.poll(() => text(page, "st-mode")).toBe("crosshair");
  const label = page.locator(".mtouch-coords");
  const read = async () => ({ seabed: await text(page, "st-seabed"), label: (await label.textContent()) || "", cx: (await view(page)).cx });

  /* aim at sea: pan until the crosshair is over the sea */
  const pan = async (dx, dy) => {
    const c = await page.evaluate(() => window.mbesCrosshair.centre());
    const a = { x: c.x - dx / 2, y: c.y - dy / 2 + 30 }, b = { x: c.x + dx / 2, y: c.y + dy / 2 + 30 };
    await touchDrag(page, a, b, { steps: 10, hold: 3 });
    await frames(page, 2);
  };
  const atSea = () => page.evaluate(() => { const c = window.mbesCrosshair.centre(), p = window.mbesProbe(c.x, c.y); return !!(p && p.inside && !p.land && p.depth > 0); });
  for (let k = 0; k < 6 && !(await atSea()); k++) await pan(120, 0);   // the coast runs north-south, sea to the west
  expect(await atSea(), "crosshair over the sea").toBe(true);

  /* moving the map changes the readings under it */
  const r0 = await read();
  await pan(60, 40);
  for (let k = 0; k < 4 && !(await atSea()); k++) await pan(60, 0);
  await expect.poll(async () => (await read()).label, "the crosshair label follows").not.toBe(r0.label);
  expect((await read()).cx).not.toBe(r0.cx);
  expect(await text(page, "st-mode")).toBe("crosshair");
  await expect(page.locator("#st-seabed")).toHaveText(/\d+ m/);

  /* Add point here: a waypoint (View switches to Route) */
  await app.tap(page.locator("#mtouch-add"));
  await expect.poll(async () => (await view(page)).wps).toBe(1);
  expect((await view(page)).mode).toBe("wp");
  await pan(70, 50);
  for (let k = 0; k < 4 && !(await atSea()); k++) await pan(60, 0);
  await app.tap(page.locator("#mtouch-add"));
  await expect.poll(async () => (await view(page)).wps).toBe(2);
  await expect.poll(() => text(page, "st-mode")).toBe("crosshair");

  /* Done: the readings go back to the vehicle on the route */
  await app.tap(page.locator("#mtouch-done"));
  await expect(fab).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".mtouch-cross")).toBeHidden();
  await expect.poll(() => text(page, "st-mode")).toBe("vehicle");
});

test("MOB-09 Crosshair on a tablet held sideways", async ({ app, page }, info) => {
  only(info, ["tablet-sideways"]);
  expect(app.isPhone, "desktop layout").toBe(false);
  const fab = page.locator("#mtouch-fab");
  await expect(fab).toBeVisible();
  /* under the Map layers toolbar, at its right */
  const f = await fab.boundingBox(), l = await page.locator("#layers").boundingBox();
  expect(f.y).toBeGreaterThanOrEqual(l.y + l.height - 1);
  expect(f.y).toBeLessThan(l.y + l.height + 80);
  expect(Math.abs((f.x + f.width) - (l.x + l.width))).toBeLessThan(40);
  expect(f.width).toBeGreaterThanOrEqual(44);
  /* and it works */
  await app.tap(fab);
  await expect(fab).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".mtouch-cross")).toBeVisible();
  await expect(page.locator(".mtouch-bar")).toBeVisible();
  await expect.poll(() => text(page, "st-mode")).toBe("crosshair");
  await app.tap(page.locator("#mtouch-done"));
  await expect(fab).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".mtouch-bar")).toBeHidden();
});

test("MOB-10 − / + buttons", async ({ app, page }, info) => {
  only(info, TOUCH);
  await showControls(app, page);
  const val = (id) => page.locator("#" + id).inputValue();
  const btn = (dir, name) => page.locator(`#panel button[aria-label="${dir} ${name}"]`);
  const opacity = (loc) => loc.evaluate((e) => parseFloat(getComputedStyle(e).opacity));

  /* each tap is one step */
  const cases = [
    ["inp-depth", "Depth", "15", "16", "15"],
    ["inp-speed", "Speed", "0.5", "0.6", "0.5"],
    ["inp-simspeed", "Playback", "200", "500", "200"],
    ["inp-stripx", "Strip", "1", "2", "1"],
  ];
  for (const [id, name, v0, up, back] of cases) {
    expect(await val(id), name + " start").toBe(v0);
    await app.tap(btn("Increase", name));
    await expect.poll(() => val(id), name + " +").toBe(up);
    await app.tap(btn("Decrease", name));
    await expect.poll(() => val(id), name + " −").toBe(back);
  }
  await app.tap(btn("Decrease", "Playback"));
  await expect.poll(() => val("inp-simspeed")).toBe("100");

  /* fade at the limits: Strip 1 is the lowest */
  const stripDn = btn("Decrease", "Strip");
  await expect(stripDn).toBeDisabled();
  await expect.poll(() => opacity(stripDn)).toBeLessThan(0.5);
  expect(await opacity(btn("Increase", "Strip"))).toBeGreaterThan(0.9);
  /* Playback at its top step (1000) */
  const pbUp = btn("Increase", "Playback");
  for (let k = 0; k < 3; k++) await app.tap(pbUp);
  await expect.poll(() => val("inp-simspeed")).toBe("1000");
  await expect(pbUp).toBeDisabled();
  await expect.poll(() => opacity(pbUp)).toBeLessThan(0.5);
  /* a tap on the disabled button changes nothing (force: Playwright waits for enabled buttons otherwise) */
  await pbUp.tap({ force: true });
  expect(await val("inp-simspeed")).toBe("1000");

  /* holding repeats: 1.2 s on Depth + goes up several steps */
  const d0 = Number(await val("inp-depth"));
  await touchHold(page, await centreOf(btn("Increase", "Depth")), 1200);
  const d1 = Number(await val("inp-depth"));
  expect(d1 - d0, "held + repeated").toBeGreaterThanOrEqual(5);
  await page.waitForTimeout(300);
  expect(Number(await val("inp-depth")), "stops when the finger lifts").toBe(d1);
});

test("MOB-11 − / + do not open the keyboard", async ({ app, page }, info) => {
  only(info, TOUCH);
  await showControls(app, page);
  /* count focus on the fields: a focused number field is what brings the keyboard up */
  await page.evaluate(() => {
    window.__focusIn = [];
    document.addEventListener("focusin", (e) => { if (e.target.matches("input, textarea, select")) window.__focusIn.push(e.target.id); }, true);
  });
  for (const name of ["Depth", "Speed", "Playback", "Strip"]) {
    for (const dir of ["Increase", "Decrease"]) {
      const b = page.locator(`#panel button[aria-label="${dir} ${name}"]`);
      await app.tap(b);
      const active = await page.evaluate(() => { const a = document.activeElement; return a ? a.tagName + "#" + a.id : ""; });
      expect(active, dir + " " + name).not.toMatch(/^(INPUT|TEXTAREA|SELECT)/);
    }
  }
  expect(await page.evaluate(() => window.__focusIn)).toEqual([]);
  expect(await page.evaluate(() => !!(window.mbesKb && window.mbesKb.typing && window.mbesKb.typing()))).toBe(false);
});
