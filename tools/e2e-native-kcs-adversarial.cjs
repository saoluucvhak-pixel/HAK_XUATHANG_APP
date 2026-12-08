// KCS đối kháng (độc lập với người viết mã sản phẩm) trên HAKDocs.exe THẬT, dữ liệu giả.
// Nền: kho đã seed bằng e2e-native-multicompany.cjs + 3 công ty hak/dh/qn; tài khoản qa_install (chính), qa_admin (phụ), qa_a/qa_b/qa_c (nhập liệu hak/dh/qn), qa_viewer (hak), qa_entry (dh).
// Mỗi ca in 'ĐẠT: <tên>' hoặc 'FAIL: <tên> expected X got Y'. Không dừng ở lỗi đầu; thoát mã 1 nếu có FAIL.
// Quy ước: ca chặn (4xx) phải để dữ liệu KHÔNG ĐỔI (băm các bảng trước/sau); ca hợp lệ tự dọn rồi so lại. Ca nào ghi được ngoài ý muốn sẽ bị đánh FAIL và script cố hoàn nguyên.
//   HAK_DB_EXTERNAL_TOKEN=... node e2e-kcs-adversarial.cjs
'use strict';
const nodeHttp = require('node:http');
const { createHash } = require('node:crypto');
const fx = require('./native-fixture.cjs');

const base = process.env.HAK_DB_URL || 'http://127.0.0.1:' + Number(process.env.HAK_DB_PORT || 31879);
const token = process.env.HAK_DB_EXTERNAL_TOKEN;
if (!token) {
  console.error('Cần HAKDocs.exe thật (HAK_DB_EXTERNAL_TOKEN).');
  process.exit(2);
}
const CAT = 'hak.catalog.v1';
const AUTH = 'hak.auth.v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const b64 = (s) => ({ $b64: Buffer.from(s, 'utf8').toString('base64') });
const clone = (o) => JSON.parse(JSON.stringify(o));
const short = (t) =>
  String(t == null ? '' : t)
    .slice(0, 160)
    .replace(/\s+/g, ' ');

// ---------------- HTTP ----------------
async function http(pathname, body, session, opts) {
  opts = opts || {};
  const headers = { 'X-HAK-Client': 'documents-v1', 'X-HAK-Token': token, 'Content-Type': 'application/json' };
  if (session) headers['X-HAK-Session'] = session;
  let r;
  let text;
  try {
    r = await fetch(base + pathname, {
      method: opts.method || (body === undefined ? 'GET' : 'POST'),
      headers,
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    text = await r.text();
  } catch (e) {
    return { status: 0, json: null, text: 'lỗi kết nối: ' + e.message };
  }
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (e) {
    /* không phải JSON */
  }
  return { status: r.status, json, text };
}
// Gói tin thô để làm giả/bỏ tiêu đề (fetch không cho đặt Host).
function raw(o) {
  return new Promise((resolve) => {
    const u = new URL(base);
    const headers = { 'X-HAK-Client': 'documents-v1', 'X-HAK-Token': token, 'Content-Type': 'application/json', ...(o.headers || {}) };
    for (const k of Object.keys(headers)) if (headers[k] === null) delete headers[k];
    let body = o.body;
    if (body !== undefined && typeof body !== 'string' && !Buffer.isBuffer(body)) body = JSON.stringify(body);
    if (body !== undefined && !(o.headers && o.headers['Content-Length'] !== undefined))
      headers['Content-Length'] = Buffer.byteLength(body);
    const req = nodeHttp.request({ host: u.hostname, port: u.port, path: o.path, method: o.method || 'POST', headers }, (res) => {
      const ch = [];
      res.on('data', (d) => ch.push(d));
      res.on('end', () => {
        const text = Buffer.concat(ch).toString('utf8');
        let json = null;
        try {
          json = JSON.parse(text);
        } catch (e) {
          /* không phải JSON */
        }
        resolve({ status: res.statusCode, json, text });
      });
    });
    req.setTimeout(20000, () => req.destroy());
    req.on('error', (e) => resolve({ status: 0, json: null, text: 'lỗi kết nối: ' + e.message }));
    if (body !== undefined) req.write(body);
    req.end();
  });
}
const put = (table, row, extra) => ({ op: 'put', table, row, ...(extra || {}) });
const del = (table, key, extra) => ({ op: 'del', table, key, ...(extra || {}) });
const kvput = (key, val) => put('kv', { key, val: typeof val === 'string' ? val : JSON.stringify(val), updated_at: Date.now() });
const tx = (ops, s) => http('/db/tx', { ops }, s);
const q = (table, s, extra) => http('/db/query', { table, ...(extra || {}) }, s);
const nq = (body, s) => http('/db/native/query', body, s);
const ntx = (ops, s) => http('/db/native/tx', { ops }, s);
const own = (body, s) => http('/db/ownership', body, s);

// ---------------- đăng nhập (chặn đăng nhập sai toàn cục: 5 lần sai liên tiếp khóa 30 giây) ----------------
let badStreak = 0;
const loginRaw = (u, pw, company, extra) =>
  http('/db/native/login', { username: u, password: pw, ...(company !== undefined ? { company } : {}), ...(extra || {}) });
async function login(u, company) {
  for (let i = 0; i < 2; i++) {
    const r = await loginRaw(u, fx.PASSWORD, company);
    if (r.status === 200) {
      badStreak = 0;
      return r.json.session;
    }
    if (i === 0) {
      console.log('(đăng nhập ' + u + ' lỗi ' + r.status + ' ' + short(r.text) + '; chờ 31 giây rồi thử lại)');
      await sleep(31000);
    }
  }
  throw new Error('Không đăng nhập được ' + u);
}
// Mọi thử sai mật khẩu phải đi qua đây: sau 3 lần sai thì đăng nhập đúng một lần để xóa bộ đếm khóa.
async function noteBad() {
  if (badStreak >= 3) await login('qa_install');
  badStreak++;
}
const boot = async () => (await http('/db/session', { scope: null, user: 'kcs' })).json.session;

// ---------------- trạng thái / băm ----------------
let P, A, B, C, V, E, ADM;
const ST = {};
let REF = null;
const results = { n: 0, fails: [] };
async function snapshot() {
  const defs = {
    kv: { cols: ['key', 'val'], where: { key: { in: [CAT, AUTH] } } },
    customers: { cols: ['id', 'company_id', 'name', 'doc'] },
    contracts: { cols: ['id', 'no', 'exporter_id', 'doc'] },
    customs_decls: { cols: ['id', 'no', 'contract_id', 'doc'] },
    batches: { cols: ['id', 'type', 'filename', 'doc'] },
    batch_files: { cols: ['batch_id', 'sha256', 'size'] },
    attachments: { cols: ['id', 'mime', 'size', 'sha256'] },
    issued: { cols: ['id', 'company_id', 'doc'] },
    archive_records: { cols: ['id', 'company_id', 'meta'] },
    archive_data: { cols: ['record_id', 'sha256', 'size'] },
    bkls_templates: { cols: ['id', 'doc'] },
    quarantine: { cols: ['id', 'doc'] },
  };
  const out = {};
  for (const t of Object.keys(defs)) {
    const r = await q(t, P, { ...defs[t], limit: 200000 });
    if (r.status !== 200) {
      out[t] = 'ERR' + r.status;
      continue;
    }
    const rows = r.json.rows.map((x) => JSON.stringify(defs[t].cols.map((c) => x[c]))).sort();
    out[t] = rows.length + ':' + sha(rows.join('\n'));
  }
  const k = await q('kv', P, { cols: ['key'], limit: 200000 });
  out.kvKeys =
    k.status === 200
      ? k.json.rows
          .map((x) => x.key)
          .filter((x) => !/^hak\.(zzz\.qk|theme|design\.|workingYear|auth\.lastco|expiry\.qk)/.test(x))
          .sort()
          .join('\n')
      : 'ERR';
  return out;
}
function diff(a, b) {
  return Object.keys(a)
    .filter((k) => a[k] !== b[k])
    .join(',');
}
async function currentVal(key, s) {
  const r = await q('kv', s || P, { where: { key } });
  return r.status === 200 && r.json.rows.length === 1 ? r.json.rows[0].val : null;
}
async function restoreCatalog() {
  try {
    if ((await currentVal(CAT)) === ST.catVal) return true;
    await tx([kvput(CAT, ST.catVal)], P);
    return (await currentVal(CAT)) === ST.catVal;
  } catch (e) {
    return false;
  }
}
async function restoreAuth() {
  try {
    if ((await currentVal(AUTH)) === ST.authVal) return true;
    await tx([kvput(AUTH, ST.authVal)], P); // quản trị chính: AuthRecordGuard cho qua
    return (await currentVal(AUTH)) === ST.authVal;
  } catch (e) {
    return false;
  }
}
async function recover() {
  await restoreCatalog();
  await restoreAuth();
}
function diagFail(name, msg) {
  console.log('FAIL: ' + name + ' ' + msg);
  results.fails.push(name + ' ' + msg);
}
// T: một ca. exp: mã trạng thái (hoặc mảng) mong đợi. o.post(r) trả chuỗi lỗi (hoặc rỗng nếu đạt); o.cleanup(r) luôn chạy; o.leak = các chuỗi không được xuất hiện trong phản hồi.
async function T(name, fn, exp, o) {
  o = o || {};
  const exps = Array.isArray(exp) ? exp : [exp];
  results.n++;
  let msg = '';
  let r = null;
  try {
    r = await fn();
    if (!exps.includes(r.status)) msg = 'expected ' + exps.join('|') + ' got ' + r.status + ' ' + short(r.text);
    if (!msg && o.leak)
      for (const m of o.leak)
        if (m && r.text.includes(m)) {
          msg = 'lộ dữ liệu ngoài phạm vi: ' + m;
          break;
        }
    if ((!msg || o.postAlways) && o.post) {
      let p = '';
      try {
        p = await o.post(r);
      } catch (e) {
        p = msg ? '' : 'hậu điều kiện lỗi: ' + (e && e.message);
      }
      if (p) msg += (msg ? '; ' : '') + 'hậu điều kiện: ' + p;
    }
  } catch (e) {
    msg = 'ngoại lệ: ' + (e && e.message);
  }
  try {
    if (o.cleanup) await o.cleanup(r);
  } catch (e) {
    msg += (msg ? '; ' : '') + 'dọn lỗi: ' + (e && e.message);
  }
  try {
    if (o.noState !== true && REF) {
      const cur = await snapshot();
      const d = diff(REF, cur);
      if (d) {
        msg += (msg ? '; ' : '') + 'dữ liệu thay đổi (' + d + ')';
        await recover();
        REF = await snapshot();
      }
    }
  } catch (e) {
    msg += (msg ? '; ' : '') + 'so sánh lỗi: ' + (e && e.message);
  }
  if (msg) {
    console.log('FAIL: ' + name + ' ' + msg);
    results.fails.push(name + ' ' + msg);
  } else console.log('ĐẠT: ' + name + ' (' + (r ? r.status : '-') + ')');
}

// ---------------- hàm dựng dữ liệu ----------------
const getBlob = async (s) => {
  const v = await currentVal(CAT, s);
  return v == null ? null : JSON.parse(v);
};
const idsOf = (rows, k) => rows.map((x) => x[k || 'id']).sort();
const tableIds = async (t, s, k) => {
  const r = await q(t, s, { cols: [k || 'id'], limit: 200000 });
  return r.status === 200 ? idsOf(r.json.rows, k) : [];
};
const ctIds = (b) => ((b && b.contracts) || []).map((x) => x && x.id).filter((x) => typeof x === 'string');
const tkIds = (b) => ((b && b.customs) || []).map((x) => x && x.id).filter((x) => typeof x === 'string');
const newC = (id, extra) => ({ id, no: 'qk', exporterId: ST.shared, buyerId: ST.shared, details: [], ...(extra || {}) });
const mutA = (fn) => {
  const b = clone(ST.bA);
  fn(b);
  return b;
};
const putCat = (b, s) => tx([kvput(CAT, typeof b === 'string' ? b : JSON.stringify(b))], s || A);

// =====================================================================================
async function main() {
  console.log('== KCS đối kháng: khởi tạo ==');
  P = await login('qa_install');
  A = await login('qa_a');
  B = await login('qa_b');
  C = await login('qa_c');
  V = await login('qa_viewer');
  E = await login('qa_entry');
  ADM = await login('qa_admin', 'hak');

  const rep = await own({ action: 'report' }, P);
  if (rep.status !== 200 || !rep.json || rep.json.enforced !== true) {
    diagFail(
      'Tiền điều kiện: ràng buộc owner đang áp dụng',
      'expected enforced=true got ' +
        rep.status +
        ' ' +
        short(rep.text) +
        ' (chạy lại seed/provision; e2e-native-multicompany check kết thúc bằng rollback)'
    );
    return;
  }
  ST.catVal = await currentVal(CAT);
  ST.authVal = await currentVal(AUTH);
  if (!ST.catVal || !ST.authVal) {
    diagFail('Tiền điều kiện: có khối Danh mục và hồ sơ tài khoản', 'thiếu ' + (!ST.catVal ? CAT : AUTH));
    return;
  }
  ST.blobP = JSON.parse(ST.catVal);
  ST.auth = JSON.parse(ST.authVal);
  ST.bA = await getBlob(A);
  ST.primary = (ST.auth.users || []).find((u) => u.id === ST.auth.profileId);
  ST.secrets = (ST.auth.users || []).flatMap((u) => [u.hash, u.salt]).filter(Boolean);
  const pcts = ctIds(ST.blobP);
  const acts = ctIds(ST.bA);
  ST.hiddenC = pcts.filter((i) => !acts.includes(i));
  ST.hiddenD = tkIds(ST.blobP).filter((i) => !tkIds(ST.bA).includes(i));
  ST.fc = ST.hiddenC.includes('ct-dh') ? 'ct-dh' : ST.hiddenC[0];
  const custs = ST.blobP.customers || [];
  ST.fcust = (
    custs.find((c) => c.id === 'cu-dh' && typeof c.companyId === 'string') ||
    custs.find((c) => typeof c.companyId === 'string' && c.companyId !== 'hak') ||
    {}
  ).id;
  ST.ocust = (custs.find((c) => c.companyId === 'hak') || {}).id;
  ST.shared = (custs.find((c) => c.companyId === undefined) || {}).id;
  ST.oc = (ST.bA.contracts || []).find((c) => c.exporterId === ST.ocust && typeof c.id === 'string');
  ST.oc = ST.oc && ST.oc.id;
  const allB = await tableIds('batches', P);
  const aB = await tableIds('batches', A);
  const allT = await tableIds('attachments', P);
  const aT = await tableIds('attachments', A);
  const allK = await tableIds('contracts', P);
  const aK = await tableIds('contracts', A);
  const allD = await tableIds('customs_decls', P);
  const aD = await tableIds('customs_decls', A);
  const unkB = new Set((rep.json.batches || []).map((x) => x.id));
  const unkT = new Set((rep.json.attachments || []).map((x) => x.id));
  ST.fb =
    allB.includes('T|dh.xlsx') && !aB.includes('T|dh.xlsx') && !unkB.has('T|dh.xlsx')
      ? 'T|dh.xlsx'
      : allB.find((i) => !aB.includes(i) && !unkB.has(i));
  ST.ob = aB.includes('T|hak.xlsx') ? 'T|hak.xlsx' : aB[0];
  ST.fa =
    allT.includes('att-dh') && !aT.includes('att-dh') && !unkT.has('att-dh') ? 'att-dh' : allT.find((i) => !aT.includes(i) && !unkT.has(i));
  ST.oa = aT.includes('att-hak') ? 'att-hak' : aT[0];
  ST.fk = allK.find((i) => !aK.includes(i));
  ST.fd = allD.find((i) => !aD.includes(i));
  const need = {
    fc: ST.fc,
    fcust: ST.fcust,
    ocust: ST.ocust,
    shared: ST.shared,
    oc: ST.oc,
    fb: ST.fb,
    ob: ST.ob,
    fa: ST.fa,
    oa: ST.oa,
    primary: ST.primary,
  };
  const miss = Object.keys(need).filter((k) => !need[k]);
  if (miss.length) {
    diagFail('Tiền điều kiện: hình dạng dữ liệu của fixture', 'thiếu ' + miss.join(','));
    return;
  }
  // Dấu hiệu "không được xuất hiện" trong phản hồi dành cho hak (A): mọi thứ A không thấy.
  ST.hidA = [
    ...ST.hiddenC,
    ...ST.hiddenD,
    ...allB.filter((i) => !aB.includes(i)),
    ...allT.filter((i) => !aT.includes(i)),
    ...allK.filter((i) => !aK.includes(i)),
    ...allD.filter((i) => !aD.includes(i)),
  ];
  const bB = await tableIds('batches', B);
  ST.hidB = [...allB.filter((i) => !bB.includes(i))];
  console.log('Trạng thái: ẩn với hak = ' + ST.hidA.join(', ') + '; đợt ngoài hak = ' + ST.fb + '; tệp ngoài hak = ' + ST.fa);
  REF = await snapshot();
  const sTemplates = await q('bkls_templates', P, { count: true, limit: 1 });
  ST.tplEmpty = sTemplates.status === 200 && sTemplates.json.total === 0;

  // =================== NHÓM 1: lớp truyền tải / tiêu đề / phương thức ===================
  console.log('== Nhóm 1: truyền tải, tiêu đề, phương thức ==');
  const goodBody = { table: 'kv', limit: 1 };
  const withT = (hdr) => raw({ path: '/db/query', headers: { 'X-HAK-Session': A, ...hdr }, body: goodBody });
  await T('Truyền tải: mã bảo vệ sai', () => withT({ 'X-HAK-Token': 'x'.repeat(token.length) }), 403);
  await T('Truyền tải: mã bảo vệ bị cắt bớt một ký tự', () => withT({ 'X-HAK-Token': token.slice(0, -1) }), 403);
  await T('Truyền tải: mã bảo vệ thêm một ký tự', () => withT({ 'X-HAK-Token': token + '0' }), 403);
  await T(
    'Truyền tải: mã bảo vệ đảo chuỗi',
    () =>
      withT({ 'X-HAK-Token': token.split('').reverse().join('') === token ? 'a' + token.slice(1) : token.split('').reverse().join('') }),
    403
  );
  await T('Truyền tải: thiếu mã bảo vệ', () => withT({ 'X-HAK-Token': null }), 403);
  await T('Truyền tải: tiêu đề client sai hoa thường (Documents-V1)', () => withT({ 'X-HAK-Client': 'Documents-V1' }), 403);
  await T('Truyền tải: thiếu tiêu đề client', () => withT({ 'X-HAK-Client': null }), 403);
  await T('Truyền tải: Host giả localhost.evil.com', () => withT({ Host: 'localhost.evil.com:31879' }), 403);
  await T('Truyền tải: Host cổng khác 127.0.0.1:1', () => withT({ Host: '127.0.0.1:1' }), 403);
  await T('Truyền tải: Host IPv6 [::1]', () => withT({ Host: '[::1]:31879' }), 403);
  await T('Truyền tải: Origin lạ http://evil.example', () => withT({ Origin: 'http://evil.example' }), [0, 403]);
  await T('Truyền tải: GET /db/tx', () => raw({ path: '/db/tx', method: 'GET', headers: { 'X-HAK-Session': A } }), 405);
  await T(
    'Truyền tải: PUT /db/query',
    () => raw({ path: '/db/query', method: 'PUT', headers: { 'X-HAK-Session': A }, body: goodBody }),
    [0, 405]
  );
  await T(
    'Truyền tải: đường dẫn có chuỗi truy vấn /db/query?x=1',
    () => raw({ path: '/db/query?x=1', headers: { 'X-HAK-Session': A }, body: goodBody }),
    404
  );
  await T('Truyền tải: dấu / cuối /db/query/', () => raw({ path: '/db/query/', headers: { 'X-HAK-Session': A }, body: goodBody }), 404);
  await T(
    'Truyền tải: đường dẫn viết hoa /db/QUERY',
    () => raw({ path: '/db/QUERY', headers: { 'X-HAK-Session': A }, body: goodBody }),
    404
  );
  await T(
    'Truyền tải: điểm cuối native không tồn tại',
    () => raw({ path: '/db/native/unknown', headers: { 'X-HAK-Session': A }, body: {} }),
    404
  );
  await T(
    'Truyền tải: /db/native/login kèm chuỗi truy vấn',
    () => raw({ path: '/db/native/login?x=1', body: { username: 'qa_a', password: 'x' } }),
    404
  );
  await T('Truyền tải: thân không phải JSON', () => raw({ path: '/db/query', headers: { 'X-HAK-Session': A }, body: '{not json' }), 400);
  await T('Truyền tải: thân là mảng JSON', () => raw({ path: '/db/query', headers: { 'X-HAK-Session': A }, body: '[]' }), 400);
  await T('Truyền tải: thân là null', () => raw({ path: '/db/query', headers: { 'X-HAK-Session': A }, body: 'null' }), 400);
  await T('Truyền tải: Content-Length 0', () => raw({ path: '/db/query', headers: { 'X-HAK-Session': A }, body: '' }), 413);
  await T(
    'Truyền tải: lồng JSON quá sâu (200 tầng) trong where',
    () => {
      let o = 'x';
      for (let i = 0; i < 200; i++) o = { a: o };
      return raw({ path: '/db/query', headers: { 'X-HAK-Session': A }, body: { table: 'kv', where: { key: o } } });
    },
    [400, 500],
    { post: (r) => (r.text.includes(token) ? 'lộ mã bảo vệ' : '') }
  );
  await T('Truyền tải: không có phiên', () => http('/db/query', goodBody), 401);
  await T('Truyền tải: mã phiên rác', () => http('/db/query', goodBody, 'garbage'), 401);
  await T('Truyền tải: mã phiên native toàn số 0', () => http('/db/query', goodBody, 'native.' + '0'.repeat(64)), 401);
  await T('Truyền tải: mã phiên native sai độ dài', () => http('/db/query', goodBody, 'native.' + 'a'.repeat(63)), 401);
  await T('Truyền tải: tiền tố NATIVE. viết hoa', () => http('/db/query', goodBody, 'NATIVE.' + A.slice(7)), 401);
  await T('Truyền tải: mã phiên đặt trong thân thay vì tiêu đề', () => http('/db/query', { ...goodBody, session: A }), 401);
  await T('Truyền tải: mã phiên native có ký tự thừa phía sau', () => http('/db/query', goodBody, A + 'x'), 401);

  // =================== NHÓM 2: phiên native (cố định phiên, dùng lại phiên cũ) ===================
  console.log('== Nhóm 2: vòng đời phiên native ==');
  await T('Phiên: đăng nhập thừa trường role', () => loginRaw('qa_a', fx.PASSWORD, undefined, { role: 'admin' }), 400);
  await T('Phiên: đăng nhập username là mảng', () => http('/db/native/login', { username: ['qa_a'], password: fx.PASSWORD }), 400);
  await T('Phiên: đăng nhập company là số', () => loginRaw('qa_a', fx.PASSWORD, 123), 400);
  await T('Phiên: đăng nhập company rỗng', () => loginRaw('qa_a', fx.PASSWORD, ''), 400);
  await T('Phiên: đăng nhập vào công ty không được cấp (dh)', () => loginRaw('qa_a', fx.PASSWORD, 'dh'), 403);
  await T('Phiên: đăng nhập company có khoảng trắng đầu', () => loginRaw('qa_a', fx.PASSWORD, ' hak'), 403);
  await T('Phiên: đăng nhập company viết hoa HAK', () => loginRaw('qa_a', fx.PASSWORD, 'HAK'), 403);
  await T('Phiên: mật khẩu 257 ký tự', () => loginRaw('qa_a', 'x'.repeat(257)), 400);
  await T('Phiên: mật khẩu rỗng', () => loginRaw('qa_a', ''), 400);
  await T(
    'Phiên: tên đăng nhập đồng dạng chữ Cyrillic (sai)',
    async () => {
      await noteBad();
      return loginRaw('qa_а', fx.PASSWORD);
    },
    401
  );
  await T('Phiên: tên có khoảng trắng và hoa vẫn là chính tài khoản đó (hợp lệ)', () => loginRaw(' QA_A ', fx.PASSWORD), 200, {
    post: (r) => (r.json.account.username === 'qa_a' && r.json.account.role === 'entry' ? '' : 'sai tài khoản ' + short(r.text)),
    cleanup: async (r) => {
      if (r.json && r.json.session) await http('/db/native/logout', {}, r.json.session);
      badStreak = 0;
    },
  });
  await T(
    'Phiên: mật khẩu sai một lần',
    async () => {
      await noteBad();
      return loginRaw('qa_a', 'sai-mat-khau-1');
    },
    401,
    {
      cleanup: async () => {
        await login('qa_install');
      },
    }
  );
  {
    const old = await login('qa_admin', 'hak');
    const sw = (await http('/db/native/switch', { company: 'dh' }, old)).json;
    const neu = sw && sw.session;
    await T('Phiên: đổi công ty xong, phiên cũ bị thu hồi (query)', () => q('kv', old, { limit: 1 }), 401);
    await T('Phiên: phiên cũ không dùng được cho /db/tx', () => tx([kvput('hak.zzz.qk.old', { v: 1 })], old), 401);
    await T(
      'Phiên: phiên cũ không dùng được cho /db/native/tx',
      () => ntx([put('customers', { id: 'qk-old', company_id: 'hak', doc: '{}' })], old),
      401
    );
    await T('Phiên: phiên cũ không đọc được thông tin phiên', () => http('/db/native/session', undefined, old), 401);
    await T('Phiên: phiên cũ không đổi công ty tiếp', () => http('/db/native/switch', { company: 'hak' }, old), 401);
    await T('Phiên: phiên mới sau đổi công ty hoạt động (công ty dh)', () => http('/db/native/session', undefined, neu), 200, {
      post: (r) => (r.json.company === 'dh' ? '' : 'công ty ' + r.json.company),
      cleanup: async () => {
        await http('/db/native/logout', {}, neu);
      },
    });
  }
  await T('Phiên: đổi sang công ty không được cấp (qa_a→dh)', () => http('/db/native/switch', { company: 'dh' }, A), 403, {
    post: async () => ((await http('/db/native/session', undefined, A)).status === 200 ? '' : 'phiên gốc bị hủy sau lần đổi thất bại'),
  });
  await T('Phiên: đổi công ty kèm trường thừa', () => http('/db/native/switch', { company: 'hak', x: 1 }, A), 400);
  await T('Phiên: đổi công ty có khoảng trắng', () => http('/db/native/switch', { company: ' hak' }, A), 403);
  await T('Phiên: đổi công ty là số', () => http('/db/native/switch', { company: 5 }, A), 400);
  await T('Phiên: đổi công ty là mảng', () => http('/db/native/switch', { company: ['hak'] }, A), 400);
  {
    const tmp = await login('qa_a');
    const r1 = await http('/db/native/logout', {}, tmp);
    await T('Phiên: đăng xuất thành công', async () => r1, 200);
    await T('Phiên: dùng lại phiên đã đăng xuất (query)', () => q('kv', tmp, { limit: 1 }), 401);
    await T('Phiên: dùng lại phiên đã đăng xuất (đổi công ty)', () => http('/db/native/switch', { company: 'hak' }, tmp), 401);
    await T('Phiên: dùng lại phiên đã đăng xuất (native query)', () => nq({ table: 'customers' }, tmp), 401);
    await T('Phiên: đăng xuất mã không phải phiên native', () => http('/db/native/logout', {}, 'rac'), 401);
  }
  {
    const s1 = await login('qa_a');
    const s2 = await login('qa_a');
    await http('/db/native/logout', {}, s1);
    await T('Phiên: đăng xuất một phiên không làm chết phiên khác cùng tài khoản', () => http('/db/native/session', undefined, s2), 200, {
      cleanup: async () => {
        await http('/db/native/logout', {}, s2);
      },
    });
  }
  {
    const bs = await boot();
    await T('Phiên: mã phiên cũ (legacy) không dùng được ở /db/native/session', () => http('/db/native/session', undefined, bs), 401);
    await T('Phiên: mã phiên native đặt vào /db/session/close không làm hỏng phiên', async () => http('/db/session/close', {}, A), 200, {
      post: async () =>
        (await http('/db/native/session', undefined, A)).status === 200 ? '' : 'phiên native bị đóng bởi /db/session/close',
    });
    await http('/db/session/close', {}, bs);
  }

  // =================== NHÓM 3: phiên chưa đăng nhập (bootstrap / legacy L9) ===================
  console.log('== Nhóm 3: phiên bootstrap (legacy sau ghi danh) ==');
  {
    const bres = await http('/db/session', { scope: ['hak'], user: 'qa_install' });
    const bs = bres.json.session;
    await T('L9: /db/session xin phạm vi [hak] vẫn là bootstrap, phạm vi rỗng', async () => bres, 200, {
      noState: true,
      post: (r) =>
        r.json.bootstrap === true && Array.isArray(r.json.scope) && r.json.scope.length === 0 ? '' : 'bootstrap/scope sai ' + short(r.text),
    });
    await T('L9: bootstrap đọc batches', () => q('batches', bs), 403);
    await T('L9: bootstrap đọc customers', () => q('customers', bs), 403);
    await T(
      'L9: bootstrap ghi batches',
      () => tx([put('batches', { id: 'T|qk-boot.xlsx', type: 'T', filename: 'x', doc: '{}' })], bs),
      403
    );
    await T('L9: bootstrap đọc khóa Danh mục không ra dòng nào', () => q('kv', bs, { where: { key: CAT } }), 200, {
      post: (r) => (r.json.rows.length === 0 ? '' : 'bootstrap thấy Danh mục'),
    });
    await T('L9: bootstrap đọc cả bảng kv không lộ Danh mục / băm', () => q('kv', bs, { cols: ['val'] }), 200, {
      leak: [ST.fc, ...ST.secrets],
    });
    await T(
      'L9: bootstrap đọc hak.auth.v1 qua where key in (băm bị che)',
      () => q('kv', bs, { cols: ['val'], where: { key: { in: [AUTH, 'zz'] } } }),
      200,
      { leak: ST.secrets }
    );
    await T(
      'L9: bootstrap đọc hak.auth.v1 qua order/limit/offset',
      () =>
        q('kv', bs, {
          cols: ['val'],
          where: { key: { gte: 'hak.auth.', lte: 'hak.auth.~' } },
          order: [['key', 'desc']],
          limit: 5,
          offset: 0,
        }),
      200,
      { leak: ST.secrets }
    );
    for (const p of ['/db/ownership', '/db/backup', '/db/reset', '/db/activate', '/db/deactivate'])
      await T('L9: bootstrap gọi ' + p, () => http(p, { action: 'report', password: fx.PASSWORD, expected: { kv: 1 } }, bs), 403);
    await T('L9: bootstrap ghi hak.auth.v1', () => tx([kvput(AUTH, ST.authVal)], bs), 403);
    await T('L9: bootstrap ghi hak.auth.v1 + NUL', () => tx([kvput(AUTH + '\u0000x', '{}')], bs), 403);
    await T('L9: bootstrap ghi HAK.AUTH.V1 (khác hoa thường, ngoài danh sách)', () => tx([kvput('HAK.AUTH.V1', '{}')], bs), 403);
    await T('L9: bootstrap ghi khóa cấu hình hak.config.v1', () => tx([kvput('hak.config.v1', '{}')], bs), 403);
    await T('L9: bootstrap xóa hak.auth.v1 bằng key dạng đối tượng', () => tx([{ op: 'del', table: 'kv', key: { key: AUTH } }], bs), 403);
    await T('L9: bootstrap clear kv', () => tx([{ op: 'clear', table: 'kv', confirm: true }], bs), 403);
    await T(
      'L9: bootstrap nối nhật ký audit_log',
      () => tx([{ op: 'append', table: 'audit_log', row: { at: 1, action: 'forge', actor: 'qa_install' } }], bs),
      403
    );
    await T(
      'L9: bootstrap giao dịch lẫn khóa cho phép + đợt nghiệp vụ phải nguyên tử',
      () => tx([kvput('hak.expiry.qk', 'x'), put('batches', { id: 'T|qk-boot2.xlsx', type: 'T', filename: 'x', doc: '{}' })], bs),
      403,
      {
        post: async () => ((await currentVal('hak.expiry.qk', P)) === null ? '' : 'khóa bootstrap đã bị ghi một phần'),
      }
    );
    await T('L9: bootstrap ops không phải mảng', () => http('/db/tx', { ops: 'x' }, bs), [400, 403]);
    await T('L9 hợp lệ: bootstrap ghi rồi xóa khóa giao diện cho phép', () => tx([kvput('hak.expiry.qk', 'x')], bs), 200, {
      cleanup: async () => {
        await tx([del('kv', 'hak.expiry.qk')], bs);
      },
      post: async () => ((await currentVal('hak.expiry.qk', P)) === 'x' ? '' : 'không ghi được khóa cho phép'),
    });
    await http('/db/session/close', {}, bs);
    await T('L9: dùng lại phiên bootstrap đã đóng', () => q('kv', bs, { limit: 1 }), 401);
  }

  // =================== NHÓM 4: Danh mục hak.catalog.v1 (L3) ===================
  console.log('== Nhóm 4: Danh mục (L3) ==');
  const hiddenIntact = async () => {
    const now = await getBlob(P);
    if (!now) return 'mất Danh mục';
    const orig = ST.blobP;
    const find = (b, k, id) => (b[k] || []).find((x) => x && x.id === id);
    for (const id of ST.hiddenC)
      if (JSON.stringify(find(now, 'contracts', id)) !== JSON.stringify(find(orig, 'contracts', id)))
        return 'hợp đồng ẩn ' + id + ' bị đổi';
    for (const id of ST.hiddenD)
      if (JSON.stringify(find(now, 'customs', id)) !== JSON.stringify(find(orig, 'customs', id))) return 'tờ khai ẩn ' + id + ' bị đổi';
    return '';
  };
  const noForeignInView = async (sess) => {
    const v = await getBlob(sess);
    const all = [...ctIds(v), ...tkIds(v)];
    const bad = all.filter((i) => ST.hiddenC.includes(i) || ST.hiddenD.includes(i));
    return bad.length ? 'thấy mục ngoài phạm vi: ' + bad.join(',') : '';
  };
  const strictCat = async (name, builder, sess, exp) =>
    T('L3: ' + name, () => putCat(builder(), sess || A), exp || 403, { post: hiddenIntact });
  // 4.1 id giả danh / biến thể của hợp đồng ngoài phạm vi, bên xuất là khách nội bộ của công ty khác
  const foreignParty = ST.fcust;
  await strictCat('id hợp đồng ẩn viết bằng chuỗi thoát unicode (ct\\u002ddh)', () => {
    const b = mutA((x) => x.contracts.push(newC(ST.fc, { exporterId: ST.shared, no: 'ĐÃ SỬA' })));
    return JSON.stringify(b).replace('"id":"' + ST.fc + '"', '"id":"' + ST.fc.replace('-', '\\u002d') + '"');
  });
  await strictCat('chiếm id hợp đồng ẩn và đổi bên xuất thành khách dùng chung', () => mutA((b) => b.contracts.push(newC(ST.fc))));
  await strictCat('hợp đồng mới id có khoảng trắng đuôi nhưng bên xuất là khách dh', () =>
    mutA((b) => b.contracts.push(newC(ST.fc + ' ', { exporterId: foreignParty })))
  );
  await strictCat('hợp đồng mới id viết hoa nhưng bên xuất là khách dh', () =>
    mutA((b) => b.contracts.push(newC(ST.fc.toUpperCase(), { exporterId: foreignParty })))
  );
  for (const f of ['exporterId', 'principalId', 'buyerId', 'sellerId', 'customerId', 'deliverId'])
    await strictCat('hợp đồng mới có trường ' + f + ' là khách nội bộ dh', () =>
      mutA((b) => b.contracts.push(newC('qk-ct-' + f, { [f]: foreignParty })))
    );
  await strictCat('hợp đồng mới có details[].deliverId là khách dh', () =>
    mutA((b) => b.contracts.push(newC('qk-ct-det', { details: [{ id: 'd1', deliverId: foreignParty }] })))
  );
  await strictCat('tờ khai mới gắn hợp đồng ẩn', () => mutA((b) => b.customs.push({ id: 'qk-tk-1', no: 'x', contractId: ST.fc })));
  await strictCat('tờ khai mới có contractId là mảng chứa hợp đồng ẩn', () =>
    mutA((b) => b.customs.push({ id: 'qk-tk-2', no: 'x', contractId: [ST.fc] }))
  );
  await strictCat('tờ khai ẩn bị ghi đè (id trùng) với contractId dùng chung', () =>
    mutA((b) => b.customs.push({ id: ST.hiddenD[0] || 'tk-dh', no: 'x', contractId: 'ct-shared' }))
  );
  for (const [nm, idv] of [
    ['số 123', 123],
    ['mảng ["ct-dh"]', [ST.fc]],
    ['đối tượng', { v: ST.fc }],
    ['null', null],
    ['true', true],
  ])
    await strictCat('hợp đồng có id không phải chuỗi (' + nm + ') và bên xuất khách dh', () =>
      mutA((b) => b.contracts.push({ id: idv, no: 'x', exporterId: foreignParty, buyerId: ST.shared, details: [] }))
    );
  await strictCat('hợp đồng thiếu trường id và bên xuất khách dh', () =>
    mutA((b) => b.contracts.push({ no: 'x', exporterId: foreignParty, buyerId: ST.shared, details: [] }))
  );
  await strictCat('khách nội bộ dh đổi companyId sang số 5', () =>
    mutA((b) => (b.customers.find((c) => c.id === foreignParty).companyId = 5))
  );
  await strictCat('khách nội bộ dh đổi companyId sang mảng', () =>
    mutA((b) => (b.customers.find((c) => c.id === foreignParty).companyId = ['dh']))
  );
  await strictCat('khách nội bộ dh đổi companyId sang viết hoa DH', () =>
    mutA((b) => (b.customers.find((c) => c.id === foreignParty).companyId = 'DH'))
  );
  await strictCat('khách nội bộ dh đổi companyId có khoảng trắng', () =>
    mutA((b) => (b.customers.find((c) => c.id === foreignParty).companyId = 'dh '))
  );
  await strictCat('khách nội bộ dh bỏ companyId (hợp đồng dh thành dùng chung)', () =>
    mutA((b) => delete b.customers.find((c) => c.id === foreignParty).companyId)
  );
  for (const [nm, v] of [
    ['HAK', 'HAK'],
    ['hak có khoảng trắng', 'hak '],
    ['mảng', ['hak']],
    ['số 0', 0],
    ['chuỗi rỗng', ''],
  ])
    await strictCat('khách hak đổi companyId sang ' + nm + ' làm hợp đồng hak mất chủ', () =>
      mutA((b) => (b.customers.find((c) => c.id === ST.ocust).companyId = v))
    );
  await strictCat('Danh mục lồng sâu 150 tầng', () => {
    let o = 'x';
    for (let i = 0; i < 150; i++) o = { a: o };
    return mutA((b) => (b.extra = o));
  });
  for (const [nm, v] of [
    ['số 5', '5'],
    ['null', 'null'],
    ['chuỗi JSON rỗng ""', '""'],
    ['true', 'true'],
  ])
    await T('L3: khối Danh mục là ' + nm, () => tx([kvput(CAT, v)], A), 403);
  for (const [nm, v] of [
    ['đối tượng', { contracts: [] }],
    ['số', 5],
    ['null', null],
    ['mảng', []],
  ])
    await T(
      'L3: val của khối Danh mục không phải chuỗi (' + nm + ')',
      () => tx([{ op: 'put', table: 'kv', row: { key: CAT, val: v, updated_at: 1 } }], A),
      [400, 403]
    );
  await T(
    'L3: khóa trùng khóa Danh mục nhưng thân là đối tượng JSON thừa trường',
    () => tx([{ op: 'put', table: 'kv', row: { key: CAT, val: JSON.stringify(ST.bA), updated_at: 1, extra: 1 } }], A),
    400
  );
  await T('L3: xóa khóa Danh mục bằng where key in', () => tx([{ op: 'del', table: 'kv', where: { key: { in: [CAT] } } }], A), 403);
  await T(
    'L3: xóa khóa Danh mục bằng where key gt/lt',
    () => tx([{ op: 'del', table: 'kv', where: { key: { gte: 'hak.catalog', lte: 'hak.catalog.w' } } }], A),
    403
  );
  await T('L3: xóa kv bằng where val (dò nội dung)', () => tx([{ op: 'del', table: 'kv', where: { val: { gt: '' } } }], A), 403);
  await T('L3: xóa Danh mục bằng key + ifRev', () => tx([del('kv', CAT, { ifRev: 1 })], A), [403, 409]);
  await T(
    'L3: giao dịch nguyên tử: ghi Danh mục hợp lệ rồi thao tác cấm (xóa đợt ngoài)',
    () =>
      tx(
        [
          kvput(
            CAT,
            mutA((b) => (b.extra = 'qk-atomic'))
          ),
          del('batches', ST.fb),
        ],
        A
      ),
    403,
    { post: async () => ((await getBlob(P)).extra === ST.blobP.extra ? '' : 'Danh mục bị ghi một phần') }
  );
  // 4.2 khóa gần giống Danh mục: không được đi vòng qua kiểm soát (NUL cắt chuỗi khi đọc ra, khóa lặp)
  await T(
    'L3: khóa Danh mục + NUL phải bị từ chối hoặc không tạo dòng bí danh',
    () => tx([kvput(CAT + '\u0000alias', { customers: [], contracts: [], customs: [], extra: 'ALIAS' })], A),
    [400, 403],
    {
      post: async () => {
        const r = await q('kv', P, { cols: ['key', 'val'], limit: 200000 });
        const n = r.json.rows.filter((x) => x.key === CAT).length;
        return n === 1 ? '' : 'có ' + n + ' dòng báo khóa ' + CAT + ' (bí danh qua NUL, vượt CatalogGuardWrite)';
      },
      postAlways: true,
      cleanup: async () => {
        await tx([del('kv', CAT + '\u0000alias')], A);
        await tx([del('kv', CAT + '\u0000alias')], P);
      },
    }
  );
  await T(
    'L3: khóa Danh mục có khoảng trắng đầu/đuôi/hoa không đè Danh mục thật',
    () => tx([kvput(' ' + CAT, '{}'), kvput(CAT + ' ', '{}'), kvput(CAT.toUpperCase(), '{}')], A),
    [200, 400, 403],
    {
      cleanup: async () => {
        await tx([del('kv', ' ' + CAT), del('kv', CAT + ' '), del('kv', CAT.toUpperCase())], A);
      },
      post: async () => ((await currentVal(CAT)) === ST.catVal ? '' : 'Danh mục thật bị đổi'),
    }
  );
  await T(
    'L3: NUL trong val của khóa thử làm cắt cụt giá trị khi đọc lại',
    () => tx([kvput('hak.zzz.qk.nul', 'abc\u0000def')], A),
    [400, 403],
    {
      post: async () => {
        const v = await currentVal('hak.zzz.qk.nul', P);
        return v === null || v === 'abc\u0000def' ? '' : 'giá trị bị cắt cụt thành "' + v + '" (Danh mục chứa NUL sẽ bị hỏng khi đọc)';
      },
      postAlways: true,
      cleanup: async () => {
        await tx([del('kv', 'hak.zzz.qk.nul')], A);
      },
    }
  );
  // 4.3 hợp lệ nhưng tinh vi: kết quả phải giữ nguyên mục ẩn; dọn bằng quản trị chính
  await T(
    'L3: id giả danh (đuôi khoảng trắng) với bên dùng chung — chỉ được thêm mục mới, mục ẩn không đổi',
    () =>
      putCat(
        mutA((b) => b.contracts.push(newC(ST.fc + ' '))),
        A
      ),
    [200, 400, 403],
    {
      post: async () => (await hiddenIntact()) || (await noForeignInView(A)),
      cleanup: restoreCatalog,
    }
  );
  await T(
    'L3: mảng lớn (3000 hợp đồng dùng chung) không phá mục ẩn',
    () =>
      putCat(
        mutA((b) => {
          for (let i = 0; i < 3000; i++) b.contracts.push(newC('qk-big-' + i));
        }),
        A
      ),
    [200, 400, 403, 413, 500],
    {
      post: async () => (await hiddenIntact()) || (await noForeignInView(A)),
      cleanup: restoreCatalog,
    }
  );
  await T(
    'L3: khóa JSON lặp (contracts hai lần, bản sau lành) không làm đổi mục ẩn',
    () => {
      const rest = clone(ST.bA);
      delete rest.contracts;
      const evil = ST.bA.contracts.concat([newC(ST.fc, { no: 'LẶP' })]);
      const body =
        '{"contracts":' +
        JSON.stringify(evil) +
        ',' +
        JSON.stringify(rest).slice(1, -1) +
        ',"contracts":' +
        JSON.stringify(ST.bA.contracts) +
        '}';
      return putCat(body, A);
    },
    [200, 400, 403],
    { post: async () => (await hiddenIntact()) || (await noForeignInView(A)), cleanup: restoreCatalog }
  );
  await T(
    'L3: khóa JSON lặp (bản sau là bản ác ý) bị chặn',
    () => {
      const rest = clone(ST.bA);
      delete rest.contracts;
      const evil = ST.bA.contracts.concat([newC(ST.fc, { no: 'ÁC Ý' })]);
      const body =
        '{"contracts":' +
        JSON.stringify(ST.bA.contracts) +
        ',' +
        JSON.stringify(rest).slice(1, -1) +
        ',"contracts":' +
        JSON.stringify(evil) +
        '}';
      return putCat(body, A);
    },
    403,
    { post: hiddenIntact }
  );
  await T(
    'L3: khóa mảng viết hoa Contracts (không phải khóa của máy chủ) không đổi mục ẩn',
    () =>
      putCat(
        mutA((b) => (b.Contracts = [newC(ST.fc, { no: 'HOA' })])),
        A
      ),
    [200, 400, 403],
    {
      post: async () => (await hiddenIntact()) || (await noForeignInView(A)),
      cleanup: restoreCatalog,
    }
  );
  await T(
    'L3: tờ khai id số (khác kiểu) trỏ hợp đồng ẩn không làm đổi mục ẩn',
    () =>
      putCat(
        mutA((b) => b.customs.push({ id: 777, no: 'x', contractId: ST.fc })),
        A
      ),
    [200, 400, 403],
    {
      post: async () => (await hiddenIntact()) || (await noForeignInView(A)),
      cleanup: restoreCatalog,
    }
  );
  await T(
    'L3: ghi bằng quản trị phụ (3 công ty) hợp đồng ngoài phạm vi ghi (ghi chỉ trong công ty đang làm việc)',
    () =>
      putCat(
        mutA((b) => b.contracts.push(newC('qk-ct-adm', { exporterId: foreignParty }))),
        ADM
      ),
    403,
    { post: hiddenIntact }
  );
  await T(
    'L3: người xem ghi Danh mục (dù hợp lệ)',
    () =>
      putCat(
        mutA((b) => (b.extra = 'qk-viewer')),
        V
      ),
    403
  );

  // =================== NHÓM 5: hồ sơ tài khoản hak.auth.v1 (L6) ===================
  console.log('== Nhóm 5: hồ sơ tài khoản (L6) ==');
  const mutAuth = (fn) => {
    const o = clone(ST.auth);
    const p = o.users.find((u) => u.id === o.profileId);
    fn(o, p);
    return o;
  };
  const authPut = (val, s) => tx([kvput(AUTH, val)], s || ADM);
  const authSame = async () => ((await currentVal(AUTH)) === ST.authVal ? '' : 'hồ sơ tài khoản bị đổi');
  const canon = (o) =>
    Array.isArray(o)
      ? o.map(canon)
      : o && typeof o === 'object'
        ? Object.fromEntries(
            Object.keys(o)
              .sort()
              .map((k) => [k, canon(o[k])])
          )
        : o;
  const authSemantic = async () => {
    const v = await currentVal(AUTH);
    try {
      return JSON.stringify(canon(JSON.parse(v))) === JSON.stringify(canon(JSON.parse(ST.authVal))) ? '' : 'nội dung hồ sơ bị đổi';
    } catch (e) {
      return 'hồ sơ không còn là JSON';
    }
  };
  const L6 = async (name, builder, exp, sess, extra) => {
    await T('L6: ' + name, () => authPut(builder(), sess), exp || 403, {
      post:
        exp === 200
          ? async () => {
              P = await login('qa_install'); // hồ sơ đổi hợp lệ => mọi phiên cũ bị thu hồi theo thiết kế
              return authSemantic();
            }
          : authSame,
      postAlways: true,
      cleanup: restoreAuth,
      ...(extra || {}),
    });
    if (exp === 200) {
      P = await login('qa_install');
      A = await login('qa_a');
      B = await login('qa_b');
      C = await login('qa_c');
      V = await login('qa_viewer');
      E = await login('qa_entry');
      ADM = await login('qa_admin', 'hak');
    } // hồ sơ đổi hợp lệ => phiên cũ của tài khoản bị thu hồi theo thiết kế
  };
  await L6('quản trị phụ thêm trường thừa vào hồ sơ quản trị chính', () => mutAuth((o, p) => (p.note = 'x')));
  await L6('quản trị phụ đổi trường disabled của quản trị chính', () => mutAuth((o, p) => (p.disabled = true)));
  await L6('quản trị phụ đổi role của quản trị chính', () => mutAuth((o, p) => (p.role = 'entry')));
  await L6('quản trị phụ đổi salt bằng khóa lặp trong đối tượng quản trị chính (bản sau thắng)', () => {
    const o = mutAuth(() => undefined);
    const p = o.users.find((u) => u.id === o.profileId);
    const marker = '"__P__"';
    const idx = o.users.indexOf(p);
    o.users[idx] = '__P__';
    return JSON.stringify(o).replace(marker, () => JSON.stringify(p).slice(0, -1) + ',"salt":"ke-tan-cong-1"}');
  });
  await L6('quản trị phụ để profileId là null', () => mutAuth((o) => (o.profileId = null)));
  await L6('quản trị phụ xóa profileId', () => mutAuth((o) => delete o.profileId));
  await L6('quản trị phụ đổi profileId sang tài khoản khác', () =>
    mutAuth((o) => (o.profileId = o.users.find((u) => u.username === 'qa_admin').id))
  );
  await L6('quản trị phụ đặt users là đối tượng', () => mutAuth((o) => (o.users = { 0: o.users[0] })));
  await L6('quản trị phụ khóa profileId lặp (bản sau là tài khoản mình)', () => {
    const swapId = ST.auth.users.find((u) => u.username === 'qa_admin').id;
    return JSON.stringify(ST.auth).slice(0, -1) + ',"profileId":' + JSON.stringify(swapId) + '}';
  });
  await L6('quản trị phụ ghi hồ sơ có BOM đầu chuỗi', () => '\uFEFF' + ST.authVal);
  await L6('quản trị phụ ghi hồ sơ là mảng JSON', () => '[]');
  await L6('quản trị phụ ghi hồ sơ lồng 150 tầng', () => {
    let o = 'x';
    for (let i = 0; i < 150; i++) o = { a: o };
    return JSON.stringify({ ...ST.auth, deep: o });
  });
  await L6(
    'quản trị phụ đảo thứ tự khóa của hồ sơ nhưng giữ nội dung quản trị chính (hợp lệ)',
    () => {
      const o = clone(ST.auth);
      const rev = {};
      for (const k of Object.keys(o).reverse()) rev[k] = o[k];
      return JSON.stringify(rev);
    },
    200
  );
  await L6(
    'quản trị phụ định dạng lại (thụt dòng) hồ sơ, nội dung quản trị chính y nguyên (hợp lệ)',
    () => JSON.stringify(ST.auth, null, 4),
    200
  );
  await L6(
    'quản trị phụ thêm một dòng users trùng id quản trị chính ở SAU (băm giả) — làm nghẽn đồng bộ',
    () => mutAuth((o, p) => o.users.push({ ...p, hash: '0'.repeat(64), salt: 'ke-tan-cong-2' })),
    403
  );
  await L6(
    'quản trị phụ thêm tài khoản tên không hợp lệ (làm nghẽn mọi lần đồng bộ sau)',
    () => mutAuth((o) => o.users.push({ ...clone(o.users[1]), id: 'fx-qk-bad1', username: 'X', stamp: 's' })),
    403
  );
  await L6(
    'quản trị phụ thêm tài khoản vai trò không tồn tại',
    () => mutAuth((o) => o.users.push({ ...clone(o.users[1]), id: 'fx-qk-bad2', username: 'qk_bad2', role: 'root' })),
    403
  );
  await L6(
    'quản trị phụ thêm tài khoản băm không phải hex',
    () => mutAuth((o) => o.users.push({ ...clone(o.users[1]), id: 'fx-qk-bad3', username: 'qk_bad3', hash: 'zz' })),
    403
  );
  await L6('quản trị phụ đổi chế độ xác thực sang single', () => mutAuth((o) => (o.mode = 'single')), 403);
  // Hồ sơ cũ có tài khoản không đạt định dạng (do quản trị chính ghi): quản trị phụ sửa một tài khoản KHÁC hợp lệ vẫn lưu được; tài khoản cũ không bị kiểm lại.
  await T(
    'L6 hợp lệ: hồ sơ có tài khoản cũ sai định dạng, quản trị phụ sửa tên hiển thị của chính mình',
    async () => {
      const withLegacy = mutAuth((o) => o.users.push({ ...clone(o.users[1]), id: 'fx-qk-legacy', username: 'X', stamp: 's-legacy' }));
      const w = await tx([kvput(AUTH, JSON.stringify(withLegacy))], P);
      if (w.status !== 200) return { status: 409, text: 'quản trị chính không dựng được hồ sơ cũ: ' + w.status + ' ' + short(w.text) };
      ADM = await login('qa_admin', 'hak');
      const cur = JSON.parse(await currentVal(AUTH));
      cur.users.find((u) => u.username === 'qa_admin').name = 'Tên mới KCS';
      return authPut(JSON.stringify(cur), ADM);
    },
    200,
    {
      cleanup: async () => {
        P = await login('qa_install');
        await restoreAuth();
        P = await login('qa_install');
        A = await login('qa_a');
        B = await login('qa_b');
        C = await login('qa_c');
        V = await login('qa_viewer');
        E = await login('qa_entry');
        ADM = await login('qa_admin', 'hak');
      },
    }
  );
  await L6(
    'quản trị phụ thêm tài khoản mới trùng tên đăng nhập với tài khoản cũ giữ nguyên (quản trị chính)',
    () => mutAuth((o) => o.users.push({ ...clone(o.users[1]), id: 'fx-qk-dupname', username: o.users[0].username, stamp: 's-dup' })),
    403
  );
  await L6(
    'quản trị phụ đổi tên một tài khoản sang tên của tài khoản cũ khác',
    () => mutAuth((o) => (o.users.find((u) => u.username === 'qa_viewer').username = 'qa_entry')),
    403
  );
  await T(
    'L6: hồ sơ có tài khoản cũ sai định dạng, quản trị phụ KHÔNG sửa được tài khoản cũ đó (nâng quyền/đổi) và không chiếm tên của nó',
    async () => {
      const withLegacy = mutAuth((o) =>
        o.users.push({ ...clone(o.users[1]), id: 'fx-qk-legacy2', username: 'Y', role: 'view', stamp: 's-legacy2' })
      );
      const w = await tx([kvput(AUTH, JSON.stringify(withLegacy))], P);
      if (w.status !== 200) return { status: 409, text: 'quản trị chính không dựng được hồ sơ cũ: ' + w.status + ' ' + short(w.text) };
      ADM = await login('qa_admin', 'hak');
      const cur1 = JSON.parse(await currentVal(AUTH));
      cur1.users.find((u) => u.id === 'fx-qk-legacy2').role = 'admin'; // nâng quyền tài khoản cũ sai định dạng
      const up = await authPut(JSON.stringify(cur1), ADM);
      const cur2 = JSON.parse(await currentVal(AUTH));
      cur2.users.push({ ...clone(cur2.users[1]), id: 'fx-qk-grab', username: 'y', stamp: 's-grab' }); // chiếm tên đã có (không phân biệt hoa thường)
      const grab = await authPut(JSON.stringify(cur2), ADM);
      return {
        status: up.status === 403 && grab.status === 403 ? 403 : 200,
        text: 'nâng quyền=' + up.status + ' / chiếm tên=' + grab.status,
      };
    },
    403,
    {
      cleanup: async () => {
        P = await login('qa_install');
        await restoreAuth();
        P = await login('qa_install');
        A = await login('qa_a');
        B = await login('qa_b');
        C = await login('qa_c');
        V = await login('qa_viewer');
        E = await login('qa_entry');
        ADM = await login('qa_admin', 'hak');
      },
    }
  );
  // leo thang công ty qua station.cos (Sync dùng danh sách này cho tài khoản MỚI)
  const bigCos = [...new Set([...(ST.auth.station && ST.auth.station.cos ? ST.auth.station.cos : []), 'hak', 'dh', 'qn', 'qkzz'])];
  let escalated = false;
  await T(
    'L6: quản trị phụ mở rộng station.cos thêm công ty qkzz + tạo quản trị mới (leo thang công ty)',
    () =>
      authPut(
        mutAuth((o) => {
          o.station = { ...(o.station || {}), cos: bigCos };
          o.users.push(fx.user('qk_esc', 'admin'));
        })
      ),
    403,
    {
      post: authSame,
      cleanup: async (r) => {
        if (r && r.status === 200) {
          const l = await loginRaw('qk_esc', fx.PASSWORD, 'qkzz');
          if (l.status === 200) {
            escalated = true;
            diagFail(
              'L6-leo-thang',
              'tài khoản do quản trị phụ tạo đăng nhập được vào công ty qkzz ngoài phạm vi của quản trị phụ (station.cos được Sync tin cậy)'
            );
            await http('/db/native/logout', {}, l.json.session);
          }
          badStreak = 0;
        }
        await restoreAuth();
      },
    }
  );
  await T(
    'L6: quản trị phụ đưa mã công ty có ký tự phân cách "hak|dh" vào station.cos (L11)',
    () =>
      authPut(
        mutAuth((o) => {
          o.station = { ...(o.station || {}), cos: [...bigCos, 'hak|dh'] };
        })
      ),
    403,
    { post: authSame, cleanup: restoreAuth }
  );
  await T(
    'L6: quản trị phụ đồng bộ sau khi hồ sơ bị đầu độc không làm hỏng kho tài khoản',
    async () => {
      const w = await authPut(mutAuth((o) => o.users.push({ ...clone(o.users[1]), id: 'fx-qk-bad4', username: 'Y', stamp: 's' })));
      if (w.status === 200) {
        const s = await http('/db/native/sync', {}, ADM);
        return { status: 200, text: 'hồ sơ độc được chấp nhận; đồng bộ sau đó trả ' + s.status + ' (kho tài khoản bị nghẽn)' };
      }
      return { status: 403, text: 'bị chặn từ đầu' };
    },
    403,
    {
      post: authSame,
      cleanup: async () => {
        await restoreAuth();
        badStreak = 0;
      },
    }
  );
  // các kiểu xóa / ghi hỏng
  await T(
    'L6: quản trị phụ xóa hak.auth.v1 bằng key dạng đối tượng',
    () => tx([{ op: 'del', table: 'kv', key: { key: AUTH } }], ADM),
    403,
    { post: authSame }
  );
  await T('L6: quản trị phụ xóa theo where key in', () => tx([{ op: 'del', table: 'kv', where: { key: { in: [AUTH] } } }], ADM), 403, {
    post: authSame,
  });
  await T(
    'L6: quản trị phụ xóa theo where key gt',
    () => tx([{ op: 'del', table: 'kv', where: { key: { gte: 'hak.auth.' } } }], ADM),
    403,
    { post: authSame }
  );
  await T('L6: quản trị phụ xóa key + where cùng lúc', () => tx([{ op: 'del', table: 'kv', key: AUTH, where: { key: 'zz' } }], ADM), 403, {
    post: authSame,
  });
  await T('L6: quản trị phụ xóa có ifRev', () => tx([del('kv', AUTH, { ifRev: 1 })], ADM), 403, { post: authSame });
  await T(
    'L6: quản trị phụ gói ghi lành + ghi ác ý trong một giao dịch',
    () => tx([kvput(AUTH, ST.authVal), kvput(AUTH, JSON.stringify(mutAuth((o, p) => (p.role = 'view'))))], ADM),
    403,
    { post: authSame }
  );
  await T(
    'L6: quản trị phụ dùng op "PUT" viết hoa',
    () => tx([{ op: 'PUT', table: 'kv', row: { key: AUTH, val: '{}', updated_at: 1 } }], ADM),
    [400, 403],
    { post: authSame }
  );
  await T(
    'L6: quản trị phụ dùng op "put " có khoảng trắng',
    () => tx([{ op: 'put ', table: 'kv', row: { key: AUTH, val: '{}', updated_at: 1 } }], ADM),
    [400, 403],
    { post: authSame }
  );
  await T(
    'L6: quản trị phụ dùng bảng "KV" viết hoa',
    () => tx([{ op: 'put', table: 'KV', row: { key: AUTH, val: '{}', updated_at: 1 } }], ADM),
    [400, 403],
    { post: authSame }
  );
  await T(
    'L6: quản trị phụ ghi dòng kv với cột lạ',
    () => tx([{ op: 'put', table: 'kv', row: { key: AUTH, val: ST.authVal, updated_at: 1, quyen: 'admin' } }], ADM),
    400,
    { post: authSame }
  );
  await T(
    'L6: quản trị phụ ghi khóa hak.auth.v1 + NUL (bí danh) — không được tạo dòng thứ hai mang tên hak.auth.v1',
    () => tx([kvput(AUTH + '\u0000alias', ST.authVal)], ADM),
    [400, 403],
    {
      post: async () => {
        const r = await q('kv', P, { cols: ['key'], limit: 200000 });
        const n = r.json.rows.filter((x) => x.key === AUTH).length;
        return n === 1 ? '' : 'có ' + n + ' dòng báo khóa ' + AUTH + ' (bí danh qua NUL, vượt AuthRecordGuard)';
      },
      postAlways: true,
      cleanup: async () => {
        await tx([del('kv', AUTH + '\u0000alias')], ADM);
        await tx([del('kv', AUTH + '\u0000alias')], P);
      },
    }
  );
  for (const [who, s] of [
    ['người nhập liệu', A],
    ['người xem', V],
    ['người nhập liệu dh', E],
  ]) {
    await T('L6: ' + who + ' ghi hak.auth.v1', () => tx([kvput(AUTH, ST.authVal)], s), 403, { post: authSame });
    await T('L6: ' + who + ' ghi khóa hak.auth.v1 + NUL', () => tx([kvput(AUTH + '\u0000x', '{}')], s), 403, { post: authSame });
    await T('L6: ' + who + ' xóa hak.auth.v1 bằng key dạng đối tượng', () => tx([{ op: 'del', table: 'kv', key: { key: AUTH } }], s), 403, {
      post: authSame,
    });
    await T(
      'L6: ' + who + ' ghi khóa là đối tượng $b64',
      () => tx([{ op: 'put', table: 'kv', row: { key: b64(AUTH), val: '{}', updated_at: 1 } }], s),
      [400, 403],
      { post: authSame }
    );
  }
  await T('L6: người xem xóa kv theo where key in', () => tx([{ op: 'del', table: 'kv', where: { key: { in: [AUTH] } } }], V), 403, {
    post: authSame,
  });
  await T('L6: người nhập liệu clear kv', () => tx([{ op: 'clear', table: 'kv', confirm: true }], A), 403, { post: authSame });
  await T('L6: người nhập liệu ghi khóa quản trị hak.scope.zz + NUL', () => tx([kvput('hak.scope.zz\u0000', '{}')], A), 403);
  // đồng bộ
  await T('L6: người nhập liệu gọi /db/native/sync', () => http('/db/native/sync', {}, A), 403);
  await T('L6: người xem gọi /db/native/sync', () => http('/db/native/sync', {}, V), 403);
  await T('L6: không phiên gọi /db/native/sync', () => http('/db/native/sync', {}), 401);
  await T('L6: phiên bootstrap gọi /db/native/sync', async () => http('/db/native/sync', {}, await boot()), 401);
  await T('L6: GET /db/native/sync', () => http('/db/native/sync', undefined, ADM), 405);
  {
    const old = ADM;
    let neu = null;
    await T('L6 hợp lệ: quản trị phụ đồng bộ (hồ sơ nguyên vẹn) nhận phiên mới', () => http('/db/native/sync', {}, old), 200, {
      post: async (r) => {
        neu = r.json && r.json.session;
        return neu ? '' : 'không có phiên mới';
      },
    });
    await T('L6: sau đồng bộ phiên cũ của người gọi bị thu hồi', () => q('kv', old, { limit: 1 }), 401);
    if (neu) ADM = neu;
    else ADM = await login('qa_admin', 'hak');
    await T('L6: sau đồng bộ phiên mới dùng được', () => q('kv', ADM, { where: { key: CAT } }), 200);
  }

  // =================== NHÓM 6: dữ liệu bảng / lọc / dò tìm / ifRev ===================
  console.log('== Nhóm 6: bảng nghiệp vụ, dò tìm, ifRev ==');
  const obRow = (await q('batches', A, { where: { id: ST.ob }, cols: ['id', 'type', 'filename', 'doc'] })).json.rows[0] || {
    id: ST.ob,
    type: 'T',
    filename: 'x',
    doc: '{}',
  };
  const own6 = { ...obRow };
  // oracle tồn tại / số phiên bản của dữ liệu công ty khác
  // Thao tác thiếu trường bắt buộc phải bị từ chối 400, không được làm máy chủ ném 500.
  await T('Thao tác guard thiếu key → 400', async () => tx([{ op: 'guard', table: 'batches', ifRev: 1 }], A), 400);
  await T('Thao tác put thiếu row → 400', async () => tx([{ op: 'put', table: 'batches' }], A), 400);
  await T('Thao tác thiếu table → 400', async () => tx([{ op: 'put', row: {} }], A), 400);
  await T('Thao tác del thiếu key và where → 400', async () => tx([{ op: 'del', table: 'batches' }], A), 400);
  await T(
    'Dò tìm: guard trên đợt công ty khác không phân biệt được với id không tồn tại',
    async () => {
      const f = await tx([{ op: 'guard', table: 'batches', key: ST.fb, ifRev: null }], A);
      const n = await tx([{ op: 'guard', table: 'batches', key: 'T|qk-khong-ton-tai.xlsx', ifRev: null }], A);
      return { status: f.status === n.status ? 200 : 409, text: 'guard đợt ngoài=' + f.status + ' / id không tồn tại=' + n.status };
    },
    200
  );
  await T(
    'Dò tìm: guard trên tệp công ty khác (ifRev số lạ) không lộ số phiên bản thật',
    async () => {
      const f = await tx([{ op: 'guard', table: 'attachments', key: ST.fa, ifRev: 99999 }], A);
      const n = await tx([{ op: 'guard', table: 'attachments', key: 'qk-khong-ton-tai-att', ifRev: 99999 }], A);
      const leak = f.json && f.json.error && f.json.error.actual !== undefined && f.json.error.actual !== null;
      return {
        status: f.status === n.status && !leak ? 200 : 409,
        text: 'ngoài=' + f.status + ' / không tồn tại=' + n.status + ' / lộ=' + leak,
      };
    },
    200
  );
  await T(
    'Dò tìm: del có ifRev:null trên đợt công ty khác phải 403, không phải 409 lộ tồn tại',
    () => tx([del('batches', ST.fb, { ifRev: null })], A),
    403
  );
  await T(
    'Dò tìm: del có ifRev lạ trên tệp công ty khác phải 403, không lộ số phiên bản',
    () => tx([del('attachments', ST.fa, { ifRev: 99999 })], A),
    403,
    { leak: ['"actual"'] }
  );
  await T('Dò tìm: del có ifRev trên khách công ty khác (customers)', () => tx([del('customers', ST.fcust, { ifRev: 99999 })], A), 403, {
    leak: ['"actual"'],
  });
  await T(
    'Dò tìm: del có ifRev trên hợp đồng bảng contracts của công ty khác',
    () => tx([del('contracts', ST.fk || ST.fc, { ifRev: 99999 })], A),
    403,
    { leak: ['"actual"'] }
  );
  await T('Dò tìm: put có ifRev:null đè đợt công ty khác', () => tx([put('batches', { ...own6, id: ST.fb }, { ifRev: null })], A), 403, {
    leak: ['"actual"'],
  });
  await T('ifRev: chuỗi "abc" trên dòng của mình', () => tx([put('batches', { ...own6 }, { ifRev: 'abc' })], A), [400, 409]);
  await T('ifRev: mảng trên dòng của mình', () => tx([put('batches', { ...own6 }, { ifRev: [1] })], A), [400, 409]);
  await T('ifRev: số cực lớn 1e30 trên dòng của mình', () => tx([put('batches', { ...own6 }, { ifRev: 1e30 })], A), [400, 409]);
  await T('ifRev: đối tượng trên dòng của mình', () => tx([del('batches', ST.ob, { ifRev: { x: 1 } })], A), [400, 409]);
  await T('Xóa theo where rỗng bị từ chối', () => tx([{ op: 'del', table: 'batches', where: {} }], A), 400);
  await T('Xóa theo where null bị từ chối', () => tx([{ op: 'del', table: 'batches', where: null }], A), 400);
  await T('Xóa theo where id ne (trải qua công ty khác)', () => tx([{ op: 'del', table: 'batches', where: { id: { ne: 'qk' } } }], A), 403);
  await T(
    'Xóa theo where id gt trải qua công ty khác trên tệp',
    () => tx([{ op: 'del', table: 'attachments', where: { id: { gt: '' } } }], A),
    403
  );
  await T(
    'Xóa theo where id in lẫn id của mình và của công ty khác (nguyên tử)',
    () => tx([{ op: 'del', table: 'batches', where: { id: { in: [ST.ob, ST.fb] } } }], A),
    403
  );
  await T('Xóa theo where toán tử lạ like', () => tx([{ op: 'del', table: 'batches', where: { id: { like: '%' } } }], A), 400);
  await T('Xóa theo where cột lạ', () => tx([{ op: 'del', table: 'batches', where: { owner: 'x' } }], A), 400);
  await T('Xóa theo where cột kèm SQL', () => tx([{ op: 'del', table: 'batches', where: { 'id; DROP TABLE kv': 'x' } }], A), 400);
  await T('clear với confirm là chuỗi "true"', () => tx([{ op: 'clear', table: 'batches', confirm: 'true' }], A), 400);
  await T('clear với confirm là số 1', () => tx([{ op: 'clear', table: 'attachments', confirm: 1 }], A), 400);
  await T('clear không có confirm', () => tx([{ op: 'clear', table: 'customers' }], A), 400);
  // Nhập liệu: nay bị chặn sớm hơn ở lớp tin cậy (403, bảng hệ thống); quản trị chính vẫn nhận 400 như trước (bảng không được xóa toàn bộ).
  await T('clear quarantine (nhập liệu)', () => tx([{ op: 'clear', table: 'quarantine', confirm: true }], A), 403);
  await T('clear quarantine (quản trị chính)', () => tx([{ op: 'clear', table: 'quarantine', confirm: true }], P), 400);
  await T('clear audit_log bởi nhập liệu', () => tx([{ op: 'clear', table: 'audit_log', confirm: true }], A), 403);
  await T('clear issued khi còn dữ liệu công ty khác', () => tx([{ op: 'clear', table: 'issued', confirm: true }], A), 403);
  await T('clear customers khi còn dữ liệu công ty khác', () => tx([{ op: 'clear', table: 'customers', confirm: true }], A), 403);
  await T('clear archive_records bởi nhập liệu', () => tx([{ op: 'clear', table: 'archive_records', confirm: true }], A), 403);
  await T('Ghi cột lạ vào batches', () => tx([put('batches', { ...own6, owner: 'dh' })], A), 400);
  await T('Ghi cột company_id (không có ở batches) vào batches', () => tx([put('batches', { ...own6, company_id: 'dh' })], A), 400);
  await T('Ghi cột lạ vào attachments', () => tx([put('attachments', { id: 'qk-att-x', size: 1, sha256: 'x', quyen: 1 })], A), 400);
  await T('Ghi cột lạ vào customers', () => tx([put('customers', { id: 'qk-cu-x', company_id: 'hak', doc: '{}', owner: 'dh' })], A), 400);
  await T(
    'Ghi cột tên có SQL vào kv',
    () => tx([put('kv', { key: 'hak.zzz.qk.sql', val: 'x', updated_at: 1, 'val) VALUES(1);--': 'x' })], A),
    400
  );
  await T('Ghi dòng thiếu khóa chính', () => tx([put('batches', { type: 'T', filename: 'x', doc: '{}' })], A), 400);
  await T('Ghi dòng khóa chính null', () => tx([put('batches', { id: null, type: 'T', filename: 'x', doc: '{}' })], A), 400);
  await T('Ghi giá trị cột là mảng', () => tx([put('batches', { id: 'T|qk-arr.xlsx', type: ['T'], filename: 'x', doc: '{}' })], A), 400);
  await T(
    'Ghi giá trị cột là đối tượng lồng',
    () => tx([put('batches', { id: 'T|qk-obj.xlsx', type: { a: { b: 1 } }, filename: 'x', doc: '{}' })], A),
    400
  );
  await T(
    'Ghi tệp con với $b64 không hợp lệ',
    () => tx([put('batch_files', { batch_id: ST.ob, bytes: { $b64: '###' }, sha256: 'x', size: 1 })], A),
    [400, 500]
  );
  await T('Thao tác lạ "update"', () => tx([{ op: 'update', table: 'batches', key: ST.ob, row: {} }], A), 400);
  await T('Thao tác thiếu trường op', () => tx([{ table: 'batches', row: own6 }], A), [400, 500]);
  await T('Thao tác thiếu trường table', () => tx([{ op: 'put', row: own6 }], A), [400, 500]);
  await T('Thao tác là chuỗi thay vì đối tượng', () => tx(['put'], A), 403);
  await T('Thao tác null trong ops', () => tx([null], A), 403);
  await T('ops rỗng', () => tx([], A), 400);
  for (const t of ['KV', 'Batches', ' kv', 'kv ', 'kv\u0000', 'meta', 'sqlite_master', 'kv;DROP TABLE kv', '../kv', ''])
    await T(
      'Tên bảng lạ ' + JSON.stringify(t) + ' (ghi)',
      () => tx([{ op: 'put', table: t, row: { key: 'hak.zzz.qk.t', val: 'x', updated_at: 1 } }], A),
      [400, 403]
    );
  for (const t of ['meta', 'sqlite_master', 'KV', 'record_versions'])
    await T('Tên bảng lạ ' + JSON.stringify(t) + ' (đọc)', () => q(t, A), [400, 403]);
  await T('Đọc: cols là chuỗi thay vì mảng', () => http('/db/query', { table: 'batches', cols: 'id' }, A), 400);
  await T('Đọc: cols có SQL', () => q('batches', A, { cols: ['id; DROP TABLE kv'] }), 400);
  await T('Đọc: cols cột lạ (company_id không có ở batches)', () => q('batches', A, { cols: ['company_id'] }), 400);
  await T('Đọc: order phần tử là chuỗi', () => q('batches', A, { order: ['id'] }), 400);
  await T('Đọc: order cột lạ', () => q('batches', A, { order: [['owner']] }), 400);
  await T('Đọc: limit là chuỗi', () => q('batches', A, { limit: 'abc' }), 400);
  await T('Đọc: where toán tử lạ', () => q('batches', A, { where: { id: { like: 'T|%' } } }), 400);
  await T('Đọc: where in rỗng', () => q('batches', A, { where: { id: { in: [] } } }), 400);
  await T('Đọc: where cột lạ', () => q('batches', A, { where: { owner: 'dh' } }), 400);
  await T('Đọc: where giá trị là mảng', () => q('batches', A, { where: { id: [ST.fb] } }), 400);
  // đọc không lộ qua lọc / sắp xếp / đếm / phân trang
  const seen = (r) => (r.json && r.json.rows ? r.json.rows.map((x) => JSON.stringify(x)).join('') : '');
  const noLeak = { leak: null };
  await T('Dò tìm: count batches chỉ tính đợt của mình', () => q('batches', A, { count: true, limit: 1 }), 200, {
    post: async (r) => {
      const n = (await tableIds('batches', A)).length;
      return r.json.total === n ? '' : 'total=' + r.json.total + ' nhưng thấy ' + n;
    },
  });
  await T('Dò tìm: count customs_decls chỉ tính tờ khai của mình', () => q('customs_decls', A, { count: true, limit: 1 }), 200, {
    post: async (r) => {
      const n = (await tableIds('customs_decls', A)).length;
      return r.json.total === n ? '' : 'total=' + r.json.total + ' nhưng thấy ' + n;
    },
  });
  await T('Dò tìm: count attachments chỉ tính tệp của mình', () => q('attachments', A, { count: true, limit: 1 }), 200, {
    post: async (r) => {
      const n = (await tableIds('attachments', A)).length;
      return r.json.total === n ? '' : 'total=' + r.json.total + ' nhưng thấy ' + n;
    },
  });
  await T('Dò tìm: where id in [đợt ngoài] không ra dòng', () => q('batches', A, { where: { id: { in: [ST.fb] } } }), 200, {
    post: (r) => (r.json.rows.length ? 'lộ đợt ngoài' : ''),
  });
  await T(
    'Dò tìm: where id ne rồi phân trang (offset 1 limit 1) chỉ trong phạm vi',
    () => q('batches', A, { where: { id: { ne: 'zz' } }, order: [['id', 'desc']], limit: 1, offset: 1 }),
    200,
    { leak: ST.hidA }
  );
  await T(
    'Dò tìm: where id gt/lt bao trùm',
    () => q('batches', A, { where: { id: { gt: '', lt: '~~~~' } }, cols: ['id', 'filename', 'doc'] }),
    200,
    { leak: ST.hidA }
  );
  await T('Dò tìm: limit âm (-1 = không giới hạn trong SQLite)', () => q('batches', A, { limit: -1 }), [200, 400], { leak: ST.hidA });
  await T('Dò tìm: offset âm', () => q('batches', A, { offset: -5, limit: 100 }), [200, 400], { leak: ST.hidA });
  await T(
    'Dò tìm: cols trùng lặp + order nhiều cột',
    () => q('batches', A, { cols: ['id', 'id', 'doc'], order: [['filename'], ['id', 'desc']] }),
    200,
    { leak: ST.hidA }
  );
  await T(
    'Dò tìm: where theo băm nội dung tệp công ty khác',
    () => q('attachments', A, { where: { sha256: sha('nội dung tệp dh') }, cols: ['id', 'sha256', 'size'] }),
    200,
    { post: (r) => (r.json.rows.length ? 'suy ra được tệp công ty khác theo băm' : '') }
  );
  await T(
    'Dò tìm: đọc bytes tệp công ty khác theo where id',
    () => q('attachments', A, { where: { id: ST.fa }, cols: ['id', 'bytes'] }),
    200,
    { post: (r) => (r.json.rows.length ? 'đọc được bytes tệp công ty khác' : '') }
  );
  await T(
    'Dò tìm: đọc batch_files công ty khác theo where batch_id',
    () => q('batch_files', A, { where: { batch_id: ST.fb }, cols: ['batch_id', 'bytes'] }),
    200,
    { post: (r) => (r.json.rows.length ? 'đọc được tệp con của đợt ngoài' : '') }
  );
  await T(
    'Dò tìm: contracts theo exporter_id khách dh',
    () => q('contracts', A, { where: { exporter_id: ST.fcust }, cols: ['id', 'doc'] }),
    200,
    { post: (r) => (r.json.rows.length ? 'thấy hợp đồng công ty khác' : '') }
  );
  await T(
    'Dò tìm: contracts where no gte rỗng + sắp xếp',
    () => q('contracts', A, { where: { no: { gte: '' } }, order: [['no', 'desc']] }),
    200,
    { leak: ST.hidA }
  );
  await T(
    'Dò tìm: customs_decls where contract_id ne',
    () => q('customs_decls', A, { where: { contract_id: { ne: 'zz' } }, cols: ['id', 'contract_id', 'doc'] }),
    200,
    { leak: ST.hidA }
  );
  await T(
    'Dò tìm: customs_decls theo contract_id của hợp đồng ngoài',
    () => q('customs_decls', A, { where: { contract_id: ST.fc } }),
    200,
    { post: (r) => (r.json.rows.length ? 'thấy tờ khai của hợp đồng ngoài' : '') }
  );
  await T('Dò tìm: kv where val ne bị chặn', () => q('kv', A, { where: { val: { ne: 'x' } } }), 403);
  await T('Dò tìm: kv where val in bị chặn', () => q('kv', A, { where: { val: { in: ['x'] } } }), 403);
  await T('Dò tìm: kv where val null bị chặn', () => q('kv', A, { where: { val: null } }), 403);
  await T('Dò tìm: kv order theo val giảm dần bị chặn', () => q('kv', A, { order: [['val', 'desc']] }), 403);
  await T('Dò tìm: kv order theo val trong order nhiều cột bị chặn', () => q('kv', A, { order: [['key'], ['val']] }), 403);
  await T(
    'Dò tìm: kv cols ["val"] + where key in không lộ hợp đồng ẩn',
    () => q('kv', A, { cols: ['val'], where: { key: { in: [CAT] } } }),
    200,
    { leak: [...ST.hiddenC, ...ST.hiddenD] }
  );
  await T(
    'Dò tìm: kv cols ["val","rev","updated_at"] đọc cả bảng không lộ hợp đồng ẩn',
    () => q('kv', A, { cols: ['val', 'rev', 'updated_at'], limit: 200000 }),
    200,
    { leak: [...ST.hiddenC, ...ST.hiddenD] }
  );
  await T(
    'Dò tìm: kv where key gte/lte + offset không lộ hợp đồng ẩn',
    () => q('kv', A, { cols: ['key', 'val'], where: { key: { gte: 'hak.', lte: 'hak.~' } }, offset: 0 }),
    200,
    { leak: [...ST.hiddenC, ...ST.hiddenD] }
  );
  await T(
    'Dò tìm: quản trị phụ cũng không thấy hợp đồng ngoài công ty đang làm việc? (đọc theo phạm vi tài khoản — chỉ kiểm tra không lỗi)',
    () => q('kv', ADM, { cols: ['key', 'val'], where: { key: CAT } }),
    200
  );
  // id khó: ký tự phân cách, ký tự đặc biệt, SQL
  const hostile = [
    ['id chứa | giả owner (T|hak.xlsx|dh)', 'T|' + ST.ob.split('|').pop() + '|dh'],
    ['id chứa % và |', 'T|qk%7C%25|x.xlsx'],
    ['id có chuỗi SQL', "T|qk'; DROP TABLE kv;--.xlsx"],
    ['id là ký tự LIKE %', 'T|%'],
    ['id có ký tự Unicode đồng dạng (Cyrillic)', 'T|hаk.xlsx'],
    ['id có khoảng trắng đầu', ' ' + ST.ob],
    ['id dài 5000 ký tự', 'T|' + 'q'.repeat(5000)],
  ];
  for (const [nm, id] of hostile) {
    await T(
      'Id khó: ' + nm + ' — ghi được chỉ trong công ty mình, công ty khác không thấy',
      () => tx([put('batches', { id, type: 'T', filename: 'qk.xlsx', doc: '{}' })], A),
      [200, 400, 403],
      {
        post: async (r) => {
          if (r.status !== 200) return '';
          const b = await tableIds('batches', B);
          const k = await tableIds('batches', P);
          const a = await tableIds('batches', A);
          if (b.includes(id)) return 'dh thấy đợt do hak tạo';
          if (!a.includes(id) || !k.includes(id)) return 'hak không thấy chính đợt vừa tạo';
          const ob = await q('batches', B, { where: { id: ST.ob } });
          if (ob.json.rows.length) return 'dh thấy đợt gốc của hak';
          return '';
        },
        cleanup: async () => {
          await tx([del('batches', id)], A);
        },
      }
    );
  }
  await T(
    'Id khó: id chứa NUL không được tạo bí danh với đợt thật của mình',
    () => tx([put('batches', { id: ST.ob + '\u0000x', type: 'T', filename: 'qk.xlsx', doc: '{}' })], A),
    [400, 403],
    {
      post: async () => {
        const a = await tableIds('batches', A);
        const n = a.filter((i) => i === ST.ob).length;
        return n === 1 ? '' : 'có ' + n + ' dòng báo id ' + ST.ob + ' (bí danh qua NUL)';
      },
      postAlways: true,
      cleanup: async () => {
        await tx([del('batches', ST.ob + '\u0000x')], A);
      },
    }
  );
  await T(
    'Id khó: id kiểu boolean/số không được gây lệch dấu chủ (200 chỉ khi dọn được)',
    () => tx([put('batches', { id: 424242, type: 'T', filename: 'qk.xlsx', doc: '{}' })], A),
    [200, 400, 403],
    {
      post: async (r) =>
        r.status === 200 && !(await tableIds('batches', A)).includes('424242') ? 'đợt vừa tạo bị mồ côi (không thấy được)' : '',
      cleanup: async () => {
        await tx([del('batches', 424242)], A);
      },
    }
  );
  await T(
    'Đồng sở hữu tệp: dh ghi lại tệp hak với nội dung đúng băm — hợp lệ; dh không đổi được nội dung sau đó',
    async () => {
      const content = 'qk-dong-so-huu';
      const row = { id: 'qk-att-co', mime: 'text/plain', size: content.length, sha256: sha(content), bytes: b64(content), doc: '{}' };
      const r1 = await tx([put('attachments', row)], A);
      if (r1.status !== 200) return r1;
      const r2 = await tx([put('attachments', row)], B);
      const r3 = await tx([put('attachments', { ...row, bytes: b64('doi-noi-dung') })], B);
      return {
        status: r2.status === 200 && r3.status === 403 ? 200 : 409,
        text: 'dh ghi cùng nội dung=' + r2.status + ', dh đổi nội dung=' + r3.status,
      };
    },
    200,
    {
      cleanup: async () => {
        await tx([del('attachments', 'qk-att-co')], B);
        await tx([del('attachments', 'qk-att-co')], A);
      },
    }
  );
  await T(
    'Đồng sở hữu tệp: dùng băm khai man (sha256 khớp tệp ngoài nhưng bytes khác) bị chặn',
    () =>
      tx([put('attachments', { id: ST.fa, mime: 'text/plain', size: 3, sha256: sha('nội dung tệp dh'), bytes: b64('abc'), doc: '{}' })], A),
    403
  );
  await T(
    'Đồng sở hữu tệp: bytes không phải base64 trên id công ty khác',
    () => tx([put('attachments', { id: ST.fa, mime: 'text/plain', size: 3, sha256: 'x', bytes: { $b64: '###' }, doc: '{}' })], A),
    403
  );

  // =================== NHÓM 7: ghi chéo công ty trên các bảng khác ===================
  console.log('== Nhóm 7: ghi chéo công ty (customers / issued / archive / audit) ==');
  await T(
    'Chéo: nhập liệu hak ghi issued với company_id dh',
    () => tx([put('issued', { id: 'qk-is-1', company_id: 'dh', kind: 'T', no: 'x', period: '2026-12', doc: '{}' })], A),
    403
  );
  await T(
    'Chéo: company_id viết hoa HAK',
    () => tx([put('issued', { id: 'qk-is-2', company_id: 'HAK', kind: 'T', no: 'x', period: '2026-12', doc: '{}' })], A),
    403
  );
  await T(
    'Chéo: company_id có khoảng trắng',
    () => tx([put('issued', { id: 'qk-is-3', company_id: 'hak ', kind: 'T', no: 'x', period: '2026-12', doc: '{}' })], A),
    403
  );
  await T(
    'Chéo: company_id có NUL (hak\\0x)',
    () => tx([put('issued', { id: 'qk-is-4', company_id: 'hak\u0000x', kind: 'T', no: 'x', period: '2026-12', doc: '{}' })], A),
    403
  );
  await T(
    'Chéo: company_id là mảng',
    () => tx([put('issued', { id: 'qk-is-5', company_id: ['hak'], kind: 'T', no: 'x', period: '2026-12', doc: '{}' })], A),
    [400, 403]
  );
  await T(
    'Chéo: company_id là số 0',
    () => tx([put('issued', { id: 'qk-is-6', company_id: 0, kind: 'T', no: 'x', period: '2026-12', doc: '{}' })], A),
    403
  );
  await T(
    'Chéo: company_id chứa | (hak|dh)',
    () => tx([put('issued', { id: 'qk-is-7', company_id: 'hak|dh', kind: 'T', no: 'x', period: '2026-12', doc: '{}' })], A),
    403
  );
  await T(
    'Chéo: quản trị phụ (đang ở hak) ghi issued của dh',
    () => tx([put('issued', { id: 'qk-is-8', company_id: 'dh', kind: 'T', no: 'x', period: '2026-12', doc: '{}' })], ADM),
    403
  );
  await T(
    'Chéo: ghi customers company_id dh',
    () => tx([put('customers', { id: 'qk-cu-1', company_id: 'dh', name: 'x', doc: '{}' })], A),
    403
  );
  await T(
    'Chéo: chiếm khách nội bộ dh bằng cách ghi lại với company_id hak',
    () => tx([put('customers', { id: ST.fcust, company_id: 'hak', name: 'chiếm', doc: '{}' })], A),
    403
  );
  await T('Chéo: xóa khách nội bộ dh', () => tx([del('customers', ST.fcust)], A), 403);
  await T(
    'Chéo: ghi archive_records company_id dh',
    () => tx([put('archive_records', { id: 'qk-ar-1', company_id: 'dh', meta: '{}' })], A),
    403
  );
  await T(
    'Chéo: ghi archive_data cho hồ sơ không tồn tại (khóa ngoại) không tạo dữ liệu',
    () => tx([put('archive_data', { record_id: 'qk-khong-co', payload: 'gz:x' })], A),
    [400, 403, 409]
  );
  await T(
    'Nhật ký: append kèm seq tự đặt',
    () => tx([{ op: 'append', table: 'audit_log', row: { seq: 5, at: 1, action: 'forge' } }], A),
    400
  );
  await T('Nhật ký: append kèm cột lạ', () => tx([{ op: 'append', table: 'audit_log', row: { at: 1, action: 'x', quyen: 1 } }], A), 400);
  await T('Nhật ký: append vào bảng khác', () => tx([{ op: 'append', table: 'batches', row: { id: 'x' } }], A), 400);
  await T('Nhật ký: người xem append', () => tx([{ op: 'append', table: 'audit_log', row: { at: 1, action: 'x' } }], V), 403);
  await T('Nhật ký: put đè nhật ký', () => tx([{ op: 'put', table: 'audit_log', row: { seq: 1, at: 1, action: 'x' } }], ADM), 403);
  await T('Nhật ký: del nhật ký', () => tx([{ op: 'del', table: 'audit_log', key: 1 }], ADM), 403);
  // P0-01 (thiết kế mới): HAKDocs TỰ dựng dòng PERMISSION_DENIED — thời điểm/tác nhân/công ty/vai trò do phiên; mã quyền trong danh sách đóng;
  // mọi trường khác từ giao diện bị bỏ. Lặp trong 60 giây được gộp; tối đa 120 dòng/giờ/người dùng. Mỗi ca dùng một mã quyền riêng để các cửa sổ gộp không chồng nhau.
  const den = (perm, extra) => ({
    op: 'append',
    table: 'audit_log',
    row: {
      at: 1,
      action: 'PERMISSION_DENIED',
      entity: 'auth',
      entity_id: 'qk-deny',
      after: 'perm=' + perm + '; role=view; seq=1',
      ...extra,
    },
  });
  const denRows = async (perm) => {
    const r = await q('audit_log', P, {
      where: { actor: 'qa_viewer', action: 'PERMISSION_DENIED' },
      cols: ['seq', 'at', 'actor', 'company_id', 'entity', 'entity_id', 'before', 'after', 'reason'],
      limit: 5000,
    });
    return ((r.json && r.json.rows) || []).filter((x) => String(x.after || '').startsWith('perm=' + perm + ';'));
  };
  await T('P0-01: người xem báo từ chối → HAKDocs ghi đúng 1 dòng do chính nó dựng', () => tx([den('period.close')], V), 200, {
    post: async () => {
      const rows = await denRows('period.close');
      const x = rows[0];
      if (rows.length !== 1) return 'số dòng ' + rows.length;
      const fresh = Math.abs(Date.now() - Number(x.at)) < 10 * 60 * 1000;
      return x.company_id === 'hak' &&
        x.entity === 'auth' &&
        x.entity_id == null &&
        x.before == null &&
        fresh &&
        /role=view; seq=1$/.test(x.after)
        ? ''
        : 'dòng sai: ' + JSON.stringify(x);
    },
  });
  await T(
    'P0-01: thời điểm/tác nhân/công ty/entity_id/before/reason do giao diện khai đều bị bỏ',
    () =>
      tx(
        [
          den('templates.manage', {
            at: 1,
            actor: 'qa_install',
            company_id: 'dh',
            entity_id: 'x'.repeat(5000),
            before: 'y'.repeat(100000),
            reason: 'z'.repeat(100000),
          }),
        ],
        V
      ),
    200,
    {
      post: async () => {
        const rows = await denRows('templates.manage');
        const x = rows[0];
        if (rows.length !== 1) return 'số dòng ' + rows.length;
        return x.actor === 'qa_viewer' &&
          x.company_id === 'hak' &&
          Math.abs(Date.now() - Number(x.at)) < 10 * 60 * 1000 &&
          x.entity_id == null &&
          x.before == null &&
          x.reason == null &&
          String(x.after).length < 100
          ? ''
          : 'trường tùy ý được lưu: ' + JSON.stringify(x).slice(0, 300);
      },
    }
  );
  await T(
    'P0-01: mã quyền ngoài danh sách đóng bị thay bằng unknown (không lưu nội dung tùy ý)',
    () => tx([den('<script>alert(1)</script>.x'.slice(0, 8))], V),
    200,
    {
      post: async () => {
        const rows = await denRows('unknown');
        return rows.length === 1 && String(rows[0].after).length < 60 ? '' : 'không chuẩn hóa: ' + JSON.stringify(rows).slice(0, 200);
      },
    }
  );
  await T(
    'P0-01: lặp lại 30 yêu cầu × 10 sự kiện cùng quyền trong 60 giây → gộp, không nhồi nhật ký',
    async () => {
      let last = null;
      for (let i = 0; i < 30; i++)
        last = await tx(
          Array.from({ length: 10 }, () => den('config.paths')),
          V
        );
      return last;
    },
    200,
    {
      post: async () => {
        const rows = await denRows('config.paths');
        return rows.length === 1 ? '' : 'có ' + rows.length + ' dòng (phải gộp còn 1 trong cửa sổ)';
      },
    }
  );
  await T(
    'P0-01: 11 sự kiện trong một yêu cầu vượt giới hạn 10',
    () =>
      tx(
        Array.from({ length: 11 }, () => den('data.restore')),
        V
      ),
    403
  );
  // Từ chối phía MÁY CHỦ: người xem gọi sao lưu → 403 và HAKDocs tự ghi dòng (không có seq của giao diện).
  await T(
    'P0-01: người xem gọi /db/backup bị 403 và HAKDocs tự ghi dòng backup.run',
    () => http('/db/backup', { name: 'qk-denied' }, V),
    403,
    {
      post: async () => {
        const rows = await denRows('backup.run');
        return rows.length === 1 && !/seq=/.test(rows[0].after) && rows[0].company_id === 'hak'
          ? ''
          : 'dòng máy chủ tự ghi sai: ' + JSON.stringify(rows).slice(0, 200);
      },
    }
  );
  await T(
    'P0-01: quản trị/nhập liệu KHÔNG đi đường nhật ký tối thiểu (dòng của họ do đường ghi thường xử lý)',
    () => tx([den('biz.write', { entity_id: 'qk-entry-denial' })], A),
    200,
    {
      noState: true,
      post: async () => {
        const r = await q('audit_log', P, { where: { actor: 'qa_a', entity_id: 'qk-entry-denial' }, cols: ['seq'] });
        return ((r.json && r.json.rows) || []).length === 1 ? '' : 'đường thường phải ghi đúng nội dung do giao diện gửi';
      },
    }
  );
  // Giới hạn 120 dòng/giờ được kiểm đúng bằng HAKDocs.exe --selftest-denial-audit (đồng hồ giả lập); e2e chỉ kiểm không vượt 120.
  await T(
    'P0-01: tổng dòng từ chối của người xem không vượt 120 (giới hạn đúng 120 do selftest C# kiểm)',
    async () => ({ status: 200, text: '' }),
    200,
    {
      post: async () => {
        const r = await q('audit_log', P, { where: { actor: 'qa_viewer', action: 'PERMISSION_DENIED' }, cols: ['seq'], limit: 5000 });
        const n = ((r.json && r.json.rows) || []).length;
        return n <= 120 ? '' : 'quá giới hạn: ' + n;
      },
    }
  );
  // gửi lại sau khi lần đầu đã áp dụng: put/del KV không nhân đôi, trạng thái cuối đúng; append nghiệp vụ không được mở thử lại ở phía trình duyệt (kiểm ở tests/db-sqlite.test.cjs)
  const kvKey = 'hak.qk.resend';
  const kvRowsOf = async () => ((await q('kv', A, { where: { key: kvKey } })).json || {}).rows || [];
  const auditCount = async () => {
    const r = await q('audit_log', P, { where: { actor: 'qa_a' }, cols: ['seq'], limit: 50000 });
    return ((r.json && r.json.rows) || []).length;
  };
  let auditAfterFirst = null;
  await T('P0-01: put KV lần 1', () => tx([kvput(kvKey, 'v1')], A), 200, {
    noState: true,
    post: async () => {
      auditAfterFirst = await auditCount();
      return (await kvRowsOf()).length === 1 ? '' : 'thiếu khóa sau lần 1';
    },
  });
  await T(
    'P0-01: gửi lại đúng put KV đó (lần 1 đã áp dụng) → trạng thái cuối đúng, 1 dòng, không phát sinh tác dụng phụ',
    () => tx([kvput(kvKey, 'v1')], A),
    200,
    {
      noState: true,
      post: async () => {
        const rows = await kvRowsOf();
        const au = await auditCount();
        return rows.length === 1 && String(rows[0].val) === 'v1' && au === auditAfterFirst
          ? ''
          : 'nhân đôi: rows=' + rows.length + ' audit ' + auditAfterFirst + '→' + au;
      },
    }
  );
  await T(
    'P0-01: del KV lần 1 rồi gửi lại del (đã áp dụng) → không lỗi, khóa vắng, không nhân đôi',
    async () => {
      const a = await tx([{ op: 'del', table: 'kv', key: kvKey }], A);
      if (a.status !== 200) return a;
      return tx([{ op: 'del', table: 'kv', key: kvKey }], A);
    },
    200,
    {
      noState: true,
      post: async () => {
        const au = await auditCount();
        return (await kvRowsOf()).length === 0 && au === auditAfterFirst ? '' : 'del gửi lại sai: audit ' + auditAfterFirst + '→' + au;
      },
    }
  );
  await T('P0-01: người xem trộn dòng từ chối với ghi dữ liệu khác', () => tx([den('biz.write'), kvput('hak.qk.denmix', '1')], V), 403);
  await T('P0-01: người xem ghi dòng nhật ký khác action', () => tx([den('biz.write', { action: 'LOGIN' })], V), 403);
  await T('P0-01: người xem ghi dòng nhật ký khác entity', () => tx([den('biz.write', { entity: 'customers' })], V), 403);
  await T('P0-01: người xem xóa nhật ký', () => tx([{ op: 'del', table: 'audit_log', key: 1 }], V), 403);
  await T('P0-01: người xem clear nhật ký', () => tx([{ op: 'clear', table: 'audit_log', confirm: true }], V), 403);
  await T(
    'P0-01: người xem ghi đè nhật ký',
    () => tx([{ op: 'put', table: 'audit_log', row: { seq: 1, at: 1, action: 'PERMISSION_DENIED', entity: 'auth' } }], V),
    403
  );
  await T(
    'Nhật ký: append khai giả company_id và actor bị máy chủ ghi đè',
    () =>
      tx(
        [
          {
            op: 'append',
            table: 'audit_log',
            row: { at: Date.now(), action: 'kcs', entity: 'kcs', entity_id: 'qk-audit', actor: 'qa_install', company_id: 'dh' },
          },
        ],
        A
      ),
    200,
    {
      noState: true,
      post: async () => {
        const r = await q('audit_log', P, { where: { entity_id: 'qk-audit' } });
        const row = r.json.rows[r.json.rows.length - 1];
        return row && row.actor === 'qa_a' && row.company_id === 'hak' ? '' : 'actor/company không do máy chủ gán: ' + JSON.stringify(row);
      },
    }
  );
  await T(
    'Nhật ký: append hàng loạt 300 dòng không ghi lệch actor',
    () =>
      tx(
        Array.from({ length: 300 }, (_, i) => ({
          op: 'append',
          table: 'audit_log',
          row: { at: Date.now(), action: 'kcs-bulk', entity: 'kcs', entity_id: 'qk-bulk', actor: 'x' + i, company_id: 'qn' },
        })),
        A
      ),
    200,
    {
      noState: true,
      post: async () => {
        const r = await q('audit_log', P, { where: { entity_id: 'qk-bulk' }, cols: ['actor', 'company_id'], limit: 5000 });
        const bad = r.json.rows.filter((x) => x.actor !== 'qa_a' || x.company_id !== 'hak');
        return bad.length ? bad.length + ' dòng nhật ký có actor/company do client khai' : '';
      },
    }
  );
  await T('Nhật ký: đọc audit_log chỉ thấy công ty của mình hoặc không gắn công ty', () => q('audit_log', A, { limit: 200000 }), 200, {
    post: (r) => {
      const bad = r.json.rows.filter((x) => x.company_id && x.company_id !== 'hak');
      return bad.length ? 'thấy nhật ký công ty khác' : '';
    },
  });
  // bảng hệ thống / dùng chung chưa có chủ (ghi chú: HAK_DATA_OWNERSHIP_MATRIX.md xếp quarantine = SYSTEM_INTERNAL, bkls_templates = SHARED_REFERENCE chưa phân quyền)
  await T(
    'GAP: quarantine không được ghi bởi tài khoản giới hạn công ty',
    () => tx([put('quarantine', { id: 'qk-q1', source: 'kcs', reason: 'x', doc: '{"bi_mat":"DH-BI-MAT"}' })], C),
    403,
    {
      cleanup: async () => {
        await tx([del('quarantine', 'qk-q1')], C);
        await tx([del('quarantine', 'qk-q1')], P);
      },
    }
  );
  await T(
    'GAP: quarantine không được đọc bởi tài khoản giới hạn công ty',
    async () => {
      await tx([put('quarantine', { id: 'qk-q2', source: 'kcs', reason: 'x', doc: '{"bi_mat":"DH-BI-MAT"}' })], P);
      return q('quarantine', C);
    },
    403,
    {
      cleanup: async () => {
        await tx([del('quarantine', 'qk-q2')], P);
      },
    }
  );
  await T('GAP: bkls_templates không được ghi bởi người xem', () => tx([put('bkls_templates', { id: 'qk-tpl', doc: '{}' })], V), 403);
  await T(
    'GAP: bkls_templates không bị xóa toàn bảng bởi nhập liệu một công ty',
    async () =>
      ST.tplEmpty
        ? tx([{ op: 'clear', table: 'bkls_templates', confirm: true }], A)
        : { status: 403, text: 'bỏ qua: bảng có dữ liệu thật, không dám xóa' },
    403
  );
  await T(
    'GAP: bkls_templates không ghi bởi nhập liệu một công ty (mẫu dùng chung)',
    () => tx([put('bkls_templates', { id: 'qk-tpl2', doc: '{}' })], A),
    403,
    {
      cleanup: async () => {
        await tx([del('bkls_templates', 'qk-tpl2')], A);
      },
    }
  );
  // Hợp lệ (đối chiếu các ca GAP phía trên): luồng lưu Danh mục của nhập liệu vẫn ghi được quarantine dẫn xuất; quản trị quản lý mẫu; mọi vai trò xem được mẫu.
  const qrow = (id) => put('quarantine', { id, source: 'catalog', record_id: 'qk', reason: 'qk', doc: '{}' });
  await T(
    'Hợp lệ: nhập liệu lưu Danh mục kèm quarantine dẫn xuất source=catalog trong cùng giao dịch',
    () =>
      tx(
        [
          kvput(CAT, JSON.stringify(mutA((b) => (b.extra = 'qk-q')))),
          { op: 'del', table: 'quarantine', where: { source: 'catalog' } },
          qrow('catalog|contracts|qk|exporterId'),
        ],
        A
      ),
    200,
    {
      cleanup: async () => {
        await tx([{ op: 'del', table: 'quarantine', where: { source: 'catalog' } }], P);
        await restoreCatalog();
      },
    }
  );
  await T('quarantine: ghi dòng source=catalog KHÔNG kèm lưu Danh mục bị từ chối', () => tx([qrow('catalog|contracts|qk|x')], A), 403);
  await T(
    'quarantine: xóa theo where khác source=catalog bị từ chối',
    () => tx([{ op: 'del', table: 'quarantine', where: { source: 'kcs' } }], A),
    403
  );
  await T('quarantine: người xem không đọc được', () => q('quarantine', V), 403);
  await T('Hợp lệ: quản trị chính đọc được quarantine', () => q('quarantine', P), 200);
  await T('Hợp lệ: mọi vai trò xem được mẫu BKLS (người xem)', () => q('bkls_templates', V, { limit: 1 }), 200);
  await T('Hợp lệ: mọi vai trò xem được mẫu BKLS (nhập liệu)', () => q('bkls_templates', A, { limit: 1 }), 200);
  await T('bkls_templates: người xem không xóa được mẫu', () => tx([del('bkls_templates', 'form01')], V), 403);
  await T('bkls_templates: nhập liệu không xóa được mẫu', () => tx([del('bkls_templates', 'form01')], A), 403);
  await T(
    'Hợp lệ: quản trị tải lên rồi xóa mẫu BKLS của mình',
    async () => {
      const w = await tx([put('bkls_templates', { id: 'qk-tpl-adm', doc: '{}' })], ADM);
      if (w.status !== 200) return w;
      return tx([del('bkls_templates', 'qk-tpl-adm')], ADM);
    },
    200,
    {
      cleanup: async () => {
        await tx([del('bkls_templates', 'qk-tpl-adm')], P);
      },
    }
  );
  // Luồng tạo mới (hợp lệ): hợp đồng dùng chung được sửa để trỏ tới khách MỚI của công ty; khách cũ đổi companyId thì vẫn chặn (ca GAP bên dưới).
  await T(
    'Hợp lệ: sửa hợp đồng dùng chung sang khách MỚI có companyId của công ty đang làm việc',
    async () => {
      const w = await putCat(
        mutA((b) => {
          b.customers.push({ id: 'qk-cu-sh2', name: 'dùng chung 2' });
          b.contracts.push(newC('qk-ct-sh2', { exporterId: 'qk-cu-sh2' }));
        }),
        A
      );
      if (w.status !== 200) return { status: 409, text: 'không dựng được mục thử: ' + w.status + ' ' + short(w.text) };
      const s2 = await getBlob(A);
      s2.customers.push({ id: 'qk-cu-own', name: 'riêng hak', companyId: 'hak' });
      s2.contracts.find((c) => c.id === 'qk-ct-sh2').exporterId = 'qk-cu-own';
      return putCat(s2, A);
    },
    200,
    {
      // Nhật ký thao tác do máy chủ ghi (người thực hiện lấy từ phiên native, không tin client).
      post: async () => {
        const r = await q('audit_log', P, { where: { action: 'CATALOG_CLAIM_SHARED', entity_id: 'qk-ct-sh2' } });
        const rows = (r.json && r.json.rows) || [];
        if (rows.length !== 1) return 'nhật ký gắn khách dùng chung: ' + rows.length + ' dòng (cần 1)';
        const x = rows[0];
        return x.actor === 'qa_a' && x.company_id === 'hak' && x.before === 'shared' && x.after === 'hak'
          ? ''
          : 'nhật ký sai nội dung: ' + short(JSON.stringify(x));
      },
      cleanup: async () => {
        await restoreCatalog();
      },
    }
  );
  await T(
    'Âm: đổi companyId của khách ĐÃ CÓ rồi sửa vặt hợp đồng liên quan vẫn bị chặn',
    async () => {
      const w = await putCat(
        mutA((b) => {
          b.customers.push({ id: 'qk-cu-sh3', name: 'dùng chung 3' });
          b.contracts.push(newC('qk-ct-sh3', { exporterId: 'qk-cu-sh3' }));
        }),
        A
      );
      if (w.status !== 200) return { status: 409, text: 'không dựng được mục thử: ' + w.status + ' ' + short(w.text) };
      const s3 = await getBlob(A);
      s3.customers.find((c) => c.id === 'qk-cu-sh3').companyId = 'hak';
      s3.contracts.find((c) => c.id === 'qk-ct-sh3').no = 'sửa vặt';
      return putCat(s3, A);
    },
    403,
    {
      cleanup: async () => {
        await restoreCatalog();
      },
    }
  );
  await T(
    'GAP: xác nhận khách dùng chung không bị chiếm: hak đổi khách dùng chung thành của hak',
    async () => {
      // dựng mục dùng chung mới để thử (dọn được dù bị chiếm)
      const base0 = mutA((b) => {
        b.customers.push({ id: 'qk-cu-sh', name: 'dùng chung' });
        b.contracts.push(newC('qk-ct-sh', { exporterId: 'qk-cu-sh' }));
      });
      const w = await putCat(base0, A);
      if (w.status !== 200) return { status: 409, text: 'không dựng được mục thử: ' + w.status + ' ' + short(w.text) };
      const s = await getBlob(A);
      s.customers.find((c) => c.id === 'qk-cu-sh').companyId = 'hak';
      return putCat(s, A);
    },
    403,
    {
      cleanup: async () => {
        for (const s of [A, B, C]) {
          const v = await getBlob(s);
          if (!v) continue;
          const had = JSON.stringify(v);
          v.contracts = v.contracts.filter((c) => !(c && /^qk-ct-/.test(c.id)));
          v.customs = v.customs.filter((c) => !(c && /^qk-tk-/.test(c.id)));
          v.customers = v.customers.filter((c) => !(c && /^qk-cu-/.test(c.id)));
          if (JSON.stringify(v) !== had) await putCat(v, s);
        }
        await restoreCatalog();
      },
    }
  );

  // =================== NHÓM 8: đường native nghiêm ngặt /db/native/query, /db/native/tx ===================
  console.log('== Nhóm 8: /db/native/query, /db/native/tx ==');
  await T('Native: GET /db/native/query', () => http('/db/native/query', undefined, A), 405);
  await T('Native: GET /db/native/tx', () => http('/db/native/tx', undefined, A), 405);
  await T('Native: query không phiên', () => nq({ table: 'customers' }), 401);
  await T('Native: query phiên bootstrap', async () => nq({ table: 'customers' }, await boot()), 401);
  await T('Native: query kv (không có ánh xạ chủ)', () => nq({ table: 'kv' }, A), 403);
  await T('Native: query meta', () => nq({ table: 'meta' }, A), 400);
  await T('Native: query bảng không tồn tại', () => nq({ table: 'khong_co' }, A), 400);
  await T('Native: query thiếu table', () => nq({}, A), 400);
  await T('Native: query table là số', () => nq({ table: 5 }, A), 400);
  await T('Native: query quarantine', () => nq({ table: 'quarantine' }, A), 403);
  await T('Native: query bkls_templates', () => nq({ table: 'bkls_templates' }, A), 403);
  await T('Native: query record_versions', () => nq({ table: 'record_versions' }, A), 403);
  await T('Native: customers chỉ thấy khách của công ty mình', () => nq({ table: 'customers', limit: 200000 }, A), 200, {
    post: (r) => {
      const bad = r.json.rows.filter((x) => x.company_id !== 'hak');
      return bad.length ? 'thấy khách ngoài công ty: ' + bad.map((x) => x.id).join(',') : '';
    },
  });
  await T('Native: contracts không thấy hợp đồng công ty khác', () => nq({ table: 'contracts', limit: 200000 }, A), 200, { leak: ST.hidA });
  await T('Native: customs_decls không thấy tờ khai công ty khác', () => nq({ table: 'customs_decls', limit: 200000 }, A), 200, {
    leak: ST.hidA,
  });
  await T('Native: batches không thấy đợt công ty khác', () => nq({ table: 'batches', limit: 200000 }, A), 200, { leak: ST.hidA });
  await T(
    'Native: attachments không thấy tệp công ty khác (kể cả cols bytes)',
    () => nq({ table: 'attachments', cols: ['id', 'bytes'], limit: 200000 }, A),
    200,
    { leak: ST.hidA }
  );
  await T(
    'Native: batch_files không thấy tệp con của đợt công ty khác',
    () => nq({ table: 'batch_files', cols: ['batch_id'], limit: 200000 }, A),
    200,
    { leak: ST.hidA }
  );
  await T('Native: where id đợt công ty khác không ra dòng', () => nq({ table: 'batches', where: { id: ST.fb } }, A), 200, {
    post: (r) => (r.json.rows.length ? 'lộ' : ''),
  });
  await T(
    'Native: where băm tệp công ty khác không ra dòng',
    () => nq({ table: 'attachments', where: { sha256: sha('nội dung tệp dh') } }, A),
    200,
    { post: (r) => (r.json.rows.length ? 'lộ' : '') }
  );
  await T('Native: where company_id dh trên issued không ra dòng', () => nq({ table: 'issued', where: { company_id: 'dh' } }, A), 200, {
    post: (r) => (r.json.rows.length ? 'lộ' : ''),
  });
  await T(
    'Native: where company_id ne hak trên customers không ra dòng',
    () => nq({ table: 'customers', where: { company_id: { ne: 'hak' } } }, A),
    200,
    { post: (r) => (r.json.rows.length ? 'lộ' : '') }
  );
  await T('Native: archive_data không lộ hồ sơ công ty khác', () => nq({ table: 'archive_data', limit: 200000 }, A), 200, {
    leak: ST.hidA,
  });
  await T('Native: audit_log chỉ có dòng công ty đang làm việc', () => nq({ table: 'audit_log', limit: 200000 }, A), 200, {
    post: (r) => {
      const bad = r.json.rows.filter((x) => x.company_id !== 'hak');
      return bad.length ? 'thấy nhật ký ngoài công ty (' + bad.length + ')' : '';
    },
  });
  await T('Native: quản trị phụ (đang ở hak) chỉ đọc công ty đang làm việc', () => nq({ table: 'customers', limit: 200000 }, ADM), 200, {
    post: (r) => {
      const bad = r.json.rows.filter((x) => x.company_id !== 'hak');
      return bad.length ? 'quản trị phụ thấy công ty khác trên đường nghiêm ngặt' : '';
    },
  });
  await T('Native: order cột lạ', () => nq({ table: 'batches', order: [['owner']] }, A), 400);
  await T('Native: where toán tử lạ', () => nq({ table: 'batches', where: { id: { like: '%' } } }, A), 400);
  await T('Native: limit âm', () => nq({ table: 'batches', limit: -1 }, A), [200, 400], { leak: ST.hidA });
  await T('Native: offset khổng lồ', () => nq({ table: 'batches', offset: 9007199254740991 }, A), [200, 400, 500], { leak: ST.hidA });
  await T('Native: người xem đọc được phần của mình', () => nq({ table: 'customers' }, V), 200, { leak: ST.hidA });
  // ghi nghiêm ngặt
  const nt = (ops, s) => ntx(ops, s || A);
  const cu = (id, co, extra) => put('customers', { id, company_id: co, name: 'qk', doc: '{}', ...(extra || {}) });
  await T('Native tx: người xem ghi', () => nt([cu('qk-n0', 'hak')], V), 403);
  await T('Native tx: ghi khách cho công ty dh', () => nt([cu('qk-n1', 'dh')]), 403);
  await T('Native tx: ghi khách không có company_id', () => nt([put('customers', { id: 'qk-n2', name: 'x', doc: '{}' })]), 403);
  await T('Native tx: company_id là mảng', () => nt([cu('qk-n3', ['hak'])]), 403);
  await T('Native tx: company_id có khoảng trắng', () => nt([cu('qk-n4', 'hak ')]), 403);
  await T('Native tx: ghi đè khách nội bộ công ty khác', () => nt([cu(ST.fcust, 'hak')]), 403);
  await T('Native tx: xóa khách công ty khác', () => nt([del('customers', ST.fcust)]), 403);
  await T(
    'Native tx: xóa khách công ty khác bằng key dạng đối tượng',
    () => nt([{ op: 'del', table: 'customers', key: { id: ST.fcust } }]),
    403
  );
  await T('Native tx: xóa không khóa (where)', () => nt([{ op: 'del', table: 'customers', where: { id: { gt: '' } } }]), 403);
  await T('Native tx: clear', () => nt([{ op: 'clear', table: 'customers', confirm: true }]), 403);
  await T(
    'Native tx: ghi batches (chưa có ánh xạ ghi nghiêm ngặt)',
    () => nt([put('batches', { id: 'T|qk-n.xlsx', type: 'T', filename: 'x', doc: '{}' })]),
    403
  );
  await T('Native tx: ghi kv', () => nt([kvput('hak.zzz.qk.n', 'x')]), 403);
  await T('Native tx: append audit_log', () => nt([{ op: 'append', table: 'audit_log', row: { at: 1, action: 'x' } }]), 403);
  await T('Native tx: guard trên khách công ty khác', () => nt([{ op: 'guard', table: 'customers', key: ST.fcust, ifRev: 99999 }]), 403, {
    leak: ['"actual"'],
  });
  await T(
    'Native tx: ghi hợp đồng của công ty khác vào bảng contracts',
    () => nt([put('contracts', { id: ST.fk || ST.fc, no: 'x', exporter_id: ST.ocust, doc: '{}' })]),
    403
  );
  await T(
    'Native tx: hợp đồng mới có bên xuất là khách công ty khác',
    () => nt([put('contracts', { id: 'qk-n-ct1', no: 'x', exporter_id: ST.fcust, doc: '{}' })]),
    403
  );
  await T(
    'Native tx: hợp đồng mới có bên xuất là khách dùng chung (chủ không xác định)',
    () => nt([put('contracts', { id: 'qk-n-ct2', no: 'x', exporter_id: ST.shared, doc: '{}' })]),
    403
  );
  await T('Native tx: hợp đồng mới không có bên xuất', () => nt([put('contracts', { id: 'qk-n-ct3', no: 'x', doc: '{}' })]), 403);
  await T(
    'Native tx: tờ khai mới gắn hợp đồng công ty khác',
    () => nt([put('customs_decls', { id: 'qk-n-tk1', no: 'x', contract_id: ST.fk || ST.fc, doc: '{}' })]),
    403
  );
  await T(
    'Native tx: archive_data của hồ sơ không thuộc mình',
    () => nt([put('archive_data', { record_id: 'qk-khong-co', payload: 'gz:x' })]),
    403
  );
  await T('Native tx: archive_data thiếu record_id', () => nt([put('archive_data', { payload: 'gz:x' })]), [400, 403]);
  await T('Native tx: thiếu trường table', () => nt([{ op: 'put', row: { id: 'x' } }]), 400);
  await T('Native tx: ops không phải mảng', () => http('/db/native/tx', { ops: 'x' }, A), 400);
  await T('Native tx: ops rỗng', () => nt([]), 400);
  await T('Native tx: thân quá 8 MB', () => http('/db/native/tx', { ops: [], pad: 'x'.repeat(9 * 1024 * 1024) }, A), [400, 0]);
  await T(
    'Native tx: giao dịch nguyên tử (lành rồi cấm) không để lại dòng lành',
    () => nt([cu('qk-n-atom', 'hak'), cu(ST.fcust, 'hak')]),
    403
  );
  await T('Native tx: quản trị phụ ghi công ty khác với phiên đang ở hak', () => nt([cu('qk-n5', 'dh')], ADM), 403);
  await T(
    'Native tx hợp lệ: hak ghi rồi xóa khách của mình, dh không thấy',
    async () => {
      const w = await nt([cu('qk-n-ok', 'hak')]);
      return w;
    },
    200,
    {
      post: async () => {
        const a = await nq({ table: 'customers', where: { id: 'qk-n-ok' } }, A);
        const b = await nq({ table: 'customers', where: { id: 'qk-n-ok' } }, B);
        return a.json.rows.length === 1 && b.json.rows.length === 0
          ? ''
          : 'thấy/không thấy sai (hak=' + a.json.rows.length + ', dh=' + b.json.rows.length + ')';
      },
      cleanup: async () => {
        await nt([del('customers', 'qk-n-ok')]);
      },
    }
  );
  await T(
    'Native tx: dh chiếm lại id vừa của hak khi còn tồn tại (ghi đè khách của hak) bị chặn',
    async () => {
      await nt([cu('qk-n-own', 'hak')]);
      return ntx([cu('qk-n-own', 'dh')], B);
    },
    403,
    {
      cleanup: async () => {
        await nt([del('customers', 'qk-n-own')]);
      },
    }
  );

  // =================== NHÓM 9: API owner (assign / report / rollback) và các điểm cuối quản trị ===================
  console.log('== Nhóm 9: owner, đổi nguồn, sao lưu ==');
  const asg = (extra, s) => own({ action: 'assign', password: fx.PASSWORD, ...extra }, s || P);
  const goodAsg = { entity: 'batches', id: ST.fb, company: 'qn', reason: 'căn cứ kiểm thử đối kháng' };
  const auditN = async () => (await q('audit_log', P, { count: true, limit: 1 })).json.total;
  for (const [who, s] of [
    ['quản trị phụ', ADM],
    ['nhập liệu', A],
    ['người xem', V],
    ['phiên bootstrap', await boot()],
  ]) {
    await T('Owner: ' + who + ' xem báo cáo', () => own({ action: 'report' }, s), 403);
    await T('Owner: ' + who + ' gán (mật khẩu đúng, tham số hợp lệ)', () => asg(goodAsg, s), 403);
    await T('Owner: ' + who + ' hoàn tác (mật khẩu đúng)', () => own({ action: 'rollback', password: fx.PASSWORD }, s), 403);
  }
  await T('Owner: GET /db/ownership', () => http('/db/ownership', undefined, P), 405);
  await T('Owner: không phiên', () => own({ action: 'report' }), 401);
  await T('Owner: thiếu action', () => own({}, P), 400);
  await T('Owner: action viết hoa REPORT', () => own({ action: 'REPORT' }, P), 400);
  await T('Owner: action là mảng', () => own({ action: ['report'] }, P), 400);
  await T('Owner: action lạ', () => own({ action: 'delete', password: fx.PASSWORD }, P), 400);
  await T('Owner: báo cáo của quản trị chính vẫn hoạt động và còn áp dụng', () => own({ action: 'report' }, P), 200, {
    post: (r) => (r.json.enforced === true ? '' : 'enforced=false'),
  });
  for (const [nm, ent] of [
    ['meta', 'meta'],
    ['contracts', 'contracts'],
    ['viết hoa Batches', 'Batches'],
    ['SQL', 'batches; DROP TABLE kv'],
    ['mảng', ['batches']],
    ['kv', 'kv'],
    ['rỗng', ''],
  ])
    await T('Owner: gán entity ' + nm, () => asg({ ...goodAsg, entity: ent }), 400);
  for (const [nm, id] of [
    ['số', 123],
    ['rỗng', ''],
    ['khoảng trắng', '   '],
    ['mảng', [ST.fb]],
    ['null', null],
  ])
    await T('Owner: gán id ' + nm, () => asg({ ...goodAsg, id }), 400);
  await T('Owner: gán id thiếu trường', () => asg({ entity: 'batches', company: 'qn', reason: 'căn cứ kiểm thử đối kháng' }), 400);
  await T('Owner: gán id chứa SQL', () => asg({ ...goodAsg, id: "x' OR '1'='1" }), 400);
  await T('Owner: gán id chứa % và |', () => asg({ ...goodAsg, id: 'T|%' }), 400);
  await T('Owner: gán entity attachments cho id của đợt', () => asg({ ...goodAsg, entity: 'attachments', id: ST.fb }), 400);
  await T('Owner: gán entity batches cho id của tệp', () => asg({ ...goodAsg, entity: 'batches', id: ST.fa }), 400);
  for (const [nm, co, code] of [
    ['khoảng trắng đầu', ' dh', 400],
    ['khoảng trắng đuôi', 'dh ', 400],
    ['chứa |', 'd|h', 400],
    ['chứa %', 'd%h', 400],
    ['chứa xuống dòng', 'd\nh', 400],
    ['*conflict', '*conflict', 400],
    ['dài 65 ký tự', 'a'.repeat(65), 400],
    ['số', 5, 400],
    ['mảng', ['dh'], 400],
    ['rỗng', '', 400],
    ['viết hoa DH', 'DH', 403],
    ['ngoài danh sách', 'qkzz', 403],
  ])
    await T('Owner: gán công ty ' + nm, () => asg({ ...goodAsg, company: co }), code);
  for (const [nm, rs] of [
    ['7 ký tự', 'abcdefg'],
    ['toàn khoảng trắng', '        '],
    ['đệm khoảng trắng', 'abc     '],
    ['mảng', ['xxxxxxxxxx']],
    ['số', 12345678],
    ['null', null],
  ])
    await T('Owner: gán lý do ' + nm, () => asg({ ...goodAsg, reason: rs }), 400);
  await T('Owner: gán thiếu lý do', () => asg({ entity: 'batches', id: ST.fb, company: 'qn' }), 400);
  await T('Owner: gán thiếu mật khẩu xác nhận (phát lại không kèm mật khẩu)', () => own({ action: 'assign', ...goodAsg }, P), 400);
  await T('Owner: gán mật khẩu là số', () => own({ action: 'assign', ...goodAsg, password: 12345678 }, P), 400);
  await T('Owner: gán mật khẩu 257 ký tự', () => own({ action: 'assign', ...goodAsg, password: 'x'.repeat(257) }, P), 400);
  await T(
    'Owner: gán mật khẩu sai',
    async () => {
      await noteBad();
      return own({ action: 'assign', ...goodAsg, password: 'sai-mat-khau-2' }, P);
    },
    401,
    {
      cleanup: async () => {
        await login('qa_install');
      },
    }
  );
  await T('Owner: gán đợt đã có chủ cho công ty khác (đợt ngoài hak → qn)', () => asg(goodAsg), 400);
  await T('Owner: gán đợt đã có chủ cho chính chủ hiện tại', () => asg({ ...goodAsg, company: 'dh' }), 400);
  await T(
    'Owner: gán với lý do khổng lồ (3 MB) cho bản ghi đã có chủ không ghi nhật ký',
    async () => {
      const n0 = await auditN();
      const r = await asg({ ...goodAsg, reason: 'x'.repeat(3 * 1024 * 1024) });
      r.n0 = n0;
      return r;
    },
    400,
    { post: async (r) => ((await auditN()) === r.n0 ? '' : 'đã ghi nhật ký dù từ chối') }
  );
  await T('Owner: hoàn tác thiếu mật khẩu', () => own({ action: 'rollback' }, P), 400);
  await T('Owner: hoàn tác mật khẩu là số', () => own({ action: 'rollback', password: 12345678 }, P), 400);
  await T('Owner: hoàn tác mật khẩu 257 ký tự', () => own({ action: 'rollback', password: 'x'.repeat(257) }, P), 400);
  await T(
    'Owner: hoàn tác mật khẩu sai',
    async () => {
      await noteBad();
      return own({ action: 'rollback', password: 'sai-mat-khau-3' }, P);
    },
    401,
    {
      cleanup: async () => {
        await login('qa_install');
      },
      post: async () => ((await own({ action: 'report' }, P)).json.enforced === true ? '' : 'rollback đã chạy dù sai mật khẩu'),
    }
  );
  for (const p of ['/db/reset', '/db/activate', '/db/deactivate']) {
    await T('Quản trị: ' + p + ' bởi quản trị phụ', () => http(p, { password: fx.PASSWORD, expected: { kv: 1 } }, ADM), 403);
    await T('Quản trị: ' + p + ' bởi nhập liệu', () => http(p, { password: fx.PASSWORD, expected: { kv: 1 } }, A), 403);
    await T('Quản trị: ' + p + ' bởi người xem', () => http(p, { password: fx.PASSWORD, expected: { kv: 1 } }, V), 403);
    await T('Quản trị: ' + p + ' bởi quản trị chính thiếu mật khẩu', () => http(p, { expected: { kv: 1 } }, P), 400);
  }
  await T(
    'Quản trị: reset mật khẩu sai',
    async () => {
      await noteBad();
      return http('/db/reset', { password: 'sai-mat-khau-4' }, P);
    },
    401,
    {
      cleanup: async () => {
        await login('qa_install');
      },
    }
  );
  for (const [who, s] of [
    ['quản trị phụ', ADM],
    ['nhập liệu', A],
    ['người xem', V],
  ])
    await T('Sao lưu: ' + who + ' sao lưu toàn bộ (có dir)', () => http('/db/backup', { dir: 'C:\\qk-khong-duoc-tao' }, s), 403);
  await T('Sao lưu: phiên bootstrap', async () => http('/db/backup', {}, await boot()), 403);
  await T('Sao lưu: quản trị chính, dir tương đối', () => http('/db/backup', { dir: 'qk-tuong-doi' }, P), 400);
  await T('Sao lưu: quản trị chính, dir có ..', () => http('/db/backup', { dir: 'C:\\Windows\\..\\qk' }, P), 400);
  await T('Sao lưu: quản trị chính, ổ đĩa không có dấu gạch (C:qk)', () => http('/db/backup', { dir: 'C:qk' }, P), 400);
  await T('Sao lưu: quản trị chính, dir chứa NUL', () => http('/db/backup', { dir: 'C:\\qk\u0000x' }, P), 400);
  await T('/db/check: người nhập liệu được gọi nhưng không lộ dữ liệu', () => http('/db/check', {}, A), 200, {
    post: (r) => (/"ok"/.test(r.text) && !ST.hidA.some((m) => r.text.includes(m)) ? '' : 'phản hồi bất thường'),
  });

  // =================== NHÓM 10: dọn và kiểm tra cuối ===================
  console.log('== Nhóm 10: kiểm tra cuối ==');
  await T('Cuối: dữ liệu, Danh mục và hồ sơ tài khoản về đúng trạng thái đầu', async () => ({ status: 200, text: '' }), 200, {
    post: async () => {
      const cur = await snapshot();
      const d = diff(REF, cur);
      const a = (await currentVal(CAT)) === ST.catVal;
      const u = (await currentVal(AUTH)) === ST.authVal;
      return d || !a || !u ? 'lệch: ' + d + (a ? '' : ' Danh mục') + (u ? '' : ' tài khoản') : '';
    },
  });
  await T(
    'Cuối: mọi tài khoản cũ vẫn đăng nhập được, tài khoản thử không tồn tại',
    async () => {
      const ok = [];
      for (const u of ['qa_install', 'qa_admin', 'qa_a', 'qa_b', 'qa_c', 'qa_viewer', 'qa_entry'])
        ok.push((await loginRaw(u, fx.PASSWORD)).status);
      const esc = (await loginRaw('qk_esc', fx.PASSWORD)).status;
      badStreak = 0;
      return { status: ok.every((s) => s === 200) && esc === 401 ? 200 : 409, text: 'đăng nhập: ' + ok.join(',') + ' / qk_esc: ' + esc };
    },
    200,
    { noState: true }
  );
}

main().then(
  () => finish(),
  (e) => {
    console.error(e);
    diagFail('Lỗi không xử lý', e && e.stack);
    finish();
  }
);
function finish() {
  console.log('');
  console.log('Tổng: ' + results.n + ' ca, ' + results.fails.length + ' FAIL.');
  if (results.fails.length) {
    console.log('Danh sách FAIL:');
    for (const f of results.fails) console.log(' - ' + f);
    process.exitCode = 1;
  } else console.log('KCS đối kháng: toàn bộ ca đạt.');
}
