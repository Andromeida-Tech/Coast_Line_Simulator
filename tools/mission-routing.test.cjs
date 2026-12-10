const test = require('node:test');
const assert = require('node:assert/strict');
const { planner } = require('./mission-test-tools.cjs');

const polygon = [[5, 5], [195, 5], [195, 195], [5, 195]];

function obstacleGrid(wallHeight = 0, depthBand = false) {
  const grid = {
    W: 20, H: 20, x0: 0, y0: 0, r: 10,
    allowed: new Uint8Array(400).fill(1), block: new Uint8Array(400),
    band: depthBand ? { r: 10, includes: () => true } : null
  };
  for (let y = 0; y < wallHeight; y++) {
    grid.allowed[y * grid.W + 10] = 0;
    grid.block[y * grid.W + 10] = 1;
  }
  return grid;
}

for (const pattern of ['lawn', 'cross', 'spiral', 'perim']) {
  test(pattern + ' preserves the survey preview when a transit fails in either survey mode', () => {
    for (const restricted of [false, true]) {
      const disconnected = planner.msPath(pattern, polygon, 0, 20, 2, obstacleGrid(20, restricted));
      assert.match(disconnected.err, /Mission incomplete/);
      assert.ok(disconnected.pts.some(p => p.k === 'line'));
      assert.ok(disconnected.gaps.length > 0);
      for (const i of disconnected.gaps) {
        assert.equal(disconnected.pts[i].k, 'gap');
        assert.notEqual(disconnected.pts[i - 1].x < 100, disconnected.pts[i].x < 100);
      }
      const connected = planner.msPath(pattern, polygon, 0, 20, 2, obstacleGrid(13, restricted));
      assert.equal(connected.err, '');
      assert.equal(connected.gaps.length, 0);
    }
  });
}

test('transit follows a reachable detour and rejects blocked endpoints and diagonal shortcuts', () => {
  let grid = obstacleGrid(13);
  const router = new planner.GridRouter(grid);
  const from = [65, 65], to = [135, 65], bends = router.route(from, to);
  assert.ok(bends.length > 0);
  const points = [from, ...bends, to];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    for (let step = 0; step <= 100; step++) {
      const t = step / 100;
      const cell = planner.msCell(grid, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
      assert.equal(grid.allowed[cell], 1);
    }
  }
  assert.equal(router.route([99, 65], [101, 65]), null);
  assert.equal(router.route([101, 65], [135, 65]), null);
  grid = obstacleGrid();
  grid.allowed[1] = 0;
  const corner = new planner.GridRouter(grid);
  // A single blocked corner requires a detour even though both diagonal cells are free.
  assert.ok(corner.route([5, 5], [15, 15]).length > 0);
  grid.allowed[grid.W] = 0;
  assert.equal(corner.route([5, 5], [15, 15]), null);
  // A short sliver of blocked cell close to a corner also breaks line of sight.
  grid.allowed[grid.W] = 1;
  assert.ok(corner.route([5, 4.9], [15, 14.9]).length > 0);
});

test('incomplete preview draws each survey line and labels both ends of the gap', () => {
  const segments = [], labels = [], pins = [];
  let cursor;
  const canvas = {
    save() {}, restore() {}, setLineDash() {}, beginPath() {}, stroke() {}, fill() {},
    moveTo(x, y) { cursor = [x, y]; },
    lineTo(x, y) { segments.push([cursor, [x, y]]); cursor = [x, y]; },
    arc(x, y) { pins.push([x, y]); }
  };
  planner.msLL = (_, x, y) => ({ lon: x, lat: y });
  planner.mp = planner.toScr = (x, y) => [x, y];
  const path = { gaps: [2], pts: [
    { x: 1, y: 2, k: 'start' }, { x: 3, y: 4, k: 'line' },
    { x: 7, y: 8, k: 'gap' }, { x: 9, y: 10, k: 'line' }
  ] };
  planner.drawIncompleteSurvey(canvas, path, {}, text => labels.push(text));
  assert.deepEqual(segments, [[[1, 2], [3, 4]], [[7, 8], [9, 10]]]);
  assert.deepEqual(pins, [[3, 4], [7, 8]]);
  assert.deepEqual(labels, ['1A', '1B']);
});
