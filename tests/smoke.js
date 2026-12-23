/* Browser-free smoke test: engine rules plus the real boot/render code on a
 * mocked DOM and 2D canvas. Run with: node tests/smoke.js
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const Core = require(path.join(ROOT, "js/core.js"));
const Font = require(path.join(ROOT, "js/font.js"));
const Level = require(path.join(ROOT, "js/level.js"));
const Engine = require(path.join(ROOT, "js/engine.js"));
const Render = require(path.join(ROOT, "js/render.js"));

const IDLE = { left: false, right: false, down: false, jump: false, jumpPressed: false };
const clamp = Core.clamp;

function makeEngine() {
  const log = [];
  const tracks = [];
  const audio = {
    sfx: (n, a) => log.push({ n, a }),
    setTrack: (n) => tracks.push(n),
    setPaused: () => {}
  };
  const engine = Engine.createEngine(Level, audio);
  const s = engine.state;
  engine.startGame();
  s.introTimer = 0;
  return { engine, s, log, tracks };
}

function step(engine, input, frames) {
  for (let i = 0; i < frames; i++) engine.update({ ...IDLE, ...(input || {}) }, 1 / 60);
}

function engineTests() {
  // title -> play
  {
    const { engine, s } = makeEngine();
    assert.strictEqual(s.phase, "play");
    assert.strictEqual(s.lives, 3);
    assert.ok(s.ringsList.length > 50 && s.enemies.length >= 14);
  }

  // variable jump, landing
  {
    const { engine, s } = makeEngine();
    engine.update({ ...IDLE, jump: true, jumpPressed: true }, 1 / 60);
    let minY = s.player.y;
    for (let i = 0; i < 70; i++) {
      engine.update({ ...IDLE, jump: true }, 1 / 60);
      minY = Math.min(minY, s.player.y);
    }
    const apex = 160 - minY;
    assert.ok(apex > 68 && apex < 86, "jump apex out of range: " + apex);
    assert.strictEqual(s.player.grounded, true);
    assert.ok(Math.abs(s.player.y - 160) < 0.01);
  }

  // short-hop cut, sprint speed
  {
    const { engine, s } = makeEngine();
    engine.update({ ...IDLE, jump: true, jumpPressed: true }, 1 / 60);
    let minY = s.player.y;
    for (let i = 0; i < 40; i++) {
      engine.update(IDLE, 1 / 60);
      minY = Math.min(minY, s.player.y);
    }
    assert.ok(160 - minY < 45, "short hop should be lower than a held jump");
    const startX = s.player.x;
    step(engine, { right: true }, 90);
    assert.ok(s.player.x - startX > 180, "running should cover ground");
    assert.ok(Math.abs(s.player.vx) <= Engine.RUN_MAX + 1);
  }

  // spin dash: crouch, charge, release
  {
    const { engine, s, log } = makeEngine();
    step(engine, { down: true }, 4);
    engine.update({ ...IDLE, down: true, jump: true, jumpPressed: true }, 1 / 60);
    step(engine, { down: true, jump: true }, 22);
    assert.strictEqual(s.player.spinDash, true);
    assert.ok(s.player.charge > 0.35);
    step(engine, { right: true }, 6);
    assert.strictEqual(s.player.spinDash, false);
    assert.strictEqual(s.player.rolling, true);
    assert.ok(s.player.vx > Engine.RUN_MAX);
    assert.ok(log.some((e) => e.n === "spin") && log.some((e) => e.n === "release"));
  }

  // loop-de-loop triggers, runs a full circle and exits on the ground
  {
    const { engine, s } = makeEngine();
    s.player.x = Level.loop.x - 20;
    s.player.y = 160;
    s.player.vx = 240;
    s.player.grounded = true;
    let entered = false, completed = false;
    for (let i = 0; i < 180; i++) {
      engine.update({ ...IDLE, right: true }, 1 / 60);
      if (s.loop.active) entered = true;
      if (entered && !s.loop.active) { completed = true; break; }
    }
    assert.ok(entered && completed, "loop should start and finish");
    assert.ok(s.player.x >= Level.loop.x - 1, "player should exit to the right");
    assert.ok(Math.abs(s.player.y - 160) < 2, "player should exit on the ground");
    assert.strictEqual(s.phase, "play");
  }

  // spring launch
  {
    const { engine, s, log } = makeEngine();
    const spring = Level.springs[0];
    s.player.x = spring.x;
    s.player.y = 160;
    s.player.grounded = true;
    let minY = 160;
    for (let i = 0; i < 70; i++) {
      engine.update(IDLE, 1 / 60);
      minY = Math.min(minY, s.player.y);
    }
    assert.ok(160 - minY > 82, "spring should launch higher than a jump: " + (160 - minY));
    assert.ok(log.some((e) => e.n === "spring"));
  }

  // ring pickup
  {
    const { engine, s } = makeEngine();
    const ring = s.ringsList.find((r) => !r.taken);
    s.player.x = ring.x;
    s.player.y = ring.y + 13;
    engine.update(IDLE, 1 / 60);
    assert.strictEqual(ring.taken, true);
    assert.strictEqual(s.ringCount, 1);
    assert.strictEqual(s.score, 10);
  }

  // stomp destroys an enemy and bounces
  {
    const { engine, s } = makeEngine();
    const e = s.enemies[0];
    s.player.x = e.x;
    s.player.y = e.y - 29;
    s.player.vy = 130;
    s.player.grounded = false;
    s.player.jumping = true;
    s.player.h = 18;
    const score0 = s.score;
    step(engine, IDLE, 2);
    assert.strictEqual(e.alive, false);
    assert.ok(s.score >= score0 + 100);
    assert.ok(s.player.vy < 0);
    assert.strictEqual(s.phase, "play");
  }

  // side hit with rings scatters them instead of killing
  {
    const { engine, s } = makeEngine();
    s.ringCount = 7;
    const e = s.enemies.find((en) => en.type === "crab");
    s.player.x = e.x - 10;
    s.player.y = e.y;
    s.player.grounded = true;
    s.player.h = 26;
    engine.update(IDLE, 1 / 60);
    assert.strictEqual(s.ringCount, 0);
    assert.strictEqual(s.scatter.length, 7);
    assert.ok(s.player.invuln > 1);
    assert.strictEqual(s.phase, "play");
  }

  // pit death, life loss, respawn at start
  {
    const { engine, s } = makeEngine();
    s.ringsList[0].taken = true;
    s.player.x = 87 * 16 + 8;
    s.player.y = Level.height + 40;
    s.player.grounded = false;
    engine.update(IDLE, 1 / 60);
    assert.strictEqual(s.phase, "dead");
    assert.strictEqual(s.lives, 2);
    step(engine, IDLE, 100);
    assert.strictEqual(s.phase, "play");
    assert.strictEqual(s.player.x, Level.start.x);
    assert.ok(s.player.invuln > 0);
    assert.strictEqual(s.ringsList[0].taken, false, "rings return after respawn");
  }

  // checkpoint becomes the new respawn point
  {
    const { engine, s } = makeEngine();
    const cp = s.checkpoints[0];
    s.player.x = cp.x;
    s.player.y = cp.y;
    s.player.grounded = true;
    engine.update(IDLE, 1 / 60);
    assert.strictEqual(s.cpIndex, 0);
    assert.strictEqual(s.respawn.x, cp.x);
    assert.strictEqual(s.checkpoints[0].active, true);
  }

  // goal -> goal animation -> results with bonuses
  {
    const { engine, s, log, tracks } = makeEngine();
    s.score = 1230;
    s.ringCount = 9;
    s.player.x = Level.goal.x - 30;
    s.player.y = 160;
    s.player.grounded = true;
    step(engine, { right: true }, 25);
    assert.strictEqual(s.phase, "goal");
    assert.ok(s.results);
    assert.strictEqual(s.results.total, s.results.score + s.results.timeBonus + s.results.ringBonus);
    assert.strictEqual(s.results.ringBonus, s.results.rings * 100);
    step(engine, IDLE, 180);
    assert.strictEqual(s.phase, "results");
    assert.ok(log.some((e) => e.n === "goal"));
    assert.ok(tracks.includes("results"));
  }

  // the whole stage is completable by a simple look-ahead bot
  {
    const { engine, s, log } = makeEngine();
    const pits = [];
    const spikeXs = [];
    let pitStart = null;
    for (let c = 0; c < Level.cols; c++) {
      let solid = false;
      for (let r = 0; r < Level.rows; r++) {
        const tile = Level.grid[r][c];
        if (Core.isSolid(tile)) solid = true;
        if (tile === Core.T.SPIKES) spikeXs.push(c * Core.TILE);
      }
      if (!solid && pitStart === null) pitStart = c * Core.TILE;
      if (solid && pitStart !== null) { pits.push([pitStart, c * Core.TILE]); pitStart = null; }
    }
    let hold = 0, cool = 0, deaths = 0, sawLoop = false, prevPhase = s.phase;
    let phase = "play";
    for (let f = 0; f < 60 * 100 && phase !== "results"; f++) {
      const p = s.player;
      let want = false;
      if (s.phase === "play" && p.grounded) {
        for (const [a] of pits) if (p.x > a - 30 && p.x < a + 2) want = true;
        for (const sx of spikeXs) if (sx - p.x > 0 && sx - p.x < 30) want = true;
        for (const e of s.enemies) {
          if (!e.alive) continue;
          const d = e.x - p.x;
          if (d > 4 && d < 78 && Math.abs((e.y - 10) - (p.y - 14)) < 46) want = true;
        }
        const col = Math.floor((p.x + p.facing * 12) / Core.TILE);
        if (Core.solidAt(Level, col, Math.floor((p.y - 3) / Core.TILE) - 1)) want = true;
      }
      let pressed = false;
      if (want && cool <= 0 && p.grounded) { hold = 0.36; cool = 0.55; pressed = true; }
      const jump = hold > 0;
      hold = Math.max(0, hold - 1 / 60);
      cool = Math.max(0, cool - 1 / 60);
      engine.update({ left: false, right: true, down: false, jump, jumpPressed: pressed }, 1 / 60);
      if (s.loop.active) sawLoop = true;
      if (s.phase === "dead" && prevPhase !== "dead") deaths++;
      prevPhase = s.phase;
      phase = s.phase;
    }
    assert.strictEqual(s.phase, "results", "bot should finish the stage");
    assert.strictEqual(deaths, 0, "bot should not die");
    assert.ok(sawLoop, "bot should use the loop");
    assert.strictEqual(s.cpIndex, s.checkpoints.length - 1, "all checkpoints reached");
    assert.ok(log.some((e) => e.n === "spring"), "bot should hit the spring");
    assert.ok(s.results.total > 5000);
  }

  console.log("engine tests: ok");
}

// ---------------------------------------------------------------------------
// Mock DOM + canvas, then execute the real game.js boot code
// ---------------------------------------------------------------------------
function domTests() {
  const imageSizes = {
    "player.png": [256, 96], "enemies.png": [256, 64], "items.png": [192, 48],
    "tiles.png": [128, 16], "bg_sky.png": [320, 224], "bg_far.png": [640, 96],
    "bg_mid.png": [640, 224], "bg_clouds.png": [128, 24]
  };
  const drawStats = { images: 0, rects: 0 };

  function makeContext(tag) {
    return {
      fillStyle: "#000", strokeStyle: "#000", lineWidth: 1, globalAlpha: 1,
      imageSmoothingEnabled: true,
      save() {}, restore() {}, translate() {}, scale() {},
      beginPath() {}, ellipse() {}, arc() {}, fill() {}, stroke() {}, clearRect() {},
      fillRect(x, y, w, h) {
        [x, y, w, h].forEach((v) => assert.ok(Number.isFinite(v), tag + " fillRect NaN"));
        drawStats.rects++;
      },
      drawImage(img, ...args) {
        assert.ok(img, tag + " drawImage null");
        assert.ok(Number.isFinite(args[args.length - 1]), tag + " drawImage NaN");
        drawStats.images++;
        if (args.length >= 8) {
          const [sx, sy, sw, sh, dx, dy, dw, dh] = args;
          assert.ok(sx >= 0 && sy >= 0 && sx + sw <= img.width && sy + sh <= img.height,
            tag + " source rect outside sheet: " + [sx, sy, sw, sh, img.width, img.height]);
          assert.ok([sx, sy, sw, sh, dx, dy, dw, dh].every(Number.isFinite));
        }
      }
    };
  }

  function makeCanvas(id) {
    const c = makeContext(id || "mock");
    return {
      id: id || "mock", width: 320, height: 224, style: {}, tabIndex: 0,
      getContext() { return c; }, addEventListener() {}, focus() {}, focusCalls: 0
    };
  }

  const listeners = { window: {}, document: {} };
  function addTo(bucket, type, fn) { (listeners[bucket][type] = listeners[bucket][type] || []).push(fn); }
  function fire(bucket, type, event) {
    (listeners[bucket][type] || []).forEach((fn) => fn(event));
  }

  const elements = {
    game: makeCanvas("game"),
    fallback: { hidden: true, textContent: "" },
    cabinet: { requestFullscreen() { return Promise.resolve(); } },
    "btn-sound": { textContent: "", attrs: {}, addEventListener() {}, setAttribute(k, v) { this.attrs[k] = v; } },
    "btn-full": { addEventListener() {} }
  };

  let rafQueue = [];
  const fakeWindow = {
    addEventListener(type, fn) { addTo("window", type, fn); },
    requestAnimationFrame(fn) { rafQueue.push(fn); return rafQueue.length; },
    console
  };
  const fakeDocument = {
    hidden: false, fullscreenElement: null,
    getElementById(id) { return elements[id] || null; },
    createElement() { return makeCanvas("offscreen"); },
    addEventListener(type, fn) { addTo("document", type, fn); }
  };

  global.window = fakeWindow;
  global.document = fakeDocument;
  global.requestAnimationFrame = fakeWindow.requestAnimationFrame;
  global.Image = class {
    set src(value) {
      this._src = value;
      const dims = imageSizes[path.basename(value)];
      this.width = dims ? dims[0] : 0;
      this.height = dims ? dims[1] : 0;
      queueMicrotask(() => this.onload && this.onload());
    }
    get src() { return this._src; }
  };
  fakeWindow.GameCore = Core;
  fakeWindow.GameFont = Font;
  fakeWindow.GameLevel = Level;
  fakeWindow.GameEngine = Engine;
  fakeWindow.GameRender = Render;
  require(path.join(ROOT, "js/audio.js"));
  assert.ok(fakeWindow.ChiptuneAudio, "audio constructor exported");

  const code = fs.readFileSync(path.join(ROOT, "js/game.js"), "utf8");
  vm.runInThisContext(code, { filename: "js/game.js" });

  return Promise.resolve()
    .then(() => new Promise((r) => setImmediate(r)))
    .then(() => new Promise((r) => setImmediate(r)))
    .then(() => {
      const run = fakeWindow.EmeraldRun;
      assert.ok(run, "game booted");
      assert.strictEqual(elements.fallback.hidden, true, "fallback stays hidden");
      assert.deepStrictEqual(elements["btn-sound"].attrs, { "aria-pressed": "true" });
      assert.strictEqual(run.engine.state.phase, "title");
      assert.ok(rafQueue.length >= 1, "RAF loop scheduled");
      assert.ok(drawStats.images > 20, "title frame drew images");

      let now = 0;
      function pump(ms) {
        for (let t = 0; t < ms; t += 1000 / 60) {
          now += 1000 / 60;
          const fn = rafQueue.shift();
          assert.ok(fn, "RAF callback available");
          fn(now);
          assert.strictEqual(run.engine.state.phase === "gameover", false, "unexpected game over");
        }
      }
      function key(type, codeName, repeat) {
        fire("window", type, {
          code: codeName, repeat: !!repeat, ctrlKey: false, metaKey: false, altKey: false,
          target: { tagName: "BODY" }, preventDefault() {}
        });
      }

      pump(120);
      key("keydown", "Enter");
      assert.strictEqual(run.engine.state.phase, "play");
      assert.ok(run.engine.state.introTimer > 2);
      pump(2600);
      assert.strictEqual(run.engine.state.phase, "play");
      assert.ok(run.engine.state.introTimer === 0);

      const x0 = run.engine.state.player.x;
      key("keydown", "ArrowRight");
      pump(450);
      key("keydown", "Space");
      pump(120);
      key("keyup", "Space");
      assert.ok(run.engine.state.player.x > x0 + 60, "keyboard moves player");

      // pause, mute, resume
      key("keydown", "KeyP"); key("keyup", "KeyP");
      assert.strictEqual(run.engine.state.phase, "paused");
      pump(80);
      key("keydown", "KeyM"); key("keyup", "KeyM");
      assert.ok(elements["btn-sound"].textContent.includes("خاموش"));
      key("keydown", "KeyM"); key("keyup", "KeyM");
      key("keydown", "KeyP"); key("keyup", "KeyP");
      assert.strictEqual(run.engine.state.phase, "play");
      key("keyup", "ArrowRight");

      // every overlay must draw without errors
      const s = run.engine.state;
      for (const phase of ["title", "paused", "dead", "goal", "results", "gameover"]) {
        const keep = s.phase;
        s.phase = phase;
        if (phase === "results") s.results = s.results || {
          score: 1000, time: 42.5, rings: 7, timeBonus: 4200, ringBonus: 700, total: 5900
        };
        run.renderer.draw(run.engine);
        s.phase = keep;
      }
      s.phase = "play";

      // blur auto-pauses, visibility clears keys
      fire("window", "blur", {});
      assert.strictEqual(s.phase, "paused");
      key("keydown", "KeyP"); key("keyup", "KeyP");

      // game over -> Esc returns to an animated title screen
      s.phase = "gameover";
      key("keydown", "Escape"); key("keyup", "Escape");
      assert.strictEqual(s.phase, "title");
      pump(120);
      assert.ok(drawStats.rects > 200 && drawStats.images > 200);
      console.log("dom + renderer tests: ok (" + drawStats.images + " drawImage calls, " +
        drawStats.rects + " fillRect calls)");
    });
}

// ---------------------------------------------------------------------------
// Single-file build: emerald-run.html must match the editable sources and
// reference no sibling files, so it can be double-clicked anywhere.
// ---------------------------------------------------------------------------
function singleFileTests() {
  const file = path.join(ROOT, "emerald-run.html");
  assert.ok(fs.existsSync(file), "emerald-run.html exists (run tools/build_single.py)");
  const html = fs.readFileSync(file, "utf8");

  const external = html.match(/(?:src|href)="(?!data:|#|https?:)[^"]+"|"assets\/[^"]+"/g);
  assert.strictEqual(external, null, "single-file build has no external references");
  assert.strictEqual((html.match(/<link rel="stylesheet"/g) || []).length, 0);

  const css = fs.readFileSync(path.join(ROOT, "css/style.css"), "utf8").trim();
  assert.ok(html.includes("<style>\n" + css + "\n  </style>"), "CSS is inlined");

  const scripts = [...html.matchAll(/<script>\n([\s\S]*?)\n  <\/script>/g)].map((m) => m[1]);
  const sources = ["js/core.js", "js/font.js", "js/audio.js", "js/level.js", "js/engine.js", "js/render.js", "js/game.js"];
  assert.strictEqual(scripts.length, sources.length + 1, "expected inline diagnostics + 7 game scripts");
  sources.forEach((rel, i) => {
    const body = scripts[i + 1].replace(/^\/\* [^\n]*\(inlined\) \*\/\n/, "");
    const original = fs.readFileSync(path.join(ROOT, rel), "utf8").trim();
    let expected = original;
    if (rel === "js/game.js") {
      // game.js keeps its bytes, except the asset paths became data URIs.
      expected = expected.replace(/"assets\/([a-z_]+\.png)"/g, (all, name) =>
        '"data:image/png;base64,' + fs.readFileSync(path.join(ROOT, "assets", name)).toString("base64") + '"');
      assert.strictEqual((expected.match(/data:image\/png;base64,/g) || []).length, 8);
    }
    assert.strictEqual(body, expected, rel + " is inlined verbatim");
    new vm.Script(body, { filename: rel + " (inlined)" });
  });

  const images = fs.readdirSync(path.join(ROOT, "assets")).filter((n) => n.endsWith(".png"));
  assert.strictEqual(images.length, 8);
  images.forEach((name) => {
    const uri = "data:image/png;base64," + fs.readFileSync(path.join(ROOT, "assets", name)).toString("base64");
    assert.ok(html.includes(uri), name + " is embedded byte-for-byte");
  });
  console.log("single-file build tests: ok");
}

engineTests();
singleFileTests();
domTests().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
