'use strict';
const test = require('node:test');
const assert = require('node:assert');
const L = require('../app/js/auth-license.js');
const { generateIssuer, issue } = require('../tools/license-issuer-sim.cjs');

const issuer = generateIssuer();
const machine = L.newMachine();
const wire = L.createRequest(machine);
const pending = { pub: issuer.pub, wire, machine, at: Date.now() };
const grant = (o) => issue({ privateKey: issuer.privateKey, wire, ...o });
const check = (o) => L.verify({ ...pending, ...o });

test('yêu cầu HAK4 đúng định dạng của HTML cấp phép (product, machine 16 byte, nonce 16 byte, key 32 byte)', () => {
  const r = L.parseRequest(wire);
  assert.strictEqual(r.product, 'com.hakgroup.xuathang');
  assert.strictEqual(r.machine, machine);
  assert.strictEqual(L.fromBase64Url(r.nonce, 16).length, 16);
  assert.strictEqual(L.fromBase64Url(r.key, 32).length, 32);
  assert.notStrictEqual(L.createRequest(machine), wire, 'mỗi yêu cầu mới có nonce khác');
});
test('mã HAKA4 và file .haksetup do HAK ký cho đúng yêu cầu: hợp lệ', async () => {
  const g = grant();
  assert.strictEqual(await check({ code: g.code, setup: g.setup }), '');
  assert.strictEqual(await check({ code: g.code, setup: JSON.stringify(g.setup) }), '');
});
test('thiếu hoặc sai file .haksetup bị từ chối', async () => {
  const g = grant();
  assert.match(await check({ code: g.code, setup: null }), /Chọn file \.haksetup/);
  assert.match(await check({ code: g.code, setup: { ...g.setup, format: 'khac' } }), /Chọn file \.haksetup/);
  const tampered = { ...g.setup, body: g.setup.body.slice(0, -2) + 'AA' };
  assert.match(await check({ code: g.code, setup: tampered }), /không do HAK cấp|không đọc được|không đúng định dạng/);
});
test('mã của yêu cầu khác hoặc của khóa giả bị từ chối', async () => {
  const g = grant();
  const other = L.createRequest(machine);
  const forOther = issue({ privateKey: issuer.privateKey, wire: other });
  assert.match(await check({ code: forOther.code, setup: g.setup }), /không khớp yêu cầu/);
  assert.match(await check({ code: g.code, setup: forOther.setup }), /yêu cầu khác|không do HAK/);
  const fake = generateIssuer();
  const forged = issue({ privateKey: fake.privateKey, wire });
  assert.match(await check({ code: forged.code, setup: forged.setup }), /không khớp yêu cầu/);
});
test('giấy phép hết hạn hoặc cấp ở tương lai bị từ chối', async () => {
  const now = Math.floor(Date.now() / 1000);
  const old = grant({ issuedAt: now - 7200, expiresAt: now - 3600 });
  assert.match(await check({ code: old.code, setup: old.setup }), /hết hạn/);
  const future = grant({ issuedAt: now + 5 * 86400, expiresAt: now + 9 * 86400 });
  assert.match(await check({ code: future.code, setup: future.setup }), /tương lai/);
});
test('yêu cầu chờ: thiếu, quá hạn, sai máy; thiếu khóa công khai; sai định dạng mã', async () => {
  const g = grant();
  assert.match(await check({ wire: '', code: g.code, setup: g.setup }), /Chưa có yêu cầu/);
  assert.match(await check({ at: Date.now() - L.PENDING_MS - 1000, code: g.code, setup: g.setup }), /quá hạn/);
  assert.match(await check({ machine: L.newMachine(), code: g.code, setup: g.setup }), /không thuộc máy này/);
  assert.match(await check({ pub: null, code: g.code, setup: g.setup }), /chưa có khóa công khai/);
  assert.match(await check({ code: 'HAK4.abc', setup: g.setup }), /không đúng định dạng/);
  assert.match(await check({ code: '', setup: g.setup }), /không đúng định dạng/);
  assert.match(
    await check({ pub: { kty: 'OKP', crv: 'Ed25519', x: 'abc' }, code: g.code, setup: g.setup }),
    /không đúng định dạng|không hợp lệ/
  );
});

test('khóa công khai đã cài trong app là khóa Ed25519 hợp lệ (32 byte), không chứa thành phần khóa riêng', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '../app/js/recovery-key.js'), 'utf8');
  const sandbox = { window: {} };
  new Function('window', src)(sandbox.window);
  const pub = sandbox.window.HAK_RECOVERY_PUB;
  assert.ok(pub, 'đã cài khóa công khai');
  assert.deepStrictEqual(Object.keys(pub).sort(), ['crv', 'kty', 'x']);
  assert.strictEqual(pub.kty, 'OKP');
  assert.strictEqual(pub.crv, 'Ed25519');
  assert.strictEqual(L.fromBase64Url(pub.x, 32).length, 32);
  // Khóa lạ ký giả không được chấp nhận bằng khóa đã cài.
  const g = generateIssuer();
  const forged = issue({ privateKey: g.privateKey, wire });
  assert.match(await L.verify({ ...pending, pub, code: forged.code, setup: forged.setup }), /không khớp yêu cầu/);
});
