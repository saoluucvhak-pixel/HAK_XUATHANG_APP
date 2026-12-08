// Tự đổi mật khẩu qua native (HAKDocs.exe thật, kho DPAPI giả, dữ liệu giả). PowerShell chạy lần lượt các pha và mở lại HAKDocs giữa các pha.
//   node tools/e2e-native-password.cjs <happy|fault-before|fault-after|fault-crash|verify>
const assert = require('node:assert/strict');

const base = process.env.HAK_DB_URL || 'http://127.0.0.1:' + Number(process.env.HAK_DB_PORT || 31879);
const token = process.env.HAK_DB_EXTERNAL_TOKEN;
assert.ok(token, 'Cần HAKDocs.exe thật (HAK_DB_EXTERNAL_TOKEN).');
const OLD = 'synthetic-fixture-secret-1';
const NEW = { qa_entry: 'new-secret-entry-1', qa_viewer: 'new-secret-viewer-2', qa_admin: 'new-secret-admin-3' };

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
const login = (username, password) => http('/db/native/login', { username, password });
const ok = async (name, promise, status) => {
  const r = await promise;
  assert.equal(r.status, status, name + ': cần ' + status + ' nhưng nhận ' + r.status + ' ' + r.text);
  console.log('ĐẠT: ' + name + ' (' + status + ')');
  return r;
};
const kvPut = (key, val) => ({ ops: [{ op: 'put', table: 'kv', row: { key, val: JSON.stringify(val), updated_at: Date.now() } }] });
const session = async (name, pw) => (await ok(name + ' đăng nhập', login(name, pw), 200)).json.session;

async function happy() {
  const entry = await session('qa_entry', OLD);
  const viewer = await session('qa_viewer', OLD);
  const admin = await session('qa_admin', OLD);
  await ok('Ghi dữ liệu nghiệp vụ trước khi đổi mật khẩu', http('/db/tx', kvPut('hak.zzz.pw', { before: true }), admin), 200);

  await ok('Không phiên: từ chối', http('/db/native/password', { current: OLD, next: NEW.qa_entry }), 401);
  await ok('Phiên giả: từ chối', http('/db/native/password', { current: OLD, next: NEW.qa_entry }, 'native.' + '0'.repeat(64)), 401);
  await ok('Sai mật khẩu hiện tại', http('/db/native/password', { current: 'wrong-password-1', next: NEW.qa_entry }, entry), 401);
  await ok('Mật khẩu mới quá ngắn', http('/db/native/password', { current: OLD, next: 'short' }, entry), 400);
  await ok('Mật khẩu mới trùng mật khẩu cũ', http('/db/native/password', { current: OLD, next: OLD }, entry), 400);
  await ok(
    'Không nhận tên tài khoản khác',
    http('/db/native/password', { username: 'qa_viewer', current: OLD, next: NEW.qa_viewer }, entry),
    400
  );
  await ok(
    'Không nhận vai trò/công ty trong yêu cầu',
    http('/db/native/password', { current: OLD, next: NEW.qa_entry, role: 'admin', companies: ['hak', 'dh'] }, entry),
    400
  );
  await ok('Các từ chối không đổi gì: phiên còn dùng được', http('/db/native/session', undefined, entry), 200);

  await ok('qa_entry tự đổi mật khẩu', http('/db/native/password', { current: OLD, next: NEW.qa_entry }, entry), 200);
  await ok('Phiên cũ của qa_entry bị thu hồi (kiểm tra phiên)', http('/db/native/session', undefined, entry), 401);
  await ok('Phiên cũ của qa_entry bị thu hồi (đọc)', http('/db/query', { table: 'kv' }, entry), 401);
  await ok('Phiên cũ của qa_entry bị thu hồi (ghi)', http('/db/tx', kvPut('hak.zzz.after', 1), entry), 401);
  await ok('Phiên của tài khoản khác không bị ảnh hưởng (xem)', http('/db/native/session', undefined, viewer), 200);
  await ok('Phiên của tài khoản khác không bị ảnh hưởng (quản trị)', http('/db/native/session', undefined, admin), 200);
  await ok('Mật khẩu cũ bị từ chối', login('qa_entry', OLD), 401);
  const fresh = (await ok('Mật khẩu mới hoạt động', login('qa_entry', NEW.qa_entry), 200)).json;
  assert.equal(fresh.account.role, 'entry', 'Đổi mật khẩu không đổi vai trò');
  assert.deepEqual(fresh.companies, ['dh'], 'Đổi mật khẩu không đổi công ty');
  await ok('Mật khẩu của qa_viewer không đổi', login('qa_viewer', OLD), 200);
  // Người đã đổi mật khẩu không dùng được phiên mới để đổi mật khẩu người khác: route chỉ nhận mật khẩu của chính phiên.
  await ok(
    'Không đổi được mật khẩu người khác bằng mật khẩu của họ',
    http('/db/native/password', { current: OLD, next: 'another-secret-9' }, fresh.session),
    401
  );
  await ok('Mật khẩu qa_viewer vẫn đúng như cũ', login('qa_viewer', OLD), 200);
  const rows = (await ok('Dữ liệu nghiệp vụ còn nguyên', http('/db/query', { table: 'kv', where: { key: 'hak.zzz.pw' } }, admin), 200)).json
    .rows;
  assert.equal(rows.length, 1);
}
async function faultBefore() {
  const viewer = await session('qa_viewer', OLD);
  const r = await http('/db/native/password', { current: OLD, next: NEW.qa_viewer }, viewer);
  assert.ok(r.status >= 500, 'Lỗi trước khi ghi phải trả lỗi máy chủ, nhận ' + r.status);
  console.log('ĐẠT: lỗi ghi trước khi thay kho trả ' + r.status);
  await ok('Kho không đổi: mật khẩu cũ vẫn dùng được', login('qa_viewer', OLD), 200);
  await ok('Kho không đổi: mật khẩu mới chưa có hiệu lực', login('qa_viewer', NEW.qa_viewer), 401);
}
async function faultAfter() {
  const viewer = await session('qa_viewer', OLD);
  const r = await http('/db/native/password', { current: OLD, next: NEW.qa_viewer }, viewer);
  assert.ok(r.status >= 500, 'Lỗi sau khi ghi phải trả lỗi máy chủ, nhận ' + r.status);
  console.log('ĐẠT: lỗi sau khi thay kho trả ' + r.status);
  await ok('Đã ghi: phiên cũ bị thu hồi', http('/db/native/session', undefined, viewer), 401);
  await ok('Đã ghi: mật khẩu cũ bị từ chối', login('qa_viewer', OLD), 401);
  await ok('Đã ghi: mật khẩu mới hoạt động', login('qa_viewer', NEW.qa_viewer), 200);
}
async function faultCrash() {
  const admin = await session('qa_admin', OLD);
  let failed = false;
  try {
    const r = await http('/db/native/password', { current: OLD, next: NEW.qa_admin }, admin);
    failed = r.status >= 500;
  } catch (e) {
    failed = true; // tiến trình bị dừng giữa chừng: kết nối bị đóng
  }
  assert.ok(failed, 'Tiến trình bị dừng nên không được trả thành công');
  console.log('ĐẠT: tiến trình bị dừng sau khi ghi kho (không có phản hồi thành công)');
}
async function verify() {
  await ok('Sau khởi động lại: mật khẩu mới của quản trị hoạt động', login('qa_admin', NEW.qa_admin), 200);
  await ok('Sau khởi động lại: mật khẩu cũ của quản trị bị từ chối', login('qa_admin', OLD), 401);
  await ok('Sau khởi động lại: mật khẩu mới của qa_entry hoạt động', login('qa_entry', NEW.qa_entry), 200);
  const viewer = (await ok('Sau khởi động lại: mật khẩu mới của qa_viewer hoạt động', login('qa_viewer', NEW.qa_viewer), 200)).json;
  assert.equal(viewer.account.role, 'view');
  assert.deepEqual(viewer.companies, ['hak']);
  const admin = (await login('qa_admin', NEW.qa_admin)).json;
  const rows = (
    await ok('Sau khởi động lại: dữ liệu còn nguyên', http('/db/query', { table: 'kv', where: { key: 'hak.zzz.pw' } }, admin.session), 200)
  ).json.rows;
  assert.equal(rows.length, 1);
  assert.equal(admin.account.role, 'admin');
  await ok('Quản trị chính vẫn đăng nhập được', login('qa_install', OLD), 200);
}
const phases = { happy, 'fault-before': faultBefore, 'fault-after': faultAfter, 'fault-crash': faultCrash, verify };
const phase = process.argv[2];
(phases[phase] ? phases[phase]() : Promise.reject(new Error('Pha không hợp lệ: ' + phase))).then(
  () => console.log('Pha ' + phase + ' đạt.'),
  (e) => {
    console.error(e);
    process.exitCode = 1;
  }
);
