'use strict';
/* Ma trận quyền mục 08 (TC-09, TC-10): mặc định từ chối, đúng từng ô của bảng, quản trị cuối được bảo vệ. */
const test = require('node:test');
const assert = require('node:assert');
global.HAK = {};
const P = require('../app/js/permissions.js');

const TABLE = {
  // quyền: [admin, entry, view, single]
  'report.read': [1, 1, 1, 1],
  'biz.write': [1, 1, 0, 1],
  'backup.run': [1, 1, 0, 1],
  'config.paths': [1, 0, 0, 1],
  'data.restore': [1, 0, 0, 1],
  'period.close': [1, 0, 0, 1],
  'license.update': [1, 0, 0, 1],
  'templates.manage': [1, 0, 0, 1],
  'users.manage': [1, 0, 0, 0],
  'auth.mode': [1, 0, 0, 1],
  'company.add': [1, 0, 0, 1],
};
test('đúng từng ô của bảng quyền (admin / entry / view / single)', () => {
  for (const [perm, row] of Object.entries(TABLE))
    ['admin', 'entry', 'view', 'single'].forEach((role, i) => assert.equal(P.can(role, perm), !!row[i], role + ' ' + perm));
  assert.deepEqual(Object.keys(P.MATRIX).sort(), Object.keys(TABLE).sort(), 'không có quyền ngoài bảng');
});
test('mặc định từ chối: quyền lạ, vai trò lạ, rỗng, tên đặc biệt', () => {
  for (const role of [undefined, null, '', 'staff', 'root', 'ADMIN', '__proto__']) assert.equal(P.can(role, 'biz.write'), false);
  for (const perm of ['', 'x', undefined, '__proto__', 'constructor', 'toString', 'hasOwnProperty'])
    assert.equal(P.can('admin', perm), false);
});
test('step-up cho mọi thao tác nhạy cảm; đọc / ghi nghiệp vụ thường / sao lưu thì không', () => {
  for (const p of ['config.paths', 'data.restore', 'license.update', 'users.manage', 'auth.mode', 'company.add'])
    assert.ok(P.needsStepUp(p), p);
  for (const p of ['report.read', 'biz.write', 'backup.run', 'period.close']) assert.equal(P.needsStepUp(p), false, p);
});
test('tài khoản cũ chưa khai vai trò = admin; vai trò hợp lệ giữ nguyên; vai trò lạ (staff, root…) = không có quyền', () => {
  assert.equal(P.roleOf({}), 'admin');
  assert.equal(P.roleOf({ role: 'view' }), 'view');
  assert.equal(P.roleOf({ role: 'entry' }), 'entry');
  assert.equal(P.roleOf({ role: 'staff' }), null);
  assert.equal(P.roleOf({ role: 'root' }), null);
  assert.equal(P.roleOf(null), null);
  assert.equal(P.can(P.roleOf({ role: 'staff' }), 'report.read'), false);
  assert.ok(P.isRole('view') && !P.isRole('staff'));
});
test('LAST_ADMIN_PROTECTED trên danh sách kết quả', () => {
  const a = { id: 'a', role: 'admin' },
    b = { id: 'b', role: 'admin' },
    e = { id: 'e', role: 'entry' };
  assert.equal(P.lastAdminProblem([a, e]), null);
  assert.equal(P.lastAdminProblem([a, b]), null);
  assert.equal(P.lastAdminProblem([{ ...a, disabled: true }, e]), 'LAST_ADMIN_PROTECTED', 'vô hiệu admin cuối');
  assert.equal(P.lastAdminProblem([{ ...a, role: 'view' }, e]), 'LAST_ADMIN_PROTECTED', 'hạ quyền admin cuối');
  assert.equal(P.lastAdminProblem([e]), 'LAST_ADMIN_PROTECTED', 'xóa admin cuối');
  assert.equal(P.lastAdminProblem([]), 'LAST_ADMIN_PROTECTED');
  assert.equal(P.lastAdminProblem([{ ...a, disabled: true }, b]), null, 'còn admin khác đang hoạt động');
});
