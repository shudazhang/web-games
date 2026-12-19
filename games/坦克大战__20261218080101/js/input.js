/* 坦克大战 · 输入(键盘 + 触屏虚拟按键) */
(function () {
  'use strict';
  const TG = (window.TG = window.TG || {});

  const PREVENT = {
    ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Space: 1, Enter: 1,
    NumpadEnter: 1, Tab: 1
  };

  class Input {
    constructor() {
      this.down = {};
      this.edges = {};
      this.order = []; // 按下顺序(最后按下的在末尾), 用于多方向优先级
      this._attached = false;
      this._kd = this._kd.bind(this);
      this._ku = this._ku.bind(this);
    }
    attach() {
      if (this._attached) return;
      this._attached = true;
      window.addEventListener('keydown', this._kd);
      window.addEventListener('keyup', this._ku);
      window.addEventListener('blur', () => this.reset());
    }
    _kd(e) {
      const code = e.code;
      if (PREVENT[code] || code.indexOf('Numpad') === 0 || code.indexOf('Arrow') === 0 || code === 'Space') e.preventDefault();
      if (!this.down[code]) {
        this.down[code] = true;
        this.edges[code] = true;
        const i = this.order.indexOf(code);
        if (i >= 0) this.order.splice(i, 1);
        this.order.push(code);
      }
    }
    _ku(e) {
      const code = e.code;
      this.down[code] = false;
      const i = this.order.indexOf(code);
      if (i >= 0) this.order.splice(i, 1);
    }
    isDown(code) { return !!this.down[code]; }
    anyDown(codes) {
      for (let i = 0; i < codes.length; i++) if (this.down[codes[i]]) return true;
      return false;
    }
    wasPressed(code) { return !!this.edges[code]; }
    anyPressed(codes) {
      for (let i = 0; i < codes.length; i++) if (this.edges[codes[i]]) return true;
      return false;
    }
    endFrame() { this.edges = {}; }
    reset() {
      this.down = {};
      this.edges = {};
      this.order = [];
    }
    // 由输入顺序决定的方向(最后按下的方向优先); 返回 0..3 或 -1
    resolveDir(codesPerDir) {
      for (let i = this.order.length - 1; i >= 0; i--) {
        const code = this.order[i];
        if (!this.down[code]) continue;
        for (let d = 0; d < 4; d++) {
          if (codesPerDir[d].indexOf(code) >= 0) return d;
        }
      }
      return -1;
    }
    // 触屏按钮映射为键盘 code
    bindTouch(buttons) {
      if (!buttons) return;
      const map = {
        up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
        fire: 'KeyJ', start: 'Enter'
      };
      Object.keys(map).forEach(function (name) {
        const el = buttons[name];
        if (!el) return;
        const code = map[name];
        const press = function (e) {
          e.preventDefault();
          el.classList.add('active');
          try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          const inp = Input._active;
          if (inp) {
            if (!inp.down[code]) {
              inp.down[code] = true;
              inp.edges[code] = true;
              const i = inp.order.indexOf(code);
              if (i >= 0) inp.order.splice(i, 1);
              inp.order.push(code);
            }
          }
        };
        const release = function (e) {
          if (e) e.preventDefault();
          el.classList.remove('active');
          const inp = Input._active;
          if (inp) {
            inp.down[code] = false;
            const i = inp.order.indexOf(code);
            if (i >= 0) inp.order.splice(i, 1);
          }
        };
        el.addEventListener('pointerdown', press);
        el.addEventListener('pointerup', release);
        el.addEventListener('pointercancel', release);
        el.addEventListener('lostpointercapture', release);
      });
      Input._active = this;
      document.addEventListener('contextmenu', function (e) {
        const t = e.target;
        if (t && t.closest && t.closest('.touch-controls')) e.preventDefault();
      });
    }
  }

  TG.Input = Input;
})();
