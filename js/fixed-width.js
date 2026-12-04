/* Fixed-side construction in local east/north metres. */
(function () {
  "use strict";

  const EPS = 1e-6;
  const MAX_MITER = 4;

  function validPoint(p) {
    return Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  }

  function turn(a, b, c) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const cross = dx * (c[1] - a[1]) - dy * (c[0] - a[0]);
    return Math.abs(cross) <= EPS * Math.hypot(dx, dy) ? 0 : Math.sign(cross);
  }

  function overlaps(a, b, c, d) {
    for (let axis = 0; axis < 2; axis++) {
      if (Math.max(a[axis], b[axis]) + EPS < Math.min(c[axis], d[axis]) ||
          Math.max(c[axis], d[axis]) + EPS < Math.min(a[axis], b[axis])) return false;
    }
    return turn(a, b, c) * turn(a, b, d) <= 0 && turn(c, d, a) * turn(c, d, b) <= 0;
  }

  function polygonProblem(polygon) {
    if (!Array.isArray(polygon) || polygon.length < 3 || !polygon.every(validPoint)) {
      return { error: "A zone needs at least three valid corners." };
    }
    let twiceArea = 0;
    const n = polygon.length, origin = polygon[0];
    for (let i = 0; i < n; i++) {
      const a = polygon[i], b = polygon[(i + 1) % n], c = polygon[(i + 2) % n];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      if (Math.hypot(dx, dy) <= EPS) {
        return { error: "Two zone corners coincide. Adjust the width or the side.", problemIndices: [i, (i + 1) % n] };
      }
      if (!turn(a, b, c) && dx * (c[0] - b[0]) + dy * (c[1] - b[1]) < 0) {
        return { error: "The outline doubles back on itself. Adjust the width or the side.", problemIndices: [(i + 1) % n] };
      }
      twiceArea += (a[0] - origin[0]) * (b[1] - origin[1]) - (a[1] - origin[1]) * (b[0] - origin[0]);
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        if (overlaps(a, b, polygon[j], polygon[(j + 1) % n])) {
          return { error: "The outline crosses or touches itself. Adjust the width or the side.",
            problemIndices: [i, (i + 1) % n, j, (j + 1) % n] };
        }
      }
    }
    return Math.abs(twiceArea) <= EPS * EPS ? { error: "The zone has no usable area." } : null;
  }

  function validate(polygon) {
    const problem = polygonProblem(polygon);
    return problem ? problem.error : "";
  }

  function fixedSideProblem(problem, toFixedIndex) {
    if (!problem.problemIndices) return problem;
    const indices = problem.problemIndices.map(toFixedIndex).filter(i => i >= 0);
    return { error: problem.error, problemIndices: Array.from(new Set(indices)) };
  }

  function build(chain, width, side) {
    if (!Array.isArray(chain) || chain.length < 2 || !chain.every(validPoint)) {
      return { error: "Draw at least two points on the fixed side." };
    }
    if (!Number.isFinite(width) || width <= 0) return { error: "Enter a width greater than zero metres." };
    if (side !== "left" && side !== "right") return { error: "Choose Left or Right relative to the drawn direction." };

    const directions = [], offset = [], distance = side === "left" ? width : -width;
    for (let i = 1; i < chain.length; i++) {
      const dx = chain[i][0] - chain[i - 1][0], dy = chain[i][1] - chain[i - 1][1];
      const length = Math.hypot(dx, dy);
      if (length <= EPS) return { error: "Two fixed-side points coincide. Move or remove one of them.", problemIndices: [i - 1, i] };
      directions.push([dx / length, dy / length]);
    }
    for (let i = 0; i < chain.length; i++) {
      const before = directions[Math.max(0, i - 1)], after = directions[Math.min(i, directions.length - 1)];
      // Intersection of adjacent parallel offsets, expressed using their unit normals.
      const denominator = 1 + before[0] * after[0] + before[1] * after[1];
      if (denominator < 2 / (MAX_MITER * MAX_MITER)) {
        return { error: "A bend is too sharp to join safely. Adjust the fixed side.", problemIndices: [i] };
      }
      offset.push([chain[i][0] - distance * (before[1] + after[1]) / denominator,
                   chain[i][1] + distance * (before[0] + after[0]) / denominator]);
    }
    for (let i = 0; i < directions.length; i++) {
      const dx = offset[i + 1][0] - offset[i][0], dy = offset[i + 1][1] - offset[i][1];
      if (dx * directions[i][0] + dy * directions[i][1] <= EPS) {
        return { error: "This width collapses an edge at a bend. Reduce the width or adjust the fixed side.", problemIndices: [i, i + 1] };
      }
    }
    const polygon = chain.concat(offset.slice().reverse()), problem = polygonProblem(polygon);
    return problem ? fixedSideProblem(problem, i => Math.min(i, polygon.length - 1 - i)) : { polygon: polygon, offset: offset };
  }

  // Return the direction of a chain along a closed polygon, including across index zero.
  function chainDirection(indices, n) {
    if (!Array.isArray(indices) || indices.length < 2 || indices.length >= n ||
        !indices.every(i => Number.isInteger(i) && i >= 0 && i < n)) return 0;
    const step = indices[1] === (indices[0] + 1) % n ? 1 : -1;
    return indices.every((index, i) => !i || index === (indices[i - 1] + step + n) % n) ? step : 0;
  }

  function replaceSide(polygon, fixedIndices, oppositeIndices, width, side) {
    const originalError = validate(polygon);
    if (originalError) return { error: originalError };
    const n = polygon.length, fixedDirection = chainDirection(fixedIndices, n), oppositeDirection = chainDirection(oppositeIndices, n);
    if (!fixedDirection || !oppositeDirection) return { error: "Select a continuous chain of edges for each side." };
    const replaced = new Set(oppositeIndices);
    if (fixedIndices.some(i => replaced.has(i))) return { error: "Choose two sides that do not share a corner." };
    const result = build(fixedIndices.map(i => polygon[i]), width, side);
    if (result.error) return result;

    // Keep each end cap paired with the same end of the fixed chain as before.
    const insertionIndex = oppositeDirection > 0 ? oppositeIndices[0] : oppositeIndices[oppositeIndices.length - 1];
    const replacement = fixedDirection > 0 ? result.offset.slice().reverse() : result.offset;
    const joined = [];
    for (let i = 0; i < n; i++) {
      if (i === insertionIndex) joined.push(...replacement);
      if (!replaced.has(i)) joined.push(polygon[i]);
    }
    const problem = polygonProblem(joined);
    if (!problem) return { polygon: joined, offset: result.offset };
    // Both the original fixed corner and its generated opposite identify the same bend.
    const cornerSources = new Map();
    fixedIndices.forEach((id, i) => {
      cornerSources.set(polygon[id], i);
      cornerSources.set(result.offset[i], i);
    });
    return fixedSideProblem(problem, i => cornerSources.get(joined[i]));
  }

  const api = { build: build, replaceSide: replaceSide, validate: validate };
  if (typeof window !== "undefined") window.FixedWidthZone = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
