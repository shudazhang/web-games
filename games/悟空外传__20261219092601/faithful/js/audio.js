/* 悟空外传 · 忠实版音效：WebAudio 合成提示音，无外部资源。 */
(function () {
  'use strict';
  var WK = window.WK = window.WK || {};

  function Audio() {
    this.ctx = null;
    this.muted = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
  }

  Audio.prototype.ensure = function () {
    if (this.ctx) return this.ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { this.ctx = new AC(); } catch (e) { this.ctx = null; }
    return this.ctx;
  };

  Audio.prototype.tone = function (freq, dur, type, vol) {
    if (this.muted) return;
    var ac = this.ensure(); if (!ac) return;
    try {
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'square';
      o.frequency.value = freq;
      g.gain.value = (vol === undefined ? 0.04 : vol);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + (dur || 0.08));
      o.connect(g); g.connect(ac.destination);
      o.start(); o.stop(ac.currentTime + (dur || 0.08));
    } catch (e) { /* ignore */ }
  };

  Audio.prototype.blip = function () { this.tone(660, 0.06, 'square', 0.035); };
  Audio.prototype.confirm = function () { this.tone(880, 0.08, 'square', 0.04); };
  Audio.prototype.cancel = function () { this.tone(300, 0.08, 'triangle', 0.04); };
  Audio.prototype.hit = function () { this.tone(160, 0.12, 'sawtooth', 0.05); };
  Audio.prototype.step = function () { this.tone(220, 0.03, 'square', 0.012); };

  Audio.prototype.toggleMute = function () {
    this.muted = !this.muted;
    return !this.muted;
  };

  Audio.prototype.startBgm = function () {
    if (this.bgmTimer || this.muted) return;
    var self = this;
    var notes = [262, 330, 392, 330, 294, 349, 440, 349];
    this.bgmTimer = window.setInterval(function () {
      if (self.muted) return;
      self.tone(notes[self.bgmStep % notes.length], 0.14, 'triangle', 0.015);
      self.bgmStep++;
    }, 260);
  };

  Audio.prototype.stopBgm = function () {
    if (this.bgmTimer) { window.clearInterval(this.bgmTimer); this.bgmTimer = null; }
  };

  WK.Audio = Audio;
})();
