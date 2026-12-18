/* 坦克大战 · 素材解码 (ROM CHR / 调色板 / 关卡 / 敌军表) + NES 风格软件渲染器 */
(function () {
  'use strict';
  const TG = (window.TG = window.TG || {});
  const ROM = window.TG_ROM;
  const W = 256, H = 240;

  /* NES 2C02 主调色板(经典 NTSC 取值) */
  const NES_RGB = [
    0x545454, 0x001E74, 0x081090, 0x300088, 0x440064, 0x5C0030, 0x540400, 0x3C1800,
    0x202A00, 0x083A00, 0x004000, 0x003C00, 0x00323C, 0x000000, 0x000000, 0x000000,
    0x989698, 0x084CC4, 0x3032EC, 0x5C1EE4, 0x8814B0, 0xA01464, 0x982220, 0x783C00,
    0x545A00, 0x287200, 0x087C00, 0x007628, 0x006678, 0x000000, 0x000000, 0x000000,
    0xECEEEC, 0x4C9AEC, 0x787CEC, 0xB062EC, 0xE454EC, 0xEC58B4, 0xEC6A64, 0xD48820,
    0xA0AA00, 0x74C400, 0x4CD020, 0x38CC6C, 0x38B4CC, 0x3C3C3C, 0x000000, 0x000000,
    0xECEEEC, 0xA8CCEC, 0xBCBCEC, 0xD4B2EC, 0xECAEEC, 0xECAED4, 0xECB4B0, 0xE4C490,
    0xCCD278, 0xB4DE78, 0xA8E290, 0x98E2B4, 0xA0D6E4, 0xA0A2A0, 0x000000, 0x000000
  ];

  function b64bytes(s) {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function u32(nesIdx) {
    const rgb = NES_RGB[nesIdx & 0x3F];
    const r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
    return (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0;
  }

  /* ---------- 解码 CHR ---------- */
  const chrBytes = b64bytes(ROM.chr);
  const stageBytes = b64bytes(ROM.stages);

  // banks[0] = PT0 精灵库(坦克), banks[1] = PT1 背景库(地形/字体/HUD/特效)
  const banks = [new Array(256), new Array(256)];
  for (let bank = 0; bank < 2; bank++) {
    for (let t = 0; t < 256; t++) {
      const off = bank * 4096 + t * 16;
      const px = new Uint8Array(64);
      for (let y = 0; y < 8; y++) {
        const p0 = chrBytes[off + y], p1 = chrBytes[off + 8 + y];
        for (let x = 0; x < 8; x++) {
          const bit = 7 - x;
          px[y * 8 + x] = ((p0 >> bit) & 1) | (((p1 >> bit) & 1) << 1);
        }
      }
      banks[bank][t] = px;
    }
  }

  /* ---------- 调色板 ---------- */
  const bgSets = []; // [9][4][4] u32
  for (let s = 0; s < 9; s++) {
    const set = [];
    for (let p = 0; p < 4; p++) {
      const pal = [];
      for (let c = 0; c < 4; c++) pal.push(u32(ROM.bgPalettes[s * 16 + p * 4 + c]));
      set.push(pal);
    }
    bgSets.push(set);
  }
  const spPals = []; // [4][4] u32
  for (let p = 0; p < 4; p++) {
    const pal = [];
    for (let c = 0; c < 4; c++) pal.push(u32(ROM.spritePalettes[p * 4 + c]));
    spPals.push(pal);
  }

  /* ---------- 关卡解码 ---------- */
  // 返回 13x13 nibble 数组(行优先, 每行 14 nibble, 第 14 个为填充)
  function stageNibbles(mapIdx) {
    const base = mapIdx * 91;
    const out = new Uint8Array(13 * 13);
    for (let r = 0; r < 13; r++) {
      for (let c = 0; c < 13; c++) {
        const nib = r * 14 + c;
        const b = stageBytes[base + (nib >> 1)];
        out[r * 13 + c] = (nib & 1) ? (b & 0x0F) : (b >> 4);
      }
    }
    return out;
  }

  // 由 nibble 构造 26x26 的 8px 单元类型与 CHR 瓦片
  // 返回 { types:Uint8Array(676), tiles:Uint8Array(676) }
  function buildFieldFromNibbles(nib) {
    const TT = TG.C.TT;
    const types = new Uint8Array(26 * 26);
    const tiles = new Uint8Array(26 * 26);
    for (let mr = 0; mr < 13; mr++) {
      for (let mc = 0; mc < 13; mc++) {
        const v = nib[mr * 13 + mc];
        for (let k = 0; k < 4; k++) {
          const t = ROM.tileType[v * 4 + k];
          const cr = mr * 2 + (k >= 2 ? 1 : 0);
          const cc = mc * 2 + (k & 1);
          const idx = cr * 26 + cc;
          tiles[idx] = t;
          if (t >= 1 && t <= 15) types[idx] = TT.BRICK;
          else if (t === 0x10) types[idx] = TT.STEEL;
          else if (t === 0x12) types[idx] = TT.WATER;
          else if (t === 0x22) types[idx] = TT.TREE;
          else if (t === 0x21) types[idx] = TT.ICE;
          else types[idx] = TT.EMPTY;
        }
      }
    }
    return { types: types, tiles: tiles };
  }

  // 将基地护墙(5 个 16px 元块)设为砖或钢
  function setWallCells(types, tiles, kind) { // kind: 'brick' | 'steel'
    const TT = TG.C.TT;
    const list = TG.C.WALL_META;
    for (let i = 0; i < list.length; i++) {
      const mr = list[i][0], mc = list[i][1];
      for (let k = 0; k < 4; k++) {
        const cr = mr * 2 + (k >= 2 ? 1 : 0);
        const cc = mc * 2 + (k & 1);
        const idx = cr * 26 + cc;
        if (kind === 'steel') { types[idx] = TT.STEEL; tiles[idx] = 0x10; }
        else { types[idx] = TT.BRICK; tiles[idx] = 0x0F; }
      }
    }
  }

  // 每关 20 辆敌军出场顺序
  function enemySequence(mapIdx) {
    const seq = [];
    for (let s = 0; s < 4; s++) {
      const b = ROM.enemyType[mapIdx * 4 + s];
      const kind = (b - 0x80) >> 5;
      const cnt = ROM.enemyCount[mapIdx * 4 + s];
      for (let i = 0; i < cnt; i++) seq.push(kind);
    }
    return seq;
  }

  /* ---------- 帧缓冲与绘制 ---------- */
  const fb = new Uint32Array(W * H);
  let curSet = 0;
  const imgCanvas = null;

  function setBgPalette(idx) { curSet = idx; }
  function getBgPalette() { return curSet; }
  function clear(color) {
    fb.fill(color === undefined ? bgSets[curSet][0][0] : color);
  }
  function fillRect(x, y, w, h, color) {
    const x0 = Math.max(0, x), y0 = Math.max(0, y);
    const x1 = Math.min(W, x + w), y1 = Math.min(H, y + h);
    for (let yy = y0; yy < y1; yy++) {
      const row = yy * W;
      for (let xx = x0; xx < x1; xx++) fb[row + xx] = color;
    }
  }
  function pixel(x, y, color) {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    fb[y * W + x] = color;
  }
  function blitTile(bank, tileIdx, x, y, pal, transparent) {
    const px = banks[bank][tileIdx & 255];
    for (let yy = 0; yy < 8; yy++) {
      const Y = y + yy;
      if (Y < 0 || Y >= H) continue;
      const row = Y * W;
      for (let xx = 0; xx < 8; xx++) {
        const c = px[yy * 8 + xx];
        if (transparent && c === 0) continue;
        const X = x + xx;
        if (X < 0 || X >= W) continue;
        fb[row + X] = pal[c];
      }
    }
  }
  function bgTile(tileIdx, x, y, palSlot, transparent) {
    blitTile(1, tileIdx, x, y, bgSets[curSet][palSlot], !!transparent);
  }
  function bgTileAt(tileIdx, col, row, palSlot, transparent) {
    bgTile(tileIdx, col * 8, row * 8, palSlot, transparent);
  }
  function sprTile8(bank, tileIdx, x, y, spSlot) {
    blitTile(bank, tileIdx, x, y, spPals[spSlot], true);
  }
  // NES 8x16 精灵: 瓦片号奇数用背景库(PT1), 偶数用精灵库(PT0); 上= tile&0xFE, 下=+1
  function sprite(tileByte, x, y, spSlot) {
    const bank = tileByte & 1;
    const top = tileByte & 0xFE;
    blitTile(bank, top, x, y, spPals[spSlot], true);
    blitTile(bank, top + 1, x, y + 8, spPals[spSlot], true);
  }

  /* ---------- 精灵绘制 ---------- */
  // 坦克: base(玩家 0x00/0x20/0x40/0x60, 敌 0x80/0xA0/0xC0/0xE0), 方向 0..3, 帧 0/1
  function drawTank(base, dir, frame, x, y, spSlot) {
    // ROM 中左右方向的图块顺序与逻辑 DIR 相反：1 是向左图，3 是向右图
    const spriteDir = dir === 1 ? 3 : dir === 3 ? 1 : dir;
    const T = base + spriteDir * 8 + frame * 4;
    sprite(T, x, y, spSlot);
    sprite(T + 2, x + 8, y, spSlot);
  }
  // 鹰基地 16x16: 完好 C8-CB, 损毁 CC-CF (SP3)
  function drawEagle(x, y, damaged) {
    if (!damaged) { sprite(0xC9, x, y, 3); sprite(0xCB, x + 8, y, 3); }
    else { sprite(0xCD, x, y, 3); sprite(0xCF, x + 8, y, 3); }
  }
  // 道具 16x16 (BG 库 0x80+type*4, 布局 TL,TR/BL,BR = base,base+2 / base+1,base+3) SP2
  function drawPowerup(type, x, y) {
    const b = 0x80 + type * 4;
    sprTile8(1, b, x, y, 2);
    sprTile8(1, b + 2, x + 8, y, 2);
    sprTile8(1, b + 1, x, y + 8, 2);
    sprTile8(1, b + 3, x + 8, y + 8, 2);
  }
  // 出生星星 8x16 (BG 库 0xA0..0xAF, 8 帧, SP3)
  function drawStar(frame, x, y) {
    const tileByte = 0xA1 + (frame & 7) * 2;
    sprite(tileByte, x, y, 3);
  }
  // 大爆炸 32x32 (BG 库 D0-DF / E0-EF), 中心 cx,cy, SP3
  function drawExplosion(frame, cx, cy) {
    const base = 0xD0 + (frame & 1) * 0x10;
    const xs = [cx - 16, cx - 8, cx, cx + 8];
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 4; col++) {
        const tileByte = base | 1 | (row * 8) | (col * 2);
        sprite(tileByte, xs[col], cy - 16 + row * 16, 3);
      }
    }
  }
  // 子弹撞击小爆炸 8x8, dir 对应 0xB0/0xB2/0xB4/0xB6 (BG 库), SP2
  function drawImpact(dir, x, y) {
    sprTile8(1, 0xB0 + (dir & 3) * 2, x, y, 2);
  }

  /* ---------- 文本 ---------- */
  const CHAR_TILE = { '-': 0x6B, '.': 0x69, '©': 0x40, '!': 0x5A, ':': 0x5B };
  function charTile(ch) {
    if (ch === ' ') return 0x20;
    const code = ch.charCodeAt(0);
    if ((code >= 0x41 && code <= 0x5A) || (code >= 0x30 && code <= 0x39)) return code;
    if (CHAR_TILE[ch] !== undefined) return CHAR_TILE[ch];
    return 0x20;
  }
  function drawText(str, col, row, palSlot) {
    let c = col;
    for (let i = 0; i < str.length; i++) {
      const t = charTile(str.charAt(i));
      bgTile(t, c * 8, row * 8, palSlot === undefined ? 0 : palSlot, false);
      c++;
    }
  }
  // 在钢墙等非黑背景上"镂空"黑字
  function cutText(str, col, row, color) {
    const black = color === undefined ? u32(0x0F) : color;
    const pal = [black, black, black, black];
    let c = col;
    for (let i = 0; i < str.length; i++) {
      const t = charTile(str.charAt(i));
      blitTile(1, t, c * 8, row * 8, pal, true);
      c++;
    }
  }
  function tileAt(idx, col, row, palSlot) {
    bgTile(idx, col * 8, row * 8, palSlot === undefined ? 0 : palSlot, false);
  }

  // 32x32 砖字(每个字符 4x4 个 8px 输出瓦片, 由字模 2x2 像素决定 0-15 掩码)
  const bigCache = {};
  function bigLetterTiles(ch) {
    if (bigCache[ch]) return bigCache[ch];
    const code = ch.charCodeAt(0);
    const px = banks[1][code];
    const out = [];
    for (let br = 0; br < 4; br++) {
      for (let bc = 0; bc < 4; bc++) {
        let mask = 0;
        const fy = br * 2, fx = bc * 2;
        if (px[fy * 8 + fx] !== 0) mask |= 1;
        if (px[fy * 8 + fx + 1] !== 0) mask |= 2;
        if (px[(fy + 1) * 8 + fx] !== 0) mask |= 4;
        if (px[(fy + 1) * 8 + fx + 1] !== 0) mask |= 8;
        out.push(mask);
      }
    }
    bigCache[ch] = out;
    return out;
  }
  function drawBigText(str, x, y, palSlot) {
    let ox = x;
    for (let i = 0; i < str.length; i++) {
      const tiles = bigLetterTiles(str.charAt(i));
      for (let k = 0; k < 16; k++) {
        if (tiles[k] === 0) continue;
        const bx = ox + (k % 4) * 8, by = y + Math.floor(k / 4) * 8;
        blitTile(1, tiles[k], bx, by, bgSets[curSet][palSlot === undefined ? 0 : palSlot], false);
      }
      ox += 32;
    }
  }
  function textWidth(str) { return str.length * 8; }
  function drawTextRight(str, endCol, row, palSlot) {
    drawText(str, endCol - str.length + 1, row, palSlot);
  }
  function fmtScore(n) {
    const s = String(Math.max(0, Math.floor(n)));
    return s.length < 2 ? ('0' + s) : s;
  }

  /* ---------- 输出到 Canvas ---------- */
  let imgData = null, imgU32 = null, outCanvas = null, outCtx = null;
  function attachCanvas(canvas) {
    outCanvas = canvas;
    canvas.width = W;
    canvas.height = H - 16; // 裁掉上下 8px 过扫描, 可见 256x224
    outCtx = canvas.getContext('2d');
    outCtx.imageSmoothingEnabled = false;
    imgData = outCtx.createImageData(W, H - 16);
    imgU32 = new Uint32Array(imgData.data.buffer);
  }
  function present() {
    if (!outCtx) return;
    // 可见窗口 y = 8 .. 231
    for (let y = 0; y < H - 16; y++) {
      const src = (y + 8) * W;
      imgU32.set(fb.subarray(src, src + W), y * W);
    }
    outCtx.putImageData(imgData, 0, 0);
  }

  TG.R = {
    W, H, fb, banks, bgSets, spPals, u32, NES_RGB,
    setBgPalette, getBgPalette, clear, fillRect, pixel, blitTile,
    bgTile, bgTileAt, sprTile8, sprite,
    drawTank, drawEagle, drawPowerup, drawStar, drawExplosion, drawImpact,
    drawText, drawTextRight, textWidth, cutText, tileAt, drawBigText, charTile, fmtScore,
    attachCanvas, present,
    stageNibbles, buildFieldFromNibbles, setWallCells, enemySequence
  };
})();
