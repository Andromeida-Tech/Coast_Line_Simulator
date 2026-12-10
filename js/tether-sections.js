"use strict";

/* A corner on a ring, or a zero-distance waypoint between collinear sweep
   fragments, does not interrupt the survey. A real transit does. */
function msSurveyRuns(pts) {
  var runs = [], run = null;
  for (var i = 1; i < pts.length; i++) {
    var a = pts[i - 1], b = pts[i];
    if (Math.hypot(b.x - a.x, b.y - a.y) <= 1e-8) continue;
    if (b.k !== "line") { run = null; continue; }
    if (!run) { run = { start: i - 1, end: i }; runs.push(run); }
    run.end = i;
  }
  return runs;
}

/* The boat is above the shared endpoint at each handoff. The new section
   owns the complete inbound connector. A disk is convex: checking its
   vertices checks the entire routed polyline, including bends in detours. */
function msRunPlan(path, maxRuns, reach) {
  var source = path.pts, surveyRuns = msSurveyRuns(source);
  var plan = { runs: [], sections: [], longest: 0 };
  if (!surveyRuns.length) return plan;
  if (reach == null) reach = Infinity;
  var points = [source[0]], cursor = 1, section, anchor, inserted = 0;
  var eps = 1e-8;
  function startSection() {
    var start = points.length - 1;
    anchor = points[start];
    section = { start: start, end: start, first: plan.runs.length, last: plan.runs.length - 1 };
    plan.sections.push(section);
  }
  function inside(p) { return Math.hypot(p.x - anchor.x, p.y - anchor.y) <= reach + eps; }
  function fitsThrough(end) {
    if (reach === Infinity) return true;
    for (var i = cursor; i <= end; i++) if (!inside(source[i])) return false;
    return true;
  }
  function finishRun(start, length, meta) {
    var end = points.length - 1;
    plan.runs.push({ start: start, end: end, length: length, cross: !!meta.cross, loop: meta.loop });
    plan.longest = Math.max(plan.longest, length);
    section.end = end; section.last = plan.runs.length - 1;
  }
  startSection();
  for (var run of surveyRuns) {
    var count = plan.runs.length - section.first;
    if (count && ((maxRuns && count >= maxRuns) || !fitsThrough(run.end))) startSection();
    if (!fitsThrough(run.start)) {
      path.err = "The transit to transect " + (plan.runs.length + 1) + " leaves tether reach even with the boat above the previous endpoint. Increase the tether length or adjust the zone, pattern or spacing.";
      return null;
    }
    while (cursor <= run.start) points.push(source[cursor++]);
    var start = points.length - 1, length = 0, meta = source[run.end];
    for (; cursor <= run.end; cursor++) {
      var endpoint = source[cursor], a = points[points.length - 1];
      var distance = Math.hypot(endpoint.x - a.x, endpoint.y - a.y);
      while (!inside(endpoint)) {
        // Intersect the current segment with the tether circle to obtain a
        // shared survey endpoint, also when a ring bends back on itself.
        var ux = (endpoint.x - a.x) / distance, uy = (endpoint.y - a.y) / distance;
        var ax = a.x - anchor.x, ay = a.y - anchor.y;
        var across = Math.abs(ax * uy - ay * ux);
        var along = Math.sqrt(Math.max(0, (reach - across) * (reach + across))) - ax * ux - ay * uy;
        if (along > eps) {
          along = Math.min(along, distance);
          a = Object.assign({}, endpoint, { x: a.x + ux * along, y: a.y + uy * along });
          points.push(a); length += along;
        }
        if (length <= eps) {
          path.err = "The next transect starts at the limit of tether reach and there is no room to survey from this boat position. Increase the tether length or reduce the spacing.";
          return null;
        }
        if (++inserted > 3000) {
          path.err = "This tether would require over 3,000 additional survey sections. Increase the tether length or reduce the zone.";
          return null;
        }
        finishRun(start, length, meta);
        startSection(); start = section.start; length = 0;
        distance = Math.hypot(endpoint.x - a.x, endpoint.y - a.y);
      }
      points.push(endpoint); length += distance;
    }
    finishRun(start, length, meta);
  }
  path.pts = points;
  return plan;
}

function msSortiePath(path, plan, index) {
  var group = plan.sections[index], pts = path.pts.slice(group.start, group.end + 1);
  pts[0] = { x: pts[0].x, y: pts[0].y, k: "start" };
  var loops = new Set(), main = 0, cross = 0;
  for (var i = group.first; i <= group.last; i++) {
    var run = plan.runs[i];
    if (run.loop !== undefined) loops.add(run.loop);
    else if (run.cross) cross++;
    else main++;
  }
  main += loops.size;
  return { pts: pts, passes: main + cross, nMain: main, nCross: cross, note: path.note };
}
