'use strict';
/* Lược đồ hak.auth.v1 nhiều tài khoản + vai trò + Quản trị bản cài (B4): chấp nhận hợp lệ, từ chối hỏng, LAST_ADMIN_PROTECTED khi nạp. */
const test = require('node:test');
const assert = require('node:assert');
global.window = global;
global.HAK = {};
require('../app/js/util.js');
const V = (v) => HAK.Util.validateBackupKey('hak.auth.v1', v);
const H = 'a'.repeat(64);
const user = (id, extra) => ({ id, username: id, name: 'Tên ' + id, salt: 'x', hash: H, stamp: 's' + id, ...extra });
const base = (users, extra) => ({ v: 2, mode: 'account', profileId: 'p1', users, ...extra });

test('hợp lệ: một tài khoản cũ không có vai trò; nhiều tài khoản đủ vai trò', () => {
  assert.doesNotThrow(() => V(base([user('p1')])));
  assert.doesNotThrow(() =>
    V(base([user('p1'), user('e1', { role: 'entry' }), user('v1', { role: 'view' }), user('a2', { role: 'admin' })]))
  );
  assert.doesNotThrow(() => V(base([user('p1')], { install: { salt: 'y', hash: H, stamp: 'i1' } })));
});
test('từ chối: vai trò lạ, trùng id / tên đăng nhập, chính không phải users[0], quá 50, hỏng xác thực', () => {
  assert.throws(() => V(base([user('p1'), user('s1', { role: 'staff' })])));
  assert.throws(() => V(base([user('p1'), user('e1', { role: 'root' })])));
  assert.throws(() => V(base([user('p1'), user('p1', { username: 'khac' })])), 'trùng id');
  assert.throws(() => V(base([user('p1'), user('e1', { username: 'P1' })])), 'trùng tên đăng nhập (không phân biệt hoa thường)');
  assert.throws(() => V(base([user('e1', { role: 'admin' }), user('p1')])), 'users[0] phải là profileId');
  assert.throws(() => V(base(Array.from({ length: 51 }, (_, i) => user(i ? 'u' + i : 'p1')))));
  assert.throws(() => V(base([user('p1', { hash: 'zz' })])));
  assert.throws(() => V(base([user('p1'), user('e1', { disabled: 'yes' })])));
});
test('LAST_ADMIN_PROTECTED khi nạp: phải còn ≥ 1 Quản trị đang hoạt động', () => {
  assert.throws(() => V(base([user('p1', { role: 'view' }), user('e1', { role: 'entry' })])));
  assert.throws(() => V(base([user('p1', { disabled: true }), user('e1', { role: 'entry' })])));
  assert.doesNotThrow(() => V(base([user('p1', { disabled: true }), user('a2', { role: 'admin' })])));
});
test('Quản trị bản cài hỏng bị từ chối; chế độ một người giữ tài khoản cũ ở archivedUsers', () => {
  assert.throws(() => V(base([user('p1')], { install: { salt: 'y', hash: 'bad', stamp: 'i1' } })));
  assert.throws(() => V(base([user('p1')], { install: { salt: 'y', hash: H } })), 'thiếu stamp');
  assert.doesNotThrow(() =>
    V({ v: 2, mode: 'single', profileId: 'p1', users: [], archivedUsers: [user('p1'), user('e1', { role: 'entry' })] })
  );
  assert.throws(() => V({ v: 2, mode: 'single', profileId: 'p1', users: [], archivedUsers: 'x' }));
});
