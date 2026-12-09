// Xác minh giấy phép HAK V4 tại lớp native, qua HTTP tới HAKDocs.exe thật. Giấy phép do KHÓA THỬ ký (tools/license-issuer-sim.cjs); không có khóa HAK.
//   node tools/e2e-native-license.cjs <A|B>   (HAK_TEST_ISSUER_FILE = tệp JSON {privatePem, pubX}; HAKDocs chạy với HAK_NATIVE_TEST_FIXTURE=1, HAK_TEST_LICENSE_PUBKEY)
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const A = require('../app/js/auth-license.js');
const { issue } = require('./license-issuer-sim.cjs');

const base = process.env.HAK_DB_URL || 'http://127.0.0.1:' + Number(process.env.HAK_DB_PORT || 31879);
const token = process.env.HAK_DB_EXTERNAL_TOKEN;
const dataDir = process.env.HAK_DATA_DIR;
const issuerFile = process.env.HAK_TEST_ISSUER_FILE;
assert.ok(token && dataDir && issuerFile, 'Cần HAKDocs.exe thật và tệp khóa thử.');
const issuerInfo = JSON.parse(fs.readFileSync(issuerFile, 'utf8'));
const privateKey = crypto.createPrivateKey(issuerInfo.privatePem);
const stranger = crypto.generateKeyPairSync('ed25519');
const PASSWORD = 'synthetic-fixture-secret-1';
const machineFile = path.join(dataDir, 'test-machine.txt'); // chỉ để pha B dùng lại cùng mã cài đặt
const company = (mst, name) => ({
  TenCty: name || 'Công ty thử ' + mst,
  DiaChi: '1 Đường A',
  MST: mst,
  SDT: '0905000000',
  MaHS: '4401220090',
});

async function http(pathname, body, session) {
  const headers = { 'X-HAK-Client': 'documents-v1', 'X-HAK-Token': token, 'Content-Type': 'application/json' };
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
const login = (u, company) => http('/db/native/login', { username: u, password: PASSWORD, ...(company ? { company } : {}) });
const session = async (u, company) => (await ok(u + ' đăng nhập', login(u, company), 200)).json.session;
const putRecord = (id, cid) => ({ ops: [{ op: 'put', table: 'archive_records', row: { id, company_id: cid, meta: '{}' } }] });
const ids = async (s) => (await http('/db/query', { table: 'archive_records' }, s)).json.rows.map((r) => r.id).sort();
async function grantFor(machine, o = {}) {
  const kp = await A.newKeyPair();
  let wire = A.createRequest(machine, kp.x);
  if (o.product) {
    const req = JSON.parse(Buffer.from(wire.slice(5), 'base64url').toString('utf8'));
    wire = 'HAK4.' + Buffer.from(JSON.stringify({ ...req, product: o.product })).toString('base64url');
  }
  const g = issue({ privateKey: o.key || privateKey, wire, company: o.company || company('0401447476'), ...(o.times || {}) });
  return { wire, code: g.code, setup: JSON.stringify(g.setup), x: kp.x, d: kp.d };
}
const reg = (s, g, companyId, extra = {}) => http('/db/native/license/register', { ...g, companyId, password: PASSWORD, ...extra }, s);

async function phaseA() {
  const machine = A.newMachine();
  fs.writeFileSync(machineFile, machine);
  const now = Math.floor(Date.now() / 1000);
  let admin = await session('qa_admin');
  const entry = await session('qa_entry');
  const install = await session('qa_install');

  // Chưa đăng ký giấy phép ở native (bản cũ): hành vi cũ, chưa áp dụng giới hạn giấy phép.
  const st0 = (await ok('Trạng thái giấy phép ban đầu', http('/db/native/license/status', undefined, admin), 200)).json;
  assert.equal(st0.enforced, false);
  await ok('Ghi dữ liệu hak khi chưa áp dụng giấy phép native', http('/db/tx', putRecord('rec-hak', 'hak'), admin), 200);
  const sw = await ok('Đổi sang dh', http('/db/native/switch', { company: 'dh' }, admin), 200);
  admin = sw.json.session;
  await ok('Ghi dữ liệu dh khi chưa áp dụng giấy phép native', http('/db/tx', putRecord('rec-dh', 'dh'), admin), 200);
  admin = (await ok('Đổi lại hak', http('/db/native/switch', { company: 'hak' }, admin), 200)).json.session;

  // Điều kiện đăng ký.
  const good = await grantFor(machine);
  await ok('Không phiên: từ chối', http('/db/native/license/register', { ...good, companyId: 'hak', password: PASSWORD }), 401);
  await ok('Người nhập liệu không đăng ký giấy phép', reg(entry, good, 'hak'), 403);
  await ok('Quản trị phụ không đăng ký mới công ty được phân', reg(admin, good, 'hak'), 403);
  await ok('Quản trị phụ không đăng ký công ty ngoài phạm vi', reg(admin, good, 'qn'), 403);
  await ok('Sai mật khẩu xác nhận', reg(install, good, 'hak', { password: 'wrong-password-1' }), 401);
  await ok('Trường lạ trong yêu cầu', reg(install, good, 'hak', { role: 'admin' }), 400);
  await ok('Mã công ty không hợp lệ', reg(install, good, '../x'), 400);

  // Giấy phép không hợp lệ: không ghi gì vào sổ.
  const flipped = { ...good, code: good.code.slice(0, -3) + (good.code.endsWith('AAA') ? 'BBB' : 'AAA') };
  await ok('Sai chữ ký mã HAKA4', reg(install, flipped, 'hak'), 422);
  const body = JSON.parse(good.setup);
  await ok(
    'File .haksetup bị sửa',
    reg(
      install,
      { ...good, setup: JSON.stringify({ ...body, body: body.body.slice(0, -2) + (body.body.endsWith('AA') ? 'BB' : 'AA') }) },
      'hak'
    ),
    422
  );
  await ok('Giấy phép do khóa lạ ký', reg(install, await grantFor(machine, { key: stranger.privateKey }), 'hak'), 422);
  await ok('Sai Product ID', reg(install, await grantFor(machine, { product: 'com.hakgroup.khac' }), 'hak'), 422);
  await ok(
    'Giấy phép hết hạn',
    reg(install, await grantFor(machine, { times: { issuedAt: now - 7200, expiresAt: now - 3600 } }), 'hak'),
    422
  );
  await ok(
    'Ngày cấp ở tương lai',
    reg(install, await grantFor(machine, { times: { issuedAt: now + 5 * 86400, expiresAt: now + 9 * 86400 } }), 'hak'),
    422
  );
  await ok('Khóa riêng không thuộc yêu cầu', reg(install, { ...good, d: (await A.newKeyPair()).d }, 'hak'), 422);
  await ok('Sai MST mong đợi', reg(install, good, 'hak', { tax: '0999999999' }), 422);
  await ok('Công ty không có thông tin hợp lệ', reg(install, await grantFor(machine, { company: {} }), 'hak'), 422);
  assert.equal((await http('/db/native/license/status', undefined, admin)).json.enforced, false, 'Giấy phép lỗi không được ghi vào sổ');

  // Đăng ký hợp lệ: bắt đầu áp dụng giấy phép tại native.
  const done = (await ok('Đăng ký giấy phép hợp lệ cho hak', reg(install, good, 'hak', { tax: '0401447476' }), 200)).json;
  assert.equal(done.installationId, machine);
  assert.equal(done.tax, '0401447476');
  await ok('Mã cài đặt khác bị từ chối', reg(install, await grantFor(A.newMachine(), { company: company('0401447477') }), 'dh'), 422);
  assert.deepEqual(await ids(admin), ['rec-hak'], 'Chỉ công ty có giấy phép: dữ liệu dh bị ẩn dù tài khoản có quyền dh');
  const toDh = await ok('Phiên đổi sang dh (công ty chưa có giấy phép)', http('/db/native/switch', { company: 'dh' }, admin), 200);
  await ok('dh chưa có giấy phép: đọc bị chặn', http('/db/query', { table: 'archive_records' }, toDh.json.session), 403);
  const support = await ok(
    'dh chưa có giấy phép: công cụ giữ đúng mã lỗi',
    http('/download-files', { action: 'list' }, toDh.json.session),
    403
  );
  assert.equal(support.json.error.code, 'license-missing');
  await ok('dh chưa có giấy phép: ghi bị chặn', http('/db/tx', putRecord('rec-x', 'dh'), toDh.json.session), 403);
  await ok('M6: dh chưa có giấy phép: /db/native/tx bị chặn', http('/db/native/tx', putRecord('rec-x', 'dh'), toDh.json.session), 403);
  await ok(
    'M6: dh chưa có giấy phép: /db/native/query bị chặn',
    http('/db/native/query', { table: 'archive_records' }, toDh.json.session),
    403
  );
  const relog = (await ok('Đăng nhập lại: chỉ công ty có giấy phép', login('qa_admin'), 200)).json;
  assert.deepEqual(relog.companies, ['hak']);
  await ok('Đăng nhập thẳng vào dh chưa có giấy phép', login('qa_admin', 'dh'), 403);
  await ok('Chưa có giấy phép: người xem cũng không vào được dh', login('qa_viewer', 'dh'), 403);
  admin = relog.session;

  // Giấy phép cho phép nhưng tài khoản không có quyền; ràng buộc công ty↔MST.
  await ok('Đăng ký giấy phép cho công ty qn', reg(install, await grantFor(machine, { company: company('0401447478') }), 'qn'), 200);
  await ok('Tài khoản không có qn: đăng nhập vào qn bị từ chối', login('qa_admin', 'qn'), 403);
  assert.deepEqual((await login('qa_admin')).json.companies, ['hak'], 'Giấy phép của qn không mở rộng quyền của tài khoản');
  await ok('MST đã gắn với công ty khác', reg(install, await grantFor(machine), 'dh'), 409);

  // Hết hạn: chỉ xem; gia hạn: ghi lại được; giấy phép cũ hơn không thay được mới hơn.
  const t0 = Math.floor(Date.now() / 1000); // mốc mới: các bước trước đã tốn vài giây (băm mật khẩu)
  const soonExpires = t0 + 12;
  const soon = await grantFor(machine, { company: company('0401447477'), times: { issuedAt: t0 - 10, expiresAt: soonExpires } });
  await ok('Đăng ký giấy phép dh sắp hết hạn', reg(install, soon, 'dh'), 200);
  const dhSession = await session('qa_admin', 'dh');
  const viewerDh = await session('qa_viewer', 'dh'); // vai trò xem; phiên mở khi còn hạn
  const denial = (perm) => ({
    ops: [
      {
        op: 'append',
        table: 'audit_log',
        row: { at: 1, action: 'PERMISSION_DENIED', entity: 'auth', entity_id: 'lic-exp', after: 'perm=' + perm + '; role=view; seq=1' },
      },
    ],
  });
  const viewerRows = async (perm) =>
    (
      (await http('/db/query', { table: 'audit_log', where: { actor: 'qa_viewer', action: 'PERMISSION_DENIED' }, limit: 500 }, dhSession))
        .json.rows || []
    ).filter((r) => String(r.after || '').startsWith('perm=' + perm + ';'));
  await ok('Còn hạn: ghi được', http('/db/tx', putRecord('rec-dh2', 'dh'), dhSession), 200);
  await new Promise((r) => setTimeout(r, Math.max(0, soonExpires * 1000 - Date.now()) + 1500));
  await ok('Hết hạn: ghi bị chặn', http('/db/tx', putRecord('rec-dh3', 'dh'), dhSession), 403);
  const expiredOcr = await ok('OCR bị chặn sau khi giấy phép hết hạn', http('/ocr', { base64: '' }, dhSession), 403);
  assert.equal(expiredOcr.json.error.code, 'license-expired');
  await ok('M6: hết hạn giữa phiên: /db/native/tx ghi bị chặn', http('/db/native/tx', putRecord('rec-dh5', 'dh'), dhSession), 403);
  assert.ok(
    (
      (await ok('M6: hết hạn vẫn đọc được qua /db/native/query', http('/db/native/query', { table: 'archive_records' }, dhSession), 200))
        .json.rows || []
    ).some((r) => r.id === 'rec-dh2')
  );
  assert.ok((await ids(dhSession)).includes('rec-dh2'), 'Hết hạn vẫn xem được dữ liệu');
  // Hết hạn + nhật ký từ chối: thao tác nghiệp vụ vẫn bị từ chối; chỉ sự kiện từ chối tối thiểu của vai trò xem được ghi, không cấp thêm quyền.
  const before = (await ids(dhSession)).length;
  await ok('Hết hạn: người xem vẫn không ghi được nghiệp vụ', http('/db/tx', putRecord('rec-viewer-exp', 'dh'), viewerDh), 403);
  await ok('Hết hạn: người xem báo từ chối → ghi sự kiện tối thiểu', http('/db/tx', denial('period.close'), viewerDh), 200);
  const dRows = await viewerRows('period.close');
  assert.equal(dRows.length, 1, 'đúng một dòng từ chối do HAKDocs dựng');
  assert.equal(dRows[0].company_id, 'dh');
  assert.equal(dRows[0].actor, 'qa_viewer');
  assert.ok(Math.abs(Number(dRows[0].at) - Date.now()) < 120000, 'thời điểm do native đặt, không theo giá trị giao diện (at=1)');
  await ok(
    'Hết hạn: không thể trộn nghiệp vụ vào đường sự kiện tối thiểu',
    http('/db/tx', { ops: [...denial('period.close').ops, ...putRecord('rec-mix', 'dh').ops] }, viewerDh),
    403
  );
  assert.equal((await ids(dhSession)).length, before, 'không có bản ghi nghiệp vụ nào được thêm lúc hết hạn');
  assert.ok(!(await ids(dhSession)).some((i) => /rec-viewer-exp|rec-mix/.test(i)));
  await ok('Hết hạn vẫn sao lưu được (quản trị chính)', http('/db/backup', { name: 'expired' }, await session('qa_install')), 200);
  const states = (await http('/db/native/license/status', undefined, admin)).json.entries;
  assert.deepEqual(states.map((e) => e.companyId).sort(), ['dh', 'hak']);
  const ownerEntries = (await http('/db/native/license/status', undefined, install)).json.entries;
  assert.deepEqual(ownerEntries.map((e) => e.companyId).sort(), ['dh', 'hak', 'qn']);
  assert.equal(states.find((e) => e.companyId === 'dh').state, 'expired');
  const renewed = await grantFor(machine, { company: company('0401447477'), times: { issuedAt: t0, expiresAt: t0 + 86400 } });
  await ok('Gia hạn giấy phép dh', reg(admin, renewed, 'dh'), 200);
  await ok('Sau gia hạn: ghi lại được', http('/db/tx', putRecord('rec-dh4', 'dh'), dhSession), 200);
  const older = await grantFor(machine, { company: company('0401447477'), times: { issuedAt: t0 - 100, expiresAt: t0 + 999999 } });
  await ok('Giấy phép cũ hơn không thay được giấy phép mới hơn', reg(admin, older, 'dh'), 409);
  assert.deepEqual(await ids(install), ['rec-dh', 'rec-dh2', 'rec-dh4', 'rec-hak'], 'Quản trị chính xem được mọi công ty có giấy phép');
}
async function phaseB() {
  // Sau khi mở lại HAKDocs: sổ giấy phép DPAPI còn nguyên và vẫn áp dụng.
  const install = await session('qa_install');
  const st = (await ok('Sau khởi động lại: trạng thái giấy phép', http('/db/native/license/status', undefined, install), 200)).json;
  assert.equal(st.enforced, true);
  assert.equal(st.installationId, fs.readFileSync(machineFile, 'utf8'));
  assert.deepEqual(st.entries.map((e) => e.companyId).sort(), ['dh', 'hak', 'qn']);
  assert.ok(st.entries.every((e) => e.state === 'ok'));
  const admin = (await ok('Sau khởi động lại: quản trị đăng nhập', login('qa_admin'), 200)).json;
  assert.deepEqual(admin.companies, ['dh', 'hak']);
  const entry = await session('qa_entry');

  // Sổ giấy phép hỏng: fail-closed cho dữ liệu nghiệp vụ, vẫn kiểm tra/sao lưu được; dữ liệu không bị đổi.
  fs.writeFileSync(path.join(dataDir, 'native-licenses.bin'), Buffer.from([1, 2, 3, 4, 5]));
  await ok('Sổ hỏng: đọc nghiệp vụ bị chặn', http('/db/query', { table: 'archive_records' }, entry), 503);
  await ok('Sổ hỏng: ghi nghiệp vụ bị chặn', http('/db/tx', putRecord('rec-bad', 'dh'), entry), 503);
  await ok('Sổ hỏng: vẫn kiểm tra tính toàn vẹn được', http('/db/check', {}, entry), 200);
  await ok('Sổ hỏng: quản trị chính vẫn sao lưu được', http('/db/backup', { name: 'registry-broken' }, install), 200);
  await ok('Sổ hỏng: trạng thái giấy phép báo lỗi', http('/db/native/license/status', undefined, install), 503);
  const identityOnly = (await ok('Sổ hỏng: đăng nhập chỉ có danh tính', login('qa_admin'), 200)).json;
  assert.deepEqual(identityOnly.companies, []);
  await ok(
    'Sổ hỏng: phiên không công ty không đọc được dữ liệu',
    http('/db/query', { table: 'archive_records' }, identityOnly.session),
    403
  );
  await ok('Sổ hỏng: đăng nhập thẳng vào công ty bị từ chối', login('qa_admin', 'hak'), 403);
}
const phase = process.argv[2];
(phase === 'A' ? phaseA() : phase === 'B' ? phaseB() : Promise.reject(new Error('Dùng: A hoặc B'))).then(
  () => console.log('Pha ' + phase + ' đạt.'),
  (e) => {
    console.error(e);
    process.exitCode = 1;
  }
);
