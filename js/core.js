/* Emerald Run — shared constants and pure physics helpers.
 * Works in the browser (window.GameCore) and in Node (module.exports) for tests.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.GameCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var TILE = 16;
  var VIEW_W = 320;
  var VIEW_H = 224;
  var ROWS = 14;

  // Tile ids. The renderer maps id N (1..6) to cell N-1 of tiles.png.
  var T = {
    EMPTY: 0,
    GRASS: 1,
    DIRT: 2,
    DIRT_DARK: 3,
    PLATFORM: 4,
    PLATFORM_UNDER: 5,
    SPIKES: 6
  };

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  function approach(value, target, delta) {
    if (value < target) return Math.min(value + delta, target);
    if (value > target) return Math.max(value - delta, target);
    return value;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function tileAt(level, c, r) {
    if (c < 0 || c >= level.cols) return T.DIRT; // solid world edges
    if (r < 0 || r >= level.rows) return T.EMPTY;
    return level.grid[r][c];
  }

  function isSolid(tile) {
    return tile >= T.GRASS && tile <= T.PLATFORM_UNDER;
  }

  function solidAt(level, c, r) {
    return isSolid(tileAt(level, c, r));
  }

  function aabb(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  function circleRect(cx, cy, r, x, y, w, h) {
    var nx = clamp(cx, x, x + w);
    var ny = clamp(cy, y, y + h);
    var dx = cx - nx;
    var dy = cy - ny;
    return dx * dx + dy * dy <= r * r;
  }

  /**
   * Moves a body through the tile map, resolving X then Y.
   * body = { x, y, w, h } where (x, y) is the bottom-centre (feet) point.
   * Returns collision flags and whether the body overlaps a spike tile.
   */
  function moveBody(body, level, dx, dy) {
    var res = {
      hitX: false,
      hitRight: false,
      hitLeft: false,
      landed: false,
      hitCeiling: false,
      hazard: false
    };
    var hw = body.w / 2;
    var top, bottom, row, col, c, r;

    if (dx !== 0) {
      body.x += dx;
      top = Math.floor((body.y - body.h + 1) / TILE);
      bottom = Math.floor((body.y - 1) / TILE);
      if (dx > 0) {
        col = Math.floor((body.x + hw - 0.001) / TILE);
        for (r = top; r <= bottom; r++) {
          if (solidAt(level, col, r)) {
            body.x = col * TILE - hw;
            res.hitX = true;
            res.hitRight = true;
            break;
          }
        }
      } else {
        col = Math.floor((body.x - hw) / TILE);
        for (r = top; r <= bottom; r++) {
          if (solidAt(level, col, r)) {
            body.x = (col + 1) * TILE + hw;
            res.hitX = true;
            res.hitLeft = true;
            break;
          }
        }
      }
    }

    if (dy !== 0) {
      body.y += dy;
      var left = Math.floor((body.x - hw + 0.001) / TILE);
      var right = Math.floor((body.x + hw - 0.001) / TILE);
      if (dy > 0) {
        row = Math.floor(body.y / TILE);
        for (c = left; c <= right; c++) {
          if (solidAt(level, c, row)) {
            body.y = row * TILE;
            res.landed = true;
            break;
          }
        }
      } else {
        row = Math.floor((body.y - body.h) / TILE);
        for (c = left; c <= right; c++) {
          if (solidAt(level, c, row)) {
            body.y = (row + 1) * TILE + body.h;
            res.hitCeiling = true;
            break;
          }
        }
      }
    }

    // Spikes are non-solid hazards. Use an inset hitbox so grazing a corner is fair.
    var hLeft = Math.floor((body.x - hw + 2) / TILE);
    var hRight = Math.floor((body.x + hw - 2) / TILE);
    var hTop = Math.floor((body.y - body.h + 4) / TILE);
    var hBottom = Math.floor((body.y - 1) / TILE);
    for (c = hLeft; c <= hRight && !res.hazard; c++) {
      for (r = hTop; r <= hBottom; r++) {
        if (tileAt(level, c, r) === T.SPIKES) {
          var spikeTop = r * TILE + 5;
          if (body.y > spikeTop && body.y - body.h < (r + 1) * TILE) {
            res.hazard = true;
            break;
          }
        }
      }
    }
    return res;
  }

  /**
   * Grounded bodies may climb a single-tile ridge (at most 16px) while moving.
   * Raises body.y before the horizontal sweep when the headroom is clear.
   */
  function tryStepUp(body, level, dx) {
    if (!dx) return false;
    var dir = dx > 0 ? 1 : -1;
    var hw = body.w / 2;
    var col = Math.floor((body.x + dx + dir * (hw + 1)) / TILE);
    var wallRow = -1;
    var rTop = Math.floor((body.y - body.h + 1) / TILE);
    var rBot = Math.floor((body.y - 1) / TILE);
    for (var r = rTop; r <= rBot; r++) {
      if (solidAt(level, col, r)) {
        wallRow = r;
        break;
      }
    }
    if (wallRow < 0) return false;
    var topY = wallRow * TILE;
    var rise = body.y - topY;
    if (rise <= 0 || rise > TILE + 0.5) return false;
    var c0 = Math.floor((body.x - hw + 0.001) / TILE);
    var c1 = Math.floor((body.x + hw - 0.001) / TILE);
    var newTop = Math.floor((topY - body.h + 1) / TILE);
    var newBot = Math.floor((topY - 1) / TILE);
    for (var c = c0; c <= c1; c++) {
      for (var rr = newTop; rr <= newBot; rr++) {
        if (solidAt(level, c, rr)) return false;
      }
    }
    body.y = topY;
    return true;
  }

  /** Canonical solve for a jump height (physics units: px, seconds). */
  function jumpApex(vy, gravity) {
    return (vy * vy) / (2 * gravity);
  }

  /** Decorative parabola used to place ring arcs over gaps. */
  function arcPoint(t, baseY, height) {
    return baseY - Math.sin(Math.PI * clamp(t, 0, 1)) * height;
  }

  return {
    TILE: TILE,
    VIEW_W: VIEW_W,
    VIEW_H: VIEW_H,
    ROWS: ROWS,
    T: T,
    clamp: clamp,
    approach: approach,
    lerp: lerp,
    tileAt: tileAt,
    isSolid: isSolid,
    solidAt: solidAt,
    aabb: aabb,
    circleRect: circleRect,
    moveBody: moveBody,
    tryStepUp: tryStepUp,
    jumpApex: jumpApex,
    arcPoint: arcPoint
  };
});
