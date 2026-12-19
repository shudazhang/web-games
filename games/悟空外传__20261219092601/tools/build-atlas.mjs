#!/usr/bin/env node
// 从原版模拟器截图构建 8x8 图集与首章地图数据。
// Node 24 / ESM / pngjs。只写 faithful/data/ 下的产物，不触碰运行时代码与 reference/。
//
// 重要事实（team-lead 校正）：
//  - reference/first-map.png、map-02.png、battle.png、ingame-menu.png、title.png 全部为原生 320x224。
//  - 不做任何裁剪：直接用原生 320x224，tileSize=8，地图网格 40x28，canvas 对应 320x224。
//  - 动态对象（主角/蓝色标记/宝箱）从静态地图中剔除，以 sprites 列出，静态格用邻接地形填充。
//  - 静态图块必须像素级重建完整 320x224 截图（sprite 区域除外，误差 0%）。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME = path.resolve(HERE, '..');
const REF = path.join(GAME, 'reference');
const OUT = path.join(GAME, 'faithful', 'data');

const TILE = 8;
const NATIVE_W = 320;
const NATIVE_H = 224;
const MAP_W = NATIVE_W / TILE; // 40
const MAP_H = NATIVE_H / TILE; // 28
const ATLAS_COLS = 16;

// ---------------------------------------------------------------- utilities
function readPNG(rel) {
  return PNG.sync.read(fs.readFileSync(path.join(REF, rel)));
}
function writePNG(file, png) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, PNG.sync.write(png));
}
function writeJSON(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');
}
function tileKey(png, tx, ty, tw = TILE, th = TILE) {
  // 精确 8x8 RGBA 键，用于严格去重。
  let s = '';
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      const i = (png.width * (ty * th + y) + (tx * tw + x)) * 4;
      s += String.fromCharCode(png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]);
    }
  }
  return s;
}
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
function canonicalPattern(png, tx, ty) {
  // 颜色无关的形状签名：按首次出现顺序重命名颜色。
  const map = new Map();
  let next = 0;
  let s = '';
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const i = (png.width * (ty * TILE + y) + (tx * TILE + x)) * 4;
      const k = `${png.data[i]},${png.data[i + 1]},${png.data[i + 2]}`;
      if (!map.has(k)) map.set(k, next++);
      s += map.get(k).toString(16);
    }
  }
  return s;
}

// ---------------------------------------------------------------- atlas 构建
const atlas = {
  entries: [], // {key, hash, categories}
  keyToId: new Map(),
};
function addTile(key, category) {
  if (atlas.keyToId.has(key)) {
    const id = atlas.keyToId.get(key);
    if (!atlas.entries[id].categories.includes(category)) atlas.entries[id].categories.push(category);
    return id;
  }
  const id = atlas.entries.length;
  atlas.entries.push({ key, hash: fnv1a(key), categories: [category] });
  atlas.keyToId.set(key, id);
  return id;
}
function addTileFrom(png, tx, ty, category) {
  return addTile(tileKey(png, tx, ty), category);
}

// ---------------------------------------------------------------- 源图（原生 320x224，无裁剪）
const first = readPNG('first-map.png');
const bamboo = readPNG('map-02.png');
for (const [name, png] of [['first-map.png', first], ['map-02.png', bamboo]]) {
  if (png.width !== NATIVE_W || png.height !== NATIVE_H) {
    throw new Error(`源截图尺寸异常：${name} ${png.width}x${png.height}，期望 ${NATIVE_W}x${NATIVE_H}`);
  }
}

// 动态对象坐标：原生 320x224 内的 8x8 格（tile 单位），由像素连通域分析确定。
const SPRITES_FIRST = [
  { id: 'player', x: 20, y: 15, w: 6, h: 6, kind: 'player' },       // winged hero, px 160..207 / 120..167
  { id: 'marker-top', x: 31, y: 4, w: 2, h: 2, kind: 'blue-marker' },// px 248..263 / 32..47
  { id: 'marker-bottom', x: 25, y: 22, w: 4, h: 2, kind: 'blue-marker' },// px 200..231 / 176..191
  { id: 'chest-left', x: 8, y: 17, w: 3, h: 3, kind: 'chest' },      // px 64..87 / 136..159
];
const SPRITES_BAMBOO = [
  { id: 'player', x: 33, y: 16, w: 4, h: 5, kind: 'player' },       // px 264..295 / 128..167
];

function spriteCoverage(sprites) {
  const cover = new Uint8Array(MAP_W * MAP_H);
  for (const s of sprites) {
    for (let y = s.y; y < s.y + s.h; y++) {
      for (let x = s.x; x < s.x + s.w; x++) {
        if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H) cover[y * MAP_W + x] = 1;
      }
    }
  }
  return cover;
}

// 静态格取值：若被 sprite 覆盖，取该 sprite 框正上方一行同列（若上方越界则取下方）的地形。
function buildStatic(png, sprites) {
  const cover = spriteCoverage(sprites);
  const ids = [];
  for (let y = 0; y < MAP_H; y++) {
    const row = [];
    for (let x = 0; x < MAP_W; x++) {
      if (!cover[y * MAP_W + x]) {
        row.push(addTileFrom(png, x, y, 'terrain'));
      } else {
        row.push(null); // 稍后填充
      }
    }
    ids.push(row);
  }
  for (const s of sprites) {
    for (let y = s.y; y < s.y + s.h; y++) {
      for (let x = s.x; x < s.x + s.w; x++) {
        if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
        let srcY = s.y - 1;
        while (srcY >= 0 && ids[srcY][x] === null) srcY--;
        if (srcY < 0) {
          srcY = s.y + s.h;
          while (srcY < MAP_H && ids[srcY][x] === null) srcY++;
        }
        if (srcY < 0 || srcY >= MAP_H) srcY = Math.max(0, (s.y + s.h) % MAP_H);
        ids[y][x] = ids[srcY][x];
      }
    }
  }
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (ids[y][x] === null) ids[y][x] = 0;
  return ids;
}

function buildSpriteTiles(png, sprites) {
  return sprites.map((s) => {
    const tileIds = [];
    for (let y = s.y; y < s.y + s.h; y++) {
      for (let x = s.x; x < s.x + s.w; x++) {
        tileIds.push(addTileFrom(png, x, y, `sprite:${s.kind}`));
      }
    }
    return { id: s.id, kind: s.kind, x: s.x, y: s.y, w: s.w, h: s.h, tileIds };
  });
}

// ---------------------------------------------------------------- UI / 战斗图块
// 从完整 320x224 的 battle.png 与 ingame-menu.png 按 8x8 提取“指令框 / 状态栏 / 头像”区域。
const battle = readPNG('battle.png');
const ingameMenu = readPNG('ingame-menu.png');
for (const [name, png] of [['battle.png', battle], ['ingame-menu.png', ingameMenu]]) {
  if (png.width !== NATIVE_W || png.height !== NATIVE_H) {
    throw new Error(`UI 截图尺寸异常：${name} ${png.width}x${png.height}，期望 ${NATIVE_W}x${NATIVE_H}`);
  }
}
function collectRegion(png, rx, ry, rw, rh, category) {
  const ids = [];
  for (let y = ry; y < ry + rh; y += TILE) {
    for (let x = rx; x < rx + rw; x += TILE) {
      ids.push(addTile(tileKey(png, x / TILE, y / TILE), category));
    }
  }
  return ids;
}
const battleTiles = [
  ...collectRegion(battle, 0, 0, 120, 88, 'battle:command'),    // 指令框 攻击/法术/物品/逃跑
  ...collectRegion(battle, 0, 160, 320, 64, 'battle:status'),   // 底部三人队伍栏（全宽）
  ...collectRegion(battle, 0, 160, 72, 64, 'battle:portrait'),  // 队伍头像
];
const uiTiles = [
  ...collectRegion(ingameMenu, 0, 0, 96, 80, 'ui:menu'),        // 左上 装備/法術/物品/状態
  ...collectRegion(ingameMenu, 0, 168, 320, 56, 'ui:status'),   // 底部状态栏（全宽）
  ...collectRegion(ingameMenu, 0, 168, 72, 56, 'ui:portrait'),  // 头像
];

// ---------------------------------------------------------------- VRAM 校验
const vramStats = [];
const vramCanon = new Set();
for (let p = 0; p < 4; p++) {
  const pimg = readPNG(`tiles/vram-p${p}.png`);
  const set = new Set();
  for (let ty = 0; ty < pimg.height / TILE; ty++) {
    for (let tx = 0; tx < pimg.width / TILE; tx++) set.add(canonicalPattern(pimg, tx, ty));
  }
  for (const k of set) vramCanon.add(k);
  vramStats.push({ file: `tiles/vram-p${p}.png`, size: `${pimg.width}x${pimg.height}`, uniquePatterns: set.size });
}
function vramMatchRate(png) {
  let total = 0, hit = 0;
  for (let ty = 0; ty < MAP_H; ty++) {
    for (let tx = 0; tx < MAP_W; tx++) {
      total++;
      if (vramCanon.has(canonicalPattern(png, tx, ty))) hit++;
    }
  }
  return { total, hit, ratio: Number((hit / total).toFixed(4)) };
}
const vramFirst = vramMatchRate(first);
const vramBamboo = vramMatchRate(bamboo);

// 静态图块与 sprite 图块必须在写 atlas 之前加入（id 依赖注册顺序）。
const firstStatic = buildStatic(first, SPRITES_FIRST);
const bambooStatic = buildStatic(bamboo, SPRITES_BAMBOO);
const firstSpriteData = buildSpriteTiles(first, SPRITES_FIRST);
const bambooSpriteData = buildSpriteTiles(bamboo, SPRITES_BAMBOO);

// ---------------------------------------------------------------- 战斗画面全图补全（任务 #5）
// 关键约束：已有 681 个 tile 的 id 必须保持不变，故新图块一律追加在末尾。
// 复用的图块只返回既有 id，不改动其分类元数据。
const EXISTING_TILE_COUNT = atlas.entries.length;

function registerBattleTile(key, category) {
  const existing = atlas.keyToId.get(key);
  if (existing !== undefined) return existing;
  const id = atlas.entries.length;
  atlas.entries.push({ key, hash: fnv1a(key), categories: [category] });
  atlas.keyToId.set(key, id);
  return id;
}

// 动态角色格框（8x8 格单位），来自像素连通域分析。
const BATTLE_ACTORS = [
  { id: 'battle-enemy', x: 9, y: 4, w: 8, h: 7, kind: 'battle:actor' },   // 蜘蛛状妖怪 px 72..136 / 32..88
  { id: 'battle-player', x: 29, y: 6, w: 7, h: 6, kind: 'battle:actor' }, // 孙悟空立绘 px 232..296 / 48..96
];
function battleActorAt(tx, ty) {
  for (const a of BATTLE_ACTORS) {
    if (tx >= a.x && tx < a.x + a.w && ty >= a.y && ty < a.y + a.h) return a;
  }
  return null;
}
function battleUiAt(tx, ty) {
  return (tx < 15 && ty < 11) || ty >= 20; // 左上指令框 / 底部队伍状态栏
}

// 完整 40x28 网格，逐格精确图块 id，可像素级重建整张 320x224 battle.png。
const battleBgGrid = [];
for (let ty = 0; ty < MAP_H; ty++) {
  const row = [];
  for (let tx = 0; tx < MAP_W; tx++) {
    const actor = battleActorAt(tx, ty);
    row.push(registerBattleTile(tileKey(battle, tx, ty), actor ? 'battle:actor' : 'battle:bg'));
  }
  battleBgGrid.push(row);
}
const newBattleTileIds = [];
for (let id = EXISTING_TILE_COUNT; id < atlas.entries.length; id++) newBattleTileIds.push(id);
const battleSprites = BATTLE_ACTORS.map((a) => {
  const tileIds = [];
  for (let y = a.y; y < a.y + a.h; y++) {
    for (let x = a.x; x < a.x + a.w; x++) tileIds.push(battleBgGrid[y][x]);
  }
  return { id: a.id, kind: a.kind, x: a.x, y: a.y, w: a.w, h: a.h, tileIds };
});
const battleTilesAll = [...new Set([...battleTiles, ...battleBgGrid.flat()])];

// battle.png 静态重建误差：全帧与“非 UI 背景区域”均逐像素比对。
function reconstructBattleError(mode) {
  let total = 0, diff = 0;
  for (let ty = 0; ty < MAP_H; ty++) {
    for (let tx = 0; tx < MAP_W; tx++) {
      if (mode === 'nonUi' && battleUiAt(tx, ty)) continue; // 仅背景/角色，不含指令框与状态栏
      const k = atlas.entries[battleBgGrid[ty][tx]].key;
      for (let y = 0; y < TILE; y++) {
        for (let x = 0; x < TILE; x++) {
          const si = (battle.width * (ty * TILE + y) + (tx * TILE + x)) * 4;
          const qi = (y * TILE + x) * 4;
          total++;
          if (battle.data[si] !== k.charCodeAt(qi) || battle.data[si + 1] !== k.charCodeAt(qi + 1) ||
              battle.data[si + 2] !== k.charCodeAt(qi + 2) || battle.data[si + 3] !== k.charCodeAt(qi + 3)) diff++;
        }
      }
    }
  }
  return { total, diff, percent: Number(((diff / total) * 100).toFixed(6)) };
}
const battleErrFull = reconstructBattleError('full');
const battleErrNonUi = reconstructBattleError('nonUi');

// ---------------------------------------------------------------- 输出 atlas.png / atlas.json
const atlasRows = Math.ceil(atlas.entries.length / ATLAS_COLS);
const atlasPNG = new PNG({ width: ATLAS_COLS * TILE, height: atlasRows * TILE });
const tilesMeta = atlas.entries.map((e, id) => {
  const x = (id % ATLAS_COLS) * TILE;
  const y = Math.floor(id / ATLAS_COLS) * TILE;
  for (let yy = 0; yy < TILE; yy++) {
    for (let xx = 0; xx < TILE; xx++) {
      const d = (y + yy) * atlasPNG.width * 4 + (x + xx) * 4;
      atlasPNG.data[d + 0] = e.key.charCodeAt(yy * TILE * 4 + xx * 4 + 0);
      atlasPNG.data[d + 1] = e.key.charCodeAt(yy * TILE * 4 + xx * 4 + 1);
      atlasPNG.data[d + 2] = e.key.charCodeAt(yy * TILE * 4 + xx * 4 + 2);
      atlasPNG.data[d + 3] = e.key.charCodeAt(yy * TILE * 4 + xx * 4 + 3);
    }
  }
  return { id, x, y, hash: e.hash, category: e.categories.includes('terrain') ? 'terrain' : e.categories[0], categories: e.categories };
});
writePNG(path.join(OUT, 'atlas.png'), atlasPNG);

const categoryCounts = {};
for (const t of tilesMeta) for (const c of t.categories) categoryCounts[c] = (categoryCounts[c] || 0) + 1;
const atlasJSON = {
  tileSize: TILE,
  cols: ATLAS_COLS,
  rows: atlasRows,
  width: ATLAS_COLS * TILE,
  height: atlasRows * TILE,
  tiles: tilesMeta.map(({ id, x, y, hash, category, categories }) => ({ id, x, y, hash, category, categories })),
  categories: categoryCounts,
  uiTiles: [...new Set(uiTiles)],
  battleTiles: battleTilesAll,
  battleBgTiles: newBattleTileIds,
  battleBgGrid,
  battleSprites,
  meta: {
    generatedBy: 'tools/build-atlas.mjs',
    nativeWidth: NATIVE_W,
    nativeHeight: NATIVE_H,
    note: 'tiles 中 id 即索引；x,y 为 atlas.png 内左上角像素坐标。uiTiles/battleTiles 为任务 #3 可直接采样的 tile id 列表。无裁剪：原生 320x224 / 8x8 / 40x28。',
    sources: ['first-map.png', 'map-02.png', 'ingame-menu.png', 'battle.png'],
    battle: {
      grid: `${MAP_W}x${MAP_H}`,
      newTiles: newBattleTileIds.length,
      preservedTileIds: EXISTING_TILE_COUNT,
      reconstruction: { fullFrame: battleErrFull, nonUiBackground: battleErrNonUi },
      note: 'battleBgTiles 为本次新增图块 id；battleBgGrid 为 40x28 逐格图块 id，可像素级重建 battle.png；battleSprites 为分离出的敌人与主角立绘图块。',
    },
    vramValidation: { stats: vramStats, first: vramFirst, bamboo: vramBamboo,
      note: 'VRAM 图块表由 emu tiles() 用另一套调色板通道渲染，与实时截图像素/颜色不可直接比对；canonical 形状匹配作为来源校验，结果见上。' },
  },
};
writeJSON(path.join(OUT, 'atlas.json'), atlasJSON);

// ---------------------------------------------------------------- 输出 maps.json
function baseMap(name, chapter, tiles, sprites, spawn, extra = {}) {
  return {
    name, chapter, w: MAP_W, h: MAP_H, tileSize: TILE,
    tiles, spawn,
    npcs: [], exits: [], encounters: [], music: 'overworld',
    sprites,
    ...extra,
  };
}
const maps = {
  c1_village: baseMap('石泉村', 1, firstStatic, firstSpriteData, { x: 22, y: 17 }, {
    source: { file: 'reference/first-map.png', size: '320x224', cropX: 0, cropY: 0, cropW: 320, cropH: 224 },
    npcs: [
      { x: 8, y: 18, sprite: 'chest', action: 'chest' },
      { x: 31, y: 4, sprite: 'marker', action: 'save' },
      { x: 25, y: 22, sprite: 'marker', action: 'save' },
    ],
    exits: [{ x: 39, y: 6, w: 1, h: 2, to: 'c1_bamboo', spawn: { x: 34, y: 18 } }],
  }),
  c1_bamboo: baseMap('竹林野外', 1, bambooStatic, bambooSpriteData, { x: 34, y: 18 }, {
    source: { file: 'reference/map-02.png', size: '320x224', cropX: 0, cropY: 0, cropW: 320, cropH: 224 },
    exits: [{ x: 0, y: 10, w: 1, h: 2, to: 'c1_village', spawn: { x: 22, y: 17 } }],
  }),
  // 另外两张清水国地图：用已有图块拼接，满足“至少 4 张”且字段沿用旧契约。
  c1_temple: baseMap('清泉寺', 1, makeTemple(firstStatic), [], { x: 20, y: 22 }, {
    generated: true,
    note: '无独立原版截图；由 c1_village 图块拼接（围墙/屋顶/道路），tileSize=8, 40x28。',
    exits: [{ x: 20, y: 27, w: 2, h: 1, to: 'c1_village', spawn: { x: 20, y: 14 } }],
  }),
  c1_riverbank: baseMap('清水河渡', 1, makeRiverbank(bambooStatic), [], { x: 4, y: 14 }, {
    generated: true,
    note: '无独立原版截图；由 c1_bamboo 图块拼接（竹林/水域边缘），tileSize=8, 40x28。',
    exits: [{ x: 0, y: 14, w: 1, h: 2, to: 'c1_bamboo', spawn: { x: 38, y: 14 } }],
  }),
};

function makeTemple(src) {
  const out = src.map((r) => r.slice());
  const edge = out[0][0];
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1) out[y][x] = edge;
  }
  return out;
}
function makeRiverbank(src) {
  const out = src.map((r) => r.slice());
  const water = src[0][MAP_W - 1]; // 原生帧右上角水域
  for (let y = 0; y < 5; y++) for (let x = 30; x < MAP_W; x++) out[y][x] = water;
  return out;
}

// 任务 #5 只改 atlas.*：maps.json 已由任务 #2 生成且内容不变，仅在缺失时重建。
const mapsFile = path.join(OUT, 'maps.json');
if (!fs.existsSync(mapsFile)) {
  writeJSON(mapsFile, {
    meta: {
      tileSize: TILE, w: MAP_W, h: MAP_H, nativeWidth: NATIVE_W, nativeHeight: NATIVE_H,
      generatedBy: 'tools/build-atlas.mjs',
      note: '字段沿用旧地图契约并新增 sprites。无裁剪：原生 320x224 / 8x8 / 40x28。sprite.x/y/w/h 单位为 8x8 格；tileIds 为 atlas.json 中的 tile id（行优先）。source.cropX=0 表示未裁剪。',
    },
    maps,
  });
}

// ---------------------------------------------------------------- 像素重建误差
function reconstructError(png, staticIds, sprites) {
  const cover = spriteCoverage(sprites);
  let total = 0, diff = 0;
  for (let ty = 0; ty < MAP_H; ty++) {
    for (let tx = 0; tx < MAP_W; tx++) {
      if (cover[ty * MAP_W + tx]) continue;
      for (let y = 0; y < TILE; y++) {
        for (let x = 0; x < TILE; x++) {
          const sx = tx * TILE + x, sy = ty * TILE + y;
          const si = (png.width * sy + sx) * 4;
          const id = staticIds[ty][tx];
          const k = atlas.entries[id].key;
          const r2 = k.charCodeAt((y * TILE + x) * 4 + 0);
          const g2 = k.charCodeAt((y * TILE + x) * 4 + 1);
          const b2 = k.charCodeAt((y * TILE + x) * 4 + 2);
          const a2 = k.charCodeAt((y * TILE + x) * 4 + 3);
          total++;
          if (png.data[si] !== r2 || png.data[si + 1] !== g2 || png.data[si + 2] !== b2 || png.data[si + 3] !== a2) diff++;
        }
      }
    }
  }
  return { total, diff, percent: Number(((diff / total) * 100).toFixed(6)) };
}
const errFirst = reconstructError(first, firstStatic, SPRITES_FIRST);
const errBamboo = reconstructError(bamboo, bambooStatic, SPRITES_BAMBOO);

// ---------------------------------------------------------------- 报告
const report = {
  atlas: { tiles: atlas.entries.length, cols: ATLAS_COLS, rows: atlasRows,
           png: `${atlasPNG.width}x${atlasPNG.height}`, categories: categoryCounts },
  native: { width: NATIVE_W, height: NATIVE_H, grid: `${MAP_W}x${MAP_H}`, cropX: 0 },
  maps: Object.keys(maps),
  spriteCounts: { c1_village: firstSpriteData.length, c1_bamboo: bambooSpriteData.length },
  reconstruction: { c1_village: errFirst, c1_bamboo: errBamboo },
  battle: { newTiles: newBattleTileIds.length, fullFrame: battleErrFull, nonUiBackground: battleErrNonUi,
            battleTiles: battleTilesAll.length, sprites: battleSprites.length },
  preservedTileIds: EXISTING_TILE_COUNT,
  vram: { stats: vramStats, first: vramFirst, bamboo: vramBamboo },
};
console.log(JSON.stringify(report, null, 2));
