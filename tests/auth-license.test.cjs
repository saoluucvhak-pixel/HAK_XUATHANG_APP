'use strict';
const test = require('node:test');
const assert = require('node:assert');
const L = require('../app/js/auth-license.js');
const { generate } = require('../tools/recovery-keygen.cjs');
const { issue } = require('../tools/recovery-sign.cjs');

const key = generate();
const machine = 'ABCDEFGH23456789',
  nonce = 'KMNPQRST2345';
const pending = { pub: key.pub, machine, nonce, at: Date.now(), user: 'admin' };
const code = (o) => issue({ privatePem: key.privatePem, request: L.requestCode(machine, nonce), user: 'admin', ...o });

test('mã HAKA4 do HAK ký cho đúng yêu cầu, máy, tài khoản: hợp lệ', async () => {
  assert.strictEqual(await L.verify({ ...pending, code: code() }), '');
});
test('sai tên đăng nhập, sai máy hoặc sai yêu cầu: từ chối', async () => {
  const c = code();
  assert.match(await L.verify({ ...pending, user: 'khac', code: c }), /không khớp/);
  assert.match(await L.verify({ ...pending, machine: 'ZZZZZZZZ23456789', code: c }), /không khớp/);
  assert.match(await L.verify({ ...pending, nonce: 'AAAAAAAAAAAA', code: c }), /không khớp/);
});
test('mã của yêu cầu cũ không dùng được khi đã tạo yêu cầu mới', async () => {
  const old = code();
  assert.match(await L.verify({ ...pending, nonce: 'NEWNEWNEW234', code: old }), /không khớp/);
});
test('mã hết hạn, hạn quá xa và chữ ký giả bị từ chối', async () => {
  assert.match(await L.verify({ ...pending, code: code({ now: Date.now() - 3 * 86400000 }) }), /hết hạn/);
  assert.throws(() => code({ days: 31 }), /Số ngày/);
  const other = generate();
  const forged = issue({ privatePem: other.privatePem, request: L.requestCode(machine, nonce), user: 'admin' });
  assert.match(await L.verify({ ...pending, code: forged }), /không khớp/);
  assert.match(await L.verify({ ...pending, code: code().slice(0, -3) + 'AAA' }), /không khớp|định dạng/);
});
test('chưa có yêu cầu đang chờ, yêu cầu quá hạn, chưa có khóa công khai, sai định dạng', async () => {
  const c = code();
  assert.match(await L.verify({ ...pending, nonce: '', code: c }), /Chưa có yêu cầu/);
  assert.match(await L.verify({ ...pending, at: Date.now() - L.PENDING_MS - 1000, code: c }), /quá hạn/);
  assert.match(await L.verify({ ...pending, pub: null, code: c }), /chưa có khóa công khai/);
  assert.match(await L.verify({ ...pending, code: 'HAK4.abc' }), /định dạng/);
  assert.match(await L.verify({ ...pending, code: '' }), /định dạng/);
});
test('mã yêu cầu sinh ngẫu nhiên đúng độ dài và bảng ký tự', () => {
  const m = L.randomId(16);
  assert.match(m, /^[A-Z2-9]{16}$/);
  assert.match(L.requestCode(m, L.randomId(12)), /^HAK4\.[A-Z2-9]{16}\.[A-Z2-9]{12}$/);
});
