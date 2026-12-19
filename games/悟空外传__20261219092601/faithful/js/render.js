/* 悟空外传 · 忠实版渲染器：320x224 原生画布，8x8 原版图块，整数放大由 CSS 负责。 */
(function () {
  'use strict';
  var WK = window.WK = window.WK || {};
  var TILE = 8, VIEW_W = 320, VIEW_H = 224;

  function Renderer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.atlasImg = new Image();
    this.titleImg = new Image();
    this.atlasImg.src = 'data/atlas.png';
    this.titleImg.src = 'data/title.png';
    this.atlasReady = false;
    var self = this;
    this.atlasImg.onload = function () { self.atlasReady = true; };
  }

  Renderer.prototype.text = function (str, x, y, color, size) {
    var c = this.ctx;
    c.font = (size || 8) + 'px "SimSun","宋体",monospace';
    c.textBaseline = 'top';
    c.fillStyle = color || '#ffffff';
    c.fillText(str, x, y);
  };

  Renderer.prototype.tile = function (id, px, py) {
    if (id < 0 || !this.atlasImg || !this.atlasReady) return;
    var a = window.WK_ATLAS;
    var t = a && a.tiles && a.tiles[id];
    if (!t) return;
    this.ctx.drawImage(this.atlasImg, t.x, t.y, TILE, TILE, px, py, TILE, TILE);
  };

  Renderer.prototype.drawGrid = function (grid, allowedIds) {
    if (!grid || !grid.length) return;
    // 仅采样 atlas 的 uiTiles / battleTiles 列表中的 id（由关卡数据保证一致）
    var allowed = null;
    if (allowedIds && allowedIds.length) {
      allowed = Object.create(null);
      for (var i = 0; i < allowedIds.length; i++) allowed[allowedIds[i]] = true;
    }
    for (var y = 0; y < grid.length; y++) {
      var row = grid[y];
      for (var x = 0; x < row.length; x++) {
        var id = row[x];
        if (id >= 0 && (!allowed || allowed[id])) this.tile(id, x * TILE, y * TILE);
      }
    }
  };

  Renderer.prototype.drawSprite = function (sprite, ox, oy) {
    if (!sprite || !sprite.tileIds) return;
    var w = sprite.w || 1;
    for (var i = 0; i < sprite.tileIds.length; i++) {
      var col = i % w, row = Math.floor(i / w);
      this.tile(sprite.tileIds[i], ox + col * TILE, oy + row * TILE);
    }
  };

  Renderer.prototype.findPlayerSprite = function (mp) {
    var list = mp && mp.sprites;
    if (!list) return null;
    for (var i = 0; i < list.length; i++) if (list[i].kind === 'player') return list[i];
    return null;
  };

  Renderer.prototype.drawMap = function (core) {
    var mp = core.map(); if (!mp) return;
    var c = this.ctx;
    c.fillStyle = '#000000';
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    for (var y = 0; y < mp.h; y++) {
      for (var x = 0; x < mp.w; x++) {
        var id = mp.tiles[y][x];
        if (id >= 0) this.tile(id, x * TILE, y * TILE);
      }
    }
    // static sprites (markers / chest), skip player (drawn dynamically)
    var list = mp.sprites || [];
    for (var s = 0; s < list.length; s++) {
      if (list[s].kind === 'player') continue;
      this.drawSprite(list[s], list[s].x * TILE, list[s].y * TILE);
    }
    // player anchored so feet align with current tile
    var ps = this.findPlayerSprite(mp);
    var p = core.state.player;
    if (ps) {
      var ox = (p.x - Math.floor(ps.w / 2)) * TILE;
      var oy = (p.y - ps.h + 1) * TILE;
      this.drawSprite(ps, ox, oy);
    } else {
      c.fillStyle = '#ffd166';
      c.fillRect(p.x * TILE + 1, p.y * TILE + 1, 6, 6);
    }
  };

  Renderer.prototype.drawDialog = function (core) {
    var d = core.state.dialog; if (!d) return;
    var c = this.ctx;
    var bx = 6, by = 154, bw = 308, bh = 64;
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillRect(bx + 2, by + 2, bw, bh);
    c.fillStyle = '#0a1024';
    c.fillRect(bx, by, bw, bh);
    c.strokeStyle = '#f2c14e'; c.lineWidth = 1;
    c.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
    c.strokeStyle = '#8a5a1e';
    c.strokeRect(bx + 2.5, by + 2.5, bw - 5, bh - 5);
    var line = d.lines[d.index] || { who: '', text: '' };
    // speaker tab
    c.fillStyle = '#123a8c';
    c.fillRect(bx + 4, by - 6, Math.max(28, line.who.length * 8 + 8), 12);
    c.strokeStyle = '#f2c14e';
    c.strokeRect(bx + 4.5, by - 5.5, Math.max(28, line.who.length * 8 + 8) - 1, 11);
    this.text(line.who, bx + 8, by - 4, '#ffffff', 8);
    // body text with simple wrapping
    var maxChars = 35;
    var str = line.text || '';
    var lines = [];
    while (str.length > maxChars) { lines.push(str.slice(0, maxChars)); str = str.slice(maxChars); }
    if (str.length) lines.push(str);
    for (var i = 0; i < lines.length && i < 3; i++) this.text(lines[i], bx + 10, by + 12 + i * 12, '#ffffff', 8);
    // advance hint
    if ((core.frame % 40) < 24) this.text('▼', bx + bw - 16, by + bh - 12, '#f2c14e', 8);
  };

  Renderer.prototype.drawMenu = function (core) {
    var s = core.state;
    this.drawMap(core);
    var grids = window.WK_UI && window.WK_UI.menu;
    this.drawGrid(grids, window.WK_ATLAS && window.WK_ATLAS.uiTiles);
    // selection cursor over the four menu items
    var cy = 12 + s.menuSel * 12;
    if ((core.frame % 36) < 26) {
      this.text('▶', 3, cy, '#ffd166', 8);
    }
    var sub = s.menuSub;
    if (sub) {
      var c = this.ctx;
      c.fillStyle = 'rgba(0,0,0,0.88)';
      c.fillRect(104, 16, 200, 128);
      c.strokeStyle = '#f2c14e'; c.lineWidth = 1;
      c.strokeRect(104.5, 16.5, 199, 127);
      var x = 112, y = 26;
      if (sub.kind === 'status') {
        this.text('状 态', x, y, '#f2c14e', 8); y += 16;
        this.text('姓名：' + core.heroName(), x, y, '#fff', 8); y += 13;
        this.text('等级：L' + String(s.level).padStart(2, '0'), x, y, '#fff', 8); y += 13;
        this.text('体力：' + s.hp + ' / ' + s.maxHp, x, y, '#fff', 8); y += 13;
        this.text('法力：' + s.mp + ' / ' + s.maxMp, x, y, '#fff', 8); y += 13;
        this.text('经验：' + s.exp, x, y, '#fff', 8); y += 13;
        this.text('钱：' + String(s.gold).padStart(5, '0'), x, y, '#f2c14e', 8);
      } else if (sub.kind === 'items') {
        this.text('物 品', x, y, '#f2c14e', 8); y += 16;
        this.text('草药 x' + (s.items.herb || 0), x, y, (sub.sel === 0 ? '#ffd166' : '#fff'), 8); y += 13;
        this.text('恢复 15 点体力', x, y, '#9fd8f0', 8); y += 20;
        this.text('确认使用 / 取消返回', x, y, '#888', 8);
      } else if (sub.kind === 'skills') {
        this.text('法 术', x, y, '#f2c14e', 8); y += 16;
        this.text('横扫  耗灵力3', x, y, '#fff', 8); y += 13;
        this.text('战斗中造成较大伤害', x, y, '#9fd8f0', 8);
      } else {
        this.text('装 备', x, y, '#f2c14e', 8); y += 16;
        this.text('武器：' + s.weapon, x, y, '#fff', 8); y += 13;
        this.text('护甲：' + s.armor, x, y, '#fff', 8);
      }
    }
  };

  // 用原版 battleBgGrid 逐格采样 atlas，像素级还原整张 320x224 reference/battle.png，
  // 再用 battleSprites 覆盖敌人与主角立绘（可动画化的分离对象）。不再使用近似色填充。
  Renderer.prototype.drawBattleBackground = function () {
    var c = this.ctx;
    c.fillStyle = '#000000';
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    var atlas = window.WK_ATLAS;
    // 1) 原版全帧背景（含蓝天/云/远山/草地/左上指令框/底部队伍栏）
    var grid = atlas && atlas.battleBgGrid;
    if (grid && grid.length) {
      for (var y = 0; y < grid.length; y++) {
        for (var x = 0; x < grid[y].length; x++) {
          this.tile(grid[y][x], x * TILE, y * TILE);
        }
      }
    }
    // 2) 动态角色立绘：敌人与主角，坐标/尺寸单位为 8x8 格，tileIds 行优先
    var sprites = atlas && atlas.battleSprites;
    if (sprites) {
      for (var i = 0; i < sprites.length; i++) {
        var sp = sprites[i];
        this.drawSprite(sp, sp.x * TILE, sp.y * TILE);
      }
    }
  };

  Renderer.prototype.drawBattle = function (core) {
    var b = core.state.battle; if (!b) return;
    this.drawBattleBackground();
    var c = this.ctx;
    // 指令光标：仅在选择指令且闪烁亮帧时绘制（原版静态帧无光标）
    if (b.phase === 'command' && (core.frame % 36) < 26) {
      this.text('▶', 3, 14 + b.sel * 24, '#ffe066', 8);
    }
    // 战斗消息框：仅在对白计时期间短暂出现，空闲时画面即原版静态帧
    if (b.msgTimer > 0 && b.messages && b.messages.length) {
      c.fillStyle = 'rgba(8,12,32,0.82)';
      c.fillRect(124, 96, 188, 44);
      c.strokeStyle = '#f2c14e'; c.lineWidth = 1;
      c.strokeRect(124.5, 96.5, 187, 43);
      for (var i = 0; i < b.messages.length; i++) {
        this.text(b.messages[i], 130, 100 + i * 12, (i === b.messages.length - 1 ? '#fff' : '#9fd8f0'), 8);
      }
      var s = core.state;
      this.text('HP' + String(s.hp).padStart(4, '0') + '  MP' + String(s.mp).padStart(4, '0'), 130, 130, '#7cd8ff', 8);
    }
    if (b.phase === 'win' && (core.frame % 30) < 20) this.text('胜利！按确认继续', 120, 84, '#ffe066', 8);
    if (b.phase === 'lose' && (core.frame % 30) < 20) this.text('战败……按确认继续', 112, 84, '#ff8080', 8);
  };

  Renderer.prototype.drawToast = function (core) {
    if (!core.toast) return;
    var c = this.ctx;
    var w = core.toast.length * 8 + 16;
    var x = (VIEW_W - w) / 2;
    c.fillStyle = 'rgba(8,12,32,0.85)';
    c.fillRect(x, 4, w, 16);
    c.strokeStyle = '#f2c14e'; c.lineWidth = 1;
    c.strokeRect(x + 0.5, 4.5, w - 1, 15);
    this.text(core.toast, x + 8, 7, '#fff', 8);
  };

  Renderer.prototype.render = function (core, dt) {
    var c = this.ctx;
    c.imageSmoothingEnabled = false;
    var s = core.state;
    if (s.mode === 'title') {
      if (this.titleImg.complete && this.titleImg.naturalWidth) c.drawImage(this.titleImg, 0, 0, VIEW_W, VIEW_H);
      else { c.fillStyle = '#0b1020'; c.fillRect(0, 0, VIEW_W, VIEW_H); this.text('悟空外传', 120, 100, '#fff', 16); }
      if (core.hasSave() && (core.frame % 60) < 40) this.text('[确认]继续  [R]新游戏', 74, 210, '#f2c14e', 8);
    } else if (s.mode === 'menu') {
      this.drawMenu(core);
      this.drawToast(core);
    } else if (s.mode === 'battle') {
      this.drawBattle(core);
      this.drawToast(core);
    } else if (s.mode === 'gameover') {
      c.fillStyle = '#000'; c.fillRect(0, 0, VIEW_W, VIEW_H);
      this.text('悟 空 外 传', 112, 76, '#f2c14e', 16);
      this.text('战斗失败……', 116, 112, '#ff8080', 8);
      if ((core.frame % 40) < 26) this.text('按确认重新挑战', 104, 140, '#fff', 8);
    } else {
      this.drawMap(core);
      if (s.mode === 'dialog') this.drawDialog(core);
      this.drawToast(core);
    }
  };

  WK.Renderer = Renderer;
})();
