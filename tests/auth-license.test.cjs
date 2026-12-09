'use strict';
const test = require('node:test');
const assert = require('node:assert');
const L = require('../app/js/auth-license.js');
const { generateIssuer, issue } = require('../tools/license-issuer-sim.cjs');

const issuer = generateIssuer();
const company = { TenCty: 'Công ty TNHH Thử Nghiệm', DiaChi: '1 Đường A, Đà Nẵng', MST: '0401447476', SDT: '0905000000' };

async function fresh() {
  const machine = L.newMachine();
  const kp = await L.newKeyPair();
  const wire = L.createRequest(machine, kp.x);
  return { machine, kp, wire, pending: { pub: issuer.pub, wire, machine, at: Date.now(), priv: kp } };
}
const grant = (f, o) => issue({ privateKey: issuer.privateKey, wire: f.wire, company, ...o });

test('yêu cầu HAK4 đúng định dạng của HTML cấp phép (product, machine 16 byte, nonce 16 byte, key X25519 32 byte)', async () => {
  const f = await fresh();
  const r = L.parseRequest(f.wire);
  assert.strictEqual(r.product, 'com.hakgroup.xuathang');
  assert.strictEqual(r.machine, f.machine);
  assert.strictEqual(r.key, f.kp.x);
  assert.notStrictEqual(L.createRequest(f.machine, f.kp.x), f.wire, 'mỗi yêu cầu mới có nonce khác');
});

test('mã HAKA4 + file .haksetup hợp lệ: giải mã được thông tin công ty, hạn dùng', async () => {
  const f = await fresh();
  const g = grant(f);
  const r = await L.openGrant({ ...f.pending, code: g.code, setup: g.setup });
  assert.strictEqual(r.reason, '');
  assert.deepStrictEqual(r.grant.company, { ...company });
  assert.ok(r.grant.expiresAt > Date.now() / 1000);
  assert.strictEqual(await L.verify({ ...f.pending, code: g.code, setup: JSON.stringify(g.setup) }), '');
});

test('LC-03: yêu cầu và giấy phép của sản phẩm khác bị từ chối', async () => {
  const f = await fresh();
  const request = { ...L.parseRequest(f.wire), product: 'com.hakgroup.sanpham-thu' };
  const wire = 'HAK4.' + Buffer.from(JSON.stringify(request)).toString('base64url');
  const wrong = grant(f, { wire });
  const good = grant(f);
  assert.match(await L.verify({ ...f.pending, ...wrong, wire }), /không thuộc máy này/);
  assert.match(await L.verify({ ...f.pending, ...wrong }), /không khớp yêu cầu/);
  assert.match(await L.verify({ ...f.pending, code: good.code, setup: wrong.setup }), /thuộc yêu cầu khác/);
});

test('khóa riêng khác (máy khác / yêu cầu cũ) không giải mã được thông tin công ty', async () => {
  const f = await fresh();
  const g = grant(f);
  const other = await L.newKeyPair();
  const r = await L.openGrant({ ...f.pending, priv: other, code: g.code, setup: g.setup });
  assert.match(r.reason, /Không giải mã được/);
});

test('giấy phép không kèm thông tin công ty, hoặc MST sai định dạng: từ chối', async () => {
  const f = await fresh();
  const empty = grant(f, { company: {} });
  assert.match((await L.openGrant({ ...f.pending, code: empty.code, setup: empty.setup })).reason, /không có thông tin công ty hợp lệ/);
  const bad = grant(f, { company: { ...company, MST: '12345' } });
  assert.match((await L.openGrant({ ...f.pending, code: bad.code, setup: bad.setup })).reason, /không có thông tin công ty hợp lệ/);
  const branch = grant(f, { company: { ...company, MST: '0401447476-001' } });
  assert.strictEqual((await L.openGrant({ ...f.pending, code: branch.code, setup: branch.setup })).reason, '');
  const long = grant(f, { company: { ...company, MST: '0401447476001' } });
  const r13 = await L.openGrant({ ...f.pending, code: long.code, setup: long.setup });
  assert.strictEqual(r13.reason, '');
  assert.strictEqual(r13.grant.company.MST, '0401447476-001', 'MST 13 số liền chuẩn hóa thành 10 số-3 số');
});

test('thiếu hoặc sai file .haksetup bị từ chối', async () => {
  const f = await fresh();
  const g = grant(f);
  assert.match(await L.verify({ ...f.pending, code: g.code, setup: null }), /Chọn file \.haksetup/);
  assert.match(await L.verify({ ...f.pending, code: g.code, setup: { ...g.setup, format: 'khac' } }), /Chọn file \.haksetup/);
  const tampered = { ...g.setup, body: g.setup.body.slice(0, -2) + 'AA' };
  assert.match(await L.verify({ ...f.pending, code: g.code, setup: tampered }), /không do HAK cấp|không đọc được|không đúng định dạng/);
});

test('mã của yêu cầu khác hoặc của khóa giả bị từ chối', async () => {
  const f = await fresh();
  const g = grant(f);
  const other = await fresh();
  const forOther = issue({ privateKey: issuer.privateKey, wire: other.wire, company });
  assert.match(await L.verify({ ...f.pending, code: forOther.code, setup: g.setup }), /không khớp yêu cầu/);
  assert.match(await L.verify({ ...f.pending, code: g.code, setup: forOther.setup }), /yêu cầu khác|không do HAK/);
  const fake = generateIssuer();
  const forged = issue({ privateKey: fake.privateKey, wire: f.wire, company });
  assert.match(await L.verify({ ...f.pending, code: forged.code, setup: forged.setup }), /không khớp yêu cầu/);
});

test('giấy phép hết hạn hoặc cấp ở tương lai bị từ chối', async () => {
  const f = await fresh();
  const now = Math.floor(Date.now() / 1000);
  const old = grant(f, { issuedAt: now - 7200, expiresAt: now - 3600 });
  assert.match(await L.verify({ ...f.pending, code: old.code, setup: old.setup }), /hết hạn/);
  const future = grant(f, { issuedAt: now + 5 * 86400, expiresAt: now + 9 * 86400 });
  assert.match(await L.verify({ ...f.pending, code: future.code, setup: future.setup }), /tương lai/);
});

test('yêu cầu chờ: thiếu, quá hạn, sai máy; thiếu khóa công khai; sai định dạng mã', async () => {
  const f = await fresh();
  const g = grant(f);
  assert.match(await L.verify({ ...f.pending, wire: '', code: g.code, setup: g.setup }), /Chưa có yêu cầu/);
  assert.match(await L.verify({ ...f.pending, at: Date.now() - L.PENDING_MS - 1000, code: g.code, setup: g.setup }), /quá hạn/);
  assert.match(await L.verify({ ...f.pending, machine: L.newMachine(), code: g.code, setup: g.setup }), /không thuộc máy này/);
  assert.match(await L.verify({ ...f.pending, pub: null, code: g.code, setup: g.setup }), /chưa có khóa công khai/);
  assert.match(await L.verify({ ...f.pending, code: 'HAK4.abc', setup: g.setup }), /không đúng định dạng/);
  assert.match(await L.verify({ ...f.pending, code: '', setup: g.setup }), /không đúng định dạng/);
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
  const f = await fresh();
  const forged = grant(f);
  assert.match(await L.verify({ ...f.pending, pub, code: forged.code, setup: forged.setup }), /không khớp yêu cầu/);
});
