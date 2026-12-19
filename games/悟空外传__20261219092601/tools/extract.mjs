#!/usr/bin/env node
// Static ROM analysis for 悟空外传 (Sega Genesis / MD, 2 MB).
// Node 24, pure ESM. Reads the .md ROM in the parent directory and writes
// data/rom-assets.json. Does not touch any runtime file.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME_DIR = path.resolve(HERE, '..');
const ROM_FILE = '悟空外传 (简) (147201688繁转简)(16Mb).md';
const OUT_FILE = path.join(GAME_DIR, 'data', 'rom-assets.json');

const MAX_STRINGS = 3000;
const MAX_PALETTES = 256;
const MAX_TILES = 4096;

const buf = fs.readFileSync(path.join(GAME_DIR, ROM_FILE));
const gbk = new TextDecoder('gbk');

const hex = (v) => '0x' + v.toString(16).padStart(6, '0');
const be32 = (o) => (((buf[o] << 24) | (buf[o + 1] << 16) | (buf[o + 2] << 8) | buf[o + 3]) >>> 0);
const hex32 = (o) => '0x' + be32(o).toString(16).padStart(8, '0');
const latin1 = (o, n) => buf.toString('latin1', o, o + n).replace(/[^\x20-\x7e]/g, ' ').replace(/\s+/g, ' ').trim();

const isCJK = (cp) => (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0xf900 && cp <= 0xfaff);
const isLead = (b) => b >= 0x81 && b <= 0xfe;
const isTrail = (b) => (b >= 0x40 && b <= 0x7e) || (b >= 0x80 && b <= 0xfe);

// Pick entries evenly across the whole ROM instead of keeping only the first N.
function capEvenly(arr, max) {
  if (arr.length <= max) return arr;
  const out = [];
  for (let k = 0; k < max; k++) out.push(arr[Math.floor((k * (arr.length - 1)) / (max - 1))]);
  return out;
}

// --- header ---------------------------------------------------------------
const signature = latin1(0x100, 30);
const standardHeader = /^SEGA (GENESIS|MEGA DRIVE)/.test(buf.toString('latin1', 0x100, 0x110));
let mirrorRatio = null;
if (buf.length >= 0x200000) {
  let same = 0;
  for (let i = 0; i < 0x100000; i++) if (buf[i] === buf[i + 0x100000]) same++;
  mirrorRatio = Number((same / 0x100000).toFixed(4));
}
const header = {
  sizeBytes: buf.length,
  initialSP: hex32(0x00),
  initialPC: hex32(0x04),
  standardSegaHeader: standardHeader,
  headerOffset: '0x100',
  signature,
  title: '悟空外传修改版',
  headerText: gbk.decode(buf.subarray(0x100, 0x1b0)).replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim(),
  secondMegabyteMatchRatio: mirrorRatio,
  note: '0x100 处不是标准 SEGA GENESIS 头，而是汉化版权信息；1 MB 后半部分与前半高度重复。',
};

// --- GBK strings ----------------------------------------------------------
// Scan maximal runs of printable ASCII / GBK byte pairs (no overlapping
// substrings), keep runs of >= 4 characters that contain CJK, dedupe by text.
function scanStrings() {
  const out = [];
  const seen = new Set();
  let i = 0;
  while (i < buf.length - 1) {
    const start = i;
    let j;
    if (isLead(buf[i]) && isTrail(buf[i + 1])) j = i + 2;
    else if (buf[i] >= 0x20 && buf[i] <= 0x7e) j = i + 1;
    else { i++; continue; }
    while (j < buf.length) {
      const x = buf[j];
      if (isLead(x) && j + 1 < buf.length && isTrail(buf[j + 1])) { j += 2; continue; }
      if (x >= 0x20 && x <= 0x7e) { j++; continue; }
      break;
    }
    const text = gbk.decode(buf.subarray(start, j)).trim();
    if (text.length >= 4 && [...text].some((c) => isCJK(c.codePointAt(0))) && !seen.has(text)) {
      seen.add(text);
      out.push({ offset: hex(start), text });
    }
    i = j + 1;
  }
  return capEvenly(out, MAX_STRINGS);
}

// --- CRAM palettes --------------------------------------------------------
// Clean MD CRAM words have zero in bits 0,4,8,12-15 => (w & 0xf111) === 0.
// Find maximal runs of such words, split into 16-word banks, dedupe by colors.
const mdColor = (w) => {
  const c = [(w >> 9) & 7, (w >> 5) & 7, (w >> 1) & 7];
  return '#' + c.map((v) => Math.round((v * 255) / 7).toString(16).padStart(2, '0')).join('');
};
function scanPalettes() {
  const out = [];
  const seen = new Set();
  const clean = (o) => ((((buf[o] << 8) | buf[o + 1]) & 0xf111) === 0);
  let o = 0;
  while (o + 1 < buf.length) {
    if (!clean(o)) { o += 2; continue; }
    const start = o;
    while (o + 1 < buf.length && clean(o)) o += 2;
    const words = (o - start) / 2;
    for (let k = 0; k + 16 <= words; k += 16) {
      const p = start + 2 * k;
      const raw = [];
      for (let t = 0; t < 16; t++) raw.push((buf[p + 2 * t] << 8) | buf[p + 2 * t + 1]);
      if (new Set(raw).size < 4) continue;
      const key = raw.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ offset: hex(p), colors: raw.map(mdColor) });
    }
  }
  return capEvenly(out, MAX_PALETTES);
}

// --- 8x8 4bpp tiles -------------------------------------------------------
// 32 bytes = plane0..plane3, 8 bytes each (bit 7 is the leftmost pixel).
// pixels is a 64-char row-major hex string; each nibble is a palette index.
function scanTiles() {
  const out = [];
  const seen = new Set();
  for (let o = 0; o + 32 <= buf.length; o += 32) {
    const rows = [];
    for (let r = 0; r < 8; r++) {
      let row = '';
      for (let c = 0; c < 8; c++) {
        let v = 0;
        for (let p = 0; p < 4; p++) v |= ((buf[o + p * 8 + r] >> (7 - c)) & 1) << p;
        row += v.toString(16);
      }
      rows.push(row);
    }
    const pixels = rows.join('');
    if (new Set(pixels).size < 2) continue; // all zero or all one color
    if (seen.has(pixels)) continue;
    seen.add(pixels);
    out.push({ offset: hex(o), pixels });
  }
  return capEvenly(out, MAX_TILES);
}

const strings = scanStrings();
const palettes = scanPalettes();
const tiles = scanTiles();

const result = {
  meta: {
    source: ROM_FILE,
    generatedBy: 'tools/extract.mjs',
    note: 'GBK 字符串为尽力提取：游戏内文本疑似使用自定义字库索引而非 GBK，故字符串表以版权/头部文本为主。',
    limits: { strings: MAX_STRINGS, palettes: MAX_PALETTES, tiles: MAX_TILES },
    formats: {
      palette: '16 x #rrggbb, MD CRAM word r=(w>>9)&7 g=(w>>5)&7 b=(w>>1)&7',
      tile: '8x8 4bpp, row-major 64 hex nibbles, plane0 = LSB',
    },
  },
  header,
  stats: { strings: strings.length, palettes: palettes.length, tiles: tiles.length },
  strings,
  palettes,
  tiles,
};

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(result) + '\n');
console.log(`wrote ${OUT_FILE} (${fs.statSync(OUT_FILE).size} bytes)`);
console.log(`strings=${strings.length} palettes=${palettes.length} tiles=${tiles.length}`);
