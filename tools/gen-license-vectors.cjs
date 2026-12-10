'use strict';
// Sinh bộ vector kiểm thử giấy phép HAK V4 bằng KHÓA THỬ (sinh tại chỗ, không phải khóa HAK) cho HAKDocs.exe --selftest-license-v4.
//   node tools/gen-license-vectors.cjs <tệp-ra.json>
const fs = require('node:fs');
const crypto = require('node:crypto');
const A = require('../app/js/auth-license.js');
const { generateIssuer, issue } = require('./license-issuer-sim.cjs');

const b64u = (b) => Buffer.from(b).toString('base64url');
const company = {
  TenCty: 'Công ty TNHH Thử Nghiệm',
  DiaChi: '1 Đường A, Đà Nẵng',
  MST: '0401447476',
  SDT: '0905000000',
  MaHS: '4401220090',
};

async function main() {
  const out = process.argv[2];
  if (!out) throw new Error('Dùng: node tools/gen-license-vectors.cjs <tệp-ra.json>');
  const issuer = generateIssuer();
  const stranger = generateIssuer();
  const now = Math.floor(Date.now() / 1000);
  const fresh = async (product) => {
    const machine = A.newMachine();
    const kp = await A.newKeyPair();
    let wire = A.createRequest(machine, kp.x);
    if (product) {
      const req = JSON.parse(Buffer.from(wire.slice(5), 'base64url').toString('utf8'));
      wire = 'HAK4.' + b64u(JSON.stringify({ ...req, product }));
    }
    return { machine, kp, wire };
  };
  const cases = [];
  const add = (name, f, g, o = {}) =>
    cases.push({
      name,
      pub: o.pub || issuer.pub.x,
      wire: o.wire || f.wire,
      code: o.code !== undefined ? o.code : g.code,
      setup: o.setupText !== undefined ? o.setupText : JSON.stringify(o.setup || g.setup),
      x: o.x !== undefined ? o.x : f.kp.x,
      d: o.d !== undefined ? o.d : f.kp.d,
      now,
      expectedMachine: o.expectedMachine === undefined ? f.machine : o.expectedMachine,
      expectedTax: o.expectedTax === undefined ? null : o.expectedTax,
      ok: !!o.ok,
      tax: o.tax || null,
      expiresAt: o.expiresAt || null,
    });
  const mk = async (opts = {}) => {
    const f = await fresh(opts.product);
    const g = issue({ privateKey: issuer.privateKey, wire: f.wire, company: opts.company || company, ...(opts.times || {}) });
    return { f, g };
  };

  let { f, g } = await mk();
  add('hợp lệ', f, g, { ok: true, tax: '0401447476' });
  add('hợp lệ, khớp MST và mã cài đặt đã biết', f, g, { ok: true, tax: '0401447476', expectedTax: '0401447476' });
  ({ f, g } = await mk({ company: { ...company, MST: '0401447476001' } }));
  add('MST 13 số liền chuẩn hóa 10 số-3 số', f, g, { ok: true, tax: '0401447476-001' });
  ({ f, g } = await mk());
  add('sai chữ ký mã HAKA4', f, g, { code: g.code.slice(0, -3) + (g.code.endsWith('AAA') ? 'BBB' : 'AAA') });
  const flip = g.setup.body.slice(0, -2) + (g.setup.body.endsWith('AA') ? 'BB' : 'AA');
  add('file .haksetup bị sửa', f, g, { setup: { ...g.setup, body: flip } });
  add('sai khóa công khai (khóa lạ)', f, g, { pub: stranger.pub.x });
  add('khóa công khai sai độ dài', f, g, { pub: 'AAAA' });
  add('sai Installation ID', f, g, { expectedMachine: A.newMachine() });
  add('sai MST mong đợi', f, g, { expectedTax: '0999999999' });
  const wrongPriv = await A.newKeyPair();
  add('khóa riêng không thuộc yêu cầu', f, g, { x: wrongPriv.x, d: wrongPriv.d });
  add('thiếu file .haksetup', f, g, { setupText: '' });
  add('.haksetup sai định dạng', f, g, { setup: { ...g.setup, format: 'khac' } });
  add('.haksetup quá lớn', f, g, { setupText: JSON.stringify({ ...g.setup, pad: 'x'.repeat(40000) }) });
  add('mã HAKA4 không đúng định dạng', f, g, { code: 'HAK4.abc' });
  add('mã HAKA4 không chuẩn base64url', f, g, { code: g.code + 'A' });
  const other = await mk();
  add('mã của yêu cầu khác', f, g, { code: other.g.code });
  add('.haksetup của yêu cầu khác', f, g, { setup: other.g.setup });
  add('chữ ký .haksetup của nội dung khác', f, g, { setup: { ...g.setup, signature: other.g.setup.signature } });
  ({ f, g } = await mk({ product: 'com.hakgroup.khac' }));
  add('sai Product ID', f, g, {});
  ({ f, g } = await mk({ times: { issuedAt: now - 7200, expiresAt: now - 3600 } }));
  add('giấy phép hết hạn', f, g, {});
  ({ f, g } = await mk({ times: { issuedAt: now + 5 * 86400, expiresAt: now + 9 * 86400 } }));
  add('ngày cấp ở tương lai', f, g, {});
  ({ f, g } = await mk({ company: {} }));
  add('không có thông tin công ty', f, g, {});
  ({ f, g } = await mk({ company: { ...company, MST: '12345' } }));
  add('MST sai định dạng', f, g, {});
  ({ f, g } = await mk({ company: { ...company, MaHS: '0123456789' } }));
  add('Mã HS đủ 10 chữ số, giữ số 0 đầu', f, g, { ok: true, tax: '0401447476' });
  for (const [name, MaHS] of [
    ['thiếu Mã HS', undefined],
    ['Mã HS ngắn hơn 10 chữ số', '123456789'],
    ['Mã HS dài hơn 10 chữ số', '12345678901'],
    ['Mã HS có ký tự không phải số', '12345A7890'],
    ['Mã HS kiểu số làm mất số 0 đầu', 123456789],
  ]) {
    ({ f, g } = await mk({ company: { ...company, MaHS } }));
    add(name, f, g, {});
  }
  ({ f, g } = await mk({ times: { issuedAt: now - 60, expiresAt: now + 3600 } }));
  add('sắp hết hạn nhưng còn hạn', f, g, { ok: true, tax: '0401447476', expiresAt: now + 3600 });
  // Giấy phép bị ký bằng khóa riêng của người khác nhưng gắn đúng yêu cầu: chữ ký không khớp khóa công khai đang tin cậy.
  const forged = issue({ privateKey: stranger.privateKey, wire: f.wire, company });
  add('giấy phép do khóa lạ ký cho đúng yêu cầu', f, g, { code: forged.code, setup: forged.setup });
  void crypto;
  fs.writeFileSync(out, JSON.stringify({ now, cases }, null, 1), 'utf8');
  console.log('Đã sinh ' + cases.length + ' vector vào ' + out);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
