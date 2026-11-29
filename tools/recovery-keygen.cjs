'use strict';
// Tạo cặp khóa ECDSA P-256 cho khôi phục mật khẩu bằng giấy phép.
// Dùng: node tools/recovery-keygen.cjs <đường dẫn lưu khóa riêng .pem>
// In ra khóa công khai (dán vào app/js/recovery-key.js). Khóa riêng chỉ HAK giữ, không đưa vào repo.
const crypto = require('node:crypto');
const fs = require('node:fs');

function generate() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({ format: 'jwk' });
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
  return { pub: raw.toString('base64'), privatePem: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
}
module.exports = { generate };

if (require.main === module) {
  const out = process.argv[2];
  if (!out) {
    console.error('Dùng: node tools/recovery-keygen.cjs <tệp khóa riêng .pem>');
    process.exit(2);
  }
  if (fs.existsSync(out)) {
    console.error('Tệp đã tồn tại, không ghi đè: ' + out);
    process.exit(2);
  }
  const k = generate();
  fs.writeFileSync(out, k.privatePem, { mode: 0o600 });
  console.log('Khóa riêng đã lưu tại ' + out + ' (giữ kín, không đưa vào repo).');
  console.log('Khóa công khai (dán vào app/js/recovery-key.js):\n' + k.pub);
}
