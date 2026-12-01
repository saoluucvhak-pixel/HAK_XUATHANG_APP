'use strict';
/* Journal giao dịch giấy phép (TC-07/14/46/58-60): lỗi / crash từng pha → quay về công ty + giấy phép cũ; commit một lần ghi; journal hỏng fail closed. */
const test = require('node:test');
const assert = require('node:assert');

const OLD = { id: 'cA', name: 'Cty cũ', tax: '0401447476', address: 'Đ/c cũ', phone: '0911000111' };
const NEWP = { TenCty: 'Cty cũ', DiaChi: 'Đ/c MỚI', MST: '0401447476', SDT: '0911000111', MaHS: '4401220090' };
const LIC_OLD = {
  tax: '0401447476',
  name: 'Cty cũ',
  company: { MST: '0401447476', TenCty: 'Cty cũ', DiaChi: 'Đ/c cũ' },
  issuedAt: 1,
  expiresAt: 9e9,
  at: 1,
};
const PENDING = { wire: 'HAK4.xxx', at: 5, x: 'x', d: 'd' };

function env(opts = {}) {
  const store = { 'hak.license.v1': { machine: 'm', required: true, pending: PENDING, licenses: { '0401447476': LIC_OLD } } };
  const cfg = {
    conflict: false,
    data: { companies: [{ ...OLD }] },
    saves: 0,
    save() {
      this.saves++;
      if (opts.failConfigSaveAt && this.saves === opts.failConfigSaveAt) return false;
      store['hak.config.v1'] = JSON.parse(JSON.stringify(this.data));
      return true;
    },
  };
  let licenseWrites = 0;
  global.HAK = {
    Store: {
      get: (k, d) => (k in store ? JSON.parse(JSON.stringify(store[k])) : d),
      set: (k, v) => {
        if (k === 'hak.license.v1') {
          licenseWrites++;
          if (opts.failLicenseWriteAt && licenseWrites === opts.failLicenseWriteAt) return false;
        }
        store[k] = JSON.parse(JSON.stringify(v));
        return true;
      },
      flush() {},
    },
    Config: cfg,
  };
  delete require.cache[require.resolve('../app/js/license.js')];
  const L = require('../app/js/license.js');
  return { L, store, cfg };
}
const GRANT = { company: NEWP, issuedAt: 2, expiresAt: 9e9 + 1 };
const args = (have) => ({ mode: 'renew', grant: GRANT, adopt: null, have, tax: '0401447476' });
const snapshot = (e) => ({ companies: JSON.stringify(e.cfg.data.companies), lic: JSON.stringify(e.store['hak.license.v1']) });

test('thành công: cấu hình đổi, giấy phép mới, journal và yêu cầu chờ đều biến mất trong CÙNG lần ghi commit', async () => {
  const e = env();
  await e.L.commitGrant(args(e.L.state().licenses));
  const st = e.store['hak.license.v1'];
  assert.equal(st.journal, undefined);
  assert.equal(st.pending, undefined);
  assert.equal(st.licenses['0401447476'].expiresAt, 9e9 + 1);
  assert.equal(e.cfg.data.companies[0].address, 'Đ/c MỚI');
});
test('lỗi ghi journal (pha 1): không đổi gì', async () => {
  const e = env({ failLicenseWriteAt: 1 });
  const before = snapshot(e);
  await assert.rejects(e.L.commitGrant(args(e.L.state().licenses)));
  assert.deepEqual(snapshot(e), before);
});
test('lỗi lưu cấu hình công ty (pha 2): quay về, giữ giấy phép cũ và yêu cầu chờ', async () => {
  const e = env({ failConfigSaveAt: 1 });
  const before = snapshot(e);
  await assert.rejects(e.L.commitGrant(args(e.L.state().licenses)));
  const st = e.store['hak.license.v1'];
  assert.equal(st.journal, undefined);
  assert.deepEqual(st.pending, PENDING, 'yêu cầu chờ còn nguyên để thử lại');
  assert.equal(st.licenses['0401447476'].expiresAt, 9e9);
  assert.equal(e.cfg.data.companies[0].address, 'Đ/c cũ');
  assert.equal(JSON.stringify(e.cfg.data.companies), before.companies);
});
test('lỗi ghi commit (pha 3, sau khi cấu hình đã đổi): cấu hình quay về, giấy phép cũ, không giữ nửa vời', async () => {
  const e = env({ failLicenseWriteAt: 2 }); // lần ghi 1 = journal, 2 = commit
  await assert.rejects(e.L.commitGrant(args(e.L.state().licenses)));
  const st = e.store['hak.license.v1'];
  assert.equal(st.journal, undefined);
  assert.equal(st.licenses['0401447476'].expiresAt, 9e9);
  assert.deepEqual(st.pending, PENDING);
  assert.equal(e.cfg.data.companies[0].address, 'Đ/c cũ');
});
test('crash giữa chừng (có journal, cấu hình đã đổi, chưa commit): khởi động lại → khôi phục, idempotent', async () => {
  const e = env();
  const jfn = e.L; // mô phỏng crash: dừng sau khi đổi cấu hình bằng cách làm commit ném lỗi cứng và KHÔNG cho rollback chạy
  // dựng trạng thái crash thủ công bằng chính API: journal + đổi cấu hình
  const st = e.L.state();
  e.store['hak.license.v1'] = {
    ...st,
    journal: {
      v: 1,
      id: 'j1',
      op: 'LICENSE_RENEW',
      tax: '0401447476',
      phase: 'PREPARED',
      at: 1,
      prevCompanies: JSON.stringify([OLD]),
      prevPrevConfig: null,
    },
  };
  e.cfg.data.companies[0].address = 'Đ/c MỚI (dở dang)';
  e.cfg.save();
  const r1 = await jfn.recoverJournal();
  assert.deepEqual([r1.ok, r1.rolled], [true, true]);
  assert.equal(e.cfg.data.companies[0].address, 'Đ/c cũ');
  assert.equal(e.store['hak.license.v1'].journal, undefined);
  assert.deepEqual(e.store['hak.license.v1'].pending, PENDING);
  const r2 = await jfn.recoverJournal();
  assert.deepEqual([r2.ok, r2.rolled], [true, false], 'lặp lại không làm gì');
});
test('crash sau commit (journal đã mất cùng lần ghi): khởi động lại không hoàn tác giấy phép mới', async () => {
  const e = env();
  await e.L.commitGrant(args(e.L.state().licenses));
  const r = await e.L.recoverJournal();
  assert.deepEqual([r.ok, r.rolled], [true, false]);
  assert.equal(e.store['hak.license.v1'].licenses['0401447476'].expiresAt, 9e9 + 1);
  assert.equal(e.cfg.data.companies[0].address, 'Đ/c MỚI');
});
test('journal hỏng / quá lớn / sai phiên bản: fail closed (không đụng dữ liệu, giữ journal làm bằng chứng)', async () => {
  for (const bad of [
    { v: 2, id: 'j', prevCompanies: '[]', prevPrevConfig: null },
    { v: 1, id: 'j', prevCompanies: 'x'.repeat(1000001), prevPrevConfig: null },
    { v: 1, id: 'j', prevCompanies: '{"a":1}', prevPrevConfig: null },
    'rác',
    { v: 1, id: 7 },
  ]) {
    const e = env();
    e.store['hak.license.v1'] = { ...e.L.state(), journal: bad };
    const before = snapshot(e);
    const r = await e.L.recoverJournal();
    assert.equal(r.ok, false);
    assert.equal(r.code, 'RECOVERY_REQUIRED');
    assert.deepEqual(snapshot(e), before);
  }
});
test('còn journal thì không bắt đầu giao dịch mới; hai giao dịch đồng thời: chỉ một chạy', async () => {
  const e = env();
  e.store['hak.license.v1'] = { ...e.L.state(), journal: { v: 1, id: 'j', prevCompanies: '[]', prevPrevConfig: null } };
  await assert.rejects(e.L.commitGrant(args(e.L.state().licenses)), (x) => x.code === 'RECOVERY_REQUIRED');
  const e2 = env();
  const a = e2.L.commitGrant(args(e2.L.state().licenses));
  const b = e2.L.commitGrant(args(e2.L.state().licenses));
  const res = await Promise.allSettled([a, b]);
  assert.equal(res.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(res.find((x) => x.status === 'rejected').reason.code, 'TASK_BUSY');
});
test('chế độ "Cài mới" thay danh sách công ty: lỗi sau khi thay thì danh sách công ty cũ và bản sao cũ được khôi phục', async () => {
  const e = env({ failLicenseWriteAt: 2 });
  e.store['hak.config.v1.prev'] = { at: 1, tax: 'x', companies: [] };
  const prevBefore = JSON.stringify(e.store['hak.config.v1.prev']);
  await assert.rejects(
    e.L.commitGrant({
      mode: 'new',
      grant: { company: { ...NEWP, MST: '3300123456', TenCty: 'Cty khác' }, issuedAt: 2, expiresAt: 9e9 },
      adopt: null,
      have: {},
      tax: '3300123456',
    })
  );
  assert.deepEqual(e.cfg.data.companies, [OLD]);
  assert.equal(JSON.stringify(e.store['hak.config.v1.prev']), prevBefore);
  assert.equal(e.store['hak.license.v1'].journal, undefined);
});

test('nhật ký "đã đổi theo giấy phép" chỉ phát SAU commit: giao dịch bị hoàn tác thì không có dòng sai sự thật', async () => {
  const logs = [];
  let e = env({ failLicenseWriteAt: 2 });
  HAK.Audit = { log: (x) => (logs.push(x.action), Promise.resolve()) };
  await assert.rejects(e.L.commitGrant(args(e.L.state().licenses)));
  assert.deepEqual(
    logs.filter((a) => a.startsWith('LICENSE_COMPANY_')),
    [],
    'hoàn tác: không có LICENSE_COMPANY_*'
  );
  logs.length = 0;
  e = env();
  HAK.Audit = { log: (x) => (logs.push(x.action), Promise.resolve()) };
  await e.L.commitGrant(args(e.L.state().licenses));
  assert.ok(logs.includes('LICENSE_COMPANY_UPDATED'), 'commit thành công: có nhật ký');
});
