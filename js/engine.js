/* Emerald Run — deterministic 60 Hz game logic. No DOM/canvas access here,
 * so the whole stage can also be simulated in Node for tests.
 */
(function (root, factory) {
  var Core = (typeof module === "object" && module.exports) ? require("./core.js") : root.GameCore;
  var api = factory(Core);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.GameEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (Core) {
  "use strict";

  var T = Core.T;
  var TILE = Core.TILE;
  var VIEW_W = Core.VIEW_W;
  var clamp = Core.clamp;
  var approach = Core.approach;
  var RUN_MAX = 218;
  var JUMP_V = -448;
  var GRAVITY = 1250;
  var SPRING_V = -650;
  var STAND_H = 26;
  var BALL_H = 18;
  var EPS = 1e-6;

  function copyEnemy(e, i) {
    return {
      type: e.type, x: e.x, homeX: e.homeX, y: e.y, baseY: e.baseY || e.y,
      minX: e.minX, maxX: e.maxX, dir: e.dir || -1, alive: true,
      phase: e.phase || 0, explode: -1, bob: i * 0.7
    };
  }

  function createEngine(level, audio) {
    var state = {
      phase: "title",
      t: 0,
      tick: 0,
      camera: 0,
      cameraShake: 0,
      phaseBeforePause: "play",
      introTimer: 0,
      banner: "",
      bannerTimer: 0,
      player: null,
      ringsList: [],
      scatter: [],
      enemies: [],
      checkpoints: [],
      springs: [],
      particles: [],
      ringCount: 0,
      score: 0,
      lives: 3,
      playTime: 0,
      cpIndex: -1,
      respawn: { x: level.start.x, y: level.start.y },
      loop: { active: false, angle: 0, speed: 0, cooldown: 0 },
      deadTimer: 0,
      deadPit: false,
      deathVy: 0,
      goalTimer: 0,
      goalSpin: 0,
      goalTally: 0,
      results: null,
      resultsShown: 0,
      gameoverTimer: 0,
      ticksSinceStart: 0,
      stats: { enemies: 0, rings: 0 }
    };
    var prevDown = false;
    var prevJump = false;
    var ringSfxCool = 0;

    function sound(name, arg) {
      if (audio && typeof audio.sfx === "function") audio.sfx(name, arg);
    }

    function music(name) {
      if (audio && typeof audio.setTrack === "function") audio.setTrack(name);
    }

    function newPlayer() {
      return {
        x: level.start.x, y: level.start.y, vx: 0, vy: 0,
        w: 14, h: STAND_H, grounded: true, facing: 1,
        rolling: false, jumping: false, spinDash: false, crouch: false,
        charge: 0, skid: false, invuln: 0, hurtTimer: 0,
        coyote: 0, jumpBuffer: 0, runPhase: 0, airPhase: 0,
        landTimer: 0, stepDust: 0, prevGrounded: true
      };
    }

    function resetLevelObjects() {
      state.ringsList = level.rings.map(function (r, i) {
        return { x: r.x, y: r.y, taken: false, phase: (i * 0.61) % 8 };
      });
      state.enemies = level.enemies.map(copyEnemy);
      state.checkpoints = level.checkpoints.map(function (c) {
        return { x: c.x, y: c.y, active: false, flash: 0 };
      });
      state.springs = level.springs.map(function (s) {
        return { x: s.x, y: s.y, timer: 0, cool: 0, hits: 0 };
      });
      state.scatter = [];
      state.particles = [];
    }

    function resetRun() {
      resetLevelObjects();
      state.player = newPlayer();
      state.ringCount = 0;
      state.score = 0;
      state.lives = 3;
      state.playTime = 0;
      state.cpIndex = -1;
      state.respawn = { x: level.start.x, y: level.start.y };
      state.loop = { active: false, angle: 0, speed: 0, cooldown: 0 };
      state.deadTimer = 0;
      state.deadPit = false;
      state.deathVy = 0;
      state.goalTimer = 0;
      state.goalSpin = 0;
      state.goalTally = 0;
      state.results = null;
      state.resultsShown = 0;
      state.gameoverTimer = 0;
      state.ticksSinceStart = 0;
      state.stats = { enemies: 0, rings: 0 };
      state.banner = "";
      state.bannerTimer = 0;
      state.cameraShake = 0;
      state.camera = clamp(level.start.x - 112, 0, level.width - VIEW_W);
      state.introTimer = 2.15;
      prevDown = false;
      prevJump = false;
      ringSfxCool = 0;
    }

    function startGame() {
      resetRun();
      state.phase = "play";
      music("play");
      sound("start");
    }

    function toTitle() {
      state.phase = "title";
      state.introTimer = 0;
      state.camera = 0;
      state.banner = "";
      resetLevelObjects();
      state.player = newPlayer();
      state.ringCount = 0;
      state.score = 0;
      state.lives = 3;
      state.results = null;
      if (audio && audio.setPaused) audio.setPaused(false);
      music("title");
    }

    function togglePause() {
      if (state.phase === "play") {
        state.phaseBeforePause = "play";
        state.phase = "paused";
        if (audio && audio.setPaused) audio.setPaused(true);
        sound("pause");
        return true;
      }
      if (state.phase === "paused") {
        state.phase = state.phaseBeforePause || "play";
        if (audio && audio.setPaused) audio.setPaused(false);
        sound("pause");
        return true;
      }
      return false;
    }

    function spark(x, y, color, count, speed, life, grav) {
      for (var i = 0; i < count; i++) {
        var a = Math.random() * Math.PI * 2;
        var s = speed * (0.35 + Math.random() * 0.65);
        state.particles.push({
          x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.25,
          life: life * (0.65 + Math.random() * 0.5), max: life,
          size: Math.random() < 0.35 ? 2 : 1, color: color,
          gravity: grav == null ? 240 : grav, dust: false
        });
      }
    }

    function dust(x, y, dir) {
      state.particles.push({
        x: x + (Math.random() - 0.5) * 5, y: y - 1 - Math.random() * 4,
        vx: -dir * (18 + Math.random() * 38), vy: -8 - Math.random() * 22,
        life: 0.24 + Math.random() * 0.16, max: 0.4,
        size: Math.random() < 0.5 ? 2 : 3, color: "#f4e3c2", gravity: -12, dust: true
      });
    }

    function centerY() {
      return state.player.y - state.player.h / 2;
    }

    function setPhase(phase) {
      state.phase = phase;
    }

    // ----------------------------------------------------------------------
    // Damage, death, respawn and goal
    // ----------------------------------------------------------------------
    function hurtPlayer() {
      var p = state.player;
      if (state.phase !== "play" || p.invuln > 0 || p.hurtTimer > 0) return;
      if (state.ringCount > 0) {
        var n = Math.min(state.ringCount, 24);
        for (var i = 0; i < n; i++) {
          var a = -Math.PI * (0.12 + 0.76 * (i + 0.5) / n);
          var sp = 95 + 80 * Math.sin((i / n) * Math.PI);
          state.scatter.push({
            x: p.x, y: centerY(), vx: Math.cos(a) * sp + p.vx * 0.25,
            vy: Math.sin(a) * sp - 90, age: 0, life: 5, phase: i % 8
          });
        }
        state.ringCount = 0;
        p.invuln = 1.9;
        p.hurtTimer = 0.34;
        p.vx = -p.facing * 155;
        p.vy = -330;
        p.grounded = false;
        p.jumping = false;
        p.rolling = false;
        p.spinDash = false;
        p.crouch = false;
        p.charge = 0;
        state.cameraShake = 0.24;
        sound("hurt");
      } else {
        killPlayer(false);
      }
    }

    function killPlayer(pit) {
      var p = state.player;
      if (state.phase !== "play") return;
      state.phase = "dead";
      state.deadTimer = 0;
      state.deadPit = !!pit;
      state.deathVy = 0;
      state.lives = Math.max(0, state.lives - 1);
      p.vx = 0;
      p.vy = 0;
      p.rolling = false;
      p.spinDash = false;
      p.crouch = false;
      p.jumping = false;
      p.charge = 0;
      state.loop.active = false;
      state.scatter = [];
      music(null);
      sound("die");
    }

    function respawnPlayer() {
      var p = state.player;
      p.x = state.respawn.x;
      p.y = state.respawn.y;
      p.vx = 0; p.vy = 0;
      p.h = STAND_H;
      p.grounded = false;
      p.facing = 1;
      p.rolling = false; p.jumping = false; p.spinDash = false;
      p.crouch = false; p.charge = 0; p.skid = false;
      p.hurtTimer = 0; p.invuln = 1.6;
      p.coyote = 0; p.jumpBuffer = 0; p.runPhase = 0;
      state.ringCount = 0;
      for (var i = 0; i < state.ringsList.length; i++) state.ringsList[i].taken = false;
      state.loop = { active: false, angle: 0, speed: 0, cooldown: 0 };
      state.scatter = [];
      state.particles = [];
      state.deadTimer = 0;
      state.phase = "play";
      state.camera = clamp(p.x - 112, 0, level.width - VIEW_W);
      state.banner = "GO!";
      state.bannerTimer = 0.8;
      music("play");
      sound("checkpoint");
    }

    function beginGoal() {
      var p = state.player;
      state.phase = "goal";
      state.goalTimer = 0;
      state.goalSpin = 0;
      state.goalTally = 0;
      state.loop.active = false;
      p.vx = 0; p.vy = 0;
      p.grounded = true;
      p.rolling = false; p.jumping = false; p.spinDash = false; p.crouch = false;
      p.facing = 1;
      var timeBonus = Math.max(0, 5000 - Math.floor(state.playTime) * 20);
      var ringBonus = state.ringCount * 100;
      state.results = {
        score: state.score,
        time: state.playTime,
        rings: state.ringCount,
        enemies: state.stats.enemies,
        timeBonus: timeBonus,
        ringBonus: ringBonus,
        total: state.score + timeBonus + ringBonus
      };
      music(null);
      sound("goal");
    }

    // ----------------------------------------------------------------------
    // Player movement
    // ----------------------------------------------------------------------
    function startLoop() {
      var p = state.player;
      var lp = state.loop;
      var L = level.loop;
      lp.active = true;
      lp.angle = 0;
      lp.speed = clamp(Math.abs(p.vx), 205, 380);
      p.vx = lp.speed;
      p.vy = 0;
      p.h = BALL_H;
      p.rolling = true;
      p.jumping = false;
      p.crouch = false;
      p.spinDash = false;
      p.charge = 0;
      p.grounded = true;
      p.facing = 1;
      p.x = L.x;
      p.y = L.centerY + L.pathRadius + BALL_H / 2;
      sound("loop");
    }

    function updateLoop(dt) {
      var p = state.player;
      var lp = state.loop;
      var L = level.loop;
      lp.angle += (lp.speed / L.pathRadius) * dt;
      lp.speed = clamp(lp.speed - Math.sin(lp.angle) * 1.35, 175, 410);
      p.x = L.x + Math.sin(lp.angle) * L.pathRadius;
      p.y = L.centerY + Math.cos(lp.angle) * L.pathRadius + BALL_H / 2;
      p.h = BALL_H;
      p.rolling = true;
      p.grounded = true;
      p.jumping = false;
      p.vy = 0;
      p.facing = Math.cos(lp.angle) >= 0 ? 1 : -1;
      if (lp.angle >= Math.PI * 2) {
        lp.active = false;
        p.x = L.x;
        p.y = L.groundY;
        p.vx = lp.speed;
        p.facing = 1;
        lp.cooldown = 0.45;
        dust(p.x - 8, p.y, 1);
        dust(p.x - 4, p.y, 1);
      }
    }

    function launchSpinDash() {
      var p = state.player;
      p.spinDash = false;
      p.crouch = false;
      p.rolling = true;
      p.vx = p.facing * (188 + p.charge * 248);
      p.charge = 0;
      p.grounded = true;
      state.cameraShake = Math.max(state.cameraShake, 0.13);
      sound("release");
      for (var i = 0; i < 8; i++) dust(p.x - p.facing * (4 + i * 2), p.y, p.facing);
      spark(p.x, p.y - 8, "#fff1a8", 5, 80, 0.3, 40);
    }

    function updatePlayer(input, dt) {
      var p = state.player;
      var L = level.loop;
      var downEdge = !!input.down && !prevDown;
      var jumpEdge = !!input.jumpPressed;
      var move = (input.right ? 1 : 0) - (input.left ? 1 : 0);

      p.invuln = Math.max(0, p.invuln - dt);
      p.hurtTimer = Math.max(0, p.hurtTimer - dt);
      p.landTimer = Math.max(0, p.landTimer - dt);
      state.loop.cooldown = Math.max(0, state.loop.cooldown - dt);

      if (state.loop.active) {
        updateLoop(dt);
        return;
      }

      if (p.hurtTimer <= 0) {
        if (p.grounded) p.coyote = 0.09;
        else p.coyote = Math.max(0, p.coyote - dt);

        // --- crouch, roll and spin dash -----------------------------------
        if (p.spinDash) {
          p.vx = approach(p.vx, 0, 2200 * dt);
          if (input.down) {
            p.charge = Math.min(1, p.charge + dt * 0.5 + (jumpEdge ? 0.2 : 0));
            if (jumpEdge) {
              sound("spin", Math.round(p.charge * 3));
              spark(p.x - p.facing * 8, p.y - 4, "#f4e3c2", 5, 72, 0.26, 120);
            }
            if (Math.floor(state.t * 30) !== Math.floor((state.t - dt) * 30)) {
              dust(p.x - p.facing * 9, p.y, p.facing);
            }
          } else {
            launchSpinDash();
          }
          jumpEdge = false;
        } else {
          if (p.grounded && !p.rolling) {
            if (input.down) {
              if (Math.abs(p.vx) > 58) {
                if (downEdge) {
                  p.rolling = true;
                  p.crouch = false;
                  sound("spin", 0);
                }
              } else {
                p.crouch = true;
              }
            } else {
              p.crouch = false;
            }
          }
          if (!input.down && p.crouch) p.crouch = false;

          if (p.crouch && jumpEdge && p.grounded) {
            p.spinDash = true;
            p.crouch = false;
            p.rolling = false;
            p.charge = 0.28;
            p.vx = 0;
            sound("spin", 1);
            spark(p.x - p.facing * 8, p.y - 4, "#f4e3c2", 6, 78, 0.3, 120);
            jumpEdge = false;
          }
        }

        // --- jump buffering and jump --------------------------------------
        if (jumpEdge && !p.spinDash) p.jumpBuffer = 0.12;
        else p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);

        var crouched = p.crouch && input.down && Math.abs(p.vx) < 58;
        if (p.jumpBuffer > 0 && (p.grounded || p.coyote > 0) && !p.spinDash && !crouched) {
          p.vy = JUMP_V;
          p.grounded = false;
          p.jumping = true;
          p.rolling = false;
          p.crouch = false;
          p.skid = false;
          p.coyote = 0;
          p.jumpBuffer = 0;
          p.h = BALL_H;
          p.airPhase = 0;
          sound("jump");
          dust(p.x, p.y, p.facing);
        }

        // --- horizontal control -------------------------------------------
        if (p.rolling) {
          p.vx = approach(p.vx, 0, (p.grounded ? 235 : 22) * dt);
          p.skid = false;
        } else if (p.crouch || p.spinDash) {
          p.vx = approach(p.vx, 0, 1900 * dt);
          p.skid = false;
        } else if (p.hurtTimer <= 0) {
          p.skid = false;
          if (move !== 0) {
            if (move !== p.facing && Math.abs(p.vx) > 88 && p.grounded) {
              p.skid = true;
              p.vx = approach(p.vx, 0, 1700 * dt);
              if (Math.floor(state.t * 36) !== Math.floor((state.t - dt) * 36)) {
                dust(p.x + p.facing * 5, p.y, p.facing);
              }
            } else {
              p.facing = move;
              var accel = p.grounded ? 1000 : 560;
              if (p.vx * move < 0) accel += p.grounded ? 650 : 160;
              p.vx = approach(p.vx, move * RUN_MAX, accel * dt);
            }
          } else {
            p.vx = approach(p.vx, 0, (p.grounded ? 1280 : 28) * dt);
          }
        }
      } else {
        p.jumpBuffer = 0;
        p.coyote = 0;
        p.skid = false;
      }

      // --- gravity ---------------------------------------------------------
      if (!p.grounded) {
        var g = GRAVITY;
        if (p.vy < 0 && p.jumping && !input.jump) g *= 2.25;
        p.vy = Math.min(p.vy + g * dt, 585);
      } else {
        p.vy = 0;
      }

      // --- tile collision ---------------------------------------------------
      p.h = (p.rolling || p.crouch || p.spinDash || p.jumping) ? BALL_H : STAND_H;
      var body = { x: p.x, y: p.y, w: p.w, h: p.h };
      var wasGrounded = p.grounded;
      var beforeX = p.x;
      var dx = p.vx * dt;
      if (p.grounded && dx !== 0 && !p.spinDash) Core.tryStepUp(body, level, dx);
      var dy = p.grounded ? 1.6 : p.vy * dt;
      var res = Core.moveBody(body, level, dx, dy);
      p.x = clamp(body.x, 9, level.width - 9);
      p.y = body.y;

      if (res.hitX) {
        p.vx = 0;
        p.skid = false;
      }
      if (res.hitCeiling && p.vy < 0) p.vy = 0;

      if (res.landed) {
        if (!wasGrounded && p.vy > 170) {
          dust(p.x - 5, p.y, -1);
          dust(p.x + 5, p.y, 1);
          if (p.vy > 360) dust(p.x, p.y, p.facing);
        }
        p.grounded = true;
        p.vy = 0;
        p.jumping = false;
        p.coyote = 0.09;
        p.airPhase = 0;
        if (p.rolling) {
          p.h = BALL_H;
          if (Math.abs(p.vx) < 46 && !input.down) {
            p.rolling = false;
            p.h = STAND_H;
          }
        } else if (!p.crouch && !p.spinDash) {
          p.h = STAND_H;
        }
        if (input.down && downEdge && !p.rolling && !p.crouch && !p.spinDash && Math.abs(p.vx) > 58) {
          p.rolling = true;
          p.h = BALL_H;
        }
        if (input.down && Math.abs(p.vx) < 58 && !p.rolling) p.crouch = true;
      } else {
        if (p.grounded) {
          p.coyote = 0.09;
          p.grounded = false;
        }
      }

      // --- loop entry -------------------------------------------------------
      if (p.grounded && !state.loop.active && state.loop.cooldown <= 0 &&
          beforeX < L.x && p.x >= L.x && p.vx >= 165) {
        startLoop();
        return;
      }

      if (res.hazard) {
        hurtPlayer();
        return;
      }
      if (p.y > level.height + 36) {
        killPlayer(true);
      }
    }

    // ----------------------------------------------------------------------
    // World objects
    // ----------------------------------------------------------------------
    function collectRings() {
      var p = state.player;
      var cx = p.x, cy = p.y - p.h / 2;
      var list = state.ringsList;
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (r.taken) continue;
        var dx = r.x - cx, dy = r.y - cy;
        if (dx * dx + dy * dy <= 17 * 17) {
          r.taken = true;
          state.ringCount++;
          state.stats.rings++;
          state.score += 10;
          spark(r.x, r.y, "#fff3a6", 4, 52, 0.24, 0);
          if (ringSfxCool <= 0) {
            sound("ring");
            ringSfxCool = 0.03;
          }
        }
      }
    }

    function updateScatter(dt) {
      var p = state.player;
      var cx = p.x, cy = p.y - p.h / 2;
      var list = state.scatter;
      for (var i = list.length - 1; i >= 0; i--) {
        var s = list[i];
        s.age += dt;
        s.phase = (s.phase + dt * 15) % 8;
        s.vy = Math.min(s.vy + 720 * dt, 520);
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        var col = Math.floor(s.x / TILE);
        var row = Math.floor((s.y + 7) / TILE);
        if (s.vy > 0 && Core.solidAt(level, col, row)) {
          s.y = row * TILE - 7;
          s.vy = -s.vy * 0.52;
          s.vx *= 0.72;
          if (Math.abs(s.vy) < 48) s.vy = 0;
        }
        if (s.x < 9) { s.x = 9; s.vx = Math.abs(s.vx) * 0.5; }
        if (s.x > level.width - 9) { s.x = level.width - 9; s.vx = -Math.abs(s.vx) * 0.5; }
        var dx = s.x - cx, dy = s.y - cy;
        if (s.age > 0.62 && state.phase === "play" && dx * dx + dy * dy <= 16 * 16) {
          list.splice(i, 1);
          state.ringCount++;
          state.stats.rings++;
          state.score += 10;
          spark(s.x, s.y, "#fff3a6", 4, 52, 0.24, 0);
          if (ringSfxCool <= 0) { sound("ring"); ringSfxCool = 0.03; }
          continue;
        }
        if (s.age >= s.life) list.splice(i, 1);
      }
    }

    function updateSprings(dt) {
      var p = state.player;
      var list = state.springs;
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        s.timer = Math.max(0, s.timer - dt);
        s.cool = Math.max(0, s.cool - dt);
        if (s.cool > 0 || p.hurtTimer > 0 || state.loop.active) continue;
        if (Math.abs(p.x - s.x) < 15 && p.y >= s.y - 23 && p.y <= s.y + 8 && p.vy >= 0) {
          p.y = s.y - 21;
          p.vy = SPRING_V;
          p.grounded = false;
          p.jumping = true;
          p.rolling = false;
          p.crouch = false;
          p.spinDash = false;
          p.h = BALL_H;
          p.coyote = 0;
          p.jumpBuffer = 0;
          p.skid = false;
          s.timer = 0.3;
          s.cool = 0.24;
          s.hits++;
          state.score += 10;
          sound("spring");
          dust(s.x - 8, s.y, -1);
          dust(s.x + 8, s.y, 1);
        }
      }
    }

    function updateCheckpoints() {
      var p = state.player;
      for (var i = state.cpIndex + 1; i < state.checkpoints.length; i++) {
        var c = state.checkpoints[i];
        if (i !== state.cpIndex + 1) break;
        if (!c.active && p.x >= c.x && p.y > c.y - 110 && p.y <= c.y + 18) {
          c.active = true;
          c.flash = 0.7;
          state.cpIndex = i;
          state.respawn = { x: c.x, y: c.y };
          state.score += 50;
          state.banner = "CHECKPOINT";
          state.bannerTimer = 1.5;
          sound("checkpoint");
          spark(c.x, c.y - 42, "#7df0ff", 8, 70, 0.45, 80);
          break;
        }
      }
      for (var j = 0; j < state.checkpoints.length; j++) {
        state.checkpoints[j].flash = Math.max(0, state.checkpoints[j].flash - 1 / 60);
      }
    }

    function killEnemy(e, stomp, input) {
      var p = state.player;
      e.alive = false;
      e.explode = 0;
      state.score += 100;
      state.stats.enemies++;
      spark(e.x, e.y - 9, "#ffd23f", 10, 125, 0.4, 260);
      spark(e.x, e.y - 9, "#ffffff", 4, 80, 0.26, 0);
      sound("pop");
      if (stomp) {
        p.vy = input.jump ? -355 : -255;
        p.grounded = false;
        p.jumping = false;
        p.coyote = 0;
        p.h = BALL_H;
        p.y -= 1;
      }
    }

    function updateEnemies(dt, input) {
      var p = state.player;
      var list = state.enemies;
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (!e.alive) {
          if (e.explode >= 0) {
            e.explode += dt;
            if (e.explode > 0.3) e.explode = -1;
          }
          continue;
        }
        if (e.type === "crab") {
          e.x += e.dir * 35 * dt;
          if (e.x <= e.minX) { e.x = e.minX; e.dir = 1; }
          else if (e.x >= e.maxX) { e.x = e.maxX; e.dir = -1; }
          e.y = e.baseY;
        } else {
          e.x += e.dir * 48 * dt;
          if (e.x <= e.minX) { e.x = e.minX; e.dir = 1; }
          else if (e.x >= e.maxX) { e.x = e.maxX; e.dir = -1; }
          e.y = e.baseY + Math.sin(state.t * 3.1 + e.phase + e.bob) * 14;
        }
        if (state.phase !== "play" || state.loop.active || p.invuln > 0 || p.hurtTimer > 0) continue;

        var ex, ey, ew, eh;
        if (e.type === "crab") {
          ex = e.x - 12; ey = e.y - 25; ew = 24; eh = 23;
        } else {
          ex = e.x - 12; ey = e.y - 11; ew = 24; eh = 20;
        }
        if (Core.aabb(p.x - p.w / 2, p.y - p.h, p.w, p.h, ex, ey, ew, eh)) {
          var stomp = p.rolling || p.spinDash || (!p.grounded && p.vy > 40);
          if (stomp) {
            killEnemy(e, true, input);
          } else {
            hurtPlayer();
            if (state.phase !== "play") break;
          }
        }
      }
    }

    function updateParticles(dt) {
      var list = state.particles;
      for (var i = list.length - 1; i >= 0; i--) {
        var q = list[i];
        q.life -= dt;
        if (q.life <= 0) { list.splice(i, 1); continue; }
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.vy += q.gravity * dt;
        if (q.dust) q.size = Math.min(4, q.size + dt * 5);
      }
    }

    function updateCamera(dt) {
      var p = state.player;
      var target;
      if (state.phase === "title") {
        target = 0;
      } else if (state.loop.active) {
        target = level.loop.x - 160;
      } else {
        var look = clamp(p.vx * 0.22, -42, 56);
        target = p.x - 118 + look;
      }
      target = clamp(target, 0, level.width - VIEW_W);
      var k = 1 - Math.exp(-(state.loop.active ? 9 : 6.5) * dt);
      state.camera += (target - state.camera) * k;
      state.camera = clamp(state.camera, 0, level.width - VIEW_W);
      state.cameraShake = Math.max(0, state.cameraShake - dt);
    }

    // ----------------------------------------------------------------------
    // Main update
    // ----------------------------------------------------------------------
    function update(input, dt) {
      input = input || {};
      if (state.phase === "paused") return;
      state.t += dt;
      state.tick++;
      ringSfxCool = Math.max(0, ringSfxCool - dt);
      state.bannerTimer = Math.max(0, state.bannerTimer - dt);
      if (state.bannerTimer <= 0 && state.banner !== "GO!") state.banner = "";

      if (state.phase === "title") {
        state.camera = 0;
        prevDown = !!input.down;
        prevJump = !!input.jump;
        return;
      }

      if (state.phase === "results") {
        state.resultsShown += dt;
        updateParticles(dt);
        return;
      }

      if (state.phase === "gameover") {
        state.gameoverTimer += dt;
        updateParticles(dt);
        prevDown = !!input.down;
        prevJump = !!input.jump;
        return;
      }

      if (state.phase === "dead") {
        state.deadTimer += dt;
        if (!state.deadPit && state.deadTimer > 0.26) {
          state.deathVy = Math.min(state.deathVy + 1050 * dt, 520);
          state.player.y += state.deathVy * dt;
        }
        updateParticles(dt);
        if (state.deadTimer >= 1.55) {
          if (state.lives > 0) {
            respawnPlayer();
          } else {
            state.phase = "gameover";
            state.gameoverTimer = 0;
            music(null);
            sound("gameover");
          }
        }
        return;
      }

      if (state.phase === "goal") {
        state.goalTimer += dt;
        state.goalSpin += dt;
        updateParticles(dt);
        updateCamera(dt);
        if (state.goalTimer > 0.8 && state.goalTimer < 2.45) {
          var tallyStep = Math.floor((state.goalTimer - 0.8) / 0.095);
          if (tallyStep + 1 > state.goalTally) {
            state.goalTally = tallyStep + 1;
            sound("tally");
          }
        }
        if (state.goalTimer >= 2.85) {
          state.phase = "results";
          state.resultsShown = 0;
          music("results");
        }
        return;
      }

      // phase === "play"
      if (state.introTimer > 0) {
        state.introTimer = Math.max(0, state.introTimer - dt);
        updateParticles(dt);
        updateCamera(dt);
        prevDown = !!input.down;
        prevJump = !!input.jump;
        return;
      }
      state.playTime += dt;
      state.ticksSinceStart++;

      updatePlayer(input, dt);
      if (state.phase !== "play") {
        updateParticles(dt);
        prevDown = !!input.down;
        prevJump = !!input.jump;
        return;
      }

      collectRings();
      updateScatter(dt);
      updateSprings(dt);
      updateCheckpoints();
      updateEnemies(dt, input);
      updateParticles(dt);
      updateCamera(dt);
      prevDown = !!input.down;
      prevJump = !!input.jump;

      if (state.phase === "play" && state.player.x >= level.goal.x - 2) {
        beginGoal();
      }
    }

    resetLevelObjects();
    state.player = newPlayer();

    return {
      state: state,
      update: update,
      startGame: startGame,
      restart: startGame,
      toTitle: toTitle,
      togglePause: togglePause
    };
  }

  return { createEngine: createEngine, RUN_MAX: RUN_MAX, JUMP_V: JUMP_V };
});
