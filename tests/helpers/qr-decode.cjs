/* Bộ giải mã QR độc lập (chế độ byte/chữ số/chữ-số, mức sửa lỗi M, kiểm hội chứng Reed–Solomon). Chỉ dùng trong kiểm thử. */
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/qr-reportlab.json'), 'utf8')); // bảng khối Reed–Solomon của reportlab
// ---- GF(256) độc lập
const EXP = new Array(512),
  LOG = new Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function decode(rows) {
  const size = rows.length,
    ver = (size - 17) / 4,
    M = (x, y) => rows[y][x] === true || rows[y][x] === '1' || rows[y][x] === 1;
  assert.ok(Number.isInteger(ver) && ver >= 1 && ver <= 20, 'kích thước hợp lệ');
  // vùng chức năng
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const box = (x0, y0, x1, y1) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x >= 0 && y >= 0 && x < size && y < size) fn[y][x] = true;
  };
  box(0, 0, 8, 8);
  box(size - 8, 0, size - 1, 8);
  box(0, size - 8, 8, size - 1);
  for (let i = 0; i < size; i++) fn[6][i] = fn[i][6] = true;
  const n = ver === 1 ? 0 : Math.floor(ver / 7) + 2;
  if (n) {
    const step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2,
      pos = [6];
    for (let p = ver * 4 + 10; pos.length < n; p -= step) pos.splice(1, 0, p);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
        box(pos[i] - 2, pos[j] - 2, pos[i] + 2, pos[j] + 2);
      }
  }
  if (ver >= 7) {
    box(size - 11, 0, size - 9, 5);
    box(0, size - 11, 5, size - 9);
  }
  // thông tin định dạng: thử cả 32 giá trị hợp lệ, chọn gần nhất
  const bitsA = [];
  for (let i = 0; i <= 5; i++) bitsA.push(M(8, i));
  bitsA.push(M(8, 7), M(8, 8), M(7, 8));
  for (let i = 9; i < 15; i++) bitsA.push(M(14 - i, 8));
  const read = bitsA.reduce((a, b, i) => a | ((b ? 1 : 0) << i), 0);
  let fmt = -1,
    bestD = 99;
  for (let d = 0; d < 32; d++) {
    let rem = d;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const cand = ((d << 10) | rem) ^ 0x5412;
    let x = cand ^ read,
      c = 0;
    while (x) {
      c += x & 1;
      x >>>= 1;
    }
    if (c < bestD) {
      bestD = c;
      fmt = d;
    }
  }
  assert.ok(bestD <= 3, 'đọc được thông tin định dạng');
  assert.equal(fmt >> 3, 0, 'mức sửa lỗi M');
  const mask = fmt & 7;
  const inv = (x, y) =>
    [
      (x + y) % 2 === 0,
      y % 2 === 0,
      x % 3 === 0,
      (x + y) % 3 === 0,
      (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      ((x * y) % 2) + ((x * y) % 3) === 0,
      (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
      (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ][mask];
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++)
      for (let j = 0; j < 2; j++) {
        const x = right - j,
          up = ((right + 1) & 2) === 0,
          y = up ? size - 1 - vert : vert;
        if (!fn[y][x]) bits.push(M(x, y) !== inv(x, y));
      }
  }
  const cw = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) cw.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | (b ? 1 : 0), 0));
  // khối RS theo bảng reportlab (độc lập với bảng trong qr.js)
  const blocks = FIX.rs[String(ver)];
  const dataBlocks = blocks.map(() => []),
    eccBlocks = blocks.map(() => []);
  let k = 0;
  const maxData = Math.max(...blocks.map((b) => b[1]));
  for (let i = 0; i < maxData; i++) blocks.forEach((b, j) => i < b[1] && dataBlocks[j].push(cw[k++]));
  const maxEcc = Math.max(...blocks.map((b) => b[0] - b[1]));
  for (let i = 0; i < maxEcc; i++) blocks.forEach((b, j) => i < b[0] - b[1] && eccBlocks[j].push(cw[k++]));
  let data = [];
  blocks.forEach((b, j) => {
    const full = dataBlocks[j].concat(eccBlocks[j]);
    for (let s = 0; s < eccBlocks[j].length; s++) {
      let acc = 0;
      for (const c of full) acc = mul(acc, EXP[s]) ^ c; // đa thức tại α^s phải bằng 0
      assert.equal(acc, 0, 'hội chứng RS bằng 0 (khối ' + j + ', s=' + s + ')');
    }
    data = data.concat(dataBlocks[j]);
  });
  // phân tích dòng bit
  const db = data.flatMap((c) => [7, 6, 5, 4, 3, 2, 1, 0].map((s) => (c >> s) & 1));
  let p = 0;
  const take = (len) => {
    let v = 0;
    for (let i = 0; i < len; i++) v = (v << 1) | db[p++];
    return v;
  };
  const mode = take(4);
  if (mode === 2) {
    // chữ-số (reportlab tự chọn cho chuỗi chỉ gồm A-Z, 0-9 và vài ký hiệu)
    const AN = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
    const cnt = take(ver <= 9 ? 9 : 11);
    let out = '';
    for (let i = 0; i + 1 < cnt; i += 2) {
      const v = take(11);
      out += AN[Math.floor(v / 45)] + AN[v % 45];
    }
    if (cnt % 2) out += AN[take(6)];
    return { text: out, version: ver, mask };
  }
  assert.equal(mode, 4, 'chế độ byte');
  const count = take(ver <= 9 ? 8 : 16);
  const bytes = Buffer.from(Array.from({ length: count }, () => take(8)));
  return { text: bytes.toString('utf8'), version: ver, mask };
}

module.exports = { decode };
