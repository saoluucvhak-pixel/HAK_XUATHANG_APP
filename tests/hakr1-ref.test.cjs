'use strict';
/* HAKR1 / HAKRA1 (đề xuất đã duyệt 7/7): vector vàng bằng khóa thử + ma trận phủ định (LC-18–24, 39, 43–45, 47, 48; TC-49–56, 71). Chỉ kiểm bản tham chiếu. */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../tools/hakr1-ref.cjs');
const { build, keyFromSeed, SEED, fix } = require('../tools/hakr1-make-vectors.cjs');
const V = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/hakr1-vectors.json'), 'utf8'));
const K = keyFromSeed(SEED);

const pinned = Buffer.from(V.pinnedPubB64u, 'base64url');
const ctxFor = (kind, over = {}) => {
  const s = V[kind];
  return {
    pinnedPub: pinned,
    product: V.product,
    machine: V.machine,
    pending: { scope: kind, wire: s.request, state: 'verified' },
    screenScope: kind,
    mst: s.mst,
    acct: s.acct,
    now: V.now,
    clockAnomaly: false,
    consumed: new Set(),
    ...over,
  };
};
const code = (fn) => {
  try {
    fn();
    return 'OK';
  } catch (e) {
    return e.code || 'ERR:' + e.message;
  }
};
const flip = (wire, at) => {
  const i = wire.length - at;
  return wire.slice(0, i) + (wire[i] === 'A' ? 'B' : 'A') + wire.slice(i + 1);
};

test('vector vàng: tệp cố định khớp bản sinh lại (xác định), phạm vi công ty và bản cài đều đạt', () => {
  assert.deepStrictEqual(build(), V);
  for (const kind of ['company', 'install']) {
    const r = R.verifyGrant(V[kind].grant, ctxFor(kind));
    assert.equal(r.ok, true);
    assert.equal(r.grant.scope, kind);
    assert.ok(r.grant.exp - r.grant.iat <= 900);
  }
  assert.equal(R.parseRequest(V.company.request).body.mst, '0401447476');
  assert.equal(R.parseRequest(V.install.request).body.mst, undefined);
});
test('chữ ký / miền chữ ký: sai chữ ký, khóa lạ, chữ ký miền V4 (hak-unlock-v4) đều bị từ chối', () => {
  assert.equal(
    code(() => R.verifyGrant(flip(V.company.grant, 3), ctxFor('company'))),
    'RECOVERY_BAD_SIGNATURE'
  );
  assert.equal(
    code(() => R.verifyGrant(V.otherKeyGrantForCompany, ctxFor('company'))),
    'RECOVERY_UNKNOWN_KEY'
  );
  const bodyB64 = V.company.grant.slice(R.RES_PREFIX.length).split('.')[0];
  const bytes = Buffer.from(bodyB64, 'base64url');
  for (const dom of ['hak-unlock-v4\n', 'hak-setup-v4\n', '']) {
    const sig = crypto.sign(null, Buffer.concat([Buffer.from(dom), bytes]), K.privateKey);
    const w = R.RES_PREFIX + bodyB64 + '.' + R.b64u(sig);
    assert.equal(
      code(() => R.verifyGrant(w, ctxFor('company'))),
      'RECOVERY_BAD_SIGNATURE',
      'miền: ' + JSON.stringify(dom)
    );
  }
});
test('thân phản hồi bị sửa (đổi MST) mà giữ chữ ký → bị từ chối', () => {
  const [b, s] = V.company.grant.slice(R.RES_PREFIX.length).split('.');
  const tampered = Buffer.from(b, 'base64url').toString('utf8').replace('0401447476', '0401447477');
  const w = R.RES_PREFIX + R.b64u(tampered) + '.' + s;
  assert.equal(
    code(() => R.verifyGrant(w, ctxFor('company'))),
    'RECOVERY_BAD_SIGNATURE'
  );
});
test('HAKA4 / HAK4 / tiền tố lạ đưa vào khôi phục: từ chối, không cấp quyền reset (LC-43, hạ cấp)', () => {
  for (const w of ['HAKA4.AAAA', 'HAK4.AAAA', 'HAKR1.' + 'x', '', 'hakra1.abc'])
    assert.equal(
      code(() => R.verifyGrant(w, ctxFor('company'))),
      'RECOVERY_UNSUPPORTED_PREFIX',
      w
    );
  assert.equal(
    code(() => R.parseRequest('HAK4.AAAA')),
    'RECOVERY_UNSUPPORTED_PREFIX'
  );
});
test('chéo phạm vi hai chiều và sai ràng buộc: product, máy, yêu cầu, MST, tài khoản (LC-20, LC-44)', () => {
  assert.equal(
    code(() =>
      R.verifyGrant(V.install.grant, ctxFor('company', { pending: { scope: 'company', wire: V.company.request, state: 'verified' } }))
    ),
    'RECOVERY_REQUEST_MISMATCH'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('install'))),
    'RECOVERY_REQUEST_MISMATCH'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company', { screenScope: 'install' }))),
    'RECOVERY_SCOPE_MISMATCH'
  );
  assert.equal(
    code(() => R.verifyGrant(V.install.grant, ctxFor('install', { screenScope: 'company' }))),
    'RECOVERY_SCOPE_MISMATCH'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company', { product: 'com.hakgroup.luong' }))),
    'RECOVERY_PRODUCT_MISMATCH'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company', { machine: fix('khac', 16) }))),
    'RECOVERY_MACHINE_MISMATCH'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company', { mst: '4000858740' }))),
    'RECOVERY_MST_MISMATCH'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company', { acct: 'ukhac000000000' }))),
    'RECOVERY_ACCOUNT_MISMATCH'
  );
});
test('hai yêu cầu cùng lúc: phản hồi của yêu cầu cũ không khớp pending mới (LC-45)', () => {
  const { v: _v, purpose: _p, ...old } = R.parseRequest(V.company.request).body;
  const newer = R.makeRequest({
    ...old,
    rid: fix('rid-new', 16),
    nonce: fix('nonce-new', 16),
    scope: 'company',
  });
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company', { pending: { scope: 'company', wire: newer, state: 'verified' } }))),
    'RECOVERY_REQUEST_MISMATCH'
  );
  assert.equal(
    code(() =>
      R.verifyGrant(V.company.grant, ctxFor('company', { pending: { scope: 'company', wire: V.company.request, state: 'consumed' } }))
    ),
    'RECOVERY_REQUEST_MISMATCH'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company', { pending: null }))),
    'RECOVERY_REQUEST_MISMATCH'
  );
});
test('thời gian: hết hạn, chưa tới, TTL > 15 phút, đồng hồ bất thường (LC-21, LC-48, TC-52, TC-71)', () => {
  const g = R.verifyGrant(V.company.grant, ctxFor('company')).grant;
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company', { now: g.exp }))),
    'OK',
    'đúng mốc hết hạn vẫn hợp lệ'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company', { now: g.exp + 1 }))),
    'RECOVERY_EXPIRED'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company', { now: g.iat - 121 }))),
    'RECOVERY_NOT_YET_VALID'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company', { now: g.iat - 120 }))),
    'OK',
    'lệch đồng hồ ≤ 120 giây được chấp nhận'
  );
  assert.equal(
    code(() => R.verifyGrant(V.longTtlGrantForCompany, ctxFor('company'))),
    'RECOVERY_TTL_TOO_LONG'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company', { clockAnomaly: true }))),
    'RECOVERY_CLOCK_ANOMALY'
  );
});
test('phát lại: gid đã tiêu thụ bị từ chối; chưa tiêu thụ thì dùng lại được tới khi hết hạn (hủy / crash trước commit)', () => {
  const gid = R.verifyGrant(V.company.grant, ctxFor('company')).grant.gid;
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company', { consumed: new Set([gid]) }))),
    'RECOVERY_REPLAY'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company'))),
    'OK'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant, ctxFor('company'))),
    'OK'
  );
});
test('mã hóa chặt: JSON không chuẩn hóa, trường lạ, base64 có đệm, quá dài, hỏng đều bị từ chối', () => {
  const reqBody = Buffer.from(V.company.request.slice(6), 'base64url').toString('utf8');
  const wrap = (txt) => 'HAKR1.' + R.b64u(txt);
  assert.equal(
    code(() => R.parseRequest(wrap(JSON.stringify(JSON.parse(reqBody), null, 1)))),
    'RECOVERY_MALFORMED',
    'khoảng trắng'
  );
  const rev = JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(reqBody)).reverse()));
  assert.equal(
    code(() => R.parseRequest(wrap(rev))),
    'RECOVERY_MALFORMED',
    'sai thứ tự khóa'
  );
  assert.equal(
    code(() => R.parseRequest(wrap(R.canon({ ...JSON.parse(reqBody), extra: 'x' })))),
    'RECOVERY_MALFORMED',
    'trường lạ'
  );
  assert.equal(
    code(() => R.parseRequest(V.company.request + '=')),
    'RECOVERY_MALFORMED',
    'đệm ='
  );
  assert.equal(
    code(() => R.parseRequest('HAKR1.' + 'A'.repeat(1100))),
    'RECOVERY_MALFORMED',
    'quá dài'
  );
  assert.equal(
    code(() => R.parseRequest('HAKR1.!!!')),
    'RECOVERY_MALFORMED'
  );
  assert.equal(
    code(() => R.verifyGrant(V.company.grant + '.x', ctxFor('company'))),
    'RECOVERY_MALFORMED'
  );
  assert.equal(
    code(() => R.verifyGrant(R.RES_PREFIX + V.company.grant.slice(R.RES_PREFIX.length).replace('.', ''), ctxFor('company'))),
    'RECOVERY_MALFORMED'
  );
});
test('yêu cầu: MST sai / 13 số liền / thiếu ở phạm vi công ty / thừa ở phạm vi bản cài / kiểu số đều bị từ chối', () => {
  const base = R.parseRequest(V.company.request).body;
  const mk = (o) => code(() => R.makeRequest({ ...base, ...o }));
  assert.equal(mk({ scope: 'company', mst: '0401447476' }), 'OK');
  assert.equal(mk({ scope: 'company', mst: '0401447476-001' }), 'OK');
  for (const mst of ['040144747', '0401447476001', '04014474760-01', 4401447476, undefined, ''])
    assert.equal(mk({ scope: 'company', mst }), 'RECOVERY_MALFORMED', String(mst));
  assert.equal(mk({ scope: 'install', mst: '0401447476' }), 'RECOVERY_MALFORMED');
  assert.equal(mk({ scope: 'install', mst: undefined }), 'OK');
  assert.equal(mk({ scope: 'khac' }), 'RECOVERY_MALFORMED');
  assert.equal(mk({ machine: 'ngan' }), 'RECOVERY_MALFORMED');
  assert.equal(mk({ ts: 1.5 }), 'RECOVERY_MALFORMED');
});
test('tương thích V4 (LC-47): app V4 hiện hành từ chối sạch mã HAKR1, không phân tích nhầm thành yêu cầu kích hoạt', () => {
  const L = require('../app/js/auth-license.js');
  assert.throws(() => L.parseRequest(V.company.request), /HAK4/);
  assert.throws(() => L.parseRequest(V.company.grant));
});
