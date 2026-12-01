/*
 * recovery.js — HAK.Recovery: giao thức khôi phục mật khẩu quản trị HAKR1 / HAKRA1 (docs/DE_XUAT_GIAO_THUC_KHOI_PHUC_HAKR1.md, đã duyệt 7/7).
 * Mô-đun thuần mật mã / định dạng: KHÔNG đọc kho dữ liệu, không đổi mật khẩu (auth.js làm việc đó). Cùng hành vi với bản tham chiếu
 * tools/hakr1-ref.cjs (test đối chiếu bằng cùng vector vàng). Không đụng HAK4 / HAKA4 / .haksetup. Mặc định TẮT: chỉ bật khi
 * window.HAK_RECOVERY_V1 === true (cờ capability do bản phát hành / thử nghiệm đặt trước khi nạp script).
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const REQ_PREFIX = 'HAKR1.',
    RES_PREFIX = 'HAKRA1.',
    DOMAIN = 'hak-recovery-v1\n',
    REQ_MAX = 1024,
    RES_MAX = 2048,
    TTL_MAX = 900,
    SKEW = 120;
  const MST_RE = /^(\d{10}|\d{10}-\d{3})$/,
    B64U_RE = /^[A-Za-z0-9_-]+$/;
  const enc = new TextEncoder(),
    dec = new TextDecoder('utf-8', { fatal: true });

  class RecoveryError extends Error {
    constructor(code, message) {
      super(message || code);
      this.code = code;
    }
  }
  const fail = (code, msg) => {
    throw new RecoveryError(code, msg);
  };
  const b64u = (bytes) => {
    let s = '';
    const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  function unb64u(s, len) {
    if (typeof s !== 'string' || !s || !B64U_RE.test(s)) fail('RECOVERY_MALFORMED', 'base64url không hợp lệ');
    let bin;
    try {
      bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
    } catch (e) {
      return fail('RECOVERY_MALFORMED', 'base64url không hợp lệ');
    }
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    if (b64u(out) !== s) fail('RECOVERY_MALFORMED', 'base64url không chuẩn');
    if (len !== undefined && out.length !== len) fail('RECOVERY_MALFORMED', 'độ dài trường sai');
    return out;
  }
  const cmpBytes = (x, y) => {
    const a = enc.encode(x),
      b = enc.encode(y);
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
    return a.length - b.length;
  };
  /** JSON chuẩn hóa: khóa sắp theo byte UTF-8, không khoảng trắng, chỉ chuỗi NFC / số nguyên không âm. */
  function canon(obj) {
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) fail('RECOVERY_MALFORMED', 'gốc phải là đối tượng');
    return (
      '{' +
      Object.keys(obj)
        .sort(cmpBytes)
        .map((k) => {
          const v = obj[k];
          if (typeof v === 'string') {
            if (v !== v.normalize('NFC')) fail('RECOVERY_MALFORMED', 'chuỗi không NFC');
            return JSON.stringify(k) + ':' + JSON.stringify(v);
          }
          if (Number.isSafeInteger(v) && v >= 0) return JSON.stringify(k) + ':' + String(v);
          return fail('RECOVERY_MALFORMED', 'kiểu giá trị không được phép: ' + k);
        })
        .join(',') +
      '}'
    );
  }
  function parseCanonical(bytes, allowed) {
    let text, obj;
    try {
      text = dec.decode(bytes);
      obj = JSON.parse(text);
    } catch (e) {
      return fail('RECOVERY_MALFORMED', 'JSON không đọc được');
    }
    if (canon(obj) !== text) fail('RECOVERY_MALFORMED', 'JSON không ở dạng chuẩn hóa');
    const extra = Object.keys(obj).filter((k) => !allowed.includes(k));
    if (extra.length) fail('RECOVERY_MALFORMED', 'trường lạ: ' + extra.join(','));
    return obj;
  }
  const subtle = () => (root.crypto || root.msCrypto).subtle;
  const sha256 = async (data) => new Uint8Array(await subtle().digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data));
  const sha256b64u = async (s) => b64u(await sha256(s));
  const kidOf = async (rawPub) => b64u((await sha256(rawPub)).subarray(0, 16));

  const REQ_FIELDS = ['v', 'purpose', 'scope', 'product', 'machine', 'rid', 'nonce', 'mst', 'acct', 'ts'];
  function checkRequestBody(o) {
    if (o.v !== 1 || o.purpose !== 'recovery') fail('RECOVERY_MALFORMED', 'phiên bản / mục đích');
    if (o.scope !== 'company' && o.scope !== 'install') fail('RECOVERY_MALFORMED', 'scope');
    if (typeof o.product !== 'string' || !/^[a-z0-9.]{3,64}$/.test(o.product)) fail('RECOVERY_MALFORMED', 'product');
    unb64u(o.machine, 16);
    unb64u(o.rid, 16);
    unb64u(o.nonce, 16);
    if (typeof o.acct !== 'string' || !/^[A-Za-z0-9_-]{4,64}$/.test(o.acct)) fail('RECOVERY_MALFORMED', 'acct');
    if (!Number.isSafeInteger(o.ts)) fail('RECOVERY_MALFORMED', 'ts');
    if (o.scope === 'company') {
      if (typeof o.mst !== 'string' || !MST_RE.test(o.mst)) fail('RECOVERY_MALFORMED', 'mst bắt buộc ở phạm vi công ty');
    } else if (o.mst !== undefined) fail('RECOVERY_MALFORMED', 'mst không được có ở phạm vi bản cài');
  }
  /** input: { scope, product, machine (b64u 16B), rid, nonce, mst?, acct, ts } → 'HAKR1.…' */
  function makeRequest(input) {
    const o = { v: 1, purpose: 'recovery', ...input };
    Object.keys(o).forEach((k) => o[k] === undefined && delete o[k]);
    checkRequestBody(o);
    const wire = REQ_PREFIX + b64u(enc.encode(canon(o)));
    if (wire.length > REQ_MAX) fail('RECOVERY_MALFORMED', 'yêu cầu quá dài');
    return wire;
  }
  function parseRequest(wire) {
    if (typeof wire !== 'string' || !wire.startsWith(REQ_PREFIX)) fail('RECOVERY_UNSUPPORTED_PREFIX', 'không phải yêu cầu HAKR1');
    if (wire.length > REQ_MAX) fail('RECOVERY_MALFORMED', 'quá dài');
    const body = parseCanonical(unb64u(wire.slice(REQ_PREFIX.length)), REQ_FIELDS);
    checkRequestBody(body);
    return { body, wire };
  }
  const randomB64u = (n) => b64u(root.crypto.getRandomValues(new Uint8Array(n)));

  const RES_FIELDS = ['v', 'purpose', 'scope', 'product', 'machine', 'mst', 'acct', 'reqHash', 'gid', 'iat', 'exp', 'kid'];
  /**
   * ctx: { pinnedPub (Uint8Array 32), product, machine (b64u), pending: {scope, wire, state}, screenScope, mst?, acct,
   *        now (giây, đã xác minh), clockAnomaly, consumed (Set gid) }. Trả { ok:true, grant } hoặc ném RecoveryError.
   */
  async function verifyGrant(wire, ctx) {
    if (typeof wire !== 'string') fail('RECOVERY_MALFORMED');
    if (!wire.startsWith(RES_PREFIX))
      fail('RECOVERY_UNSUPPORTED_PREFIX', 'không phải phản hồi HAKRA1 (mã kích hoạt HAKA4 không dùng để khôi phục)');
    if (wire.length > RES_MAX) fail('RECOVERY_MALFORMED', 'quá dài');
    const parts = wire.slice(RES_PREFIX.length).split('.');
    if (parts.length !== 2) fail('RECOVERY_MALFORMED', 'cấu trúc');
    const bodyBytes = unb64u(parts[0]);
    const sig = unb64u(parts[1], 64);
    const g = parseCanonical(bodyBytes, RES_FIELDS);
    if (g.v !== 1 || g.purpose !== 'recovery') fail('RECOVERY_MALFORMED', 'phiên bản / mục đích');
    if (g.kid !== (await kidOf(ctx.pinnedPub))) fail('RECOVERY_UNKNOWN_KEY', 'khóa ký không phải khóa ghim');
    let ok = false;
    try {
      const key = await subtle().importKey('raw', ctx.pinnedPub, { name: 'Ed25519' }, false, ['verify']);
      const msg = new Uint8Array(DOMAIN.length + bodyBytes.length);
      msg.set(enc.encode(DOMAIN));
      msg.set(bodyBytes, DOMAIN.length);
      ok = await subtle().verify({ name: 'Ed25519' }, key, sig, msg);
    } catch (e) {
      ok = false;
    }
    if (!ok) fail('RECOVERY_BAD_SIGNATURE');
    if (g.product !== ctx.product) fail('RECOVERY_PRODUCT_MISMATCH');
    if (g.machine !== ctx.machine) fail('RECOVERY_MACHINE_MISMATCH');
    const p = ctx.pending;
    if (!p || p.state === 'consumed') fail('RECOVERY_REQUEST_MISMATCH', 'không có yêu cầu đang chờ');
    if (g.reqHash !== (await sha256b64u(p.wire))) fail('RECOVERY_REQUEST_MISMATCH');
    if (g.scope !== p.scope || g.scope !== ctx.screenScope) fail('RECOVERY_SCOPE_MISMATCH');
    if (g.scope === 'company') {
      if (g.mst !== ctx.mst) fail('RECOVERY_MST_MISMATCH');
    } else if (g.mst !== undefined) fail('RECOVERY_MALFORMED', 'mst ở phạm vi bản cài');
    if (g.acct !== ctx.acct) fail('RECOVERY_ACCOUNT_MISMATCH');
    if (!Number.isSafeInteger(g.iat) || !Number.isSafeInteger(g.exp) || g.exp <= g.iat) fail('RECOVERY_MALFORMED', 'thời hạn');
    if (g.exp - g.iat > TTL_MAX) fail('RECOVERY_TTL_TOO_LONG');
    if (ctx.clockAnomaly) fail('RECOVERY_CLOCK_ANOMALY', 'đồng hồ bất thường: chỉnh đồng hồ rồi tạo yêu cầu mới');
    if (ctx.now < g.iat - SKEW) fail('RECOVERY_NOT_YET_VALID');
    if (ctx.now > g.exp) fail('RECOVERY_EXPIRED');
    if (ctx.consumed && ctx.consumed.has(g.gid)) fail('RECOVERY_REPLAY');
    return { ok: true, grant: g };
  }
  /** Thông báo tiếng Việt cho người dùng theo mã lỗi (không lộ chi tiết kỹ thuật). */
  const MESSAGES = {
    RECOVERY_UNSUPPORTED_PREFIX: 'Đây không phải mã phản hồi khôi phục. Mã kích hoạt giấy phép không dùng để đặt lại mật khẩu.',
    RECOVERY_MALFORMED: 'Mã phản hồi khôi phục không đúng định dạng.',
    RECOVERY_UNKNOWN_KEY: 'Mã phản hồi không do HAK cấp.',
    RECOVERY_BAD_SIGNATURE: 'Mã phản hồi không do HAK cấp hoặc đã bị sửa.',
    RECOVERY_PRODUCT_MISMATCH: 'Mã phản hồi dành cho ứng dụng khác.',
    RECOVERY_MACHINE_MISMATCH: 'Mã phản hồi dành cho máy khác.',
    RECOVERY_REQUEST_MISMATCH: 'Mã phản hồi không thuộc yêu cầu khôi phục đang chờ. Hãy dùng đúng mã của lần yêu cầu gần nhất.',
    RECOVERY_SCOPE_MISMATCH: 'Mã phản hồi thuộc phạm vi khác (công ty / bản cài).',
    RECOVERY_MST_MISMATCH: 'Mã phản hồi dành cho công ty khác (mã số thuế không khớp).',
    RECOVERY_ACCOUNT_MISMATCH: 'Mã phản hồi dành cho tài khoản khác.',
    RECOVERY_TTL_TOO_LONG: 'Mã phản hồi có thời hạn không hợp lệ.',
    RECOVERY_CLOCK_ANOMALY: 'Đồng hồ máy đang bất thường. Hãy chỉnh lại đồng hồ rồi tạo yêu cầu mới.',
    RECOVERY_NOT_YET_VALID: 'Mã phản hồi chưa có hiệu lực. Kiểm tra đồng hồ máy.',
    RECOVERY_EXPIRED: 'Mã phản hồi đã hết hạn (15 phút). Hãy tạo yêu cầu mới.',
    RECOVERY_REPLAY: 'Mã phản hồi này đã được dùng.',
  };
  const message = (e) => (e && MESSAGES[e.code]) || 'Không xác minh được mã phản hồi.';
  /** Cờ capability: mặc định tắt; bản phát hành / kiểm thử đặt window.HAK_RECOVERY_V1 = true trước khi nạp script. */
  const enabled = () => root.HAK_RECOVERY_V1 === true;

  HAK.Recovery = {
    enabled,
    makeRequest,
    parseRequest,
    verifyGrant,
    canon,
    kidOf,
    sha256b64u,
    randomB64u,
    b64u,
    unb64u,
    message,
    RecoveryError,
    TTL_MAX,
    REQ_PREFIX,
    RES_PREFIX,
  };
  if (typeof module === 'object' && module.exports) module.exports = HAK.Recovery;
})(typeof window !== 'undefined' ? window : globalThis);
