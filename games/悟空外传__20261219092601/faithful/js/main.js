/* 悟空外传 · 忠实版启动入口：WK.Game.boot(canvas) */
(function () {
  'use strict';
  var WK = window.WK = window.WK || {};

  function fitCanvas(canvas) {
    var availW = Math.min(window.innerWidth || 960, 1000) - 32;
    var availH = (window.innerHeight || 800) - 150;
    var scale = Math.max(1, Math.floor(Math.min(availW / 320, availH / 224)));
    canvas.style.width = (320 * scale) + 'px';
    canvas.style.height = (224 * scale) + 'px';
  }

  WK.Game = {
    boot: function (canvas) {
      if (typeof canvas === 'string') canvas = document.getElementById(canvas);
      if (!canvas) throw new Error('WK.Game.boot: 找不到 canvas');
      if (canvas.__wkBooted) return canvas.__wkInstance;
      var core = new WK.Core();
      var renderer = new WK.Renderer(canvas);
      var input = new WK.Input();
      var audio = new WK.Audio();
      core.onMute = function () {
        var on = audio.toggleMute();
        if (!on) audio.stopBgm(); else audio.startBgm();
        var btn = document.getElementById('btn-mute');
        if (btn) btn.textContent = on ? '音效 开' : '音效 关';
      };
      input.bindTouch(document);
      fitCanvas(canvas);
      if (window.addEventListener) window.addEventListener('resize', function () { fitCanvas(canvas); }, false);

      var btnNew = document.getElementById('btn-new');
      var btnLoad = document.getElementById('btn-load');
      var btnSave = document.getElementById('btn-save');
      var btnMenu = document.getElementById('btn-menu');
      var btnTitle = document.getElementById('btn-title');
      if (btnNew) btnNew.addEventListener('click', function () { core.newGame(); audio.confirm(); });
      if (btnLoad) btnLoad.addEventListener('click', function () { if (!core.load()) core.showToast('没有存档'); audio.confirm(); });
      if (btnSave) btnSave.addEventListener('click', function () { core.save(); audio.confirm(); });
      if (btnMenu) btnMenu.addEventListener('click', function () {
        if (core.state.mode === 'play') core.openMenu(); else if (core.state.mode === 'menu') core.closeMenu();
      });
      if (btnTitle) btnTitle.addEventListener('click', function () { core.toTitle(); audio.cancel(); });

      var last = 0, lastMode = '', raf;
      function frame(t) {
        var dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
        last = t;
        input.update(dt);
        core.update(dt, input);
        if (core.state.mode !== lastMode) {
          if (core.state.mode === 'play') { audio.confirm(); audio.startBgm(); }
          else if (core.state.mode === 'battle') { audio.stopBgm(); audio.hit(); }
          else if (core.state.mode === 'title') audio.stopBgm();
          lastMode = core.state.mode;
        }
        renderer.render(core, dt);
        raf = (window.requestAnimationFrame || function (cb) { return setTimeout(function () { cb(Date.now()); }, 16); })(frame);
      }
      raf = (window.requestAnimationFrame || function (cb) { return setTimeout(function () { cb(Date.now()); }, 16); })(frame);

      var instance = {
        core: core, renderer: renderer, input: input, audio: audio,
        stop: function () { if (raf && window.cancelAnimationFrame) window.cancelAnimationFrame(raf); audio.stopBgm(); }
      };
      canvas.__wkBooted = true;
      canvas.__wkInstance = instance;
      return instance;
    }
  };

  window.addEventListener('load', function () {
    var c = document.getElementById('game');
    if (c && !c.__wkBooted) WK.Game.boot(c);
  });
})();
