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
  /** Cặp khóa X25519 của yêu cầu: HTML cấp phép mã hóa thông tin công ty bằng khóa công khai này; khóa riêng chỉ giữ trên máy. */
  async function newKeyPair() {
    const subtle = webcrypto().subtle;
    const pair = await subtle.generateKey('X25519', true, ['deriveBits']);
    const jwk = await subtle.exportKey('jwk', pair.privateKey);
    return { x: jwk.x, d: jwk.d };
  }
  /** Tạo yêu cầu HAK4 cho máy này với khóa công khai X25519 `key` (base64url, 32 byte). */
  function createRequest(machine, key) {
    const body = { product: PRODUCT, machine, nonce: toBase64Url(randomBytes(16)), key };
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
  async function check(o) {
    const now = o.now || Date.now();
    if (!o.pub) return { reason: 'Bản cài này chưa có khóa công khai của HAK nên chưa khôi phục bằng giấy phép được.' };
    if (!o.wire || !o.machine) return { reason: 'Chưa có yêu cầu đang chờ — hãy tạo yêu cầu mới.' };
    if (!(now - o.at <= PENDING_MS)) return { reason: 'Yêu cầu đã quá hạn — hãy tạo yêu cầu mới.' };
    let request;
    try {
      request = parseRequest(o.wire);
    } catch (e) {
      return { reason: 'Yêu cầu đang chờ bị hỏng — hãy tạo yêu cầu mới.' };
    }
    if (request.product !== PRODUCT || request.machine !== o.machine)
      return { reason: 'Yêu cầu đang chờ không thuộc máy này — hãy tạo yêu cầu mới.' };

    const m = /^HAKA4\.([A-Za-z0-9_-]+)$/.exec(String(o.code || '').replace(/\s+/g, ''));
    let reply;
    try {
      reply = m && fromBase64Url(m[1], 64);
    } catch (e) {
      reply = null;
    }
    if (!reply) return { reason: 'Mã cấp phép không đúng định dạng (bắt đầu bằng HAKA4.).' };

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
      return { reason: 'Chọn file .haksetup do HAK cấp cùng mã.' };
    let setupSig;
    try {
      setupSig = fromBase64Url(setup.signature, 64);
    } catch (e) {
      return { reason: 'File .haksetup không đúng định dạng.' };
    }

    let key;
    try {
      key = await importPub(o.pub);
    } catch (e) {
      return { reason: e.message };
    }
    try {
      if (!(await signed(key, reply, 'hak-unlock-v4\n' + o.wire)))
        return { reason: 'Mã cấp phép không khớp yêu cầu đang chờ của máy này.' };
      if (!(await signed(key, setupSig, 'hak-setup-v4\n' + setup.body)))
        return { reason: 'File .haksetup không do HAK cấp hoặc đã bị sửa.' };
    } catch (e) {
      return { reason: 'Trình duyệt chưa hỗ trợ chữ ký Ed25519 — hãy cập nhật Chrome hoặc Edge.' };
    }

    let body;
    try {
      body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(setup.body)));
    } catch (e) {
      return { reason: 'File .haksetup không đọc được.' };
    }
    if (!body || body.request !== o.wire)
      return { reason: 'File .haksetup thuộc yêu cầu khác — hãy dùng đúng cặp mã và file của lần cấp này.' };
    if (!Number.isFinite(body.expiresAt) || !Number.isFinite(body.issuedAt)) return { reason: 'File .haksetup thiếu thông tin hạn dùng.' };
    if (body.expiresAt <= now / 1000) return { reason: 'Giấy phép đã hết hạn — xin HAK cấp lại.' };
    if (body.issuedAt > now / 1000 + 86400) return { reason: 'Giấy phép có ngày cấp ở tương lai — kiểm tra đồng hồ máy.' };
    return { reason: '', body };
  }
  async function verify(o) {
    return (await check(o)).reason;
  }

  const TAX_RE = /^(\d{10}|\d{10}-\d{3}|\d{13})$/;
  /** Giải mã thông tin công ty trong .haksetup bằng khóa riêng X25519 của yêu cầu (priv = { x, d }). */
  async function decryptCompany(wire, body, priv) {
    const subtle = webcrypto().subtle;
    const secret = await subtle.importKey('jwk', { kty: 'OKP', crv: 'X25519', x: priv.x, d: priv.d }, 'X25519', false, ['deriveBits']);
    const ephemeral = await subtle.importKey('raw', fromBase64Url(body.ephemeral, 32), 'X25519', false, []);
    const shared = new Uint8Array(await subtle.deriveBits({ name: 'X25519', public: ephemeral }, secret, 256));
    try {
      const material = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
      const cipher = await subtle.deriveKey(
        { name: 'HKDF', hash: 'SHA-256', salt: encoder.encode(wire), info: encoder.encode('hak-company-v4') },
        material,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );
      const plain = await subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64Url(body.iv, 12), additionalData: encoder.encode(wire) },
        cipher,
        fromBase64Url(body.ciphertext)
      );
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain));
    } finally {
      shared.fill(0);
    }
  }
  /**
   * Xác minh giấy phép như verify(), rồi giải mã thông tin công ty. Trả { reason } hoặc { reason: '', grant: { company, issuedAt, expiresAt, wire } }.
   * company phải có tên và mã số thuế hợp lệ — giấy phép không kèm thông tin công ty thì không dùng được.
   */
  async function openGrant(o) {
    const r = await check(o);
    if (r.reason) return { reason: r.reason };
    let company;
    try {
      company = await decryptCompany(o.wire, r.body, o.priv);
    } catch (e) {
      return {
        reason: 'Không giải mã được thông tin công ty trong file .haksetup (khóa của yêu cầu này không còn trên máy). Hãy tạo yêu cầu mới.',
      };
    }
    const name = company && typeof company.TenCty === 'string' ? company.TenCty.trim() : '';
    const rawTax = company && typeof company.MST === 'string' ? company.MST.replace(/[\s.]/g, '').toUpperCase() : '';
    const long = /^(\d{10})-?(\d{3})$/.exec(rawTax);
    const tax = long ? long[1] + '-' + long[2] : rawTax; // 13 số liền → 10 số-3 số (khớp công cụ cấp phép)
    if (!name || !TAX_RE.test(tax))
      return {
        reason: 'Giấy phép không có thông tin công ty hợp lệ (tên công ty, mã số thuế). Nhờ HAK cấp lại bằng công cụ cấp phép bản mới.',
      };
    return {
      reason: '',
      grant: { company: { ...company, TenCty: name, MST: tax }, issuedAt: r.body.issuedAt, expiresAt: r.body.expiresAt, wire: o.wire },
    };
  }

  HAK.AuthLicense = {
    PRODUCT,
    SETUP_FORMAT,
    PENDING_MS,
    newMachine,
    newKeyPair,
    createRequest,
    parseRequest,
    verify,
    openGrant,
    toBase64Url,
    fromBase64Url,
  };
  if (typeof module === 'object' && module.exports) module.exports = HAK.AuthLicense;
})(typeof window !== 'undefined' ? window : globalThis);
