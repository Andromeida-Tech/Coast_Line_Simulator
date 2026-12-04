const test = require('node:test');
const assert = require('node:assert/strict');
const overlay = require('../js/depth-range-map.js');

test('rasterises only matching native water samples and aligns their centres to the map', t => {
  let bitmap, destination, extent;
  const previous = globalThis.document;
  t.after(() => { overlay.clear(); if (previous) globalThis.document = previous; else delete globalThis.document; });
  globalThis.document = { createElement: () => ({
    getContext: () => ({
      createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      putImageData: image => { bitmap = image; }
    })
  }) };
  const grid = { cols: 3, rows: 3 };
  const data = Float32Array.of(-50, 0, -80, 3, -60, NaN, -32767, -32768, -55);
  const range = overlay.get(grid, data, 50, 60);
  assert.equal(range.count, 3);
  assert.deepEqual([...bitmap.data].filter((_, i) => i % 4 === 3).map(Boolean),
    [true, false, false, false, true, false, false, false, true]);
  assert.equal(overlay.get(grid, data, 50, 60), range);
  range.draw({
    canvas: { clientWidth: 200, clientHeight: 160 }, save() {}, restore() {}, beginPath() {}, clip() {},
    rect: (...args) => { extent = args; }, drawImage: (_, ...args) => { destination = args; }
  }, [10, 20], [110, 100]);
  assert.deepEqual(extent, [10, 20, 100, 80]);
  assert.deepEqual(destination, [-15, 0, 150, 120]);
  assert.equal(overlay.get(grid, data, 0, 40000).count, 4);
  assert.equal(overlay.get(grid, data, 60, 50), null);
  overlay.clear();
  assert.notEqual(overlay.get(grid, data, 50, 60), range);
});
