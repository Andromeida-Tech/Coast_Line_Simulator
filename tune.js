/**
 * tune.js — live tuner for surface transparency. Loaded only when the URL
 * contains ?tune (see the loader in index.html); not published on Vercel.
 *
 * Two groups, each per theme:
 *   Setup tiles     → --tile-pct / --tile-backdrop
 *   Dashboard cards → --card-pct / --card-backdrop
 * Switch theme with the Dark/Light button to tune the other one. The box at
 * the bottom shows the lines to paste into styles.css.
 */
(function () {
  "use strict";
  var root = document.documentElement;
  var GROUPS = [
    { key: "tile", name: "Setup tiles", pct: "--tile-pct", bd: "--tile-backdrop" },
    { key: "card", name: "Dashboard cards", pct: "--card-pct", bd: "--card-backdrop" },
  ];
  var state = { light: {}, dark: {} };

  function theme() { return root.getAttribute("data-theme") === "dark" ? "dark" : "light"; }
  /* first time a theme is shown, start from what styles.css says for it */
  function current(g) {
    var t = state[theme()];
    if (!t[g.key]) {
      var cs = getComputedStyle(root);
      var pct = parseFloat(cs.getPropertyValue(g.pct)) || 100;
      var bd = (cs.getPropertyValue(g.bd) || "").trim(), m = /blur\(([\d.]+)px\)/.exec(bd);
      /* keep any other filters (dark cards dim the map with brightness/saturate) */
      var rest = bd.replace(/blur\([^)]*\)/, "").replace(/^none$/, "").trim();
      t[g.key] = { pct: Math.round(pct), blur: m ? Math.round(+m[1]) : 0, rest: rest };
    }
    return t[g.key];
  }

  var css = document.createElement("style");
  css.textContent =
    "#tune{position:fixed;left:14px;bottom:14px;z-index:100000;width:280px;max-height:calc(100vh - 28px);overflow:auto;" +
    "padding:12px 14px;border-radius:14px;background:rgba(10,16,30,.93);color:#e8ecf5;font:12px/1.4 system-ui,sans-serif;" +
    "box-shadow:0 10px 30px rgba(0,0,0,.35)}" +
    "#tune h4{margin:12px 0 4px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;opacity:.75}" +
    "#tune h4:first-child{margin-top:0}#tune label{display:block;margin:6px 0 2px}#tune input[type=range]{width:100%}" +
    "#tune .v{float:right;font-family:ui-monospace,monospace}" +
    "#tune pre{margin:10px 0 6px;padding:8px;border-radius:8px;background:rgba(255,255,255,.07);" +
    "font:11px/1.45 ui-monospace,monospace;white-space:pre-wrap;user-select:all}" +
    "#tune button{border:0;border-radius:7px;padding:4px 9px;cursor:pointer;font:600 11px system-ui}" +
    "#tune .row{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px}";
  document.head.appendChild(css);

  var box = document.createElement("div");
  box.id = "tune";
  var html = "";
  GROUPS.forEach(function (g) {
    html += '<h4>' + g.name + ' · <span class="th"></span></h4>' +
      '<label>Solid <span class="v" id="pv-' + g.key + '"></span></label>' +
      '<input id="p-' + g.key + '" type="range" min="0" max="100" step="1">' +
      '<label>Frosted blur <span class="v" id="bv-' + g.key + '"></span></label>' +
      '<input id="b-' + g.key + '" type="range" min="0" max="30" step="1">' +
      '<div class="row">' +
      '<button data-g="' + g.key + '" data-p="100" data-b="0">Solid</button>' +
      '<button data-g="' + g.key + '" data-p="88" data-b="12">Frosted</button>' +
      '<button data-g="' + g.key + '" data-p="65" data-b="14">Glass</button>' +
      '<button data-g="' + g.key + '" data-p="30" data-b="1">Clear</button></div>';
  });
  box.innerHTML = html + '<pre id="tune-out"></pre><button id="tune-copy">Copy</button> <span id="tune-msg" style="opacity:.7"></span>';
  document.body.appendChild(box);

  function bdValue(v) {
    var f = (v.blur ? "blur(" + v.blur + "px) " : "") + (v.rest || "");
    return f.trim() || "none";
  }
  function lines(t) {
    var out = [];
    GROUPS.forEach(function (g) {
      var v = state[t][g.key];
      if (!v) return;
      out.push(g.pct + ": " + v.pct + "%;");
      out.push(g.bd + ": " + bdValue(v) + ";");
    });
    return out.join("\n");
  }
  function apply() {
    GROUPS.forEach(function (g) {
      var v = current(g);
      root.style.setProperty(g.pct, v.pct + "%");
      root.style.setProperty(g.bd, bdValue(v));
      box.querySelector("#p-" + g.key).value = v.pct;
      box.querySelector("#b-" + g.key).value = v.blur;
      box.querySelector("#pv-" + g.key).textContent = v.pct + "%";
      box.querySelector("#bv-" + g.key).textContent = v.blur ? v.blur + "px" : "off";
    });
    box.querySelectorAll(".th").forEach(function (n) { n.textContent = theme(); });
    var txt = "";
    if (Object.keys(state.light).length) txt += "/* light — in :root */\n" + lines("light");
    if (Object.keys(state.dark).length) txt += (txt ? "\n\n" : "") + "/* dark — in BOTH dark blocks */\n" + lines("dark");
    box.querySelector("#tune-out").textContent = txt;
  }

  GROUPS.forEach(function (g) {
    box.querySelector("#p-" + g.key).addEventListener("input", function () { current(g).pct = +this.value; apply(); });
    box.querySelector("#b-" + g.key).addEventListener("input", function () { current(g).blur = +this.value; apply(); });
  });
  box.querySelectorAll("button[data-g]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var g = GROUPS.filter(function (x) { return x.key === btn.dataset.g; })[0];
      var v = current(g); v.pct = +btn.dataset.p; v.blur = +btn.dataset.b; apply();
    });
  });
  box.querySelector("#tune-copy").addEventListener("click", function () {
    var txt = box.querySelector("#tune-out").textContent, msg = box.querySelector("#tune-msg");
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject())
      .then(function () { msg.textContent = "copied"; }, function () { msg.textContent = "select the text and copy"; });
  });
  /* a theme switch shows that theme's own values; clear the inline overrides
     first so its styles.css defaults can be read */
  new MutationObserver(function () {
    GROUPS.forEach(function (g) { root.style.removeProperty(g.pct); root.style.removeProperty(g.bd); });
    apply();
  }).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  apply();
})();
