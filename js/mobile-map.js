/* mobile-map.js — phone layout, part 1: "map first" (phones and portrait touch tablets, PHONE_MQ).
   Works with mobile-map.css. On phones it
     - turns the top bar into a compact one: "Coastline" + region name, and a
       round ⋯ button whose menu holds the existing theme switch, Setup,
       Sign out and the user email (the same elements, moved, not copied);
     - shows four of the stats as a slim strip under the top bar (CSS does the
       placing; here only the labels get shorter);
     - folds the Map layers toolbar into one round button that opens the same
       buttons as a labelled vertical menu;
     - folds the legend strip into a "Legend" chip that expands on tap.
   Everything moved is put back exactly where it was when PHONE_MQ stops
   matching (wider screen, or a tablet turned to landscape). The bottom
   sheet and tab bar are mobile-sheet.js; it publishes --m-sheet-h. */
(function () {
  "use strict";
  /* phone layout: phones (both ways up; landscape = rail + side panel, see
     mobile-sheet.js), and portrait touch tablets (same list in mobile-*.css) */
  var PHONE_MQ = "(max-width: 640px), (pointer: coarse) and (orientation: portrait) and (max-width: 1100px), (pointer: coarse) and (orientation: landscape) and (max-height: 500px), (max-width: 950px) and (orientation: landscape) and (max-height: 500px)";
  var MQ = window.matchMedia(PHONE_MQ);
  var $ = function (id) { return document.getElementById(id); };
  var on = false;
  var parked = [];          /* [element, comment marker] for every moved node */
  var built = null;         /* our own nodes, created once */
  var SHORT = { "st-seabed": "Seabed", "st-alt": "Altitude", "st-swath": "Swath", "st-track": "Track" };

  function svg(path) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + path + "</svg>";
  }
  function make(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html) n.innerHTML = html;
    return n;
  }

  /* move a node somewhere else, leaving a marker so it can go back */
  function park(node, into) {
    if (!node || !into) return;
    var mark = document.createComment("mmap:" + (node.id || node.className));
    node.parentNode.insertBefore(mark, node);
    parked.push([node, mark]);
    into.appendChild(node);
  }
  function unparkAll() {
    for (var i = parked.length - 1; i >= 0; i--) {
      var p = parked[i];
      if (p[1].parentNode) { p[1].parentNode.insertBefore(p[0], p[1]); p[1].parentNode.removeChild(p[1]); }
    }
    parked = [];
  }

  function build() {
    if (built) return built;
    var b = {};
    /* top bar: the logo and rule of .tb-brand stay, then a short title
       (the full one on portrait tablets) and the region, then ⋯ */
    b.brand = make("span", "mmap-brand",
      '<span class="mmap-title">Coastline<span class="mmap-title-x"> Survey Planner</span></span><small class="mmap-region"></small>');
    b.more = make("button", "mmap-round mmap-more",
      svg('<circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/>'));
    b.more.type = "button";
    b.more.id = "mmap-more";
    b.more.setAttribute("aria-label", "More: theme, setup, sign out");
    b.more.setAttribute("aria-haspopup", "true");
    b.more.setAttribute("aria-expanded", "false");
    b.menu = make("div", "mmap-menu");
    b.menu.id = "mmap-menu";
    b.menu.hidden = true;
    b.menu.setAttribute("role", "group");
    b.menu.setAttribute("aria-label", "Account and appearance");
    b.more.setAttribute("aria-controls", "mmap-menu");
    b.mEmail = make("div", "mmap-mi mmap-mi-email");
    b.mTheme = make("div", "mmap-mi mmap-mi-theme", '<span class="mmap-mi-tx">Dark mode</span>');
    b.mBtns = make("div", "mmap-mi-btns");
    b.menu.appendChild(b.mEmail);
    b.menu.appendChild(b.mTheme);
    b.menu.appendChild(b.mBtns);
    /* tapping the "Dark mode" text flips the switch too */
    b.mTheme.addEventListener("click", function (e) {
      var t = $("theme-btn");
      if (t && !t.contains(e.target)) t.click();
    });
    b.mBtns.addEventListener("click", function (e) {
      if (e.target.closest("button")) closeMenu();
    });
    b.more.addEventListener("click", function (e) {
      e.stopPropagation();
      if (b.menu.hidden) { closeLayers(); openMenu(); } else closeMenu();
    });

    /* layers: one round button */
    b.lfab = make("button", "mmap-round mmap-layers-fab",
      svg('<path d="M12 3l9 5-9 5-9-5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M3 13l9 5 9-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'));
    b.lfab.type = "button";
    b.lfab.setAttribute("aria-label", "Map layers");
    b.lfab.setAttribute("aria-expanded", "false");
    b.lfab.setAttribute("aria-controls", "layers");
    b.lfab.addEventListener("click", function (e) {
      e.stopPropagation();
      if (document.body.classList.contains("mmap-layers-open")) closeLayers(); else { closeMenu(); openLayers(); }
    });

    /* legend chip + close button inside the expanded strip */
    b.chip = make("button", "mmap-legend-chip", '<span class="mmap-mini" aria-hidden="true"></span>Legend');
    b.chip.type = "button";
    b.chip.setAttribute("aria-expanded", "false");
    b.chip.addEventListener("click", function () { setLegend(true); });
    b.lx = make("button", "mmap-legend-x", "×");
    b.lx.type = "button";
    b.lx.setAttribute("aria-label", "Fold the legend");
    b.lx.addEventListener("click", function () { setLegend(false); });
    built = b;
    return b;
  }

  /* ── ⋯ menu ─────────────────────────────────────────────── */
  function openMenu() {
    if (!built) return;
    built.menu.hidden = false;
    built.more.setAttribute("aria-expanded", "true");
  }
  function closeMenu() {
    if (!built) return;
    built.menu.hidden = true;
    built.more.setAttribute("aria-expanded", "false");
  }
  /* ── layers menu ────────────────────────────────────────── */
  function openLayers() {
    document.body.classList.add("mmap-layers-open");
    if (built) built.lfab.setAttribute("aria-expanded", "true");
  }
  function closeLayers() {
    document.body.classList.remove("mmap-layers-open");
    if (built) built.lfab.setAttribute("aria-expanded", "false");
  }
  /* ── legend ─────────────────────────────────────────────── */
  function setLegend(open) {
    document.body.classList.toggle("mmap-legend-open", !!open);
    if (built) built.chip.setAttribute("aria-expanded", String(!!open));
  }
  /* the chip's little bar shows the current legend colours */
  function paintChip() {
    if (!built) return;
    var cols = [];
    Array.prototype.forEach.call(document.querySelectorAll("#lg-base .dbar i, #lg-base .ls-chip i"), function (i) {
      var c = getComputedStyle(i).backgroundColor;
      if (c && c !== "rgba(0, 0, 0, 0)" && cols.length < 12) cols.push(c);
    });
    var mini = built.chip.querySelector(".mmap-mini");
    if (cols.length > 1) mini.style.background = "linear-gradient(90deg," + cols.join(",") + ")";
    else mini.style.removeProperty("background");
  }

  function syncRegion() {
    if (!built) return;
    var t = ($("tb-region") || {}).textContent || "";
    built.brand.querySelector(".mmap-region").textContent = t.split(" · ")[0];
  }

  /* ── apply / restore ────────────────────────────────────── */
  function apply() {
    if (on) return;
    var tb = $("topbar"), acts = tb && tb.querySelector(".tb-actions");
    if (!tb || !acts) return;
    var b = build();
    on = true;
    document.documentElement.classList.add("mmap-on");

    var brand = tb.querySelector(".tb-brand");
    if (brand) brand.appendChild(b.brand);
    syncRegion();
    acts.appendChild(b.more);
    tb.appendChild(b.menu);
    park($("user-email"), b.mEmail);
    park($("theme-btn"), b.mTheme);
    park($("btn-setup"), b.mBtns);
    park($("logout-btn"), b.mBtns);

    Object.keys(SHORT).forEach(function (id) {
      var v = $(id), lab = v && v.parentNode.querySelector(".stat-label");
      if (!lab) return;
      lab.setAttribute("data-mmap-orig", lab.textContent);
      lab.textContent = SHORT[id];
    });

    var layers = $("layers");
    if (layers) layers.parentNode.insertBefore(b.lfab, layers);

    var strip = document.querySelector("#legend-dock > .legend-strip");
    if (strip) {
      strip.parentNode.insertBefore(b.chip, strip);
      strip.appendChild(b.lx);
    }
    paintChip();
    relayout();
  }

  function restore() {
    if (!on) return;
    on = false;
    closeMenu(); closeLayers(); setLegend(false);
    unparkAll();
    var b = built;
    [b.brand, b.more, b.menu, b.lfab, b.chip, b.lx].forEach(function (n) {
      if (n.parentNode) n.parentNode.removeChild(n);
    });
    Array.prototype.forEach.call(document.querySelectorAll(".stat-label[data-mmap-orig]"), function (lab) {
      lab.textContent = lab.getAttribute("data-mmap-orig");
      lab.removeAttribute("data-mmap-orig");
    });
    document.documentElement.classList.remove("mmap-on");
    relayout();
  }

  var rlTimer = 0;
  function relayout() {
    clearTimeout(rlTimer);
    rlTimer = setTimeout(function () {
      if (typeof window.mbesRelayout === "function") {
        try { window.mbesRelayout(); } catch (e) { /* dashboard not ready yet */ }
      }
    }, 60);
  }

  function sync() { if (MQ.matches) apply(); else restore(); }

  /* close menus on outside tap and Esc */
  document.addEventListener("pointerdown", function (e) {
    if (!on || !built) return;
    if (!built.menu.hidden && !built.menu.contains(e.target) && !built.more.contains(e.target)) closeMenu();
    if (document.body.classList.contains("mmap-layers-open")) {
      var l = $("layers");
      if (!(l && l.contains(e.target)) && !built.lfab.contains(e.target)) closeLayers();
    }
  }, true);
  /* a tap on the expanded legend's plain area folds it again */
  document.addEventListener("click", function (e) {
    if (!on || !document.body.classList.contains("mmap-legend-open")) return;
    var strip = e.target.closest && e.target.closest("#legend-dock > .legend-strip");
    if (strip && !e.target.closest("button, input, label, a, .seg, .info")) setLegend(false);
  });
  document.addEventListener("keydown", function (e) {
    if (!on || e.key !== "Escape" || !built) return;
    if (!built.menu.hidden) { closeMenu(); built.more.focus(); }
    if (document.body.classList.contains("mmap-layers-open")) { closeLayers(); built.lfab.focus(); }
    if (document.body.classList.contains("mmap-legend-open")) { setLegend(false); built.chip.focus(); }
  });

  function start() {
    var reg = $("tb-region");
    if (reg) new MutationObserver(syncRegion).observe(reg, { childList: true, characterData: true, subtree: true });
    var lg = $("lg-base");
    if (lg) new MutationObserver(function () { if (on) paintChip(); }).observe(lg, { childList: true, subtree: true });
    new MutationObserver(function () { if (on) setTimeout(paintChip, 50); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    if (MQ.addEventListener) MQ.addEventListener("change", sync); else MQ.addListener(sync);
    /* resize too: some browsers are late with the media-query event */
    window.addEventListener("orientationchange", function () { sync(); relayout(); });
    window.addEventListener("resize", function () { sync(); if (on) relayout(); });
    sync();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
