/* Canvas coordinates here are CSS pixels, like the map's toScr() result. */
(function () {
  "use strict";

  function visibleSpan(a, b, width, height) {
    let from = 0, to = 1;
    for (let axis = 0; axis < 2; axis++) {
      const limit = axis ? height : width, delta = b[axis] - a[axis];
      if (!delta) {
        if (a[axis] < 0 || a[axis] > limit) return null;
        continue;
      }
      const t0 = -a[axis] / delta, t1 = (limit - a[axis]) / delta;
      from = Math.max(from, Math.min(t0, t1));
      to = Math.min(to, Math.max(t0, t1));
      if (from >= to) return null;
    }
    return [from, to];
  }

  window.drawFixedWidthPreview = function (ctx, drawing, toScr) {
    if (!drawing || !drawing.points.length) return;
    const project = p => toScr(p.mx, p.my);
    const points = drawing.points.map(project), fixed = drawing.fixed.map(i => points[i]);
    const theme = document.documentElement.getAttribute("data-theme");
    const dark = theme === "dark" || (theme !== "light" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    const halo = dark ? "#0a1927" : "#f8fcff";
    const fixedColor = dark ? "#53f7d8" : "#006757";
    const width = ctx.canvas.clientWidth, height = ctx.canvas.clientHeight;

    function path(vertices, closed) {
      ctx.beginPath();
      ctx.moveTo(vertices[0][0], vertices[0][1]);
      for (let i = 1; i < vertices.length; i++) ctx.lineTo(vertices[i][0], vertices[i][1]);
      if (closed) ctx.closePath();
    }
    function stroke(vertices, closed, color, weight, dash) {
      if (vertices.length < 2) return;
      path(vertices, closed);
      ctx.setLineDash(dash);
      ctx.lineWidth = weight + 2; ctx.strokeStyle = halo; ctx.stroke();
      ctx.lineWidth = weight; ctx.strokeStyle = color; ctx.stroke();
    }
    function dot(p, radius, color) {
      ctx.beginPath(); ctx.arc(p[0], p[1], radius, 0, 2 * Math.PI);
      ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = halo; ctx.stroke();
    }
    function endpoint(p, label, dy) {
      dot(p, 5, fixedColor);
      ctx.font = "600 11px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.lineWidth = 3; ctx.strokeStyle = halo; ctx.strokeText(label, p[0], p[1] + dy);
      ctx.fillStyle = fixedColor; ctx.fillText(label, p[0], p[1] + dy);
    }

    ctx.save();
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (drawing.preview) {
      path(drawing.preview.polygon.map(project), true);
      ctx.fillStyle = dark ? "rgba(255, 196, 74, .22)" : "rgba(255, 176, 36, .24)";
      ctx.fill();
    }
    stroke(points, drawing.closed, dark ? "#96a8bc" : "#586a7a", 1, []);
    stroke(drawing.opposite.map(i => points[i]), false, dark ? "#dcbdff" : "#644496", 2.5, [3, 4]);
    if (drawing.preview) {
      stroke(drawing.preview.offset.map(project), false, dark ? "#ffce67" : "#995000", 3, [9, 5]);
    }
    stroke(fixed, false, fixedColor, 3, []);

    // A clipped segment can span well beyond the map after zooming in.
    // Position arrows along its visible portion so its direction still reads.
    ctx.setLineDash([]);
    for (let i = 1; i < fixed.length; i++) {
      const a = fixed[i - 1], b = fixed[i], span = visibleSpan(a, b, width, height);
      if (!span) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
      const visible = (span[1] - span[0]) * length;
      if (visible < 7) continue;
      const ux = dx / length, uy = dy / length, size = Math.min(7, visible / 3);
      const count = Math.max(1, Math.ceil(visible / 160));
      for (let j = 0; j < count; j++) {
        const t = span[0] + (j + 0.5) * (span[1] - span[0]) / count;
        const x = a[0] + dx * t, y = a[1] + dy * t;
        path([[x + ux * size, y + uy * size],
              [x - ux * size / 2 - uy * size * .75, y - uy * size / 2 + ux * size * .75],
              [x - ux * size / 2 + uy * size * .75, y - uy * size / 2 - ux * size * .75]], true);
        ctx.fillStyle = fixedColor; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = halo; ctx.stroke();
      }
    }
    const edgeCount = drawing.closed ? points.length : points.length - 1;
    if (Number.isInteger(drawing.pickFirst) && drawing.pickFirst >= 0 && drawing.pickFirst < edgeCount) {
      const i = drawing.pickFirst;
      stroke([points[i], points[(i + 1) % points.length]], false, dark ? "#ffe35c" : "#954a00", 4, [2, 5]);
    }
    ctx.setLineDash([]);
    if (!drawing.closed) points.forEach(p => dot(p, 3, dark ? "#d3deeb" : "#536476"));
    const ends = fixed.length || drawing.closed ? fixed : points;
    if (ends.length) endpoint(ends[0], "Start", -12);
    if (ends.length > 1) endpoint(ends[ends.length - 1], "End", 13);

    if (drawing.preview && drawing.preview.handle) {
      const p = project(drawing.preview.handle), axis = drawing.preview.handleAxis || [0, 1];
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(Math.atan2(axis[1], axis[0]));
      dot([0, 0], 10, "#864800");
      ctx.beginPath();
      ctx.moveTo(-6, 0); ctx.lineTo(6, 0);
      ctx.moveTo(-3, -3); ctx.lineTo(-6, 0); ctx.lineTo(-3, 3);
      ctx.moveTo(3, -3); ctx.lineTo(6, 0); ctx.lineTo(3, 3);
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.8; ctx.stroke(); ctx.restore();
    }
    for (const point of drawing.problemPoints || []) {
      const p = project(point);
      dot(p, 8, "#ad2233");
      ctx.beginPath(); ctx.moveTo(p[0] - 3, p[1] - 3); ctx.lineTo(p[0] + 3, p[1] + 3);
      ctx.moveTo(p[0] - 3, p[1] + 3); ctx.lineTo(p[0] + 3, p[1] - 3);
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
  };
})();
