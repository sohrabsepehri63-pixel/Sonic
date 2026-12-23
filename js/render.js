/* Emerald Run — canvas renderer at the native 320x224 resolution.
 * All sprites and backgrounds come from assets/*.png; UI text uses font.js.
 */
(function (root, factory) {
  var isNode = (typeof module === "object" && module.exports);
  var Core = isNode ? require("./core.js") : root.GameCore;
  var Font = isNode ? require("./font.js") : root.GameFont;
  var api = factory(Core, Font);
  if (isNode) module.exports = api;
  root.GameRender = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (Core, Font) {
  "use strict";

  var W = Core.VIEW_W;
  var H = Core.VIEW_H;
  var TILE = Core.TILE;
  var T = Core.T;
  var clamp = Core.clamp;
  var mod = function (n, m) { return ((n % m) + m) % m; };

  var C = {
    ink: "#07142a", white: "#f7fcff", cyan: "#7df0ff", gold: "#ffd23f",
    goldHi: "#fff7b5", goldDark: "#b46a0c", blue: "#2f8cff", blueDark: "#0b2a68",
    green: "#5ee05a", greenDark: "#0d5c2e", red: "#ff5262", shadow: "#030a17",
    pale: "#d9f2ff", orange: "#ff9b35"
  };

  function createRenderer(canvas, level, assets) {
    var ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas is unavailable");
    ctx.imageSmoothingEnabled = false;

    // --- pre-render the checkered loop once -------------------------------
    var loopCanvas = null;
    (function buildLoop() {
      if (typeof document === "undefined") return;
      var L = level.loop;
      var size = L.outer * 2 + 4;
      var cv = document.createElement("canvas");
      cv.width = size;
      cv.height = size;
      var lc = cv.getContext("2d");
      if (!lc) return;
      var cx = size / 2, cy = size / 2, inner = L.pathRadius, outer = L.outer;
      var step = 2;
      for (var py = 0; py < size; py += step) {
        for (var px = 0; px < size; px += step) {
          var dx = px + 1 - cx, dy = py + 1 - cy;
          var dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < inner + 1 || dist > outer) continue;
          var col;
          if (dist > outer - 2.6 || dist < inner + 2.2) {
            col = "#081629";
          } else {
            var ang = Math.atan2(dy, dx) + Math.PI / 2;
            var checker = (Math.floor((ang + Math.PI) * outer / 15) + Math.floor((dist - inner) / 8)) & 1;
            if (dist > outer - 10 && dy < 22) {
              col = checker ? "#a7f45a" : "#3ad64a";
              if (dist < outer - 8) col = checker ? "#39b958" : "#1c9550";
            } else {
              col = checker ? "#e5a15c" : "#c4743c";
              if (dist > outer - 16 && dist <= outer - 12) col = checker ? "#ffd08a" : "#e5a15c";
              if (dist < inner + 9) col = checker ? "#8f4a27" : "#743a20";
              if (dy > 0 && dist < inner + 20) col = checker ? "#6d3520" : "#5b2c1c";
            }
          }
          lc.fillStyle = col;
          lc.fillRect(px, py, step, step);
        }
      }
      loopCanvas = cv;
    })();

    function text(str, x, y, color, opts) {
      opts = opts || {};
      var o = {};
      for (var k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k];
      if (o.shadow == null) { o.shadow = C.shadow; o.shadowX = 1; o.shadowY = 1; }
      Font.draw(ctx, str, x, y, color, o);
    }

    function panel(x, y, w, h, fill, stroke) {
      ctx.fillStyle = stroke || C.ink;
      ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, Math.round(w) + 2, Math.round(h) + 2);
      ctx.fillStyle = fill;
      ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    }

    function blit(sheet, sx, sy, sw, sh, dx, dy, flip, scale) {
      scale = scale || 1;
      var dw = sw * scale, dh = sh * scale;
      dx = Math.round(dx);
      dy = Math.round(dy);
      if (!flip) {
        ctx.drawImage(sheet, sx, sy, sw, sh, dx, dy, dw, dh);
        return;
      }
      ctx.save();
      ctx.translate(dx + dw, dy);
      ctx.scale(-1, 1);
      ctx.drawImage(sheet, sx, sy, sw, sh, 0, 0, dw, dh);
      ctx.restore();
    }

    function tiled(img, offsetX, y) {
      var w = img.width;
      for (var x = offsetX; x < W; x += w) {
        if (x + w > 0) ctx.drawImage(img, Math.round(x), y);
      }
    }

    // ----------------------------------------------------------------------
    // Backdrop and terrain
    // ----------------------------------------------------------------------
    function drawBackdrop(cam, t) {
      ctx.drawImage(assets.sky, 0, 0);
      // drifting clouds: three copies of a 396px pattern guarantee coverage
      var cloudShift = mod(cam * 0.08 + t * 5, 396);
      var drift = Math.sin(t * 0.28) * 2;
      for (var k = -1; k <= 1; k++) {
        var bx = k * 396 - cloudShift;
        var spots = [
          [24, 22 + drift, 0], [142, 50 - drift, 1], [238, 20 + drift * 0.5, 1],
          [318, 62 - drift, 0]
        ];
        for (var i = 0; i < spots.length; i++) {
          var sp = spots[i];
          var x = bx + sp[0];
          if (x > -70 && x < W + 10) ctx.drawImage(assets.clouds, sp[2] * 64, 0, 64, 24, Math.round(x), Math.round(sp[1]), 64, 24);
        }
      }
      tiled(assets.far, -mod(cam * 0.19, 640), 54);
      tiled(assets.mid, -mod(cam * 0.42, 640), 0);
    }

    function drawLoopBack(s, cam) {
      var L = level.loop;
      var size = L.outer * 2 + 4;
      var dx = Math.round(L.x - cam - size / 2);
      if (dx > W || dx + size < 0) return;
      var dy = Math.round(L.centerY - size / 2);
      if (loopCanvas) {
        ctx.drawImage(loopCanvas, dx, dy);
      } else {
        ctx.strokeStyle = "#3a2016";
        ctx.lineWidth = L.outer - L.pathRadius;
        ctx.beginPath();
        ctx.arc(L.x - cam, L.centerY, (L.outer + L.pathRadius) / 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawTiles(cam) {
      var c0 = Math.max(0, Math.floor(cam / TILE));
      var c1 = Math.min(level.cols - 1, Math.ceil((cam + W) / TILE));
      var sheet = assets.tiles;
      for (var r = 0; r < level.rows; r++) {
        var row = level.grid[r];
        for (var c = c0; c <= c1; c++) {
          var tile = row[c];
          if (!tile) continue;
          ctx.drawImage(sheet, (tile - 1) * TILE, 0, TILE, TILE,
            c * TILE - cam, r * TILE, TILE, TILE);
        }
      }
    }

    function drawFlowers(s, cam) {
      var colors = [["#ff7ca8", "#fff0a8"], ["#fff3a0", "#ff9b35"], ["#e9f8ff", "#ffd23f"]];
      for (var i = 0; i < level.flowers.length; i++) {
        var f = level.flowers[i];
        var x = Math.round(f.x - cam);
        if (x < -12 || x > W + 12) continue;
        var sway = Math.round(Math.sin(s.t * 2.1 + f.phase) * 1.2);
        var y = f.y;
        var pal = colors[f.variant % 3];
        ctx.fillStyle = "#0c6d3a";
        ctx.fillRect(x - 1, y - 6, 2, 6);
        ctx.fillStyle = "#3ad64a";
        ctx.fillRect(x, y - 6, 1, 6);
        ctx.fillRect(x - 3, y - 4, 2, 1);
        ctx.fillStyle = "#63d96c";
        ctx.fillRect(x - 4, y - 5, 2, 1);
        var hx = x + sway;
        ctx.fillStyle = C.ink;
        ctx.fillRect(hx - 3, y - 9, 6, 4);
        ctx.fillStyle = pal[0];
        ctx.fillRect(hx - 2, y - 10, 4, 5);
        ctx.fillStyle = pal[1];
        ctx.fillRect(hx - 1, y - 8, 2, 2);
      }
    }

    function drawSigns(s, cam) {
      for (var i = 0; i < level.signs.length; i++) {
        var sg = level.signs[i];
        var x = Math.round(sg.x - cam);
        if (x < -30 || x > W + 30) continue;
        var y = sg.y;
        ctx.fillStyle = C.ink;
        ctx.fillRect(x - 2, y - 28, 4, 28);
        ctx.fillStyle = "#a36734";
        ctx.fillRect(x - 1, y - 28, 2, 28);
        panel(x - 18, y - 42, 36, 14, "#ffd23f", C.ink);
        ctx.fillStyle = "#fff2a0";
        ctx.fillRect(x - 17, y - 41, 34, 2);
        ctx.fillStyle = "#d88a12";
        ctx.fillRect(x - 17, y - 31, 34, 2);
        text(sg.text, x, y - 38, "#482306", { align: "center", shadow: null });
      }
    }

    function drawCheckpoints(s, cam) {
      for (var i = 0; i < s.checkpoints.length; i++) {
        var c = s.checkpoints[i];
        var x = Math.round(c.x - cam);
        if (x < -20 || x > W + 20) continue;
        var y = c.y;
        ctx.fillStyle = C.ink;
        ctx.fillRect(x - 2, y - 42, 4, 42);
        ctx.fillStyle = "#8ba6bb";
        ctx.fillRect(x - 1, y - 41, 2, 41);
        ctx.fillStyle = C.ink;
        ctx.fillRect(x - 5, y - 4, 10, 4);
        ctx.fillStyle = "#d3e3f0";
        ctx.fillRect(x - 4, y - 3, 8, 2);
        var oy = y - 46 + Math.round(Math.sin(s.t * 3 + i) * 1.2);
        if (c.active) {
          var pulse = c.flash > 0 ? 2 : 0;
          ctx.fillStyle = "#0c3b7a";
          ctx.fillRect(x - 5 - pulse, oy - 5 - pulse, 10 + pulse * 2, 10 + pulse * 2);
          ctx.fillStyle = C.cyan;
          ctx.fillRect(x - 4 - pulse, oy - 4 - pulse, 8 + pulse * 2, 8 + pulse * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(x - 2, oy - 3, 3, 3);
          if (c.flash > 0) {
            ctx.fillStyle = "#7df0ff";
            ctx.fillRect(x - 12, oy, 5, 2);
            ctx.fillRect(x + 8, oy, 5, 2);
            ctx.fillRect(x - 1, oy - 13, 2, 5);
          }
        } else {
          ctx.fillStyle = C.ink;
          ctx.fillRect(x - 4, oy - 4, 8, 8);
          ctx.fillStyle = "#796b45";
          ctx.fillRect(x - 3, oy - 3, 6, 6);
          ctx.fillStyle = "#c8b373";
          ctx.fillRect(x - 2, oy - 2, 2, 2);
        }
      }
    }

    function drawGoalSign(s, cam) {
      var g = level.goal;
      var x = Math.round(g.x + 22 - cam);
      if (x < -40 || x > W + 40) return;
      var y = g.y;
      var spinning = s.phase === "goal" || s.phase === "results";
      var halfW = spinning ? Math.max(2, Math.abs(Math.cos(s.goalSpin * 8.5)) * 18) : 18;
      ctx.fillStyle = C.ink;
      ctx.fillRect(x - 3, y - 50, 6, 50);
      ctx.fillStyle = "#8fa9bd";
      ctx.fillRect(x - 1, y - 48, 2, 48);
      ctx.fillStyle = C.ink;
      ctx.fillRect(x - 10, y - 5, 20, 5);
      ctx.fillStyle = "#d8e7f2";
      ctx.fillRect(x - 8, y - 4, 16, 2);
      var py = y - 74;
      panel(x - halfW, py, halfW * 2, 28, halfW > 11 ? "#1a69dd" : "#0d3f95", C.ink);
      if (halfW > 11) {
        ctx.fillStyle = "#4b9bff";
        ctx.fillRect(x - halfW + 2, py + 2, halfW * 2 - 4, 3);
        ctx.fillStyle = "#0d3f95";
        ctx.fillRect(x - halfW + 2, py + 23, halfW * 2 - 4, 3);
        text("GOAL", x, py + 10, C.goldHi, { align: "center", outline: C.ink });
      } else {
        ctx.fillStyle = "#58a6ff";
        ctx.fillRect(x - halfW + 1, py + 3, Math.max(1, halfW * 2 - 2), 4);
        ctx.fillStyle = C.gold;
        ctx.fillRect(x - halfW + 1, py + 11, Math.max(1, halfW * 2 - 2), 5);
        ctx.fillStyle = "#58a6ff";
        ctx.fillRect(x - halfW + 1, py + 21, Math.max(1, halfW * 2 - 2), 4);
      }
    }

    function drawSprings(s, cam) {
      for (var i = 0; i < s.springs.length; i++) {
        var sp = s.springs[i];
        var x = Math.round(sp.x - cam);
        if (x < -16 || x > W + 16) continue;
        var frame = 8; // resting pose
        if (sp.timer > 0.2) frame = 9;         // compressed right after impact
        else if (sp.timer > 0.02) frame = 10;  // fully extended
        var sx = (frame % 8) * 24, sy = Math.floor(frame / 8) * 24;
        ctx.drawImage(assets.items, sx, sy, 24, 24, x - 12, sp.y - 24, 24, 24);
      }
    }

    function drawRings(s, cam) {
      var list = s.ringsList;
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (r.taken) continue;
        var x = Math.round(r.x - cam);
        if (x < -16 || x > W + 16) continue;
        var frame = Math.floor(mod(s.t * 11 + r.phase, 8));
        ctx.drawImage(assets.items, frame * 24, 0, 24, 24, x - 12, Math.round(r.y) - 12, 24, 24);
      }
    }

    function drawScatter(s, cam) {
      for (var i = 0; i < s.scatter.length; i++) {
        var r = s.scatter[i];
        var x = Math.round(r.x - cam);
        if (x < -16 || x > W + 16) continue;
        if (r.life - r.age < 1.2 && Math.floor(r.age * 18) % 2 === 0) continue;
        var frame = Math.floor(mod(r.phase, 8));
        ctx.drawImage(assets.items, frame * 24, 0, 24, 24, x - 12, Math.round(r.y) - 12, 24, 24);
      }
    }

    function drawEnemies(s, cam) {
      for (var i = 0; i < s.enemies.length; i++) {
        var e = s.enemies[i];
        var x = Math.round(e.x - cam);
        if (x < -36 || x > W + 36) continue;
        if (!e.alive) {
          if (e.explode >= 0 && e.explode <= 0.3) {
            var ef = Math.min(3, Math.floor(e.explode / 0.075));
            var cy = e.type === "crab" ? e.y - 12 : e.y;
            ctx.drawImage(assets.enemies, (4 + ef) * 32, 0, 32, 32, x - 16, Math.round(cy) - 16, 32, 32);
          }
          continue;
        }
        var frame = Math.floor(s.t * (e.type === "crab" ? 5 : 11) + e.bob) & 1;
        if (e.type === "crab") {
          ctx.drawImage(assets.enemies, frame * 32, 0, 32, 32, x - 16, Math.round(e.y) - 29, 32, 32);
        } else {
          blit(assets.enemies, (2 + frame) * 32, 0, 32, 32, x - 16, Math.round(e.y) - 16, e.dir < 0);
        }
      }
    }

    function drawParticles(s, cam) {
      var list = s.particles;
      for (var i = 0; i < list.length; i++) {
        var q = list[i];
        var x = Math.round(q.x - cam);
        if (x < -8 || x > W + 8) continue;
        var alpha = clamp(q.life / q.max, 0, 1);
        ctx.globalAlpha = q.dust ? alpha * 0.58 : Math.min(1, alpha * 1.5 + 0.1);
        ctx.fillStyle = q.color;
        var sz = Math.max(1, Math.round(q.size));
        ctx.fillRect(x - (sz >> 1), Math.round(q.y) - (sz >> 1), sz, sz);
      }
      ctx.globalAlpha = 1;
    }

    // ----------------------------------------------------------------------
    // Player, HUD and overlays
    // ----------------------------------------------------------------------
    function pad(n, len) {
      var str = String(Math.max(0, Math.floor(n)));
      while (str.length < len) str = "0" + str;
      return str;
    }

    function fmtTime(t) {
      var sec = Math.floor(Math.max(0, t));
      return Math.floor(sec / 60) + ":" + pad(sec % 60, 2);
    }

    function fmtTimePrecise(t) {
      var total = Math.max(0, t);
      var sec = Math.floor(total);
      var cent = Math.floor((total - sec) * 100);
      return Math.floor(sec / 60) + ":" + pad(sec % 60, 2) + "." + pad(cent, 2);
    }

    function drawPlayer(s, cam) {
      var p = s.player;
      var sx = Math.round(p.x - cam);
      if (sx < -48 || sx > W + 48) return;
      if (s.phase === "dead" && s.deadPit) return;
      if (s.phase === "dead" && p.y > H + 48) return;
      if (s.phase === "play" && p.invuln > 0.2 && Math.floor(s.t * 30) % 3 === 0) return;

      var cell = 0;
      var flip = p.facing < 0;
      var ball = false;
      var offY = -30;

      if (s.phase === "dead") {
        cell = 19;
        flip = false;
      } else if (s.phase === "goal" || s.phase === "results") {
        cell = 20 + (Math.floor(s.t * 5) & 1);
        flip = false;
      } else if (p.hurtTimer > 0) {
        cell = 19;
      } else if (p.spinDash) {
        cell = 14 + (Math.floor(s.t * 26) & 3);
        ball = true;
      } else if (p.rolling) {
        cell = 10 + (Math.floor(s.t * 17 + Math.abs(p.vx) * 0.01) & 3);
        ball = true;
      } else if (p.jumping) {
        cell = 10 + (Math.floor(s.t * 17) & 3);
        ball = true;
      } else if (p.crouch) {
        cell = 0;
      } else if (p.skid) {
        cell = 18;
      } else if (!p.grounded || Math.abs(p.vx) > 16) {
        cell = 2 + (Math.floor(Math.abs(p.x) * 0.055) & 7);
      } else {
        cell = Math.floor(s.t * 2.2) & 1;
      }
      if (ball) offY = -25;

      if (p.grounded && s.phase !== "dead") {
        ctx.fillStyle = "rgba(4, 16, 36, 0.26)";
        ctx.beginPath();
        ctx.ellipse(sx, Math.round(p.y) - 1, ball ? 9 : 10, 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      var sx0 = (cell % 8) * 32, sy0 = Math.floor(cell / 8) * 32;
      var wobble = p.spinDash ? Math.round(Math.sin(s.t * 55) * 1.2) : 0;
      blit(assets.player, sx0, sy0, 32, 32, sx - 16 + wobble, p.y + offY, flip, 1);
    }

    function drawHUD(s) {
      ctx.fillStyle = "rgba(4, 13, 30, 0.55)";
      ctx.fillRect(0, 0, W, 27);
      ctx.fillStyle = "rgba(77, 163, 255, 0.35)";
      ctx.fillRect(0, 27, W, 1);

      text("SCORE", 8, 4, C.gold, { shadow: null });
      text(pad(s.score, 6), 8, 15, C.white, { shadow: null });

      text("TIME", 78, 4, C.gold, { shadow: null });
      text(fmtTime(s.playTime), 78, 15, C.white, { shadow: null });

      text("RINGS", 142, 4, C.gold, { shadow: null });
      text(pad(s.ringCount, 2), 142, 15, C.goldHi, { shadow: null });

      text("LIVES", 218, 4, C.gold, { shadow: null });
      text("X" + Math.max(0, s.lives), 218, 15, s.lives <= 1 ? C.red : C.white, { shadow: null });
    }

    function drawBanner(s) {
      if (!s.banner || s.bannerTimer <= 0) return;
      var w = Font.measure(s.banner, 2) + 18;
      panel(160 - w / 2, 58, w, 24, "rgba(5, 14, 32, 0.84)", C.blue);
      text(s.banner, 160, 62, C.goldHi, { align: "center", scale: 2, outline: C.ink });
    }

    function drawIntro(s) {
      var total = 2.15;
      var progress = total - s.introTimer;
      var open = clamp(Math.min(progress / 0.2, s.introTimer / 0.24), 0, 1);
      var w = Math.round(280 * open);
      if (w < 2) return;
      panel(160 - w / 2, 76, w, 48, "rgba(6, 20, 48, 0.9)", C.ink);
      ctx.fillStyle = C.gold;
      ctx.fillRect(160 - w / 2, 76, Math.min(6, w), 48);
      ctx.fillStyle = "#2f8cff";
      ctx.fillRect(160 + w / 2 - 6, 76, 6, 48);
      if (open > 0.78) {
        text("EMERALD COAST", 162, 84, C.goldHi, { align: "center", scale: 2, outline: C.ink });
        text("ZONE 1  -  ACT 1", 162, 106, C.cyan, { align: "center" });
      }
    }

    function drawPause(s) {
      ctx.fillStyle = "rgba(2, 8, 20, 0.64)";
      ctx.fillRect(0, 0, W, H);
      panel(64, 64, 192, 90, "rgba(8, 24, 54, 0.96)", C.blue);
      text("PAUSED", 160, 74, C.goldHi, { align: "center", scale: 2, outline: C.ink });
      ctx.fillStyle = "#2d5f9e";
      ctx.fillRect(82, 93, 156, 1);
      text("P / ESC : RESUME", 160, 102, C.white, { align: "center" });
      text("M : SOUND ON / OFF", 160, 118, C.pale, { align: "center" });
      text("THE STAGE WAITS", 160, 136, C.cyan, { align: "center" });
    }

    function drawGameOver(s) {
      ctx.fillStyle = "rgba(2, 6, 16, 0.72)";
      ctx.fillRect(0, 0, W, H);
      panel(50, 58, 220, 104, "rgba(20, 12, 34, 0.96)", C.red);
      text("GAME OVER", 160, 68, C.red, { align: "center", scale: 2, outline: C.ink });
      ctx.fillStyle = "#7a2b3a";
      ctx.fillRect(66, 88, 188, 1);
      text("SCORE  " + pad(s.score, 6), 160, 96, C.goldHi, { align: "center" });
      if (Math.floor(s.gameoverTimer * 2.2) % 2 === 0) {
        text("ENTER / SPACE : RETRY", 160, 113, C.white, { align: "center" });
      }
      text("ESC : TITLE", 160, 132, C.cyan, { align: "center" });
    }

    function drawResults(s) {
      var r = s.results || { score: 0, time: 0, rings: 0, timeBonus: 0, ringBonus: 0, total: 0 };
      ctx.fillStyle = "rgba(2, 8, 20, 0.74)";
      ctx.fillRect(0, 0, W, H);
      panel(38, 20, 244, 184, "rgba(7, 23, 52, 0.97)", C.gold);
      ctx.fillStyle = C.gold;
      ctx.fillRect(38, 20, 244, 3);
      ctx.fillStyle = "#2f8cff";
      ctx.fillRect(38, 201, 244, 3);

      text("STAGE CLEAR", 160, 29, C.goldHi, { align: "center", scale: 2, outline: C.ink });
      text("TIME " + fmtTimePrecise(r.time) + "   RINGS " + pad(r.rings, 2), 160, 49, C.cyan, { align: "center" });
      ctx.fillStyle = "#2d5f9e";
      ctx.fillRect(54, 60, 212, 1);

      var rows = [
        ["STAGE SCORE", r.score, C.white],
        ["TIME BONUS", r.timeBonus, C.white],
        ["RING BONUS", r.ringBonus, C.white]
      ];
      for (var i = 0; i < rows.length; i++) {
        var y = 68 + i * 13;
        var shown = s.resultsShown > 0.22 + i * 0.28;
        text(rows[i][0], 56, y, C.gold, { shadow: null });
        if (shown) text(pad(rows[i][1], 6), 264, y, rows[i][2], { align: "right", shadow: null });
        else text("------", 264, y, "#537493", { align: "right", shadow: null });
      }
      ctx.fillStyle = "#2d5f9e";
      ctx.fillRect(54, 110, 212, 1);

      var totalShown = s.resultsShown > 0.22 + 3 * 0.28;
      text("TOTAL", 58, 120, C.goldHi, { scale: 2, outline: C.ink });
      if (totalShown) text(pad(r.total, 6), 262, 120, C.goldHi, { align: "right", scale: 2, outline: C.ink });
      else text("------", 262, 120, "#537493", { align: "right", scale: 2, outline: C.ink });

      if (s.resultsShown > 1.35 && Math.floor(s.resultsShown * 2.2) % 2 === 0) {
        text("ENTER / SPACE : PLAY AGAIN", 160, 150, C.white, { align: "center" });
      }
      text("ESC : TITLE", 160, 166, C.cyan, { align: "center" });
    }

    function drawTitle(s) {
      var bob = Math.round(Math.sin(s.t * 2.1) * 2);
      // dark fading plate behind the logo keeps it readable over the sky
      ctx.fillStyle = "rgba(4, 14, 36, 0.2)";
      ctx.fillRect(0, 12, W, 74);

      text("EMERALD", 160, 20 + bob, C.gold, {
        align: "center", scale: 3, outline: C.blueDark, outlineWidth: 2,
        shadow: C.shadow, shadowX: 3, shadowY: 3
      });
      ctx.fillStyle = C.gold;
      ctx.fillRect(52, 57 + bob, 36, 3);
      ctx.fillRect(232, 57 + bob, 36, 3);
      ctx.fillStyle = C.goldHi;
      ctx.fillRect(58, 56 + bob, 24, 1);
      ctx.fillRect(238, 56 + bob, 24, 1);
      text("RUN", 160, 45 + bob, C.white, {
        align: "center", scale: 4, outline: C.blue, outlineWidth: 2,
        shadow: "#071b4d", shadowX: 3, shadowY: 3
      });
      text("16-BIT STAGE  -  ACT 1", 160, 84, C.cyan, { align: "center", outline: C.ink });

      // large idle hero facing the title
      ctx.fillStyle = "rgba(4, 16, 36, 0.24)";
      ctx.beginPath();
      ctx.ellipse(250, 158, 28, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      var heroCell = Math.floor(s.t * 2.2) & 1;
      blit(assets.player, heroCell * 32, 0, 32, 32, 231, 98, true, 2);

      var promptW = 138;
      panel(160 - promptW / 2, 128, promptW, 19, "rgba(4, 13, 31, 0.86)", C.blue);
      if (Math.floor(s.t * 2.2) % 2 === 0) {
        text("PRESS ENTER OR SPACE", 160, 134, C.goldHi, { align: "center", outline: C.ink });
      }

      panel(14, 168, 292, 48, "rgba(4, 14, 34, 0.9)", C.blue);
      ctx.fillStyle = "#2f8cff";
      ctx.fillRect(14, 168, 292, 1);
      text("ARROWS / AD : MOVE    SPACE / Z : JUMP", 160, 173, C.white, { align: "center" });
      text("DOWN : ROLL   DOWN + SPACE : SPIN DASH", 160, 184, C.pale, { align: "center" });
      text("P / ESC : PAUSE      M : SOUND", 160, 195, C.cyan, { align: "center" });
    }

    function renderWorld(s, cam) {
      drawBackdrop(cam, s.t);
      drawLoopBack(s, cam);
      drawTiles(cam);
      drawSigns(s, cam);
      drawFlowers(s, cam);
      drawCheckpoints(s, cam);
      drawGoalSign(s, cam);
      drawSprings(s, cam);
      drawRings(s, cam);
      drawScatter(s, cam);
      drawEnemies(s, cam);
      drawParticles(s, cam);
      if (s.phase !== "title") drawPlayer(s, cam);
    }

    function draw(engine) {
      var s = engine.state;
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.imageSmoothingEnabled = false;
      if (s.phase === "title") {
        renderWorld(s, 0);
        drawTitle(s);
        ctx.restore();
        return;
      }

      var cam = Math.round(s.camera);
      if (s.cameraShake > 0) {
        var shx = Math.round(Math.sin(s.t * 95) * s.cameraShake * 18);
        var shy = Math.round(Math.cos(s.t * 77) * s.cameraShake * 9);
        ctx.save();
        ctx.translate(shx, shy);
        renderWorld(s, cam);
        ctx.restore();
      } else {
        renderWorld(s, cam);
      }
      drawBanner(s);
      drawHUD(s);
      if (s.phase === "play" && s.introTimer > 0) drawIntro(s);
      if (s.phase === "paused") drawPause(s);
      if (s.phase === "gameover") drawGameOver(s);
      if (s.phase === "results") drawResults(s);
      ctx.restore();
    }

    return { draw: draw };
  }

  return { createRenderer: createRenderer, colors: C };
});
