const test = require('node:test');
const assert = require('node:assert/strict');
const { planner, rectangle, build } = require('./mission-test-tools.cjs');
function surveyMetres(plan) {
  return plan.runs.reduce((sum, run) => sum + run.length, 0);
}
function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `expected ${expected}, got ${actual}`);
}

test('both sweep directions preserve survey coverage and obey length and count in each mission', () => {
  const zone = rectangle();
  for (const pattern of ['lawn', 'cross']) {
    const original = build(zone, pattern), limited = build(zone, pattern, 133.5);
    assert.equal(limited.err, '');
    const originalPlan = planner.msRunPlan(original), plan = planner.msRunPlan(limited, 6);
    close(surveyMetres(originalPlan), surveyMetres(plan));
    assert.ok(plan.longest <= 133.5 + 1e-8);
    assert.ok(plan.sorties.length > 1);
    let runs = 0, length = 0, crossRuns = 0;
    plan.sorties.forEach((_, index) => {
      const part = planner.msSortiePath(limited, plan, index), partPlan = planner.msRunPlan(part);
      assert.equal(part.pts[0].k, 'start');
      assert.ok(partPlan.runs.length <= 6);
      assert.equal(partPlan.runs.length, part.nMain + part.nCross);
      length += surveyMetres(partPlan); runs += partPlan.runs.length; crossRuns += part.nCross;
    });
    assert.equal(runs, plan.runs.length);
    assert.equal(crossRuns, limited.nCross);
    close(length, surveyMetres(plan));
  }
});

test('a six-line zone can be surveyed as two real blocks of six runs', () => {
  const route = build(rectangle(), 'lawn', 400), plan = planner.msRunPlan(route, 6);
  assert.equal(plan.runs.length, 12);
  assert.equal(plan.sorties.length, 2);
  for (const run of plan.runs) close(run.length, 399);
  assert.equal(plan.runs.some(run => run.newMission), false);
});

test('a solitary straight line requires a mission break if it cannot turn onto a neighboring line', () => {
  const route = build(rectangle(20), 'lawn', 400), plan = planner.msRunPlan(route);
  assert.equal(plan.runs.length, 2);
  assert.equal(plan.sorties.length, 2);
  assert.equal(plan.runs[1].newMission, true);
  close(surveyMetres(plan), 798);
});

test('ring limits follow traveled distance around corners and keep arcs in separate missions', () => {
  for (const pattern of ['perim', 'spiral']) {
    const zone = rectangle(), original = build(zone, pattern), route = build(zone, pattern, 150);
    const originalPlan = planner.msRunPlan(original), plan = planner.msRunPlan(route);
    assert.equal(route.err, '');
    assert.ok(plan.sorties.length > 1);
    assert.ok(plan.longest <= 150 + 1e-8);
    close(surveyMetres(originalPlan), surveyMetres(plan));
    for (const [index, run] of plan.runs.entries()) {
      if (!run.newMission) continue;
      assert.ok(plan.sorties.some(sortie => sortie.first === index));
      close(run.start, plan.runs[index - 1].end);
    }
  }
});

test('a clipped perimeter still counts as one lap and counts the actual uninterrupted survey runs', () => {
  const zone = rectangle();
  zone.grid.band = { r: 2, includes: (x, y) => x >= 100 && x <= 700 };
  const route = build(zone, 'perim'), plan = planner.msRunPlan(route, 1);
  assert.equal(route.passes, 1);
  assert.equal(plan.runs.length, 2);
  assert.equal(plan.sorties.length, 2);
  close(plan.longest, 600);
});

test('tiny positive caps fail promptly even if the implied block count exceeds integer precision', () => {
  const zone = rectangle();
  for (const pattern of ['lawn', 'cross', 'spiral', 'perim']) {
    assert.match(build(zone, pattern, Number.MIN_VALUE).err, /Increase the length/);
  }
});
