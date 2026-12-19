/* 悟空外传 · 像素渲染器（16x16 tile，缺图时程序化生成 tileset） */
(function () {
  'use strict';
  var WK = window.WK = window.WK || {};

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function hash(str) {
    var h = 5381, i;
    str = String(str || '');
    for (i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  function Renderer(canvas, data) {
    this.canvas = canvas;
    this.ctx = (canvas && canvas.getContext) ? canvas.getContext('2d') : null;
    this.data = data;
    this.ts = 16;
    this.cols = Math.floor((canvas ? canvas.width : 416) / 16);
    this.rows = Math.floor((canvas ? canvas.height : 320) / 16);
    this.tileCache = {};
    this.spriteCache = {};
    this.time = 0;
  }

  Renderer.prototype.col = function (i) {
    var p = this.data.palette;
    return p[((i % p.length) + p.length) % p.length] || '#ffffff';
  };
  Renderer.prototype.makeCanvas = function (w, h) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  };
  Renderer.prototype.rect = function (ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x | 0, y | 0, Math.max(1, w | 0), Math.max(1, h | 0));
  };
  Renderer.prototype.txt = function (str, x, y, size, color, align, bold) {
    var ctx = this.ctx;
    ctx.font = (bold ? 'bold ' : '') + size + 'px "Microsoft YaHei", "SimHei", monospace';
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(String(str), x, y);
    ctx.textAlign = 'left';
  };
  Renderer.prototype.wrap = function (str, maxWidth, size) {
    var ctx = this.ctx, lines = [], line = '', chars, i, ch, test;
    ctx.font = (size || 14) + 'px "Microsoft YaHei", "SimHei", monospace';
    chars = String(str).split('');
    for (i = 0; i < chars.length; i++) {
      ch = chars[i];
      if (ch === '\n') { lines.push(line); line = ''; continue; }
      test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = ch; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines;
  };

  /* ---------- 程序化 tileset ---------- */
  Renderer.prototype.drawTile = function (ctx, id) {
    var c = this.col.bind(this), r = this.rect.bind(this), i;
    switch (Number(id)) {
      case 1: // 高草
        r(ctx, 0, 0, 16, 16, c(3));
        for (i = 0; i < 6; i++) {
          var gx = (i * 5 + 2) % 16, gy = (i * 7 + 3) % 16;
          r(ctx, gx, gy, 1, 4, c(i % 2 ? 4 : 2));
          r(ctx, gx + 1, gy + 2, 1, 2, c(4));
        }
        break;
      case 2: // 树
        r(ctx, 0, 0, 16, 16, c(3));
        r(ctx, 7, 8, 3, 8, c(5));
        r(ctx, 3, 2, 10, 8, c(2));
        r(ctx, 2, 4, 12, 5, c(2));
        r(ctx, 4, 2, 8, 3, c(4));
        r(ctx, 5, 5, 3, 2, c(4));
        r(ctx, 10, 7, 2, 2, c(4));
        break;
      case 3: // 水
        r(ctx, 0, 0, 16, 16, c(8));
        for (i = 0; i < 3; i++) {
          r(ctx, (i * 6 + 1) % 16, (i * 5 + 3) % 16, 4, 1, c(9));
          r(ctx, (i * 7 + 5) % 16, (i * 6 + 9) % 16, 3, 1, c(10));
        }
        break;
      case 4: // 墙
        r(ctx, 0, 0, 16, 16, c(11));
        r(ctx, 0, 0, 16, 1, c(1));
        r(ctx, 0, 7, 16, 1, c(1));
        r(ctx, 0, 15, 16, 1, c(1));
        r(ctx, 7, 0, 1, 7, c(1));
        r(ctx, 3, 8, 1, 7, c(1));
        r(ctx, 12, 8, 1, 7, c(1));
        r(ctx, 1, 2, 5, 4, c(12));
        r(ctx, 9, 10, 5, 4, c(12));
        break;
      case 5: // 洞
        r(ctx, 0, 0, 16, 16, c(11));
        r(ctx, 2, 2, 12, 12, c(12));
        r(ctx, 4, 4, 8, 11, c(0));
        r(ctx, 6, 6, 4, 9, c(1));
        break;
      case 6: // 道路
        r(ctx, 0, 0, 16, 16, c(7));
        for (i = 0; i < 5; i++) r(ctx, (i * 7 + 3) % 16, (i * 5 + 4) % 16, 1, 1, c(6));
        break;
      case 7: // 宝箱
        r(ctx, 0, 0, 16, 16, c(3));
        r(ctx, 2, 5, 12, 9, c(5));
        r(ctx, 2, 4, 12, 3, c(6));
        r(ctx, 2, 7, 12, 1, c(13));
        r(ctx, 7, 7, 2, 4, c(13));
        r(ctx, 3, 13, 10, 1, c(1));
        break;
      case 8: // 楼梯
        r(ctx, 0, 0, 16, 16, c(11));
        for (i = 0; i < 4; i++) {
          r(ctx, 1 + i, 2 + i * 3, 14 - i * 2, 2, c(12));
          r(ctx, 1 + i, 4 + i * 3, 14 - i * 2, 1, c(1));
        }
        break;
      case 9: // 桥
        r(ctx, 0, 0, 16, 16, c(8));
        r(ctx, 1, 3, 14, 10, c(6));
        for (i = 0; i < 4; i++) r(ctx, 1, 4 + i * 3, 14, 1, c(7));
        r(ctx, 1, 2, 14, 1, c(5));
        r(ctx, 1, 13, 14, 1, c(5));
        break;
      case 10: // 花
        r(ctx, 0, 0, 16, 16, c(3));
        r(ctx, 3, 4, 1, 3, c(2)); r(ctx, 3, 3, 3, 3, c(14));
        r(ctx, 10, 9, 1, 3, c(2)); r(ctx, 10, 8, 3, 3, c(13));
        r(ctx, 6, 12, 1, 2, c(2)); r(ctx, 6, 11, 3, 3, c(15));
        break;
      case 11: // 石
        r(ctx, 0, 0, 16, 16, c(3));
        r(ctx, 3, 5, 10, 8, c(11));
        r(ctx, 4, 4, 8, 8, c(12));
        r(ctx, 5, 5, 5, 3, c(15));
        r(ctx, 10, 10, 3, 2, c(11));
        break;
      default: // 0 空/草地
        r(ctx, 0, 0, 16, 16, c(2));
        for (i = 0; i < 5; i++) r(ctx, (i * 6 + 2) % 16, (i * 7 + 5) % 16, 1, 1, c(3));
        break;
    }
  };

  Renderer.prototype.tileCanvas = function (id) {
    var key = 'tile_' + id, c, ctx;
    if (this.tileCache[key]) return this.tileCache[key];
    c = this.makeCanvas(16, 16);
    if (!c) return null;
    ctx = c.getContext('2d');
    this.drawTile(ctx, id);
    this.tileCache[key] = c;
    return c;
  };

  Renderer.prototype.rgbaCanvas = function (rgba) {
    var c, ctx, bin, arr, i, h, key = 'rgba_' + rgba.length + '_' + hash(rgba.slice(0, 32));
    if (this.tileCache[key]) return this.tileCache[key];
    if (typeof atob !== 'function' || typeof ImageData === 'undefined') return null;
    try {
      bin = atob(rgba);
      if (bin.length < 16 * 16 * 4) return null;
      h = Math.floor(bin.length / (16 * 4));
      arr = new Uint8ClampedArray(16 * h * 4);
      for (i = 0; i < arr.length; i++) arr[i] = bin.charCodeAt(i);
      c = this.makeCanvas(16, h);
      if (!c) return null;
      ctx = c.getContext('2d');
      ctx.putImageData(new ImageData(arr, 16, h), 0, 0);
      this.tileCache[key] = c;
      return c;
    } catch (e) { return null; }
  };

  Renderer.prototype.tileFor = function (mapId, id) {
    var set = this.data.tiles && this.data.tiles[mapId], atlas, c, ctx;
    if (set && set.rgba) {
      atlas = this.rgbaCanvas(set.rgba);
      if (atlas) {
        if (atlas.height >= 16 * 12) {
          c = this.makeCanvas(16, 16);
          if (c) {
            ctx = c.getContext('2d');
            ctx.drawImage(atlas, 0, Math.min(id, Math.floor(atlas.height / 16) - 1) * 16, 16, 16, 0, 0, 16, 16);
            return c;
          }
        }
        return atlas;
      }
    }
    return this.tileCanvas(id);
  };

  /* ---------- 角色与妖怪 ---------- */
  Renderer.prototype.drawHumanoid = function (ctx, x, y, scale, opts) {
    var r = this.rect.bind(this), c = this.col.bind(this), s = scale;
    var robe = opts.robe, skin = opts.skin || 7, hair = opts.hair || 0, band = opts.band;
    r(ctx, x + 3 * s, y + 14 * s, 10 * s, 2 * s, 'rgba(0,0,0,.35)');
    r(ctx, x + 4 * s, y + 10 * s, 3 * s, 5 * s, c(1));
    r(ctx, x + 9 * s, y + 10 * s, 3 * s, 5 * s, c(1));
    r(ctx, x + 3 * s, y + 6 * s, 10 * s, 6 * s, c(robe));
    r(ctx, x + 2 * s, y + 7 * s, 2 * s, 5 * s, c(skin));
    r(ctx, x + 12 * s, y + 7 * s, 2 * s, 5 * s, c(skin));
    r(ctx, x + 4 * s, y + 2 * s, 8 * s, 6 * s, c(skin));
    r(ctx, x + 4 * s, y + 1 * s, 8 * s, 2 * s, c(hair));
    if (band !== undefined) {
      r(ctx, x + 3 * s, y + 2 * s, 10 * s, 2 * s, c(band));
      r(ctx, x + 7 * s, y, 2 * s, 3 * s, c(band));
    }
    r(ctx, x + 6 * s, y + 4 * s, 1 * s, 1 * s, c(0));
    r(ctx, x + 9 * s, y + 4 * s, 1 * s, 1 * s, c(0));
    if (opts.staff) {
      r(ctx, x + 14 * s, y + 1 * s, s, 14 * s, c(6));
      r(ctx, x + 13 * s, y + 1 * s, 3 * s, s, c(13));
    }
  };
  Renderer.prototype.drawMonster = function (ctx, x, y, scale, kind) {
    var r = this.rect.bind(this), c = this.col.bind(this), s = scale, h = hash(kind);
    r(ctx, x + 2 * s, y + 13 * s, 12 * s, 2 * s, 'rgba(0,0,0,.35)');
    if (kind === 'wolf' || h % 4 === 0) {
      r(ctx, x + 2 * s, y + 7 * s, 11 * s, 6 * s, c(11));
      r(ctx, x + 10 * s, y + 3 * s, 5 * s, 6 * s, c(12));
      r(ctx, x + 13 * s, y + 2 * s, 2 * s, 3 * s, c(12));
      r(ctx, x + 2 * s, y + 4 * s, 2 * s, 4 * s, c(12));
      r(ctx, x + 3 * s, y + 13 * s, 2 * s, 2 * s, c(11));
      r(ctx, x + 10 * s, y + 13 * s, 2 * s, 2 * s, c(11));
      r(ctx, x + 12 * s, y + 5 * s, 1 * s, 1 * s, c(14));
    } else if (kind === 'slime' || h % 4 === 1) {
      r(ctx, x + 2 * s, y + 8 * s, 12 * s, 7 * s, c(9));
      r(ctx, x + 4 * s, y + 6 * s, 8 * s, 3 * s, c(10));
      r(ctx, x + 6 * s, y + 9 * s, 2 * s, 2 * s, c(0));
      r(ctx, x + 10 * s, y + 9 * s, 2 * s, 2 * s, c(0));
      r(ctx, x + 3 * s, y + 13 * s, 10 * s, 1 * s, c(8));
    } else if (kind === 'yaksha' || h % 4 === 2) {
      r(ctx, x + 3 * s, y + 5 * s, 10 * s, 10 * s, c(14));
      r(ctx, x + 4 * s, y + 2 * s, 8 * s, 5 * s, c(14));
      r(ctx, x + 3 * s, y, 2 * s, 4 * s, c(13));
      r(ctx, x + 11 * s, y, 2 * s, 4 * s, c(13));
      r(ctx, x + 6 * s, y + 4 * s, 1 * s, 2 * s, c(0));
      r(ctx, x + 10 * s, y + 4 * s, 1 * s, 2 * s, c(0));
      r(ctx, x + 6 * s, y + 8 * s, 4 * s, 1 * s, c(15));
    } else {
      r(ctx, x + 3 * s, y + 4 * s, 10 * s, 11 * s, c(2));
      r(ctx, x + 4 * s, y + 2 * s, 8 * s, 4 * s, c(4));
      r(ctx, x + 6 * s, y + 7 * s, 2 * s, 2 * s, c(14));
      r(ctx, x + 10 * s, y + 7 * s, 2 * s, 2 * s, c(14));
      r(ctx, x + 5 * s, y + 12 * s, 6 * s, 1 * s, c(0));
    }
  };
  Renderer.prototype.drawNPC = function (ctx, npc, x, y) {
    var h = hash(npc.sprite || npc.dialogue || 'npc');
    var robes = [9, 10, 12, 14, 13, 8];
    this.drawHumanoid(ctx, x, y, 1, {
      robe: robes[h % robes.length],
      skin: 7,
      hair: h % 3 === 0 ? 11 : 0
    });
  };
  Renderer.prototype.drawPlayer = function (ctx, x, y) {
    this.drawHumanoid(ctx, x, y, 1, { robe: 14, skin: 7, hair: 0, band: 13, staff: true });
  };

  /* ---------- 各模式绘制 ---------- */
  Renderer.prototype.render = function (core, dt) {
    if (!this.ctx) return;
    this.time += dt || 0;
    var ctx = this.ctx, s = core.state;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#05080f';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (!s) return;
    if (s.mode === 'title') { this.drawTitle(core); return; }
    this.drawWorld(core);
    this.drawHud(core);
    if (s.mode === 'dialogue') this.drawDialogue(core);
    else if (s.mode === 'menu') this.drawMenu(core);
    else if (s.mode === 'battle') this.drawBattle(core);
    else if (s.mode === 'ending') this.drawEnding(core);
    else if (s.mode === 'gameover') this.drawGameOver(core);
    if (core.toast) this.drawToast(core.toast);
  };

  Renderer.prototype.drawWorld = function (core) {
    var ctx = this.ctx, s = core.state, m = core.map(), camX = 0, camY = 0, x, y, tx, ty, id, img, i, ev;
    if (!m) return;
    if (m.w > this.cols) camX = clamp(s.pos.x - Math.floor(this.cols / 2), 0, m.w - this.cols);
    if (m.h > this.rows - 2) camY = clamp(s.pos.y - Math.floor((this.rows - 2) / 2), 0, m.h - (this.rows - 2));
    for (y = 0; y < this.rows; y++) {
      for (x = 0; x < this.cols; x++) {
        tx = x + camX; ty = y + camY;
        id = core.tileAt(m, tx, ty);
        img = this.tileFor(s.mapId, id);
        if (img) ctx.drawImage(img, x * 16, y * 16, 16, 16);
        else this.rect(ctx, x * 16, y * 16, 16, 16, this.col(id === 2 ? 2 : 3));
      }
    }
    // 未完成的事件提示
    for (i = 0; i < this.data.events.length; i++) {
      ev = this.data.events[i];
      if (ev.map !== s.mapId) continue;
      if (ev.once && s.flags['event_' + ev.id]) continue;
      x = (num(ev.x, 0) - camX) * 16; y = (num(ev.y, 0) - camY) * 16;
      if (x < -16 || y < -16 || x > this.canvas.width || y > this.canvas.height) continue;
      if (Math.sin(this.time * 3 + i) > 0) {
        this.rect(ctx, x + 6, y + 3, 4, 4, this.col(13));
        this.rect(ctx, x + 7, y + 2, 2, 6, this.col(13));
      }
    }
    for (i = 0; i < m.npcs.length; i++) {
      x = (num(m.npcs[i].x, 0) - camX) * 16; y = (num(m.npcs[i].y, 0) - camY) * 16;
      this.drawNPC(ctx, m.npcs[i], x, y);
    }
    this.drawPlayer(ctx, (s.pos.x - camX) * 16, (s.pos.y - camY) * 16);
    function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  };

  Renderer.prototype.drawHud = function (core) {
    var ctx = this.ctx, s = core.state, p = s.party[0] || { name: '?', hp: 0, maxHp: 1, mp: 0, maxMp: 1, level: 1 }, m = core.map();
    ctx.fillStyle = 'rgba(5,9,20,.86)';
    ctx.fillRect(0, 0, this.canvas.width, 28);
    ctx.fillStyle = '#2d3c72';
    ctx.fillRect(0, 27, this.canvas.width, 1);
    this.txt(p.name + ' Lv.' + p.level, 8, 6, 12, this.col(13), 'left', true);
    this.txt('HP', 88, 6, 11, '#4ade80');
    this.rect(ctx, 110, 7, 72, 9, '#1b2438');
    this.rect(ctx, 110, 7, Math.round(72 * clamp(p.hp / p.maxHp, 0, 1)), 9, '#4ade80');
    this.txt(p.hp + '/' + p.maxHp, 128, 16, 9, '#d6ffe6');
    this.txt('MP', 190, 6, 11, '#60a5fa');
    this.rect(ctx, 212, 7, 56, 9, '#1b2438');
    this.rect(ctx, 212, 7, Math.round(56 * clamp(p.mp / p.maxMp, 0, 1)), 9, '#60a5fa');
    var label = (m ? m.chapter + ' · ' + m.name : '') + '   金 ' + s.gold;
    this.txt(label, this.canvas.width - 8, 8, 11, '#cbd5f5', 'right');
  };

  Renderer.prototype.drawDialogue = function (core) {
    var ctx = this.ctx, s = core.state, dg = s.dialogue, W = this.canvas.width, top = this.canvas.height - 88;
    if (!dg || !dg.lines || !dg.lines.length) return;
    var line = dg.lines[clamp(dg.index, 0, dg.lines.length - 1)];
    ctx.fillStyle = 'rgba(4,8,18,.94)';
    ctx.fillRect(8, top, W - 16, 80);
    ctx.strokeStyle = this.col(13); ctx.lineWidth = 2;
    ctx.strokeRect(8, top, W - 16, 80);
    if (line.who) {
      ctx.fillStyle = this.col(13);
      ctx.fillRect(16, top - 10, Math.min(120, 22 + line.who.length * 13), 20);
      this.txt(line.who, 22, top - 8, 12, '#201400', 'left', true);
    }
    var lines = this.wrap(line.text, W - 52, 15);
    for (var i = 0; i < Math.min(lines.length, 3); i++) this.txt(lines[i], 22, top + 14 + i * 20, 15, '#e8eefc');
    if (Math.sin(this.time * 5) > 0) this.txt('▼', W - 26, top + 62, 12, this.col(13));
  };

  Renderer.prototype.drawMenu = function (core) {
    var ctx = this.ctx, s = core.state, W = this.canvas.width, H = this.canvas.height, items = core.menuItems(), i;
    ctx.fillStyle = 'rgba(4,8,18,.93)'; ctx.fillRect(16, 16, W - 32, H - 32);
    ctx.strokeStyle = this.col(13); ctx.lineWidth = 2; ctx.strokeRect(16, 16, W - 32, H - 32);
    this.txt('菜 单', 34, 30, 20, this.col(13), 'left', true);
    var tabs = ['道具', '装备', '队伍', '存档'], tabX;
    for (i = 0; i < tabs.length; i++) {
      tabX = 120 + i * 70;
      ctx.fillStyle = i === s.menuTab ? this.col(13) : '#1d2947';
      ctx.fillRect(tabX, 30, 64, 26);
      this.txt(tabs[i], tabX + 32, 36, 13, i === s.menuTab ? '#241500' : '#a9b6dc', 'center', i === s.menuTab);
    }
    for (i = 0; i < Math.min(items.length, 9); i++) {
      var y = 74 + i * 23, sel = i === s.menuIndex;
      if (sel) { ctx.fillStyle = '#26345f'; ctx.fillRect(30, y - 2, W - 60, 21); }
      this.txt((sel ? '▶ ' : '  ') + items[i].label, 38, y, 13, sel ? this.col(13) : '#dbe4ff');
    }
    var detail = items[clamp(s.menuIndex, 0, items.length - 1)];
    this.txt(detail ? detail.detail : '', 34, H - 62, 12, '#96a4cc');
    this.txt('← → 切换分页  ↑ ↓ 选择  J 确认  K 返回', 34, H - 38, 11, '#7180a8');
  };

  Renderer.prototype.drawBattle = function (core) {
    var ctx = this.ctx, s = core.state, b = s.battle, W = this.canvas.width, H = this.canvas.height;
    if (!b) return;
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#1a1230'); g.addColorStop(1, '#080c18');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#241a3e'; ctx.fillRect(0, 150, W, H - 150);
    ctx.fillStyle = '#312451'; ctx.fillRect(0, 150, W, 3);
    var live = core.aliveEnemies(), i, x, y, hpw, targetIdx = -1;
    if (b.phase === 'target') {
      var t = live[clamp(b.menuIndex, 0, live.length - 1)];
      targetIdx = b.enemies.indexOf(t);
    }
    for (i = 0; i < b.enemies.length; i++) {
      var e = b.enemies[i];
      if (e.hp <= 0) continue;
      x = 36 + i * Math.min(120, (W - 80) / Math.max(1, b.enemies.length));
      y = 46 + (i % 2) * 12;
      if (targetIdx === i) { ctx.strokeStyle = this.col(13); ctx.lineWidth = 2; ctx.strokeRect(x - 4, y - 4, 56, 56); }
      this.drawMonster(ctx, x, y, 3, e.sprite || e.id);
      hpw = Math.round(52 * clamp(e.hp / e.maxHp, 0, 1));
      this.rect(ctx, x, y + 54, 52, 6, '#2a1520');
      this.rect(ctx, x, y + 54, hpw, 6, '#f87171');
      this.txt(e.name + ' ' + e.hp, x + 26, y + 62, 10, '#ffd9d9', 'center');
    }
    ctx.fillStyle = 'rgba(4,8,18,.8)'; ctx.fillRect(8, 8, 200, 62);
    var log = b.log.slice(-3);
    for (i = 0; i < log.length; i++) this.txt(log[i], 14, 13 + i * 16, 11, '#cbd5f5');
    var p = s.party[0], py = 176;
    this.txt(p.name + ' Lv.' + p.level, 16, py, 13, this.col(13), 'left', true);
    this.rect(ctx, 16, py + 20, 130, 10, '#1b2438');
    this.rect(ctx, 16, py + 20, Math.round(130 * clamp(p.hp / p.maxHp, 0, 1)), 10, '#4ade80');
    this.txt('HP ' + p.hp + '/' + p.maxHp, 20, py + 21, 9, '#04140a', 'left', true);
    this.rect(ctx, 16, py + 34, 130, 10, '#1b2438');
    this.rect(ctx, 16, py + 34, Math.round(130 * clamp(p.mp / p.maxMp, 0, 1)), 10, '#60a5fa');
    this.txt('MP ' + p.mp + '/' + p.maxMp, 20, py + 35, 9, '#041028', 'left', true);
    var bx = W - 178, by = 180, n = core.battleCount(), cols = 2, rows = Math.ceil(n / cols);
    ctx.fillStyle = 'rgba(4,8,18,.92)'; ctx.fillRect(bx - 8, by - 8, 170, Math.max(78, rows * 30 + 26));
    ctx.strokeStyle = this.col(13); ctx.lineWidth = 1; ctx.strokeRect(bx - 8, by - 8, 170, Math.max(78, rows * 30 + 26));
    var title = b.phase === 'select' ? '选择行动' : b.phase === 'target' ? '选择目标' : b.phase === 'skill' ? '选择技能' : '选择道具';
    this.txt(title, bx, by - 2, 12, this.col(13), 'left', true);
    for (i = 0; i < n; i++) {
      var cx = bx + (i % cols) * 82, cy = by + 20 + Math.floor(i / cols) * 28, sel = i === b.menuIndex;
      ctx.fillStyle = sel ? this.col(13) : '#1d2947'; ctx.fillRect(cx, cy, 78, 24);
      this.txt(core.battleLabel(i).slice(0, 9), cx + 39, cy + 6, 11, sel ? '#241500' : '#dbe4ff', 'center', sel);
    }
    if (b.phase === 'enemy') this.txt(b.enemies[b.order[b.turn % b.order.length].index].name + ' 行动中…', W / 2, 140, 13, '#ff9f9f', 'center');
  };

  Renderer.prototype.drawEnding = function (core) {
    var ctx = this.ctx, s = core.state, W = this.canvas.width, H = this.canvas.height;
    ctx.fillStyle = 'rgba(4,8,18,.93)'; ctx.fillRect(0, 0, W, H);
    this.txt('终 章', W / 2, 60, 26, this.col(13), 'center', true);
    var lines = this.wrap(s.endingText, W - 80, 16);
    for (var i = 0; i < Math.min(lines.length, 8); i++) this.txt(lines[i], W / 2, 120 + i * 26, 16, '#e8eefc', 'center');
    if (Math.sin(this.time * 4) > 0) this.txt('按 J / 空格 继续', W / 2, H - 46, 13, this.col(13), 'center');
  };

  Renderer.prototype.drawGameOver = function (core) {
    var ctx = this.ctx, W = this.canvas.width, H = this.canvas.height;
    ctx.fillStyle = 'rgba(30,4,10,.9)'; ctx.fillRect(0, 0, W, H);
    this.txt('GAME OVER', W / 2, H / 2 - 40, 34, '#f87171', 'center', true);
    this.txt('师徒四人，来日再战', W / 2, H / 2 + 12, 15, '#ffd9d9', 'center');
    if (Math.sin(this.time * 4) > 0) this.txt('按 J / 空格 返回标题', W / 2, H - 60, 13, this.col(13), 'center');
  };

  Renderer.prototype.drawTitle = function (core) {
    var ctx = this.ctx, W = this.canvas.width, H = this.canvas.height, d = this.data, i, x, y;
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#101a38'); g.addColorStop(1, '#05080f');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (i = 0; i < 46; i++) {
      x = (i * 97 + Math.floor(this.time * (6 + i % 5))) % W;
      y = (i * 53 + 17) % 180;
      this.rect(ctx, x, y, i % 4 === 0 ? 2 : 1, 1, i % 3 === 0 ? this.col(13) : '#5b6b9a');
    }
    ctx.fillStyle = '#0d1730';
    ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, 230); ctx.lineTo(90, 170); ctx.lineTo(170, 240); ctx.lineTo(260, 150); ctx.lineTo(360, 235); ctx.lineTo(W, 180); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    this.txt(d.meta.title || '悟空外传', W / 2, 62, 40, this.col(13), 'center', true);
    ctx.fillStyle = '#5c3d00';
    ctx.fillRect(W / 2 - 92, 108, 184, 2);
    this.txt('WUKONG SIDE STORY', W / 2, 118, 12, '#9fb0d8', 'center');
    var opts = ['新的旅程', '继续冒险', '关于本作'];
    for (i = 0; i < opts.length; i++) {
      y = 168 + i * 34;
      var sel = i === core.state.titleIndex;
      if (sel) {
        ctx.fillStyle = 'rgba(255,209,102,.16)'; ctx.fillRect(W / 2 - 82, y - 6, 164, 28);
        ctx.strokeStyle = this.col(13); ctx.lineWidth = 1; ctx.strokeRect(W / 2 - 82, y - 6, 164, 28);
      }
      this.txt((sel ? '◀ ' : '  ') + opts[i] + (sel ? ' ▶' : ''), W / 2, y, 16, sel ? this.col(13) : '#a9b6dc', 'center', sel);
    }
    this.txt('版本 ' + (d.meta.version || '1.0') + ' · 数据驱动复刻', W / 2, H - 34, 11, '#7180a8', 'center');
  };

  Renderer.prototype.drawToast = function (toast) {
    var ctx = this.ctx, W = this.canvas.width, text = toast.text;
    ctx.font = '13px "Microsoft YaHei", "SimHei", monospace';
    var w = Math.min(W - 40, ctx.measureText(text).width + 28), x = (W - w) / 2, y = 36;
    ctx.fillStyle = 'rgba(4,8,18,.94)'; ctx.fillRect(x, y, w, 30);
    ctx.strokeStyle = this.col(13); ctx.lineWidth = 1; ctx.strokeRect(x, y, w, 30);
    this.txt(text, W / 2, y + 8, 13, '#ffe6a8', 'center');
  };

  WK.Renderer = Renderer;
})();
