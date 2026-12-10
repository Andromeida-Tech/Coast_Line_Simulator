const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Exercise the browser planner without starting the DOM or downloading bathymetry.
const source = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
const planner = vm.createContext({});
const tetherSource = fs.readFileSync(path.join(__dirname, '../js/tether-sections.js'), 'utf8');
vm.runInContext(tetherSource, planner);
function loadSection(first, next) {
  const start = source.indexOf(first), end = source.indexOf(next, start);
  assert.ok(start >= 0 && end > start, `Missing planner section from ${first} to ${next}`);
  vm.runInContext(source.slice(start, end), planner);
}
loadSection('function polyArea(', 'function msObstacles(');
loadSection('function msCell(', 'var depthBand =');
loadSection('function msFree(', 'function msSamples(');

function rectangle(height = 170, width = 800) {
  const poly = [[0, 0], [width, 0], [width, height], [0, height]];
  const W = Math.ceil(width / 2) + 3, H = Math.ceil(height / 2) + 3, size = W * H;
  const grid = { W, H, r: 2, x0: -2, y0: -2, block: new Uint8Array(size), allowed: new Uint8Array(size).fill(1) };
  return { poly, grid };
}
function build(zone, pattern, limits = {}) {
  return planner.msPath(pattern, zone.poly, Math.PI / 2, 30, 5, zone.grid, limits);
}
module.exports = { planner, rectangle, build, loadSection, source };
