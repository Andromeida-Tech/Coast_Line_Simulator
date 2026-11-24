/* Helpers for the sign-in, session and setup-page specs
   (auth / session / setup-data / recent / echosounder). */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";
import { API_BASE, USER } from "../fixtures/api-mock.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "..", "..");
export const DATA = path.join(ROOT, "tests", "data");
export const SAMPLES = path.join(ROOT, "samples");
export const data = (name) => path.join(DATA, name);
export { API_BASE, USER };

/* Samples used as "stored" recent files (served from a fake presigned URL). */
export const SAMPLE_FILES = {
  maharashtra: { elev: "gebco_2026_n20.5_s15.5_w71.0_e74.5.nc", tid: "gebco_2026_tid_n20.5_s15.5_w71.0_e74.5.nc" },
  lakshadweep: { elev: "gebco_2026_n12.0_s7.9_w71.6_e74.2.nc", tid: "gebco_2026_tid_n12.0_s7.9_w71.6_e74.2.nc" },
};

export const S3 = "https://s3.example.test/mbes-bucket";

/* JSON response options for route.fulfill / apiOverrides handlers. */
export const json = (status, body) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

export function corsHeaders(req) {
  return {
    "access-control-allow-origin": req.headers()["origin"] || "*",
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
    "access-control-expose-headers": "content-length",
  };
}

/* One recent set as GET /api/surveys/recent/ returns it (RecentSetsView). */
export function recentSet({ id, region = "", daysAgo = 1, sample = "maharashtra", tid = true, sonar = {}, vehicle = {} }) {
  const up = new Date(Date.now() - daysAgo * 86400000);
  const ex = new Date(up.getTime() + 7 * 86400000);
  const f = SAMPLE_FILES[sample];
  const size = (n) => fs.statSync(path.join(SAMPLES, n)).size;
  const files = [{ role: "elevation", name: f.elev, size: size(f.elev), info: "" }];
  if (tid) files.push({ role: "tid", name: f.tid, size: size(f.tid), info: "" });
  return { group_id: id, uploaded_at: up.toISOString(), expires_at: ex.toISOString(), region, sonar, vehicle, files };
}

/* apiOverrides entry for the download endpoint: presigned URLs on the fake S3 host. */
export function downloadOverride(sets) {
  return {
    "/api/surveys/sets/*": (route, req) => {
      const m = new URL(req.url()).pathname.match(/^\/api\/surveys\/sets\/([^/]+)\/download\/$/);
      const st = m && sets.find((s) => s.group_id === decodeURIComponent(m[1]));
      if (!st) return json(404, { error: "This data is no longer available." });
      return json(200, { group_id: st.group_id, files: st.files.map((f) => ({ role: f.role, name: f.name, size: f.size, url: `${S3}/${st.group_id}/${encodeURIComponent(f.name)}?X-Amz-Signature=fake` })) });
    },
  };
}

/* Serve the fake presigned URLs from samples/. opts.delay(gid) ms, opts.abort(gid) true → network drop.
   Returns { hits: [{gid, name}] }. */
export async function serveS3(page, opts = {}) {
  const hits = [];
  await page.route(`${S3}/**`, async (route, req) => {
    const u = new URL(req.url());
    const [, , gid, name] = u.pathname.split("/");
    const file = decodeURIComponent(name);
    hits.push({ gid, name: file });
    if (opts.abort && opts.abort(gid)) return route.abort("internetdisconnected");
    const d = opts.delay ? opts.delay(gid) : 0;
    if (d) await new Promise((r) => setTimeout(r, d));
    const body = fs.readFileSync(path.join(SAMPLES, file));
    try {
      await route.fulfill({ status: 200, contentType: "application/octet-stream", headers: corsHeaders(req), body });
    } catch (e) { /* request was cancelled by the page (last click wins) */ }
  });
  return { hits };
}

/* Record every text drawn on a canvas (map labels are canvas text). */
export async function trackCanvasText(page) {
  await page.addInitScript(() => {
    window.__drawn = new Set();
    for (const fn of ["fillText", "strokeText"]) {
      const orig = CanvasRenderingContext2D.prototype[fn];
      CanvasRenderingContext2D.prototype[fn] = function (t, ...rest) { try { window.__drawn.add(String(t)); } catch (e) {} return orig.call(this, t, ...rest); };
    }
  });
}
export const drawnTexts = (page) => page.evaluate(() => Array.from(window.__drawn || []));
export const resetDrawn = (page) => page.evaluate(() => window.__drawn && window.__drawn.clear());

/* ── setup page helpers ───────────────────────────────────── */
export async function pickSample(app, page, id = "maharashtra") {
  const tile = page.locator(`.tile-sample[data-id="${id}"]`);
  await tile.scrollIntoViewIfNeeded();
  await app.tap(tile);
  await expect(page.locator(`.tile-sample.loaded[data-id="${id}"]`)).toBeAttached({ timeout: 30_000 });
}

export async function goSonar(app, page) {
  await app.tap(page.locator('.setup-tab[data-tab="sonar"]'));
  await expect(page.locator('.setup-pane[data-tab="sonar"]')).toBeVisible();
}

/* Press "Open dashboard" and wait until the map is drawn. */
export async function openDashboardNow(app, page, { click = true } = {}) {
  if (click) await app.tap(page.locator("#btn-open"));
  await expect(page.locator("#setup")).toBeHidden({ timeout: 30_000 });
  await page.waitForFunction(() => {
    const v = window.mbesView && window.mbesView();
    return v && v.cssW > 1 && v.mw > 1 && window.mbesProbe(innerWidth / 2, innerHeight / 2) !== null;
  }, null, { timeout: 30_000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await app._layout();
}

export const calls = (app, method, re) => app.api.calls.filter((c) => c.method === method && re.test(c.path));

/* test.use({ recentSets: sets(list) }): Playwright reads a bare array whose
   second item is an object as a [value, options] fixture tuple, so wrap it. */
export const sets = (list) => [list, {}];
