// Dữ liệu giả cho kiểm thử đăng nhập native: tài khoản của app (hak.auth.v1) khớp với kho native do `HAKDocs.exe --provision-native-fixture` tạo.
// Chỉ dùng trong CI/QA. Không có dữ liệu thật; mật khẩu dưới đây không phải mật khẩu thật.
const { pbkdf2Sync, createHash } = require('node:crypto');

const PASSWORD = 'synthetic-fixture-secret-1';
const SALT = 'fixture-salt-hak-1';
const THREE = process.env.HAK_FIXTURE_COMPANIES3 === '1'; // khớp kho native ba công ty do HAKDocs.exe --provision-native-fixture tạo
const ROLES = THREE
  ? { qa_install: 'admin', qa_admin: 'admin', qa_a: 'entry', qa_b: 'entry', qa_c: 'entry', qa_viewer: 'view', qa_entry: 'entry' }
  : { qa_install: 'admin', qa_admin: 'admin', qa_viewer: 'view', qa_entry: 'entry' };

function p2Record(secret = PASSWORD, salt = SALT) {
  return { alg: 'p2', iter: 210000, salt, hash: pbkdf2Sync(secret, salt, 210000, 32, 'sha256').toString('hex') };
}
// Bản băm cũ (trước p2): sha256(salt:mật khẩu) rồi 2000 vòng sha256(trước+salt) — giống HAKDocs.VerifyPasswordRecord.
function legacyRecord(secret, salt) {
  const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
  let h = sha(salt + ':' + secret);
  for (let i = 0; i < 2000; i++) h = sha(h + salt);
  return { salt, hash: h };
}
function user(name, role, extra) {
  return {
    id: 'fx-' + name,
    username: name,
    name: 'Thử ' + name,
    stamp: 'stamp-' + name,
    ...(role ? { role } : {}),
    ...p2Record(),
    ...extra,
  };
}
function authState(users) {
  const list = users || Object.keys(ROLES).map((n) => user(n, ROLES[n]));
  return { v: 2, mode: 'account', profileId: list[0].id, users: list, station: { cos: THREE ? ['hak', 'dh', 'qn'] : ['hak', 'dh'] } };
}
async function putAuthState(base, token, state) {
  const h = { 'Content-Type': 'application/json', 'X-HAK-Client': 'documents-v1', 'X-HAK-Token': token };
  const s = await (
    await fetch(base + '/db/session', { method: 'POST', headers: h, body: JSON.stringify({ scope: null, user: 'fixture' }) })
  ).json();
  const r = await fetch(base + '/db/tx', {
    method: 'POST',
    headers: { ...h, 'X-HAK-Session': s.session },
    body: JSON.stringify({
      ops: [{ op: 'put', table: 'kv', row: { key: 'hak.auth.v1', val: JSON.stringify(state), updated_at: Date.now() } }],
    }),
  });
  if (!r.ok) throw new Error('Không ghi được tài khoản giả: ' + r.status + ' ' + (await r.text()));
  await fetch(base + '/db/session/close', { method: 'POST', headers: { ...h, 'X-HAK-Session': s.session }, body: '{}' });
}

if (require.main === module) {
  const [token] = process.argv.slice(2);
  const base = process.env.HAK_DB_URL || 'http://127.0.0.1:' + Number(process.env.HAK_DB_PORT || 31879);
  if (!token) {
    console.error('Dùng: node tools/native-fixture.cjs <mã bảo vệ HAKDocs>');
    process.exit(2);
  }
  putAuthState(base, token, authState()).then(
    () => console.log('Đã ghi tài khoản giả vào cơ sở dữ liệu thử.'),
    (e) => {
      console.error(e.message);
      process.exit(1);
    }
  );
}
module.exports = { PASSWORD, SALT, ROLES, p2Record, legacyRecord, user, authState, putAuthState };
