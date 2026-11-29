'use strict';
// Mô phỏng công cụ "Quản trị giấy phép HAK" (HTML cấp phép) để kiểm thử: cùng định dạng haksetup-ed25519-v4.
// Chỉ dùng trong test / e2e; khóa riêng sinh ra ở đây không dùng cho bản phát hành.
const crypto = require('node:crypto');

const b64u = (b) => Buffer.from(b).toString('base64url');

function generateIssuer() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const { kty, crv, x } = publicKey.export({ format: 'jwk' });
  return { pub: { kty, crv, x }, privateKey };
}

/** Giống bước "Tạo mã và file HAK": trả { code: 'HAKA4.…', setup: {format, body, signature} }. */
function issue({ privateKey, wire, issuedAt = Math.floor(Date.now() / 1000), expiresAt = issuedAt + 90 * 86400, company = {} }) {
  const request = JSON.parse(Buffer.from(wire.slice(5), 'base64url').toString('utf8'));
  const recipient = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x: request.key }, format: 'jwk' });
  const ephemeral = crypto.generateKeyPairSync('x25519');
  const shared = crypto.diffieHellman({ privateKey: ephemeral.privateKey, publicKey: recipient });
  const cipherKey = Buffer.from(crypto.hkdfSync('sha256', shared, Buffer.from(wire), 'hak-company-v4', 32));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', cipherKey, iv);
  cipher.setAAD(Buffer.from(wire));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(company)), cipher.final(), cipher.getAuthTag()]);
  const ephemeralRaw = Buffer.from(ephemeral.publicKey.export({ format: 'jwk' }).x, 'base64url');
  const body = b64u(
    JSON.stringify({ request: wire, issuedAt, expiresAt, ephemeral: b64u(ephemeralRaw), iv: b64u(iv), ciphertext: b64u(ciphertext) })
  );
  const sign = (text) => b64u(crypto.sign(null, Buffer.from(text), privateKey));
  return {
    code: 'HAKA4.' + sign('hak-unlock-v4\n' + wire),
    setup: { format: 'haksetup-ed25519-v4', body, signature: sign('hak-setup-v4\n' + body) },
  };
}
module.exports = { generateIssuer, issue };
