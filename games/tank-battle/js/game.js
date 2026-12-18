/* 坦克大战 · 主引擎(状态机 / 物理 / AI / 道具 / 画面) — 对齐 NES 原版 Battle City */
(function () {
  'use strict';
  const TG = window.TG || {};
  const C = TG.C, R = TG.R, DIR = C.DIR, DX = C.DX, DY = C.DY, TT = C.TT;
  const STEP = 1 / 60;

  const K_UP = ['ArrowUp', 'KeyW'], K_DOWN = ['ArrowDown', 'KeyS'];
  const K_LEFT = ['ArrowLeft', 'KeyA'], K_RIGHT = ['ArrowRight', 'KeyD'];
  const K_CONFIRM = ['Enter', 'Space', 'KeyJ', 'NumpadEnter', 'Numpad0', 'Slash'];

  class Game {
    constructor(canvas, ui) {
      this.canvas = canvas;
      this.ui = ui;
      this.sfx = new TG.Sfx();
      this.input = new TG.Input();
      R.attachCanvas(canvas);

      this.state = 'title';
      this.frame = 0;
      this.acc = 0;
      this._last = 0;

      this.titleCursor = 0;
      this.hiScore = C.HI_SCORE_DEFAULT;
      this.titleScore = 0;
      this.mode = 1;
      this.stage = 1;
      this.mapIdx = 0;
      this.custom = false;
      this.pendingNib = null;

      this.players = [];
      this.enemies = [];
      this.bullets = [];
      this.effects = [];
      this.powerup = null;
      this.types = new Uint8Array(26 * 26);
      this.tiles = new Uint8Array(26 * 26);
      this.eagleDead = false;
      this.freeze = 0;
      this.shovel = 0;
      this.wallAppearance = 'brick';
      this.spawn = { list: [], index: 0, point: 0, timer: 0, delay: 120 };
      this.killed = 0;
      this.paused = false;
      this.timer = 0;
      this.tally = null;
      this.curtain = null;
      this.selectAuto = 0;
      this.selectRepeat = 0;

      // 建造模式
      this.con = { grid: new Uint8Array(13 * 13), cx: 6, cy: 6, tile: 1, mouse: null };

      this.input.attach();
      this.input.bindTouch(ui.touch);
      this.bindUI();
      this.loop = this.loop.bind(this);
      requestAnimationFrame((ts) => { this._last = ts; requestAnimationFrame(this.loop); });
    }

    /* ================= 初始化辅助 ================= */

    createPlayer(idx) {
      const pos = C.PLAYER_SPAWN[idx];
      return {
        id: idx === 0 ? 'p1' : 'p2', idx: idx,
        present: true, alive: true, eliminated: false,
        x: pos[0] - 8, y: pos[1] - 8, dir: DIR.UP,
        spawning: C.PLAYER_SPAWN_ANIM, shield: C.SHIELD_SPAWN, frozen: 0,
        stars: 0, lives: 3, score: 0, kills: [0, 0, 0, 0],
        animFrame: 0, animDist: 0, cooldown: 0, respawnTimer: 0,
        iceSlide: 0, moving: false, nextLifeAt: C.EXTRA_LIFE_EVERY
      };
    }

    bindUI() {
      const ui = this.ui;
      const bind = (el, fn) => {
        if (!el) return;
        el.addEventListener('click', (e) => {
          this.sfx.ensure();
          if (e && e.currentTarget && e.currentTarget.blur) e.currentTarget.blur();
          fn(e);
        });
      };
      bind(ui.btnPause, () => this.togglePauseButton());
      bind(ui.btnMute, () => this.toggleMute());
      bind(ui.btnTitle, () => { this.sfx.ensure(); this.returnToTitle(); });
      // 建造模式按钮
      if (ui.conBar) {
        ui.conBar.addEventListener('click', (e) => {
          const btn = e.target && e.target.closest ? e.target.closest('[data-con]') : null;
          if (!btn) return;
          const act = btn.dataset.con;
          if (act === 'tile') { this.con.tile = parseInt(btn.dataset.idx, 10); this.sfx.menuMove(); }
          else if (act === 'play') { this.playConstruction(); }
          else if (act === 'exit') { this.exitConstruction(); }
        });
      }
      if (this.canvas) {
        this.canvas.addEventListener('contextmenu', (e) => { if (this.state === 'construction') e.preventDefault(); });
        this.canvas.addEventListener('pointerdown', (e) => {
          if (this.state !== 'construction') return;
          this.sfx.ensure();
          const rect = this.canvas.getBoundingClientRect();
          const lx = Math.floor((e.clientX - rect.left) / rect.width * 256);
          const ly = Math.floor((e.clientY - rect.top) / rect.height * 224) + 8; // 逻辑坐标(含顶部 8px 裁切)
          const mc = Math.floor((lx - 16) / 16), mr = Math.floor((ly - 16) / 16);
          if (mc < 0 || mc > 12 || mr < 0 || mr > 12) return;
          this.con.cx = mc; this.con.cy = mr;
          const erase = e.button === 2;
          this.con.grid[mr * 13 + mc] = erase ? 0 : this.con.tile;
          this.sfx.click();
        });
      }
    }

    togglePauseButton() {
      if (this.state === 'playing') {
        this.paused = !this.paused;
        if (this.paused) this.sfx.pauseOn(); else this.sfx.pauseOff();
        this.updateButtons();
      }
    }

    toggleMute() {
      this.sfx.setMuted(!this.sfx.muted);
      if (this.ui.btnMute) this.ui.btnMute.textContent = this.sfx.muted ? '音效 关' : '音效 开';
      this.sfx.ensure();
      if (!this.sfx.muted) this.sfx.click();
    }

    updateButtons() {
      if (this.ui.btnPause) this.ui.btnPause.textContent = (this.state === 'playing' && this.paused) ? '继续' : '暂停';
      if (this.ui.conBar) this.ui.conBar.classList.toggle('hidden', this.state !== 'construction');
    }

    /* ================= 主循环 ================= */

    loop(ts) {
      requestAnimationFrame(this.loop);
      if (!this._last) this._last = ts;
      let dt = (ts - this._last) / 1000;
      this._last = ts;
      if (dt < 0) dt = 0;
      if (dt > 0.1) dt = 0.1;
      this.acc += dt;
      let steps = 0;
      while (this.acc >= STEP && steps < 6) {
        this.acc -= STEP;
        this.tick();
        steps++;
      }
      if (steps >= 6) this.acc = 0;
      this.render();
    }

    tick() {
      this.frame++;
      if (this.input.wasPressed('KeyM')) this.toggleMute();
      this.update();
      this.input.endFrame();
    }

    update() {
      switch (this.state) {
        case 'title': this.updateTitle(); break;
        case 'stageSelect': this.updateStageSelect(); break;
        case 'curtain': this.updateCurtain(); break;
        case 'playing': this.updatePlayingInput(); break;
        case 'clearDelay':
          this.timer--;
          this.updateEffects();
          if (this.timer <= 0) this.initTally();
          break;
        case 'tally': this.updateTally(); break;
        case 'dying':
          this.timer--;
          this.updateEffects();
          if (this.timer <= 0) this.finishGameOver();
          break;
        case 'gameover':
          this.updateEffects();
          if (this.input.anyPressed(K_CONFIRM)) { this.sfx.confirm(); this.returnToTitle(); }
          break;
        case 'construction': this.updateConstruction(); break;
        default: break;
      }
    }

    /* ================= 标题画面 ================= */

    updateTitle() {
      const inp = this.input;
      let dir = 0;
      if (inp.anyPressed(K_UP) || inp.anyPressed(K_LEFT)) dir = -1;
      else if (inp.anyPressed(K_DOWN) || inp.anyPressed(K_RIGHT)) dir = 1;
      if (dir !== 0) {
        this.titleCursor = (this.titleCursor + dir + 3) % 3;
        this.sfx.menuMove();
      }
      if (inp.anyPressed(K_CONFIRM)) {
        this.sfx.confirm();
        if (this.titleCursor === 2) this.enterConstruction();
        else this.startNewGame(this.titleCursor + 1);
      }
    }

    startNewGame(mode) {
      this.mode = mode;
      this.stage = 1;
      this.custom = false;
      this.players = [];
      for (let i = 0; i < mode; i++) this.players.push(this.createPlayer(i));
      this.startCurtain('close', () => {
        this.state = 'stageSelect';
        this.selectAuto = 600;
        this.selectRepeat = 0;
        this.updateButtons();
      });
    }

    returnToTitle() {
      this.state = 'title';
      this.titleCursor = 0;
      this.paused = false;
      this.custom = false;
      this.enemies = [];
      this.bullets = [];
      this.effects = [];
      this.powerup = null;
      this.curtain = null;
      this.tally = null;
      if (this.players[0]) this.titleScore = this.players[0].score;
      this.updateButtons();
    }

    /* ================= 选关 / 幕布 / 开始关卡 ================= */

    updateStageSelect() {
      const inp = this.input;
      const leftDown = inp.anyDown(K_LEFT), rightDown = inp.anyDown(K_RIGHT);
      let dir = 0;
      if (inp.anyPressed(K_LEFT)) dir = -1;
      else if (inp.anyPressed(K_RIGHT)) dir = 1;
      if (dir === 0 && (leftDown || rightDown)) {
        this.selectRepeat++;
        if (this.selectRepeat >= 10) {
          this.selectRepeat = 0;
          dir = rightDown ? 1 : -1;
        }
      } else {
        this.selectRepeat = 0;
      }
      if (dir !== 0) {
        this.stage = ((this.stage - 1 + dir + C.STAGE_WRAP) % C.STAGE_WRAP) + 1;
        this.sfx.menuMove();
        this.selectAuto = Math.max(this.selectAuto, 240);
      }
      if (inp.anyPressed(K_CONFIRM)) {
        this.sfx.confirm();
        this.launchStage();
        return;
      }
      if (this.selectAuto > 0) {
        this.selectAuto--;
        if (this.selectAuto === 0) this.launchStage();
      }
    }

    launchStage() {
      this.prepareStage();
      this.startCurtain('open', () => {
        this.state = 'playing';
        this.paused = false;
        this.updateButtons();
        this.sfx.stageStart();
      });
    }

    startCurtain(mode, next) {
      this.state = 'curtain';
      this.curtain = { mode: mode, t: 0, dur: 30, next: next };
      this.updateButtons();
    }

    updateCurtain() {
      const c = this.curtain;
      if (!c) { this.state = 'title'; return; }
      c.t++;
      if (c.t >= c.dur) {
        const fn = c.next;
        this.curtain = null;
        if (fn) fn();
      }
    }

    prepareStage() {
      const mapIdx = (this.stage - 1) % C.STAGE_WRAP;
      this.mapIdx = mapIdx;
      const nib = this.pendingNib || R.stageNibbles(mapIdx);
      this.pendingNib = null;
      const f = R.buildFieldFromNibbles(nib);
      this.types = f.types;
      this.tiles = f.tiles;
      R.setWallCells(this.types, this.tiles, 'brick');
      this.eagleDead = false;
      this.freeze = 0;
      this.shovel = 0;
      this.wallAppearance = 'brick';
      this.enemies = [];
      this.bullets = [];
      this.effects = [];
      this.powerup = null;
      this.killed = 0;
      this.paused = false;
      this.tally = null;
      const baseDelay = C.SPAWN_DELAY_BASE - this.stage * 4 - (this.mode === 2 ? 20 : 0);
      this.spawn = {
        list: R.enemySequence(mapIdx),
        index: 0, point: 0,
        delay: Math.max(30, baseDelay),
        timer: Math.max(30, baseDelay) + 30
      };
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        const pos = C.PLAYER_SPAWN[p.idx];
        p.x = pos[0] - 8;
        p.y = pos[1] - 8;
        p.dir = DIR.UP;
        p.kills = [0, 0, 0, 0];
        p.cooldown = 0;
        p.frozen = 0;
        p.iceSlide = 0;
        p.respawnTimer = 0;
        p.shield = 0;
        p.animFrame = 0;
        p.animDist = 0;
        if (!p.eliminated) {
          p.alive = true;
          p.spawning = C.PLAYER_SPAWN_ANIM;
        }
      }
    }

    /* ================= 地形与碰撞 ================= */

    cellType(x, y) {
      const col = (x - 16) >> 3, row = (y - 16) >> 3;
      if (col < 0 || col > 25 || row < 0 || row > 25) return TT.STEEL;
      return this.types[row * 26 + col];
    }

    isOnIce(t) {
      return this.cellType(t.x + 8, t.y + 8) === TT.ICE;
    }

    canPlaceTank(x, y) {
      if (x < 16 || y < 16 || x + 16 > 224 || y + 16 > 224) return false;
      const E = C.EAGLE;
      if (x < E.x + E.w && x + 16 > E.x && y < E.y + E.h && y + 16 > E.y) return false;
      const c0 = (x - 16) >> 3, c1 = (x + 15 - 16) >> 3;
      const r0 = (y - 16) >> 3, r1 = (y + 15 - 16) >> 3;
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const t = this.types[r * 26 + c];
          if (t === TT.BRICK || t === TT.STEEL || t === TT.WATER) return false;
        }
      }
      return true;
    }

    tryMove(t, dir) {
      const nx = t.x + DX[dir], ny = t.y + DY[dir];
      if (this.canPlaceTank(nx, ny)) {
        t.x = nx; t.y = ny;
        t.animDist++;
        if (t.animDist >= 8) { t.animDist = 0; t.animFrame ^= 1; }
        return true;
      }
      return false;
    }

    setDir(t, dir) {
      if (t.dir === dir) return;
      const wasH = t.dir === DIR.LEFT || t.dir === DIR.RIGHT;
      const isH = dir === DIR.LEFT || dir === DIR.RIGHT;
      t.dir = dir;
      if (wasH !== isH) {
        if (isH) {
          const ny = Math.round(t.y / 8) * 8;
          if (this.canPlaceTank(t.x, ny)) t.y = ny;
        } else {
          const nx = Math.round(t.x / 8) * 8;
          if (this.canPlaceTank(nx, t.y)) t.x = nx;
        }
      }
    }

    canMoveDir(t, dir) {
      let x = t.x, y = t.y;
      const wasH = t.dir === DIR.LEFT || t.dir === DIR.RIGHT;
      const isH = dir === DIR.LEFT || dir === DIR.RIGHT;
      if (wasH !== isH) {
        if (isH) y = Math.round(y / 8) * 8;
        else x = Math.round(x / 8) * 8;
      }
      if (!this.canPlaceTank(x, y)) return false;
      return this.canPlaceTank(x + DX[dir], y + DY[dir]);
    }

    /* ================= 游戏进行中 ================= */

    updatePlayingInput() {
      const inp = this.input;
      if (inp.wasPressed('KeyP') || inp.wasPressed('Escape') || inp.wasPressed('Enter')) {
        this.paused = !this.paused;
        if (this.paused) this.sfx.pauseOn(); else this.sfx.pauseOff();
        this.updateButtons();
        return;
      }
      if (this.paused) return;
      this.updatePlaying();
    }

    updatePlaying() {
      if (this.freeze > 0) this.freeze--;
      if (this.shovel > 0) {
        this.shovel--;
        if (this.shovel === 0) {
          this.wallAppearance = 'brick';
          R.setWallCells(this.types, this.tiles, 'brick');
        } else if (this.shovel <= C.SHOVEL_BLINK) {
          const phase = Math.floor(this.shovel / C.SHOVEL_BLINK_PERIOD) & 1;
          const want = phase ? 'steel' : 'brick';
          if (want !== this.wallAppearance) {
            this.wallAppearance = want;
            R.setWallCells(this.types, this.tiles, want);
          }
        }
      }

      for (let i = 0; i < this.players.length; i++) this.updatePlayer(this.players[i]);
      if (this.state !== 'playing') return;

      this.spawnEnemyTick();
      const list = this.enemies.slice();
      for (let i = 0; i < list.length; i++) {
        if (list[i].alive) this.updateEnemy(list[i]);
      }
      if (this.state !== 'playing') return;

      this.updateBullets();
      if (this.state !== 'playing') return;

      this.updatePowerupPickup();
      this.updateEffects();

      if (this.spawn.index >= this.spawn.list.length && this.enemies.length === 0) {
        this.state = 'clearDelay';
        this.timer = 90;
        this.sfx.stageClear();
        this.updateButtons();
      }
    }

    playerDirCodes(idx) {
      if (idx === 0) {
        const up = ['KeyW'], down = ['KeyS'], left = ['KeyA'], right = ['KeyD'];
        if (this.mode === 1) {
          up.push('ArrowUp'); down.push('ArrowDown'); left.push('ArrowLeft'); right.push('ArrowRight');
        }
        return [up, right, down, left];
      }
      return [['ArrowUp'], ['ArrowRight'], ['ArrowDown'], ['ArrowLeft']];
    }

    playerFireDown(idx) {
      if (idx === 0) {
        return this.input.anyDown(this.mode === 1
          ? ['KeyJ', 'Space', 'Numpad0', 'Slash']
          : ['KeyJ', 'Space']);
      }
      return this.input.anyDown(['Numpad0', 'NumpadDecimal', 'Slash', 'Period', 'NumpadEnter']);
    }

    updatePlayer(p) {
      if (p.eliminated) return;
      if (p.respawnTimer > 0) {
        p.respawnTimer--;
        if (p.respawnTimer === 0) this.respawnPlayer(p);
        return;
      }
      if (!p.alive) return;
      if (p.spawning > 0) {
        p.spawning--;
        if (p.spawning === 0) {
          p.shield = C.SHIELD_SPAWN;
          this.sfx.spawnPop();
        }
        return;
      }
      if (p.shield > 0) p.shield--;
      if (p.frozen > 0) p.frozen--;
      if (p.cooldown > 0) p.cooldown--;

      const codes = this.playerDirCodes(p.idx);
      const dir = this.input.resolveDir(codes);
      const onIce = this.isOnIce(p);
      p.moving = false;

      if (p.frozen <= 0) {
        if (dir >= 0) {
          this.setDir(p, dir);
          p.moving = this.tryMove(p, p.dir);
          p.iceSlide = onIce ? 6 : 0;
        } else if (onIce && p.iceSlide > 0) {
          p.moving = this.tryMove(p, p.dir);
          p.iceSlide--;
        } else {
          p.iceSlide = 0;
        }
      }

      if (this.playerFireDown(p.idx) && p.cooldown <= 0) {
        this.firePlayer(p);
      }
    }

    countOwnBullets(owner) {
      let n = 0;
      for (let i = 0; i < this.bullets.length; i++) {
        const b = this.bullets[i];
        if (b.alive && b.owner === owner) n++;
      }
      return n;
    }

    firePlayer(p) {
      const maxB = p.stars >= 2 ? 2 : 1;
      if (this.countOwnBullets(p.id) >= maxB) return false;
      this.spawnBullet({
        x: p.x + 8 + DX[p.dir] * 10,
        y: p.y + 8 + DY[p.dir] * 10,
        dir: p.dir,
        speed: p.stars >= 1 ? 4 : 2,
        heavy: p.stars >= 3,
        owner: p.id,
        enemy: null
      });
      p.cooldown = C.BULLET_INTERVAL_PLAYER;
      this.sfx.shoot(true);
      return true;
    }

    spawnBullet(b) {
      b.alive = true;
      this.bullets.push(b);
    }

    playerById(owner) {
      for (let i = 0; i < this.players.length; i++) if (this.players[i].id === owner) return this.players[i];
      return null;
    }

    addScore(p, pts) {
      if (!p) return;
      p.score += pts;
      while (p.score >= p.nextLifeAt) {
        p.nextLifeAt += C.EXTRA_LIFE_EVERY;
        if (p.lives < C.MAX_LIVES && !p.eliminated) {
          p.lives++;
          this.sfx.life();
        }
      }
    }

    /* ---------- 敌军 ---------- */

    spawnEnemyTick() {
      const sp = this.spawn;
      if (sp.index >= sp.list.length) return;
      const maxOn = this.mode === 2 ? 6 : 4;
      if (this.enemies.length >= maxOn) return;
      if (sp.timer > 0) { sp.timer--; return; }
      const kind = sp.list[sp.index];
      const remaining = 20 - sp.index;
      const carrier = (remaining === 17 || remaining === 10 || remaining === 3);
      const pos = C.ENEMY_SPAWN[sp.point];
      sp.point = (sp.point + 1) % 3;
      sp.index++;
      this.enemies.push({
        kind: kind, x: pos[0] - 8, y: pos[1] - 8, dir: DIR.DOWN,
        animFrame: 0, animDist: 0, state: 'spawn', spawnTimer: C.SPAWN_ANIM,
        alive: true, carrier: carrier, hp: C.ENEMY[kind].hp, maxHp: C.ENEMY[kind].hp
      });
      sp.timer = sp.delay;
    }

    updateEnemy(e) {
      if (e.state === 'spawn') {
        e.spawnTimer--;
        if (e.spawnTimer <= 0) e.state = 'active';
        return;
      }
      if (this.freeze > 0) return;
      const kind = C.ENEMY[e.kind];

      // 射击: 该敌无在飞子弹时, 每帧 1/32 概率发射
      if (this.countEnemyBullets(e) === 0 && Math.random() < 1 / 32) this.enemyFire(e);

      // 移动(快速坦克每帧, 其余每两帧 1px)
      if ((this.frame % kind.speedEvery) !== 0) return;

      const aligned = ((e.x & 7) === 0) && ((e.y & 7) === 0);
      if (aligned && Math.random() < 1 / 16) {
        const nd = this.chooseEnemyDir(e);
        if (nd >= 0 && nd !== e.dir) { this.setDir(e, nd); return; }
      }
      const moved = this.tryMove(e, e.dir);
      if (!moved) {
        if (Math.random() < 0.25) {
          this.setDir(e, C.OPP[e.dir]);
        } else {
          const nd = this.chooseEnemyDir(e);
          this.setDir(e, nd >= 0 ? nd : C.OPP[e.dir]);
        }
      }
    }

    chooseEnemyDir(e) {
      const alive = [];
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        if (p.alive && p.spawning <= 0 && !p.eliminated) alive.push(p);
      }
      let tx = C.EAGLE.cx, ty = C.EAGLE.cy;
      if (alive.length && Math.random() < 0.55) {
        const p = alive[Math.floor(Math.random() * alive.length)];
        tx = p.x + 8; ty = p.y + 8;
      }
      const dx = tx - (e.x + 8), dy = ty - (e.y + 8);
      const hDir = dx > 0 ? DIR.RIGHT : DIR.LEFT;
      const vDir = dy > 0 ? DIR.DOWN : DIR.UP;
      const pref = Math.abs(dx) > Math.abs(dy) ? [hDir, vDir] : [vDir, hDir];
      const all = [DIR.UP, DIR.RIGHT, DIR.DOWN, DIR.LEFT];
      const rand = all.slice();
      for (let i = rand.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = rand[i]; rand[i] = rand[j]; rand[j] = t;
      }
      const cands = Math.random() < 0.5 ? [pref[0], pref[1]].concat(rand) : rand.concat(pref);
      const opp = C.OPP[e.dir];
      const seen = {}; const uniq = [];
      for (let i = 0; i < cands.length; i++) {
        const d = cands[i];
        if (d === e.dir || seen[d]) continue;
        seen[d] = true;
        uniq.push(d);
      }
      for (let i = 0; i < uniq.length; i++) {
        if (uniq[i] !== opp && this.canMoveDir(e, uniq[i])) return uniq[i];
      }
      for (let i = 0; i < uniq.length; i++) {
        if (this.canMoveDir(e, uniq[i])) return uniq[i];
      }
      return opp;
    }

    countEnemyBullets(e) {
      let n = 0;
      for (let i = 0; i < this.bullets.length; i++) {
        const b = this.bullets[i];
        if (b.alive && b.enemy === e) n++;
      }
      return n;
    }

    enemyFire(e) {
      this.spawnBullet({
        x: e.x + 8 + DX[e.dir] * 10,
        y: e.y + 8 + DY[e.dir] * 10,
        dir: e.dir,
        speed: C.ENEMY[e.kind].bulletSpeed,
        heavy: false,
        owner: 'e',
        enemy: e
      });
      this.sfx.shoot(false);
    }

    /* ---------- 子弹 ---------- */

    updateBullets() {
      const bl = this.bullets;
      for (let i = 0; i < bl.length; i++) {
        const b = bl[i];
        if (!b.alive) continue;
        for (let s = 0; s < b.speed && b.alive; s++) {
          b.x += DX[b.dir];
          b.y += DY[b.dir];
          this.bulletCollide(b);
        }
      }
      // 玩家子弹 vs 敌方子弹
      for (let i = 0; i < bl.length; i++) {
        const a = bl[i];
        if (!a.alive || a.owner === 'e') continue;
        for (let j = 0; j < bl.length; j++) {
          const b2 = bl[j];
          if (!b2.alive || b2.owner !== 'e') continue;
          if (Math.abs(a.x - b2.x) < 6 && Math.abs(a.y - b2.y) < 6) {
            a.alive = false;
            b2.alive = false;
            this.addImpact((a.x + b2.x) >> 1, (a.y + b2.y) >> 1, a.dir);
            this.sfx.brick();
            break;
          }
        }
      }
      this.bullets = bl.filter(function (b) { return b.alive; });
    }

    bulletCollide(b) {
      const bx = b.x, by = b.y;
      // 1) 边界
      if (bx < 16 || bx > 223 || by < 16 || by > 223) {
        const ex = Math.max(16, Math.min(223, bx));
        const ey = Math.max(16, Math.min(223, by));
        b.alive = false;
        this.addImpact(ex, ey, b.dir);
        this.sfx.steel();
        return;
      }
      // 2) 鹰基地
      const E = C.EAGLE;
      if (!this.eagleDead && bx >= E.x - 2 && bx <= E.x + E.w + 2 && by >= E.y - 2 && by <= E.y + E.h + 2) {
        b.alive = false;
        this.addImpact(bx, by, b.dir);
        this.destroyEagle();
        return;
      }
      // 3) 地形
      const c0 = Math.max(0, ((bx - 4) - 16) >> 3), c1 = Math.min(25, ((bx + 3) - 16) >> 3);
      const r0 = Math.max(0, ((by - 4) - 16) >> 3), r1 = Math.min(25, ((by + 3) - 16) >> 3);
      let hitBrick = false, hitSteel = false;
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const idx = r * 26 + c;
          const t = this.types[idx];
          if (t === TT.BRICK) {
            const cx = 16 + c * 8, cy = 16 + r * 8;
            const right = bx >= cx + 4, bottom = by >= cy + 4;
            const bit = bottom ? (right ? 8 : 4) : (right ? 2 : 1);
            const newMask = this.tiles[idx] & ~bit;
            hitBrick = true;
            if (newMask === 0) { this.types[idx] = TT.EMPTY; this.tiles[idx] = 0; }
            else this.tiles[idx] = newMask;
          } else if (t === TT.STEEL) {
            hitSteel = true;
            if (b.heavy) { this.types[idx] = TT.EMPTY; this.tiles[idx] = 0; }
          }
        }
      }
      if (hitBrick || hitSteel) {
        b.alive = false;
        this.addImpact(bx, by, b.dir);
        if (hitBrick) this.sfx.brick();
        else if (b.heavy && hitSteel) this.sfx.steel();
        else this.sfx.steel();
        return;
      }
      // 4) 坦克
      if (b.owner === 'e') {
        for (let i = 0; i < this.players.length; i++) {
          const p = this.players[i];
          if (!p.alive || p.spawning > 0 || p.eliminated) continue;
          if (Math.abs(bx - (p.x + 8)) < 12 && Math.abs(by - (p.y + 8)) < 12) {
            b.alive = false;
            this.addImpact(bx, by, b.dir);
            if (p.shield > 0) this.sfx.steel();
            else this.killPlayer(p);
            return;
          }
        }
      } else {
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i];
          if (!e.alive || e.state !== 'active') continue;
          if (Math.abs(bx - (e.x + 8)) < 12 && Math.abs(by - (e.y + 8)) < 12) {
            b.alive = false;
            this.addImpact(bx, by, b.dir);
            this.hitEnemy(e, b.owner);
            return;
          }
        }
        // 2P 误伤队友: 短暂定身(仍可开火)
        if (this.mode === 2) {
          for (let i = 0; i < this.players.length; i++) {
            const p = this.players[i];
            if (p.id === b.owner || !p.alive || p.spawning > 0 || p.eliminated) continue;
            if (p.shield > 0) continue;
            if (Math.abs(bx - (p.x + 8)) < 12 && Math.abs(by - (p.y + 8)) < 12) {
              b.alive = false;
              this.addImpact(bx, by, b.dir);
              p.frozen = C.STUN_FRAMES;
              this.sfx.stun();
              return;
            }
          }
        }
      }
    }

    hitEnemy(e, ownerId) {
      if (e.hp > 1) {
        e.hp--;
        e.hitFlash = 10;
        this.sfx.hitArmor();
        return;
      }
      this.killEnemy(e, ownerId);
    }

    killEnemy(e, ownerId) {
      if (!e.alive) return;
      e.alive = false;
      this.enemies = this.enemies.filter(function (x) { return x !== e; });
      this.addExplosion(e.x + 8, e.y + 8);
      this.sfx.explode(true);
      const p = this.playerById(ownerId);
      if (p) p.kills[e.kind]++;
      this.killed++;
      if (e.carrier) this.spawnPowerup();
    }

    /* ---------- 道具 ---------- */

    spawnPowerup() {
      const pos = C.POWERUP_POS[Math.floor(Math.random() * C.POWERUP_POS.length)];
      this.powerup = { type: Math.floor(Math.random() * 6), x: pos[0], y: pos[1] };
      this.sfx.powerAppear();
    }

    updatePowerupPickup() {
      const pu = this.powerup;
      if (!pu) return;
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        if (!p.alive || p.spawning > 0 || p.eliminated) continue;
        if (Math.abs((p.x + 8) - (pu.x + 8)) < 13 && Math.abs((p.y + 8) - (pu.y + 8)) < 13) {
          this.powerup = null;
          this.collectPowerup(p, pu.type);
          return;
        }
      }
    }

    collectPowerup(p, type) {
      this.sfx.pickup();
      this.addScore(p, C.EAGLE_SCORE);
      switch (type) {
        case C.POWERUP.HELMET:
          p.shield = Math.max(p.shield, C.SHIELD_HELMET);
          break;
        case C.POWERUP.CLOCK:
          this.freeze = C.FREEZE_FRAMES;
          break;
        case C.POWERUP.SHOVEL:
          this.shovel = C.SHOVEL_TOTAL;
          this.wallAppearance = 'steel';
          R.setWallCells(this.types, this.tiles, 'steel');
          break;
        case C.POWERUP.STAR:
          if (p.stars < 3) p.stars++;
          break;
        case C.POWERUP.GRENADE: {
          const list = this.enemies.slice();
          for (let i = 0; i < list.length; i++) {
            const e = list[i];
            if (e.state === 'active' && e.alive) this.killEnemy(e, p.id);
          }
          this.sfx.explode(true);
          break;
        }
        case C.POWERUP.TANK:
          if (p.lives < C.MAX_LIVES) p.lives++;
          this.sfx.life();
          break;
        default: break;
      }
    }

    /* ---------- 玩家死亡 / 基地被毁 ---------- */

    killPlayer(p) {
      if (!p.alive) return;
      p.alive = false;
      p.spawning = 0;
      p.stars = 0;
      p.shield = 0;
      p.frozen = 0;
      p.iceSlide = 0;
      p.cooldown = 0;
      this.bullets = this.bullets.filter(function (b) { return b.owner !== p.id; });
      this.addExplosion(p.x + 8, p.y + 8);
      this.sfx.playerDie();
      p.lives = Math.max(0, p.lives - 1);
      if (p.lives > 0) {
        p.respawnTimer = C.RESPAWN_DELAY;
      } else {
        p.eliminated = true;
        let anyLeft = false;
        for (let i = 0; i < this.players.length; i++) {
          const q = this.players[i];
          if (!q.eliminated && q.lives > 0) anyLeft = true;
        }
        if (!anyLeft) this.beginGameOver();
      }
    }

    respawnPlayer(p) {
      const pos = C.PLAYER_SPAWN[p.idx];
      p.x = pos[0] - 8;
      p.y = pos[1] - 8;
      p.dir = DIR.UP;
      p.alive = true;
      p.spawning = C.PLAYER_SPAWN_ANIM;
      p.shield = 0;
      p.frozen = 0;
      p.stars = 0;
      p.cooldown = 0;
      p.animFrame = 0;
      p.animDist = 0;
      p.iceSlide = 0;
    }

    destroyEagle() {
      if (this.eagleDead) return;
      this.eagleDead = true;
      this.addExplosion(C.EAGLE.cx, C.EAGLE.cy);
      this.addExplosion(C.EAGLE.cx - 14, C.EAGLE.cy - 10);
      this.addExplosion(C.EAGLE.cx + 12, C.EAGLE.cy + 6);
      this.sfx.explode(true);
      this.sfx.playerDie();
      this.beginGameOver();
    }

    beginGameOver() {
      if (this.state !== 'playing') return;
      this.state = 'dying';
      this.timer = 80;
      this.paused = false;
      this.updateButtons();
    }

    finishGameOver() {
      let best = this.hiScore;
      for (let i = 0; i < this.players.length; i++) {
        if (this.players[i].score > best) best = this.players[i].score;
      }
      this.hiScore = best;
      if (this.players[0]) this.titleScore = this.players[0].score;
      this.state = 'gameover';
      this.sfx.gameOver();
      this.updateButtons();
    }

    /* ---------- 特效 ---------- */

    addExplosion(cx, cy) {
      this.effects.push({ type: 'explosion', x: cx, y: cy, timer: C.EXPLOSION_FRAMES, dur: C.EXPLOSION_FRAMES });
    }
    addImpact(x, y, dir) {
      this.effects.push({ type: 'impact', x: Math.round(x) - 4, y: Math.round(y) - 4, dir: dir, timer: C.IMPACT_FRAMES });
    }
    updateEffects() {
      let any = false;
      for (let i = 0; i < this.effects.length; i++) {
        this.effects[i].timer--;
        if (this.effects[i].timer <= 0) any = true;
      }
      if (any) this.effects = this.effects.filter(function (f) { return f.timer > 0; });
    }

    /* ================= 结算画面 ================= */

    initTally() {
      const p1 = this.players[0];
      const p2 = this.mode === 2 ? this.players[1] : null;
      this.tally = {
        phase: 'run', typeIdx: 0, timer: 20,
        p1: { left: p1 ? p1.kills.slice() : [0, 0, 0, 0], rowPts: [0, 0, 0, 0], total: 0 },
        p2: p2 ? { left: p2.kills.slice(), rowPts: [0, 0, 0, 0], total: 0 } : null
      };
      this.state = 'tally';
      this.updateButtons();
    }

    updateTally() {
      const t = this.tally;
      if (!t) { this.afterTally(); return; }
      if (t.phase === 'run') {
        if (t.timer > 0) { t.timer--; return; }
        let any = false;
        const p1 = this.players[0];
        if (t.p1.left[t.typeIdx] > 0) {
          t.p1.left[t.typeIdx]--;
          t.p1.rowPts[t.typeIdx] += C.ENEMY[t.typeIdx].score;
          t.p1.total++;
          this.addScore(p1, C.ENEMY[t.typeIdx].score);
          any = true;
        }
        if (t.p2 && t.p2.left[t.typeIdx] > 0) {
          t.p2.left[t.typeIdx]--;
          t.p2.rowPts[t.typeIdx] += C.ENEMY[t.typeIdx].score;
          t.p2.total++;
          this.addScore(this.players[1], C.ENEMY[t.typeIdx].score);
          any = true;
        }
        if (any) {
          this.sfx.tick();
          t.timer = 8;
        } else {
          t.typeIdx++;
          if (t.typeIdx >= 4) {
            t.typeIdx = 3;
            t.phase = 'hold';
            t.timer = 130;
          } else {
            t.timer = 20;
          }
        }
      } else if (t.phase === 'hold') {
        t.timer--;
        if (t.timer <= 0) t.phase = 'done';
      } else {
        this.afterTally();
      }
    }

    afterTally() {
      if (this.custom) {
        this.custom = false;
        this.returnToTitle();
        return;
      }
      this.stage = (this.stage % C.STAGE_WRAP) + 1;
      this.startCurtain('close', () => {
        this.state = 'stageSelect';
        this.selectAuto = 150;
        this.selectRepeat = 0;
        this.updateButtons();
      });
    }

    /* ================= 建造模式 ================= */

    enterConstruction() {
      this.state = 'construction';
      this.con.grid.fill(0);
      this.con.cx = 6; this.con.cy = 6; this.con.tile = 1;
      this.hiScore = this.hiScore;
      this.updateButtons();
    }

    exitConstruction() {
      this.state = 'title';
      this.titleCursor = 2;
      this.updateButtons();
    }

    conNibble() {
      const nib = new Uint8Array(13 * 13);
      const map = [13, 4, 9, 10, 11, 12];
      for (let i = 0; i < 169; i++) {
        const c = this.con.grid[i];
        nib[i] = map[c >= 0 && c <= 5 ? c : 0];
      }
      return nib;
    }

    playConstruction() {
      this.custom = true;
      this.mode = 1;
      this.stage = 1;
      this.pendingNib = this.conNibble();
      this.players = [this.createPlayer(0)];
      this.launchStage();
    }

    updateConstruction() {
      const inp = this.input;
      let moved = false;
      if (inp.anyPressed(K_UP) && this.con.cy > 0) { this.con.cy--; moved = true; }
      if (inp.anyPressed(K_DOWN) && this.con.cy < 12) { this.con.cy++; moved = true; }
      if (inp.anyPressed(K_LEFT) && this.con.cx > 0) { this.con.cx--; moved = true; }
      if (inp.anyPressed(K_RIGHT) && this.con.cx < 12) { this.con.cx++; moved = true; }
      if (moved) this.sfx.menuMove();
      if (inp.wasPressed('Tab')) {
        this.con.tile = (this.con.tile + 1) % 6;
        this.sfx.menuMove();
      }
      for (let i = 0; i < 6; i++) {
        if (inp.wasPressed('Digit' + (i + 1))) { this.con.tile = i; this.sfx.menuMove(); }
      }
      if (inp.wasPressed('KeyJ') || inp.wasPressed('Space') || inp.wasPressed('KeyF')) {
        this.con.grid[this.con.cy * 13 + this.con.cx] = this.con.tile;
        this.sfx.click();
      }
      if (inp.wasPressed('KeyK') || inp.wasPressed('KeyX') || inp.wasPressed('Backspace')) {
        this.con.grid[this.con.cy * 13 + this.con.cx] = 0;
        this.sfx.click();
      }
      if (inp.wasPressed('Escape')) this.exitConstruction();
    }

    /* ================= 渲染 ================= */

    render() {
      switch (this.state) {
        case 'title': this.renderTitle(); break;
        case 'stageSelect': this.renderStageSelect(); break;
        case 'curtain': this.renderCurtain(); break;
        case 'playing':
        case 'clearDelay':
        case 'dying':
          this.renderField();
          break;
        case 'tally': this.renderTally(); break;
        case 'gameover': this.renderGameOver(); break;
        case 'construction': this.renderConstruction(); break;
        default: R.clear();
      }
      R.present();
    }

    renderTitle() {
      R.setBgPalette(3);
      R.clear();
      R.tileAt(0x5E, 2, 3, 0);
      R.tileAt(0x6B, 3, 3, 0);
      R.drawTextRight(R.fmtScore(this.titleScore), 9, 3, 0);
      R.drawText('HI-', 11, 3, 0);
      R.drawTextRight(R.fmtScore(this.hiScore), 19, 3, 0);

      R.drawBigText('BATTLE', 26, 46, 0);
      R.drawBigText('CITY', 60, 86, 0);

      R.drawText('1 PLAYER', 11, 17, 0);
      R.drawText('2 PLAYERS', 11, 19, 0);
      R.drawText('CONSTRUCTION', 11, 21, 0);

      for (let i = 0; i < 9; i++) R.tileAt(0x60 + i, 11 + i, 23, 0);
      R.drawText('© 1980 1985 NAMCO LTD.', 4, 25, 0);
      R.drawText('ALL RIGHTS RESERVED', 6, 27, 0);

      const rowY = [17, 19, 21][this.titleCursor];
      const cf = (this.frame >> 3) & 1;
      R.drawTank(0x00, DIR.RIGHT, cf, 64, rowY * 8 - 4, 0);
    }

    renderStageSelect() {
      R.setBgPalette(4);
      R.clear();
      for (let r = 0; r < 30; r++) {
        for (let c = 0; c < 32; c++) R.tileAt(0x11, c, r, 0);
      }
      // 原版 STAGE 专用字形(0x23-0x27) + 关卡数字, 居中于第 14 行
      const st = String(this.stage);
      const total = 5 + 1 + st.length;
      const start = Math.floor((32 - total) / 2);
      for (let i = 0; i < 5; i++) R.tileAt(0x23 + i, start + i, 14, 0);
      for (let i = 0; i < st.length; i++) R.tileAt(0x30 + (st.charCodeAt(i) - 48), start + 6 + i, 14, 0);
    }

    renderCurtain() {
      const c = this.curtain;
      if (!c) { R.clear(); return; }
      const k = Math.min(15, Math.floor(c.t / 2));
      if (c.mode === 'close') {
        R.setBgPalette(4);
        R.clear();
        const rows = Math.min(15, k);
        for (let r = 0; r < rows; r++) {
          for (let col = 0; col < 32; col++) {
            R.tileAt(0x11, col, r, 0);
            R.tileAt(0x11, col, 29 - r, 0);
          }
        }
      } else {
        this.renderField();
        const covered = Math.max(0, 15 - k);
        for (let r = 0; r < covered; r++) {
          for (let col = 0; col < 32; col++) {
            R.tileAt(0x11, col, r, 0);
            R.tileAt(0x11, col, 29 - r, 0);
          }
        }
      }
    }

    renderField() {
      const palIdx = [0, 1, 2, 1][(this.frame >> 5) & 3];
      R.setBgPalette(palIdx);
      R.clear();

      // 边界灰色块 (tile 0xFC), HUD 区域留黑
      for (let r = 0; r < 30; r++) {
        for (let c = 0; c < 32; c++) {
          if (r >= 2 && r <= 27 && c >= 2 && c <= 27) continue; // 战场
          if (r >= 2 && r <= 27 && c >= 28) continue;           // HUD 区
          R.bgTileAt(0xFC, c, r, 0, false);
        }
      }

      // 地形(非树)
      for (let r = 0; r < 26; r++) {
        for (let c = 0; c < 26; c++) {
          const idx = r * 26 + c;
          const t = this.tiles[idx];
          if (t === 0) continue;
          const ty = this.types[idx];
          if (ty === TT.TREE) continue;
          let slot = 0;
          if (ty === TT.BRICK) slot = 0;
          else if (ty === TT.WATER) slot = 1;
          else if (ty === TT.STEEL || ty === TT.ICE) slot = 3;
          R.bgTile(t, 16 + c * 8, 16 + r * 8, slot, false);
        }
      }

      // 鹰基地
      R.drawEagle(C.EAGLE.x, C.EAGLE.y, this.eagleDead);

      // 道具(闪烁)
      if (this.powerup && ((this.frame >> 3) & 1) === 0) {
        R.drawPowerup(this.powerup.type, this.powerup.x, this.powerup.y);
      }

      // 玩家与出生星
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        if (!p.alive || p.eliminated) continue;
        if (p.spawning > 0) {
          const prog = 1 - p.spawning / C.PLAYER_SPAWN_ANIM;
          const step = Math.min(15, Math.floor(prog * 16));
          const f = step < 8 ? step : 15 - step;
          R.drawStar(f, p.x + 4, p.y);
        } else {
          R.drawTank(p.stars * 0x20, p.dir, p.animFrame, p.x, p.y, p.idx === 0 ? 0 : 1);
          if (p.shield > 0) this.drawShield(p.x, p.y);
        }
      }

      // 敌军
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (!e.alive) continue;
        if (e.state === 'spawn') {
          const prog = 1 - e.spawnTimer / C.SPAWN_ANIM;
          const step = Math.min(15, Math.floor(prog * 16));
          const f = step < 8 ? step : 15 - step;
          R.drawStar(f, e.x + 4, e.y);
          continue;
        }
        const kind = C.ENEMY[e.kind];
        let base = kind.base;
        let pal = 2;
        if (e.kind === 3) {
          const flip = (this.frame >> 3) & 1;
          if (e.hp >= 4) pal = flip ? 1 : 2;
          else if (e.hp === 3) pal = flip ? 0 : 2;
          else if (e.hp === 2) pal = flip ? 1 : 0;
          else pal = 2;
          if (e.hitFlash > 0) { e.hitFlash--; pal = (this.frame & 2) ? 3 : 2; }
        }
        if (e.carrier) pal = ((this.frame >> 2) & 1) ? 3 : 2;
        R.drawTank(base, e.dir, e.animFrame, e.x, e.y, pal);
      }

      // 子弹
      for (let i = 0; i < this.bullets.length; i++) {
        const b = this.bullets[i];
        if (!b.alive) continue;
        const col = b.owner === 'e' ? R.spPals[2][3] : R.spPals[b.owner === 'p1' ? 0 : 1][3];
        R.fillRect(Math.round(b.x) - 2, Math.round(b.y) - 2, 4, 4, col);
        R.fillRect(Math.round(b.x) - 1, Math.round(b.y) - 1, 2, 2, R.u32(0x20));
      }

      // 特效
      for (let i = 0; i < this.effects.length; i++) {
        const f = this.effects[i];
        if (f.type === 'explosion') {
          const frame = Math.floor((f.dur - f.timer) / 6) & 1;
          R.drawExplosion(frame, f.x, f.y);
        } else if (f.type === 'impact') {
          R.drawImpact(f.dir, f.x, f.y);
        }
      }

      // 树冠覆盖层
      for (let r = 0; r < 26; r++) {
        for (let c = 0; c < 26; c++) {
          const idx = r * 26 + c;
          if (this.types[idx] === TT.TREE) R.bgTile(0x22, 16 + c * 8, 16 + r * 8, 2, false);
        }
      }

      // HUD
      this.drawHud();

      // 暂停闪烁文字 (原版 PAUSE 字形: 0x16 0x18 0x1A 0x1C 0x1E)
      if (this.paused && ((this.frame >> 4) & 1) === 0) {
        const pw = [0x16, 0x18, 0x1A, 0x1C, 0x1E];
        for (let i = 0; i < 5; i++) R.tileAt(pw[i], 13 + i, 14, 0);
      }
    }

    drawShield(x, y) {
      const cx = x + 8, cy = y + 8;
      const white = R.spPals[3][3];
      const accent = R.spPals[3][2];
      const phase = (this.frame >> 1) & 15;
      for (let i = 0; i < 16; i++) {
        if (((i + phase) & 3) === 0) continue;
        const ang = (i / 16) * Math.PI * 2;
        const px = Math.round(cx + Math.cos(ang) * 11) - 1;
        const py = Math.round(cy + Math.sin(ang) * 11) - 1;
        R.fillRect(px, py, 2, 2, (i & 1) ? white : accent);
      }
    }

    drawHud() {
      // 剩余敌军图标 (2 列 x 10 行, tile 0x6A)
      const left = Math.max(0, 20 - this.killed);
      for (let i = 0; i < left && i < 20; i++) {
        R.tileAt(0x6A, 28 + (i % 2) * 2, 2 + Math.floor(i / 2), 0);
      }
      // 玩家生命
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        const row = 14 + p.idx * 2;
        R.tileAt(p.idx === 0 ? 0x5E : 0x5F, 28, row, 0);
        R.tileAt(0x6B, 29, row, 0);
        R.tileAt(0x6E, 30, row, 0);
        R.tileAt(0x30 + Math.min(9, p.lives), 31, row, 0);
      }
      // 关卡旗 + 关卡数字
      R.tileAt(0x6C, 29, 24, 0);
      R.drawTextRight(String(this.stage), 30, 26, 0);
    }

    renderTally() {
      R.setBgPalette(3);
      R.clear();
      const t = this.tally;
      if (!t) return;
      R.drawText('HI-SCORE', 8, 3, 0);
      R.drawTextRight(R.fmtScore(this.hiScore), 21, 3, 0);
      R.drawText('STAGE', 12, 5, 0);
      R.drawTextRight(String(this.stage), 19, 5, 0);

      R.tileAt(0x5E, 3, 7, 0);
      R.tileAt(0x6B, 4, 7, 0);
      R.drawText('PLAYER', 5, 7, 0);
      R.drawTextRight(R.fmtScore(this.players[0].score), 10, 9, 0);
      if (t.p2) {
        R.tileAt(0x5F, 16, 7, 0);
        R.tileAt(0x6B, 17, 7, 0);
        R.drawText('PLAYER', 18, 7, 0);
        R.drawTextRight(R.fmtScore(this.players[1].score), 24, 9, 0);
      }
      const rows = [12, 15, 18, 21];
      for (let i = 0; i < 4; i++) {
        const row = rows[i];
        R.drawTank(C.ENEMY[i].base, DIR.UP, 0, 16, row * 8 - 4, 2);
        const k1 = this.players[0].kills[i] - t.p1.left[i];
        R.drawTextRight(('00' + k1).slice(-2), 6, row, 0);
        R.drawText('PTS', 8, row, 0);
        R.drawTextRight(R.fmtScore(t.p1.rowPts[i]), 15, row, 0);
        if (t.p2) {
          const k2 = this.players[1].kills[i] - t.p2.left[i];
          R.drawTextRight(('00' + k2).slice(-2), 19, row, 0);
          R.drawText('PTS', 21, row, 0);
          R.drawTextRight(R.fmtScore(t.p2.rowPts[i]), 28, row, 0);
        }
        if (t.phase === 'run' && t.typeIdx === i) R.tileAt(0x5B, 13, row, 0);
      }
      for (let c = 11; c < 18; c++) R.tileAt(0x5C, c, 22, 0);
      R.drawText('TOTAL', 6, 23, 0);
      R.drawTextRight(('00' + t.p1.total).slice(-2), 13, 23, 0);
      if (t.p2) R.drawTextRight(('00' + t.p2.total).slice(-2), 19, 23, 0);
    }

    renderGameOver() {
      R.setBgPalette(3);
      R.clear();
      R.drawBigText('GAME', 64, 84, 0);
      R.drawBigText('OVER', 64, 116, 0);
    }

    renderConstruction() {
      R.setBgPalette(0);
      R.clear();
      const ROMT = window.TG_ROM.tileType;
      const nibMap = [13, 4, 9, 10, 11, 12];
      const slotMap = [0, 0, 3, 1, 2, 3];
      // 边框
      for (let r = 0; r < 30; r++) {
        for (let c = 0; c < 32; c++) {
          if (r >= 2 && r <= 27 && c >= 2 && c <= 27) continue;
          if (r >= 2 && r <= 27 && c >= 28) continue;
          R.bgTileAt(0xFC, c, r, 0, false);
        }
      }
      // 地图
      for (let mr = 0; mr < 13; mr++) {
        for (let mc = 0; mc < 13; mc++) {
          const code = this.con.grid[mr * 13 + mc];
          if (code === 0) continue;
          const nib = nibMap[code];
          const slot = slotMap[code];
          for (let k = 0; k < 4; k++) {
            const t = ROMT[nib * 4 + k];
            if (!t) continue;
            R.bgTile(t, 16 + mc * 16 + (k & 1) * 8, 16 + mr * 16 + (k >= 2 ? 8 : 0), slot, false);
          }
        }
      }
      // 基地护墙 + 鹰
      for (let i = 0; i < C.WALL_META.length; i++) {
        const mr = C.WALL_META[i][0], mc = C.WALL_META[i][1];
        for (let k = 0; k < 4; k++) R.bgTile(0x0F, 16 + mc * 16 + (k & 1) * 8, 16 + mr * 16 + (k >= 2 ? 8 : 0), 0, false);
      }
      R.drawEagle(C.EAGLE.x, C.EAGLE.y, false);
      // 光标
      const cx = 16 + this.con.cx * 16, cy = 16 + this.con.cy * 16;
      const blink = (this.frame >> 3) & 1;
      if (blink) {
        R.fillRect(cx - 1, cy - 1, 18, 2, R.spPals[0][3]);
        R.fillRect(cx - 1, cy + 15, 18, 2, R.spPals[0][3]);
        R.fillRect(cx - 1, cy - 1, 2, 18, R.spPals[0][3]);
        R.fillRect(cx + 15, cy - 1, 2, 18, R.spPals[0][3]);
      }
      // HUD: 砖块类型选择栏(纵向 6 格, 位于 x=224..)
      const icons = [0x0F, 0x10, 0x12, 0x22, 0x21];
      for (let i = 0; i < 6; i++) {
        const y = 16 + i * 20;
        const x = 228;
        if (i === 0) {
          // 空
          R.fillRect(x, y, 16, 16, R.u32(0x00));
        } else {
          const t = icons[i - 1];
          const slot = i === 1 ? 0 : (i === 2 ? 3 : (i === 3 ? 1 : (i === 4 ? 2 : 3)));
          for (let k = 0; k < 4; k++) R.bgTile(t, x + (k & 1) * 8, y + (k >= 2 ? 8 : 0), slot, false);
        }
        // 当前选中高亮
        if (this.con.tile === i) {
          const c = R.spPals[0][3];
          R.fillRect(x - 3, y - 1, 22, 1, c);
          R.fillRect(x - 3, y + 16, 22, 1, c);
          R.fillRect(x - 3, y - 1, 1, 18, c);
          R.fillRect(x + 18, y - 1, 1, 18, c);
        }
      }
      // 顶部提示文字(小字)
      R.drawText('CONSTRUCTION', 2, 0, 0);
      R.drawText('1-6/TAB SELECT  J PLACE  K ERASE  ESC EXIT', 2, 29, 0);
    }
  }

  /* ================= 启动 ================= */

  function boot() {
    const canvas = document.getElementById('game');
    if (!canvas) return;
    const byId = function (id) { return document.getElementById(id); };
    const q = function (sel) { return document.querySelector(sel); };
    const ui = {
      btnPause: byId('btn-pause'),
      btnMute: byId('btn-mute'),
      btnTitle: byId('btn-title'),
      conBar: byId('con-bar'),
      touch: {
        up: q('.dpad-btn.up'), down: q('.dpad-btn.down'), left: q('.dpad-btn.left'), right: q('.dpad-btn.right'),
        fire: byId('btn-fire'), start: byId('btn-start')
      }
    };
    TG.game = new Game(canvas, ui);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
