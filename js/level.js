/* Emerald Run — Stage 1: Emerald Coast.
 * Builds a tile map and every placed object for the single stage.
 * Browser: window.GameLevel   Node: require('./level.js')
 */
(function (root, factory) {
  var Core = (typeof module === "object" && module.exports) ? require("./core.js") : root.GameCore;
  var level = factory(Core);
  if (typeof module === "object" && module.exports) module.exports = level;
  root.GameLevel = level;
})(typeof globalThis !== "undefined" ? globalThis : this, function (Core) {
  "use strict";

  var TILE = Core.TILE;
  var T = Core.T;
  var COLS = 404;
  var ROWS = 14;
  var GROUND_BOTTOM = ROWS - 1;

  var grid = [];
  for (var r = 0; r < ROWS; r++) grid.push(new Array(COLS).fill(T.EMPTY));
  var groundTop = new Array(COLS).fill(null);

  function column(col, topRow) {
    if (col < 0 || col >= COLS) return;
    for (var row = topRow; row < ROWS; row++) {
      grid[row][col] = row === topRow ? T.GRASS : (row >= 12 ? T.DIRT_DARK : T.DIRT);
    }
    groundTop[col] = topRow;
  }

  // half-open column ranges: [c0, c1)
  function ground(c0, c1, topRow) {
    for (var c = c0; c < c1; c++) column(c, topRow);
  }

  function clearColumns(c0, c1) {
    for (var c = c0; c < c1; c++) {
      for (var row = 0; row < ROWS; row++) grid[row][c] = T.EMPTY;
      groundTop[c] = null;
    }
  }

  function platform(c0, c1, row) {
    for (var c = c0; c < c1; c++) {
      grid[row][c] = T.PLATFORM;
      grid[row + 1][c] = T.PLATFORM_UNDER;
    }
  }

  function spikes(c0, c1, row) {
    for (var c = c0; c < c1; c++) grid[row][c] = T.SPIKES;
  }

  // --------------------------------------------------------------------------
  // Terrain
  // --------------------------------------------------------------------------
  ground(0, 38, 10);
  ground(38, 40, 9);
  ground(40, 70, 8);
  ground(70, 72, 9);
  ground(72, 150, 10);
  clearColumns(86, 91);            // pit 1
  ground(150, 182, 10);
  ground(182, 184, 9);
  ground(184, 198, 8);
  clearColumns(198, 204);          // pit 2
  ground(204, 219, 8);
  ground(219, 221, 9);
  ground(221, 262, 10);
  clearColumns(262, 267);          // pit 3
  ground(267, 290, 9);
  ground(290, 300, 8);
  clearColumns(300, 306);          // pit 4
  ground(306, 330, 8);
  ground(330, 332, 9);
  ground(332, COLS, 10);

  // Floating checkered ledges
  platform(160, 174, 5);           // reached with the spring
  platform(234, 240, 6);           // optional ring ledge

  // Spikes sit on top of the ground tile below them
  spikes(253, 255, 9);
  spikes(350, 352, 9);

  // --------------------------------------------------------------------------
  // Objects
  // --------------------------------------------------------------------------
  var rings = [];
  var springs = [];
  var enemies = [];
  var checkpoints = [];
  var flowers = [];
  var signs = [];
  var platforms = [
    { c0: 160, c1: 174, row: 5 },
    { c0: 234, c1: 240, row: 6 }
  ];
  var pits = [[86, 91], [198, 204], [262, 267], [300, 306]];

  function addRing(x, y) {
    rings.push({ x: Math.round(x), y: Math.round(y) });
  }

  function ringRow(c0, c1, row) {
    for (var c = c0; c < c1; c++) addRing(c * TILE + 8, row * TILE + 8);
  }

  function ringArcPx(x0, x1, n, baseY, height) {
    for (var i = 0; i < n; i++) {
      var t = (i + 0.5) / n;
      addRing(Core.lerp(x0, x1, t), Core.arcPoint(t, baseY, height));
    }
  }

  function ringArc(c0, c1, n, rowCenter, height) {
    ringArcPx(c0 * TILE + 8, c1 * TILE + 8, n, rowCenter * TILE + 8, height);
  }

  function addCheckpoint(col, row) {
    checkpoints.push({ x: col * TILE + 8, y: row * TILE, active: false });
  }

  function addCrab(col, minCol, maxCol, groundY) {
    var x = col * TILE + 8;
    enemies.push({
      type: "crab", x: x, homeX: x, y: groundY,
      minX: minCol * TILE + 8, maxX: maxCol * TILE + 8,
      dir: -1, alive: true, phase: (col * 0.37) % 6.28
    });
  }

  function addBee(col, y, range, phase) {
    var x = col * TILE + 8;
    enemies.push({
      type: "bee", x: x, homeX: x, baseY: y, y: y, range: range,
      minX: x - range, maxX: x + range,
      dir: -1, alive: true, phase: phase || 0
    });
  }

  // --- rings ---
  ringArc(11, 19, 7, 8, 40);
  ringRow(44, 51, 6);
  ringRow(52, 55, 4);
  ringRow(74, 79, 8);
  ringArc(86, 91, 5, 8, 34);       // over pit 1
  ringRow(100, 106, 8);
  ringRow(135, 140, 8);

  // loop-de-loop rewards (placed along the inner path, see loop below)
  var LOOP_X = 124 * TILE;
  var LOOP_GROUND = 160;
  var LOOP_RADIUS = 64;
  var LOOP_OUTER = 86;
  var LOOP_PATH_R = LOOP_RADIUS - 10;
  var LOOP_CENTER_Y = LOOP_GROUND - LOOP_RADIUS;
  var loopRingAngles = [125, 145, 165, 180, 195, 215, 235];
  loopRingAngles.forEach(function (deg) {
    var a = deg * Math.PI / 180;
    addRing(LOOP_X + LOOP_PATH_R * Math.sin(a), LOOP_CENTER_Y + LOOP_PATH_R * Math.cos(a));
  });

  // spring route + ledge
  ringRow(162, 166, 3);
  ringRow(169, 173, 3);
  ringRow(176, 181, 7);
  ringRow(186, 190, 6);
  ringRow(193, 197, 6);
  ringArc(198, 204, 5, 6, 34);     // over pit 2
  ringRow(210, 216, 6);
  ringRow(224, 230, 8);
  ringRow(235, 239, 4);            // above optional ledge
  ringRow(241, 245, 8);
  ringRow(253, 255, 5);            // above ground spikes
  ringArc(262, 267, 5, 7, 34);     // over pit 3
  ringRow(276, 282, 7);
  ringRow(291, 297, 6);
  ringArc(300, 306, 5, 6, 34);     // over pit 4
  ringRow(308, 312, 6);
  ringRow(318, 322, 4);
  ringRow(335, 341, 8);
  ringRow(350, 352, 6);
  ringRow(359, 363, 5);
  ringRow(372, 378, 8);
  ringRow(382, 389, 8);

  // --- spring ---
  springs.push({ x: 156 * TILE + 8, y: 160, timer: 0, hits: 0 });

  // --- checkpoints ---
  addCheckpoint(61, 8);
  addCheckpoint(96, 10);
  addCheckpoint(207, 8);
  addCheckpoint(284, 9);

  // --- enemies ---
  addCrab(27, 21, 35, 160);
  addCrab(53, 46, 60, 128);
  addCrab(108, 101, 115, 160);
  addCrab(214, 209, 218, 128);
  addCrab(242, 236, 246, 160);
  addCrab(270, 268, 275, 144);
  addCrab(321, 313, 327, 128);
  addCrab(361, 354, 369, 160);

  addBee(80, 100, 64, 0.2);
  addBee(167, 58, 42, 1.4);
  addBee(191, 94, 38, 2.3);
  addBee(247, 108, 55, 0.9);
  addBee(313, 98, 40, 2.9);
  addBee(343, 104, 24, 1.7);

  // --- decorations ---
  [6, 20, 34, 43, 57, 65, 75, 79, 94, 102, 112, 137, 143, 150, 174, 178,
    186, 195, 206, 216, 225, 232, 246, 259, 269, 286, 293, 309, 329, 337, 348,
    354, 368, 374, 384, 398].forEach(function (col, i) {
    if (groundTop[col] === null) return;
    flowers.push({ x: col * TILE + 8, y: groundTop[col] * TILE, variant: i % 3, phase: (i * 0.73) % 6.28 });
  });

  signs.push({ x: 114 * TILE, y: 160, text: "LOOP!" });
  signs.push({ x: 152 * TILE, y: 160, text: "JUMP" });

  var GOAL_X = 390 * TILE; // 6240, near the end of the stage
  var START = { x: 48, y: 160 };

  return {
    name: "EMERALD COAST",
    act: 1,
    cols: COLS,
    rows: ROWS,
    width: COLS * TILE,
    height: ROWS * TILE,
    grid: grid,
    groundTops: groundTop,
    start: START,
    goal: { x: GOAL_X, y: 160 },
    loop: {
      x: LOOP_X,
      groundY: LOOP_GROUND,
      centerY: LOOP_CENTER_Y,
      radius: LOOP_RADIUS,
      outer: LOOP_OUTER,
      pathRadius: LOOP_PATH_R,
      triggerPast: 6,
      rearmBehind: 56,
      rearmAhead: 96,
      ringAngles: loopRingAngles
    },
    rings: rings,
    springs: springs,
    enemies: enemies,
    checkpoints: checkpoints,
    flowers: flowers,
    signs: signs,
    platforms: platforms,
    pits: pits
  };
});
