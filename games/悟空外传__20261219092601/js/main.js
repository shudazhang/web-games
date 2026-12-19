/* 悟空外传 · 启动入口：WK.Game.boot(canvas, data) */
(function () {
  'use strict';
  var WK = window.WK = window.WK || {};

  WK.Game = {
    boot: function (canvas, data) {
      if (typeof canvas === 'string') canvas = document.getElementById(canvas);
      if (!canvas) throw new Error('WK.Game.boot: 找不到 canvas');
      if (canvas.__wkBooted) return canvas.__wkInstance;
      var payload = data || window.WK_DATA || WK.defaultData();
      var core = new WK.Core(payload);
      var renderer = new WK.Renderer(canvas, core.data);
      var input = new WK.Input();
      var audio = new WK.Audio();
      core.audio = audio;
      core.muteButton = document.getElementById ? document.getElementById('btn-mute') : null;
      if (core.muteButton) core.muteButton.textContent = '音效 开';
      input.bindTouch(document);

      if (document.getElementById) {
        var btnMenu = document.getElementById('btn-menu');
        var btnTitle = document.getElementById('btn-title');
        var btnMute = document.getElementById('btn-mute');
        if (btnMenu) btnMenu.addEventListener('click', function () { input.inject('menu'); });
        if (btnTitle) btnTitle.addEventListener('click', function () { core.toTitle(); });
        if (btnMute) btnMute.addEventListener('click', function () { core.handleAction('mute'); });
      }

      var last = 0, lastMode = '', raf;
      function frame(t) {
        var dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
        last = t;
        input.update(dt);
        core.update(dt, input);
        if (core.state.mode !== lastMode) {
          if (core.state.mode === 'play') {
            var m = core.map();
            audio.playBgm(m && m.music ? m.music : 0);
          } else if (core.state.mode === 'title' || core.state.mode === 'gameover' || core.state.mode === 'ending' || core.state.mode === 'battle') {
            audio.stopBgm();
          }
          lastMode = core.state.mode;
        }
        renderer.render(core, dt);
        raf = (window.requestAnimationFrame || function (cb) { return setTimeout(function () { cb(Date.now()); }, 16); })(frame);
      }
      if (window.requestAnimationFrame) raf = window.requestAnimationFrame(frame);
      else raf = setTimeout(function () { frame(Date.now()); }, 16);

      var instance = { core: core, renderer: renderer, input: input, audio: audio, stop: function () {
        if (raf && window.cancelAnimationFrame) window.cancelAnimationFrame(raf);
        audio.stopBgm();
      } };
      canvas.__wkBooted = true;
      canvas.__wkInstance = instance;
      return instance;
    }
  };

  if (typeof document !== 'undefined' && window.addEventListener) {
    window.addEventListener('load', function () {
      var c = document.getElementById ? document.getElementById('game') : null;
      if (c && !c.__wkBooted) WK.Game.boot(c);
    });
  }
})();
