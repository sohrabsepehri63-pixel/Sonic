/* Emerald Run — original chiptune music and sound effects, synthesized live
 * with the Web Audio API. No samples, no external files.
 */
(function (root) {
  "use strict";

  var NOTE_BASE = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };

  function midi(name) {
    var m = /^([A-G]#?)(-?\d)$/.exec(name);
    if (!m) return null;
    return 12 * (parseInt(m[2], 10) + 1) + NOTE_BASE[m[1]];
  }

  function hz(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  // Expand "E5:2 G5:2 -:1" style notation into per-step events.
  function expand(barStrings, voiceName) {
    var events = {};
    var step = 0;
    barStrings.forEach(function (bar) {
      bar.trim().split(/\s+/).forEach(function (tok) {
        var parts = tok.split(":");
        var len = parseInt(parts[1], 10) || 1;
        var name = parts[0];
        if (name !== "-") events[step] = { midi: midi(name), len: len, voice: voiceName };
        step += len;
      });
    });
    return events;
  }

  function mergeEvents() {
    var out = {};
    for (var i = 0; i < arguments.length; i++) {
      var src = arguments[i];
      for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) out[k] = src[k];
    }
    return out;
  }

  // --- original melody: four bars, 64 sixteenth-note steps ---
  var LEAD = [
    "E5:2 G5:2 A5:1 G5:1 E5:2 D5:2 E5:2 G5:1 A5:1 C6:2",
    "B5:2 A5:1 G5:1 E5:2 D5:2 C5:2 D5:2 E5:2 G5:2",
    "A5:2 C6:2 B5:1 A5:1 G5:2 E5:2 G5:1 A5:1 G5:2 E5:2",
    "D5:2 E5:2 C5:2 D5:1 E5:1 G5:2 A5:2 G5:2 E5:2"
  ];

  // chord progression: C | Am | F | G (bass root + arpeggio)
  var ROOTS = ["C3", "A2", "F2", "G2"];
  var CHORDS = [
    ["C4", "E4", "G4"],
    ["A3", "C4", "E4"],
    ["F3", "A3", "C4"],
    ["G3", "B3", "D4"]
  ];
  var ARP_PATTERN = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 0, 2, 1, 2];
  var BASS_STEPS = [[0, 2, 0], [3, 2, 0], [6, 1, 12], [8, 2, 0], [10, 1, 0], [12, 2, 7], [14, 2, 12]];

  var MUSIC = {};
  (function buildMusic() {
    var lead = expand(LEAD, "lead");
    var bass = {};
    var arp = {};
    for (var bar = 0; bar < 4; bar++) {
      var base = bar * 16;
      var rootM = midi(ROOTS[bar]);
      BASS_STEPS.forEach(function (bs) {
        bass[base + bs[0]] = { midi: rootM + bs[2], len: bs[1], voice: "bass" };
      });
      for (var s = 0; s < 16; s++) {
        arp[base + s] = { midi: midi(CHORDS[bar][ARP_PATTERN[s]]), len: 1, voice: "arp" };
      }
    }
    MUSIC.lead = mergeEvents(lead);
    MUSIC.bass = mergeEvents(bass);
    MUSIC.arp = mergeEvents(arp);
  })();

  function ChiptuneAudio() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.noiseBuf = null;
    this.muted = false;
    this.track = null;
    this.step = 0;
    this.nextTime = 0;
    this.tempo = 140;
    this.failed = false;
    this.paused = false;
  }

  ChiptuneAudio.prototype.init = function () {
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        try { this.ctx.resume(); } catch (e) { /* ignore */ }
      }
      return;
    }
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    try {
      var ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.72;
      this.master.connect(ctx.destination);
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = 0.46;
      this.musicGain.connect(this.master);
      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = 0.9;
      this.sfxGain.connect(this.master);
      // one second of white noise for drums and effects
      var len = Math.floor(ctx.sampleRate * 1.0);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      if (ctx.state === "suspended") ctx.resume();
    } catch (e) {
      this.failed = true;
      this.ctx = null;
    }
  };

  ChiptuneAudio.prototype.setMuted = function (muted) {
    this.muted = !!muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.02);
    }
  };

  ChiptuneAudio.prototype.setTrack = function (name) {
    if (this.track === name) return;
    this.track = name;
    this.step = 0;
    if (name === "title") this.tempo = 122;
    else if (name === "results") this.tempo = 112;
    else this.tempo = 140;
    if (this.ctx) this.nextTime = this.ctx.currentTime + 0.08;
  };

  ChiptuneAudio.prototype.setPaused = function (paused) {
    this.paused = !!paused;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.paused ? 0 : 0.46, this.ctx.currentTime, 0.025);
    }
    if (this.ctx && !this.paused) this.nextTime = this.ctx.currentTime + 0.06;
  };

  ChiptuneAudio.prototype.stepDuration = function () {
    return 60 / this.tempo / 4;
  };

  // --------------------------------------------------------------------------
  // Low-level voices
  // --------------------------------------------------------------------------
  ChiptuneAudio.prototype.note = function (freq, when, dur, type, vol, opts) {
    if (!this.ctx) return;
    opts = opts || {};
    var ctx = this.ctx;
    var t = Math.max(when, ctx.currentTime);
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = type || "square";
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (opts.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), t + dur);
    }
    if (opts.vibrato) {
      var lfo = ctx.createOscillator();
      var lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(16, t);
      lfoGain.gain.setValueAtTime(freq * opts.vibrato, t);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    var attack = opts.attack == null ? 0.006 : opts.attack;
    var v = vol == null ? 0.08 : vol;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(opts.dest || this.sfxGain || this.master);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  };

  ChiptuneAudio.prototype.noise = function (when, dur, vol, type, freq, q, dest) {
    if (!this.ctx || !this.noiseBuf) return;
    var ctx = this.ctx;
    var t = Math.max(when, ctx.currentTime);
    var src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    var filter = ctx.createBiquadFilter();
    filter.type = type || "highpass";
    filter.frequency.setValueAtTime(freq || 3000, t);
    filter.Q.value = q || 0.8;
    var g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, vol || 0.08), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest || this.sfxGain || this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  };

  ChiptuneAudio.prototype.kick = function (when, vol, dest) {
    if (!this.ctx) return;
    var ctx = this.ctx;
    var t = Math.max(when, ctx.currentTime);
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(130, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(Math.max(0.0002, vol), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g);
    g.connect(dest || this.musicGain);
    osc.start(t);
    osc.stop(t + 0.16);
  };

  // --------------------------------------------------------------------------
  // Music scheduler
  // --------------------------------------------------------------------------
  ChiptuneAudio.prototype.update = function () {
    if (!this.ctx || !this.track || this.paused || this.ctx.state !== "running") return;
    var now = this.ctx.currentTime;
    if (this.nextTime < now - 0.3) this.nextTime = now + 0.06;
    var dur = this.stepDuration();
    var budget = 0;
    while (this.nextTime < now + 0.16 && budget < 8) {
      this.scheduleStep(this.step % 64, this.nextTime, dur);
      this.nextTime += dur;
      this.step = (this.step + 1) % 64;
      budget++;
    }
  };

  ChiptuneAudio.prototype.scheduleStep = function (step, t, sixteenth) {
    var title = this.track === "title";
    var results = this.track === "results";
    var dest = this.musicGain;
    var lead = MUSIC.lead[step];
    if (lead) {
      var len = lead.len * sixteenth;
      if (title) {
        // mellow triangle lead on the title screen
        this.note(hz(lead.midi - 12), t, len * 0.95, "triangle", 0.15, { dest: dest, vibrato: 0.004 });
        this.note(hz(lead.midi), t, len * 0.8, "sine", 0.035, { dest: dest });
      } else {
        this.note(hz(lead.midi), t, len * 0.9, "square", 0.075, { dest: dest, vibrato: 0.006 });
        this.note(hz(lead.midi + 12), t, len * 0.55, "triangle", 0.028, { dest: dest });
      }
    }
    var arp = MUSIC.arp[step];
    if (arp && !results) {
      this.note(hz(arp.midi + 12), t, sixteenth * 0.55, "square", title ? 0.018 : 0.024, { dest: dest });
    }
    var bass = MUSIC.bass[step];
    if (bass) {
      var blen = bass.len * sixteenth;
      this.note(hz(bass.midi + (title ? 0 : 12)), t, blen * 0.82, "triangle", 0.2, { dest: dest });
      if (!title) this.note(hz(bass.midi + 12), t, blen * 0.4, "square", 0.035, { dest: dest });
    }
    // drums (16-step pattern)
    var s = step % 16;
    var drums = !title;
    if (s === 0 || s === 8) this.kick(t, 0.3, dest);
    if (s === 4 || s === 12) this.noise(t, 0.12, 0.11, "bandpass", 1900, 0.7, dest);
    if (s % 2 === 0) this.noise(t, 0.035, s % 4 === 2 ? 0.05 : 0.028, "highpass", 6500, 0.6, dest);
    if (drums && s === 14) this.noise(t + sixteenth * 0.5, 0.05, 0.045, "highpass", 7000, 0.6, dest);
    if (title && s === 0) this.noise(t, 0.04, 0.018, "highpass", 7500, 0.6, dest);
  };

  // --------------------------------------------------------------------------
  // Sound effects
  // --------------------------------------------------------------------------
  ChiptuneAudio.prototype.sfx = function (name, arg) {
    if (!this.ctx) return;
    var t = this.ctx.currentTime + 0.005;
    var d = this.sfxGain;
    switch (name) {
      case "jump":
        this.note(330, t, 0.17, "square", 0.11, { slideTo: 760, dest: d });
        break;
      case "ring":
        this.note(hz(midi("B5")), t, 0.055, "square", 0.075, { dest: d });
        this.note(hz(midi("E6")), t + 0.055, 0.17, "square", 0.08, { dest: d });
        this.note(hz(midi("E7")), t + 0.07, 0.12, "triangle", 0.05, { dest: d });
        break;
      case "ringDrop":
        this.note(hz(midi("E6")), t, 0.05, "triangle", 0.07, { dest: d });
        break;
      case "spring":
        this.note(170, t, 0.26, "square", 0.12, { slideTo: 1100, dest: d });
        this.note(340, t, 0.22, "triangle", 0.12, { slideTo: 1500, dest: d });
        this.noise(t, 0.1, 0.05, "highpass", 4000, 0.7, d);
        break;
      case "pop":
        this.noise(t, 0.18, 0.15, "bandpass", 900, 0.6, d);
        this.note(190, t, 0.15, "square", 0.1, { slideTo: 48, dest: d });
        break;
      case "hurt":
        this.note(520, t, 0.36, "sawtooth", 0.11, { slideTo: 68, dest: d });
        this.noise(t, 0.2, 0.08, "bandpass", 1300, 0.7, d);
        break;
      case "die": {
        var seq = ["C5", "G4", "E4", "C4", "G3"];
        for (var i = 0; i < seq.length; i++) {
          this.note(hz(midi(seq[i])), t + i * 0.13, i === seq.length - 1 ? 0.4 : 0.12, "square", 0.1, { dest: d });
        }
        break;
      }
      case "checkpoint":
        ["C6", "E6", "G6", "C7"].forEach(function (n, i) {
          this.note(hz(midi(n)), t + i * 0.065, 0.18, "triangle", 0.12, { dest: d });
          this.note(hz(midi(n)), t + i * 0.065, 0.1, "square", 0.035, { dest: d });
        }, this);
        break;
      case "spin": {
        var lvl = arg || 0;
        this.note(300 + lvl * 90, t, 0.085, "square", 0.055, { slideTo: 640 + lvl * 130, dest: d });
        this.note(600 + lvl * 120, t, 0.07, "triangle", 0.045, { slideTo: 1200 + lvl * 160, dest: d });
        this.noise(t, 0.06, 0.035, "highpass", 2800, 0.6, d);
        break;
      }
      case "release":
        this.noise(t, 0.22, 0.13, "bandpass", 1700, 0.5, d);
        this.note(200, t, 0.24, "square", 0.11, { slideTo: 1400, dest: d });
        break;
      case "goal": {
        var tune = [["C5", 0, 0.11], ["E5", 0.11, 0.11], ["G5", 0.22, 0.11], ["C6", 0.33, 0.2],
                    ["G5", 0.55, 0.1], ["A5", 0.65, 0.1], ["C6", 0.75, 0.14], ["E6", 0.9, 0.5]];
        tune.forEach(function (nt) {
          this.note(hz(midi(nt[0])), t + nt[1], nt[2], "square", 0.1, { dest: d, vibrato: 0.008 });
          this.note(hz(midi(nt[0]) - 12), t + nt[1], nt[2], "triangle", 0.1, { dest: d });
        }, this);
        break;
      }
      case "tally":
        this.note(1250, t, 0.035, "square", 0.055, { dest: d });
        break;
      case "pause":
        this.note(660, t, 0.07, "square", 0.075, { dest: d });
        this.note(880, t + 0.08, 0.1, "square", 0.075, { dest: d });
        break;
      case "start":
        ["C5", "E5", "G5", "C6"].forEach(function (n, i) {
          this.note(hz(midi(n)), t + i * 0.07, 0.16, "square", 0.085, { dest: d });
        }, this);
        break;
      case "gameover":
        ["E5", "D5", "C5", "A4", "G4"].forEach(function (n, i) {
          this.note(hz(midi(n)), t + i * 0.16, 0.25, "sawtooth", 0.08, { dest: d });
        }, this);
        break;
      case "loop":
        this.note(260, t, 0.45, "triangle", 0.1, { slideTo: 1040, dest: d });
        this.noise(t, 0.4, 0.05, "bandpass", 1800, 0.7, d);
        break;
      default:
        break;
    }
  };

  root.ChiptuneAudio = ChiptuneAudio;
  root.GameAudio = { ChiptuneAudio: ChiptuneAudio };
})(typeof window !== "undefined" ? window : globalThis);
