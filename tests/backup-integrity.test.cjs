/* L-02 / U-01: kiểm tra toàn vẹn bản sao lưu (.zip CRC32 + manifest SHA-256) và tương thích ngược bản cũ không manifest. */
const { test } = require('node:test'),
  assert = require('node:assert/strict');

function boot() {
  const store = new Map();
  global.window = global;
  if (!global.crypto || !global.crypto.subtle) global.crypto = require('node:crypto').webcrypto; // Node 18 chưa có crypto toàn cục
  global.HAK = {};
  global.JSZip = require('../app/libs/jszip.min.js');
  HAK.Store = {
    get: (k, d) => (store.has(k) ? JSON.parse(store.get(k)) : d),
    set: (k, v) => {
      store.set(k, JSON.stringify(v));
      return true;
    },
    remove: (k) => store.delete(k),
    keys: () => Array.from(store.keys()),
  };
  HAK.Archive = { importItems: async () => ({ added: 0, updated: 0, skipped: 0 }), collectItems: async () => [] };
  HAK.DB = { put: async () => {}, getAll: async () => [] };
  HAK.UI = { toast() {} };
  global.location = { hash: '' };
  global.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {} };
  delete require.cache[require.resolve('../app/js/backup-pack.js')];
  delete require.cache[require.resolve('../app/js/backup.js')];
  require('../app/js/backup-pack.js');
  require('../app/js/backup.js');
  return { store };
}

function bufFile(buf, name) {
  return {
    name: name || 'backup.zip',
    size: buf.length,
    slice: (a, b) => ({
      arrayBuffer: async () => {
        const sub = buf.subarray(a, b);
        return sub.buffer.slice(sub.byteOffset, sub.byteOffset + sub.length);
      },
    }),
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length),
    text: async () => buf.toString('utf8'),
  };
}

test('L-02: .zip lật bit trong luồng nén bị từ chối bằng tiếng Việt, không ghi dữ liệu', async () => {
  boot();
  HAK.Store.set('hak.config.v1', { marker: 'original' });

  const zip = new global.JSZip();
  const payload = JSON.stringify({
    app: 'hak-bienban-backup',
    v: 1,
    keys: { 'hak.config.v1': { marker: 'corrupted' } },
    archive: [],
    batches: [],
    issued: [],
  });
  zip.file('HAK_SaoLuuToanBo.json', payload);
  const raw = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });

  // Lật 1 bit ở vùng dữ liệu nén (giữa file, trước central directory)
  const flipped = Buffer.from(raw);
  const pos = Math.floor(flipped.length / 2);
  flipped[pos] ^= 0x01;

  await assert.rejects(
    () => HAK.Backup.restoreFile(bufFile(flipped, 'corrupt.zip'), { keepAuth: false, mode: 'replace' }),
    (err) => {
      assert.match(err.message, /hỏng|CRC32|không đọc được/i, 'lỗi phải là tiếng Việt, nhận được: ' + err.message);
      assert.doesNotMatch(err.message, /Bug\s*:|uncompressed data size mismatch/i);
      return true;
    }
  );
  assert.deepEqual(HAK.Store.get('hak.config.v1'), { marker: 'original' });
});

test('L-02 / U-01: buildFull tạo manifest SHA-256; sửa nội dung sau đóng gói bị từ chối', async () => {
  boot();
  HAK.Store.set('hak.config.v1', { marker: 'original' });

  const built = await HAK.Backup.buildFull();
  const obj = JSON.parse(built.parts.join(''));
  assert.ok(obj.manifest && obj.manifest.sha256, 'buildFull phải tạo manifest.sha256');
  assert.equal(obj.manifest.counts.keys, 1);

  // Giả lập sửa dữ liệu trong JSON mà không cập nhật manifest
  obj.keys['hak.config.v1'].marker = 'tampered';
  const tamperedBuf = Buffer.from(JSON.stringify(obj), 'utf8');
  await assert.rejects(
    () => HAK.Backup.restoreFile(bufFile(tamperedBuf, 'tampered.json'), { keepAuth: false, mode: 'replace' }),
    (err) => /hỏng|toàn vẹn|kiểm tra/i.test(err.message)
  );
  assert.deepEqual(HAK.Store.get('hak.config.v1'), { marker: 'original' });
});

test('L-02: bản sao lưu cũ không có manifest vẫn khôi phục được (coi là chưa kiểm)', async () => {
  boot();
  HAK.Store.set('hak.config.v1', { marker: 'old' });
  const legacy = Buffer.from(
    JSON.stringify({
      app: 'hak-bienban-backup',
      v: 1,
      keys: { 'hak.config.v1': { marker: 'restored-legacy' } },
      archive: [],
    }),
    'utf8'
  );
  const info = await HAK.Backup.inspect(bufFile(legacy, 'legacy.json'));
  assert.equal(info.manifest, 'unverified');
  await HAK.Backup.restoreFile(bufFile(legacy, 'legacy.json'), { keepAuth: false, mode: 'replace' });
  assert.deepEqual(HAK.Store.get('hak.config.v1'), { marker: 'restored-legacy' });
});

test('manifest rỗng hoặc thiếu hash không được báo verified và không ghi dữ liệu', async () => {
  boot();
  HAK.Store.set('hak.config.v1', { marker: 'original' });
  const built = await HAK.Backup.buildFull();
  for (const kind of ['empty', 'missing', 'count']) {
    const j = JSON.parse(built.parts.join(''));
    if (kind === 'empty') j.manifest = {};
    if (kind === 'missing') delete j.manifest.sha256.archive;
    if (kind === 'count') delete j.manifest.counts.keys;
    await assert.rejects(() => HAK.Backup.restoreFile(bufFile(Buffer.from(JSON.stringify(j)), 'bad.json')), /hỏng/i);
    assert.deepEqual(HAK.Store.get('hak.config.v1'), { marker: 'original' });
  }
});

test('Manifest V2 giữ đúng phạm vi tháng và từ chối mất manifest hoặc sai metadata trước khi ghi', async () => {
  boot();
  HAK.VERSION = '2.27.1';
  HAK.Store.set('hak.config.v1', { marker: 'Đại Hiệp' });
  HAK.BackupMonth = { select: async (data, month) => ({ ...data, scope: { kind: 'month', month } }) };
  const built = await HAK.Backup.buildMonth('2026-12');
  const fileOf = (data) => bufFile(Buffer.from(JSON.stringify(data)), 'backup.json');
  const source = JSON.parse(built.parts.join(''));
  assert.equal(source.v, 2);
  assert.equal(source.manifest.header.productId, 'com.hakgroup.xuathang');
  assert.equal(source.manifest.header.appVersion, HAK.VERSION);
  assert.equal(source.manifest.sizes.keys, Buffer.byteLength(JSON.stringify(source.keys)));
  assert.equal((await HAK.Backup.inspect(fileOf(source))).manifest, 'verified');
  for (const alter of [
    (data) => delete data.manifest,
    (data) => delete data.scope,
    (data) => (data.scope.month = '2026-11'),
    (data) => (data.manifest.header.productId = 'other.product'),
    (data) => data.manifest.header.owners.push({ companyId: 'other', tax: '4000858740' }),
    (data) => data.manifest.sizes.keys++,
  ]) {
    const bad = JSON.parse(built.parts.join(''));
    alter(bad);
    await assert.rejects(() => HAK.Backup.restoreFile(fileOf(bad), { mode: 'merge' }), /hỏng/i);
    assert.deepEqual(HAK.Store.get('hak.config.v1'), { marker: 'Đại Hiệp' });
    assert.equal(HAK.Store.keys().length, 1);
  }
  const { counts, sha256 } = source.manifest;
  source.v = 1;
  source.manifest = { v: 1, counts, sha256 };
  assert.equal((await HAK.Backup.inspect(fileOf(source))).manifest, 'verified');
});

test('restore kiểm tra lại manifest sau preview, trước khi ghi', async () => {
  boot();
  HAK.Store.set('hak.config.v1', { marker: 'original' });
  const built = await HAK.Backup.buildFull();
  const file = bufFile(Buffer.from(built.parts.join('')), 'backup.json');
  const parsed = await HAK.Backup.inspect(file);
  parsed.j.keys['hak.config.v1'].marker = 'tampered';
  await assert.rejects(() => HAK.Backup.restoreFile(file, { parsed, mode: 'replace' }), /hỏng/i);
  assert.deepEqual(HAK.Store.get('hak.config.v1'), { marker: 'original' });
});

test('đổi công ty khi đang đọc bản sao lưu thì dừng trước khi chụp và ghi dữ liệu', async () => {
  boot();
  HAK.Store.set('hak.config.v1', { marker: 'original' });
  let company = 'a';
  HAK.Auth = { company: () => company, current: () => ({ id: 'tester' }), requireStepUp: async () => true };
  const payload = JSON.stringify({
    app: 'hak-bienban-backup',
    v: 1,
    keys: { 'hak.config.v1': { marker: 'restored' } },
    archive: [],
  });
  const file = bufFile(Buffer.from(payload), 'backup.json');
  file.text = async () => {
    company = 'b';
    return payload;
  };
  await assert.rejects(() => HAK.Backup.restoreFile(file, { mode: 'replace' }), /đã thay đổi/);
  assert.deepEqual(HAK.Store.get('hak.config.v1'), { marker: 'original' });
  assert.equal(HAK.Store.keys().length, 1);
});

test('giấy phép hết hạn sau khi đọc bản sao lưu thì không bắt đầu khôi phục', async () => {
  boot();
  HAK.Store.set('hak.config.v1', { marker: 'original' });
  let expired = false;
  HAK.LicenseGate = {
    assertWritable: () => {
      if (expired) throw Error('Giấy phép đã hết hạn');
    },
  };
  const payload = JSON.stringify({
    app: 'hak-bienban-backup',
    v: 1,
    keys: { 'hak.config.v1': { marker: 'restored' } },
    archive: [],
  });
  const file = bufFile(Buffer.from(payload), 'backup.json');
  file.text = async () => {
    expired = true;
    return payload;
  };
  await assert.rejects(() => HAK.Backup.restoreFile(file, { mode: 'replace' }), /hết hạn/);
  assert.deepEqual(HAK.Store.get('hak.config.v1'), { marker: 'original' });
  assert.equal(HAK.Store.keys().length, 1);
});
