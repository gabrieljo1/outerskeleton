'use strict';
/* A small QR code encoder: byte mode, error correction level M, versions 1 to 10
   (up to 213 bytes, plenty for a web address). Written here so the build needs
   no packages. Follows the structure of ISO/IEC 18004 as laid out in Project
   Nayuki's public QR code generator (MIT). The tests decode every code with
   jsQR to prove it scans. Quiet zone: 4 modules (qrcode.com, "four-module wide
   margin at all sides"). */

// Level M, per version: [EC codewords per block, [blocks, data codewords], [blocks, data codewords]]
const BLOCKS = {
  1: [10, [1, 16]],
  2: [16, [1, 28]],
  3: [26, [1, 44]],
  4: [18, [2, 32]],
  5: [24, [2, 43]],
  6: [16, [4, 27]],
  7: [18, [4, 31]],
  8: [22, [2, 38], [2, 39]],
  9: [22, [3, 36], [2, 37]],
  10: [26, [4, 43], [1, 44]]
};
const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
const EC_M_BITS = 0; // format bits for level M

function dataCapacity(v) {
  return BLOCKS[v].slice(1).reduce((n, [b, d]) => n + b * d, 0);
}

function gfMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

function rsDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

function rsRemainder(data, divisor) {
  const result = new Array(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ result.shift();
    result.push(0);
    divisor.forEach((coef, i) => { result[i] ^= gfMul(coef, factor); });
  }
  return result;
}

function bitAt(x, i) { return ((x >>> i) & 1) !== 0; }

function makeData(bytes, version) {
  const cap = dataCapacity(version);
  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, cap * 8 - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  const out = [];
  for (let i = 0; i < bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; out.length < cap; pad ^= 0xec ^ 0x11) out.push(pad);
  return out;
}

function addEcc(data, version) {
  const [ecLen, ...groups] = BLOCKS[version];
  const blocks = [];
  let k = 0;
  for (const [count, len] of groups) {
    for (let i = 0; i < count; i++) { blocks.push(data.slice(k, k + len)); k += len; }
  }
  const div = rsDivisor(ecLen);
  const eccs = blocks.map((b) => rsRemainder(b, div));
  const out = [];
  const maxLen = Math.max(...blocks.map((b) => b.length));
  for (let i = 0; i < maxLen; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < ecLen; i++) for (const e of eccs) out.push(e[i]);
  return out;
}

function grid(version) {
  const size = version * 4 + 17;
  const mods = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => { mods[y][x] = dark; fn[y][x] = true; };

  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      set(x, y, d !== 2 && d !== 4);
    }
  }
  const pos = ALIGN[version];
  const last = pos.length - 1;
  pos.forEach((ax, i) => pos.forEach((ay, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  drawFormat(mods, fn, size, 0); // reserve the format areas
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3), b = Math.floor(i / 3);
      set(a, b, bitAt(bits, i));
      set(b, a, bitAt(bits, i));
    }
  }
  return { size, mods, fn };
}

function drawFormat(mods, fn, size, mask) {
  const data = (EC_M_BITS << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const bits = ((data << 10) | rem) ^ 0x5412;
  const set = (x, y, dark) => { mods[y][x] = dark; fn[y][x] = true; };
  for (let i = 0; i <= 5; i++) set(8, i, bitAt(bits, i));
  set(8, 7, bitAt(bits, 6));
  set(8, 8, bitAt(bits, 7));
  set(7, 8, bitAt(bits, 8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bitAt(bits, i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bitAt(bits, i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bitAt(bits, i));
  set(8, size - 8, true);
}

function placeCodewords(g, codewords) {
  const { size, mods, fn } = g;
  let i = 0;
  const total = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!fn[y][x] && i < total) {
          mods[y][x] = bitAt(codewords[i >>> 3], 7 - (i & 7));
          i++;
        }
      }
    }
  }
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
];

function penalty(m) {
  const size = m.length;
  let score = 0;
  const lines = [];
  for (let y = 0; y < size; y++) lines.push(m[y]);
  for (let x = 0; x < size; x++) lines.push(m.map((row) => row[x]));
  const P1 = [true, false, true, true, true, false, true, false, false, false, false];
  const P2 = P1.slice().reverse();
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) run++;
      else { if (run >= 5) score += 3 + (run - 5); run = 1; }
    }
    for (let i = 0; i + 11 <= size; i++) {
      let a = true, b = true;
      for (let k = 0; k < 11; k++) { if (line[i + k] !== P1[k]) a = false; if (line[i + k] !== P2[k]) b = false; }
      if (a) score += 40;
      if (b) score += 40;
    }
  }
  for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) {
    const c = m[y][x];
    if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3;
  }
  let dark = 0;
  for (const row of m) for (const c of row) if (c) dark++;
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  score += Math.max(0, k) * 10;
  return score;
}

/* Returns a square boolean matrix (true = dark), without the quiet zone. */
function encode(text) {
  const bytes = Array.from(Buffer.from(String(text), 'utf8'));
  let version = 0;
  for (let v = 1; v <= 10; v++) {
    const needBits = 4 + (v < 10 ? 8 : 16) + bytes.length * 8;
    if (needBits <= dataCapacity(v) * 8) { version = v; break; }
  }
  if (!version) throw new Error('Text too long for a QR code (max about 200 characters): ' + text);
  const codewords = addEcc(makeData(bytes, version), version);
  const base = grid(version);
  placeCodewords(base, codewords);
  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    const mods = base.mods.map((r) => r.slice());
    const fn = base.fn.map((r) => r.slice());
    for (let y = 0; y < base.size; y++) for (let x = 0; x < base.size; x++) {
      if (!fn[y][x] && MASKS[mask](x, y)) mods[y][x] = !mods[y][x];
    }
    drawFormat(mods, fn, base.size, mask);
    const p = penalty(mods);
    if (!best || p < best.p) best = { p, mods, mask };
  }
  return best.mods;
}

/* An SVG with a 4-module quiet zone. Dark modules are one path. */
function toSvg(text, label) {
  const m = encode(text);
  const q = 4;
  const n = m.length + q * 2;
  let d = '';
  m.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += 'M' + (x + q) + ' ' + (y + q) + 'h1v1h-1z'; }));
  const esc = require('./escape').esc;
  return '<svg class="qr" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges" role="img" aria-label="' + esc(label || 'QR code') + '">' +
    '<rect width="' + n + '" height="' + n + '" fill="#ffffff"/><path fill="#000000" d="' + d + '"/></svg>';
}

module.exports = { encode, toSvg };
