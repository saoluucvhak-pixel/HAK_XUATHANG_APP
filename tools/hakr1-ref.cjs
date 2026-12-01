'use strict';
/*
 * hakr1-ref.cjs — BẢN THAM CHIẾU của giao thức khôi phục HAKR1 / HAKRA1 (docs/DE_XUAT_GIAO_THUC_KHOI_PHUC_HAKR1.md, đã duyệt 7/7).
 * Chỉ dùng cho test / sinh vector vàng. KHÔNG nằm trong app, không phải issuer, không dùng khóa thật. Không đụng HAK4 / HAKA4 / .haksetup.
 * Mọi hàm là thuần (không đọc đồng hồ, kho dữ liệu): app thật sẽ cài đặt cùng hành vi ở lớp tin cậy.
 */
const crypto = require('node:crypto');

const REQ_PREFIX = 'HAKR1.';
const RES_PREFIX = 'HAKRA1.';
const DOMAIN = 'hak-recovery-v1\n';
const REQ_MAX = 1024;
const RES_MAX = 2048;
const TTL_MAX = 900; // 15 phút (mục 3 đã duyệt)
const SKEW = 120;
const MST_RE = /^(\d{10}|\d{10}-\d{3})$/;
const B64U_RE = /^[A-Za-z0-9_-]+$/;

class RecoveryError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}
const fail = (code, msg) => {
  throw new RecoveryError(code, msg);
};

const b64u = (b) => Buffer.from(b).toString('base64url');
function unb64u(s, len) {
  if (typeof s !== 'string' || !s || !B64U_RE.test(s)) fail('RECOVERY_MALFORMED', 'base64url không hợp lệ');
  const buf = Buffer.from(s, 'base64url');
  if (b64u(buf) !== s) fail('RECOVERY_MALFORMED', 'base64url không chuẩn');
  if (len !== undefined && buf.length !== len) fail('RECOVERY_MALFORMED', 'độ dài trường sai');
  return buf;
}

/** JSON chuẩn hóa: khóa sắp xếp, không khoảng trắng, chỉ chuỗi / số nguyên, chuỗi NFC. Từ chối kiểu khác. */
function canon(obj) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) fail('RECOVERY_MALFORMED', 'gốc phải là đối tượng');
  const keys = Object.keys(obj).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  return (
    '{' +
    keys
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
/** Giải mã JSON đúng byte chuẩn hóa: dựng lại canon() phải khớp từng byte (từ chối trường lạ / định dạng khác). */
function parseCanonical(bytes, allowed) {
  let obj;
  try {
    obj = JSON.parse(Buffer.from(bytes).toString('utf8'));
  } catch (e) {
    return fail('RECOVERY_MALFORMED', 'JSON không đọc được');
  }
  if (canon(obj) !== Buffer.from(bytes).toString('utf8')) fail('RECOVERY_MALFORMED', 'JSON không ở dạng chuẩn hóa');
  const extra = Object.keys(obj).filter((k) => !allowed.includes(k));
  if (extra.length) fail('RECOVERY_MALFORMED', 'trường lạ: ' + extra.join(','));
  return obj;
}

const kidOf = (rawPub) => b64u(crypto.createHash('sha256').update(rawPub).digest().subarray(0, 16));
const sha256b64u = (s) => b64u(crypto.createHash('sha256').update(s).digest());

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

/** Tạo yêu cầu `HAKR1.…`. input: { scope, product, machine(b64u 16B), rid, nonce, mst?, acct, ts }. */
function makeRequest(input) {
  const o = { v: 1, purpose: 'recovery', ...input };
  Object.keys(o).forEach((k) => o[k] === undefined && delete o[k]);
  checkRequestBody(o);
  const wire = REQ_PREFIX + b64u(canon(o));
  if (wire.length > REQ_MAX) fail('RECOVERY_MALFORMED', 'yêu cầu quá dài');
  return wire;
}
/** Phân tích chặt yêu cầu. Trả { body, wire }. */
function parseRequest(wire) {
  if (typeof wire !== 'string' || !wire.startsWith(REQ_PREFIX)) fail('RECOVERY_UNSUPPORTED_PREFIX', 'không phải yêu cầu HAKR1');
  if (wire.length > REQ_MAX) fail('RECOVERY_MALFORMED', 'quá dài');
  const body = parseCanonical(unb64u(wire.slice(REQ_PREFIX.length)), REQ_FIELDS);
  checkRequestBody(body);
  return { body, wire };
}

const RES_FIELDS = ['v', 'purpose', 'scope', 'product', 'machine', 'mst', 'acct', 'reqHash', 'gid', 'iat', 'exp', 'kid'];
/** Người cấp phép: ký phản hồi. privateKey = KeyObject Ed25519; rawPub = 32 byte khóa công khai. */
function signGrant({ privateKey, rawPub, requestWire, gid, iat, exp }) {
  const { body: r } = parseRequest(requestWire);
  const b = {
    v: 1,
    purpose: 'recovery',
    scope: r.scope,
    product: r.product,
    machine: r.machine,
    acct: r.acct,
    reqHash: sha256b64u(requestWire),
    gid,
    iat,
    exp,
    kid: kidOf(rawPub),
  };
  if (r.mst !== undefined) b.mst = r.mst;
  const bytes = Buffer.from(canon(b), 'utf8');
  const sig = crypto.sign(null, Buffer.concat([Buffer.from(DOMAIN), bytes]), privateKey);
  const wire = RES_PREFIX + b64u(bytes) + '.' + b64u(sig);
  if (wire.length > RES_MAX) fail('RECOVERY_MALFORMED', 'phản hồi quá dài');
  return wire;
}

/**
 * App: xác minh phản hồi (mục 6 của đề xuất). ctx: {
 *   pinnedPub (32 byte), product, machine (b64u), pending: { scope, wire, state }, screenScope, mst?, acct,
 *   now (giây, đã xác minh = max(đồng hồ, mốc)), clockAnomaly (bool), consumed (Set các gid) }.
 * Trả { ok:true, grant } hoặc ném RecoveryError có mã.
 */
function verifyGrant(wire, ctx) {
  if (typeof wire !== 'string') fail('RECOVERY_MALFORMED');
  if (!wire.startsWith(RES_PREFIX))
    fail('RECOVERY_UNSUPPORTED_PREFIX', 'không phải phản hồi HAKRA1 (HAKA4 kích hoạt không dùng để khôi phục)');
  if (wire.length > RES_MAX) fail('RECOVERY_MALFORMED', 'quá dài');
  const parts = wire.slice(RES_PREFIX.length).split('.');
  if (parts.length !== 2) fail('RECOVERY_MALFORMED', 'cấu trúc');
  const bodyBytes = unb64u(parts[0]);
  const sig = unb64u(parts[1], 64);
  const g = parseCanonical(bodyBytes, RES_FIELDS);
  if (g.v !== 1 || g.purpose !== 'recovery') fail('RECOVERY_MALFORMED', 'phiên bản / mục đích');
  if (g.kid !== kidOf(ctx.pinnedPub)) fail('RECOVERY_UNKNOWN_KEY', 'khóa ký không phải khóa ghim');
  const pub = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: b64u(ctx.pinnedPub) }, format: 'jwk' });
  if (!crypto.verify(null, Buffer.concat([Buffer.from(DOMAIN), bodyBytes]), pub, sig)) fail('RECOVERY_BAD_SIGNATURE');
  if (g.product !== ctx.product) fail('RECOVERY_PRODUCT_MISMATCH');
  if (g.machine !== ctx.machine) fail('RECOVERY_MACHINE_MISMATCH');
  const p = ctx.pending;
  if (!p || p.state === 'consumed') fail('RECOVERY_REQUEST_MISMATCH', 'không có yêu cầu đang chờ');
  if (g.reqHash !== sha256b64u(p.wire)) fail('RECOVERY_REQUEST_MISMATCH');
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

module.exports = {
  makeRequest,
  parseRequest,
  signGrant,
  verifyGrant,
  canon,
  kidOf,
  sha256b64u,
  b64u,
  RecoveryError,
  TTL_MAX,
  REQ_PREFIX,
  RES_PREFIX,
};
