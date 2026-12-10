const test = require('node:test');
const assert = require('node:assert/strict');
const { planner, build, rectangle, loadSection } = require('./mission-test-tools.cjs');

loadSection('function msRaster(', 'function msRunLimits(');
loadSection('function msPatternResult(', 'function missionRegen(');
loadSection('function clamp(', 'function hex(');

test('an unresolved connection retains its map preview without a mission time', () => {
  const path = { err: 'Mission incomplete', pts: [], gaps: [2] };
  const result = planner.msPatternResult(path, {}, {});
  assert.equal(result.path, path);
  assert.equal(result.err, path.err);
  assert.equal(result.tTotal, undefined);
  assert.equal(result.batch, undefined);
});

test('section inspection leaves the executable whole survey and its cumulative metrics intact', () => {
  const zone = rectangle(170, 62);
  const path = build(zone, 'lawn', { maxRuns: 3 });
  const metrics = {
    R: planner.msRaster(zone.poly, 5), speed: 1, turnRate: 15,
    samp: { n: 1, ok: 1 }, linksAreTransit: true
  };
  Object.assign(planner, {
    D2R: Math.PI / 180, msSel: 'lawn', simRunning: false,
    msLL: (_frame, x, y) => ({ lon: x, lat: y }), seabedAt: () => 50,
    sonar: () => ({ kind: 'ok', swathHalf: 5 }), renderMission: () => {}, requestUi: () => {}
  });
  const whole = planner.msPatternResult(path, {}, metrics);
  assert.equal(whole.path, path);
  assert.ok(whole.tTotal > 0);
  assert.equal(whole.runCount, 6);
  assert.equal(whole.batch.plan.sections.length, 2);
  planner.mission = { F: {}, res: { lawn: whole } };
  let surveyed = 0, transits = 0, seconds = 0;
  for (let index = 0; index < 2; index++) {
    planner.msSelectMissionPart(index);
    assert.equal(planner.mission.res.lawn, whole);
    assert.equal(whole.batch.index, index);
    const part = whole.batch.preview;
    assert.equal(part.runCount, 3);
    assert.equal(part.tTotal, (part.lineLen + part.linkLen) / metrics.speed + part.tTurn);
    assert.ok(Math.abs(part.gross - 10 * part.lineLen) < 1e-6);
    surveyed += part.lineLen;
    transits += part.linkLen;
    seconds += part.tTotal;
  }
  assert.ok(Math.abs(surveyed - whole.lineLen) < 1e-6);
  assert.ok(Math.abs(transits - whole.linkLen) < 1e-6, 'whole survey includes inter-section turns and links');
  assert.ok(Math.abs(seconds - whole.tTotal) < 1e-6, 'each handoff turn is timed exactly once');
  planner.msSelectMissionPart(-1);
  assert.equal(whole.batch.index, -1);
  assert.equal(whole.batch.preview, null);
  assert.equal(whole.path, path);
});

test('playback holds at each 90-degree bend for the configured turn duration', () => {
  planner.D2R = Math.PI / 180;
  const legs = [
    { cum: 0, len: 80, fe: 1, fn: 0 },
    { cum: 80, len: 10, fe: 0, fn: 1 },
    { cum: 90, len: 80, fe: -1, fn: 0 }
  ];
  const seconds = planner.msRouteSchedule(legs, 2, 15);
  assert.equal(seconds, 97); // 85 s of travel and two 6 s turns.
  for (const [elapsed, distance] of [[0, 0], [40, 80], [43, 80], [46, 80], [49, 86], [55, 90], [57, 90], [97, 170]]) {
    assert.equal(planner.msPlaybackDistance(legs, elapsed), distance);
  }
});
