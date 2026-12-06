// Chuyển tài khoản của app sang kho native (nâng cấp từ 2.27.1 và cài mới) — chạy với HAKDocs.exe THẬT, thư mục dữ liệu mới, chưa có kho native.
//   node tools/e2e-native-enroll.cjs A   ... rồi PowerShell dừng/mở lại HAKDocs ...   node tools/e2e-native-enroll.cjs B
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const fx = require('./native-fixture.cjs');

const base = process.env.HAK_DB_URL || 'http://127.0.0.1:' + Number(process.env.HAK_DB_PORT || 31879);
const token = process.env.HAK_DB_EXTERNAL_TOKEN;
const dataDir = process.env.HAK_DATA_DIR;
assert.ok(token && dataDir, 'Cần HAKDocs.exe thật (HAK_DB_EXTERNAL_TOKEN, HAK_DATA_DIR).');
const SECRET = 'synthetic-fixture-secret-1';
const OLD_SECRET = 'synthetic-old-secret-9';

async function http(pathname, body, session) {
  const headers = { 'X-HAK-Client': 'documents-v1', 'X-HAK-Token': token, 'Content-Type': 'application/json' };
  if (session) headers['X-HAK-Session'] = session;
  const r = await fetch(base + pathname, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  const text = await r.text();
  try {
    json = JSON.parse(text);
  } catch (e) {
    /* không phải JSON */
  }
  return { status: r.status, json, text };
}
const login = (username, password, company) => http('/db/native/login', { username, password, ...(company ? { company } : {}) });
const ok = async (name, promise, status) => {
  const r = await promise;
  assert.equal(r.status, status, name + ': cần ' + status + ' nhưng nhận ' + r.status + ' ' + r.text);
  if (status === 200 && r.json === null) assert.fail(name + ': thân phản hồi không đọc được: ' + JSON.stringify(r.text));
  console.log('ĐẠT: ' + name + ' (' + status + ')');
  return r;
};
const kvPut = (key, val) => ({ ops: [{ op: 'put', table: 'kv', row: { key, val: JSON.stringify(val), updated_at: Date.now() } }] });
// Tài khoản cũ chưa nâng cấp bản băm: không có alg/iter (kiểu sha256 nhiều vòng của bản trước p2).
function legacyUser(name, role, id) {
  const u = { ...fx.user(name, role, fx.legacyRecord(OLD_SECRET, 'old-salt-legacy-1')), id };
  delete u.alg;
  delete u.iter;
  return u;
}
const jsUsers = () => [
  { ...fx.user('qa_boss', undefined), id: 'js-boss' }, // không khai vai trò = quản trị (như HAK.Permissions.roleOf)
  { ...fx.user('qa_clerk', 'entry'), id: 'js-clerk' },
  legacyUser('qa_old', 'view', 'js-old'),
  { ...fx.user('qa_off', 'entry'), id: 'js-off', disabled: true },
];
const withState = (users) => ({ ...fx.authState(users), profileId: 'js-boss' });
const seed = (state) => fx.putAuthState(base, token, state);
const legacyBoot = async () => (await http('/db/session', { scope: null, user: 'boot' })).json;

async function phaseA() {
  // Chưa có kho native: hành vi cũ giữ nguyên (không khóa app khi chưa chuyển tài khoản).
  assert.ok(!fs.existsSync(path.join(dataDir, 'native-credentials.bin')));
  await seed(withState(jsUsers()));
  let boot = await legacyBoot();
  assert.equal(boot.bootstrap, false);
  await ok('Chưa chuyển: phiên cũ đọc được dữ liệu như trước', http('/db/query', { table: 'archive_records' }, boot.session), 200);
  await ok('Chưa chuyển: đăng nhập native báo chưa khả dụng', login('qa_boss', SECRET), 503);

  // Tài khoản không chuyển được (tên đăng nhập sai quy tắc) => không tạo kho, dữ liệu giữ nguyên, không khóa app.
  const bad = jsUsers();
  bad.push({ ...fx.user('qa_x', 'view'), id: 'js-bad', username: 'Quản Lý' });
  await seed(withState(bad));
  await ok('Có tài khoản không chuyển được: từ chối chuyển', http('/db/native/enroll', { username: 'qa_boss', password: SECRET }), 422);
  assert.ok(!fs.existsSync(path.join(dataDir, 'native-credentials.bin')));
  await ok('Từ chối chuyển: vẫn chưa có kho native', login('qa_boss', SECRET), 503);
  boot = await legacyBoot();
  assert.equal(boot.bootstrap, false);

  // Tệp tạm còn sót của lần chuyển bị gián đoạn không làm hỏng lần chuyển sau.
  fs.writeFileSync(path.join(dataDir, 'native-credentials.bin.deadbeefdeadbeefdeadbeefdeadbeef.tmp'), 'partial');
  await seed(withState(jsUsers()));

  // Chỉ quản trị chứng minh được mật khẩu mới chuyển được.
  await ok('Mật khẩu sai không chuyển được', http('/db/native/enroll', { username: 'qa_boss', password: 'wrong-password-1' }), 401);
  await ok('Người nhập liệu không chuyển được', http('/db/native/enroll', { username: 'qa_clerk', password: SECRET }), 401);
  assert.ok(!fs.existsSync(path.join(dataDir, 'native-credentials.bin')));
  // L9: phiên cũ (tạo trước khi ghi danh, không giới hạn công ty) phải mất quyền ngay khi kho native được tạo.
  const preLegacy = (await legacyBoot()).session;
  await ok('L9 (trước ghi danh): phiên cũ vẫn dùng như trước', http('/db/query', { table: 'archive_records' }, preLegacy), 200);
  // L10: hai yêu cầu ghi danh đồng thời: đúng một thành công, một bị từ chối; kho hợp lệ, không trùng.
  const race = await Promise.all([
    http('/db/native/enroll', { username: 'qa_boss', password: SECRET, companies: ['qn'] }),
    http('/db/native/enroll', { username: 'qa_boss', password: SECRET, companies: ['qn'] }),
  ]);
  assert.deepEqual(
    race.map((r) => r.status).sort(),
    [200, 409],
    'L10: ghi danh đồng thời: ' + race.map((r) => r.status + ' ' + r.text).join(' | ')
  );
  const done = race.find((r) => r.status === 200);
  console.log('ĐẠT: L10 ghi danh đồng thời: một thành công, một 409');
  assert.equal(done.json.accounts, 4);
  await ok('L9: phiên cũ không còn đọc được dữ liệu sau ghi danh', http('/db/query', { table: 'archive_records' }, preLegacy), 401);
  await ok('L9: phiên cũ không còn ghi được sau ghi danh', http('/db/tx', kvPut('hak.zzz.l9', 1), preLegacy), 401);
  const loginRace = await Promise.all(Array.from({ length: 8 }, () => login('qa_boss', SECRET)));
  assert.ok(
    loginRace.every((r) => r.status === 200),
    'L10: đăng nhập đồng thời đều thành công: ' + loginRace.map((r) => r.status + ' ' + r.text.slice(0, 120)).join(' | ')
  );
  assert.equal(new Set(loginRace.map((r) => r.json.session)).size, 8, 'L10: mỗi lần đăng nhập một phiên riêng');
  console.log('ĐẠT: L10 đăng nhập đồng thời (8 phiên khác nhau)');
  await ok('Chuyển lần hai không tạo trùng', http('/db/native/enroll', { username: 'qa_boss', password: SECRET }), 409);

  // Giữ tài khoản, vai trò, công ty; không tự nâng quyền.
  const boss = (await ok('qa_boss đăng nhập', login('qa_boss', SECRET), 200)).json;
  assert.equal(boss.account.role, 'admin');
  assert.deepEqual([...boss.companies].sort(), ['dh', 'hak'], 'Công ty lấy từ danh sách máy trạm đã lưu, không từ yêu cầu');
  const clerk = (await ok('qa_clerk đăng nhập', login('qa_clerk', SECRET), 200)).json;
  assert.equal(clerk.account.role, 'entry');
  const old = (await ok('qa_old (mật khẩu kiểu cũ) đăng nhập', login('qa_old', OLD_SECRET), 200)).json;
  assert.equal(old.account.role, 'view');
  await ok('Tài khoản đã vô hiệu vẫn bị khóa', login('qa_off', SECRET), 401);
  await ok('qa_old không ghi được', http('/db/tx', kvPut('hak.zzz.old', 1), old.session), 403);
  await ok('qa_clerk ghi được dữ liệu nghiệp vụ', http('/db/tx', kvPut('hak.zzz.clerk', 1), clerk.session), 200);
  await ok('qa_clerk không sửa được hồ sơ tài khoản', http('/db/tx', kvPut('hak.auth.v1', {}), clerk.session), 403);
  await ok('Quản trị chính đọc được dữ liệu', http('/db/query', { table: 'archive_records' }, boss.session), 200);

  // Sau khi chuyển: phiên khởi động không còn đọc được dữ liệu nghiệp vụ, không quay về phiên không giới hạn.
  boot = await legacyBoot();
  assert.equal(boot.bootstrap, true);
  await ok('Sau chuyển: phiên khởi động bị chặn dữ liệu nghiệp vụ', http('/db/query', { table: 'archive_records' }, boot.session), 403);
  await ok('Sau chuyển: phiên khởi động không ghi hồ sơ tài khoản', http('/db/tx', kvPut('hak.auth.v1', {}), boot.session), 403);
}

async function phaseB() {
  // Sau khi dừng và mở lại HAKDocs: kho còn nguyên, dữ liệu còn, không chuyển lại, không mất quyền quản trị.
  assert.ok(fs.existsSync(path.join(dataDir, 'native-credentials.bin')));
  await ok('Mở lại: không chuyển lại', http('/db/native/enroll', { username: 'qa_boss', password: SECRET }), 409);
  const boss = (await ok('Mở lại: quản trị vẫn đăng nhập được', login('qa_boss', SECRET), 200)).json;
  assert.equal(boss.account.role, 'admin');
  const kv = (await ok('Mở lại: dữ liệu còn', http('/db/query', { table: 'kv', where: { key: 'hak.zzz.clerk' } }, boss.session), 200)).json;
  assert.equal(kv.rows.length, 1);
  await ok('Mở lại: tài khoản vô hiệu vẫn bị khóa', login('qa_off', SECRET), 401);
  assert.equal((await http('/db/native/session', undefined, boss.session)).json.account.role, 'admin');

  // Đồng bộ: thêm/đổi tài khoản trong app được kho native theo kịp; không nâng quyền ngoài ý quản trị.
  const clerk = (await ok('qa_clerk đăng nhập', login('qa_clerk', SECRET), 200)).json;
  await ok('Người nhập liệu không đồng bộ được', http('/db/native/sync', {}, clerk.session), 403);
  const grown = jsUsers();
  grown.push({ ...fx.user('qa_new', 'view'), id: 'js-new' });
  await ok('Quản trị ghi hồ sơ tài khoản mới', http('/db/tx', kvPut('hak.auth.v1', withState(grown)), boss.session), 200);
  // M3: HAKDocs tự đồng bộ khi quản trị lưu hồ sơ tài khoản, không chờ trình duyệt.
  await ok('Tự đồng bộ: tài khoản mới vào được kho native ngay', login('qa_new', SECRET), 200);
  const synced = (await ok('Quản trị đồng bộ kho native', http('/db/native/sync', {}, boss.session), 200)).json;
  assert.match(synced.session, /^native\.[0-9a-f]{64}$/);
  await ok('Tài khoản không đổi vẫn giữ phiên sau đồng bộ', http('/db/native/session', undefined, clerk.session), 200);
  await ok('Phiên cũ của người gọi bị thu hồi, phiên mới dùng được', http('/db/native/session', undefined, boss.session), 401);
  await ok('Phiên mới của quản trị', http('/db/native/session', undefined, synced.session), 200);
  const added = (await ok('Tài khoản mới đăng nhập được sau đồng bộ', login('qa_new', SECRET), 200)).json;
  assert.equal(added.account.role, 'view');

  // Không được làm mất quản trị: danh sách không còn quản trị hoạt động => từ chối đồng bộ, kho cũ giữ nguyên.
  const noAdmin = jsUsers().map((u) => (u.id === 'js-boss' ? { ...u, role: 'view' } : u));
  await ok('Quản trị ghi danh sách không còn quản trị', http('/db/tx', kvPut('hak.auth.v1', withState(noAdmin)), synced.session), 200);
  await ok('Đồng bộ làm mất quản trị bị từ chối', http('/db/native/sync', {}, synced.session), 409);
  await ok('Kho cũ giữ nguyên: quản trị vẫn đăng nhập được', login('qa_boss', SECRET), 200);
  // Hạ quyền hợp lệ có hiệu lực ngay sau đồng bộ.
  const demoted = grown.map((u) => (u.id === 'js-clerk' ? { ...u, role: 'view' } : u));
  const again = (await ok('Đăng nhập lại quản trị', login('qa_boss', SECRET), 200)).json;
  await ok(
    'Quản trị khôi phục danh sách hợp lệ + hạ quyền qa_clerk',
    http('/db/tx', kvPut('hak.auth.v1', withState(demoted)), again.session),
    200
  );
  await ok(
    'M3: hạ quyền có hiệu lực ngay khi lưu hồ sơ (không cần đồng bộ thủ công): phiên cũ chết',
    http('/db/native/session', undefined, clerk.session),
    401
  );
  const resynced = (await ok('Đồng bộ lại', http('/db/native/sync', {}, again.session), 200)).json;
  await ok('Tài khoản bị hạ quyền: phiên cũ bị thu hồi sau đồng bộ', http('/db/native/session', undefined, clerk.session), 401);
  const clerk2 = (await ok('qa_clerk đăng nhập sau khi bị hạ quyền', login('qa_clerk', SECRET), 200)).json;
  assert.equal(clerk2.account.role, 'view');
  await ok('qa_clerk không còn ghi được', http('/db/tx', kvPut('hak.zzz.clerk2', 1), clerk2.session), 403);
  await ok('Quản trị vẫn ghi được', http('/db/tx', kvPut('hak.zzz.boss', 1), resynced.session), 200);
}

const phase = process.argv[2];
(phase === 'A' ? phaseA() : phase === 'B' ? phaseB() : Promise.reject(new Error('Dùng: A hoặc B'))).then(
  () => console.log('Pha ' + phase + ' đạt.'),
  (e) => {
    console.error(e);
    process.exitCode = 1;
  }
);
