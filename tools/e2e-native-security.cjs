// Bảo mật lớp dữ liệu native (HAKDocs.exe thật + kho DPAPI giả, dữ liệu giả): H1 bảng con hồ sơ không bị đọc/ghi/xóa chéo công ty,
// H2 khóa kv không bị qua mặt bằng row.key ≠ key hoặc xóa theo where, H3 không lộ băm mật khẩu cho phiên không phải quản trị.
// Mỗi ca có cặp hợp lệ (phải được) và không hợp lệ (phải bị 403, dữ liệu không đổi).
//   node tools/e2e-native-security.cjs   (HAK_DB_EXTERNAL_TOKEN, HAKDocs.exe đã dựng kho giả bằng --provision-native-fixture)
const assert = require('node:assert/strict');
const fx = require('./native-fixture.cjs');

const base = process.env.HAK_DB_URL || 'http://127.0.0.1:' + Number(process.env.HAK_DB_PORT || 31879);
const token = process.env.HAK_DB_EXTERNAL_TOKEN;
assert.ok(token, 'Cần HAKDocs.exe thật (HAK_DB_EXTERNAL_TOKEN).');

async function http(pathname, body, session, startupToken = token) {
  const headers = { 'X-HAK-Client': 'documents-v1', 'X-HAK-Token': startupToken, 'Content-Type': 'application/json' };
  if (session) headers['X-HAK-Session'] = session;
  const r = await fetch(base + pathname, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (e) {
    /* không phải JSON */
  }
  return { status: r.status, json, text };
}
const ok = async (name, promise, status) => {
  const r = await promise;
  assert.equal(r.status, status, name + ': cần ' + status + ' nhưng nhận ' + r.status + ' ' + r.text);
  console.log('ĐẠT: ' + name + ' (' + status + ')');
  return r;
};
const login = async (u, company) =>
  (await ok(u + ' đăng nhập', http('/db/native/login', { username: u, password: fx.PASSWORD, ...(company ? { company } : {}) }), 200)).json
    .session;
const tx = (ops, s) => http('/db/tx', { ops }, s);
const rec = (id, cid) => ({ op: 'put', table: 'archive_records', row: { id, company_id: cid, meta: '{}' } });
const dat = (id, payload) => ({ op: 'put', table: 'archive_data', row: { record_id: id, payload } });
const kvput = (key, val) => ({ op: 'put', table: 'kv', row: { key, val: JSON.stringify(val), updated_at: Date.now() } });
const rows = async (table, where, s, cols) =>
  (await ok('đọc ' + table, http('/db/query', { table, ...(where ? { where } : {}), ...(cols ? { cols } : {}) }, s), 200)).json.rows;

async function main() {
  const previousToken = process.env.HAK_DB_PREVIOUS_TOKEN;
  if (previousToken) {
    assert.ok(/^[a-f0-9]{32}$/.test(previousToken), 'Có token của HAKDocs trước khi khởi động lại');
    assert.ok(token !== previousToken, 'Khởi động lại phải cấp token mới');
    const previous = await ok('Từ chối token của lần khởi động trước', http('/db/status', undefined, undefined, previousToken), 403);
    assert.equal(previous.json.error.code, 'token');
    await ok('Token của phiên khởi động hiện tại hợp lệ', http('/db/status'), 200);
  }
  const adminHak = await login('qa_admin', 'hak');
  const adminDh = await login('qa_admin', 'dh');
  await ok('Dữ liệu hak', tx([rec('sec-hak', 'hak'), dat('sec-hak', 'gz:HAK')], adminHak), 200);
  await ok('Dữ liệu dh', tx([rec('sec-dh', 'dh'), dat('sec-dh', 'gz:DH')], adminDh), 200);
  await ok('Khóa kv mẫu', tx([kvput('hak.zzz.sec', { v: 1 })], adminHak), 200);
  const authRow = async (s) => (await rows('kv', { key: 'hak.auth.v1' }, s))[0];
  const adminAuth = await authRow(adminHak);
  assert.ok(
    adminAuth && JSON.parse(adminAuth.val).users.some((u) => u.hash),
    'Quản trị đọc được bản ghi tài khoản đầy đủ (cần cho quản lý người dùng)'
  );
  const kvCount = async () => (await rows('kv', undefined, adminHak, ['key'])).length;
  const before = {
    kv: await kvCount(),
    data: (await rows('archive_data', undefined, adminHak, ['record_id'])).map((r) => r.record_id).sort(),
  };
  assert.deepEqual(before.data, ['sec-dh', 'sec-hak'], 'Quản trị (hak, dh) thấy cả hai hồ sơ');

  // ===== H1: người chỉ có công ty dh (qa_entry) =====
  const entry = await login('qa_entry');
  assert.deepEqual(
    (await rows('archive_data', undefined, entry, ['record_id'])).map((r) => r.record_id),
    ['sec-dh'],
    'H1: đọc archive_data chỉ thấy công ty dh'
  );
  assert.equal((await rows('archive_data', { record_id: 'sec-hak' }, entry)).length, 0, 'H1: không đọc được hồ sơ hak theo khóa');
  assert.equal((await rows('archive_tickets', undefined, entry, ['record_id'])).filter((r) => r.record_id === 'sec-hak').length, 0);
  await ok('H1: xóa dữ liệu hồ sơ hak theo khóa', tx([{ op: 'del', table: 'archive_data', key: 'sec-hak' }], entry), 403);
  await ok(
    'H1: xóa theo where trải qua hai công ty',
    tx([{ op: 'del', table: 'archive_data', where: { record_id: { gt: '' } } }], entry),
    403
  );
  await ok('H1: ghi đè dữ liệu hồ sơ hak', tx([dat('sec-hak', 'gz:TAMPER')], entry), 403);
  await ok('H1: xóa toàn bảng archive_data', tx([{ op: 'clear', table: 'archive_data', confirm: true }], entry), 403);
  await ok('H1 hợp lệ: ghi hồ sơ của công ty mình', tx([rec('sec-dh2', 'dh'), dat('sec-dh2', 'gz:DH2')], entry), 200);
  await ok('H1 hợp lệ: sửa dữ liệu hồ sơ của công ty mình', tx([dat('sec-dh2', 'gz:DH2b')], entry), 200);
  const after = await rows('archive_data', undefined, adminHak, ['record_id', 'payload']);
  assert.equal(after.find((r) => r.record_id === 'sec-hak').payload, 'gz:HAK', 'H1: dữ liệu hak không đổi sau các thao tác bị từ chối');
  assert.deepEqual(after.map((r) => r.record_id).sort(), ['sec-dh', 'sec-dh2', 'sec-hak']);

  // ===== H2: khóa kv =====
  const viewer = await login('qa_viewer');
  await ok(
    'H2: row.key khác key (xóa tài khoản qua tùy chọn giao diện)',
    tx([{ op: 'del', table: 'kv', row: { key: 'hak.theme' }, key: 'hak.auth.v1' }], viewer),
    403
  );
  await ok('H2: người nhập liệu xóa kv theo where', tx([{ op: 'del', table: 'kv', where: { key: { gt: '' } } }], entry), 403);
  await ok('H2: người nhập liệu xóa kv bằng khóa tài khoản', tx([{ op: 'del', table: 'kv', key: 'hak.auth.v1' }], entry), 403);
  const boot = (await ok('Phiên chưa đăng nhập', http('/db/session', {}), 200)).json;
  assert.equal(boot.bootstrap, true, 'Bản cài đã ghi danh native nên phiên mở đầu là bootstrap');
  await ok(
    'H2: bootstrap row.key ≠ key',
    tx([{ op: 'del', table: 'kv', row: { key: 'hak.theme' }, key: 'hak.auth.v1' }], boot.session),
    403
  );
  await ok('H2: bootstrap xóa theo where', tx([{ op: 'del', table: 'kv', where: { key: { gt: '' } } }], boot.session), 403);
  await ok('H2 hợp lệ: bootstrap ghi khóa giao diện cho phép', tx([kvput('hak.theme', 'dark')], boot.session), 200);
  await ok('H2 hợp lệ: người xem ghi tùy chọn cá nhân', tx([kvput('hak.theme', 'light')], viewer), 200);
  await ok('H2 hợp lệ: người nhập liệu ghi khóa nghiệp vụ', tx([kvput('hak.zzz.sec2', { v: 2 })], entry), 200);
  assert.ok(await authRow(adminHak), 'H2: bản ghi tài khoản vẫn còn');
  assert.equal(await kvCount(), before.kv + 2, 'H2: chỉ hai khóa hợp lệ mới được thêm (hak.theme, hak.zzz.sec2), không khóa nào bị xóa');

  // ===== H3: không lộ băm mật khẩu =====
  const real = JSON.parse(adminAuth.val)
    .users.flatMap((u) => [u.hash, u.salt])
    .filter(Boolean);
  assert.ok(real.length >= 8, 'Có băm và muối thật để đối chiếu');
  const secretFields = (val) => real.some((x) => val.includes(x)) || /"(alg|kdf|iter|rec)"/.test(val);
  for (const [name, s] of [
    ['người xem', viewer],
    ['người nhập liệu', entry],
    ['phiên chưa đăng nhập', boot.session],
  ]) {
    const r = await authRow(s);
    assert.ok(r, 'H3: ' + name + ' vẫn thấy bản ghi tài khoản (để hiển thị)');
    assert.ok(!secretFields(r.val), 'H3: ' + name + ' không được thấy băm/muối/mã khôi phục');
    assert.ok(
      JSON.parse(r.val).users.every((u) => u.username),
      'H3: ' + name + ' vẫn thấy tên đăng nhập (dữ liệu không nhạy cảm)'
    );
    const all = await rows('kv', undefined, s);
    assert.ok(!all.some((x) => x.key === 'hak.auth.v1' && secretFields(x.val)), 'H3: đọc cả bảng kv cũng không lộ');
  }
  assert.ok(secretFields((await authRow(adminHak)).val), 'H3 hợp lệ: quản trị vẫn đọc đủ để quản lý người dùng');
  // ===== M1: quản trị phụ không chiếm được quản trị chính qua đồng bộ =====
  const original = adminAuth.val;
  const forged = JSON.parse(original);
  const primary = forged.users.find((u) => u.username === 'qa_install');
  Object.assign(primary, fx.p2Record('attacker-secret-1', 'attacker-salt'));
  // L6: quản trị phụ bị chặn ngay tại kv; bản ghi gốc không đổi
  await ok('L6: quản trị phụ ghi băm mới cho quản trị chính bị từ chối', tx([kvput('hak.auth.v1', forged)], adminHak), 403);
  const swapped = JSON.parse(original);
  swapped.profileId = swapped.users.find((u) => u.username === 'qa_admin').id;
  await ok('L6: quản trị phụ tự nhận làm quản trị chính (profileId)', tx([kvput('hak.auth.v1', swapped)], adminHak), 403);
  const dropped = JSON.parse(original);
  dropped.users = dropped.users.filter((u) => u.username !== 'qa_install');
  await ok('L6: quản trị phụ bỏ hồ sơ quản trị chính', tx([kvput('hak.auth.v1', dropped)], adminHak), 403);
  await ok('L6: quản trị phụ ghi hồ sơ không phải JSON', tx([kvput('hak.auth.v1', 'x')], adminHak), 403);
  await ok('L6: quản trị phụ xóa hồ sơ tài khoản', tx([{ op: 'del', table: 'kv', key: 'hak.auth.v1' }], adminHak), 403);
  await ok('L6: quản trị phụ xóa kv theo điều kiện', tx([{ op: 'del', table: 'kv', where: { key: 'hak.auth.v1' } }], adminHak), 403);
  await ok('L6: quản trị phụ xóa toàn bộ kv', tx([{ op: 'clear', table: 'kv', confirm: true }], adminHak), 403);
  assert.equal((await authRow(adminHak)).val, original, 'L6: bản ghi tài khoản không đổi sau các thao tác bị từ chối');
  const addUser = JSON.parse(original);
  addUser.users.push({ ...JSON.parse(JSON.stringify(addUser.users[1])), id: 'fx-l6-extra', username: 'qa_extra', stamp: 'stamp-extra' });
  await ok('L6 (hợp lệ): quản trị phụ thêm tài khoản, giữ nguyên quản trị chính', tx([kvput('hak.auth.v1', addUser)], adminHak), 200);
  await ok(
    'M1: ghi lại bản ghi gốc',
    tx([{ op: 'put', table: 'kv', row: { key: 'hak.auth.v1', val: original, updated_at: Date.now() } }], adminHak),
    200
  );
  await ok(
    'M1: mật khẩu cũ của quản trị chính vẫn dùng được',
    http('/db/native/login', { username: 'qa_install', password: fx.PASSWORD }),
    200
  );
  await ok(
    'M1: mật khẩu kẻ tấn công không dùng được',
    http('/db/native/login', { username: 'qa_install', password: 'attacker-secret-1' }),
    401
  );
  // L10: nhiều ghi đồng thời cùng một khóa với ifRev:null — đúng một ghi thành công, các ghi khác 409; giá trị cuối là của người thắng.
  const raceKey = 'hak.zzz.race.' + Date.now();
  const racers = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      tx([{ op: 'put', table: 'kv', ifRev: null, row: { key: raceKey, val: JSON.stringify({ w: i }), updated_at: Date.now() } }], adminHak)
    )
  );
  const wins = racers.map((r, i) => (r.status === 200 ? i : -1)).filter((i) => i >= 0);
  assert.equal(wins.length, 1, 'L10: đúng một ghi đồng thời thành công, thực tế ' + racers.map((r) => r.status).join(','));
  assert.ok(
    racers.filter((r) => r.status !== 200).every((r) => r.status === 409),
    'L10: các ghi còn lại bị 409'
  );
  assert.deepEqual(JSON.parse((await rows('kv', { key: raceKey }, adminHak))[0].val), { w: wins[0] }, 'L10: giá trị cuối là của ghi thắng');
  console.log('ĐẠT: L10 ghi đồng thời cùng khóa: một thắng, 11 xung đột');
  await ok('L10: dọn khóa thử', tx([{ op: 'del', table: 'kv', key: raceKey }], adminHak), 200);
  // ===== M2: đổi nguồn dữ liệu và khóa cấu hình =====
  const install = await login('qa_install');
  const anonymousStatus = (await ok('P0: thông tin SQLite trước đăng nhập', http('/db/status'), 200)).json;
  assert.deepEqual(Object.keys(anonymousStatus).sort(), ['active', 'app', 'backend', 'schema']);
  const adminStatus = (await ok('P0: thông tin SQLite của quản trị bản cài', http('/db/status', undefined, install), 200)).json;
  assert.ok(adminStatus.file && adminStatus.dataDir && adminStatus.counts);
  await ok('P0: danh sách tải yêu cầu đăng nhập', http('/download-files', { action: 'list' }), 401);
  await ok('P0: danh sách tải hoạt động với phiên đã đăng nhập', http('/download-files', { action: 'list' }, entry), 200);
  for (const [route, body] of [
    ['/downloads', { action: 'create', name: 'hak-qa-denied' }],
    ['/ocr', { base64: '' }],
  ]) {
    const denied = await ok('P0: vai trò xem bị chặn ở ' + route, http(route, body, viewer), 403);
    assert.equal(denied.json.error.code, 'scope');
  }
  const fs = require('node:fs');
  const path = require('node:path');
  const { createHash } = require('node:crypto');
  const temp = fs.mkdtempSync(path.join(adminStatus.dataDir, 'scope-qa-'));
  const document = path.join(temp, 'fixture.txt');
  const junction = path.join(temp, 'junction');
  const fileScope = createHash('sha256')
    .update(JSON.stringify(['fx-qa_admin', 'dh']))
    .digest('hex');
  const history = path.join(adminStatus.dataDir, 'download-history-' + fileScope + '.json');
  try {
    fs.writeFileSync(document, 'Dữ liệu thử');
    fs.symlinkSync(temp, junction, 'junction');
    const linkDocument = path.join(junction, 'fixture.txt');
    fs.writeFileSync(history, JSON.stringify([document, linkDocument, '\\\\localhost\\qa-share\\fixture.txt']));
    const own = await ok(
      'P0: danh sách tải chỉ theo tài khoản và công ty đang làm',
      http('/download-files', { action: 'list' }, adminDh),
      200
    );
    assert.ok(own.json.items.some((item) => item.path === document && item.exists));
    for (const session of [adminHak, entry]) {
      const other = await ok('P0: phiên khác không thấy tệp thử', http('/download-files', { action: 'list' }, session), 200);
      assert.ok(!other.json.items.some((item) => item.path === document));
      await ok('P0: phiên khác không xác minh tệp thử', http('/verify-download', { path: document }, session), 400);
    }
    await ok('P0: phiên đúng xác minh được tệp', http('/verify-download', { path: document }, adminDh), 200);
    for (const blockedPath of [linkDocument, '\\\\localhost\\qa-share\\fixture.txt']) {
      await ok('P0: chặn xác minh đường dẫn chuyển hướng hoặc UNC', http('/verify-download', { path: blockedPath }, adminDh), 400);
      for (const action of ['open', 'reveal'])
        await ok('P0: chặn thao tác ' + action, http('/download-files', { action, path: blockedPath }, adminDh), 400);
    }
  } finally {
    fs.rmSync(history, { force: true });
    fs.rmSync(temp, { force: true, recursive: true });
  }
  const restrictedKeys = ['hak.gsync.v2', 'hak.tpl.guikho', 'hak.yearbook.v1', 'hak.autobk', 'hak.backup.last'];
  for (const [role, session] of [
    ['entry', entry],
    ['view', viewer],
  ]) {
    for (const key of restrictedKeys.slice(0, -1))
      await ok('P0: ' + role + ' không có quyền cấu hình ' + key, tx([kvput(key, {})], session), 403);
  }
  await ok('P0: phiên khởi động không sửa mốc sao lưu', tx([kvput('hak.backup.last', 1)], boot.session), 403);
  const sheetFixture = { cos: { dh: { url: 'https://script.google.com/', token: 'placeholder-qa-only' } } };
  await ok('P0: quản trị chính lưu cấu hình tích hợp thử', tx([kvput('hak.gsync.v2', sheetFixture)], install), 200);
  assert.equal((await rows('kv', { key: 'hak.gsync.v2' }, install)).length, 1);
  for (const session of [boot.session, entry, viewer, adminHak]) {
    const result = await ok(
      'P0: cấu hình tích hợp ngoài quyền được loại trước khi đếm',
      http(
        '/db/query',
        {
          table: 'kv',
          where: { key: 'hak.gsync.v2' },
          cols: ['val'],
          count: true,
        },
        session
      ),
      200
    );
    assert.deepEqual(result.json.rows, []);
    assert.equal(result.json.total, 0);
  }
  await ok('P0: dọn cấu hình tích hợp thử', tx([{ op: 'del', table: 'kv', key: 'hak.gsync.v2' }], install), 200);
  await ok('M2: người nhập liệu không reset được', http('/db/reset', {}, entry), 403);
  await ok('M2: quản trị phụ không reset được', http('/db/reset', {}, adminHak), 403);
  await ok('M2: quản trị chính reset thiếu mật khẩu xác nhận', http('/db/reset', {}, install), 400);
  await ok('M2: quản trị chính reset sai mật khẩu xác nhận', http('/db/reset', { password: 'wrong-password-1' }, install), 401);
  await ok('M2: người nhập liệu không kích hoạt được', http('/db/activate', { expected: {}, password: fx.PASSWORD }, entry), 403);
  const act = await http('/db/activate', { expected: { kv: 1 }, password: fx.PASSWORD }, install);
  assert.ok(act.status !== 401 && act.status !== 403, 'M2: mật khẩu đúng thì qua bước xác nhận (nhận ' + act.status + ' ' + act.text + ')');
  assert.ok((await rows('archive_data', undefined, adminHak, ['record_id'])).length >= 2, 'M2: các lần từ chối không xóa dữ liệu');
  for (const key of ['hak.config.v1', 'hak.licenseX', 'hak.scope.v1']) {
    await ok('M2: người nhập liệu ghi khóa quản trị ' + key, tx([kvput(key, { x: 1 })], entry), 403);
    await ok('M2: người nhập liệu xóa khóa quản trị ' + key, tx([{ op: 'del', table: 'kv', key }], entry), 403);
  }
  await ok(
    'M2 hợp lệ: quản trị ghi cấu hình thử rồi dọn',
    tx([kvput('hak.scope.zzz', { x: 1 }), { op: 'del', table: 'kv', key: 'hak.scope.zzz' }], adminHak),
    200
  );

  // ===== Data Ownership: bảng OWNER_UNKNOWN không dùng ở thời điểm chạy bị từ chối mặc định =====
  const rv = { op: 'put', table: 'record_versions', row: { record_id: 'sec-hak', version: 1, saved_at: 1, state: '{}' } };
  await ok('Ownership: người nhập liệu ghi record_versions', tx([rv], entry), 403);
  await ok('Ownership: quản trị công ty ghi record_versions', tx([rv], adminHak), 403);
  await ok('Ownership: quản trị đọc record_versions', http('/db/query', { table: 'record_versions' }, adminHak), 403);
  await ok('Ownership: người xem đọc record_versions', http('/db/query', { table: 'record_versions' }, viewer), 403);

  // Đợt Excel / tệp PDF mới được đóng dấu công ty đang làm việc; công ty khác không thấy, không ghi đè, không xóa
  const batch = { op: 'put', table: 'batches', row: { id: 'T|own-e2e.xlsx', type: 'T', filename: 'own-e2e.xlsx', doc: '{}' } };
  const batchFile = { op: 'put', table: 'batch_files', row: { batch_id: 'T|own-e2e.xlsx', bytes: { $b64: 'AA==' }, sha256: 'h', size: 1 } };
  const att = { op: 'put', table: 'attachments', row: { id: 'own-e2e-att', size: 1, sha256: 'sx', doc: '{}' } };
  await ok('Ownership: công ty DH nhập đợt + tệp', tx([batch, batchFile, att], entry), 200);
  assert.equal((await rows('batches', { id: 'T|own-e2e.xlsx' }, entry)).length, 1);
  assert.equal((await rows('batches', { id: 'T|own-e2e.xlsx' }, viewer)).length, 0, 'tài khoản chỉ thuộc HAK không được thấy đợt của DH');
  assert.equal((await rows('batches', { id: 'T|own-e2e.xlsx' }, viewer)).length, 0);
  assert.equal((await rows('attachments', { id: 'own-e2e-att' }, viewer)).length, 0);
  assert.equal((await rows('attachments', { id: 'own-e2e-att' }, adminDh)).length, 1);
  await ok('Ownership: công ty HAK ghi đè đợt của DH bị từ chối', tx([batch], adminHak), 403);
  await ok('Ownership: công ty HAK xóa đợt của DH bị từ chối', tx([{ op: 'del', table: 'batches', key: 'T|own-e2e.xlsx' }], adminHak), 403);
  await ok('Ownership: công ty HAK ghi tệp con của đợt DH bị từ chối', tx([batchFile], adminHak), 403);
  await ok('Ownership: công ty DH sửa đợt của mình', tx([batch], adminDh), 200);
  await ok(
    'Ownership: công ty DH dọn đợt + tệp',
    tx(
      [
        { op: 'del', table: 'batch_files', key: 'T|own-e2e.xlsx' },
        { op: 'del', table: 'batches', key: 'T|own-e2e.xlsx' },
        { op: 'del', table: 'attachments', key: 'own-e2e-att' },
      ],
      adminDh
    ),
    200
  );

  await ok('Ownership: báo cáo owner thấy ràng buộc đang áp dụng', http('/db/ownership', { action: 'report' }, install), 200).then((r) =>
    assert.equal(r.json.enforced, true)
  );
  // ===== L3: Danh mục dùng chung nhưng hợp đồng / tờ khai gắn công ty bị cách ly (đọc, ghi, bảng quan hệ) =====
  const CAT = 'hak.catalog.v1';
  const cust = [
    { id: 'e2e-cuH', name: 'HAK Co', companyId: 'hak' },
    { id: 'e2e-cuD', name: 'DH Co', companyId: 'dh' },
    { id: 'e2e-cuX', name: 'Đối tác ngoài' },
  ];
  const ctr = (id, exporterId, extra) => ({ id, exporterId, buyerId: 'e2e-cuX', details: [], ...extra });
  const catIds = async (who) => {
    const r = await rows('kv', { key: CAT }, who);
    if (!r.length) return { c: [], d: [], raw: null };
    const b = JSON.parse(r[0].val);
    return { c: (b.contracts || []).map((x) => x.id).sort(), d: (b.customs || []).map((x) => x.id).sort(), raw: b };
  };
  const putCat = (who, b) => tx([kvput(CAT, b)], who);
  await ok(
    'L3: công ty HAK lưu hợp đồng của HAK',
    putCat(adminHak, { customers: cust, contracts: [ctr('e2e-ch1', 'e2e-cuH')], customs: [], note: 'e2e' }),
    200
  );
  assert.deepEqual((await catIds(entry)).c, [], 'L3: tài khoản chỉ thuộc DH không được thấy hợp đồng của HAK');
  const dhView = (await catIds(entry)).raw || { customers: cust, contracts: [], customs: [] };
  await ok(
    'L3: công ty DH lưu hợp đồng của DH',
    putCat(entry, {
      ...dhView,
      customers: cust,
      contracts: [ctr('e2e-cd1', 'e2e-cuD')],
      customs: [{ id: 'e2e-td1', contractId: 'e2e-cd1', no: 'e2e-td1' }],
    }),
    200
  );
  assert.deepEqual((await catIds(viewer)).c, ['e2e-ch1'], 'L3: tài khoản chỉ thuộc HAK chỉ thấy hợp đồng HAK');
  assert.deepEqual((await catIds(entry)).c, ['e2e-cd1']);
  assert.deepEqual((await catIds(entry)).d, ['e2e-td1']);
  assert.deepEqual((await catIds(viewer)).d, []);
  assert.deepEqual((await catIds(adminHak)).c, ['e2e-cd1', 'e2e-ch1'], 'L3: quản trị thuộc cả hai công ty đọc được cả hai');
  const raw2 = (await catIds(adminHak)).raw;
  assert.equal(raw2.note, 'e2e', 'L3: trường ngoài hợp đồng được giữ nguyên qua lần hợp nhất');
  await ok(
    'L3: DH thêm hợp đồng của HAK bị từ chối',
    putCat(entry, { customers: cust, contracts: [ctr('e2e-cd1', 'e2e-cuD'), ctr('e2e-ch2', 'e2e-cuH')], customs: [] }),
    403
  );
  await ok(
    'L3: DH sửa hợp đồng của HAK bị từ chối',
    putCat(entry, { customers: cust, contracts: [ctr('e2e-cd1', 'e2e-cuD'), ctr('e2e-ch1', 'e2e-cuH', { note: 'DH sửa' })], customs: [] }),
    403
  );
  await ok(
    'L3: DH gắn tờ khai vào hợp đồng của HAK bị từ chối',
    putCat(entry, {
      customers: cust,
      contracts: [ctr('e2e-cd1', 'e2e-cuD')],
      customs: [{ id: 'e2e-td9', contractId: 'e2e-ch1', no: 'x' }],
    }),
    403
  );
  assert.deepEqual((await catIds(adminHak)).c, ['e2e-cd1', 'e2e-ch1'], 'L3: các lần bị từ chối không làm đổi Danh mục');
  await ok('L3: người xem không ghi được Danh mục', putCat(viewer, { customers: cust, contracts: [], customs: [] }), 403);
  const crow = (id, exp) => ({ op: 'put', table: 'contracts', row: { id, exporter_id: exp, doc: '{}' } });
  await ok('L3: DH ghi bảng hợp đồng của DH', tx([crow('e2e-cd1', 'e2e-cuD')], entry), 200);
  await ok('L3: HAK ghi bảng hợp đồng của HAK', tx([crow('e2e-ch1', 'e2e-cuH')], adminHak), 200);
  await ok('L3: DH ghi đè bảng hợp đồng của HAK bị từ chối', tx([crow('e2e-ch1', 'e2e-cuH')], entry), 403);
  await ok('L3: HAK xóa dòng hợp đồng của DH bị từ chối', tx([{ op: 'del', table: 'contracts', key: 'e2e-cd1' }], adminHak), 403);
  await ok('L3: DH xóa toàn bảng hợp đồng bị từ chối', tx([{ op: 'clear', table: 'contracts', confirm: true }], entry), 403);
  assert.equal((await rows('contracts', { id: 'e2e-ch1' }, entry)).length, 0, 'L3: bảng hợp đồng của HAK không lộ cho DH');
  assert.equal((await rows('contracts', { id: 'e2e-cd1' }, viewer)).length, 0, 'L3: bảng hợp đồng của DH không lộ cho người chỉ thuộc HAK');
  assert.equal((await rows('contracts', { id: 'e2e-cd1' }, entry)).length, 1);
  // dọn: mỗi công ty gỡ phần của mình
  await ok('L3 dọn: DH xóa dòng hợp đồng', tx([{ op: 'del', table: 'contracts', key: 'e2e-cd1' }], entry), 200);
  await ok('L3 dọn: HAK xóa dòng hợp đồng', tx([{ op: 'del', table: 'contracts', key: 'e2e-ch1' }], adminHak), 200);
  await ok('L3 dọn: DH gỡ hợp đồng khỏi Danh mục', putCat(entry, { customers: cust, contracts: [], customs: [] }), 200);
  await ok('L3 dọn: HAK gỡ hợp đồng khỏi Danh mục', putCat(adminHak, { customers: cust, contracts: [], customs: [] }), 200);
  assert.deepEqual((await catIds(adminHak)).c, []);
  await ok('L3 dọn: xóa khóa Danh mục thử', tx([{ op: 'del', table: 'kv', key: CAT }], adminHak), 200);

  // Quy trình xác minh owner: chỉ tài khoản toàn quyền
  await ok('Ownership: người xem không xem được báo cáo owner', http('/db/ownership', { action: 'report' }, viewer), 403);
  await ok('Ownership: quản trị công ty không xem được báo cáo owner', http('/db/ownership', { action: 'report' }, adminHak), 403);
  await ok(
    'Ownership: người nhập liệu không gán được owner',
    http('/db/ownership', { action: 'assign', entity: 'batches', id: 'x', company: 'hak', reason: 'x' }, entry),
    403
  );
  await ok('Ownership: quản trị chính xem được báo cáo owner', http('/db/ownership', { action: 'report' }, install), 200);

  // KCS L1: đọc kv bằng cols hẹp không lộ băm mật khẩu
  for (const [who, name] of [
    [entry, 'người nhập liệu'],
    [viewer, 'người xem'],
  ]) {
    const r = await ok(
      'KCS L1: ' + name + ' đọc hak.auth.v1 với cols=[val]',
      http('/db/query', { table: 'kv', where: { key: 'hak.auth.v1' }, cols: ['val'] }, who),
      200
    );
    for (const row of r.json.rows)
      assert.ok(
        !/[0-9a-f]{64}/.test(String(row.val)) || /^0{64}$/.test((String(row.val).match(/[0-9a-f]{64}/) || [''])[0]),
        'băm mật khẩu bị lộ qua cols hẹp'
      );
  }
  // KCS L7: không ghi/sửa audit_log bằng put
  await ok(
    'KCS L7: người nhập liệu put audit_log bị từ chối',
    tx([{ op: 'put', table: 'audit_log', row: { seq: 999999, at: Date.now(), actor: 'admin', action: 'forge' } }], entry),
    403
  );

  // ===== Audit: actor và công ty lấy từ phiên native, không tin client khai =====
  const audit = (entityId, extra) => ({
    op: 'append',
    table: 'audit_log',
    row: { at: Date.now(), action: 'e2e', entity: 'sec', entity_id: entityId, ...extra },
  });
  await ok(
    'Audit: người nhập liệu khai actor và công ty giả',
    tx([audit('audit-forge-1', { actor: 'qa_install', company_id: 'dh' })], entry),
    200
  );
  await ok('Audit: không khai actor thì native tự điền', tx([audit('audit-forge-2', {})], entry), 200);
  const arows = await rows('audit_log', { entity: 'sec' }, adminHak);
  for (const id of ['audit-forge-1', 'audit-forge-2']) {
    const r = arows.find((x) => x.entity_id === id);
    assert.ok(r, 'Audit: có dòng ' + id);
    assert.equal(r.actor, 'qa_entry', 'Audit: actor lấy từ phiên native, không phải giá trị khai');
    assert.equal(r.company_id, 'dh', 'Audit: công ty lấy từ phiên native');
  }
  await ok(
    'Audit: không ghi nhật ký cho công ty ngoài phạm vi (giá trị khai bị thay bằng công ty phiên)',
    tx([audit('audit-forge-3', { company_id: 'hak' })], entry),
    200
  );
  assert.equal((await rows('audit_log', { entity_id: 'audit-forge-3' }, adminHak))[0].company_id, 'dh');
  await ok(
    'Audit: lô append của quản trị lưu danh tính và công ty đang làm việc',
    tx([audit('audit-batch-actor', { actor: null }), audit('audit-batch-company', { actor: 'qa_entry', company_id: 'hak' })], adminDh),
    200
  );
  for (const entityId of ['audit-batch-actor', 'audit-batch-company']) {
    const [row] = await rows('audit_log', { entity_id: entityId }, adminDh);
    assert.equal(row?.actor, 'qa_admin');
    assert.equal(row?.company_id, 'dh');
  }
  const edit = await tx([{ op: 'put', table: 'audit_log', row: { seq: 1, at: 1, action: 'x' } }], adminHak);
  assert.ok(edit.status >= 400, 'Audit: không sửa được nhật ký (nhận ' + edit.status + ')');
  assert.notEqual((await rows('audit_log', { seq: 1 }, adminHak))[0]?.action, 'x', 'Audit: dòng cũ không đổi');
  await ok('Audit: không xóa toàn bộ nhật ký', tx([{ op: 'clear', table: 'audit_log', confirm: true }], adminHak), 403);

  // ===== M5: Host lạ bị từ chối; nhật ký native ghi từ chối nhưng không ghi bí mật =====
  const rawGet = (hostHeader) =>
    new Promise((resolve, reject) => {
      const u = new URL(base);
      const req = require('node:http').request(
        {
          host: u.hostname,
          port: u.port,
          path: '/db/native/session',
          method: 'GET',
          headers: { Host: hostHeader, 'X-HAK-Client': 'documents-v1', 'X-HAK-Token': token },
        },
        (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode));
        }
      );
      req.on('error', reject);
      req.end();
    });
  assert.equal(await rawGet('evil.example:31879'), 403, 'M5: Host lạ (DNS rebinding) bị từ chối');
  assert.equal(await rawGet(new URL(base).host), 401, 'M5: Host cục bộ hợp lệ đi tiếp tới kiểm tra phiên');
  // Không gửi token hoặc phiên. Kiểm rằng kiểm tra Host áp dụng cả trước kiểm tra thông tin đăng nhập.
  const hostStatus = (pathname, hostHeader) =>
    new Promise((resolve, reject) => {
      const target = new URL(pathname, base);
      const request = require('node:http').request(
        target,
        { setHost: false, headers: hostHeader ? { Host: hostHeader } : {} },
        (response) => {
          let body = '';
          response.on('data', (chunk) => (body += chunk));
          response.on('end', () => resolve([response.statusCode, JSON.parse(body).error.code]));
          response.on('error', reject);
        }
      );
      request.on('error', reject);
      request.end();
    });
  for (const pathname of ['/ocr', '/downloads', '/db/status']) {
    for (const host of [null, 'invalid.example']) {
      assert.deepEqual(await hostStatus(pathname, host), [403, 'host']);
    }
  }
  if (process.env.HAK_DATA_DIR) {
    const fs = require('node:fs');
    const log = fs.readFileSync(require('node:path').join(process.env.HAK_DATA_DIR, 'security.log'), 'utf8');
    assert.ok(/\t\/db\/tx\t403\t/.test(log), 'M5: nhật ký có thao tác ghi bị từ chối');
    assert.ok(/\thost\t/.test(log), 'M5: nhật ký có Host lạ');
    for (const secret of [fx.PASSWORD, 'attacker-secret-1', token, entry, install])
      assert.ok(!log.includes(secret), 'M5: nhật ký không chứa bí mật');
  }
  for (let attempt = 0; attempt < 5; attempt++)
    await ok('P0: xác nhận sai mật khẩu', http('/db/activate', { password: 'qa-wrong-secret', expected: {} }, install), 401);
  const locked = await ok('P0: step-up báo khóa', http('/db/activate', { password: fx.PASSWORD, expected: {} }, install), 429);
  assert.equal(locked.json.error.code, 'locked');
  const registration = { wire: 'qa', code: 'qa', setup: '{}', x: 'qa', d: 'qa', companyId: 'hak', password: fx.PASSWORD };
  const denied = await ok('P0: đăng ký báo khóa', http('/db/native/license/register', registration, install), 429);
  assert.equal(denied.json.error.code, 'locked');
  await login('qa_admin', 'hak');
  console.log('Bảo mật native H1–H3: toàn bộ ca hợp lệ và không hợp lệ đều đạt.');
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
