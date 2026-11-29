'use strict';
const test = require('node:test');
const assert = require('node:assert');
const U = require('../app/js/util.js');

test('máy mới nhập gói máy trạm trước khi chọn chế độ: bản ghi hợp lệ', () => {
  const rec = { users: [], station: { cos: ['hak'], at: 1 } };
  assert.doesNotThrow(() => U.validateBackupKey('hak.auth.v1', rec));
});

test('bản ghi chưa có tài khoản nhưng không có phạm vi máy trạm vẫn bị từ chối', () => {
  assert.throws(() => U.validateBackupKey('hak.auth.v1', { users: [] }), /thiếu danh sách tài khoản/);
  assert.throws(() => U.validateBackupKey('hak.auth.v1', { users: [], station: { cos: [] } }), /thiếu danh sách tài khoản/);
});

test('bản ghi chưa chọn chế độ không được mang thêm trường lạ hoặc mã công ty sai', () => {
  assert.throws(() => U.validateBackupKey('hak.auth.v1', { users: [], station: { cos: ['hak'] }, rec: {} }));
  assert.throws(() => U.validateBackupKey('hak.auth.v1', { users: [], station: { cos: [42] } }));
});

test('bản ghi tài khoản: mã máy và yêu cầu khôi phục phải đúng dạng', () => {
  const base = { v: 2, mode: 'single', profileId: 'u1', users: [] };
  const L = require('../app/js/auth-license.js');
  const machine = L.newMachine();
  const ok = { ...base, machine, reset: { wire: L.createRequest(machine), at: 1 } };
  assert.doesNotThrow(() => U.validateBackupKey('hak.auth.v1', ok));
  assert.throws(() => U.validateBackupKey('hak.auth.v1', { ...ok, machine: 'abc' }), /không hợp lệ/);
  assert.throws(() => U.validateBackupKey('hak.auth.v1', { ...ok, reset: { wire: 'x', at: 1 } }), /không hợp lệ/);
  assert.throws(() => U.validateBackupKey('hak.auth.v1', { ...ok, reset: { wire: ok.reset.wire } }), /không hợp lệ/);
});
