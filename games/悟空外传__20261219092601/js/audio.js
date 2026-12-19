/* 悟空外传 · WebAudio 实时合成音效与简易循环旋律 */
(function () {
  'use strict';
  var WK = window.WK = window.WK || {};

  function Audio() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.bgmTimer = null;
    this.bgmId = 0;
    this.bgmStep = 0;
    this.noiseBuf = null;
  }

  Audio.prototype.ensure = function () {
    if (!this.ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.2;
        this.master.connect(this.ctx.destination);
      } catch (e) { this.ctx = null; return null; }
    }
    if (this.ctx.state === 'suspended' && this.ctx.resume) this.ctx.resume().catch(function () {});
    return this.ctx;
  };
  Audio.prototype.toggleMute = function () {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.2;
    return this.muted;
  };
  Audio.prototype.tone = function (o) {
    if (this.muted) return;
    var ctx = this.ensure();
    if (!ctx) return;
    var freq = o.freq || 440, to = o.to === undefined ? freq : o.to;
    var dur = o.dur === undefined ? 0.1 : o.dur;
    var vol = o.vol === undefined ? 0.2 : o.vol;
    var delay = o.delay || 0, t0 = ctx.currentTime + delay;
    var osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol), t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.03);
  };
  Audio.prototype.noise = function (o) {
    if (this.muted) return;
    var ctx = this.ensure();
    if (!ctx) return;
    var dur = o.dur === undefined ? 0.12 : o.dur, vol = o.vol === undefined ? 0.2 : o.vol;
    var t0 = ctx.currentTime + (o.delay || 0);
    if (!this.noiseBuf) {
      var len = Math.floor(ctx.sampleRate * 0.5), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0), i;
      for (i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    var src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noiseBuf;
    f.type = o.filter || 'lowpass';
    f.frequency.setValueAtTime(Math.max(30, o.freq || 1200), t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.to), t0 + dur);
    g.gain.setValueAtTime(Math.max(0.0001, vol), t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + dur + 0.03);
  };
  Audio.prototype.seq = function (notes, type, vol) {
    var self = this;
    notes.forEach(function (n) {
      self.tone({ freq: n[0], dur: n[2] || 0.09, type: type || 'square', vol: vol || 0.15, delay: n[1] || 0 });
    });
  };

  Audio.prototype.play = function (name) {
    switch (name) {
      case 'step': this.tone({ freq: 170, to: 120, dur: 0.035, type: 'triangle', vol: 0.07 }); break;
      case 'bump': this.tone({ freq: 130, to: 80, dur: 0.07, type: 'square', vol: 0.1 }); break;
      case 'menu': this.tone({ freq: 640, dur: 0.035, type: 'square', vol: 0.1 }); break;
      case 'confirm': this.seq([[620, 0, 0.05], [930, 0.05, 0.08]]); break;
      case 'cancel': this.seq([[520, 0, 0.05], [360, 0.05, 0.07]]); break;
      case 'talk': this.tone({ freq: 780, dur: 0.025, type: 'square', vol: 0.07 }); break;
      case 'battle': this.seq([[392, 0, 0.1], [330, 0.11, 0.1], [262, 0.22, 0.16]], 'sawtooth', 0.14); break;
      case 'hit': this.noise({ dur: 0.09, vol: 0.2, freq: 1400, to: 200 }); this.tone({ freq: 180, to: 70, dur: 0.1, type: 'square', vol: 0.12 }); break;
      case 'heal': this.seq([[523, 0, 0.07], [659, 0.07, 0.07], [784, 0.14, 0.12]], 'triangle', 0.13); break;
      case 'item': this.seq([[700, 0, 0.05], [1050, 0.05, 0.09]]); break;
      case 'save': this.seq([[523, 0, 0.06], [784, 0.06, 0.06], [1046, 0.12, 0.16]]); break;
      case 'level': this.seq([[523, 0, 0.08], [659, 0.09, 0.08], [784, 0.18, 0.08], [1046, 0.27, 0.2]]); break;
      case 'win': this.seq([[523, 0, 0.1], [659, 0.11, 0.1], [784, 0.22, 0.1], [1046, 0.33, 0.26]]); break;
      case 'lose': this.seq([[392, 0, 0.22], [330, 0.25, 0.22], [262, 0.5, 0.4]], 'sawtooth', 0.16); break;
      default: break;
    }
  };

  Audio.prototype.stopBgm = function () {
    if (this.bgmTimer) { clearInterval(this.bgmTimer); this.bgmTimer = null; }
    this.bgmId = 0; this.bgmStep = 0;
  };
  Audio.prototype.playBgm = function (id) {
    var self = this, themes, theme;
    id = Number(id) || 0;
    if (id === this.bgmId && this.bgmTimer) return;
    this.stopBgm();
    if (!id) return;
    themes = {
      1: [523, 659, 784, 659, 587, 698, 880, 698],
      2: [392, 523, 659, 523, 440, 587, 784, 587],
      3: [349, 440, 523, 440, 392, 494, 587, 494]
    };
    theme = themes[id] || themes[1];
    this.bgmId = id;
    this.bgmTimer = setInterval(function () {
      if (self.muted) return;
      var f = theme[self.bgmStep % theme.length];
      self.tone({ freq: f, dur: 0.16, type: 'triangle', vol: 0.045 });
      if (self.bgmStep % 4 === 0) self.tone({ freq: f / 2, dur: 0.28, type: 'sine', vol: 0.05 });
      self.bgmStep++;
    }, 260);
  };

  WK.Audio = Audio;
})();
