const test = require('node:test');
const assert = require('node:assert/strict');
const { build, replaceSide, validate } = require('../js/fixed-width.js');

test('left and right follow the drawn direction, including on a reversed baseline', () => {
  const east = [[0, 0], [100, 0]];
  assert.deepEqual(build(east, 50, 'left').polygon, [[0, 0], [100, 0], [100, 50], [0, 50]]);
  assert.deepEqual(build(east, 50, 'right').offset, [[0, -50], [100, -50]]);
  assert.deepEqual(build(east.slice().reverse(), 50, 'left').offset, [[100, -50], [0, -50]]);
});

test('bends preserve the requested perpendicular distance on each run', () => {
  const fixed = [[0, 0], [50, 0], [160, 0], [210, 70], [180, 160]];
  for (const [side, signed] of [['left', 25], ['right', -25]]) {
    const { offset, polygon } = build(fixed, 25, side);
    assert.equal(validate(polygon), '');
    for (let i = 1; i < fixed.length; i++) {
      const a = fixed[i - 1], b = fixed[i], dx = b[0] - a[0], dy = b[1] - a[1];
      for (const p of [offset[i - 1], offset[i]]) {
        const perpendicular = (dx * (p[1] - a[1]) - dy * (p[0] - a[0])) / Math.hypot(dx, dy);
        assert.ok(Math.abs(perpendicular - signed) < 1e-8);
      }
    }
  }
});

test('refuses invalid widths, coincident points, folded joins and crossing paths', () => {
  const straight = [[0, 0], [100, 0]];
  for (const width of [0, -10, NaN, Infinity]) assert.ok(build(straight, width, 'left').error);
  assert.ok(build(straight, 20, 'up').error);
  assert.ok(build([[0, 0], [0, 0]], 1, 'left').error);
  assert.ok(build([[0, 0], [100, 0], [30, 1]], 1, 'right').error);
  assert.ok(build([[0, 0], [10, 0], [10, 100]], 15, 'left').error);
  assert.ok(build([[0, 0], [100, 100], [0, 100], [100, 0]], 5, 'left').error);
  assert.ok(validate([[0, 0], [100, 0], [10, 0], [10, 30]]));
});

test('replaces a differently sampled side and preserves fixed and end-cap vertices', () => {
  const zone = [[0, 0], [50, 0], [100, 0], [125, 20], [100, 40], [0, 40], [-25, 20]];
  const expected = [[0, 0], [50, 0], [100, 0], [125, 20], [100, 60], [50, 60], [0, 60], [-25, 20]];
  const fixed = [0, 1, 2];
  assert.deepEqual(replaceSide(zone, fixed, [4, 5], 60, 'left').polygon, expected);
  assert.deepEqual(replaceSide(zone, fixed, [5, 4], 60, 'left').polygon, expected);
  assert.deepEqual(replaceSide(zone, fixed.slice().reverse(), [5, 4], 60, 'right').polygon, expected);
  const wrapped = zone.slice(5).concat(zone.slice(0, 5));
  const result = replaceSide(wrapped, [2, 3, 4], [6, 0], 60, 'left');
  assert.deepEqual(result.polygon, expected.slice(-1).concat(expected.slice(0, -1)));
  assert.equal(zone.length, 7);
});

test('rejects overlapping selections, disconnected chains and conflicts with retained cap corners', () => {
  const zone = [[0, 0], [100, 0], [120, 20], [100, 40], [0, 40], [-20, 20]];
  assert.ok(replaceSide(zone, [0, 1], [1, 2], 50, 'left').error);
  assert.ok(replaceSide(zone, [0, 2], [3, 4], 50, 'left').error);
  const capNotch = [[0, 0], [100, 0], [90, 15], [90, 25], [100, 40], [0, 40]];
  assert.ok(replaceSide(capNotch, [0, 1], [4, 5], 20, 'left').error);
});

test('returns the implicated vertices in fixed-side drawing order for preview markers', () => {
  assert.deepEqual(build([[0, 0], [50, 0], [4, 1]], 5, 'left').problemIndices, [1]);
  assert.deepEqual(build([[0, 0], [10, 0], [10, 100]], 15, 'left').problemIndices, [0, 1]);
  const crossing = build([[0, 0], [100, 100], [0, 100], [100, 0]], 5, 'left');
  assert.deepEqual(crossing.problemIndices.slice().sort(), [0, 1, 2, 3]);
  const capNotch = [[0, 0], [100, 0], [90, 15], [90, 25], [100, 40], [0, 40]];
  const conflict = replaceSide(capNotch, [1, 0], [5, 4], 20, 'right');
  assert.deepEqual(conflict.problemIndices.slice().sort(), [0, 1]);
  const shortRun = [[0, 0], [10, 0], [10, 100], [-30, 100], [-30, -20], [0, -20]];
  assert.deepEqual(replaceSide(shortRun, [2, 1, 0], [4, 5], 15, 'right').problemIndices, [1, 2]);
});
