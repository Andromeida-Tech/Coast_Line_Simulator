const test = require('node:test');
const assert = require('node:assert/strict');
const { planner, rectangle, build } = require('./mission-test-tools.cjs');

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `expected ${expected}, got ${actual}`);
}

function metres(points, include) {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    if (include(points[i])) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return length;
}

function checkSections(path, limits) {
  assert.equal(path.err, '');
  const { runs, sections } = path.plan;
  let nextRun = 0, previousEnd = 0, total = 0;
  for (const [index, section] of sections.entries()) {
    assert.equal(section.start, previousEnd, 'boat repositions above the last ROV endpoint');
    assert.equal(section.first, nextRun);
    assert.ok(section.last >= section.first);
    if (limits.maxRuns) assert.ok(section.last - section.first + 1 <= limits.maxRuns);
    const part = planner.msSortiePath(path, path.plan, index);
    assert.equal(part.pts[0].k, 'start');
    const anchor = path.pts[section.start];
    near(part.pts[0].x, anchor.x);
    near(part.pts[0].y, anchor.y);
    if (limits.tetherLength) {
      for (const p of part.pts) {
        const distance = Math.hypot(p.x - anchor.x, p.y - anchor.y, limits.vehicleDepth);
        assert.ok(distance <= limits.tetherLength + 1e-6, `section ${index + 1} exceeds tether at ${p.k}: ${distance}`);
      }
    }
    nextRun = section.last + 1;
    previousEnd = section.end;
    total += metres(part.pts, () => true);
  }
  assert.equal(nextRun, runs.length);
  assert.equal(previousEnd, path.pts.length - 1);
  near(total, metres(path.pts, () => true));
}

test('section boundaries preserve the lawnmower direction and sideways connectors for any count', () => {
  const zone = rectangle(170, 64);
  for (const maxRuns of [1, 2, 3, 4, 6, 10]) {
    const limits = { maxRuns };
    const route = build(zone, 'lawn', limits);
    checkSections(route, limits);
    const { runs, sections } = route.plan;
    assert.equal(runs.length, 6);
    assert.equal(sections.length, Math.ceil(6 / maxRuns));
    const directions = Array.from(runs, r => Math.sign(route.pts[r.end].x - route.pts[r.start].x));
    for (let i = 1; i < directions.length; i++) assert.equal(directions[i], -directions[i - 1]);
    for (const group of sections.slice(1)) {
      const connector = route.pts.slice(group.start + 1, runs[group.first].start + 1);
      assert.ok(connector.some(p => p.k === 'link'), 'incoming sideways transit is part of the new section');
    }
  }
});

test('a 100 m tether at 60 m depth leaves 80 m horizontal reach and may end a section early', () => {
  const zone = rectangle(170, 62);
  const limits = { tetherLength: 100, maxRuns: 5, vehicleDepth: 60 };
  const route = build(zone, 'lawn', limits);
  checkSections(route, limits);
  assert.equal(route.plan.sections[0].last + 1, 2);
  near(metres(route.pts, p => p.k === 'line'), metres(build(zone, 'lawn').pts, p => p.k === 'line'));
});

test('long straight blocks preserve surveyed line length and every transfer stays within tether reach', () => {
  const zone = rectangle();
  const limits = { tetherLength: 155, maxRuns: 3, vehicleDepth: 60 };
  const route = build(zone, 'lawn', limits);
  checkSections(route, limits);
  assert.ok(route.plan.sections.length > 2);
  near(metres(route.pts, p => p.k === 'line'), metres(build(zone, 'lawn').pts, p => p.k === 'line'));
});

test('three transects per block keep alternating through the next block boundary', () => {
  const zone = rectangle(60, 440);
  for (const tetherLength of [100, 230]) {
    const limits = { tetherLength, maxRuns: 3, vehicleDepth: 15 };
    const route = build(zone, 'lawn', limits);
    checkSections(route, limits);
    const runs = route.plan.runs;
    if (tetherLength === 230) assert.equal(runs.length, 6, 'two blocks of three sweeps');
    const direction = run => Math.sign(route.pts[run.end].x - route.pts[run.start].x);
    for (let i = 1; i < runs.length; i++) {
      assert.equal(direction(runs[i]), -direction(runs[i - 1]), `same direction at run ${i + 1}`);
      const connection = route.pts.slice(runs[i - 1].end, runs[i].start + 1);
      assert.ok(metres(connection, p => p.k === 'link') > 0);
    }
  }
});

test('a whole perimeter longer than the tether is surveyed in one run when every point is in reach', () => {
  const limits = { tetherLength: 100, vehicleDepth: 60 };
  const route = build(rectangle(28, 38), 'perim', limits);
  checkSections(route, limits);
  assert.equal(route.plan.sections.length, 1);
  assert.equal(route.plan.runs.length, 1);
  assert.ok(route.plan.longest > limits.tetherLength);
});

test('tether planning preserves curved and cross-line survey geometry, including turns', () => {
  const zone = rectangle(150, 180);
  for (const pattern of ['cross', 'perim', 'spiral']) {
    const limits = { tetherLength: 200, maxRuns: 2, vehicleDepth: 60 };
    const route = build(zone, pattern, limits);
    checkSections(route, limits);
    near(metres(route.pts, p => p.k === 'line'), metres(build(zone, pattern).pts, p => p.k === 'line'));
  }
});

test('vehicle depth at or beyond tether length cannot produce a moving survey', () => {
  for (const pattern of ['lawn', 'cross', 'spiral', 'perim']) {
    for (const tetherLength of [50, 60, Number.MIN_VALUE]) {
      const path = build(rectangle(), pattern, { tetherLength, vehicleDepth: 60 });
      assert.match(path.err, /tether/i);
    }
  }
});

test('a clipped perimeter retains its sonar-off transfer across sections', () => {
  const zone = rectangle();
  zone.grid.band = { r: 2, includes: (x, y) => x >= 100 && x <= 700 };
  const route = build(zone, 'perim', { maxRuns: 1 });
  checkSections(route, { maxRuns: 1 });
  assert.equal(route.passes, 1);
  assert.equal(route.plan.runs.length, 2);
  assert.equal(route.plan.sections.length, 2);
  near(route.plan.longest, 600);
});

test('a transfer too long even from the previous endpoint is flagged', () => {
  const zone = rectangle(170, 62);
  const route = build(zone, 'lawn', { tetherLength: 61, vehicleDepth: 60, maxRuns: 1 });
  assert.match(route.err, /tether/i);
});

test('reach is also checked at detour bends between two reachable transects', () => {
  const route = { pts: [
    { x: 0, y: 0, k: 'start' }, { x: 30, y: 0, k: 'line' },
    { x: 30, y: 90, k: 'link' }, { x: 30, y: 10, k: 'link' },
    { x: 0, y: 10, k: 'line' }
  ] };
  planner.msRunPlan(route, 3, 55);
  assert.match(route.err, /transit.*tether/i);
});
