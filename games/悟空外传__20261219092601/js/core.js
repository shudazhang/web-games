/* 悟空外传 · 核心运行时（状态机 / 地图 / 事件 / 战斗 / 存档）
 * 纯数据驱动：只消费 window.WK_DATA，不执行 ROM 指令。 */
(function () {
  'use strict';
  var WK = window.WK = window.WK || {};
  var SAVE_KEY = 'wukong_waizhuan_save_v1';

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function def(obj, key, val) {
    if (obj[key] === undefined || obj[key] === null) obj[key] = val;
    return obj[key];
  }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }

  function defaultPalette() {
    return ['#0b1020', '#16233d', '#2e6b3a', '#4ea14a', '#7ec850',
      '#6b4a2a', '#a9793f', '#d9c08a', '#3a6ea5', '#5aa7d8',
      '#9fd8f0', '#6f7684', '#b8bfc9', '#ffd166', '#d94841', '#f5f5f5'];
  }

  function blankMap(w, h, fill) {
    var g = [], x, y, row;
    for (y = 0; y < h; y++) {
      row = [];
      for (x = 0; x < w; x++) row.push(fill);
      g.push(row);
    }
    return g;
  }

  /* 在 content-dev 的数据到位前，也能直接打开就玩的最小可玩世界 */
  function buildDefaultData() {
    var m1 = blankMap(26, 20, 0), m2 = blankMap(26, 20, 6), x, y;
    for (x = 0; x < 26; x++) {
      m1[0][x] = 2; m1[19][x] = 2;
      m2[0][x] = 4; m2[19][x] = 4;
    }
    for (y = 0; y < 20; y++) {
      m1[y][0] = 2; m1[y][25] = 2;
      m2[y][0] = 4; m2[y][25] = 4;
    }
    for (x = 3; x <= 6; x++) for (y = 3; y <= 5; y++) m1[y][x] = 3;
    m1[4][4] = 9;
    for (x = 1; x <= 24; x++) m1[10][x] = 6;
    for (y = 1; y <= 18; y++) m1[y][13] = 6;
    for (x = 1; x <= 24; x++) m2[10][x] = 6;
    for (y = 1; y <= 18; y++) m2[y][13] = 6;
    m1[7][20] = 10; m1[8][21] = 10; m1[7][22] = 10;
    m1[12][4] = 10; m1[13][5] = 10;
    m2[5][5] = 7; m2[10][20] = 8;

    return {
      meta: { title: '悟空外传', version: '0.1-fallback', tileSize: 16, startMap: 'm1', startPos: { x: 2, y: 10 } },
      palette: defaultPalette(),
      tiles: {},
      maps: {
        m1: {
          name: '花果山', chapter: '第一章 · 灵根初醒', w: 26, h: 20, tiles: m1,
          spawn: { x: 2, y: 10 },
          npcs: [
            { x: 5, y: 12, sprite: 'elder', dialogue: 'elder', action: null },
            { x: 18, y: 8, sprite: 'guard', dialogue: 'guard', action: null }
          ],
          exits: [{ x: 24, y: 9, w: 2, h: 3, to: 'm2', spawn: { x: 2, y: 10 } }],
          encounters: [{ rate: 0.10, enemies: ['wolf'] }, { rate: 0.06, enemies: ['slime'] }],
          music: 1
        },
        m2: {
          name: '水帘洞', chapter: '第二章 · 洞天寻宝', w: 26, h: 20, tiles: m2,
          spawn: { x: 2, y: 10 },
          npcs: [{ x: 12, y: 6, sprite: 'sage', dialogue: 'sage', action: null }],
          exits: [{ x: 1, y: 9, w: 2, h: 3, to: 'm1', spawn: { x: 22, y: 10 } }],
          encounters: [{ rate: 0.08, enemies: ['slime'] }, { rate: 0.05, enemies: ['wolf'] }],
          music: 2
        }
      },
      dialogues: {
        intro: [
          { who: '旁白', text: '花果山灵石崩裂，石猴睁开了眼。' },
          { who: '旁白', text: '为寻长生之道，你踏上了西行的第一步。' }
        ],
        elder: [
          { who: '老猴', text: '大王，山外来了一位寻仙的老者。' },
          { who: '悟空', text: '我正要去拜师学艺，多谢提醒！' }
        ],
        guard: [
          { who: '守卫', text: '水帘洞深处藏着宝贝，可要当心妖怪。' }
        ],
        sage: [
          { who: '仙翁', text: '心猿归正，六贼无踪。前路漫漫，珍重。' }
        ],
        chest: [
          { who: '旁白', text: '箱中放着两株草药，正好疗伤。' }
        ],
        bossWin: [
          { who: '悟空', text: '妖怪已除，洞中重归清净。' }
        ]
      },
      items: {
        wood_sword: { name: '木剑', type: 'weapon', price: 30, atk: 4, def: 0, desc: '打磨过的桃木剑。' },
        iron_sword: { name: '铁剑', type: 'weapon', price: 90, atk: 9, def: 0, desc: '寒光凛冽的精铁剑。' },
        cloth: { name: '布衣', type: 'armor', price: 20, atk: 0, def: 2, desc: '普通的粗布衣。' },
        herb: { name: '草药', type: 'item', price: 10, heal: 15, desc: '恢复 15 点体力。' },
        spirit_water: { name: '灵泉', type: 'item', price: 25, heal: 40, mp: 5, desc: '恢复 40 体力与 5 灵力。' }
      },
      enemies: {
        wolf: { name: '恶狼', hp: 22, atk: 9, def: 2, speed: 8, exp: 12, gold: 8, sprite: 'wolf' },
        slime: { name: '妖泥', hp: 16, atk: 7, def: 1, speed: 5, exp: 8, gold: 5, sprite: 'slime' },
        yaksha: { name: '夜叉', hp: 45, atk: 14, def: 5, speed: 10, exp: 30, gold: 25, sprite: 'yaksha' }
      },
      skills: {
        smash: { name: '横扫', type: 'attack', power: 8, cost: 3, desc: '横扫千军，造成额外伤害。' },
        heal: { name: '回春', type: 'heal', power: 14, cost: 4, desc: '恢复体力最低的伙伴。' }
      },
      events: [
        {
          id: 'chest_m2', map: 'm2', x: 5, y: 5, once: true, type: 'chest',
          script: [
            { op: 'talk', args: { dialogue: 'chest' } },
            { op: 'give', args: { item: 'herb', count: 2 } }
          ]
        },
        {
          id: 'ending_m2', map: 'm2', x: 22, y: 10, once: false, type: 'ending',
          script: [{ op: 'ending', args: { text: '你带着宝物走出水帘洞，前路已开。\n—— 第一章 完 ——' } }]
        }
      ]
    };
  }

  function normalizeData(raw) {
    var d = (raw && typeof raw === 'object') ? clone(raw) : buildDefaultData();
    var keys, i, id, m;
    d.meta = d.meta || {};
    def(d.meta, 'title', '悟空外传');
    def(d.meta, 'version', '1.0');
    def(d.meta, 'tileSize', 16);
    if (!d.meta.startPos) d.meta.startPos = { x: 1, y: 1 };
    d.palette = (Array.isArray(d.palette) && d.palette.length) ? d.palette.slice(0, 64) : defaultPalette();
    d.tiles = d.tiles || {};
    d.maps = d.maps || {};
    d.dialogues = d.dialogues || {};
    d.items = d.items || {};
    d.enemies = d.enemies || {};
    d.skills = d.skills || {};
    d.events = Array.isArray(d.events) ? d.events : [];

    keys = Object.keys(d.maps);
    if (!keys.length) {
      var fb = buildDefaultData();
      d.maps = fb.maps; d.dialogues = fb.dialogues; d.items = fb.items;
      d.enemies = fb.enemies; d.skills = fb.skills; d.events = fb.events;
      keys = Object.keys(d.maps);
    }
    if (!d.meta.startMap || !d.maps[d.meta.startMap]) d.meta.startMap = keys[0];
    for (i = 0; i < keys.length; i++) {
      m = d.maps[keys[i]];
      def(m, 'name', keys[i]);
      def(m, 'chapter', '第 ' + (i + 1) + ' 章');
      def(m, 'w', 26); def(m, 'h', 20);
      def(m, 'music', 0);
      if (!Array.isArray(m.tiles) || !m.tiles.length || !Array.isArray(m.tiles[0])) m.tiles = blankMap(m.w, m.h, 0);
      if (!m.spawn) m.spawn = { x: 1, y: 1 };
      if (!Array.isArray(m.npcs)) m.npcs = [];
      if (!Array.isArray(m.exits)) m.exits = [];
      if (!Array.isArray(m.encounters)) m.encounters = [];
      for (id = 0; id < m.npcs.length; id++) {
        if (!m.npcs[id].sprite) m.npcs[id].sprite = 'npc';
        if (!m.npcs[id].dialogue) m.npcs[id].dialogue = '……';
      }
    }
    return d;
  }

  function firstOfType(map, type) {
    var keys = Object.keys(map || {}), i;
    for (i = 0; i < keys.length; i++) if (map[keys[i]] && map[keys[i]].type === type) return keys[i];
    return null;
  }
  function findSpeaker(data, pattern, fallback) {
    var ds = data.dialogues || {}, keys = Object.keys(ds), i, j, who, re = new RegExp(pattern);
    for (i = 0; i < keys.length; i++) {
      if (!Array.isArray(ds[keys[i]])) continue;
      for (j = 0; j < ds[keys[i]].length; j++) {
        who = ds[keys[i]][j] && ds[keys[i]][j].who;
        if (typeof who === 'string' && re.test(who)) return who;
      }
    }
    return fallback;
  }

  function Core(data) {
    this.data = normalizeData(data);
    this.audio = null;
    this.muteButton = null;
    this.toast = null;
    this.scriptOps = null;
    this.scriptIndex = 0;
    this.scriptDone = null;
    this.dialogueAfter = null;
    this.dialogueReturn = 'play';
    this.menuTabs = ['items', 'equip', 'party', 'save'];
    this.state = this.freshState();
  }

  Core.prototype.skillIds = function (types) {
    var self = this, out = [], i, id;
    for (i = 0; i < types.length; i++) {
      id = firstOfType(self.data.skills, types[i]);
      if (id && out.indexOf(id) < 0) out.push(id);
    }
    return out;
  };
  Core.prototype.heroName = function () { return findSpeaker(this.data, '空$', '悟空'); };

  Core.prototype.freshState = function () {
    var meta = this.data.meta, items = this.data.items;
    var weapon = firstOfType(items, 'weapon') || 'wood_sword';
    var armor = firstOfType(items, 'armor') || 'cloth';
    var healItem = firstOfType(items, 'item') || 'herb';
    var inv = {};
    if (healItem) inv[healItem] = 3;
    if (!inv.herb) inv.herb = 3;
    return {
      mode: 'title',
      titleIndex: 0,
      mapId: meta.startMap,
      pos: { x: num(meta.startPos.x, 1), y: num(meta.startPos.y, 1) },
      facing: 'down',
      steps: 0,
      gold: 0,
      flags: {},
      inventory: inv,
      equipment: { weapon: weapon, armor: armor },
      party: [{
        id: 'hero', name: this.heroName(), level: 1,
        hp: 42, maxHp: 42, mp: 14, maxMp: 14,
        atk: 12, def: 5, exp: 0,
        skills: this.skillIds(['attack', 'heal', 'buff'])
      }],
      dialogue: null,
      battle: null,
      menuTab: 0,
      menuIndex: 0,
      endingText: '',
      transitionLock: 0,
      encounterCooldown: 2
    };
  };

  /* 剧情中 pig_joined / sand_joined 标记会加入队友，队伍菜单与战斗同步体现 */
  Core.prototype.syncParty = function () {
    var s = this.state, defs, i, d, exists;
    if (!s || !s.party) return;
    defs = [
      { flag: 'pig_joined', id: 'pig', name: findSpeaker(this.data, '戒$', '猪小戒'), hp: 58, mp: 10, atk: 11, def: 6, skills: this.skillIds(['attack', 'buff']) },
      { flag: 'sand_joined', id: 'sand', name: findSpeaker(this.data, '净$', '沙小净'), hp: 62, mp: 12, atk: 10, def: 7, skills: this.skillIds(['attack', 'buff']) }
    ];
    for (i = 0; i < defs.length; i++) {
      d = defs[i];
      if (!s.flags[d.flag]) continue;
      exists = s.party.some(function (p) { return p.id === d.id; });
      if (exists) continue;
      s.party.push({
        id: d.id, name: d.name, level: 1,
        hp: d.hp, maxHp: d.hp, mp: d.mp, maxMp: d.mp,
        atk: d.atk, def: d.def, exp: 0, skills: d.skills.slice()
      });
    }
  };

  Core.prototype.sfx = function (name) {
    if (this.audio && typeof this.audio.play === 'function') this.audio.play(name);
  };
  Core.prototype.setToast = function (text, dur) { this.toast = { text: String(text), t: dur || 2.2 }; };
  Core.prototype.toggleMute = function () {
    if (this.audio) this.audio.toggleMute();
    if (this.muteButton) this.muteButton.textContent = '音效 ' + (this.audio && this.audio.muted ? '关' : '开');
  };
  Core.prototype.storage = function () {
    try { return window.localStorage || null; } catch (e) { return null; }
  };

  Core.prototype.newGame = function () {
    this.state = this.freshState();
    this.state.mode = 'play';
    this.state.mapId = this.data.meta.startMap;
    this.state.pos = { x: num(this.data.meta.startPos.x, 1), y: num(this.data.meta.startPos.y, 1) };
    this.sfx('confirm');
    if (this.data.dialogues.intro) this.showDialogue(this.resolveDialogue('intro'));
  };

  Core.prototype.saveGame = function () {
    var st = clone(this.state), store = this.storage();
    st.mode = 'play'; st.battle = null; st.dialogue = null;
    st.transitionLock = 0; st.encounterCooldown = 2;
    try {
      if (!store) throw new Error('no storage');
      store.setItem(SAVE_KEY, JSON.stringify(st));
      this.setToast('游戏已保存');
      this.sfx('save');
    } catch (e) { this.setToast('此环境无法保存'); }
  };

  Core.prototype.loadGame = function () {
    var store = this.storage(), raw = null, st;
    try { raw = store ? store.getItem(SAVE_KEY) : null; } catch (e) { raw = null; }
    if (!raw) { this.setToast('还没有存档'); return false; }
    try {
      st = JSON.parse(raw);
      if (!st || !Array.isArray(st.party) || !st.party.length || !this.data.maps[st.mapId]) throw new Error('bad save');
      st.mode = 'play'; st.battle = null; st.dialogue = null;
      st.transitionLock = 0; st.encounterCooldown = 2;
      this.state = st;
      this.syncParty();
      this.scriptOps = null; this.dialogueAfter = null;
      this.setToast('读取成功'); this.sfx('confirm');
      return true;
    } catch (e) { this.setToast('存档已损坏'); return false; }
  };

  Core.prototype.toTitle = function () {
    this.state.mode = 'title';
    this.state.battle = null;
    this.state.dialogue = null;
    this.scriptOps = null;
    this.dialogueAfter = null;
  };

  /* ---------- 对话与事件脚本 ---------- */
  Core.prototype.resolveDialogue = function (ref) {
    var out = [], i, line;
    if (Array.isArray(ref)) {
      for (i = 0; i < ref.length; i++) {
        line = ref[i];
        if (typeof line === 'string') out.push({ who: '', text: line });
        else if (line && typeof line === 'object') out.push({ who: String(line.who || ''), text: String(line.text || '') });
      }
      return out;
    }
    if (ref && typeof ref === 'object') return [{ who: String(ref.who || ''), text: String(ref.text || '') }];
    if (typeof ref === 'string') {
      if (this.data.dialogues[ref]) return this.resolveDialogue(this.data.dialogues[ref]);
      return [{ who: '', text: ref }];
    }
    return [{ who: '旁白', text: '……' }];
  };

  Core.prototype.showDialogue = function (lines, after, returnMode) {
    var s = this.state;
    if (!lines || !lines.length) {
      if (after) after();
      return;
    }
    s.dialogue = { lines: lines, index: 0 };
    s.mode = 'dialogue';
    this.dialogueAfter = after || null;
    this.dialogueReturn = returnMode || 'play';
    this.sfx('talk');
  };

  Core.prototype.advanceDialogue = function () {
    var s = this.state, dg = s.dialogue, after = this.dialogueAfter;
    if (!dg) { s.mode = 'play'; return; }
    dg.index++;
    if (dg.index < dg.lines.length) { this.sfx('talk'); return; }
    s.dialogue = null;
    s.mode = this.dialogueReturn || 'play';
    this.dialogueReturn = 'play';
    this.dialogueAfter = null;
    if (this.scriptOps) this.stepScript();
    else if (after) after();
  };

  Core.prototype.runScript = function (script, done) {
    if (!script || !script.length) { if (done) done(); return; }
    this.scriptOps = clone(script);
    this.scriptIndex = 0;
    this.scriptDone = done || null;
    this.stepScript();
  };

  Core.prototype.stepScript = function () {
    var s = this.state, self = this, op, args, lines, ids, itemId, count, target, key, idx;
    while (this.scriptOps && this.scriptIndex < this.scriptOps.length) {
      op = this.scriptOps[this.scriptIndex++];
      args = (op && op.args) || {};
      if (typeof args === 'string') args = { value: args };
      switch (String(op && op.op || '').toLowerCase()) {
        case 'talk':
          lines = this.resolveDialogue(args.dialogue || args.id || args.dialogue_id || args.text);
          this.showDialogue(lines);
          return;
        case 'battle':
          ids = args.enemies || (args.enemy ? [args.enemy] : []);
          if (args.boss) ids = [args.boss];
          this.startBattle(ids, {
            winDialogue: args.winDialogue || args.win_dialogue,
            onEnd: function () { self.stepScript(); }
          });
          return;
        case 'ending':
          s.endingText = String(args.text || '……');
          s.mode = 'ending';
          this.sfx('win');
          return;
        case 'teleport':
          this.teleport(args.map || args.to, num(args.x, 1), num(args.y, 1));
          break;
        case 'give':
          itemId = args.item || args.id;
          count = Math.max(1, num(args.count, 1));
          if (itemId && this.data.items[itemId]) {
            s.inventory[itemId] = num(s.inventory[itemId], 0) + count;
            this.setToast('获得 ' + this.data.items[itemId].name + ' ×' + count);
            this.sfx('item');
          }
          break;
        case 'take':
          itemId = args.item || args.id;
          count = Math.max(1, num(args.count, 1));
          key = itemId && s.inventory[itemId] ? itemId : null;
          if (key) {
            idx = Math.max(0, num(s.inventory[key], 0) - count);
            if (idx > 0) s.inventory[key] = idx; else delete s.inventory[key];
            this.setToast('失去 ' + this.data.items[key].name + ' ×' + count);
          }
          break;
        case 'flag':
          if (args.name) s.flags[args.name] = args.value === undefined ? true : args.value;
          this.syncParty();
          break;
        case 'heal':
          target = s.party[args.target || 0] || s.party[0];
          if (target) {
            if (args.stat === 'mp') target.mp = clamp(target.mp + num(args.value, 5), 0, target.maxMp);
            else if (args.hp === 'full') { target.hp = target.maxHp; target.mp = target.maxMp; }
            else target.hp = clamp(target.hp + num(args.value || args.hp, 10), 0, target.maxHp);
            this.sfx('heal');
          }
          break;
        default:
          break;
      }
    }
    var done = this.scriptDone;
    this.scriptOps = null; this.scriptDone = null; this.scriptIndex = 0;
    if (done) done();
  };

  /* ---------- 地图与移动 ---------- */
  Core.prototype.map = function () { return this.data.maps[this.state.mapId]; };
  Core.prototype.tileAt = function (m, x, y) {
    if (!m || !m.tiles[y] || m.tiles[y][x] === undefined) return 2;
    return num(m.tiles[y][x], 0);
  };
  Core.prototype.isBlocked = function (tile) {
    return tile === 2 || tile === 3 || tile === 4 || tile === 5 || tile === 11;
  };
  Core.prototype.npcAt = function (x, y) {
    var m = this.map(), list = m ? m.npcs : [], i;
    for (i = 0; i < list.length; i++) if (num(list[i].x, -1) === x && num(list[i].y, -1) === y) return list[i];
    return null;
  };
  Core.prototype.eventAt = function (x, y, kind) {
    var list = this.data.events, i, s = this.state, ev, type;
    for (i = 0; i < list.length; i++) {
      ev = list[i];
      type = String(ev.type || 'touch').toLowerCase();
      if (kind === 'talk' && type !== 'talk') continue;
      if (kind === 'touch' && type === 'talk') continue;
      if (ev.map === s.mapId && num(ev.x, -1) === x && num(ev.y, -1) === y) {
        if (ev.once && s.flags['event_' + ev.id]) continue;
        return ev;
      }
    }
    return null;
  };
  Core.prototype.eventRequirement = function (ev) {
    var s = this.state, req = ev && ev.requires, id, name, item;
    if (!req) return null;
    if (req.item) {
      id = req.item;
      if (!num(s.inventory[id], 0)) return '需要 ' + (this.data.items[id] ? this.data.items[id].name : id) + ' 才能通过';
    }
    if (req.flag && !s.flags[req.flag]) return '似乎还缺少某个条件（' + req.flag + '）';
    if (req.notFlag && s.flags[req.notFlag]) return '此事已经无法再进行';
    return null;
  };
  Core.prototype.exitAt = function (x, y) {
    var m = this.map(), list = m ? m.exits : [], i, e;
    for (i = 0; i < list.length; i++) {
      e = list[i];
      if (x >= num(e.x, -1) && x < num(e.x, 0) + num(e.w, 1) &&
          y >= num(e.y, -1) && y < num(e.y, 0) + num(e.h, 1)) return e;
    }
    return null;
  };

  Core.prototype.teleport = function (mapId, x, y) {
    var s = this.state, m = this.data.maps[mapId];
    if (!m) { mapId = s.mapId; m = this.map(); }
    if (!m) return;
    s.mapId = mapId;
    s.pos.x = clamp(num(x, 1), 0, m.w - 1);
    s.pos.y = clamp(num(y, 1), 0, m.h - 1);
    s.transitionLock = 1;
    s.mode = 'play';
    this.sfx('confirm');
    if (m.music && this.audio) this.audio.playBgm(m.music);
  };

  Core.prototype.move = function (dx, dy) {
    var s = this.state, m = this.map(), nx, ny, tile, npc, exit, ev;
    if (!m || s.mode !== 'play') return;
    s.facing = dy < 0 ? 'up' : dy > 0 ? 'down' : dx < 0 ? 'left' : 'right';
    nx = s.pos.x + dx; ny = s.pos.y + dy;
    if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) return;
    tile = this.tileAt(m, nx, ny);
    if (this.isBlocked(tile)) { this.sfx('bump'); return; }
    npc = this.npcAt(nx, ny);
    if (npc) { this.interactNPC(npc); return; }
    s.pos.x = nx; s.pos.y = ny; s.steps++;
    this.sfx('step');
    if (s.transitionLock > 0) { s.transitionLock--; return; }
    exit = this.exitAt(nx, ny);
    if (exit && exit.to) { this.teleport(exit.to, exit.spawn ? exit.spawn.x : 1, exit.spawn ? exit.spawn.y : 1); return; }
    ev = this.eventAt(nx, ny, 'touch');
    if (ev) { this.fireEvent(ev); return; }
    if (s.encounterCooldown > 0) { s.encounterCooldown--; return; }
    this.rollEncounter(m);
  };

  Core.prototype.interactNPC = function (npc) {
    var self = this, lines = this.resolveDialogue(npc.dialogue), action = npc.action, script;
    if (!lines.length && !action) return;
    if (action) {
      if (Array.isArray(action)) script = action;
      else if (typeof action === 'object') script = [action];
      else if (this.data.events && typeof action === 'string') {
        var ev = null, i;
        for (i = 0; i < this.data.events.length; i++) if (this.data.events[i].id === action) { ev = this.data.events[i]; break; }
        script = ev ? ev.script : null;
      }
    }
    this.showDialogue(lines, script ? function () { self.runScript(script); } : null);
  };

  Core.prototype.fireEvent = function (ev) {
    var s = this.state, reason = this.eventRequirement(ev);
    if (reason) { this.setToast(reason); this.sfx('bump'); return; }
    if (ev.once && s.flags['event_' + ev.id]) return;
    if (ev.once) s.flags['event_' + ev.id] = true;
    this.runScript(ev.script || []);
  };

  Core.prototype.rollEncounter = function (m) {
    var list = m.encounters || [], enc, rate, ids;
    if (!list.length) return;
    enc = list[rnd(list.length)];
    rate = num(enc.rate, 0);
    if (rate > 1) rate = rate / 100;
    ids = enc.enemies || (enc.enemy ? [enc.enemy] : []);
    if (!ids.length || Math.random() >= rate) return;
    this.startBattle(ids);
  };

  Core.prototype.interact = function () {
    var s = this.state, m = this.map(), nx, ny, npc, ev, tile;
    if (!m || s.mode !== 'play') return;
    nx = s.pos.x; ny = s.pos.y;
    if (s.facing === 'up') ny--; else if (s.facing === 'down') ny++;
    else if (s.facing === 'left') nx--; else nx++;
    ev = this.eventAt(nx, ny, 'talk');
    if (ev) { this.fireEvent(ev); return; }
    npc = this.npcAt(nx, ny);
    if (npc) { this.interactNPC(npc); return; }
    ev = this.eventAt(nx, ny, 'touch') || this.eventAt(s.pos.x, s.pos.y, 'touch');
    if (ev) { this.fireEvent(ev); return; }
    tile = this.tileAt(m, nx, ny);
    if (tile === 7) this.setToast('这是一个宝箱，站上去试试。');
  };

  /* ---------- 菜单 ---------- */
  Core.prototype.openMenu = function () {
    if (this.state.mode !== 'play' && this.state.mode !== 'menu') return;
    this.state.mode = 'menu';
    this.state.menuIndex = 0;
    this.sfx('menu');
  };
  Core.prototype.closeMenu = function () {
    if (this.state.mode !== 'menu') return;
    this.state.mode = 'play';
    this.sfx('cancel');
  };
  Core.prototype.menuItems = function () {
    var s = this.state, tab = this.menuTabs[s.menuTab], out = [], id, it, p, slot;
    if (tab === 'items') {
      for (id in s.inventory) {
        if (!Object.prototype.hasOwnProperty.call(s.inventory, id)) continue;
        it = this.data.items[id];
        out.push({ label: (it ? it.name : id) + ' ×' + s.inventory[id], detail: it ? it.desc : '', id: id });
      }
      if (!out.length) out.push({ label: '（空）', detail: '背包里没有东西', id: null });
    } else if (tab === 'equip') {
      var slots = ['weapon', 'armor'];
      for (var i = 0; i < slots.length; i++) {
        slot = slots[i];
        id = s.equipment[slot];
        it = this.data.items[id];
        out.push({ label: (slot === 'weapon' ? '武器' : '护甲') + '：' + (it ? it.name : '无'), detail: it ? it.desc : '', id: id, slot: slot });
      }
    } else if (tab === 'party') {
      for (i = 0; i < s.party.length; i++) {
        p = s.party[i];
        out.push({ label: p.name + ' Lv.' + p.level, detail: 'HP ' + p.hp + '/' + p.maxHp + '  MP ' + p.mp + '/' + p.maxMp + '  攻 ' + p.atk + ' 防 ' + p.def, id: p.id });
      }
    } else {
      out.push({ label: '保存游戏', detail: '写入本机浏览器', id: 'save' });
      out.push({ label: '读取游戏', detail: '从本机浏览器读取', id: 'load' });
      out.push({ label: '返回标题', detail: '尚未保存的进度会丢失', id: 'title' });
    }
    return out;
  };
  Core.prototype.activateMenu = function () {
    var s = this.state, tab = this.menuTabs[s.menuTab], items = this.menuItems(), sel = items[s.menuIndex], it, p, owned, i, ids;
    if (!sel) return;
    if (tab === 'save') {
      if (sel.id === 'save') this.saveGame();
      else if (sel.id === 'load') this.loadGame();
      else if (sel.id === 'title') this.toTitle();
      return;
    }
    if (tab === 'party') { this.setToast(sel.detail); return; }
    if (tab === 'equip') {
      ids = [];
      for (i in s.inventory) {
        if (!Object.prototype.hasOwnProperty.call(s.inventory, i)) continue;
        it = this.data.items[i];
        if (it && it.type === sel.slot) ids.push(i);
      }
      if (!ids.length) { this.setToast('没有可装备的' + (sel.slot === 'weapon' ? '武器' : '护甲')); return; }
      i = ids.indexOf(s.equipment[sel.slot]);
      s.equipment[sel.slot] = ids[(i + 1) % ids.length];
      this.setToast('装备了 ' + this.data.items[s.equipment[sel.slot]].name);
      this.sfx('item');
      return;
    }
    if (tab === 'items') {
      if (!sel.id) return;
      it = this.data.items[sel.id];
      p = s.party[0];
      if (!it || !p) return;
      if (it.type === 'item' && (it.heal || it.mp)) {
        p.hp = clamp(p.hp + num(it.heal, 0), 0, p.maxHp);
        p.mp = clamp(p.mp + num(it.mp, 0), 0, p.maxMp);
        s.inventory[sel.id]--;
        if (s.inventory[sel.id] <= 0) delete s.inventory[sel.id];
        this.setToast(p.name + ' 使用了 ' + it.name);
        this.sfx('heal');
        s.menuIndex = clamp(s.menuIndex, 0, Math.max(0, this.menuItems().length - 1));
      } else if (it.type === 'weapon' || it.type === 'armor') {
        s.equipment[it.type] = sel.id;
        this.setToast('装备了 ' + it.name);
        this.sfx('item');
      } else this.setToast(it.name + ' 现在无法使用');
    }
  };

  /* ---------- 回合制战斗 ---------- */
  Core.prototype.makeEnemy = function (id) {
    var e = this.data.enemies[id], keys = Object.keys(this.data.enemies);
    if (!e) { id = keys[0] || 'wolf'; e = this.data.enemies[id] || { name: '妖怪', hp: 20, atk: 7, def: 1, speed: 5, exp: 5, gold: 3 }; }
    return {
      id: id, name: e.name || id, sprite: e.sprite || id,
      hp: num(e.hp, 20), maxHp: num(e.hp, 20),
      atk: num(e.atk, 7), def: num(e.def, 1),
      speed: num(e.speed, 5), exp: num(e.exp, 5), gold: num(e.gold, 3)
    };
  };
  Core.prototype.buildOrder = function (party, enemies) {
    var order = [], i;
    for (i = 0; i < party.length; i++) if (party[i].hp > 0) order.push({ side: 'party', index: i, speed: num(party[i].speed, 8) });
    for (i = 0; i < enemies.length; i++) if (enemies[i].hp > 0) order.push({ side: 'enemy', index: i, speed: num(enemies[i].speed, 5) });
    order.sort(function (a, b) { return b.speed - a.speed || (a.side === 'party' ? -1 : 1); });
    return order;
  };
  Core.prototype.startBattle = function (ids, opts) {
    var s = this.state, i, enemies = [], p;
    if (!Array.isArray(ids) || !ids.length) ids = ['wolf'];
    for (i = 0; i < ids.length; i++) enemies.push(this.makeEnemy(ids[i]));
    for (i = 0; i < s.party.length; i++) { p = s.party[i]; if (p.hp <= 0) p.hp = 1; }
    s.battle = {
      enemies: enemies, order: this.buildOrder(s.party, enemies),
      turn: 0, round: 1, phase: 'select', menuIndex: 0,
      pendingSkill: null, enemyTimer: 0, bonus: {},
      log: ['遭遇 ' + enemies.map(function (e) { return e.name; }).join('、') + '！'],
      opts: opts || {}
    };
    s.mode = 'battle';
    this.sfx('battle');
    this.nextTurn();
  };
  Core.prototype.aliveEnemies = function () {
    var b = this.state.battle;
    return b ? b.enemies.filter(function (e) { return e.hp > 0; }) : [];
  };
  Core.prototype.aliveParty = function () {
    return this.state.party.filter(function (p) { return p.hp > 0; });
  };
  Core.prototype.currentActor = function () {
    var s = this.state, b = s.battle, cur;
    if (!b || !b.order.length) return null;
    cur = b.order[b.turn % b.order.length];
    return cur.side === 'party' ? s.party[cur.index] : b.enemies[cur.index];
  };
  Core.prototype.battleCount = function () {
    var b = this.state.battle, s = this.state, sk, i, ids = [], id;
    if (!b) return 0;
    if (b.phase === 'select') return 4;
    if (b.phase === 'target') return this.aliveEnemies().length;
    if (b.phase === 'skill') {
      var actor = this.currentActor();
      return actor && actor.skills ? actor.skills.length : 0;
    }
    if (b.phase === 'item') {
      for (id in s.inventory) {
        if (!Object.prototype.hasOwnProperty.call(s.inventory, id)) continue;
        sk = this.data.items[id];
        if (sk && (sk.heal || sk.mp)) ids.push(id);
      }
      return ids.length;
    }
    return 1;
  };
  Core.prototype.battleLabel = function (index) {
    var b = this.state.battle, s = this.state, actor, id, sk, alive = this.aliveEnemies(), items = [], key;
    if (!b) return '';
    if (b.phase === 'select') return ['攻击', '技能', '道具', '逃跑'][index] || '';
    if (b.phase === 'target') return alive[index] ? alive[index].name : '';
    if (b.phase === 'skill') {
      actor = this.currentActor();
      id = actor && actor.skills ? actor.skills[index] : null;
      sk = id && this.data.skills[id];
      return sk ? sk.name + ' (' + sk.cost + 'MP)' : '';
    }
    if (b.phase === 'item') {
      for (key in s.inventory) {
        if (!Object.prototype.hasOwnProperty.call(s.inventory, key)) continue;
        sk = this.data.items[key];
        if (sk && (sk.heal || sk.mp)) items.push(key);
      }
      id = items[index];
      return id ? this.data.items[id].name + ' ×' + s.inventory[id] : '';
    }
    return '';
  };
  Core.prototype.nextTurn = function () {
    var s = this.state, b = s.battle, cur, actor, guard = 0;
    if (!b) return;
    while (guard++ < 64) {
      if (!this.aliveEnemies().length) { this.endBattle('win'); return; }
      if (!this.aliveParty().length) { this.endBattle('lose'); return; }
      if (b.turn >= b.order.length) {
        b.order = this.buildOrder(s.party, b.enemies);
        b.turn = 0; b.round++;
        if (!b.order.length) { this.endBattle('lose'); return; }
      }
      cur = b.order[b.turn];
      actor = cur.side === 'party' ? s.party[cur.index] : b.enemies[cur.index];
      if (actor && actor.hp > 0) {
        if (cur.side === 'enemy') { b.phase = 'enemy'; b.enemyTimer = 0.55; }
        else { b.phase = 'select'; b.menuIndex = 0; b.pendingSkill = null; }
        return;
      }
      b.turn++;
    }
  };
  Core.prototype.calcDamage = function (atk, def, bonus) {
    return Math.max(1, Math.round(num(atk, 1) + num(bonus, 0) - num(def, 0) * 0.5 + (Math.random() * 4 - 2)));
  };
  Core.prototype.endTurn = function () {
    if (!this.state.battle) return;
    this.state.battle.turn++;
    this.nextTurn();
  };
  Core.prototype.playerAttack = function () {
    var s = this.state, b = s.battle, live = this.aliveEnemies(), target, actor, cur, dmg;
    if (!b || !live.length) return;
    target = live[clamp(b.menuIndex, 0, live.length - 1)];
    cur = b.order[b.turn % b.order.length];
    actor = s.party[cur.index];
    dmg = this.calcDamage(actor.atk, target.def, b.bonus[cur.index]);
    target.hp = Math.max(0, target.hp - dmg);
    b.log.push(actor.name + ' 攻击 ' + target.name + '，造成 ' + dmg + ' 点伤害');
    this.sfx('hit');
    this.endTurn();
  };
  Core.prototype.playerSkill = function () {
    var s = this.state, b = s.battle, cur = b.order[b.turn % b.order.length], actor = s.party[cur.index], id, sk, target, heal;
    if (!actor || !actor.skills) return;
    id = actor.skills[clamp(b.menuIndex, 0, actor.skills.length - 1)];
    sk = this.data.skills[id];
    if (!sk) return;
    if (actor.mp < num(sk.cost, 0)) { this.setToast('灵力不足'); this.sfx('bump'); return; }
    actor.mp -= num(sk.cost, 0);
    if (sk.type === 'heal' || sk.type === 'buff') {
      target = this.aliveParty().sort(function (a, c) { return a.hp / a.maxHp - c.hp / c.maxHp; })[0] || actor;
      heal = num(sk.power, 10);
      if (sk.type === 'buff') { b.bonus[cur.index] = num(b.bonus[cur.index], 0) + heal; b.log.push(actor.name + ' 施展 ' + sk.name + '，攻击提升'); }
      else { target.hp = clamp(target.hp + heal, 0, target.maxHp); b.log.push(actor.name + ' 施展 ' + sk.name + '，' + target.name + ' 恢复 ' + heal + ' 点'); }
      this.sfx('heal');
      this.endTurn();
    } else {
      b.pendingSkill = id;
      b.phase = 'target'; b.menuIndex = 0;
      this.sfx('confirm');
    }
  };
  Core.prototype.playerSkillTarget = function () {
    var s = this.state, b = s.battle, live = this.aliveEnemies(), target, cur, actor, sk, dmg;
    if (!live.length) return;
    target = live[clamp(b.menuIndex, 0, live.length - 1)];
    cur = b.order[b.turn % b.order.length];
    actor = s.party[cur.index];
    sk = this.data.skills[b.pendingSkill] || { name: '技能', power: 5 };
    dmg = this.calcDamage(actor.atk, target.def, num(sk.power, 0) + num(b.bonus[cur.index], 0));
    target.hp = Math.max(0, target.hp - dmg);
    b.log.push(actor.name + ' 施展 ' + sk.name + '，造成 ' + dmg + ' 点伤害');
    b.pendingSkill = null;
    this.sfx('hit');
    this.endTurn();
  };
  Core.prototype.playerItem = function () {
    var s = this.state, b = s.battle, ids = [], id, it, cur, actor, key, n;
    for (key in s.inventory) {
      if (!Object.prototype.hasOwnProperty.call(s.inventory, key)) continue;
      it = this.data.items[key];
      if (it && (it.heal || it.mp)) ids.push(key);
    }
    id = ids[clamp(b.menuIndex, 0, ids.length - 1)];
    if (!id) return;
    it = this.data.items[id];
    cur = b.order[b.turn % b.order.length];
    actor = s.party[cur.index];
    actor.hp = clamp(actor.hp + num(it.heal, 0), 0, actor.maxHp);
    actor.mp = clamp(actor.mp + num(it.mp, 0), 0, actor.maxMp);
    s.inventory[id]--;
    if (s.inventory[id] <= 0) delete s.inventory[id];
    b.log.push(actor.name + ' 使用 ' + it.name);
    this.sfx('heal');
    this.endTurn();
  };
  Core.prototype.tryEscape = function () {
    var s = this.state, b = s.battle, cur = b.order[b.turn % b.order.length], actor = s.party[cur.index];
    var chance = 0.35 + num(actor.speed, 8) * 0.01;
    if (Math.random() < chance) { this.endBattle('escape'); return; }
    b.log.push('没能逃脱！');
    this.sfx('bump');
    this.endTurn();
  };
  Core.prototype.confirmBattle = function () {
    var b = this.state.battle;
    if (!b || b.phase === 'enemy') return;
    if (b.phase === 'select') {
      if (b.menuIndex === 0) { b.phase = 'target'; b.menuIndex = 0; this.sfx('confirm'); }
      else if (b.menuIndex === 1) { b.phase = 'skill'; b.menuIndex = 0; this.sfx('menu'); }
      else if (b.menuIndex === 2) { b.phase = 'item'; b.menuIndex = 0; this.sfx('menu'); }
      else this.tryEscape();
    } else if (b.phase === 'target') {
      if (b.pendingSkill) this.playerSkillTarget(); else this.playerAttack();
    } else if (b.phase === 'skill') this.playerSkill();
    else if (b.phase === 'item') this.playerItem();
  };
  Core.prototype.enemyAct = function () {
    var s = this.state, b = s.battle, cur, e, alive, target, dmg;
    if (!b || b.phase !== 'enemy') return;
    cur = b.order[b.turn % b.order.length];
    e = b.enemies[cur.index];
    alive = this.aliveParty();
    if (!e || e.hp <= 0 || !alive.length) { this.endTurn(); return; }
    target = alive[rnd(alive.length)];
    dmg = this.calcDamage(e.atk, target.def, 0);
    target.hp = Math.max(0, target.hp - dmg);
    b.log.push(e.name + ' 攻击 ' + target.name + '，造成 ' + dmg + ' 点伤害');
    this.sfx('hit');
    this.endTurn();
  };
  Core.prototype.updateBattle = function (dt) {
    var b = this.state.battle;
    if (b && b.phase === 'enemy') {
      b.enemyTimer -= dt;
      if (b.enemyTimer <= 0) this.enemyAct();
    }
  };
  Core.prototype.endBattle = function (result) {
    var s = this.state, b = s.battle, opts, sumExp = 0, sumGold = 0, p, i, need, self = this;
    if (!b) return;
    opts = b.opts || {};
    s.battle = null;
    if (result === 'win') {
      for (i = 0; i < b.enemies.length; i++) { sumExp += num(b.enemies[i].exp, 0); sumGold += num(b.enemies[i].gold, 0); }
      s.gold += sumGold;
      p = s.party[0];
      if (p) {
        p.exp += sumExp;
        need = p.level * 20;
        while (p.exp >= need) {
          p.exp -= need; p.level++;
          p.maxHp += 5; p.maxMp += 2; p.atk += 2; p.def += 1;
          p.hp = p.maxHp; p.mp = p.maxMp;
          this.setToast(p.name + ' 升到了 Lv.' + p.level + '！');
          this.sfx('level');
          need = p.level * 20;
        }
      }
      s.encounterCooldown = 3;
      this.sfx('win');
      if (opts.winDialogue) this.showDialogue(this.resolveDialogue(opts.winDialogue), function () { if (opts.onEnd) opts.onEnd(result); });
      else { s.mode = 'play'; if (opts.onEnd) opts.onEnd(result); }
    } else if (result === 'escape') {
      s.mode = 'play'; s.encounterCooldown = 3;
      this.setToast('成功逃脱');
      if (opts.onEnd) opts.onEnd(result);
    } else {
      s.mode = 'gameover';
      this.sfx('lose');
      if (opts.onEnd) opts.onEnd(result);
    }
  };

  /* ---------- 输入分发 ---------- */
  Core.prototype.handleAction = function (a) {
    var s = this.state, n, items, tab;
    if (a === 'mute') { this.toggleMute(); return; }
    if (a === 'menu') {
      if (s.mode === 'play') this.openMenu();
      else if (s.mode === 'menu') this.closeMenu();
      return;
    }
    switch (s.mode) {
      case 'title':
        if (a === 'up') { s.titleIndex = (s.titleIndex + 2) % 3; this.sfx('menu'); }
        else if (a === 'down') { s.titleIndex = (s.titleIndex + 1) % 3; this.sfx('menu'); }
        else if (a === 'confirm' || a === 'attack') {
          if (s.titleIndex === 0) this.newGame();
          else if (s.titleIndex === 1) this.loadGame();
          else this.showDialogue([
            { who: '', text: '悟空外传 · 纯前端剧情冒险' },
            { who: '', text: '由提取数据驱动，无模拟器运行。' },
            { who: '', text: '方向键移动，J 确认，M 打开菜单。' }
          ], null, 'title');
        }
        break;
      case 'play':
        if (a === 'up') this.move(0, -1);
        else if (a === 'down') this.move(0, 1);
        else if (a === 'left') this.move(-1, 0);
        else if (a === 'right') this.move(1, 0);
        else if (a === 'confirm' || a === 'attack') this.interact();
        else if (a === 'cancel') this.openMenu();
        break;
      case 'dialogue':
        if (a === 'confirm' || a === 'cancel' || a === 'attack') this.advanceDialogue();
        break;
      case 'menu':
        tab = this.menuTabs[s.menuTab];
        items = this.menuItems();
        n = items.length || 1;
        if (a === 'up') { s.menuIndex = (s.menuIndex - 1 + n) % n; this.sfx('menu'); }
        else if (a === 'down') { s.menuIndex = (s.menuIndex + 1) % n; this.sfx('menu'); }
        else if (a === 'left') { s.menuTab = (s.menuTab + 3) % 4; s.menuIndex = 0; this.sfx('menu'); }
        else if (a === 'right') { s.menuTab = (s.menuTab + 1) % 4; s.menuIndex = 0; this.sfx('menu'); }
        else if (a === 'confirm' || a === 'attack') this.activateMenu();
        else if (a === 'cancel') this.closeMenu();
        break;
      case 'battle':
        n = this.battleCount();
        if (a === 'up') { s.battle.menuIndex = (s.battle.menuIndex - 1 + n) % n; this.sfx('menu'); }
        else if (a === 'down') { s.battle.menuIndex = (s.battle.menuIndex + 1) % n; this.sfx('menu'); }
        else if (a === 'confirm' || a === 'attack') this.confirmBattle();
        else if (a === 'cancel') {
          if (s.battle.phase !== 'select' && s.battle.phase !== 'enemy') { s.battle.phase = 'select'; s.battle.pendingSkill = null; s.battle.menuIndex = 0; this.sfx('cancel'); }
        }
        break;
      case 'ending':
      case 'gameover':
        if (a === 'confirm' || a === 'attack' || a === 'cancel') {
          if (s.mode === 'ending' && this.scriptOps) { s.mode = 'play'; this.stepScript(); }
          else this.toTitle();
        }
        break;
      default:
        break;
    }
  };

  Core.prototype.update = function (dt, input) {
    if (this.toast) { this.toast.t -= dt; if (this.toast.t <= 0) this.toast = null; }
    var guard = 0, a;
    while (guard++ < 10 && input && typeof input.consume === 'function' && (a = input.consume())) this.handleAction(a);
    if (this.state.mode === 'battle') this.updateBattle(dt);
  };

  WK.Core = Core;
  WK.defaultData = buildDefaultData;
  WK.normalizeData = normalizeData;
  WK.SAVE_KEY = SAVE_KEY;
})();
