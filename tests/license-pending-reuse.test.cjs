'use strict';
/* Yêu cầu HAK4 đang chờ được giữ khi đóng/mở lại hộp thoại cấp phép; yêu cầu hết hạn, sai máy, sai khóa, hỏng hoặc đã hoàn thành thì không dùng lại. */
const test = require('node:test');
const assert = require('node:assert');

global.HAK = {};
const L = require('../app/js/auth-license.js');
global.HAK.AuthLicense = L;
require('../app/js/license.js');
const Lic = global.HAK.License;

async function fresh(machine) {
  const kp = await L.newKeyPair();
  return { wire: L.createRequest(machine, kp.x), x: kp.x, d: kp.d };
}

test('yêu cầu còn hợp lệ được giữ nguyên (dương)', async () => {
  const machine = L.newMachine();
  const f = await fresh(machine);
  const now = Date.now();
  const st = { machine, pending: { ...f, at: now - 1000 } };
  assert.strictEqual(Lic.reusablePending(st, now), f.wire);
  assert.strictEqual(Lic.reusablePending(st, now + L.PENDING_MS - 2000), f.wire, 'sát hạn vẫn dùng được');
});

test('không dùng lại yêu cầu hết hạn, sai máy, sai khóa, thiếu khóa riêng, hỏng, hoặc đã hoàn thành (âm)', async () => {
  const machine = L.newMachine();
  const f = await fresh(machine);
  const now = Date.now();
  const ok = { machine, pending: { ...f, at: now } };
  assert.strictEqual(Lic.reusablePending({ machine, pending: { ...f, at: now - L.PENDING_MS - 1000 } }, now), null, 'hết hạn');
  assert.strictEqual(Lic.reusablePending({ machine, pending: { ...f, at: now + 60000 } }, now), null, 'đồng hồ lùi / thời điểm tương lai');
  assert.strictEqual(Lic.reusablePending({ machine: L.newMachine(), pending: ok.pending }, now), null, 'sai thiết bị');
  const other = await fresh(machine);
  assert.strictEqual(
    Lic.reusablePending({ machine, pending: { ...f, x: other.x, at: now } }, now),
    null,
    'khóa công khai không khớp khóa riêng'
  );
  assert.strictEqual(Lic.reusablePending({ machine, pending: { wire: f.wire, x: f.x, at: now } }, now), null, 'mất khóa riêng');
  assert.strictEqual(Lic.reusablePending({ machine, pending: { ...f, wire: 'HAK4.hong', at: now } }, now), null, 'yêu cầu hỏng');
  const body = JSON.parse(Buffer.from(f.wire.slice(5), 'base64url').toString('utf8'));
  const foreign = 'HAK4.' + Buffer.from(JSON.stringify({ ...body, product: 'com.khac.sanpham' })).toString('base64url');
  assert.strictEqual(Lic.reusablePending({ machine, pending: { ...f, wire: foreign, at: now } }, now), null, 'sai sản phẩm');
  assert.strictEqual(Lic.reusablePending({ machine }, now), null, 'đã hoàn thành (không còn pending)');
  assert.strictEqual(Lic.reusablePending(null, now), null);
  assert.strictEqual(Lic.reusablePending({ pending: ok.pending }, now), null, 'chưa có mã máy');
});
