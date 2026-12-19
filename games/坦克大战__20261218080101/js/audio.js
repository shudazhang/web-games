/* 坦克大战 · 音效(Web Audio 实时合成, 模拟 NES 芯片音色) */
(function () {
  'use strict';
  const TG = (window.TG = window.TG || {});

  class Sfx {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = false;
      this._nb = null;
    }
    ensure() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = this.muted ? 0 : 0.22;
          this.master.connect(this.ctx.destination);
        } catch (e) { this.ctx = null; return null; }
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(function () {});
      return this.ctx;
    }
    setMuted(m) {
      this.muted = !!m;
      if (this.master) this.master.gain.value = this.muted ? 0 : 0.22;
    }
    tone(o) {
      if (this.muted) return;
      const ctx = this.ensure();
      if (!ctx) return;
      const freq = o.freq;
      const to = o.to === undefined ? freq : o.to;
      const dur = o.dur === undefined ? 0.1 : o.dur;
      const type = o.type || 'square';
      const vol = o.vol === undefined ? 0.25 : o.vol;
      const delay = o.delay || 0;
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(1, freq), t0);
      if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol), t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(this.master);
      osc.start(t0); osc.stop(t0 + dur + 0.05);
    }
    noise(o) {
      if (this.muted) return;
      const ctx = this.ensure();
      if (!ctx) return;
      const dur = o.dur === undefined ? 0.2 : o.dur;
      const vol = o.vol === undefined ? 0.35 : o.vol;
      const freq = o.freq === undefined ? 1200 : o.freq;
      const to = o.to === undefined ? freq : o.to;
      const q = o.q === undefined ? 0.7 : o.q;
      const delay = o.delay || 0;
      const type = o.type || 'lowpass';
      const t0 = ctx.currentTime + delay;
      if (!this._nb) {
        const len = Math.floor(ctx.sampleRate * 0.6);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this._nb = buf;
      }
      const src = ctx.createBufferSource();
      src.buffer = this._nb;
      const filt = ctx.createBiquadFilter();
      filt.type = type; filt.Q.value = q;
      filt.frequency.setValueAtTime(Math.max(20, freq), t0);
      if (to !== freq) filt.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(Math.max(0.0001, vol), t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filt); filt.connect(g); g.connect(this.master);
      src.start(t0); src.stop(t0 + dur + 0.05);
    }

    shoot(player) {
      this.tone({ freq: player ? 760 : 380, to: player ? 240 : 130, dur: 0.07, type: 'square', vol: 0.14 });
    }
    brick() { this.noise({ dur: 0.05, vol: 0.18, freq: 900, to: 300 }); }
    steel() {
      this.noise({ dur: 0.05, vol: 0.16, freq: 3200, to: 1600, q: 1.4, type: 'bandpass' });
      this.tone({ freq: 1400, to: 800, dur: 0.045, type: 'triangle', vol: 0.1 });
    }
    hitArmor() {
      this.tone({ freq: 260, to: 130, dur: 0.07, type: 'square', vol: 0.14 });
      this.noise({ dur: 0.05, vol: 0.14, freq: 800 });
    }
    explode(big) {
      const d = big ? 0.42 : 0.2;
      this.noise({ dur: d, vol: big ? 0.5 : 0.28, freq: 900, to: 70 });
      this.tone({ freq: big ? 140 : 190, to: 36, dur: big ? 0.3 : 0.15, type: 'sawtooth', vol: big ? 0.2 : 0.1 });
    }
    playerDie() {
      this.noise({ dur: 0.55, vol: 0.55, freq: 800, to: 60 });
      this.tone({ freq: 420, to: 40, dur: 0.5, type: 'square', vol: 0.2 });
    }
    powerAppear() {
      this.tone({ freq: 520, dur: 0.06, type: 'square', vol: 0.12 });
      this.tone({ freq: 780, dur: 0.09, type: 'square', vol: 0.12, delay: 0.06 });
    }
    pickup() {
      const n = [660, 880, 1100, 1320];
      for (let i = 0; i < n.length; i++) this.tone({ freq: n[i], dur: 0.07, type: 'square', vol: 0.13, delay: i * 0.055 });
    }
    life() {
      const n = [523, 659, 784, 1046, 1318];
      for (let i = 0; i < n.length; i++) this.tone({ freq: n[i], dur: 0.09, type: 'square', vol: 0.13, delay: i * 0.07 });
    }
    tick() { this.tone({ freq: 980, dur: 0.03, type: 'square', vol: 0.09 }); }
    pauseOn() {
      this.tone({ freq: 880, dur: 0.06, type: 'square', vol: 0.13 });
      this.tone({ freq: 660, dur: 0.08, type: 'square', vol: 0.13, delay: 0.07 });
    }
    pauseOff() {
      this.tone({ freq: 660, dur: 0.06, type: 'square', vol: 0.13 });
      this.tone({ freq: 880, dur: 0.08, type: 'square', vol: 0.13, delay: 0.07 });
    }
    stageStart() {
      // 关卡开场短促进行曲(原创合成, 方波风格)
      const seq = [
        [523, 0.00, 0.10], [523, 0.13, 0.10], [523, 0.26, 0.10], [659, 0.40, 0.20],
        [523, 0.66, 0.10], [659, 0.80, 0.10], [784, 0.94, 0.12], [880, 1.10, 0.24],
        [784, 1.40, 0.10], [659, 1.54, 0.10], [587, 1.68, 0.10], [523, 1.82, 0.30]
      ];
      for (let i = 0; i < seq.length; i++) {
        this.tone({ freq: seq[i][0], dur: seq[i][2], type: 'square', vol: 0.14, delay: seq[i][1] });
        this.tone({ freq: seq[i][0] / 2, dur: seq[i][2], type: 'triangle', vol: 0.1, delay: seq[i][1] });
      }
    }
    stageClear() {
      const n = [523, 659, 784, 1046, 784, 1046];
      for (let i = 0; i < n.length; i++) this.tone({ freq: n[i], dur: 0.12, type: 'square', vol: 0.14, delay: i * 0.13 });
    }
    gameOver() {
      const seq = [[392, 0.0, 0.28], [349, 0.34, 0.28], [311, 0.68, 0.28], [262, 1.02, 0.55]];
      for (let i = 0; i < seq.length; i++) {
        this.tone({ freq: seq[i][0], to: seq[i][0] * 0.86, dur: seq[i][2], type: 'square', vol: 0.18, delay: seq[i][1] });
      }
      this.noise({ dur: 0.4, vol: 0.16, freq: 400, to: 80, delay: 1.0 });
    }
    click() { this.tone({ freq: 700, to: 900, dur: 0.04, type: 'square', vol: 0.1 }); }
    menuMove() { this.tone({ freq: 620, dur: 0.035, type: 'square', vol: 0.1 }); }
    confirm() {
      this.tone({ freq: 660, dur: 0.06, type: 'square', vol: 0.13 });
      this.tone({ freq: 990, dur: 0.1, type: 'square', vol: 0.13, delay: 0.06 });
    }
    spawnPop() { this.tone({ freq: 420, dur: 0.05, type: 'square', vol: 0.1 }); }
    stun() { this.tone({ freq: 300, to: 180, dur: 0.12, type: 'sawtooth', vol: 0.14 }); }
  }

  TG.Sfx = Sfx;
})();
