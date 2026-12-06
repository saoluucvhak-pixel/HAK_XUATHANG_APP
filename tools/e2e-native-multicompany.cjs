// Kiểm thử đa công ty trên HAKDocs.exe THẬT (dữ liệu giả, không có dữ liệu production):
//   pha seed  : (trước khi có kho native) nạp dữ liệu kiểu bản cũ bằng phiên cũ không giới hạn: hợp đồng, tờ khai, đợt, tệp
//               của ba công ty hak / dh / qn, dữ liệu dùng chung, đợt/tệp thiếu owner, đợt có owner mâu thuẫn.
//   pha check : sau khi tạo kho native và mở lại (backfill chủ sở hữu chạy khi khởi động): đối chiếu dữ liệu trước/sau,
//               cách ly đọc/ghi/xóa/lọc/sắp xếp, A→B→C→A, gán owner có kiểm soát, sao lưu, gián đoạn giữa chừng, hoàn tác.
//   node tools/e2e-native-multicompany.cjs seed <tệp-trạng-thái.json>
//   node tools/e2e-native-multicompany.cjs check <tệp-trạng-thái.json>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const fx = require('./native-fixture.cjs');

const base = process.env.HAK_DB_URL || 'http://127.0.0.1:' + Number(process.env.HAK_DB_PORT || 31879);
const token = process.env.HAK_DB_EXTERNAL_TOKEN;
assert.ok(token, 'Cần HAKDocs.exe thật (HAK_DB_EXTERNAL_TOKEN).');
const [phase, stateFile] = process.argv.slice(2);
assert.ok(phase && stateFile, 'Dùng: seed|check <tệp trạng thái>');

async function http(pathname, body, session) {
  const headers = { 'X-HAK-Client': 'documents-v1', 'X-HAK-Token': token, 'Content-Type': 'application/json' };
  if (session) headers['X-HAK-Session'] = session;
  const r = await fetch(base + pathname, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (e) {
    /* không phải JSON */
  }
  return { status: r.status, json, text };
}
let passed = 0;
const ok = async (name, promise, status) => {
  const r = await promise;
  assert.equal(r.status, status, name + ': cần ' + status + ' nhưng nhận ' + r.status + ' ' + r.text);
  passed++;
  console.log('ĐẠT: ' + name + ' (' + status + ')');
  return r;
};
const check = (name, cond, extra) => {
  assert.ok(cond, name + (extra ? ' — ' + extra : ''));
  passed++;
  console.log('ĐẠT: ' + name);
};
const same = (name, a, b) => {
  assert.deepEqual(a, b, name);
  passed++;
  console.log('ĐẠT: ' + name);
};
const b64 = (s) => ({ $b64: Buffer.from(s, 'utf8').toString('base64') });
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const COS = ['hak', 'dh', 'qn'];
const CAT = 'hak.catalog.v1';
const put = (table, row, extra) => ({ op: 'put', table, row, ...(extra || {}) });
const del = (table, key) => ({ op: 'del', table, key });
const tx = (ops, s) => http('/db/tx', { ops }, s);
const q = (table, s, extra) => http('/db/query', { table, ...(extra || {}) }, s);

// ---------- dữ liệu mẫu (cố định, để đối chiếu trước/sau) ----------
const cust = (co) => 'cu-' + co; // khách hàng nội bộ của công ty
const contractId = (co) => 'ct-' + co;
const declId = (co) => 'tk-' + co;
const batchId = (co) => 'T|' + co + '.xlsx';
const attId = (co) => 'att-' + co;
const ATT = (co) => 'nội dung tệp ' + co;

function catalogBlob() {
  return {
    customers: [...COS.map((co) => ({ id: cust(co), name: 'Nội bộ ' + co, companyId: co })), { id: 'cu-ext', name: 'Đối tác ngoài' }],
    contracts: [
      ...COS.map((co) => ({ id: contractId(co), no: 'HĐ-' + co, exporterId: cust(co), buyerId: 'cu-ext', details: [] })),
      { id: 'ct-shared', no: 'HĐ-chung', exporterId: 'cu-ext', buyerId: 'cu-ext', details: [] }, // không có công ty nội bộ: dùng chung hợp lệ
      { id: 'ct-hd', no: 'HĐ-hak-dh', exporterId: cust('hak'), buyerId: cust('dh'), details: [] }, // liên quan hai công ty
    ],
    customs: [
      ...COS.map((co) => ({ id: declId(co), no: 'TK-' + co, contractId: contractId(co) })),
      { id: 'tk-shared', no: 'TK-chung', contractId: 'ct-shared' },
    ],
    extra: 'giữ nguyên',
  };
}
const ids = (rows, k = 'id') => rows.map((r) => r[k]).sort();

// Băm nội dung từng bảng (bỏ cột rev) để đối chiếu trước/sau nâng cấp.
const TABLES = ['customers', 'contracts', 'customs_decls', 'batches', 'attachments', 'issued', 'kv'];
async function digest(session) {
  const out = {};
  for (const t of TABLES) {
    const cols =
      t === 'attachments'
        ? ['id', 'mime', 'size', 'sha256']
        : t === 'kv'
          ? ['key', 'val']
          : t === 'issued'
            ? ['id', 'company_id', 'doc']
            : t === 'batches'
              ? ['id', 'type', 'filename', 'doc']
              : t === 'customers'
                ? ['id', 'company_id', 'name', 'doc']
                : ['id', 'doc'];
    const r = await ok('đọc ' + t + ' để băm', q(t, session, { cols, limit: 100000 }), 200);
    let rows = r.json.rows;
    if (t === 'kv') rows = rows.filter((x) => x.key === CAT || x.key.startsWith('hak.mc.'));
    rows = rows.map((x) => JSON.stringify(cols.map((c) => x[c]))).sort();
    out[t] = { n: rows.length, sha: sha(rows.join('\n')) };
  }
  return out;
}

async function seed() {
  const boot = (await http('/db/session', { scope: null, user: 'seed' })).json;
  assert.equal(boot.bootstrap, false, 'Pha seed cần DB chưa ghi danh native');
  const s = boot.session;
  const blob = catalogBlob();
  const ops = [put('kv', { key: CAT, val: JSON.stringify(blob), updated_at: 1 })];
  for (const co of COS) {
    ops.push(put('customers', { id: cust(co), company_id: co, name: 'Nội bộ ' + co, doc: '{}' }));
    ops.push(
      put('contracts', { id: contractId(co), no: 'HĐ-' + co, exporter_id: cust(co), doc: JSON.stringify({ contractFiles: [attId(co)] }) })
    );
    ops.push(put('customs_decls', { id: declId(co), no: 'TK-' + co, contract_id: contractId(co), doc: '{}' }));
    ops.push(
      put('attachments', { id: attId(co), mime: 'text/plain', size: ATT(co).length, sha256: sha(ATT(co)), bytes: b64(ATT(co)), doc: '{}' })
    );
    ops.push(put('batches', { id: batchId(co), type: 'T', filename: co + '.xlsx', doc: '{}' }));
    ops.push(
      put('batch_files', { batch_id: batchId(co), bytes: b64('xlsx ' + co), sha256: sha('xlsx ' + co), size: ('xlsx ' + co).length })
    );
    ops.push(
      put('issued', {
        id: 'is-' + co,
        company_id: co,
        kind: 'T',
        no: co,
        period: '2026-12',
        doc: JSON.stringify({ batch: co + '.xlsx', type: 'T' }),
      })
    );
  }
  ops.push(put('customers', { id: 'cu-ext', company_id: null, name: 'Đối tác ngoài', doc: '{}' }));
  ops.push(put('contracts', { id: 'ct-shared', no: 'HĐ-chung', exporter_id: 'cu-ext', doc: '{}' }));
  // đợt thiếu owner: không có phiếu phát hành nào
  ops.push(put('batches', { id: 'T|orphan.xlsx', type: 'T', filename: 'orphan.xlsx', doc: '{}' }));
  ops.push(put('batch_files', { batch_id: 'T|orphan.xlsx', bytes: b64('xlsx orphan'), sha256: sha('xlsx orphan'), size: 11 }));
  // đợt mâu thuẫn: hai công ty cùng phát hành đợt này
  ops.push(put('batches', { id: 'T|both.xlsx', type: 'T', filename: 'both.xlsx', doc: '{}' }));
  ops.push(
    put('issued', {
      id: 'is-both-hak',
      company_id: 'hak',
      kind: 'T',
      no: 'b1',
      period: '2026-12',
      doc: JSON.stringify({ batch: 'both.xlsx', type: 'T' }),
    })
  );
  ops.push(
    put('issued', {
      id: 'is-both-dh',
      company_id: 'dh',
      kind: 'T',
      no: 'b2',
      period: '2026-12',
      doc: JSON.stringify({ batch: 'both.xlsx', type: 'T' }),
    })
  );
  // tệp thiếu owner: không hợp đồng/tờ khai nào tham chiếu
  ops.push(put('attachments', { id: 'att-orphan', mime: 'text/plain', size: 6, sha256: sha('orphan'), bytes: b64('orphan'), doc: '{}' }));
  await ok('Seed: nạp dữ liệu kiểu bản cũ', tx(ops, s), 200);
  const before = await digest(s);
  fs.writeFileSync(stateFile, JSON.stringify({ before }, null, 1));
  console.log(
    'Seed xong; số bản ghi trước nâng cấp: ' + JSON.stringify(Object.fromEntries(Object.entries(before).map(([k, v]) => [k, v.n])))
  );
}

async function login(u, company) {
  return (
    await ok(
      u + ' đăng nhập' + (company ? ' (' + company + ')' : ''),
      http('/db/native/login', { username: u, password: fx.PASSWORD, ...(company ? { company } : {}) }),
      200
    )
  ).json.session;
}
async function sw(session, company) {
  return (await ok('đổi sang ' + company, http('/db/native/switch', { company }, session), 200)).json.session;
}
async function catIds(session) {
  const r = await q('kv', session, { where: { key: CAT } });
  assert.equal(r.status, 200, r.text);
  if (r.json.rows.length === 0) return null;
  const b = JSON.parse(r.json.rows[0].val);
  return { contracts: ids(b.contracts), customs: ids(b.customs), customers: ids(b.customers), extra: b.extra };
}
const rowIds = async (t, s, k) => ids((await ok('đọc ' + t, q(t, s, { cols: [k || 'id'], limit: 100000 }), 200)).json.rows, k || 'id');

async function checkPhase() {
  const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const install = await login('qa_install');
  // ---- 1. Toàn vẹn dữ liệu trước/sau nâng cấp (backfill owner chạy khi mở lại, không đổi nội dung) ----
  const after = await digest(install);
  same('Toàn vẹn: số bản ghi và băm nội dung từng bảng không đổi sau khi áp dụng chủ sở hữu', after, state.before);

  const A = await login('qa_a');
  const B = await login('qa_b');
  const C = await login('qa_c');
  const who = { hak: A, dh: B, qn: C };

  // ---- 2. Đọc: mỗi công ty chỉ thấy dữ liệu của mình + dùng chung hợp lệ ----
  const expectBatches = { hak: ['T|hak.xlsx'], dh: ['T|dh.xlsx'], qn: ['T|qn.xlsx'] };
  for (const co of COS) {
    same(
      'Đọc đợt: ' + co + ' chỉ thấy đợt đã xác định của mình (không thấy đợt thiếu owner/mâu thuẫn)',
      await rowIds('batches', who[co]),
      expectBatches[co]
    );
    same('Đọc tệp con của đợt: ' + co, await rowIds('batch_files', who[co], 'batch_id'), expectBatches[co]);
    same('Đọc tệp đính kèm: ' + co, await rowIds('attachments', who[co]), [attId(co)]);
    const c = await catIds(who[co]);
    const mine = [contractId(co), 'ct-shared', ...(co === 'hak' || co === 'dh' ? ['ct-hd'] : [])].sort();
    same('Danh mục hợp đồng: ' + co, c.contracts, mine);
    same('Danh mục tờ khai: ' + co, c.customs, [declId(co), 'tk-shared'].sort());
    same('Khối Danh mục giữ nguyên phần dùng chung (khách hàng, extra): ' + co, [c.customers.length, c.extra], [4, 'giữ nguyên']);
    same('Bảng contracts: ' + co, await rowIds('contracts', who[co]), [contractId(co), 'ct-shared']);
    same('Bảng customs_decls: ' + co, await rowIds('customs_decls', who[co]), [declId(co)]);
  }
  check('Quản trị chính thấy hợp đồng của cả ba công ty', (await rowIds('contracts', install)).length >= 4);

  // ---- 3. Lọc / sắp xếp / đếm / dò nội dung không suy ra dữ liệu công ty khác ----
  const cnt = await ok('count batches của hak', q('batches', A, { count: true, limit: 1 }), 200);
  assert.equal(cnt.json.total, 1, 'count chỉ tính đợt của công ty mình');
  for (const co of ['dh', 'qn'])
    same(
      'where theo id của ' + co + ' không thấy gì',
      (await ok('where', q('batches', A, { where: { id: batchId(co) } }), 200)).json.rows.length,
      0
    );
  await ok('where gt/lt trên val của kv bị chặn', q('kv', A, { where: { val: { gt: '' } }, count: true }), 403);
  await ok('order theo val của kv bị chặn', q('kv', A, { order: [['val', 'asc']] }), 403);
  const kvAll = await ok('đọc cột key của kv', q('kv', A, { cols: ['val'], where: { key: CAT } }), 200);
  check(
    'cols=["val"] vẫn bị lọc (không lộ hợp đồng công ty khác)',
    !kvAll.json.rows[0].val.includes(contractId('dh')) && !kvAll.json.rows[0].val.includes('tk-qn')
  );

  // ---- 4. Ghi / xóa chéo công ty bị từ chối, dữ liệu không đổi ----
  const blobA = JSON.parse((await q('kv', A, { where: { key: CAT } })).json.rows[0].val);
  const denyBlob = async (name, mut, sess = A, st = 403) => {
    const b = JSON.parse(JSON.stringify(blobA));
    mut(b);
    await ok(name, tx([put('kv', { key: CAT, val: JSON.stringify(b), updated_at: Date.now() })], sess), st);
  };
  await denyBlob('Sửa hợp đồng của dh bằng cách thêm id trùng', (b) =>
    b.contracts.push({ id: contractId('dh'), no: 'ĐÃ SỬA', exporterId: cust('dh'), buyerId: 'cu-ext', details: [] })
  );
  await denyBlob('Thêm hợp đồng của qn', (b) =>
    b.contracts.push({ id: 'ct-qn2', no: 'x', exporterId: cust('qn'), buyerId: 'cu-ext', details: [] })
  );
  await denyBlob('Đổi chủ khách hàng nội bộ dh sang hak', (b) => (b.customers.find((c) => c.id === cust('dh')).companyId = 'hak'));
  await denyBlob('Xóa khách hàng nội bộ dh', (b) => (b.customers = b.customers.filter((c) => c.id !== cust('dh'))));
  await denyBlob('Trùng id khách hàng nội bộ dh với chủ hak', (b) => b.customers.push({ id: cust('dh'), name: 'trùng', companyId: 'hak' }));
  await denyBlob(
    'Xóa khách hàng của chính hak làm hợp đồng hak thành dùng chung',
    (b) => (b.customers = b.customers.filter((c) => c.id !== cust('hak')))
  );
  await denyBlob(
    'Bỏ companyId của khách hàng hak làm hợp đồng thành dùng chung',
    (b) => delete b.customers.find((c) => c.id === cust('hak')).companyId
  );
  await ok('Khối Danh mục không phải đối tượng', tx([put('kv', { key: CAT, val: '[]', updated_at: 1 })], A), 403);
  await ok('Khối Danh mục JSON hỏng', tx([put('kv', { key: CAT, val: 'x', updated_at: 1 })], A), 403);
  await ok('Xóa khối Danh mục', tx([del('kv', CAT)], A), 403);
  await ok('Xóa khối Danh mục bằng where', tx([{ op: 'del', table: 'kv', where: { key: CAT } }], A), 403);
  await ok('Xóa khối Danh mục bằng khóa dạng đối tượng', tx([{ op: 'del', table: 'kv', key: { key: CAT } }], A), 403);
  await ok('Xóa toàn bộ kv', tx([{ op: 'clear', table: 'kv', confirm: true }], A), 403);
  for (const t of ['batches', 'batch_files', 'attachments', 'contracts', 'customs_decls'])
    await ok('Xóa toàn bảng ' + t + ' khi còn dữ liệu công ty khác', tx([{ op: 'clear', table: t, confirm: true }], A), 403);
  await ok('Ghi đè đợt của dh', tx([put('batches', { id: batchId('dh'), type: 'T', filename: 'dh.xlsx', doc: '{"x":1}' })], A), 403);
  await ok('Xóa đợt của qn', tx([del('batches', batchId('qn'))], A), 403);
  await ok(
    'Ghi tệp con của đợt dh',
    tx([put('batch_files', { batch_id: batchId('dh'), bytes: b64('x'), sha256: sha('x'), size: 1 })], A),
    403
  );
  await ok(
    'Ghi đè tệp đính kèm của qn',
    tx([put('attachments', { id: attId('qn'), mime: 'text/plain', size: 1, sha256: sha('x'), bytes: b64('x'), doc: '{}' })], A),
    403
  );
  await ok('Xóa tệp đính kèm của dh', tx([del('attachments', attId('dh'))], A), 403);
  await ok(
    'Ghi hợp đồng của dh vào bảng contracts',
    tx([put('contracts', { id: contractId('dh'), no: 'x', exporter_id: cust('dh'), doc: '{}' })], A),
    403
  );
  await ok('Xóa tờ khai của qn', tx([del('customs_decls', declId('qn'))], A), 403);
  await ok(
    'Ghi tờ khai gắn hợp đồng của dh',
    tx([put('customs_decls', { id: 'tk-new', no: 'x', contract_id: contractId('dh'), doc: '{}' })], A),
    403
  );
  await ok('Xóa theo where trải qua hai công ty', tx([{ op: 'del', table: 'batches', where: { type: 'T' } }], A), 403);
  const afterDeny = await digest(install);
  same('Sau mọi thao tác bị từ chối, dữ liệu không đổi bit nào', afterDeny, state.before);

  // ---- 5. Ghi hợp lệ trong phạm vi của mình ----
  const edited = JSON.parse(JSON.stringify(blobA));
  edited.contracts.find((c) => c.id === contractId('hak')).no = 'HĐ-hak (đã sửa)';
  edited.contracts.push({ id: 'ct-hak2', no: 'HĐ mới', exporterId: cust('hak'), buyerId: 'cu-ext', details: [] });
  edited.customs.push({ id: 'tk-hak2', no: 'TK mới', contractId: 'ct-hak2' });
  await ok(
    'hak sửa/thêm hợp đồng và tờ khai của mình',
    tx([put('kv', { key: CAT, val: JSON.stringify(edited), updated_at: Date.now() })], A),
    200
  );
  same('hak thấy hợp đồng mới', (await catIds(A)).contracts, [contractId('hak'), 'ct-hak2', 'ct-hd', 'ct-shared'].sort());
  same('dh không thấy hợp đồng mới của hak', (await catIds(B)).contracts, [contractId('dh'), 'ct-hd', 'ct-shared'].sort());
  same('qn không thấy hợp đồng của hak/dh', (await catIds(C)).contracts, [contractId('qn'), 'ct-shared'].sort());
  const bFull = (await q('kv', install, { where: { key: CAT } })).json.rows[0].val;
  check(
    'Hợp đồng của dh và qn còn nguyên trong khối gốc sau khi hak lưu',
    bFull.includes(contractId('dh')) && bFull.includes(contractId('qn')) && bFull.includes('"giữ nguyên"')
  );
  // Nhập "Excel": đợt + tệp mới của hak (ghi nguyên tử), đọc lại đúng nội dung
  await ok(
    'hak nhập đợt Excel mới + tệp',
    tx(
      [
        put('batches', { id: 'T|hak2.xlsx', type: 'T', filename: 'hak2.xlsx', doc: '{}' }),
        put('batch_files', { batch_id: 'T|hak2.xlsx', bytes: b64('xlsx hak2'), sha256: sha('xlsx hak2'), size: 9 }),
        put('attachments', { id: 'att-hak2', mime: 'text/plain', size: 3, sha256: sha('abc'), bytes: b64('abc'), doc: '{}' }),
      ],
      A
    ),
    200
  );
  same('hak thấy đợt mới', await rowIds('batches', A), ['T|hak.xlsx', 'T|hak2.xlsx']);
  same('dh không thấy đợt mới của hak', await rowIds('batches', B), ['T|dh.xlsx']);
  const bytes = await ok(
    'đọc lại nội dung tệp của đợt',
    q('batch_files', A, { where: { batch_id: 'T|hak2.xlsx' }, cols: ['batch_id', 'bytes', 'sha256'] }),
    200
  );
  check('nội dung tệp đọc lại khớp sha256', bytes.json.rows.length === 1 && bytes.json.rows[0].sha256 === sha('xlsx hak2'));
  // Tệp trùng nội dung với tệp công ty khác: đồng sở hữu, nhưng không ghi đè được nội dung
  await ok(
    'dh thêm cùng nội dung tệp hak (đồng sở hữu theo băm do máy chủ tính)',
    tx([put('attachments', { id: 'att-hak2', mime: 'text/plain', size: 3, sha256: sha('abc'), bytes: b64('abc'), doc: '{}' })], B),
    200
  );
  await ok(
    'đồng sở hữu: dh không đổi được nội dung tệp',
    tx([put('attachments', { id: 'att-hak2', mime: 'text/plain', size: 3, sha256: sha('abc'), bytes: b64('XYZ'), doc: '{}' })], B),
    403
  );
  await ok(
    'đồng sở hữu: hak cũng không đổi được nội dung',
    tx([put('attachments', { id: 'att-hak2', mime: 'text/plain', size: 3, sha256: sha('abc'), bytes: b64('XYZ'), doc: '{}' })], A),
    403
  );
  const keep = await ok('đọc nội dung tệp đồng sở hữu', q('attachments', B, { where: { id: 'att-hak2' }, cols: ['id', 'sha256'] }), 200);
  check('tệp đồng sở hữu còn nguyên', keep.json.rows[0].sha256 === sha('abc'));

  // ---- 6. A→B→C→A bằng cùng một tài khoản đa công ty: đọc theo phạm vi tài khoản, GHI chỉ vào công ty đang làm việc ----
  let t = await login('qa_admin', 'hak');
  const addBatch = async (s, f, st = 200) =>
    ok('thêm đợt ' + f, tx([put('batches', { id: 'T|' + f, type: 'T', filename: f, doc: '{}' })], s), st);
  await addBatch(t, 'hak3.xlsx');
  await ok(
    'ở hak: ghi đè đợt của dh bị từ chối (ghi chỉ trong công ty đang làm việc)',
    tx([put('batches', { id: batchId('dh'), type: 'T', filename: 'dh.xlsx', doc: '{"y":1}' })], t),
    403
  );
  t = await sw(t, 'dh');
  await addBatch(t, 'dh2.xlsx');
  await ok(
    'ở dh: ghi đè đợt của hak bị từ chối',
    tx([put('batches', { id: batchId('hak'), type: 'T', filename: 'hak.xlsx', doc: '{"y":1}' })], t),
    403
  );
  t = await sw(t, 'qn');
  await addBatch(t, 'qn2.xlsx');
  await ok('ở qn: xóa đợt của hak bị từ chối', tx([del('batches', batchId('hak'))], t), 403);
  t = await sw(t, 'hak');
  await addBatch(t, 'hak3.xlsx'); // ghi lại cùng đợt của hak: hợp lệ, không nhân đôi
  same(
    'C→A: mỗi đợt mới thuộc đúng công ty đang làm việc lúc tạo',
    [await rowIds('batches', A), await rowIds('batches', B), await rowIds('batches', C)].map((x) =>
      x.filter((i) => /hak3|dh2|qn2/.test(i))
    ),
    [['T|hak3.xlsx'], ['T|dh2.xlsx'], ['T|qn2.xlsx']]
  );
  same(
    'A→B→C→A: hak không có bản sao của đợt công ty khác, hak3 chỉ một lần',
    (await rowIds('batches', A)).filter((i) => i === 'T|hak3.xlsx').length,
    1
  );

  // ---- 7. Dữ liệu thiếu owner / mâu thuẫn: hiển thị để xử lý có kiểm soát ----
  await ok('Người nhập liệu không xem được báo cáo owner', http('/db/ownership', { action: 'report' }, A), 403);
  await ok('Quản trị phụ không xem được báo cáo owner', http('/db/ownership', { action: 'report' }, await login('qa_admin', 'hak')), 403);
  const rep = (await ok('Quản trị chính xem báo cáo owner', http('/db/ownership', { action: 'report' }, install), 200)).json;
  check('Ràng buộc owner đang áp dụng sau nâng cấp', rep.enforced === true);
  const bMap = Object.fromEntries(rep.batches.map((b) => [b.id, b]));
  check('Đợt thiếu owner được liệt kê là unknown', bMap['T|orphan.xlsx'] && bMap['T|orphan.xlsx'].state === 'unknown');
  check(
    'Đợt mâu thuẫn được liệt kê kèm hai công ty ứng viên',
    bMap['T|both.xlsx'] && bMap['T|both.xlsx'].state === 'conflict' && bMap['T|both.xlsx'].candidates.sort().join() === 'dh,hak'
  );
  check('Đợt đã xác định không nằm trong danh sách xử lý', !bMap['T|hak.xlsx'] && !bMap['T|dh.xlsx']);
  check(
    'Tệp thiếu owner được liệt kê',
    rep.attachments.some((a) => a.id === 'att-orphan' && a.state === 'unknown')
  );
  for (const co of COS) {
    check(
      'Không công ty nào thấy đợt thiếu owner/mâu thuẫn: ' + co,
      !(await rowIds('batches', who[co])).some((x) => x === 'T|orphan.xlsx' || x === 'T|both.xlsx')
    );
    check('Không công ty nào thấy tệp thiếu owner: ' + co, !(await rowIds('attachments', who[co])).includes('att-orphan'));
  }

  // ---- 8. Gán owner có kiểm soát + nhật ký ----
  const assign = (extra, s = install) => http('/db/ownership', { action: 'assign', password: fx.PASSWORD, ...extra }, s);
  await ok(
    'Gán thiếu mật khẩu xác nhận',
    http(
      '/db/ownership',
      { action: 'assign', entity: 'batches', id: 'T|orphan.xlsx', company: 'qn', reason: 'đối chiếu hồ sơ giấy' },
      install
    ),
    400
  );
  await ok(
    'Gán sai mật khẩu xác nhận',
    assign({ entity: 'batches', id: 'T|orphan.xlsx', company: 'qn', reason: 'đối chiếu hồ sơ giấy', password: 'wrong-password-1' }),
    401
  );
  await ok('Gán với lý do quá ngắn', assign({ entity: 'batches', id: 'T|orphan.xlsx', company: 'qn', reason: 'x' }), 400);
  await ok(
    'Quản trị phụ không gán được',
    assign({ entity: 'batches', id: 'T|orphan.xlsx', company: 'qn', reason: 'đối chiếu hồ sơ giấy' }, await login('qa_admin', 'hak')),
    403
  );
  await ok(
    'Người nhập liệu không gán được',
    assign({ entity: 'batches', id: 'T|orphan.xlsx', company: 'hak', reason: 'đối chiếu hồ sơ giấy' }, A),
    403
  );
  await ok(
    'Gán cho công ty có ký tự phân cách',
    assign({ entity: 'batches', id: 'T|orphan.xlsx', company: 'hak|dh', reason: 'đối chiếu hồ sơ giấy' }),
    400
  );
  await ok(
    'Gán cho công ty không thuộc danh sách của tài khoản',
    assign({ entity: 'batches', id: 'T|orphan.xlsx', company: 'zz', reason: 'đối chiếu hồ sơ giấy' }),
    403
  );
  check(
    'Sau các lần gán bị từ chối, đợt vẫn chưa có owner',
    (await http('/db/ownership', { action: 'report' }, install)).json.batches.some((b) => b.id === 'T|orphan.xlsx')
  );
  await ok(
    'Đợt đã có owner không gán lại được',
    assign({ entity: 'batches', id: 'T|hak.xlsx', company: 'dh', reason: 'đối chiếu hồ sơ giấy' }),
    400
  );
  await ok(
    'Đợt mâu thuẫn không gán cho công ty ngoài ứng viên',
    assign({ entity: 'batches', id: 'T|both.xlsx', company: 'qn', reason: 'đối chiếu hồ sơ giấy' }),
    400
  );
  await ok(
    'Gán đợt thiếu owner cho qn có căn cứ',
    assign({ entity: 'batches', id: 'T|orphan.xlsx', company: 'qn', reason: 'Biên bản giao nhận số 15/2026 của qn' }),
    200
  );
  same(
    'qn thấy đợt vừa gán, hak/dh không thấy',
    [await rowIds('batches', C), await rowIds('batches', A), await rowIds('batches', B)].map((x) => x.includes('T|orphan.xlsx')),
    [true, false, false]
  );
  check(
    'Tệp con của đợt vừa gán cũng thuộc qn',
    (await rowIds('batch_files', C, 'batch_id')).includes('T|orphan.xlsx') &&
      !(await rowIds('batch_files', A, 'batch_id')).includes('T|orphan.xlsx')
  );
  await ok(
    'Gán đợt mâu thuẫn cho một công ty ứng viên (hak)',
    assign({ entity: 'batches', id: 'T|both.xlsx', company: 'hak', reason: 'Phiếu phát hành gốc của hak' }),
    200
  );
  check(
    'dh không thấy đợt mâu thuẫn đã gán cho hak',
    !(await rowIds('batches', B)).includes('T|both.xlsx') && (await rowIds('batches', A)).includes('T|both.xlsx')
  );
  await ok(
    'Gán tệp thiếu owner cho dh',
    assign({ entity: 'attachments', id: 'att-orphan', company: 'dh', reason: 'Tệp thuộc hồ sơ dh theo biên bản' }),
    200
  );
  check(
    'dh thấy tệp đã gán',
    (await rowIds('attachments', B)).includes('att-orphan') && !(await rowIds('attachments', A)).includes('att-orphan')
  );
  const audit = (await ok('Đọc nhật ký kiểm toán', q('audit_log', install, { where: { action: 'ownership-assign' }, limit: 100 }), 200))
    .json.rows;
  const row = audit.find((r) => r.entity_id === 'T|orphan.xlsx');
  check(
    'Nhật ký ghi người thực hiện, công ty mới, lý do, thời điểm',
    row &&
      row.actor === 'qa_install' &&
      row.after === 'qn' &&
      /qn/.test(row.reason) &&
      row.at > 0 &&
      (row.before === '' || row.before === null)
  );
  check('Nhật ký có đủ 3 lần gán thành công', audit.length >= 3);

  // ---- 9. Sao lưu, gián đoạn giữa chừng, phục hồi từng phần ----
  const backupDir = process.env.HAK_E2E_BACKUP_DIR;
  if (backupDir) {
    await ok('Người nhập liệu không sao lưu toàn bộ', http('/db/backup', { dir: backupDir }, A), 403);
    const bk = await ok('Quản trị chính sao lưu', http('/db/backup', { dir: backupDir }, install), 200);
    check('Sao lưu toàn vẹn', JSON.stringify(bk.json).length > 2 && !bk.text.includes('error'));
  }
  const before9 = await digest(install);
  const bad = await tx(
    [
      put('batches', { id: 'T|gd.xlsx', type: 'T', filename: 'gd.xlsx', doc: '{}' }),
      put('batch_files', { batch_id: 'T|gd.xlsx', bytes: b64('x'), sha256: sha('x'), size: 1 }),
      put('nonexistent_table', { id: 1 }),
    ],
    A
  );
  check('Gián đoạn giữa chừng: giao dịch bị từ chối', bad.status >= 400);
  same('Gián đoạn: không mất, không nhân đôi, không để lại bản ghi nửa vời', await digest(install), before9);
  // Phục hồi phần của mình: xóa đợt của hak rồi ghi lại đúng bản đã sao: số lượng và nội dung y hệt, công ty khác không đổi
  const mineBefore = (await q('batches', A, { cols: ['id', 'type', 'filename', 'doc'] })).json.rows;
  const mineFiles = (await q('batch_files', A, { cols: ['batch_id', 'bytes', 'sha256', 'size'] })).json.rows;
  await ok(
    'Xóa đợt của hak theo id (phần của mình)',
    tx(
      mineBefore.map((r) => del('batches', r.id)),
      A
    ),
    200
  );
  same(
    'Sau khi xóa: hak không còn đợt, dh/qn nguyên vẹn',
    [(await rowIds('batches', A)).length, await rowIds('batches', B), await rowIds('batches', C)],
    [0, ['T|dh.xlsx', 'T|dh2.xlsx'], ['T|orphan.xlsx', 'T|qn.xlsx', 'T|qn2.xlsx']]
  );
  const restoreOps = [];
  for (const r of mineBefore) restoreOps.push(put('batches', r));
  for (const f of mineFiles) restoreOps.push(put('batch_files', f));
  await ok('Phục hồi đợt của hak từ bản sao', tx(restoreOps, A), 200);
  same('Sau phục hồi: đợt của hak đủ, không nhân đôi', (await rowIds('batches', A)).length, mineBefore.length);
  same(
    'Sau phục hồi: dữ liệu mọi công ty khác không đổi',
    [await rowIds('batches', B), await rowIds('batches', C)],
    [
      ['T|dh.xlsx', 'T|dh2.xlsx'],
      ['T|orphan.xlsx', 'T|qn.xlsx', 'T|qn2.xlsx'],
    ]
  );

  // ---- 10. Hoàn tác (rollback) áp dụng chủ sở hữu ----
  const pre = await digest(install);
  await ok('Người nhập liệu không hoàn tác được', http('/db/ownership', { action: 'rollback', password: fx.PASSWORD }, A), 403);
  await ok('Hoàn tác thiếu mật khẩu xác nhận', http('/db/ownership', { action: 'rollback' }, install), 400);
  await ok(
    'Quản trị chính hoàn tác áp dụng chủ sở hữu',
    http('/db/ownership', { action: 'rollback', password: fx.PASSWORD }, install),
    200
  );
  same('Sau hoàn tác dữ liệu nghiệp vụ không đổi (chỉ chỉ mục chủ sở hữu bị gỡ)', await digest(install), pre);
  const rep2 = (await http('/db/ownership', { action: 'report' }, install)).json;
  check('Sau hoàn tác: ràng buộc owner báo chưa áp dụng', rep2.enforced === false);
  console.log('Đa công ty: ' + passed + ' kiểm tra đạt.');
}

function inventoryPhase() {
  // stateFile ở pha này là tệp JSON do `HAKDocs.exe --ownership-inventory <bản sao DB>` in ra (chỉ số lượng).
  const inv = JSON.parse(fs.readFileSync(stateFile, 'utf8').replace(/^\uFEFF/, ''));
  same(
    'Kiểm kê đợt: tổng/xác định/chưa xác định/mâu thuẫn',
    [inv.batches.total, inv.batches.determined, inv.batches.unknown, inv.batches.conflict],
    [5, 3, 1, 1]
  );
  same('Kiểm kê đợt theo công ty', inv.batches.byCompany, { dh: 1, hak: 1, qn: 1 });
  same(
    'Kiểm kê tệp: tổng/xác định/chưa xác định/mâu thuẫn',
    [inv.attachments.total, inv.attachments.determined, inv.attachments.unknown, inv.attachments.conflict],
    [4, 3, 1, 0]
  );
  same('Kiểm kê tệp theo công ty', inv.attachments.byCompany, { dh: 1, hak: 1, qn: 1 });
  same(
    'Kiểm kê hợp đồng Danh mục: tổng/một công ty/nhiều công ty/dùng chung',
    [inv.catalogContracts.total, inv.catalogContracts.singleCompany, inv.catalogContracts.multiCompany, inv.catalogContracts.shared],
    [5, 3, 1, 1]
  );
  same('Kiểm kê hợp đồng theo công ty', inv.catalogContracts.byCompany, { dh: 2, hak: 2, qn: 1 });
  same('Kiểm kê tờ khai Danh mục', [inv.catalogCustoms.total, inv.catalogCustoms.singleCompany, inv.catalogCustoms.shared], [4, 3, 1]);
  check(
    'Đầu ra chỉ có số lượng (không có mã bản ghi, tên tệp hay nội dung)',
    !/orphan|both|ct-|tk-|att-|xlsx|HĐ/.test(JSON.stringify(inv))
  );
}
(phase === 'seed'
  ? seed()
  : phase === 'check'
    ? checkPhase()
    : phase === 'inventory'
      ? Promise.resolve(inventoryPhase())
      : Promise.reject(new Error('seed|check'))
).then(
  () => console.log('Pha ' + phase + ' đạt.'),
  (e) => {
    console.error(e);
    process.exitCode = 1;
  }
);
