/* 悟空外传 · 键盘 / 触屏输入（无依赖） */
(function () {
  'use strict';
  var WK = window.WK = window.WK || {};
  var DIRS = { up: true, down: true, left: true, right: true };

  function Input() {
    this.queue = [];
    this.held = {};
    this.repeatTimer = {};
    this.repeatDelay = 0.24;
    this.repeatRate = 0.11;
    this.keyMap = {
      ArrowUp: 'up', KeyW: 'up',
      ArrowDown: 'down', KeyS: 'down',
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
      KeyJ: 'confirm', KeyZ: 'confirm', Space: 'confirm', Enter: 'confirm',
      KeyK: 'cancel', KeyX: 'cancel', Escape: 'cancel', Backspace: 'cancel',
      KeyM: 'menu', KeyI: 'menu',
      KeyN: 'mute'
    };
    var self = this;
    this.onKeyDown = function (e) {
      var a = self.keyMap[e.code] || self.keyMap[e.key] || null;
      if (!a) return;
      if (e.preventDefault) e.preventDefault();
      if (e.repeat) return;
      self.press(a);
    };
    this.onKeyUp = function (e) {
      var a = self.keyMap[e.code] || self.keyMap[e.key] || null;
      if (!a) return;
      if (e.preventDefault) e.preventDefault();
      self.release(a);
    };
    this.onBlur = function () { self.held = {}; self.repeatTimer = {}; };
    if (window.addEventListener) {
      window.addEventListener('keydown', this.onKeyDown, false);
      window.addEventListener('keyup', this.onKeyUp, false);
      window.addEventListener('blur', this.onBlur, false);
    }
  }

  Input.prototype.push = function (a) {
    if (!a) return;
    if (this.queue.length > 40) this.queue.shift();
    this.queue.push(a);
  };
  Input.prototype.inject = function (a) { this.push(a); };
  Input.prototype.consume = function () { return this.queue.shift() || null; };
  Input.prototype.press = function (a) {
    if (!this.held[a]) {
      this.held[a] = true;
      this.repeatTimer[a] = this.repeatDelay;
      this.push(a);
    }
  };
  Input.prototype.release = function (a) {
    this.held[a] = false;
    this.repeatTimer[a] = 0;
  };
  Input.prototype.update = function (dt) {
    var a;
    for (a in DIRS) {
      if (!Object.prototype.hasOwnProperty.call(DIRS, a) || !this.held[a]) continue;
      this.repeatTimer[a] -= dt;
      if (this.repeatTimer[a] <= 0) {
        this.push(a);
        this.repeatTimer[a] = this.repeatRate;
      }
    }
  };

  Input.prototype.bindTouch = function (root) {
    if (!root || !root.querySelector) return;
    var self = this;
    function bind(el, action) {
      if (!el) return;
      function down(e) { if (e && e.preventDefault) e.preventDefault(); self.press(action); }
      function up(e) { if (e && e.preventDefault) e.preventDefault(); self.release(action); }
      if (window.PointerEvent && el.addEventListener) {
        el.addEventListener('pointerdown', down, false);
        el.addEventListener('pointerup', up, false);
        el.addEventListener('pointerleave', up, false);
        el.addEventListener('pointercancel', up, false);
      } else {
        if (el.addEventListener) {
          el.addEventListener('mousedown', down, false);
          el.addEventListener('mouseup', up, false);
          el.addEventListener('mouseleave', up, false);
          el.addEventListener('touchstart', down, false);
          el.addEventListener('touchend', up, false);
          el.addEventListener('touchcancel', up, false);
        }
      }
    }
    var pad = root.querySelector('.dpad') || root;
    bind(pad.querySelector('.up'), 'up');
    bind(pad.querySelector('.down'), 'down');
    bind(pad.querySelector('.left'), 'left');
    bind(pad.querySelector('.right'), 'right');
    bind(root.querySelector('#btn-confirm'), 'confirm');
    bind(root.querySelector('#btn-cancel'), 'cancel');
  };

  WK.Input = Input;
})();
