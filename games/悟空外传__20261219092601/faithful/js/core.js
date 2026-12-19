/* 悟空外传 · 忠实版核心运行时：状态机 / 地图 / 对话 / 菜单 / 回合战斗 / 存档
 * 纯数据驱动，消费 window.WK_ATLAS / window.WK_MAPS / window.WK_UI。 */
(function () {
  'use strict';
  var WK = window.WK = window.WK || {};
  var SAVE_KEY = 'wukong_faithful_save_v1';

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rnd(n) { return Math.floor(Math.random() * n); }

  var DIALOGUES = {
    intro: [
      { who: '旁白', text: '花果山灵石崩裂，石猴睁开了眼。' },
      { who: '旁白', text: '为寻长生之道，你踏上了西行的第一步。' }
    ],
    chest: [
      { who: '旁白', text: '箱中放着两株草药，正好疗伤。' },
      { who: '悟空', text: '收好了，前路也许用得上。' }
    ],
    save: [
      { who: '存档点', text: '蓝色的印记闪着微光。' },
      { who: '悟空', text: '在此记下进度吧。' }
    ],
    npc: [
      { who: '村人', text: '西行路远，妖怪出没，千万当心。' }
    ],
    bamboo: [
      { who: '旁白', text: '竹林深处传来窸窣声，似有妖气。' }
    ]
  };

  var ITEMS = {
    herb: { name: '草药', heal: 15, mp: 0, desc: '恢复 15 点体力。' }
  };

  var ENEMIES = {
    wolf: { name: '恶狼', hp: 22, atk: 9, def: 2, speed: 8, exp: 12, gold: 8 },
    slime: { name: '妖泥', hp: 16, atk: 7, def: 1, speed: 5, exp: 8, gold: 5 },
    yaksha: { name: '夜叉', hp: 45, atk: 14, def: 5, speed: 10, exp: 30, gold: 25 }
  };

  var ENCOUNTERS = {
    c1_bamboo: { rate: 0.06, pool: ['wolf', 'slime', 'yaksha'] },
    c1_riverbank: { rate: 0.07, pool: ['slime', 'wolf'] },
    c1_village: { rate: 0.0, pool: [] },
    c1_temple: { rate: 0.0, pool: [] }
  };

  // maps.json 中两张生成地图只有返回出口；运行时补上入口，保证四张地图都可达。
  var EXTRA_EXITS = {
    c1_village: [{ x: 5, y: 8, w: 1, h: 1, to: 'c1_temple', spawn: { x: 20, y: 22 } }],
    c1_bamboo: [{ x: 39, y: 20, w: 1, h: 2, to: 'c1_riverbank', spawn: { x: 4, y: 14 } }]
  };

  var MENU_ITEMS = ['装备', '法术', '物品', '状态'];
  var BATTLE_CMDS = ['攻击', '法术', '物品'];

  function Core() {
    this.atlas = window.WK_ATLAS;
    this.maps = (window.WK_MAPS && window.WK_MAPS.maps) || {};
    this.ui = window.WK_UI || { menu: [], battle: [], collision: {} };
    this.mapIds = Object.keys(this.maps);
    this.state = this.freshState();
    this.toast = null;
    this.toastTimer = 0;
    this.frame = 0;
  }

  Core.prototype.freshState = function () {
    return {
      mode: 'title',
      mapId: this.mapIds[0] || 'c1_village',
      player: { x: 0, y: 0, dir: 'down' },
      hp: 25, maxHp: 25, mp: 0, maxMp: 0,
      level: 1, exp: 0, gold: 50,
      items: { herb: 2 },
      weapon: '木剑', armor: '布衣',
      dialog: null,
      menuSel: 0, menuSub: null,
      battle: null,
      flags: {},
      steps: 0,
      ended: false
    };
  };

  Core.prototype.map = function () { return this.maps[this.state.mapId]; };
  Core.prototype.heroName = function () { return '孙悟空'; };

  Core.prototype.extraExits = function () { return EXTRA_EXITS[this.state.mapId] || []; };

  Core.prototype.collisionAt = function (x, y) {
    var grid = this.ui.collision && this.ui.collision[this.state.mapId];
    if (!grid || y < 0 || y >= 28 || x < 0 || x >= 40) return false;
    if (grid[y * 40 + x] === '1') return true;
    var extras = this.extraExits();
    for (var i = 0; i < extras.length; i++) {
      var e = extras[i];
      if (x >= e.x && x < e.x + e.w && y >= e.y && y < e.y + e.h) return true;
    }
    return false;
  };

  Core.prototype.hasSave = function () {
    try { return !!window.localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
  };

  Core.prototype.save = function () {
    var s = this.state;
    var data = {
      mapId: s.mapId, player: s.player, hp: s.hp, maxHp: s.maxHp, mp: s.mp, maxMp: s.maxMp,
      level: s.level, exp: s.exp, gold: s.gold, items: s.items, weapon: s.weapon, armor: s.armor,
      flags: s.flags, steps: s.steps
    };
    try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(data)); this.showToast('进度已保存'); }
    catch (e) { this.showToast('存档失败'); }
  };

  Core.prototype.load = function () {
    var raw;
    try { raw = window.localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
    if (!raw) return false;
    var data;
    try { data = JSON.parse(raw); } catch (e) { return false; }
    var s = this.state;
    s.mapId = this.maps[data.mapId] ? data.mapId : (this.mapIds[0] || 'c1_village');
    s.player = data.player || { x: 0, y: 0, dir: 'down' };
    s.hp = data.hp; s.maxHp = data.maxHp; s.mp = data.mp; s.maxMp = data.maxMp;
    s.level = data.level; s.exp = data.exp; s.gold = data.gold;
    s.items = data.items || { herb: 2 };
    s.weapon = data.weapon || '木剑'; s.armor = data.armor || '布衣';
    s.flags = data.flags || {}; s.steps = data.steps || 0;
    s.mode = 'play'; s.dialog = null; s.menuSel = 0; s.menuSub = null; s.battle = null;
    return true;
  };

  Core.prototype.newGame = function () {
    var fresh = this.freshState();
    fresh.mode = 'play';
    var mp = this.maps[fresh.mapId];
    fresh.player = { x: mp.spawn.x, y: mp.spawn.y, dir: 'down' };
    this.state = fresh;
    this.openDialog(DIALOGUES.intro, 'play');
  };

  Core.prototype.toTitle = function () {
    this.state.mode = 'title';
    this.state.dialog = null;
    this.state.menuSub = null;
    this.state.battle = null;
  };

  Core.prototype.startFromTitle = function () {
    if (this.hasSave()) { if (this.load()) return; }
    this.newGame();
  };

  Core.prototype.showToast = function (text) { this.toast = text; this.toastTimer = 2.2; };

  Core.prototype.openDialog = function (lines, after) {
    if (!lines || !lines.length) return;
    this.state.dialog = { lines: lines, index: 0, after: after || 'play' };
    this.state.mode = 'dialog';
  };

  Core.prototype.closeDialog = function () {
    var d = this.state.dialog;
    this.state.dialog = null;
    this.state.mode = (d && d.after) || 'play';
  };

  // ---------- map movement ----------
  Core.prototype.npcAt = function (x, y) {
    var mp = this.map(); if (!mp) return null;
    var npcs = mp.npcs || [];
    for (var i = 0; i < npcs.length; i++) {
      if (npcs[i].x === x && npcs[i].y === y) return npcs[i];
    }
    return null;
  };

  Core.prototype.exitAt = function (x, y) {
    var mp = this.map(); if (!mp) return null;
    var exits = (mp.exits || []).concat(this.extraExits());
    for (var i = 0; i < exits.length; i++) {
      var e = exits[i];
      if (x >= e.x && x < e.x + e.w && y >= e.y && y < e.y + e.h) return e;
    }
    return null;
  };

  Core.prototype.interactNPC = function (npc) {
    var s = this.state;
    if (npc.action === 'chest') {
      if (!s.flags.chest) {
        s.flags.chest = true;
        s.items.herb = (s.items.herb || 0) + 2;
        s.gold += 10;
        this.openDialog(DIALOGUES.chest, 'play');
      } else {
        this.openDialog([{ who: '旁白', text: '空箱子，已经没有东西了。' }], 'play');
      }
    } else if (npc.action === 'save') {
      this.save();
      this.openDialog(DIALOGUES.save, 'play');
    } else {
      this.openDialog(DIALOGUES.npc, 'play');
    }
  };

  Core.prototype.enterExit = function (e) {
    var s = this.state;
    if (!this.maps[e.to]) return;
    s.mapId = e.to;
    var spawn = e.spawn || this.maps[e.to].spawn;
    s.player.x = spawn.x; s.player.y = spawn.y;
    s.steps = 0;
    this.showToast(this.maps[e.to].name || '');
    if (e.to === 'c1_bamboo') this.openDialog(DIALOGUES.bamboo, 'play');
  };

  Core.prototype.tryEncounter = function () {
    var cfg = ENCOUNTERS[this.state.mapId];
    if (!cfg || !cfg.rate || !cfg.pool.length) return false;
    if (Math.random() < cfg.rate) {
      var id = cfg.pool[rnd(cfg.pool.length)];
      this.startBattle([id]);
      return true;
    }
    return false;
  };

  Core.prototype.tryMove = function (dx, dy) {
    var s = this.state;
    var p = s.player;
    if (dx < 0) p.dir = 'left'; else if (dx > 0) p.dir = 'right';
    else if (dy < 0) p.dir = 'up'; else p.dir = 'down';
    var nx = p.x + dx, ny = p.y + dy;
    var npc = this.npcAt(nx, ny);
    if (npc) { this.interactNPC(npc); return; }
    if (!this.collisionAt(nx, ny)) return;
    p.x = nx; p.y = ny;
    s.steps++;
    var exit = this.exitAt(nx, ny);
    if (exit) { this.enterExit(exit); return; }
    this.tryEncounter();
  };

  Core.prototype.confirmInPlay = function () {
    var s = this.state, p = s.player;
    var dx = p.dir === 'left' ? -1 : p.dir === 'right' ? 1 : 0;
    var dy = p.dir === 'up' ? -1 : p.dir === 'down' ? 1 : 0;
    var npc = this.npcAt(p.x + dx, p.y + dy);
    if (npc) { this.interactNPC(npc); return; }
    this.openMenu();
  };

  // ---------- menu ----------
  Core.prototype.openMenu = function () { this.state.mode = 'menu'; this.state.menuSel = 0; this.state.menuSub = null; };
  Core.prototype.closeMenu = function () { this.state.mode = 'play'; this.state.menuSub = null; };

  Core.prototype.menuConfirm = function () {
    var s = this.state;
    var item = MENU_ITEMS[s.menuSel];
    if (item === '物品') {
      s.menuSub = { kind: 'items', sel: 0 };
    } else if (item === '状态') {
      s.menuSub = { kind: 'status', sel: 0 };
    } else if (item === '法术') {
      s.menuSub = { kind: 'skills', sel: 0 };
    } else {
      s.menuSub = { kind: 'equip', sel: 0 };
    }
  };

  Core.prototype.menuSubConfirm = function () {
    var s = this.state, sub = s.menuSub;
    if (!sub) return;
    if (sub.kind === 'items') {
      var have = (s.items.herb || 0);
      if (have > 0 && s.hp < s.maxHp) {
        s.items.herb--;
        s.hp = Math.min(s.maxHp, s.hp + ITEMS.herb.heal);
        this.showToast('体力恢复 ' + ITEMS.herb.heal);
      } else {
        this.showToast(have > 0 ? '体力已满' : '没有草药');
      }
    }
  };

  // ---------- battle ----------
  Core.prototype.startBattle = function (ids) {
    var enemies = [];
    for (var i = 0; i < ids.length; i++) {
      var def = ENEMIES[ids[i]] || ENEMIES.wolf;
      enemies.push({ id: ids[i], name: def.name, hp: def.hp, maxHp: def.hp, atk: def.atk, def: def.def, exp: def.exp, gold: def.gold });
    }
    this.state.battle = {
      enemies: enemies, sel: 0, phase: 'command',
      messages: ['妖怪出现了！'], msgTimer: 1.2, turn: 'player', anim: 0
    };
    this.state.mode = 'battle';
  };

  Core.prototype.battlePush = function (text) {
    var b = this.state.battle; if (!b) return;
    b.messages.push(text);
    if (b.messages.length > 3) b.messages.shift();
    b.msgTimer = 1.0;
  };

  Core.prototype.battleAttack = function (skill) {
    var s = this.state, b = s.battle, e = b.enemies[0];
    if (!e || e.hp <= 0) return;
    var dmg, msg;
    if (skill) {
      if (s.mp < 3) { this.battlePush('灵力不足！'); b.phase = 'command'; return; }
      s.mp -= 3;
      dmg = 12 + rnd(6);
      msg = '横扫造成 ' + dmg + ' 点伤害！';
    } else {
      dmg = Math.max(1, 8 + s.level - e.def + rnd(4));
      msg = '攻击造成 ' + dmg + ' 点伤害！';
    }
    e.hp = Math.max(0, e.hp - dmg);
    this.battlePush(msg);
    if (e.hp <= 0) {
      s.exp += e.exp; s.gold += e.gold;
      this.battlePush('击败了' + e.name + '！获得 ' + e.exp + ' 经验、' + e.gold + ' 钱。');
      s.level = 1 + Math.floor(s.exp / 30);
      b.phase = 'win'; b.msgTimer = 1.6;
      return;
    }
    b.phase = 'enemy'; b.msgTimer = 0.9;
  };

  Core.prototype.battleUseItem = function () {
    var s = this.state, b = s.battle;
    if ((s.items.herb || 0) <= 0) { this.battlePush('没有草药！'); b.phase = 'command'; return; }
    if (s.hp >= s.maxHp) { this.battlePush('体力已满！'); b.phase = 'command'; return; }
    s.items.herb--;
    var heal = Math.min(ITEMS.herb.heal, s.maxHp - s.hp);
    s.hp += heal;
    this.battlePush('使用草药，恢复 ' + heal + ' 点体力。');
    b.phase = 'enemy'; b.msgTimer = 0.9;
  };

  Core.prototype.battleEnemyTurn = function () {
    var s = this.state, b = s.battle, e = b.enemies[0];
    if (!e || e.hp <= 0) { b.phase = 'command'; return; }
    var dmg = Math.max(1, e.atk - 3 + rnd(4));
    s.hp = Math.max(0, s.hp - dmg);
    this.battlePush(e.name + '反击，造成 ' + dmg + ' 点伤害！');
    if (s.hp <= 0) {
      b.phase = 'lose'; b.msgTimer = 1.6;
    } else {
      b.phase = 'command'; b.sel = 0;
    }
  };

  Core.prototype.battleConfirm = function () {
    var b = this.state.battle; if (!b) return;
    if (b.phase === 'command') {
      var cmd = BATTLE_CMDS[b.sel];
      if (cmd === '攻击') this.battleAttack(false);
      else if (cmd === '法术') this.battleAttack(true);
      else this.battleUseItem();
    } else if (b.phase === 'win') {
      this.state.battle = null; this.state.mode = 'play';
    } else if (b.phase === 'lose') {
      this.state.battle = null; this.state.mode = 'gameover';
    }
  };

  // ---------- update ----------
  Core.prototype.update = function (dt, input) {
    this.frame++;
    if (this.toastTimer > 0) { this.toastTimer -= dt; if (this.toastTimer <= 0) this.toast = null; }
    var s = this.state, b = s.battle;
    if (b && b.msgTimer > 0) {
      b.msgTimer -= dt;
      if (b.msgTimer <= 0) {
        if (b.phase === 'enemy') this.battleEnemyTurn();
        else if (b.phase === 'win' || b.phase === 'lose') this.battleConfirm();
        else b.messages = b.messages.slice(-1);
      }
    }
    var a;
    while ((a = input.consume()) !== null) {
      if (a === 'mute') { if (this.onMute) this.onMute(); continue; }
      if (a === 'menu') {
        if (s.mode === 'play') this.openMenu();
        else if (s.mode === 'menu') this.closeMenu();
        continue;
      }
      if (s.mode === 'title') {
        if (a === 'confirm') this.startFromTitle();
        else if (a === 'newgame') this.newGame();
        else if (a === 'load') { if (!this.load()) this.showToast('没有存档'); }
      } else if (s.mode === 'play') {
        if (a === 'up') this.tryMove(0, -1);
        else if (a === 'down') this.tryMove(0, 1);
        else if (a === 'left') this.tryMove(-1, 0);
        else if (a === 'right') this.tryMove(1, 0);
        else if (a === 'confirm') this.confirmInPlay();
        else if (a === 'cancel') this.openMenu();
      } else if (s.mode === 'dialog') {
        if (a === 'confirm') {
          var d = s.dialog;
          if (d && d.index < d.lines.length - 1) d.index++;
          else this.closeDialog();
        } else if (a === 'cancel') this.closeDialog();
      } else if (s.mode === 'menu') {
        if (s.menuSub) {
          if (a === 'up' || a === 'down') s.menuSub.sel = (s.menuSub.sel + (a === 'up' ? 1 : 1)) % 2;
          else if (a === 'confirm') this.menuSubConfirm();
          else if (a === 'cancel') s.menuSub = null;
        } else {
          if (a === 'up') s.menuSel = (s.menuSel + MENU_ITEMS.length - 1) % MENU_ITEMS.length;
          else if (a === 'down') s.menuSel = (s.menuSel + 1) % MENU_ITEMS.length;
          else if (a === 'confirm') this.menuConfirm();
          else if (a === 'cancel') this.closeMenu();
        }
      } else if (s.mode === 'battle') {
        if (b && b.phase === 'command') {
          if (a === 'up') b.sel = (b.sel + BATTLE_CMDS.length - 1) % BATTLE_CMDS.length;
          else if (a === 'down') b.sel = (b.sel + 1) % BATTLE_CMDS.length;
          else if (a === 'confirm') this.battleConfirm();
        } else if (a === 'confirm') this.battleConfirm();
      } else if (s.mode === 'gameover') {
        if (a === 'confirm' || a === 'cancel') {
          s.hp = s.maxHp; s.mode = 'play';
        }
      }
    }
  };

  WK.Core = Core;
  WK.GameData = { DIALOGUES: DIALOGUES, ITEMS: ITEMS, ENEMIES: ENEMIES, MENU_ITEMS: MENU_ITEMS, BATTLE_CMDS: BATTLE_CMDS };
})();
