/* Bộ sinh mã QR (ISO/IEC 18004) tự viết, không phụ thuộc: chế độ byte (UTF-8), mức sửa lỗi M, phiên bản 1–20, tự chọn mặt nạ.
   HAK.Qr.encode(text) → { size, version, mask, modules: boolean[][] }; HAK.Qr.png(matrix, scale, quiet) → Uint8Array (PNG 1 bit).
   Được kiểm chứng bằng bộ giải mã độc lập trong tests/qr.test.cjs và bằng mẫu sinh từ thư viện reportlab. */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  // Mức M: số byte sửa lỗi mỗi khối và số khối, theo phiên bản (chỉ số = phiên bản)
  const ECC_PER_BLOCK = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
  const NUM_BLOCKS = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
  const MAX_VERSION = 20;

  function alignPositions(ver) {
    if (ver === 1) return [];
    const n = Math.floor(ver / 7) + 2;
    const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
    const r = [6];
    for (let pos = ver * 4 + 10; r.length < n; pos -= step) r.splice(1, 0, pos);
    return r;
  }
  function numRawDataModules(ver) {
    let r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const n = Math.floor(ver / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (ver >= 7) r -= 36;
    }
    return r;
  }
  const numDataCodewords = (ver) => Math.floor(numRawDataModules(ver) / 8) - ECC_PER_BLOCK[ver] * NUM_BLOCKS[ver];

  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }
  function rsDivisor(degree) {
    const result = new Array(degree).fill(0);
    result[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < result.length; j++) {
        result[j] = gfMul(result[j], root);
        if (j + 1 < result.length) result[j] ^= result[j + 1];
      }
      root = gfMul(root, 0x02);
    }
    return result;
  }
  function rsRemainder(data, divisor) {
    const result = divisor.map(() => 0);
    for (const b of data) {
      const factor = b ^ result.shift();
      result.push(0);
      divisor.forEach((coef, i) => (result[i] ^= gfMul(coef, factor)));
    }
    return result;
  }

  function utf8(text) {
    if (typeof TextEncoder === 'function') return Array.from(new TextEncoder().encode(text));
    return Array.from(Buffer.from(text, 'utf8'));
  }

  function encode(text) {
    const bytes = utf8(String(text));
    let version = 0;
    for (let v = 1; v <= MAX_VERSION; v++) {
      const ccBits = v <= 9 ? 8 : 16;
      if (4 + ccBits + bytes.length * 8 <= numDataCodewords(v) * 8) {
        version = v;
        break;
      }
    }
    if (!version) throw new RangeError('Nội dung quá dài cho mã QR (tối đa phiên bản ' + MAX_VERSION + ', mức M).');
    const bits = [];
    const put = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    put(0x4, 4);
    put(bytes.length, version <= 9 ? 8 : 16);
    bytes.forEach((b) => put(b, 8));
    const capBits = numDataCodewords(version) * 8;
    put(0, Math.min(4, capBits - bits.length));
    put(0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xec; bits.length < capBits; pad ^= 0xec ^ 0x11) put(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));

    // chia khối, thêm byte sửa lỗi, xen kẽ
    const nb = NUM_BLOCKS[version],
      eccLen = ECC_PER_BLOCK[version],
      raw = Math.floor(numRawDataModules(version) / 8),
      numShort = nb - (raw % nb),
      shortLen = Math.floor(raw / nb);
    const blocks = [],
      div = rsDivisor(eccLen);
    for (let i = 0, k = 0; i < nb; i++) {
      const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
      k += dat.length;
      const ecc = rsRemainder(dat, div);
      if (i < numShort) dat.push(0); // chỗ trống để các khối thẳng hàng
      blocks.push(dat.concat(ecc));
    }
    const all = [];
    for (let i = 0; i < blocks[0].length; i++)
      blocks.forEach((blk, j) => {
        if (i !== shortLen - eccLen || j >= numShort) all.push(blk[i]);
      });

    const size = version * 4 + 17;
    const mods = Array.from({ length: size }, () => new Array(size).fill(false));
    const isFn = Array.from({ length: size }, () => new Array(size).fill(false));
    const setFn = (x, y, dark) => {
      mods[y][x] = dark;
      isFn[y][x] = true;
    };
    for (let i = 0; i < size; i++) {
      setFn(6, i, i % 2 === 0);
      setFn(i, 6, i % 2 === 0);
    }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++)
        for (let dx = -4; dx <= 4; dx++) {
          const dist = Math.max(Math.abs(dx), Math.abs(dy)),
            x = cx + dx,
            y = cy + dy;
          if (x >= 0 && x < size && y >= 0 && y < size) setFn(x, y, dist !== 2 && dist !== 4);
        }
    };
    finder(3, 3);
    finder(size - 4, 3);
    finder(3, size - 4);
    const ap = alignPositions(version);
    for (let i = 0; i < ap.length; i++)
      for (let j = 0; j < ap.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === ap.length - 1) || (i === ap.length - 1 && j === 0)) continue;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) setFn(ap[i] + dx, ap[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    const drawFormat = (mask) => {
      const dataBits = (0 << 3) | mask; // mức M = 00
      let rem = dataBits;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const fmt = ((dataBits << 10) | rem) ^ 0x5412;
      const bit = (i) => ((fmt >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) setFn(8, i, bit(i));
      setFn(8, 7, bit(6));
      setFn(8, 8, bit(7));
      setFn(7, 8, bit(8));
      for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(i));
      setFn(8, size - 8, true);
    };
    drawFormat(0);
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const v = (version << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const b = ((v >>> i) & 1) !== 0,
          a = size - 11 + (i % 3),
          c = Math.floor(i / 3);
        setFn(a, c, b);
        setFn(c, a, b);
      }
    }
    // đặt dữ liệu theo đường ngoằn ngoèo
    let k = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++)
        for (let j = 0; j < 2; j++) {
          const x = right - j,
            upward = ((right + 1) & 2) === 0,
            y = upward ? size - 1 - vert : vert;
          if (!isFn[y][x] && k < all.length * 8) {
            mods[y][x] = ((all[k >>> 3] >>> (7 - (k & 7))) & 1) !== 0;
            k++;
          }
        }
    }
    const applyMask = (mask) => {
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          let inv;
          switch (mask) {
            case 0:
              inv = (x + y) % 2 === 0;
              break;
            case 1:
              inv = y % 2 === 0;
              break;
            case 2:
              inv = x % 3 === 0;
              break;
            case 3:
              inv = (x + y) % 3 === 0;
              break;
            case 4:
              inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
              break;
            case 5:
              inv = ((x * y) % 2) + ((x * y) % 3) === 0;
              break;
            case 6:
              inv = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
              break;
            default:
              inv = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
          }
          if (!isFn[y][x] && inv) mods[y][x] = !mods[y][x];
        }
    };
    const penalty = () => {
      let r = 0;
      const runs = (line) => {
        let s = 0,
          run = 1;
        for (let i = 1; i <= line.length; i++) {
          if (i < line.length && line[i] === line[i - 1]) run++;
          else {
            if (run >= 5) s += 3 + (run - 5);
            run = 1;
          }
        }
        return s;
      };
      for (let y = 0; y < size; y++) r += runs(mods[y]);
      for (let x = 0; x < size; x++) r += runs(mods.map((row) => row[x]));
      for (let y = 0; y < size - 1; y++)
        for (let x = 0; x < size - 1; x++)
          if (mods[y][x] === mods[y][x + 1] && mods[y][x] === mods[y + 1][x] && mods[y][x] === mods[y + 1][x + 1]) r += 3;
      const pat = [true, false, true, true, true, false, true];
      const finderLike = (line) => {
        let s = 0;
        for (let i = 0; i + 7 <= line.length; i++) {
          if (!pat.every((p, j) => line[i + j] === p)) continue;
          const before = [i - 4, i - 3, i - 2, i - 1].every((q) => q < 0 || !line[q]);
          const after = [i + 7, i + 8, i + 9, i + 10].every((q) => q >= line.length || !line[q]);
          if (before || after) s += 40;
        }
        return s;
      };
      for (let y = 0; y < size; y++) r += finderLike(mods[y]);
      for (let x = 0; x < size; x++) r += finderLike(mods.map((row) => row[x]));
      let dark = 0;
      mods.forEach((row) => row.forEach((m) => m && dark++));
      r += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
      return r;
    };
    let best = 0,
      bestPen = Infinity;
    for (let m = 0; m < 8; m++) {
      applyMask(m);
      drawFormat(m);
      const p = penalty();
      if (p < bestPen) {
        best = m;
        bestPen = p;
      }
      applyMask(m);
    }
    applyMask(best);
    drawFormat(best);
    return { size, version, mask: best, modules: mods };
  }

  /* PNG 1 bit (không nén, JSZip sẽ nén lại khi đóng gói). scale = điểm ảnh mỗi ô, quiet = số ô viền trắng. */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function png(qr, scale, quiet) {
    scale = scale || 8;
    quiet = quiet === undefined ? 4 : quiet;
    const dim = (qr.size + quiet * 2) * scale,
      rowBytes = Math.ceil(dim / 8),
      raw = new Uint8Array((rowBytes + 1) * dim);
    for (let y = 0; y < dim; y++) {
      const my = Math.floor(y / scale) - quiet;
      const off = y * (rowBytes + 1);
      raw[off] = 0;
      for (let x = 0; x < dim; x++) {
        const mx = Math.floor(x / scale) - quiet;
        const dark = my >= 0 && my < qr.size && mx >= 0 && mx < qr.size && qr.modules[my][mx];
        if (!dark) raw[off + 1 + (x >> 3)] |= 0x80 >> (x & 7); // 1 = trắng
      }
    }
    // zlib không nén (các khối lưu trữ)
    const chunks = [];
    chunks.push(0x78, 0x01);
    for (let p = 0; p < raw.length; p += 65535) {
      const len = Math.min(65535, raw.length - p),
        final = p + len >= raw.length ? 1 : 0;
      chunks.push(final, len & 255, len >>> 8, ~len & 255, (~len >>> 8) & 255);
      for (let i = 0; i < len; i++) chunks.push(raw[p + i]);
    }
    let a = 1,
      b = 0;
    for (let i = 0; i < raw.length; i++) {
      a = (a + raw[i]) % 65521;
      b = (b + a) % 65521;
    }
    const adler = ((b << 16) | a) >>> 0;
    chunks.push(adler >>> 24, (adler >>> 16) & 255, (adler >>> 8) & 255, adler & 255);
    const idat = Uint8Array.from(chunks);
    const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
    const chunk = (type, body) => {
      const t = [...type].map((c) => c.charCodeAt(0));
      const td = new Uint8Array(t.length + body.length);
      td.set(t, 0);
      td.set(body, t.length);
      return [...u32(body.length), ...td, ...u32(crc32(td))];
    };
    const ihdr = Uint8Array.from([...u32(dim), ...u32(dim), 1, 0, 0, 0, 0]);
    return Uint8Array.from([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      ...chunk('IHDR', ihdr),
      ...chunk('IDAT', idat),
      ...chunk('IEND', new Uint8Array(0)),
    ]);
  }
  HAK.Qr = { encode, png, MAX_VERSION };
  if (typeof module === 'object' && module.exports) module.exports = HAK.Qr;
})(typeof window !== 'undefined' ? window : globalThis);
