const test = require('node:test');
const assert = require('node:assert/strict');
const { planner, build, rectangle, loadSection } = require('./mission-test-tools.cjs');

loadSection('function msRaster(', 'function msRunLimits(');
loadSection('function msPatternResult(', 'function missionRegen(');

test('an unresolved connection retains its map preview without a mission time or split action', () => {
  const path = { err: 'Mission incomplete', pts: [], gaps: [2] };
  const result = planner.msPatternResult(path, {}, {}, { maxRuns: 1 });
  assert.equal(result.path, path);
  assert.equal(result.err, path.err);
  assert.equal(result.tTotal, undefined);
  assert.equal(result.batch, undefined);
});

test('only the selected mission contributes time and survey coverage after a split', () => {
  const zone = rectangle();
  const path = build(zone, 'lawn', 400);
  const metrics = {
    R: planner.msRaster(zone.poly, 5), speed: 1, turnRate: 15,
    samp: { n: 1, ok: 1 }, linksAreTransit: true
  };
  Object.assign(planner, {
    D2R: Math.PI / 180, msSel: 'lawn',
    msLL: (_frame, x, y) => ({ lon: x, lat: y }), seabedAt: () => 50,
    sonar: () => ({ kind: 'ok', swathHalf: 5 }), missionApply: () => {}
  });
  const proposal = planner.msPatternResult(path, {}, metrics, { maxRuns: 6 });
  assert.equal(proposal.tTotal, undefined);
  assert.equal(proposal.batch.plan.sorties.length, 2);
  planner.mission = { F: {}, res: { lawn: proposal } };

  let surveyed = 0;
  for (let i = 0; i < 2; i++) {
    planner.msSelectMissionPart(i);
    const selected = planner.mission.res.lawn;
    assert.equal(selected.runCount, 6);
    assert.ok(selected.longestRun <= 400);
    assert.ok(selected.linkLen > 0);
    assert.equal(selected.tTotal, (selected.lineLen + selected.linkLen) / metrics.speed + selected.tTurn);
    assert.ok(Math.abs(selected.gross - 10 * selected.lineLen) < 1e-6);
    assert.equal(selected.path.pts[0].k, 'start');
    surveyed += selected.lineLen;
  }
  const original = planner.msRunPlan(build(zone, 'lawn')).runs.reduce((sum, run) => sum + run.length, 0);
  assert.ok(Math.abs(surveyed - original) < 1e-6);
});
