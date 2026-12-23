/* Emerald Run — 5x7 bitmap display font drawn straight onto the canvas.
 * No web fonts are loaded, so the 16-bit look works fully offline.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.GameFont = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var G = {
    " ": "00000/00000/00000/00000/00000/00000/00000",
    A: "01110/10001/10001/11111/10001/10001/10001",
    B: "11110/10001/10001/11110/10001/10001/11110",
    C: "01111/10000/10000/10000/10000/10000/01111",
    D: "11110/10001/10001/10001/10001/10001/11110",
    E: "11111/10000/10000/11110/10000/10000/11111",
    F: "11111/10000/10000/11110/10000/10000/10000",
    G: "01111/10000/10000/10111/10001/10001/01111",
    H: "10001/10001/10001/11111/10001/10001/10001",
    I: "11111/00100/00100/00100/00100/00100/11111",
    J: "00111/00010/00010/00010/00010/10010/01100",
    K: "10001/10010/10100/11000/10100/10010/10001",
    L: "10000/10000/10000/10000/10000/10000/11111",
    M: "10001/11011/10101/10101/10001/10001/10001",
    N: "10001/11001/10101/10011/10001/10001/10001",
    O: "01110/10001/10001/10001/10001/10001/01110",
    P: "11110/10001/10001/11110/10000/10000/10000",
    Q: "01110/10001/10001/10001/10101/10010/01101",
    R: "11110/10001/10001/11110/10100/10010/10001",
    S: "01111/10000/10000/01110/00001/00001/11110",
    T: "11111/00100/00100/00100/00100/00100/00100",
    U: "10001/10001/10001/10001/10001/10001/01110",
    V: "10001/10001/10001/10001/10001/01010/00100",
    W: "10001/10001/10001/10101/10101/11011/10001",
    X: "10001/10001/01010/00100/01010/10001/10001",
    Y: "10001/10001/01010/00100/00100/00100/00100",
    Z: "11111/00001/00010/00100/01000/10000/11111",
    "0": "01110/10001/10011/10101/11001/10001/01110",
    "1": "00100/01100/00100/00100/00100/00100/01110",
    "2": "01110/10001/00001/00010/00100/01000/11111",
    "3": "11110/00001/00001/01110/00001/00001/11110",
    "4": "00010/00110/01010/10010/11111/00010/00010",
    "5": "11111/10000/11110/00001/00001/10001/01110",
    "6": "00110/01000/10000/11110/10001/10001/01110",
    "7": "11111/00001/00010/00100/01000/01000/01000",
    "8": "01110/10001/10001/01110/10001/10001/01110",
    "9": "01110/10001/10001/01111/00001/00010/01100",
    ".": "00000/00000/00000/00000/00000/00110/00110",
    ",": "00000/00000/00000/00000/00110/00110/00100",
    ":": "00000/00110/00110/00000/00110/00110/00000",
    "!": "00100/00100/00100/00100/00100/00000/00100",
    "?": "01110/10001/00001/00010/00100/00000/00100",
    "-": "00000/00000/00000/11111/00000/00000/00000",
    "+": "00000/00100/00100/11111/00100/00100/00000",
    "/": "00001/00001/00010/00100/01000/10000/10000",
    "'": "00100/00100/01000/00000/00000/00000/00000",
    ">": "01000/00100/00010/00001/00010/00100/01000",
    "<": "00010/00100/01000/10000/01000/00100/00010",
    "=": "00000/11111/00000/11111/00000/00000/00000",
    "(": "00010/00100/01000/01000/01000/00100/00010",
    ")": "01000/00100/00010/00010/00010/00100/01000",
    "*": "00000/10101/01110/11111/01110/10101/00000"
  };

  var PATTERNS = {};
  for (var key in G) {
    if (!Object.prototype.hasOwnProperty.call(G, key)) continue;
    var rows = G[key].split("/");
    var bits = [];
    for (var r = 0; r < rows.length; r++) {
      for (var c = 0; c < rows[r].length; c++) {
        if (rows[r].charAt(c) === "1") bits.push(c, r);
      }
    }
    PATTERNS[key] = bits;
  }

  function normalize(text) {
    return String(text).toUpperCase();
  }

  function measure(text, scale, spacing) {
    text = normalize(text);
    scale = scale || 1;
    spacing = spacing == null ? 1 : spacing;
    if (!text.length) return 0;
    return (text.length * 5 + (text.length - 1) * spacing) * scale;
  }

  function draw(ctx, text, x, y, color, opts) {
    opts = opts || {};
    var scale = opts.scale || 1;
    var spacing = opts.spacing == null ? 1 : opts.spacing;
    text = normalize(text);
    var total = measure(text, scale, spacing);
    if (opts.align === "center") x -= total / 2;
    else if (opts.align === "right") x -= total;
    x = Math.round(x);
    y = Math.round(y);

    function paint(ox, oy, fill) {
      ctx.fillStyle = fill;
      var cursorX = x + ox;
      for (var i = 0; i < text.length; i++) {
        var bits = PATTERNS[text.charAt(i)] || PATTERNS["?"];
        for (var b = 0; b < bits.length; b += 2) {
          ctx.fillRect(cursorX + bits[b] * scale, y + oy + bits[b + 1] * scale, scale, scale);
        }
        cursorX += (5 + spacing) * scale;
      }
    }

    var ow = opts.outline ? (opts.outlineWidth || 1) : 0;
    if (ow) {
      for (var oy = -ow; oy <= ow; oy++) {
        for (var ox = -ow; ox <= ow; ox++) {
          if (ox || oy) paint(ox, oy, opts.outline);
        }
      }
    }
    if (opts.shadow) {
      paint(opts.shadowX == null ? Math.max(1, scale) : opts.shadowX,
            opts.shadowY == null ? Math.max(1, scale) : opts.shadowY,
            opts.shadow);
    }
    paint(0, 0, color);
  }

  return { draw: draw, measure: measure, patterns: PATTERNS };
});
