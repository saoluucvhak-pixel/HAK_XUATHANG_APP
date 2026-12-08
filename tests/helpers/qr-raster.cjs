/* Đọc mã QR từ ẢNH ĐIỂM (độ xám) — dùng kiểm thử, độc lập với bộ sinh trong app/js/qr.js.
   Tìm 3 mắt định vị theo tỉ lệ 1:1:3:1:1 (quét ngang rồi kiểm lại dọc), dựng phép biến đổi affine từ 3 tâm, lấy mẫu từng mô-đun
   rồi giao cho bộ giải mã độc lập (qr-decode.cjs). Không tự "đoán" nội dung: không đọc được thì ném lỗi.
   scanGray({ width, height, data: Uint8Array độ xám 0..255 }) → { text, version, modulepx, size } */
const { decode } = require('./qr-decode.cjs');

function runsOfRow(get, len) {
  const runs = [];
  let cur = get(0) < 128,
    start = 0;
  for (let i = 1; i <= len; i++) {
    const v = i < len ? get(i) < 128 : !cur;
    if (v !== cur) {
      runs.push({ dark: cur, start, n: i - start });
      cur = v;
      start = i;
    }
  }
  return runs;
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;
function ratioOk(r) {
  const u = (r[0] + r[1] + r[3] + r[4]) / 4;
  return (
    u >= 1.5 &&
    near(r[0], u, u * 0.6) &&
    near(r[1], u, u * 0.6) &&
    near(r[3], u, u * 0.6) &&
    near(r[4], u, u * 0.6) &&
    near(r[2], 3 * u, u * 1.2)
  );
}
function findFinders(img) {
  const { width: W, height: H, data } = img;
  const cands = [];
  for (let y = 0; y < H; y++) {
    const runs = runsOfRow((x) => data[y * W + x], W);
    for (let i = 0; i + 4 < runs.length; i++) {
      if (!runs[i].dark) continue;
      const r = runs.slice(i, i + 5).map((q) => q.n);
      if (!ratioOk(r)) continue;
      const cx = runs[i].start + (r[0] + r[1] + r[2] + r[3] + r[4]) / 2;
      // kiểm lại theo cột
      const col = runsOfRow((yy) => data[yy * W + Math.floor(cx)], H);
      const j = col.findIndex((q) => q.start <= y && y < q.start + q.n);
      if (j >= 2 && j + 2 < col.length && col[j].dark) {
        const rr = col.slice(j - 2, j + 3).map((q) => q.n);
        if (ratioOk(rr)) {
          const cy = col[j - 2].start + (rr[0] + rr[1] + rr[2] + rr[3] + rr[4]) / 2;
          cands.push({ x: cx, y: cy, u: (r[0] + r[1] + r[2] + r[3] + r[4]) / 7 });
        }
      }
    }
  }
  // gom cụm
  const cl = [];
  for (const c of cands) {
    const k = cl.find((q) => Math.hypot(q.x - c.x, q.y - c.y) < c.u * 3);
    if (k) {
      k.x = (k.x * k.n + c.x) / (k.n + 1);
      k.y = (k.y * k.n + c.y) / (k.n + 1);
      k.u = (k.u * k.n + c.u) / (k.n + 1);
      k.n++;
    } else cl.push({ x: c.x, y: c.y, u: c.u, n: 1 });
  }
  // tinh chỉnh tâm: trọng tâm điểm tối trong cửa sổ 7 mô-đun quanh tâm (mắt định vị đối xứng nên trọng tâm = tâm)
  return cl
    .filter((c, _i, all) => c.n >= 3 && c.n >= Math.max(...all.map((q) => q.n)) / 2) // mắt thật được nhiều dòng xác nhận hơn mẫu giả
    .map((c) => {
      const h = Math.floor(c.u * 3.3);
      let sx = 0,
        sy = 0,
        n = 0;
      for (let y = Math.round(c.y) - h; y <= Math.round(c.y) + h; y++)
        for (let x = Math.round(c.x) - h; x <= Math.round(c.x) + h; x++) {
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const d = 255 - data[y * W + x];
          sx += x * d;
          sy += y * d;
          n += d;
        }
      return n ? Object.assign({}, c, { x: sx / n, y: sy / n }) : c;
    });
}
function scanGray(img) {
  const f = findFinders(img);
  if (f.length < 3) throw new Error('không tìm đủ 3 mắt định vị (tìm thấy ' + f.length + ')');
  // chọn bộ 3 tạo tam giác vuông cân, lớn nhất
  let best = null;
  for (let a = 0; a < f.length; a++)
    for (let b = 0; b < f.length; b++)
      for (let c = 0; c < f.length; c++) {
        if (a === b || b === c || a === c) continue;
        const A = f[a],
          B = f[b],
          C = f[c]; // A = góc vuông (trên-trái)
        const ab = Math.hypot(B.x - A.x, B.y - A.y),
          ac = Math.hypot(C.x - A.x, C.y - A.y);
        if (!near(ab, ac, ab * 0.08) || !near(A.u, B.u, A.u * 0.2) || !near(A.u, C.u, A.u * 0.2)) continue; // 3 mắt cùng cỡ mô-đun
        const cross = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
        if (cross <= 0) continue; // B bên phải, C bên dưới (trục y hướng xuống)
        const dot = (B.x - A.x) * (C.x - A.x) + (B.y - A.y) * (C.y - A.y);
        if (Math.abs(dot) > ab * ac * 0.1) continue; // góc vuông tại A
        if (!best || ab > best.ab) best = { A, B, C, ab };
      }
  if (!best) throw new Error('3 mắt định vị không tạo thành mã QR đứng thẳng');
  const { A, B, C } = best;
  const u = (A.u + B.u + C.u) / 3; // px / mô-đun (từ bề rộng 7 mô-đun của mắt định vị)
  // Kích thước hợp lệ = 17 + 4·phiên bản; thử các phiên bản gần ước lượng nhất, cái nào giải mã được thì nhận.
  const est = best.ab / u + 7;
  const sizes = [];
  for (let v = 1; v <= 20; v++) sizes.push(17 + 4 * v);
  sizes.sort((x, y) => Math.abs(x - est) - Math.abs(y - est));
  let lastErr = null;
  for (const size of sizes.slice(0, 3)) {
    try {
      const rows = sample(img, A, B, C, size);
      const r = decode(rows);
      return { text: r.text, version: r.version, modulepx: best.ab / (size - 7), size };
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error('không giải mã được: ' + (lastErr && lastErr.message));
}
function sample(img, A, B, C, size) {
  const ex = { x: (B.x - A.x) / (size - 7), y: (B.y - A.y) / (size - 7) },
    ey = { x: (C.x - A.x) / (size - 7), y: (C.y - A.y) / (size - 7) };
  const rows = [];
  for (let r = 0; r < size; r++) {
    const row = [];
    for (let c = 0; c < size; c++) {
      const px = A.x + (c - 3) * ex.x + (r - 3) * ey.x,
        py = A.y + (c - 3) * ex.y + (r - 3) * ey.y;
      let s = 0,
        n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const X = Math.round(px + dx),
            Y = Math.round(py + dy);
          if (X >= 0 && Y >= 0 && X < img.width && Y < img.height) {
            s += img.data[Y * img.width + X];
            n++;
          }
        }
      row.push(n ? s / n < 128 : false);
    }
    rows.push(row);
  }
  return rows;
}
module.exports = { scanGray, findFinders };

/* PNG (8-bit gray/RGB/RGBA hoặc 1-bit gray, không xen kẽ) → { width, height, data: độ xám } — chỉ để kiểm thử. */
const zlib = require('node:zlib');
function pngToGray(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('không phải PNG');
  let off = 8,
    w = 0,
    h = 0,
    depth = 0,
    ctype = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off),
      type = buf.toString('latin1', off + 4, off + 8),
      body = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = body.readUInt32BE(0);
      h = body.readUInt32BE(4);
      depth = body[8];
      ctype = body[9];
      if (body[12] !== 0) throw new Error('PNG xen kẽ chưa hỗ trợ');
    } else if (type === 'IDAT') idat.push(body);
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const ch = { 0: 1, 2: 3, 6: 4 }[ctype];
  if (!ch || (depth !== 8 && !(depth === 1 && ctype === 0))) throw new Error('kiểu PNG chưa hỗ trợ');
  const bpp = depth === 8 ? ch : 1,
    stride = depth === 8 ? w * ch : Math.ceil(w / 8);
  const out = new Uint8Array(w * h);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)],
      line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0,
        b = prev[i],
        c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c,
          pa = Math.abs(p - a),
          pb = Math.abs(p - b),
          pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      if (depth === 1) out[y * w + x] = (line[x >> 3] >> (7 - (x & 7))) & 1 ? 255 : 0;
      else out[y * w + x] = ch === 1 ? line[x] : Math.round((line[x * ch] + line[x * ch + 1] + line[x * ch + 2]) / 3);
    }
    prev = line;
  }
  return { width: w, height: h, data: out };
}
module.exports.pngToGray = pngToGray;
