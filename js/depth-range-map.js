/* One overlay pixel per original elevation sample, with north at the top. */
(function () {
  "use strict";

  const TILE = 256;
  const color = [186, 62, 178, 165];
  let cached = null;

  function get(grid, elevations, min, max) {
    if (!grid || !elevations || grid.rows < 2 || grid.cols < 2 ||
        elevations.length !== grid.rows * grid.cols ||
        !Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max <= min) return null;
    if (cached && cached.grid === grid && cached.elevations === elevations &&
        cached.min === min && cached.max === max) return cached.overlay;

    const tiles = [], cols = grid.cols, rows = grid.rows;
    let count = 0;
    // The importers represent absent ASCII cells as zero. Zero is never water.
    function matches(elevation) {
      return elevation < 0 && elevation !== -32768 && elevation !== -32767 &&
        elevation >= -max && elevation <= -min;
    }
    for (let y = 0; y < rows; y += TILE) {
      const height = Math.min(TILE, rows - y);
      for (let x = 0; x < cols; x += TILE) {
        const width = Math.min(TILE, cols - x);
        let hits = 0;
        for (let j = 0; j < height; j++) {
          const row = (y + j) * cols + x;
          for (let i = 0; i < width; i++) if (matches(elevations[row + i])) hits++;
        }
        if (!hits) continue;
        count += hits;
        // Empty tiles use no bitmap and solid tiles need just one rectangle.
        let bitmap = null;
        if (hits !== width * height) {
          bitmap = document.createElement("canvas");
          bitmap.width = width; bitmap.height = height;
          const ctx = bitmap.getContext("2d"), image = ctx.createImageData(width, height);
          for (let j = 0; j < height; j++) {
            const row = (y + j) * cols + x;
            for (let i = 0; i < width; i++) {
              if (!matches(elevations[row + i])) continue;
              const k = 4 * (j * width + i);
              image.data[k] = color[0]; image.data[k + 1] = color[1];
              image.data[k + 2] = color[2]; image.data[k + 3] = color[3];
            }
          }
          ctx.putImageData(image, 0, 0);
        }
        tiles.push({ x, y, width, height, bitmap });
      }
    }

    function draw(ctx, nw, se) {
      if (!count) return;
      const width = se[0] - nw[0], height = se[1] - nw[1];
      const dx = width / (cols - 1), dy = height / (rows - 1);
      if (dx <= 0 || dy <= 0) return;
      const screenWidth = ctx.canvas.clientWidth || Infinity, screenHeight = ctx.canvas.clientHeight || Infinity;
      ctx.save();
      ctx.beginPath(); ctx.rect(nw[0], nw[1], width, height); ctx.clip();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = "rgba(" + color.slice(0, 3).join(",") + "," + color[3] / 255 + ")";
      for (const tile of tiles) {
        const x = nw[0] + (tile.x - 0.5) * dx, y = nw[1] + (tile.y - 0.5) * dy;
        const w = tile.width * dx, h = tile.height * dy;
        if (x + w <= 0 || y + h <= 0 || x >= screenWidth || y >= screenHeight) continue;
        if (tile.bitmap) ctx.drawImage(tile.bitmap, x, y, w, h);
        else ctx.fillRect(x, y, w, h);
      }
      ctx.restore();
    }

    const overlay = { count, draw };
    cached = { grid, elevations, min, max, overlay };
    return overlay;
  }

  const api = { get, clear: function () { cached = null; } };
  if (typeof window !== "undefined") window.DepthRangeMap = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
