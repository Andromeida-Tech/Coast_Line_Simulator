/* Shared Playwright fixture for the Coastline Survey Planner.

   test("...", async ({ app, page }) => { await app.openDashboard(); ... })

   Options (test.use({...})):
     theme           "light" | "dark"   localStorage mbesTheme before load (default "light")
     signedIn        boolean            fake refresh token + mocked session (default true)
     recentSets      array              GET /api/surveys/recent/ sets (default [])
     apiOverrides    { path: handler }  see tests/fixtures/api-mock.js
     allowedConsole  (string|RegExp)[]  extra console/page errors that do not fail the test
*/
import { test as base, expect } from "@playwright/test";
import { mockApi } from "./api-mock.js";

/* Console/page errors that are not the app's fault. */
const HARMLESS = [/favicon/i, /fonts\.(googleapis|gstatic)\.com/i];

export const test = base.extend({
  theme: ["light", { option: true }],
  signedIn: [true, { option: true }],
  recentSets: [[], { option: true }],
  apiOverrides: [{}, { option: true }],
  allowedConsole: [[], { option: true }],

  app: async ({ page, theme, signedIn, recentSets, apiOverrides, allowedConsole, headless }, use, testInfo) => {
    const errors = [];
    const allowed = [...HARMLESS, ...allowedConsole];
    const harmless = (t) => allowed.some((p) => (typeof p === "string" ? t.includes(p) : p.test(t)));
    page.on("console", (m) => { if (m.type() === "error" && !harmless(m.text() + " " + (m.location()?.url || ""))) errors.push("console: " + m.text()); });
    page.on("pageerror", (e) => { const t = String(e && (e.stack || e.message || e)); if (!harmless(t)) errors.push("pageerror: " + t); });

    /* Web fonts: answer locally so runs are fast and offline-safe. */
    await page.route(/https:\/\/fonts\.googleapis\.com\/.*/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
    await page.route(/https:\/\/fonts\.gstatic\.com\/.*/, (r) => r.fulfill({ status: 404, body: "" }));

    const api = await mockApi(page, { recent: recentSets, signedIn, overrides: apiOverrides });

    /* Toast texts, pushed from the page as they appear (works across reloads). */
    const messages = [];
    await page.exposeFunction("__pwToast", (t) => { messages.push(t); });

    const setTheme = (t) => page.addInitScript((t) => { try { localStorage.setItem("mbesTheme", t); } catch (e) {} }, t);
    await setTheme(theme);
    await page.addInitScript(({ signedIn }) => {
      try {
        if (signedIn && !sessionStorage.getItem("mbes_rt")) sessionStorage.setItem("mbes_rt", "fake-refresh");
      } catch (e) {}
      /* Record every toast text the app shows (#toasts .toast-tx). */
      const seen = new WeakMap();
      const scan = () => {
        document.querySelectorAll("#toasts .toast-tx").forEach((n) => {
          const t = (n.textContent || "").trim();
          if (t && seen.get(n) !== t) { seen.set(n, t); window.__pwToast(t); }
        });
      };
      new MutationObserver(scan).observe(document, { childList: true, subtree: true, characterData: true });
    }, { signedIn });

    /* Test name banner: when you watch a run (--headed, --debug, UI mode) the
       test's name and screen size show in a strip at the top of the page and
       in the window title. Off in normal headless runs, so screenshots and
       measurements are not affected; SHOWTEST=1 forces it on, SHOWTEST=0 off.
       pointer-events: none, so it never takes a click. */
    const showName = process.env.SHOWTEST ? process.env.SHOWTEST !== "0" : !headless;
    if (showName) {
      await page.addInitScript(({ name, size }) => {
        const put = () => {
          if (!document.body || document.getElementById("__pw-name")) return;
          const b = document.createElement("div");
          b.id = "__pw-name";
          b.textContent = "▶ " + name + "  ·  " + size;
          b.setAttribute("aria-hidden", "true");
          b.style.cssText = "position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:2147483647;" +
            "pointer-events:none;max-width:92vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" +
            "font:600 13px/1.3 system-ui,sans-serif;color:#fff;background:rgba(21,37,123,.92);" +
            "padding:5px 14px;border-radius:0 0 10px 10px;box-shadow:0 2px 10px rgba(0,0,0,.25)";
          document.body.appendChild(b);
          document.title = name + " · " + size;
        };
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", put); else put();
        /* the app may set its own title later; keep the test name in it */
        window.addEventListener("load", () => setTimeout(() => { document.title = name + " · " + size; }, 50));
      }, { name: testInfo.title, size: testInfo.project.name });
    }

    const isTouch = !!testInfo.project.use.hasTouch;
    let opened = false;

    const app = {
      page,
      api,
      isTouch,
      isPhone: false,
      isLandscape: false,

      async open({ theme: t } = {}) {
        if (t) await setTheme(t);   /* later init scripts win */
        await page.goto("/");
        await expect(page.locator("#setup")).toBeVisible();
        await expect(page.locator(".tile-sample").first()).toBeAttached();
        opened = true;
        await app._layout();
      },

      async openDashboard(sample = "maharashtra") {
        if (!opened || !(await page.locator("#setup").isVisible())) await app.open();
        const tile = page.locator(`.tile-sample[data-id="${sample}"]`);
        await tile.scrollIntoViewIfNeeded();
        await tile.click();
        await expect(page.locator(`.tile-sample.loaded[data-id="${sample}"]`)).toBeAttached({ timeout: 30_000 });
        await page.locator("#btn-open").click();
        await expect(page.locator("#setup")).toBeHidden({ timeout: 30_000 });
        await page.waitForFunction(() => {
          const v = window.mbesView && window.mbesView();
          return v && v.cssW > 1 && v.cssH > 1 && v.mw > 1 && window.mbesProbe(innerWidth / 2, innerHeight / 2) !== null;
        }, null, { timeout: 30_000 });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await app._layout();
      },

      async _layout() {
        const cls = await page.evaluate(() => document.documentElement.className);
        app.isPhone = /\bmmap-on\b/.test(cls);
        app.isLandscape = /\bmland-on\b/.test(cls);
      },

      async seaPoints() {
        return page.evaluate(() => {
          const cv = document.getElementById("cv-ui"), r = cv.getBoundingClientRect(), out = [];
          const N = 24, x0 = Math.max(0, r.left), y0 = Math.max(0, r.top);
          const x1 = Math.min(innerWidth, r.right), y1 = Math.min(innerHeight, r.bottom);
          for (let j = 1; j < N; j++) for (let i = 1; i < N; i++) {
            const x = Math.round(x0 + (x1 - x0) * i / N), y = Math.round(y0 + (y1 - y0) * j / N);
            if (document.elementFromPoint(x, y) !== cv) continue;
            const p = window.mbesProbe(x, y);
            if (p && p.inside && !p.land && p.depth > 0) out.push({ x, y });
          }
          return out;   /* row-major: stable order */
        });
      },

      async seaPoint(frac = 0.5) {
        let pts = await app.seaPoints();
        for (let k = 0; pts.length < 10 && k < 4; k++) {
          await app.tap(page.locator("#btn-zin"));
          await page.waitForTimeout(150);
          pts = await app.seaPoints();
        }
        if (!pts.length) throw new Error("seaPoint: no sea visible on the map");
        return pts[Math.min(pts.length - 1, Math.max(0, Math.floor(frac * pts.length)))];
      },

      async clickSea(frac = 0.5) {
        const p = await app.seaPoint(frac);
        if (isTouch) await page.touchscreen.tap(p.x, p.y);
        else await page.mouse.click(p.x, p.y);
        return p;
      },

      /* click for mouse projects, tap for touch projects */
      async tap(locator) {
        if (isTouch) await locator.tap();
        else await locator.click();
      },

      async openPanel(id) {
        await app._layout();
        if (app.isPhone) {
          await page.evaluate((id) => window.mbesSheet.open(id, "half"), id);
          await expect(page.locator("#" + id)).toBeVisible();
          return;
        }
        const btn = page.locator(`.rail-btn[data-panel="${id}"], .rail-btn[data-toggle="${id}"]`).first();
        if ((await btn.getAttribute("aria-pressed")) !== "true") await app.tap(btn);
        await expect(btn).toHaveAttribute("aria-pressed", "true");
        await expect(page.locator("#" + id)).toBeVisible();
      },

      /* Synchronous; `await app.messages()` works as well. Toast texts land a
         moment after they are shown, so use expect.poll(() => app.messages()). */
      messages() {
        return messages.slice();
      },

      unmockedCalls() {
        return api.unmocked.slice();
      },
    };

    await use(app);

    if (errors.length) {
      await testInfo.attach("console-errors", { body: errors.join("\n"), contentType: "text/plain" });
      throw new Error("Console/page errors during the test:\n" + errors.join("\n"));
    }
  },
});

export { expect };
