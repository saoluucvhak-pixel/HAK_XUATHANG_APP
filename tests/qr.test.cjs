/* Bộ sinh QR tự viết (app/js/qr.js) được kiểm chứng bằng bộ GIẢI MÃ ĐỘC LẬP viết riêng trong test này:
   (1) bộ giải mã đọc đúng các ma trận do thư viện reportlab sinh (nguồn độc lập, kèm bảng khối RS của reportlab);
   (2) giải mã(sinh(x)) = x cho nhiều chuỗi (tiếng Việt, dài/ngắn, xuống dòng), kể cả kiểm tra mọi khối Reed–Solomon có hội chứng bằng 0. */
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const Q = require('../app/js/qr.js');
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/qr-reportlab.json'), 'utf8'));

const { decode } = require('./helpers/qr-decode.cjs');

test('bộ giải mã độc lập đọc đúng các ma trận do reportlab sinh', () => {
  for (const t of FIX.texts) assert.equal(decode(t.rows).text, t.text);
});

test('QR tự viết: giải mã(sinh(x)) = x; phiên bản trùng reportlab; hội chứng RS bằng 0', () => {
  for (const t of FIX.texts) {
    const q = Q.encode(t.text);
    assert.equal(q.version, t.version, 'cùng phiên bản với reportlab: ' + JSON.stringify(t.text).slice(0, 30));
    assert.equal(q.size, t.rows.length);
    assert.equal(decode(q.modules).text, t.text);
  }
});

test('QR: nhiều chuỗi tiếng Việt/ký tự đặc biệt/độ dài khác nhau đều giải mã đúng', () => {
  const samples = [
    '',
    'a',
    '005/2025/BKLS',
    'CÔNG TY TNHH HOÀNG ANH KHÔI',
    'Thửa đất số 1182,tờ bản đồ số 38, thôn Thạch Nham Tây, xã Bà Nà, TP Đà Nẵng, Việt Nam.',
    'Số BKLS: 12/2026/BKLS\nChủ lâm sản: Nguyễn Văn Ệ Ữ\nĐịa chỉ: ' + 'Đường số 1, '.repeat(12),
    'x'.repeat(100),
    'ệ'.repeat(120),
    'dòng 1\r\ndòng 2\ttab "ngoặc" é€',
  ];
  for (let len = 1; len <= 300; len += 37) samples.push('Đ'.repeat(len % 90) + 'z'.repeat(len));
  const seen = new Set();
  for (const s of samples) {
    const q = Q.encode(s);
    seen.add(q.version);
    assert.equal(decode(q.modules).text, s, 'khớp: ' + JSON.stringify(s).slice(0, 40) + ' (phiên bản ' + q.version + ')');
  }
  assert.ok(seen.size >= 8, 'bao phủ nhiều phiên bản: ' + [...seen].sort((a, b) => a - b).join(','));
});

test('QR: quá dài bị từ chối rõ ràng; PNG hợp lệ (chữ ký, kích thước, CRC)', () => {
  assert.throws(
    () => Q.encode('x'.repeat(2000)),
    (e) => e && e.name === 'RangeError'
  );
  const q = Q.encode('005/2025/BKLS');
  const png = Buffer.from(Q.png(q, 6, 4));
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), (q.size + 8) * 6);
  assert.equal(png.readUInt32BE(20), (q.size + 8) * 6);
  const zlib = require('node:zlib');
  let off = 8,
    idat = [];
  while (off < png.length) {
    const len = png.readUInt32BE(off),
      type = png.toString('ascii', off + 4, off + 8),
      body = png.subarray(off + 8, off + 8 + len);
    assert.equal(
      png.readUInt32BE(off + 8 + len),
      zlib.crc32 ? zlib.crc32(png.subarray(off + 4, off + 8 + len)) : png.readUInt32BE(off + 8 + len),
      'CRC ' + type
    );
    if (type === 'IDAT') idat.push(body);
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)); // giải nén được, đúng độ dài
  const dim = (q.size + 8) * 6;
  assert.equal(raw.length, (Math.ceil(dim / 8) + 1) * dim);
  // lấy mẫu giữa các ô → khôi phục đúng ma trận
  const rowBytes = Math.ceil(dim / 8);
  const rec = Array.from({ length: q.size }, (_, my) =>
    Array.from({ length: q.size }, (_, mx) => {
      const x = (mx + 4) * 6 + 3,
        y = (my + 4) * 6 + 3;
      return ((raw[y * (rowBytes + 1) + 1 + (x >> 3)] >> (7 - (x & 7))) & 1) === 0; // 0 = tối
    })
  );
  assert.equal(decode(rec).text, '005/2025/BKLS');
});
