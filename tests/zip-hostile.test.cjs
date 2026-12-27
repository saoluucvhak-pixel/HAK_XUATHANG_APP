/* P0-03: kiểm thử ZIP đối kháng. Ứng dụng KHÔNG giải nén ZIP ra đĩa theo tên mục (chỉ đọc trong bộ nhớ qua JSZip theo tên chính xác), nên
   Zip Slip ("../", đường dẫn tuyệt đối, tên Windows) không có đường ghi. Test chứng minh bằng hành vi: ghi tệp bị chặn cứng trong lúc đọc,
   và bằng quét tĩnh: không có mã/gói giải nén ra đĩa. Dữ liệu vô hại, chỉ trong bộ nhớ. */
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');

global.window = global;
if (!global.crypto || !global.crypto.subtle) global.crypto = require('node:crypto').webcrypto;
global.HAK = {};
global.JSZip = require('../app/libs/jszip.min.js');
const U = require('../app/js/util.js');
global.HAK.Util = U;
const store = new Map();
HAK.Store = {
  get: (k, d) => (store.has(k) ? JSON.parse(store.get(k)) : d),
  set: (k, v) => (store.set(k, JSON.stringify(v)), true),
  remove: (k) => store.delete(k),
  keys: () => Array.from(store.keys()),
};
HAK.Archive = { importItems: async () => ({ added: 0, updated: 0, skipped: 0 }), collectItems: async () => [] };
HAK.DB = { put: async () => {}, getAll: async () => [] };
HAK.UI = { toast() {} };
global.location = { hash: '' };
global.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {} };
require('../app/js/backup-pack.js');
require('../app/js/backup.js');

const INNER = 'HAK_SaoLuuToanBo.json';
const fileOf = (buf) => ({
  name: 'x.zip',
  size: buf.length,
  slice: (a, b) => ({ arrayBuffer: async () => buf.buffer.slice(buf.byteOffset + a, buf.byteOffset + Math.min(b, buf.length)) }),
  arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length),
  text: async () => buf.toString('utf8'),
});
const HOSTILE = [
  '../evil.txt',
  '../../evil.txt',
  '/abs/evil.txt',
  'C:\\Windows\\evil.txt',
  '..\\..\\evil.txt',
  'dir/../../evil.txt',
  'HAK_SaoLuuToanBo.json/../../evil',
  'thư-mục/tên-tệp-Unicode-ệ-ữ.txt',
  'a'.repeat(300) + '.txt',
  Array.from({ length: 200 }, (_, i) => 'd' + i).join('/') + '/deep.txt',
  'evil\u0000.txt',
  '\\\\server\\share\\evil.txt',
];
// ZIP thô, tên mục GIỮ NGUYÊN từng byte (JSZip khi ghi tự làm sạch "../" nên không dùng được để tạo mẫu đối kháng). Lưu không nén.
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return (b) => {
    let c = 0xffffffff;
    for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
})();
function rawZip(entries) {
  const locals = [],
    central = [];
  let off = 0;
  for (const [name, body] of entries) {
    const nb = Buffer.from(name, 'utf8'),
      data = Buffer.from(body, 'utf8'),
      crc = CRC(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nb.length, 28);
    ch.writeUInt32LE(off, 42);
    locals.push(lh, nb, data);
    central.push(ch, nb);
    off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(central),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
async function zipWith(entries, inner) {
  const list = entries.map((n) => [n, 'vô hại']);
  if (inner !== null) list.push([INNER, JSON.stringify(inner === undefined ? { app: 'x', v: 2 } : inner)]);
  return rawZip(list);
}
// Chặn mọi đường ghi tệp/thư mục trong lúc ứng dụng đọc ZIP: nếu có mã ghi theo tên mục thì test hỏng.
function blockWrites(fn) {
  const names = ['writeFileSync', 'writeFile', 'appendFileSync', 'mkdirSync', 'mkdir', 'createWriteStream', 'renameSync', 'copyFileSync'];
  const orig = {};
  let hits = 0;
  for (const n of names) {
    orig[n] = fs[n];
    fs[n] = () => {
      hits++;
      throw new Error('GHI ĐĨA bị chặn: ' + n);
    };
  }
  const done = () => names.forEach((n) => (fs[n] = orig[n]));
  return Promise.resolve()
    .then(fn)
    .then(
      (r) => (done(), { r, hits }),
      (e) => (done(), { e, hits })
    );
}

test('ZIP có tên mục nguy hiểm: ứng dụng chỉ đọc đúng mục dữ liệu theo tên, không ghi gì ra đĩa', async () => {
  // Other test workers write to the shared temp directory. Only count writes attempted by this reader.
  for (const bad of HOSTILE) {
    const buf = await zipWith([bad], { app: 'x', v: 2, marker: 'ok' });
    const { r, e, hits } = await blockWrites(() => HAK.Backup.readJson(fileOf(buf)));
    assert.equal(hits, 0, 'không có lệnh ghi đĩa: ' + JSON.stringify(bad).slice(0, 60));
    assert.ok(!e, 'đọc được mục hợp lệ dù có mục lạ: ' + (e && e.message));
    assert.equal(r.marker, 'ok');
  }
});

test('ZIP: mục dữ liệu đặt dưới đường dẫn lạ không được nhận nhầm; "../" bị JSZip làm sạch trước khi ứng dụng thấy; thiếu mục dữ liệu → từ chối tiếng Việt', async () => {
  const payload = '{"app":"x","v":2}';
  const strange = rawZip([
    ['/x/' + INNER, payload],
    ['..\\' + INNER, payload],
    ['C:\\' + INNER, payload],
    ['\\\\srv\\s\\' + INNER, payload],
  ]);
  await assert.rejects(() => HAK.Backup.readJson(fileOf(strange)), /không có dữ liệu sao lưu/);
  // "../" thô: JSZip ≥ 3.8 làm sạch tên khi đọc → không còn thành phần ".." nào đi vào mã ứng dụng
  const traversal = rawZip([
    ['../' + INNER, payload],
    ['a/../../' + INNER, payload],
  ]);
  const loaded = await JSZip.loadAsync(traversal);
  for (const n of Object.keys(loaded.files)) assert.ok(U.isSafeZipEntryName(n), 'tên sau khi đọc an toàn: ' + n);
  assert.equal((await HAK.Backup.readJson(fileOf(traversal))).v, 2);
  // bộ lọc tên an toàn của ứng dụng
  for (const bad of ['../x', 'a/../b', '/abs', 'C:x', 'a\\b', 'a\u0000b', '', 'x'.repeat(256)])
    assert.equal(U.isSafeZipEntryName(bad), false, JSON.stringify(bad));
  for (const good of ['a.json', 'thư-mục/tệp-ệ.json', 'a/b/c.json']) assert.equal(U.isSafeZipEntryName(good), true, good);
});

test('ZIP hỏng, cắt cụt hoặc không phải ZIP: từ chối bằng tiếng Việt, không tạo trạng thái thành công giả', async () => {
  const good = await zipWith(['a.txt'], { app: 'x', v: 2 });
  for (const bad of [good.subarray(0, good.length - 7), good.subarray(0, 30), Buffer.concat([Buffer.from('PK'), Buffer.alloc(64, 7)])]) {
    const { e, hits } = await blockWrites(() => HAK.Backup.readJson(fileOf(Buffer.from(bad))));
    assert.ok(e && /hỏng|không đọc được/.test(e.message), 'báo lỗi tiếng Việt: ' + (e && e.message));
    assert.equal(hits, 0);
  }
  // sau lỗi, ứng dụng vẫn đọc được tệp tốt (không kẹt trạng thái)
  assert.equal((await HAK.Backup.readJson(fileOf(good))).v, 2);
});

test('ZIP kích thước bất thường / quá nhiều mục: checkZipLimits từ chối đúng lý do; nén cao không vượt giới hạn mềm vẫn đọc được', async () => {
  const z = new JSZip();
  z.file('big.bin', Buffer.alloc(6 * 1024 * 1024, 0), { compression: 'DEFLATE' });
  const loaded = await JSZip.loadAsync(await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  assert.throws(() => U.checkZipLimits(loaded, { maxFile: 1024 * 1024 }), /quá lớn/);
  assert.throws(() => U.checkZipLimits(loaded, { maxFile: 10 * 1024 * 1024, maxTotal: 2 * 1024 * 1024 }), /vượt giới hạn/);
  assert.ok(U.checkZipLimits(loaded, { maxFile: 10 * 1024 * 1024, maxTotal: 10 * 1024 * 1024 }) >= 6 * 1024 * 1024);
});

test('ZIP trùng tên mục: chỉ một mục tồn tại, không có bản ghi đè ngầm ngoài mục dữ liệu', async () => {
  const z = new JSZip();
  z.file(INNER, JSON.stringify({ app: 'x', v: 2, which: 'first' }));
  z.file(INNER, JSON.stringify({ app: 'x', v: 2, which: 'second' }));
  const buf = await z.generateAsync({ type: 'nodebuffer' });
  const loaded = await JSZip.loadAsync(buf);
  assert.equal(Object.keys(loaded.files).filter((n) => n === INNER).length, 1);
  const r = await HAK.Backup.readJson(fileOf(buf));
  assert.ok(r.which === 'first' || r.which === 'second');
});

test('Quét tĩnh: không có gói/mã giải nén ZIP ra đĩa (unzipper, adm-zip, extract-zip, tar, ExtractToDirectory); mọi mục ZIP trong mã đọc theo bộ nhớ', () => {
  const root = path.join(__dirname, '..');
  const lock = fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8');
  for (const pkg of ['unzipper', 'adm-zip', 'extract-zip', 'decompress', 'tar', 'archiver', 'glob', 'rimraf', 'exceljs'])
    assert.ok(!lock.includes('"node_modules/' + pkg + '"'), 'phụ thuộc npm không có ' + pkg);
  const hits = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      if (f.name === 'node_modules' || f.name === '.git' || f.name === 'libs' || f.name === 'vendor') continue;
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (/\.(js|cjs|mjs|cs|ps1|sh|yml)$/.test(f.name) && !/zip-hostile\.test\.cjs$/.test(f.name)) {
        const t = fs.readFileSync(p, 'utf8');
        if (/ExtractToDirectory|extractAllTo|require\(['"](unzipper|adm-zip|extract-zip|tar|decompress)['"]\)|Expand-Archive/.test(t))
          hits.push(path.relative(root, p));
      }
    }
  };
  for (const d of ['app/js', 'tools', 'installer', 'tests', '.github']) if (fs.existsSync(path.join(root, d))) walk(path.join(root, d));
  assert.deepEqual(hits, [], 'không có mã giải nén ZIP ra đĩa: ' + hits.join(', '));
});

test('Thư viện nhúng (không thuộc npm audit): ghim phiên bản đã rà soát', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '../app/libs', f), 'utf8');
  assert.match(read('jszip.min.js').slice(0, 300), /JSZip v3\.10\.2/); // đã vá CVE-2021-23413, CVE-2022-48285 (≥ 3.8.0)
  assert.match(read('xlsx.full.min.js'), /version="0\.20\.3"/); // đã vá CVE-2023-30533 (≥ 0.19.3) và CVE-2024-22363 (≥ 0.20.2)
  assert.match(read('exceljs.min.js').slice(0, 60), /ExcelJS 19-10-2023/); // bản dựng trình duyệt của exceljs 4.4.0, không chứa unzipper/archiver/glob
  const ex = read('exceljs.min.js');
  for (const bad of ['unzipper', 'archiver-utils', 'rimraf', 'glob@']) assert.ok(!ex.includes(bad), 'bản dựng ExcelJS không chứa ' + bad);
  // Ghim mã băm: đổi bất kỳ thư viện nhúng nào làm test đỏ → buộc rà soát lại lỗ hổng trước khi chấp nhận.
  const sha = (f) =>
    require('node:crypto')
      .createHash('sha256')
      .update(fs.readFileSync(path.join(__dirname, '../app/libs', f)))
      .digest('hex');
  assert.equal(sha('jszip.min.js'), '7f839b2d4688b845c105ebf5d2f9803075f91ea0fe72bdaac176c3a04dd3d2c1');
  assert.equal(sha('pizzip.min.js'), '5a49e8df753c9f6d59d0a46839d086e6ab8b386a4c423ee4a7cbc8e7cbee02e3');
  assert.equal(sha('xlsx.full.min.js'), 'cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41');
  assert.equal(sha('exceljs.min.js'), '7e49da68588e250dbb8bba190d2caa8ab3787cc0284bda1d8b2f805c4df742c9');
  // Các thư viện nhúng còn lại (ghim 27/12/2026 theo bản đang phát hành 2.28.5): đổi tệp thì phải rà lỗ hổng rồi mới cập nhật mã băm.
  assert.match(read('jspdf.umd.min.js').slice(0, 200), /Version 4\.2\.1/);
  assert.match(read('bootstrap.bundle.min.js').slice(0, 120), /v5\.3\.8/);
  assert.equal(sha('jspdf.umd.min.js'), 'e6551fcdc32f09d6853b2c5126d18d01d9447e0da618a41a11ebeee0f6c20d54');
  assert.equal(sha('docxtemplater.min.js'), '402d3cd3bd1684262a5e94b8fd8179a2c5446631741b890636f095c7b66a0e17');
  assert.equal(sha('docx-preview.min.js'), '051ef503f2677d53159a388b7384e950eda41ea4e47a103e5e36f124d7faea40');
  assert.equal(sha('bootstrap.bundle.min.js'), 'e4fd49181388c48ec5040bd3fe66f57c29c8e67fcd8502b3354b96ec7ab47cc7');
  assert.equal(sha('bootstrap.min.css'), '8f8173cb2d8f867274aeb0cb15328e60f490c7f272351e51a55f1dabb486e4ff');
  assert.equal(sha('FileSaver.min.js'), 'c68874cbaa2fd1650b7d770b328680ea765fb3376023cc3608427fde4f0d0481');
});
