'use strict';
/* app/js/recovery.js (bản chạy trong app) phải cho kết quả GIỐNG HỆT bản tham chiếu tools/hakr1-ref.cjs trên cùng vector vàng và ca phủ định. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
global.window = global;
if (!global.crypto) global.crypto = require('node:crypto').webcrypto; // Node 18 chưa có crypto toàn cục (trình duyệt và Node ≥ 19 có)
global.HAK = {};
const A = require('../app/js/recovery.js');
const R = require('../tools/hakr1-ref.cjs');
const V = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/hakr1-vectors.json'), 'utf8'));
const { fix } = require('../tools/hakr1-make-vectors.cjs');

const pinned = new Uint8Array(Buffer.from(V.pinnedPubB64u, 'base64url'));
const pinnedBuf = Buffer.from(V.pinnedPubB64u, 'base64url');
const mk = (kind, over = {}) => {
  const s = V[kind];
  return {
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
const codeA = async (w, ctx) => {
  try {
    await A.verifyGrant(w, { pinnedPub: pinned, ...ctx });
    return 'OK';
  } catch (e) {
    return e.code || 'ERR:' + e.message;
  }
};
const codeR = (w, ctx) => {
  try {
    R.verifyGrant(w, { pinnedPub: pinnedBuf, ...ctx });
    return 'OK';
  } catch (e) {
    return e.code || 'ERR:' + e.message;
  }
};
test('mọi ca: bản trong app và bản tham chiếu cho CÙNG kết quả (vàng + phủ định)', async () => {
  const g = R.verifyGrant(V.company.grant, { pinnedPub: pinnedBuf, ...mk('company') }).grant;
  const flip = (w) => w.slice(0, -3) + (w.at(-3) === 'A' ? 'B' : 'A') + w.slice(-2);
  const cases = [
    [V.company.grant, mk('company')],
    [V.install.grant, mk('install')],
    [flip(V.company.grant), mk('company')],
    [V.otherKeyGrantForCompany, mk('company')],
    [V.longTtlGrantForCompany, mk('company')],
    [V.install.grant, mk('company')],
    [V.company.grant, mk('install')],
    [V.company.grant, mk('company', { screenScope: 'install' })],
    [V.company.grant, mk('company', { product: 'com.hakgroup.luong' })],
    [V.company.grant, mk('company', { machine: fix('khac', 16) })],
    [V.company.grant, mk('company', { mst: '4000858740' })],
    [V.company.grant, mk('company', { acct: 'ukhac000000000' })],
    [V.company.grant, mk('company', { now: g.exp })],
    [V.company.grant, mk('company', { now: g.exp + 1 })],
    [V.company.grant, mk('company', { now: g.iat - 121 })],
    [V.company.grant, mk('company', { now: g.iat - 120 })],
    [V.company.grant, mk('company', { clockAnomaly: true })],
    [V.company.grant, mk('company', { consumed: new Set([g.gid]) })],
    [V.company.grant, mk('company', { pending: { scope: 'company', wire: V.company.request, state: 'consumed' } })],
    [V.company.grant, mk('company', { pending: null })],
    ['HAKA4.AAAA', mk('company')],
    ['HAK4.AAAA', mk('company')],
    ['', mk('company')],
    [V.company.grant + '.x', mk('company')],
    [R.RES_PREFIX + V.company.grant.slice(R.RES_PREFIX.length).replace('.', ''), mk('company')],
    [V.company.grant + '=', mk('company')],
  ];
  for (const [w, ctx] of cases) {
    const ctxA = { ...ctx, consumed: new Set(ctx.consumed || []) };
    assert.equal(await codeA(w, ctxA), codeR(w, { ...ctx, consumed: new Set(ctx.consumed || []) }), 'khác nhau: ' + String(w).slice(0, 24));
  }
  assert.equal(await codeA(V.company.grant, mk('company')), 'OK');
});
test('yêu cầu: tạo / phân tích trong app trùng byte với bản tham chiếu; ca sai bị từ chối như nhau', () => {
  const body = R.parseRequest(V.company.request).body;
  const { v, purpose, ...input } = body;
  assert.ok(v === 1 && purpose === 'recovery');
  assert.equal(A.makeRequest(input), V.company.request, 'cùng chuỗi byte');
  assert.deepEqual(A.parseRequest(V.install.request).body, R.parseRequest(V.install.request).body);
  const bad = [
    { ...input, mst: '040144747' },
    { ...input, mst: 4401447476 },
    { ...input, scope: 'install' },
    { ...input, machine: 'ngan' },
    { ...input, ts: 1.5 },
  ];
  for (const b of bad) {
    const a = (() => {
      try {
        A.makeRequest(b);
        return 'OK';
      } catch (e) {
        return e.code;
      }
    })();
    const r = (() => {
      try {
        R.makeRequest(b);
        return 'OK';
      } catch (e) {
        return e.code;
      }
    })();
    assert.equal(a, r);
    assert.equal(a, 'RECOVERY_MALFORMED');
  }
});
test('cờ capability mặc định TẮT; thông báo tiếng Việt cho từng mã, không lộ chi tiết', () => {
  assert.equal(A.enabled(), false);
  global.HAK_RECOVERY_V1 = true;
  assert.equal(A.enabled(), true);
  delete global.HAK_RECOVERY_V1;
  for (const c of ['RECOVERY_REPLAY', 'RECOVERY_EXPIRED', 'RECOVERY_UNSUPPORTED_PREFIX', 'RECOVERY_MST_MISMATCH'])
    assert.match(A.message({ code: c }), /[a-zà-ỹ]/i);
  assert.match(A.message(new Error('x')), /Không xác minh được/);
});
