/*
 * auth-license.js — Khôi phục mật khẩu tài khoản bằng giấy phép do HAK cấp (cùng công cụ "Quản trị giấy phép HAK").
 *
 * Luồng: app tạo yêu cầu `HAK4.<base64url JSON {product, machine, nonce, key}>` → HAK dán vào HTML cấp phép, nhận mã `HAKA4.<chữ ký>`
 * và file `.haksetup` → app xác minh bằng khóa công khai Ed25519 của HAK (window.HAK_RECOVERY_PUB, lấy từ HAK-PublicKey.jwk):
 *   1. mã HAKA4: chữ ký trên 'hak-unlock-v4\n' + yêu cầu;
 *   2. file .haksetup: chữ ký trên 'hak-setup-v4\n' + body, body.request đúng yêu cầu đang chờ, expiresAt còn hạn;
 *   3. yêu cầu còn chờ (tối đa 7 ngày), đúng ứng dụng và đúng mã máy của bản cài này.
 * Định dạng khớp công cụ cấp phép chung của HAK; không cần sửa HTML đó.
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const PRODUCT = 'com.hakgroup.xuathang';
  const SETUP_FORMAT = 'haksetup-ed25519-v4';
  const PENDING_MS = 7 * 86400000; // yêu cầu chờ tối đa 7 ngày
  const MAX_SETUP_BYTES = 32768;
  const encoder = new TextEncoder();

  // Trình duyệt luôn có WebCrypto; Node 18 chưa có crypto.subtle toàn cục nên dự phòng bằng node:crypto (chỉ khi chạy test).
  const webcrypto = () =>
    root.crypto && root.crypto.subtle ? root.crypto : typeof require === 'function' ? require('node:crypto').webcrypto : root.crypto;
  const randomBytes = (n) => webcrypto().getRandomValues(new Uint8Array(n));

  function toBase64Url(bytes) {
    return btoa(String.fromCharCode(...new Uint8Array(bytes)))
      .replace(/=+$/, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
  }
  function fromBase64Url(text, expectedLength) {
    if (typeof text !== 'string' || !/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('Dữ liệu giấy phép không hợp lệ.');
    const bytes = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    if (toBase64Url(bytes) !== text || (expectedLength && bytes.length !== expectedLength))
      throw new Error('Dữ liệu giấy phép không hợp lệ.');
    return bytes;
  }

  /** Mã máy của bản cài (16 byte ngẫu nhiên, lưu trong cấu hình đăng nhập). */
  const newMachine = () => toBase64Url(randomBytes(16));
  /** Tạo yêu cầu HAK4 mới cho máy này. `key` chỉ để HTML cấp phép dựng được file .haksetup; app không giải mã nội dung đó. */
  function createRequest(machine) {
    const body = { product: PRODUCT, machine, nonce: toBase64Url(randomBytes(16)), key: toBase64Url(randomBytes(32)) };
    return 'HAK4.' + toBase64Url(encoder.encode(JSON.stringify(body)));
  }
  function parseRequest(wire) {
    if (typeof wire !== 'string' || !wire.startsWith('HAK4.') || wire.length > 1024) throw new Error('Yêu cầu không đúng định dạng HAK4.');
    const request = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(wire.slice(5))));
    fromBase64Url(request.machine, 16);
    fromBase64Url(request.nonce, 16);
    fromBase64Url(request.key, 32);
    return request;
  }

  async function importPub(pub) {
    const jwk = typeof pub === 'string' ? JSON.parse(pub) : pub;
    if (!jwk || jwk.kty !== 'OKP' || jwk.crv !== 'Ed25519' || jwk.d !== undefined)
      throw new Error('Khóa công khai của HAK không đúng định dạng.');
    fromBase64Url(jwk.x, 32);
    return webcrypto().subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x }, 'Ed25519', false, ['verify']);
  }
  async function signed(key, signature, text) {
    return webcrypto().subtle.verify('Ed25519', key, signature, encoder.encode(text));
  }

  /**
   * Trả '' nếu hợp lệ, ngược lại là lý do. Tham số: { pub, wire, machine, at, code, setup, now }.
   * wire/machine/at: yêu cầu đang chờ lưu trên máy; code: mã HAKA4.…; setup: nội dung file .haksetup (đối tượng hoặc chuỗi JSON).
   */
  async function verify(o) {
    const now = o.now || Date.now();
    if (!o.pub) return 'Bản cài này chưa có khóa công khai của HAK nên chưa khôi phục bằng giấy phép được.';
    if (!o.wire || !o.machine) return 'Chưa có yêu cầu đang chờ — hãy tạo yêu cầu mới.';
    if (!(now - o.at <= PENDING_MS)) return 'Yêu cầu đã quá hạn — hãy tạo yêu cầu mới.';
    let request;
    try {
      request = parseRequest(o.wire);
    } catch (e) {
      return 'Yêu cầu đang chờ bị hỏng — hãy tạo yêu cầu mới.';
    }
    if (request.product !== PRODUCT || request.machine !== o.machine) return 'Yêu cầu đang chờ không thuộc máy này — hãy tạo yêu cầu mới.';

    const m = /^HAKA4\.([A-Za-z0-9_-]+)$/.exec(String(o.code || '').replace(/\s+/g, ''));
    let reply;
    try {
      reply = m && fromBase64Url(m[1], 64);
    } catch (e) {
      reply = null;
    }
    if (!reply) return 'Mã cấp phép không đúng định dạng (bắt đầu bằng HAKA4.).';

    let setup = o.setup;
    try {
      if (typeof setup === 'string') {
        if (setup.length > MAX_SETUP_BYTES) throw new Error();
        setup = JSON.parse(setup);
      }
    } catch (e) {
      setup = null;
    }
    if (!setup || setup.format !== SETUP_FORMAT || typeof setup.body !== 'string' || typeof setup.signature !== 'string')
      return 'Chọn file .haksetup do HAK cấp cùng mã.';
    let setupSig;
    try {
      setupSig = fromBase64Url(setup.signature, 64);
    } catch (e) {
      return 'File .haksetup không đúng định dạng.';
    }

    let key;
    try {
      key = await importPub(o.pub);
    } catch (e) {
      return e.message;
    }
    try {
      if (!(await signed(key, reply, 'hak-unlock-v4\n' + o.wire))) return 'Mã cấp phép không khớp yêu cầu đang chờ của máy này.';
      if (!(await signed(key, setupSig, 'hak-setup-v4\n' + setup.body))) return 'File .haksetup không do HAK cấp hoặc đã bị sửa.';
    } catch (e) {
      return 'Trình duyệt chưa hỗ trợ chữ ký Ed25519 — hãy cập nhật Chrome hoặc Edge.';
    }

    let body;
    try {
      body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(setup.body)));
    } catch (e) {
      return 'File .haksetup không đọc được.';
    }
    if (!body || body.request !== o.wire) return 'File .haksetup thuộc yêu cầu khác — hãy dùng đúng cặp mã và file của lần cấp này.';
    if (!Number.isFinite(body.expiresAt) || !Number.isFinite(body.issuedAt)) return 'File .haksetup thiếu thông tin hạn dùng.';
    if (body.expiresAt <= now / 1000) return 'Giấy phép đã hết hạn — xin HAK cấp lại.';
    if (body.issuedAt > now / 1000 + 86400) return 'Giấy phép có ngày cấp ở tương lai — kiểm tra đồng hồ máy.';
    return '';
  }

  HAK.AuthLicense = { PRODUCT, SETUP_FORMAT, PENDING_MS, newMachine, createRequest, parseRequest, verify, toBase64Url, fromBase64Url };
  if (typeof module === 'object' && module.exports) module.exports = HAK.AuthLicense;
})(typeof window !== 'undefined' ? window : globalThis);
