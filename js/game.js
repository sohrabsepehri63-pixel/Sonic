/* Emerald Run — browser bootstrap: assets, input, audio unlock and RAF loop. */
(function () {
  "use strict";

  var Core = window.GameCore;
  var Level = window.GameLevel;
  var Engine = window.GameEngine;
  var Render = window.GameRender;
  var AudioCtor = window.ChiptuneAudio;

  var canvas = document.getElementById("game");
  var fallback = document.getElementById("fallback");
  var cabinet = document.getElementById("cabinet");
  var btnSound = document.getElementById("btn-sound");
  var btnFull = document.getElementById("btn-full");
  var SOURCES = {
    player: "assets/player.png",
    enemies: "assets/enemies.png",
    items: "assets/items.png",
    tiles: "assets/tiles.png",
    sky: "assets/bg_sky.png",
    far: "assets/bg_far.png",
    mid: "assets/bg_mid.png",
    clouds: "assets/bg_clouds.png"
  };
  var STEP = 1 / 60;
  var JUMP_CODES = { Space: 1, KeyZ: 1, KeyX: 1, ArrowUp: 1, KeyW: 1 };
  var GAME_CODES = {
    ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1,
    KeyA: 1, KeyD: 1, KeyW: 1, KeyS: 1, KeyZ: 1, KeyX: 1,
    Space: 1, Enter: 1, KeyP: 1, Escape: 1, KeyM: 1
  };

  function showFallback(message) {
    if (fallback) {
      fallback.textContent = message;
      fallback.hidden = false;
    }
    if (canvas) canvas.style.visibility = "hidden";
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("Could not load " + src)); };
      img.src = src;
    });
  }

  function boot(assets) {
    var audio = new AudioCtor();
    var engine = Engine.createEngine(Level, audio);
    var renderer = Render.createRenderer(canvas, Level, assets);
    var muted = false;
    var keys = Object.create(null);
    var jumpQueued = false;
    var last = 0;
    var acc = 0;

    audio.setTrack("title");

    function setSoundButton() {
      if (!btnSound) return;
      btnSound.textContent = muted ? "صدا: خاموش" : "صدا: روشن";
      btnSound.setAttribute("aria-pressed", muted ? "false" : "true");
    }

    function unlockAudio() {
      audio.init();
    }

    function toggleMute() {
      muted = !muted;
      unlockAudio();
      audio.setMuted(muted);
      setSoundButton();
    }

    function clearKeys() {
      for (var k in keys) delete keys[k];
      jumpQueued = false;
    }

    function inputSnapshot() {
      return {
        left: !!(keys.ArrowLeft || keys.KeyA),
        right: !!(keys.ArrowRight || keys.KeyD),
        down: !!(keys.ArrowDown || keys.KeyS),
        jump: !!(keys.Space || keys.KeyZ || keys.KeyX || keys.ArrowUp || keys.KeyW),
        jumpPressed: jumpQueued
      };
    }

    function onKeyDown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var code = e.code;
      if (!GAME_CODES[code]) return;
      var tag = e.target && e.target.tagName ? e.target.tagName : "";
      if ((code === "Space" || code === "Enter") && tag === "BUTTON") return;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      unlockAudio();
      var phase = engine.state.phase;
      var repeat = !!e.repeat;

      if (!repeat) {
        if (code === "KeyM") {
          toggleMute();
          return;
        }
        if (phase === "title") {
          if (code === "Enter" || code === "Space" || code === "KeyZ") {
            keys[code] = true;
            jumpQueued = false;
            engine.startGame();
            if (canvas) canvas.focus();
            return;
          }
        } else if (phase === "gameover" || phase === "results") {
          if (code === "Enter" || code === "Space" || code === "KeyZ") {
            keys[code] = true;
            jumpQueued = false;
            engine.startGame();
            return;
          }
          if (code === "Escape") {
            keys[code] = true;
            engine.toTitle();
            return;
          }
        } else if (phase === "play" || phase === "paused") {
          if (code === "KeyP" || code === "Escape") {
            keys[code] = true;
            engine.togglePause();
            return;
          }
        }
        if (JUMP_CODES[code] && engine.state.phase === "play") jumpQueued = true;
      }
      keys[code] = true;
    }

    function onKeyUp(e) {
      delete keys[e.code];
    }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", function () {
      clearKeys();
      if (engine.state.phase === "play") engine.togglePause();
    });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        clearKeys();
        if (engine.state.phase === "play") engine.togglePause();
      } else {
        last = 0;
        acc = 0;
      }
    });

    if (canvas) {
      canvas.addEventListener("pointerdown", function () {
        unlockAudio();
        canvas.focus();
      });
    }
    if (btnSound) {
      btnSound.addEventListener("click", function () {
        toggleMute();
        if (canvas) canvas.focus();
      });
    }
    if (btnFull) {
      btnFull.addEventListener("click", function () {
        unlockAudio();
        if (document.fullscreenElement) {
          if (document.exitFullscreen) document.exitFullscreen();
        } else if (cabinet && cabinet.requestFullscreen) {
          var req = cabinet.requestFullscreen();
          if (req && req.catch) req.catch(function () {});
        }
      });
    }

    setSoundButton();

    function frame(now) {
      if (!last) last = now;
      var delta = (now - last) / 1000;
      last = now;
      if (delta < 0) delta = 0;
      if (delta > 0.1) delta = 0.1;
      acc += delta;
      var steps = 0;
      while (acc >= STEP && steps < 6) {
        engine.update(inputSnapshot(), STEP);
        jumpQueued = false;
        acc -= STEP;
        steps++;
      }
      if (steps === 6) acc = 0;
      audio.update();
      renderer.draw(engine);
      window.requestAnimationFrame(frame);
    }

    window.EmeraldRun = {
      engine: engine,
      renderer: renderer,
      assets: assets,
      audio: audio
    };

    renderer.draw(engine);
    window.requestAnimationFrame(frame);
  }

  if (!canvas || !canvas.getContext || !Engine || !Render || !Core || !Level) {
    showFallback("مرورگر شما نتوانست بازی را اجرا کند (Canvas دوبعدی در دسترس نیست).");
    return;
  }

  Promise.all(Object.keys(SOURCES).map(function (name) {
    return loadImage(SOURCES[name]).then(function (img) { return [name, img]; });
  })).then(function (pairs) {
    var assets = {};
    pairs.forEach(function (pair) { assets[pair[0]] = pair[1]; });
    try {
      boot(assets);
    } catch (err) {
      showFallback("بازی اجرا نشد. صفحه را دوباره بارگذاری کنید یا فایل تک‌فایلی emerald-run.html را باز کنید.");
      if (window.console && console.error) console.error(err);
    }
  }).catch(function (err) {
    showFallback("بعضی از تصاویر بازی بارگذاری نشد. مطمئن شوید پوشهٔ assets کنار index.html است یا فایل تک‌فایلی emerald-run.html را باز کنید.");
    if (window.console && console.error) console.error(err);
  });
})();
