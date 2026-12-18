/* 坦克大战 · 常量配置(数值对齐 NES 原版 Battle City) */
(function () {
  'use strict';
  const TG = (window.TG = window.TG || {});

  const DIR = { UP: 0, RIGHT: 1, DOWN: 2, LEFT: 3 };

  const ENEMY = [
    { name: 'basic', base: 0x80, speedEvery: 2, hp: 1, bulletSpeed: 2, score: 100 },
    { name: 'fast', base: 0xA0, speedEvery: 1, hp: 1, bulletSpeed: 2, score: 200 },
    { name: 'power', base: 0xC0, speedEvery: 2, hp: 1, bulletSpeed: 4, score: 300 },
    { name: 'armor', base: 0xE0, speedEvery: 2, hp: 4, bulletSpeed: 2, score: 400 }
  ];

  TG.C = {
    W: 256, H: 240, VIS_TOP: 8, VIS_H: 224,
    FX: 16, FY: 16, FIELD: 208,
    CELL: 8, FCOLS: 26, FROWS: 26,
    GRID: 13, META: 16,
    TANK: 16,
    DIR, DX: [0, 1, 0, -1], DY: [-1, 0, 1, 0], OPP: [2, 3, 0, 1],

    ENEMY_SPAWN: [[24, 24], [120, 24], [216, 24]], // 中心坐标
    PLAYER_SPAWN: [[88, 216], [152, 216]],         // 中心坐标
    EAGLE: { x: 112, y: 208, w: 16, h: 16, cx: 120, cy: 216 },
    WALL_META: [[11, 5], [11, 6], [11, 7], [12, 5], [12, 7]],

    TT: { EMPTY: 0, BRICK: 1, STEEL: 2, WATER: 3, TREE: 4, ICE: 5 },

    // 16 个道具候选位置(左上角, 16x16)
    POWERUP_POS: (function () {
      const c = [24, 72, 120, 168], out = [];
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) out.push([c[x], c[y]]);
      return out;
    })(),
    POWERUP: { HELMET: 0, CLOCK: 1, SHOVEL: 2, STAR: 3, GRENADE: 4, TANK: 5 },

    // 帧计时(60fps)
    PLAYER_SPEED: 1,
    ENEMY,
    SPAWN_ANIM: 108,
    PLAYER_SPAWN_ANIM: 64,
    BULLET_INTERVAL_PLAYER: 4,
    SHIELD_SPAWN: 180,
    SHIELD_HELMET: 320,
    FREEZE_FRAMES: 640,
    SHOVEL_TOTAL: 1180,
    SHOVEL_BLINK: 160,
    SHOVEL_BLINK_PERIOD: 16,
    STUN_FRAMES: 90,
    EXPLOSION_FRAMES: 30,
    IMPACT_FRAMES: 8,
    RESPAWN_DELAY: 24,
    SPAWN_DELAY_BASE: 190,
    EXTRA_LIFE_EVERY: 20000,
    MAX_LIVES: 9,
    STAGE_WRAP: 35,
    HI_SCORE_DEFAULT: 20000,
    EAGLE_SCORE: 500
  };
})();
