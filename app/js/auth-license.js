/*
 * auth-license.js — Khôi phục mật khẩu tài khoản bằng giấy phép do HAK cấp.
 *
 * Luồng: app tạo yêu cầu `HAK4.<mã máy>.<mã yêu cầu>` → HAK ký và trả mã `HAKA4.<…>` → app xác minh bằng khóa công khai
 * của HAK (window.HAK_RECOVERY_PUB). Chữ ký phủ: ứng dụng, mã máy, mã yêu cầu, tên đăng nhập và hạn dùng, nên mã chỉ dùng được
 * cho đúng yêu cầu đang chờ, đúng máy, đúng tài khoản và còn hạn. Khóa riêng không nằm trong repo (xem tools/recovery-keygen.cjs).
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const APP = 'com.hakgroup.xuathang';
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const MAX_DAYS = 30; // hạn dùng tối đa của một mã phản hồi
  const PENDING_MS = 7 * 86400000; // yêu cầu chờ tối đa 7 ngày

  // Trình duyệt luôn có WebCrypto; Node 18 chưa có crypto.subtle toàn cục nên dự phòng bằng node:crypto (chỉ khi chạy test / công cụ).
  const webcrypto = () =>
    root.crypto && root.crypto.subtle ? root.crypto : typeof require === 'function' ? require('node:crypto').webcrypto : root.crypto;
  const subtle = () => webcrypto().subtle;
  function randomId(n) {
    const out = [];
    const buf = new Uint8Array(64);
    while (out.length < n) {
      webcrypto().getRandomValues(buf);
      for (const b of buf) if (b < 224 && out.length < n) out.push(ALPHA[b % 32]); // 224 = 7 × 32: không lệch phân bố
    }
    return out.join('');
  }
  const requestCode = (machine, nonce) => 'HAK4.' + machine + '.' + nonce;
  const message = (machine, nonce, user, exp) => ['HAK-LICENSE-RESET', '1', APP, machine, nonce, user, exp].join('|');

  function b64Bytes(s) {
    const t = String(s).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(t + '==='.slice((t.length + 3) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  }
  async function importPub(b64) {
    const raw = b64Bytes(b64);
    if (raw.length !== 65 || raw[0] !== 4) throw new Error('Khóa công khai của HAK không đúng định dạng.');
    return subtle().importKey('raw', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  }
  function parseResponse(code) {
    const m = /^HAKA4\.([A-Za-z0-9_-]+)$/.exec(String(code || '').replace(/\s+/g, ''));
    if (!m) return null;
    let b;
    try {
      b = b64Bytes(m[1]);
    } catch (e) {
      return null;
    }
    if (b.length !== 68) return null;
    return { exp: ((b[0] << 24) >>> 0) + (b[1] << 16) + (b[2] << 8) + b[3], sig: b.slice(4) };
  }

  /** Trả '' nếu mã hợp lệ, ngược lại là lý do. Tham số: { pub, machine, nonce, at, user, code, now }. */
  async function verify(o) {
    const now = o.now || Date.now();
    if (!o.pub) return 'Bản cài này chưa có khóa công khai của HAK nên chưa khôi phục bằng giấy phép được.';
    if (!o.machine || !o.nonce) return 'Chưa có yêu cầu đang chờ — hãy tạo yêu cầu mới.';
    if (!(now - o.at <= PENDING_MS)) return 'Yêu cầu đã quá hạn — hãy tạo yêu cầu mới.';
    const r = parseResponse(o.code);
    if (!r) return 'Mã cấp phép không đúng định dạng (bắt đầu bằng HAKA4.).';
    if (r.exp < now / 1000) return 'Mã cấp phép đã hết hạn — xin mã mới.';
    if (r.exp > now / 1000 + MAX_DAYS * 86400) return 'Mã cấp phép không hợp lệ (hạn dùng bất thường — kiểm tra đồng hồ máy).';
    let ok = false;
    try {
      ok = await subtle().verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        await importPub(o.pub),
        r.sig,
        new TextEncoder().encode(message(o.machine, o.nonce, o.user, r.exp))
      );
    } catch (e) {
      return e.message;
    }
    return ok ? '' : 'Mã cấp phép không khớp yêu cầu đang chờ, tên đăng nhập hoặc máy này.';
  }

  HAK.AuthLicense = { APP, MAX_DAYS, PENDING_MS, randomId, requestCode, message, parseResponse, verify };
  if (typeof module === 'object' && module.exports) module.exports = HAK.AuthLicense;
})(typeof window !== 'undefined' ? window : globalThis);
