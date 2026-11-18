/**
 * tune.js — live tuner for the tile surfaces. Loaded only when the URL
 * contains ?tune (see the loader in index.html); normal visitors never
 * download it.
 *
 * Sliders change --tile-pct (how solid the card body is) and
 * --tile-backdrop (frosted blur behind it) for the current theme. Switch
 * the theme with the Dark/Light button to tune the other one. The box at
 * the bottom shows the lines to paste into styles.css when you are happy.
 */
(function () {
  "use strict";
  var root = document.documentElement;
  var chosen = { light: { pct: 100, blur: 0 }, dark: { pct: 100, blur: 0 } };

  function theme() { return root.getAttribute("data-theme") === "dark" ? "dark" : "light"; }

  var css = document.createElement("style");
  css.textContent =
    "#tune{position:fixed;left:14px;bottom:14px;z-index:100000;width:270px;padding:12px 14px;" +
    "border-radius:14px;background:rgba(10,16,30,.92);color:#e8ecf5;font:12px/1.4 system-ui,sans-serif;" +
    "box-shadow:0 10px 30px rgba(0,0,0,.35)}" +
    "#tune h4{margin:0 0 8px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;opacity:.75}" +
    "#tune label{display:block;margin:8px 0 2px}#tune input[type=range]{width:100%}" +
    "#tune .v{float:right;font-family:ui-monospace,monospace}" +
    "#tune pre{margin:10px 0 6px;padding:8px;border-radius:8px;background:rgba(255,255,255,.07);" +
    "font:11px/1.45 ui-monospace,monospace;white-space:pre-wrap;user-select:all}" +
    "#tune button{border:0;border-radius:7px;padding:5px 10px;cursor:pointer;font:600 11px system-ui}" +
    "#tune .row{display:flex;gap:6px;flex-wrap:wrap}";
  document.head.appendChild(css);

  var box = document.createElement("div");
  box.id = "tune";
  box.innerHTML =
    '<h4>Tile surface · <span id="tune-th"></span> theme</h4>' +
    '<label>Solid <span class="v" id="tune-pv"></span></label>' +
    '<input id="tune-p" type="range" min="0" max="100" step="1">' +
    '<label>Frosted blur <span class="v" id="tune-bv"></span></label>' +
    '<input id="tune-b" type="range" min="0" max="30" step="1">' +
    '<div class="row" style="margin-top:8px">' +
    '<button data-p="100" data-b="0">Solid</button><button data-p="85" data-b="8">Soft</button>' +
    '<button data-p="65" data-b="14">Glass</button><button data-p="35" data-b="18">Clear glass</button>' +
    '<button data-p="0" data-b="0">None</button></div>' +
    '<pre id="tune-out"></pre>' +
    '<button id="tune-copy">Copy</button> <span id="tune-msg" style="opacity:.7"></span>';
  document.body.appendChild(box);

  var p = box.querySelector("#tune-p"), b = box.querySelector("#tune-b");

  function apply() {
    var t = chosen[theme()];
    root.style.setProperty("--tile-pct", t.pct + "%");
    root.style.setProperty("--tile-backdrop", t.blur ? "blur(" + t.blur + "px)" : "none");
    box.querySelector("#tune-th").textContent = theme();
    box.querySelector("#tune-pv").textContent = t.pct + "%";
    box.querySelector("#tune-bv").textContent = t.blur ? t.blur + "px" : "off";
    p.value = t.pct; b.value = t.blur;
    function lines(name, v) {
      return "/* " + name + " */\n--tile-pct:      " + v.pct + "%;\n--tile-backdrop: " +
             (v.blur ? "blur(" + v.blur + "px)" : "none") + ";";
    }
    box.querySelector("#tune-out").textContent =
      lines("light — in :root", chosen.light) + "\n\n" +
      lines("dark — in BOTH dark blocks", chosen.dark);
  }

  p.addEventListener("input", function () { chosen[theme()].pct = +p.value; apply(); });
  b.addEventListener("input", function () { chosen[theme()].blur = +b.value; apply(); });
  box.querySelectorAll("button[data-p]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      chosen[theme()] = { pct: +btn.dataset.p, blur: +btn.dataset.b }; apply();
    });
  });
  box.querySelector("#tune-copy").addEventListener("click", function () {
    var txt = box.querySelector("#tune-out").textContent, msg = box.querySelector("#tune-msg");
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject())
      .then(function () { msg.textContent = "copied"; }, function () { msg.textContent = "select the text and copy"; });
  });
  /* switching theme shows that theme's values */
  new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  apply();
})();
