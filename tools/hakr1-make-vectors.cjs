'use strict';
// Sinh bộ vector vàng HAKR1 bằng KHÓA THỬ cố định (CHỈ DÙNG KIỂM THỬ; không phải khóa của HAK). Ghi tests/fixtures/hakr1-vectors.json.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const R = require('./hakr1-ref.cjs');

const SEED = Buffer.from('HAKR1-TEST-ONLY-KEY-DO-NOT-USE!!'.slice(0, 32), 'utf8'); // 32 byte
const OTHER_SEED = Buffer.from('HAKR1-OTHER-TEST-KEY-NOT-PINNED!'.slice(0, 32), 'utf8');
function keyFromSeed(seed) {
  const pkcs8 = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]);
  const privateKey = crypto.createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' });
  const rawPub = Buffer.from(crypto.createPublicKey(privateKey).export({ format: 'jwk' }).x, 'base64url');
  return { privateKey, rawPub };
}
const fix = (label, n) =>
  R.b64u(
    crypto
      .createHash('sha256')
      .update('hakr1-test:' + label)
      .digest()
      .subarray(0, n)
  );

function build() {
  const K = keyFromSeed(SEED);
  const O = keyFromSeed(OTHER_SEED);
  const base = {
    product: 'com.hakgroup.xuathang',
    machine: fix('machine', 16),
    rid: fix('rid-c', 16),
    nonce: fix('nonce-c', 16),
    acct: 'u' + fix('acct', 12),
    ts: 1796000000,
  };
  const reqCompany = R.makeRequest({ ...base, scope: 'company', mst: '0401447476' });
  const reqInstall = R.makeRequest({
    ...base,
    rid: fix('rid-i', 16),
    nonce: fix('nonce-i', 16),
    scope: 'install',
    acct: 'i' + fix('inst', 12),
  });
  const iat = 1796000100;
  const sign = (req, extra) =>
    R.signGrant({
      privateKey: K.privateKey,
      rawPub: K.rawPub,
      requestWire: req,
      gid: fix('gid-' + req.length + (extra || ''), 16),
      iat,
      exp: iat + 900,
    });
  return {
    note: 'KHÓA THỬ, chỉ dùng kiểm thử. Sinh bởi tools/hakr1-make-vectors.cjs; không sửa tay.',
    pinnedPubB64u: R.b64u(K.rawPub),
    otherPubB64u: R.b64u(O.rawPub),
    product: base.product,
    machine: base.machine,
    now: iat + 60,
    company: { request: reqCompany, grant: sign(reqCompany), mst: '0401447476', acct: base.acct },
    install: { request: reqInstall, grant: sign(reqInstall), acct: 'i' + fix('inst', 12) },
    otherKeyGrantForCompany: R.signGrant({
      privateKey: O.privateKey,
      rawPub: O.rawPub,
      requestWire: reqCompany,
      gid: fix('gid-other', 16),
      iat,
      exp: iat + 900,
    }),
    longTtlGrantForCompany: R.signGrant({
      privateKey: K.privateKey,
      rawPub: K.rawPub,
      requestWire: reqCompany,
      gid: fix('gid-long', 16),
      iat,
      exp: iat + 901,
    }),
  };
}
if (require.main === module) {
  const out = path.join(__dirname, '../tests/fixtures/hakr1-vectors.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(build(), null, 2) + '\n');
  console.log('Đã ghi', out);
}
module.exports = { build, keyFromSeed, SEED, fix };
