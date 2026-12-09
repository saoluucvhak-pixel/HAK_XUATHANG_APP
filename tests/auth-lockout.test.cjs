/* Khóa thử sai đăng nhập BỀN (TC-39, chuẩn V3.3 mục 08): sống qua tải lại, tăng dần, xóa khi đúng, không nằm trong sao lưu. */
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
global.window = global;
if (!global.crypto) global.crypto = require('node:crypto').webcrypto;
const mem = new Map();
let failWrites = false;
global.HAK = {
  Store: {
    get: (k, d) => {
      try {
        return mem.has(k) ? JSON.parse(mem.get(k)) : d;
      } catch (e) {
        return d; // như HAK.Store.get thật: dữ liệu hỏng → giá trị mặc định
      }
    },
    set: (k, v) => {
      if (failWrites) return false;
      mem.set(k, JSON.stringify(v));
      return true;
    },
    keys: () => [...mem.keys()],
  },
};
global.document = { querySelector: () => null, addEventListener() {} };
const load = () => {
  delete require.cache[require.resolve('../app/js/auth.js')];
  require('../app/js/auth.js');
  return HAK.Auth;
};
const fail = (A, n) => {
  for (let i = 0; i < n; i++) assert.throws(() => A._rejected('sai'), /sai/);
};

test('4 lần sai chưa khóa; lần thứ 5 khóa và vẫn khóa sau khi "tải lại" (nạp lại module)', () => {
  mem.clear();
  let A = load();
  fail(A, 4);
  assert.doesNotThrow(() => A._checkAttempts());
  fail(A, 1);
  assert.throws(() => A._checkAttempts(), /Sai nhiều lần/);
  A = load(); // tải lại trang: bộ nhớ biến mất, khóa còn trong kho cục bộ
  assert.throws(() => A._checkAttempts(), /Sai nhiều lần/);
});
test('khóa tăng dần, có trần 15 phút; đồng hồ lùi không kéo dài quá trần', () => {
  mem.clear();
  const A = load();
  const now = Date.now();
  fail(A, 5);
  const u1 = JSON.parse(mem.get(A.LOCKOUT_KEY)).b['*'].until - now;
  assert.ok(u1 >= 29000 && u1 <= 31000, 'vòng 1 ≈ 30s');
  fail(A, 5);
  const u2 = JSON.parse(mem.get(A.LOCKOUT_KEY)).b['*'].until - now;
  assert.ok(u2 >= 59000 && u2 <= 61000, 'vòng 2 ≈ 60s');
  mem.set(A.LOCKOUT_KEY, JSON.stringify({ v: 2, b: { '*': { fails: 0, rounds: 9, until: now + 10 * 86400000 } } })); // đồng hồ bị lùi nhiều ngày
  assert.throws(
    () => A._checkAttempts(),
    (e) => /Sai nhiều lần/.test(e.message) && +/(\d+) giây/.exec(e.message)[1] <= 900
  );
});
test('đúng mật khẩu xóa đếm sai và khóa; kho hỏng/không ghi được thì từ chối an toàn', () => {
  mem.clear();
  const A = load();
  fail(A, 5);
  assert.throws(() => A._checkAttempts());
  A._clearAttempts();
  assert.doesNotThrow(() => A._checkAttempts());
  failWrites = true;
  assert.throws(() => A._rejected('sai'), /Không lưu được trạng thái khóa/);
  failWrites = false;
});
test('khóa đăng nhập thuộc máy: không vào sao lưu và gói khôi phục không ghi đè được', () => {
  const src = fs.readFileSync(path.join(__dirname, '../app/js/backup.js'), 'utf8');
  assert.match(src, /!\[LAST_KEY,[^\]]*LOCKOUT_KEY[^\]]*\]\.includes\(k\)/); // export
  assert.match(src, /const canUndoKey = \(k\)[\s\S]*?\[[^\]]*LOCKOUT_KEY[^\]]*\]\.includes\(k\)/);
  assert.match(src, /if \(canUndoKey\(k\)\) keys\[k\]/); // snapshot
  assert.match(src, /if \(!canUndoKey\(k\)/); // undo
  assert.match(src, /k === LOCKOUT_KEY \|\| k === LICENSE_KEY\) continue/);
});

test('khóa riêng từng tài khoản: khóa u:a không khóa u:b; kể cả tên không tồn tại cũng có nhóm riêng', () => {
  mem.clear();
  const A = load();
  for (let i = 0; i < 5; i++) assert.throws(() => A._rejected('sai', 'u:a'));
  assert.throws(() => A._checkAttempts('u:a'), /Sai nhiều lần/);
  assert.doesNotThrow(() => A._checkAttempts('u:b'));
  assert.doesNotThrow(() => A._checkAttempts());
  A._clearAttempts('u:a');
  assert.doesNotThrow(() => A._checkAttempts('u:a'));
  assert.deepEqual(JSON.parse(mem.get(A.LOCKOUT_KEY)).b, {}, 'xóa hết thì không còn nhóm rỗng');
});
test('dạng khóa phẳng cũ vẫn đọc được (nhóm *); số liệu hỏng không làm app lỗi', () => {
  mem.clear();
  let A = load();
  mem.set(A.LOCKOUT_KEY, JSON.stringify({ fails: 0, rounds: 1, until: Date.now() + 20000 }));
  assert.throws(() => A._checkAttempts(), /Sai nhiều lần/);
  mem.set(A.LOCKOUT_KEY, JSON.stringify({ v: 2, b: { '*': { fails: 'x', until: 'y' } } }));
  assert.doesNotThrow(() => A._checkAttempts());
  mem.set(A.LOCKOUT_KEY, 'rác');
  A = load();
  assert.doesNotThrow(() => A._checkAttempts());
});
test('giới hạn 100 nhóm: nhóm mới vẫn ghi được, nhóm khóa lâu nhất được giữ', () => {
  mem.clear();
  const A = load();
  for (let i = 0; i < 5; i++) assert.throws(() => A._rejected('sai', 'u:keep'));
  for (let i = 0; i < 150; i++) assert.throws(() => A._rejected('sai', 'u:x' + i));
  const b = JSON.parse(mem.get(A.LOCKOUT_KEY)).b;
  assert.ok(Object.keys(b).length <= 100);
  assert.ok(b['u:keep'], 'nhóm đang bị khóa được giữ');
});

test('dữ liệu khóa sai cấu trúc: KHÔNG coi là chưa có khóa — tạm khóa 15 phút rồi tự lành (đóng an toàn)', () => {
  for (const bad of ['"rác"', '123', '[1,2]', '{"v":2,"b":"x"}', '{"v":2,"b":{"u:a":5}}']) {
    mem.clear();
    const A = load();
    mem.set(A.LOCKOUT_KEY, bad);
    assert.throws(() => A._checkAttempts('u:a'), /bị hỏng nên tạm khóa 15 phút/, bad);
    const healed = JSON.parse(mem.get(A.LOCKOUT_KEY));
    assert.equal(healed.v, 2, 'đã ghi bản lành');
    assert.throws(() => A._checkAttempts('u:b'), /Sai nhiều lần/, 'vẫn khóa trong 15 phút, không bị xóa im lặng');
    assert.ok(healed.b['!heal'].until - Date.now() > 14 * 60000);
  }
});
test('khóa rỗng / chưa có / dạng phẳng cũ hợp lệ không bị coi là hỏng', () => {
  for (const ok of [undefined, '{}', '{"fails":0,"rounds":0,"until":0}']) {
    mem.clear();
    const A = load();
    if (ok !== undefined) mem.set(A.LOCKOUT_KEY, ok);
    assert.doesNotThrow(() => A._checkAttempts('u:a'));
  }
});
