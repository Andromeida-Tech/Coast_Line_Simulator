/* mobile-sheet.js — phone layout: bottom tab bar + bottom sheet.
   ─────────────────────────────────────────────────────────────────
   In the phone layout (PHONE_MQ: phones, portrait touch tablets; landscape
   phones get a side variant, see below) the left
   tool rail goes away. A tab bar
   at the bottom (Controls, Mission, Readout, Coast, Views) opens one
   panel at a time in a bottom sheet that snaps to three heights:
     peek  ~150 px  — the title and the first controls
     half          — the sheet's top at half the screen
     full          — the top just under the top bar
   Drag the grab handle or the panel title to resize (snaps on release,
   with a flick carrying it on); tap a tab to open its panel at half, tap
   the open tab again to switch between peek and half.

   The cards themselves (#panel, #mission (with the Waypoints section), #readout,
   #coastcard, #sv-panel) are moved into the sheet, and put back exactly
   where they were (comment placeholders mark the spots) when the screen
   gets wider; the desktop rail state is then re-applied by app.js.

   --m-sheet-h on <html> = px covered at the bottom (tab bar + visible
   sheet) while on a phone, unset on desktop; mobile-map.* uses it.
   window.mbesSheet = { open(tab, snap), snap(name), state() } for others.
   Ids and classes here are prefixed msheet-.

   Phone landscape (LAND_MQ: a phone turned sideways, at most 500 px tall):
   the tab bar is a slim rail on the left and the sheet is a side panel on
   the right, under the top bar, that slides open or closed. The snap names
   are kept, so turning the phone back restores the same state:
     peek          -> closed (nothing covered)
     half, full    -> open
   --m-sheet-h is then 0, --m-sheet-w = px covered at the right (the open
   panel, else 0) and --m-rail-w = the rail's width; in portrait both are 0.
   html.mland-on marks the landscape variant (the landscape CSS in
   mobile-sheet.css / mobile-map.css also requires it, so the JS decision
   is the single source: see landNow(), which keeps portrait while typing). Swipe the panel's edge handle
   or title to the right, or tap the open tab again, to close it.

   Mission tab: opens at full height and has its own Planner | Summary
   switch. Summary holds #ms-sbody (moved out of the floating
   #ms-summary card, which phones hide; it goes back on desktop). When a
   zone is closed and a mission computed, the Mission tab flips to
   Summary at full height by itself. */
(function () {
  "use strict";
  /* phone layout: phones (both ways up), and portrait touch tablets (same lists in mobile-*.css) */
  var PHONE_MQ = "(max-width: 640px), (pointer: coarse) and (orientation: portrait) and (max-width: 1100px), (pointer: coarse) and (orientation: landscape) and (max-height: 500px), (max-width: 950px) and (orientation: landscape) and (max-height: 500px)";
  /* its landscape variant: a phone on its side (rail left, side panel right) */
  var LAND_MQ = "(pointer: coarse) and (orientation: landscape) and (max-height: 500px), (max-width: 950px) and (orientation: landscape) and (max-height: 500px)";
  var MQ = window.matchMedia(PHONE_MQ), LMQ = window.matchMedia(LAND_MQ);
  var TABS = [
    { id: "panel",     label: "Controls", cards: ["panel"],            icon: '.rail-btn[data-panel="panel"]' },
    { id: "mission",   label: "Mission",  cards: ["mission"],          icon: '.rail-btn[data-panel="mission"]' },
    { id: "readout",   label: "Readout",  cards: ["readout"],          icon: '.rail-btn[data-panel="readout"]' },
    { id: "coastcard", label: "Coast",    cards: ["coastcard"],        icon: '.rail-btn[data-panel="coastcard"]' },
    { id: "sv-panel",  label: "Views",    cards: ["sv-panel"],         icon: '.rail-btn[data-toggle="sv-panel"]' },
  ];
  var ALL_CARDS = ["panel", "mission", "readout", "coastcard", "sv-panel"];
  /* the part of each card that also works as a drag handle */
  var TITLE_SEL = "#panel > h2, #mission > h2, #readout > h2, #coastcard > h3:first-of-type, #sv-panel > .card-head";
  var PEEK = 150, DUR = 260;
  /* the height each tab opens at */
  function defSnap(id) { return id === "mission" ? "full" : "half"; }

  var on = false, built = false, active = "panel", snap = "peek", curH = 0;
  var land = false, curX = 0;          /* landscape: panel shift to the right, px (0 = open) */
  var sheet, grab, body, tabbar, places = {}, refreshT = 0;

  function $(id) { return document.getElementById(id); }
  function call(fn) { if (typeof window[fn] === "function") { try { window[fn](); } catch (e) { console.error(e); } } }

  /* ── build the sheet and the tab bar (once) ─────────────────────── */
  function build() {
    if (built) return true;
    var host = $("app-root") || document.body;
    if (!$("panel")) return false;
    sheet = document.createElement("section");
    sheet.id = "msheet"; sheet.className = "msheet"; sheet.setAttribute("aria-label", "Panel");
    sheet.dataset.snap = snap;
    grab = document.createElement("div");
    grab.className = "msheet-grab";
    grab.setAttribute("role", "button"); grab.tabIndex = 0;
    grab.setAttribute("aria-label", "Resize the panel");
    grab.innerHTML = '<span class="msheet-handle" aria-hidden="true"></span>';
    body = document.createElement("div");
    body.className = "msheet-body"; body.id = "msheet-body";
    sheet.appendChild(grab); sheet.appendChild(body);

    tabbar = document.createElement("nav");
    tabbar.id = "msheet-tabs"; tabbar.className = "msheet-tabs";
    tabbar.setAttribute("role", "tablist"); tabbar.setAttribute("aria-label", "Panels");
    TABS.forEach(function (t) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "msheet-tab"; b.dataset.tab = t.id;
      b.setAttribute("role", "tab"); b.setAttribute("aria-selected", "false"); b.setAttribute("aria-controls", "msheet-body");
      var src = document.querySelector(t.icon), svg = src && src.querySelector("svg");
      b.innerHTML = '<span class="msheet-pill" aria-hidden="true">' + (svg ? svg.outerHTML : "") + '</span><span class="msheet-lab">' + t.label + "</span>";
      b.addEventListener("click", function () { tapTab(t.id); });
      tabbar.appendChild(b);
    });
    host.appendChild(sheet); host.appendChild(tabbar);

    initDrag();
    grab.addEventListener("keydown", function (e) {
      var order = ["peek", "half", "full"], i = order.indexOf(snap);
      if (land) {
        if (e.key === "ArrowRight") { setSnap("peek"); e.preventDefault(); }
        else if (e.key === "ArrowLeft") { if (snap === "peek") setSnap(defSnap(active)); e.preventDefault(); }
        else if (e.key === "Enter" || e.key === " ") { setSnap(snap === "peek" ? defSnap(active) : "peek"); e.preventDefault(); }
        return;
      }
      if (e.key === "ArrowUp") { setSnap(order[Math.min(2, i + 1)]); e.preventDefault(); }
      else if (e.key === "ArrowDown") { setSnap(order[Math.max(0, i - 1)]); e.preventDefault(); }
      else if (e.key === "Enter" || e.key === " ") { setSnap(snap === "peek" ? "half" : "peek"); e.preventDefault(); }
    });
    /* the Side views close button folds the sheet down instead */
    var x = $("sv-close");
    if (x) x.addEventListener("click", function (e) {
      if (!on) return;
      e.stopImmediatePropagation(); setSnap("peek");
    }, true);
    /* a running simulation wants the map: fold to peek when it starts */
    var sim = $("btn-sim");
    if (sim && window.MutationObserver) new MutationObserver(function () {
      if (on && sim.getAttribute("aria-pressed") === "true" && snap !== "peek") setSnap("peek");
    }).observe(sim, { attributes: true, attributeFilter: ["aria-pressed"] });
    /* landscape: the 3D panel wants the free map area, fold the side panel */
    var v3 = $("v3d");
    if (v3 && window.MutationObserver) new MutationObserver(function () {
      if (on && land && !v3.hidden && snap !== "peek") setSnap("peek");
    }).observe(v3, { attributes: true, attributeFilter: ["hidden"] });
    buildMission();
    built = true;
    return true;
  }

  /* ── Mission: Planner | Summary ──────────────────────────────────── */
  var msView = "planner", mseg, msum, msempty, msub, msPlace = null;
  var msClosed = false, msPending = false, msCorners = 0;
  function buildMission() {
    var mis = $("mission"), ms = $("ms-summary");
    if (!mis || !ms) return;
    mseg = document.createElement("div");
    mseg.className = "seg msheet-mseg"; mseg.setAttribute("role", "group"); mseg.setAttribute("aria-label", "Mission view");
    mseg.innerHTML = '<button type="button" data-v="planner" aria-pressed="true">Planner</button>' +
                     '<button type="button" data-v="summary" aria-pressed="false">Summary</button>';
    Array.prototype.forEach.call(mseg.querySelectorAll("button"), function (b) {
      b.addEventListener("click", function () { setMsView(b.dataset.v); });
    });
    msum = document.createElement("div");
    msum.className = "msheet-msum"; msum.id = "msheet-msum";
    msempty = document.createElement("p");
    msempty.className = "msheet-empty";
    msum.appendChild(msempty);
    msub = document.createElement("span");
    msub.className = "msheet-sub"; msub.setAttribute("aria-hidden", "true");
    mis.addEventListener("click", function (event) {
      if (!on || active !== "mission") return;
      var button = event.target.closest("button");
      if (!button) return;
      if (button.id === "ms-tab-advanced") {
        setMsView("planner");
        if (!land) setSnap("half");
      } else if (button.id === "ms-adv-fixed" || button.id === "ms-adv-opposite") {
        setSnap("peek");
      }
    });
    document.addEventListener("mbes:width-applied", function () {
      /* Keep the finished outline editable in Planner. The normal close-zone
         gesture still opens Summary automatically. */
      msClosed = true; msPending = false;
      if (on && active === "mission") { setMsView("planner"); setSnap("half"); }
    });
    if (window.MutationObserver) {
      var mo = new MutationObserver(msSync);
      mo.observe(ms, { attributes: true, attributeFilter: ["hidden"] });
      if ($("ms-hint")) mo.observe($("ms-hint"), { childList: true, characterData: true, subtree: true });
      if ($("btn-mode-zone")) mo.observe($("btn-mode-zone"), { attributes: true, attributeFilter: ["aria-pressed"] });
    }
    msClosed = !!(window.mbesView && window.mbesView().zoneClosed);
  }
  /* the zone plan is shown in Zone mode, and in View after Zone (app.js) */
  function zoneMode() {
    var v = window.mbesView ? window.mbesView() : null;
    if (v && v.plan) return v.plan === "zone";
    var z = $("btn-mode-zone"); return !!z && z.getAttribute("aria-pressed") === "true";
  }
  function hasMission() { var ms = $("ms-summary"); return !!ms && !ms.hidden; }
  function setMsView(v) {
    msView = v === "summary" ? "summary" : "planner";
    var mis = $("mission");
    if (mis) mis.classList.toggle("msheet-sum", on && msView === "summary");
    if (mseg) Array.prototype.forEach.call(mseg.querySelectorAll("button"), function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.v === msView));
    });
    if (on && active === "mission") body.scrollTop = 0;
  }
  /* runs after app.js re-renders the mission (hint, summary visibility, mode) */
  function msSync() {
    var view = window.mbesView && window.mbesView(), closed = !!(view && view.zoneClosed);
    msCorners = view ? view.zone : 0;
    if (closed && !msClosed) msPending = true;      /* the zone was just closed */
    if (!closed) msPending = false;
    msClosed = closed;
    var got = hasMission(), zm = zoneMode();
    if (msPending && got) {
      msPending = false;
      if (on && zm) {
        setMsView("summary");
        if (active === "mission") setSnap("full");  /* other tabs are left alone */
      }
    }
    if (!mseg) return;
    var sb = mseg.querySelector('[data-v="summary"]');
    sb.setAttribute("aria-disabled", String(!got));
    msempty.textContent = closed && !zm ? "Choose Zone to see the mission summary."
                                        : "Close a survey zone to see the mission summary.";
    msempty.hidden = got;
    var sbody = $("ms-sbody"); if (sbody && on) sbody.hidden = !got;
    msub.textContent = zm ? "Survey zone" + (msCorners ? " · " + msCorners + " corner" + (msCorners > 1 ? "s" : "") : "") : "Waypoints";
  }
  /* On phones the sheet holds both the planner and the summary, so its
     title reads "Mission" (the tab's name); desktop keeps "Mission planner". */
  var msTitleNode = null, msTitleOrig = null;
  function msTitle(on) {
    var h2 = $("mission") && $("mission").querySelector(":scope > h2");
    if (on) {
      var t = h2 && h2.firstChild;
      if (t && t.nodeType === 3 && msTitleNode !== t) { msTitleNode = t; msTitleOrig = t.textContent; }
      if (msTitleNode) msTitleNode.textContent = "Mission";
    } else if (msTitleNode) { msTitleNode.textContent = msTitleOrig; msTitleNode = null; }
  }
  function msEnter() {
    var mis = $("mission"), sbody = $("ms-sbody"), h2 = mis && mis.querySelector(":scope > h2");
    if (!mis || !mseg) return;
    msTitle(true);
    if (h2) { h2.parentNode.insertBefore(mseg, h2.nextSibling); h2.appendChild(msub); }
    else mis.insertBefore(mseg, mis.firstChild);
    mis.appendChild(msum);
    if (sbody) {
      if (!msPlace) { msPlace = document.createComment(" msheet: #ms-sbody "); sbody.parentNode.insertBefore(msPlace, sbody); }
      msum.appendChild(sbody);
    }
    setMsView(msView); msSync();
  }
  function msLeave() {
    var mis = $("mission"), sbody = $("ms-sbody");
    msTitle(false);
    if (sbody && msPlace && msPlace.parentNode) { msPlace.parentNode.insertBefore(sbody, msPlace.nextSibling); sbody.hidden = false; }
    [mseg, msum, msub].forEach(function (n) { if (n && n.parentNode) n.parentNode.removeChild(n); });
    if (mis) mis.classList.remove("msheet-sum");
  }

  /* ── heights ─────────────────────────────────────────────────────── */
  function tabH() { return tabbar ? tabbar.getBoundingClientRect().height || 64 : 64; }
  /* On-screen keyboard (mobile-keyboard.js, window.mbesKb): while it is up
     in portrait the tab bar hides under it and the sheet sits on top of it,
     so the px covered at the bottom is the keyboard, not the tab bar. */
  function kbH() { var k = window.mbesKb; return on && !land && k && k.up() ? k.height() : 0; }
  function botH() { return kbH() || tabH(); }
  /* landscape variant: the viewport shape, except while a field is being
     typed into on a phone held upright (a keyboard that shrinks the page
     can make it wider than tall; the layout must not flip then) */
  function landNow() { var k = window.mbesKb; return LMQ.matches && !(k && k.holdPortrait()); }
  function topY() {
    var tb = $("topbar"), y = 0;
    if (tb && tb.offsetParent !== null) y = tb.getBoundingClientRect().bottom;
    return Math.max(56, Math.round(y) + 6);
  }
  /* Height the open panel really needs: the grab handle plus its content.
     Children sit at the top of the body (normal flow), so their extent does
     not depend on how tall the sheet currently is. */
  function contentH() {
    if (!body || !grab) return Infinity;
    var kids = [].filter.call(body.children, function (n) { return n.offsetParent !== null && n.getBoundingClientRect().height > 0; });
    if (!kids.length) return Infinity;
    var top = Infinity, bot = -Infinity;
    kids.forEach(function (n) { var r = n.getBoundingClientRect(); top = Math.min(top, r.top); bot = Math.max(bot, r.bottom); });
    var cs = getComputedStyle(body);
    return grab.offsetHeight + (bot - top) + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) + 2;
  }
  /* "full" is the panel's own height, up to the screen limit, so a short
     panel (Controls, Readout, Coast) never opens onto empty space; long ones
     (Mission, Views) still reach the top. Half is capped the same way. */
  function heights() {
    var vh = window.innerHeight, t = tabH();
    var full = Math.max(PEEK, Math.min(Math.round(vh - t - topY()), Math.ceil(contentH())));
    /* half: the top at half the screen; a panel only a little taller than
       that (up to 10% of the screen, e.g. Controls with its stepper grid)
       opens whole instead of clipping its last row */
    var want = Math.max(PEEK + 60, Math.round(vh * 0.5 - t));
    var half = Math.min(full, full <= want + Math.round(vh * 0.1) ? full : want);
    var H = { peek: Math.min(PEEK, full), half: half, full: full };
    /* keyboard up: same snap heights, capped to the room above it */
    var k = kbH();
    if (k) {
      var room = Math.max(60, Math.round(vh - k - topY()));
      H.peek = Math.min(H.peek, room); H.half = Math.min(H.half, room); H.full = Math.min(H.full, room);
    }
    return H;
  }
  function setVar(h) {
    var st = document.documentElement.style;
    st.setProperty("--m-sheet-h", Math.round(botH() + h) + "px");
    st.setProperty("--m-sheet-w", "0px");
    st.setProperty("--m-rail-w", "0px");
  }
  function applyHeight(h, animate) {
    curH = h;
    sheet.style.transform = "";
    sheet.classList.remove("msheet-closed");
    sheet.classList.toggle("msheet-anim", !!animate);
    sheet.style.height = Math.round(h) + "px";
    setVar(h);
  }
  /* landscape: the side panel's width, and sliding it (x = px to the right) */
  function panelW() { return sheet.getBoundingClientRect().width || 340; }
  function railW() { return tabbar ? Math.round(tabbar.getBoundingClientRect().width) : 0; }
  function applySide(x, animate) {
    var w = panelW();
    curX = Math.max(0, Math.min(w, x));
    sheet.classList.toggle("msheet-anim", !!animate);
    sheet.style.height = "";
    sheet.style.transform = curX ? "translateX(" + Math.round(curX) + "px)" : "";
    sheet.classList.toggle("msheet-closed", curX >= w - 1);
    var st = document.documentElement.style;
    st.setProperty("--m-sheet-h", "0px");
    st.setProperty("--m-sheet-w", Math.round(w - curX) + "px");
    st.setProperty("--m-rail-w", railW() + "px");
  }
  /* the panel or rail can change size without a resize event (shown after
     setup, safe areas, fonts): keep --m-sheet-w / --m-rail-w true */
  var sideRO = null;
  function watchSide() {
    if (sideRO || !window.ResizeObserver) return;
    sideRO = new ResizeObserver(function () {
      if (on && land && !dragging()) applySide(snap === "peek" ? panelW() : 0, false);
    });
    sideRO.observe(sheet); sideRO.observe(tabbar);
  }
  function setSnap(name, noAnim) {
    if (!on) { snap = name; return; }
    snap = name;
    sheet.dataset.snap = name;
    if (!fitWatched) watchFit();
    if (land) {
      watchSide();
      applySide(name === "peek" ? panelW() : 0, !noAnim);
      curH = 0;
      scheduleRefresh(noAnim ? 0 : DUR + 20);
      return;
    }
    applyHeight(heights()[name], !noAnim);
    scheduleRefresh(noAnim ? 0 : DUR + 20);
  }
  /* keep fitting when the open panel's content grows or shrinks */
  var fitT = 0, fitWatched = false;
  function dragging() { return !!(sheet && sheet.classList.contains("msheet-drag")); }
  function watchFit() {
    fitWatched = true;
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(refit);
      ["panel", "mission", "readout", "coastcard", "sv-panel", "ms-sbody"].forEach(function (id) { var n = $(id); if (n) ro.observe(n); });
    }
    window.addEventListener("resize", refit);
  }
  function refit() {
    clearTimeout(fitT);
    fitT = setTimeout(function () {
      if (!on || land || dragging()) return;
      var want = heights()[snap];
      if (Math.abs(want - curH) > 2) applyHeight(want, true);
    }, 60);
  }
  /* canvases read their size when drawn: redraw once things have settled */
  function scheduleRefresh(ms) {
    clearTimeout(refreshT);
    refreshT = setTimeout(function () { if (on) call("mbesRefreshPanels"); }, ms || 0);
  }

  /* ── tabs ────────────────────────────────────────────────────────── */
  function showTab(id) {
    active = id;
    TABS.forEach(function (t) {
      var c = $(t.cards[0]); if (c) c.hidden = t.id !== id;
    });
    Array.prototype.forEach.call(tabbar.querySelectorAll(".msheet-tab"), function (b) {
      b.setAttribute("aria-selected", String(b.dataset.tab === id));
    });
    var c = $(id), h = c && c.querySelector("h2, h3");
    var lab = h ? (h.firstChild && h.firstChild.nodeType === 3 ? h.firstChild.textContent : h.textContent) : "";
    sheet.setAttribute("aria-label", lab.trim() || "Panel");
    body.scrollTop = 0;
    call("mbesRefreshPanels");
  }
  function tapTab(id) {
    if (!on) return;
    if (id === active) { setSnap(snap === "peek" ? defSnap(id) : "peek"); return; }
    showTab(id); setSnap(defSnap(id));
  }

  /* ── dragging the handle / title ─────────────────────────────────── */
  function initDrag() {
    var st = null;
    function interactive(t) { return t.closest && t.closest("button:not(.msheet-grab), input, select, textarea, a, label, .info"); }
    sheet.addEventListener("pointerdown", function (e) {
      if (!on || (e.button !== undefined && e.button !== 0)) return;
      var t = e.target, onGrab = !!(t.closest && t.closest(".msheet-grab"));
      if (!onGrab && !(t.closest && t.closest(TITLE_SEL) && body.contains(t))) return;
      if (!onGrab && interactive(t)) return;
      st = { id: e.pointerId, y0: e.clientY, h0: curH, x0: e.clientX, xs: curX, side: land, moved: false, grab: onGrab,
             pts: [[e.timeStamp || Date.now(), land ? e.clientX : e.clientY]] };
      try { (e.target.setPointerCapture ? e.target : sheet).setPointerCapture(e.pointerId); } catch (_) {}
      sheet.classList.add("msheet-drag");
      sheet.classList.remove("msheet-anim");
    });
    sheet.addEventListener("pointermove", function (e) {
      if (!st || e.pointerId !== st.id) return;
      if (st.side) {
        var dx = e.clientX - st.x0;
        if (!st.moved && Math.abs(dx) < 5) return;
        st.moved = true;
        var x = st.xs + dx;
        if (x < 0) x = x * 0.25;                 /* a little give past "open" */
        applySide(Math.max(0, x), false);
        st.pts.push([e.timeStamp || Date.now(), e.clientX]);
        if (st.pts.length > 6) st.pts.shift();
        e.preventDefault();
        return;
      }
      var dy = e.clientY - st.y0;
      if (!st.moved && Math.abs(dy) < 5) return;
      st.moved = true;
      var H = heights(), h = st.h0 - dy;
      /* a little give past the ends */
      if (h > H.full) h = H.full + (h - H.full) * 0.25;
      if (h < H.peek) h = H.peek - (H.peek - h) * 0.25;
      applyHeight(h, false);
      st.pts.push([e.timeStamp || Date.now(), e.clientY]);
      if (st.pts.length > 6) st.pts.shift();
      e.preventDefault();
    });
    function end(e) {
      if (!st || (e && e.pointerId !== st.id)) return;
      var s = st; st = null;
      sheet.classList.remove("msheet-drag");
      if (!s.moved) {
        if (s.grab && e && e.type === "pointerup") setSnap(snap === "peek" ? (s.side ? defSnap(active) : "half") : "peek");
        return;
      }
      if (s.side) {
        /* positive velocity = to the right (closing) */
        var p0 = s.pts[0], p1 = s.pts[s.pts.length - 1], t = Math.max(1, p1[0] - p0[0]);
        var vx = (p1[1] - p0[1]) / t; if (!isFinite(vx) || t > 300) vx = 0;
        var shut = curX + vx * 180 > panelW() / 2;
        if (shut) setSnap("peek");
        else setSnap(snap === "peek" ? defSnap(active) : snap);
        return;
      }
      /* velocity over the last few moves, px/ms (positive = downwards) */
      var a = s.pts[0], b = s.pts[s.pts.length - 1], dt = Math.max(1, b[0] - a[0]);
      var v = (b[1] - a[1]) / dt; if (!isFinite(v) || dt > 300) v = 0;
      var H = heights(), aim = curH - v * 180, best = "peek", bd = Infinity;
      ["peek", "half", "full"].forEach(function (k) { var d = Math.abs(H[k] - aim); if (d < bd) { bd = d; best = k; } });
      setSnap(best);
    }
    sheet.addEventListener("pointerup", end);
    sheet.addEventListener("pointercancel", end);
    sheet.addEventListener("lostpointercapture", end);
  }

  /* ── entering / leaving the phone layout ─────────────────────────── */
  function enter() {
    if (on || !build()) return;
    ALL_CARDS.forEach(function (id) {
      var c = $(id); if (!c) return;
      if (!places[id]) { places[id] = document.createComment(" msheet: #" + id + " "); c.parentNode.insertBefore(places[id], c); }
      body.appendChild(c);
    });
    on = true;
    land = landNow();
    msEnter();
    document.documentElement.classList.add("msheet-on");
    document.documentElement.classList.toggle("mland-on", land);
    showTab(active);
    setSnap(snap, true);
    call("mbesRelayout");
    scheduleRefresh(60);
  }
  function leave() {
    if (!on) return;
    on = false;
    clearTimeout(refreshT);
    ALL_CARDS.forEach(function (id) {
      var c = $(id), ph = places[id]; if (!c || !ph || !ph.parentNode) return;
      ph.parentNode.insertBefore(c, ph.nextSibling);
    });
    msLeave();
    /* desktop state: the rail decides what shows */
    var svb = document.querySelector('.rail-btn[data-toggle="sv-panel"]');
    if ($("sv-panel")) $("sv-panel").hidden = !(svb && svb.getAttribute("aria-pressed") === "true");
    if (typeof window.mbesRenderTools === "function") call("mbesRenderTools");
    else Array.prototype.forEach.call(document.querySelectorAll(".rail-btn[data-panel]"), function (b) {
      var c = $(b.getAttribute("data-panel")); if (c) c.hidden = b.getAttribute("aria-pressed") !== "true";
    });
    document.documentElement.classList.remove("msheet-on", "mland-on");
    ["--m-sheet-h", "--m-sheet-w", "--m-rail-w"].forEach(function (v) { document.documentElement.style.removeProperty(v); });
    sheet.style.height = ""; sheet.style.transform = "";
    sheet.classList.remove("msheet-closed");
    land = false;
    call("mbesRelayout");
  }
  function sync() { if (MQ.matches) enter(); else leave(); }
  /* portrait <-> landscape while staying in the phone layout: same cards,
     tab and snap, only the frame changes */
  function syncLand() {
    if (!on) return;
    var l = landNow();
    if (l === land) return;
    land = l;
    document.documentElement.classList.toggle("mland-on", land);
    setSnap(snap, true);
    call("mbesRelayout");
    scheduleRefresh(60);
  }

  var rzT = 0;
  window.addEventListener("resize", function () {
    /* the media query's change event can lag a resize: check here too */
    if (MQ.matches !== on) sync();
    if (!on) return;
    syncLand();
    clearTimeout(rzT);
    rzT = setTimeout(function () { if (on) setSnap(snap, true); }, 60);
  });
  window.addEventListener("orientationchange", function () { setTimeout(function () { if (MQ.matches !== on) sync(); else if (on) { syncLand(); setSnap(snap, true); } }, 120); });
  if (MQ.addEventListener) MQ.addEventListener("change", sync); else if (MQ.addListener) MQ.addListener(sync);
  if (LMQ.addEventListener) LMQ.addEventListener("change", syncLand); else if (LMQ.addListener) LMQ.addListener(syncLand);
  /* the app starts on sign-in: lay out again once it is running */
  document.addEventListener("mbes:auth:ready", function () {
    setTimeout(function () { if (on) { setSnap(snap, true); call("mbesRelayout"); } }, 0);
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync); else sync();

  window.mbesSheet = {
    open: function (tab, s) { if (!on) return; if (tab && tab !== active) showTab(tab); setSnap(s || defSnap(tab || active)); },
    snap: function (s) { setSnap(s); },
    /* the Mission tab's Planner | Summary switch ("planner" or "summary") */
    missionView: function (v) { setMsView(v); },
    /* landscape: side true, open = panel shown, width = px covered at the right */
    state: function () {
      return { phone: on, side: on && land, open: on && (land ? snap !== "peek" : true), tab: active, snap: snap, missionView: msView,
               height: on && !land ? Math.round(curH) : 0,
               width: on && land ? Math.round(panelW() - curX) : 0,
               covered: on ? (land ? 0 : Math.round(botH() + curH)) : 0 };
    },
    /* mobile-keyboard.js: a field got or lost focus, or the keyboard height
       changed: re-decide portrait/landscape and re-fit the sheet */
    keyboard: function () { if (!on) return; syncLand(); if (!land) setSnap(snap, true); },
  };
})();
