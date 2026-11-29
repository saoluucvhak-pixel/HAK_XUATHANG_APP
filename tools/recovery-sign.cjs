'use strict';
// HAK cấp mã khôi phục mật khẩu: nhận yêu cầu HAK4.… từ app, trả mã HAKA4.…
// Dùng: node tools/recovery-sign.cjs <khóa riêng .pem> <HAK4.…> <tên đăng nhập> [số ngày hiệu lực, mặc định 2, tối đa 30]
const crypto = require('node:crypto');
const fs = require('node:fs');
const L = require('../app/js/auth-license.js');

function issue({ privatePem, request, user, days = 2, now = Date.now() }) {
  const m = /^HAK4\.([A-Z2-9]{16})\.([A-Z2-9]{12})$/.exec(String(request || '').replace(/\s+/g, ''));
  if (!m) throw new Error('Yêu cầu không đúng định dạng HAK4.<16 ký tự>.<12 ký tự>.');
  const u = String(user || '')
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9._-]{2,32}$/.test(u)) throw new Error('Tên đăng nhập không hợp lệ.');
  if (!(days > 0 && days <= L.MAX_DAYS)) throw new Error('Số ngày hiệu lực phải trong khoảng (0, ' + L.MAX_DAYS + '].');
  const exp = Math.floor(now / 1000 + days * 86400);
  const sig = crypto.sign('sha256', Buffer.from(L.message(m[1], m[2], u, exp)), { key: privatePem, dsaEncoding: 'ieee-p1363' });
  const head = Buffer.alloc(4);
  head.writeUInt32BE(exp);
  return 'HAKA4.' + Buffer.concat([head, sig]).toString('base64url');
}
module.exports = { issue };

if (require.main === module) {
  const [keyFile, request, user, days] = process.argv.slice(2);
  if (!keyFile || !request || !user) {
    console.error('Dùng: node tools/recovery-sign.cjs <khóa riêng .pem> <HAK4.…> <tên đăng nhập> [số ngày]');
    process.exit(2);
  }
  try {
    console.log(issue({ privatePem: fs.readFileSync(keyFile, 'utf8'), request, user, days: days ? Number(days) : 2 }));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
