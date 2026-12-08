'use strict';
/* D1: giấy phép hết hạn chặn ghi nghiệp vụ của công ty đang làm việc; bọc đúng hàm, không bọc đọc/sao lưu/giấy phép. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const NOW = Math.floor(Date.now() / 1000);
function env(licenses, company) {
  const store = { 'hak.license.v1': { licenses } };
  const calls = [];
  global.HAK = {
    Store: { get: (k, d) => (k in store ? store[k] : d), set: (k, v) => ((store[k] = v), true), flush() {} },
    Config: {
      data: {
        companies: [
          { id: 'cA', tax: '0401447476' },
          { id: 'cB', tax: '4000858740' },
          { id: 'cC', tax: '3300123456' },
        ],
      },
    },
    Auth: { company: () => company },
    Issued: { add: async () => calls.push('add'), list: () => 'ls', remove: async () => calls.push('rm') },
    Catalog: { upsertCustomer: () => calls.push('cust'), customers: () => [] },
    Backup: { restoreFile: async () => calls.push('restore'), saveAll: async () => calls.push('save') },
  };
  delete require.cache[require.resolve('../app/js/license.js')];
  require('../app/js/license.js');
  delete require.cache[require.resolve('../app/js/license-gate.js')];
  require('../app/js/license-gate.js');
  return calls;
}
const L = (tax, exp) => ({ [tax]: { tax, name: 'T' + tax, expiresAt: exp } });

test('hết hạn: hàm async bị từ chối LICENSE_EXPIRED, hàm đồng bộ ném lỗi, hàm gốc không chạy', async () => {
  const calls = env(L('0401447476', NOW - 100), 'cA');
  await assert.rejects(HAK.Issued.add(), (e) => e.code === 'LICENSE_EXPIRED');
  await assert.rejects(HAK.Backup.restoreFile(), (e) => e.code === 'LICENSE_EXPIRED');
  assert.throws(
    () => HAK.Catalog.upsertCustomer(),
    (e) => e.code === 'LICENSE_EXPIRED'
  );
  assert.deepEqual(calls, []);
});
test('đọc và sao lưu không bị chặn', async () => {
  const calls = env(L('0401447476', NOW - 100), 'cA');
  assert.equal(HAK.Issued.list(), 'ls');
  assert.deepEqual(HAK.Catalog.customers(), []);
  await HAK.Backup.saveAll();
  assert.deepEqual(calls, ['save']);
});
test('công ty còn hạn / chưa có giấy phép ghi bình thường; hết hạn của công ty khác không ảnh hưởng', async () => {
  const lic = { ...L('0401447476', NOW - 100), ...L('4000858740', NOW + 86400) };
  const calls = env(lic, 'cB');
  await HAK.Issued.add();
  HAK.Auth.company = () => 'cC';
  await HAK.Issued.add();
  assert.deepEqual(calls, ['add', 'add']);
});
test('máy không có giấy phép nào: không chặn; không xác định công ty: chỉ chặn khi mọi giấy phép đều hết hạn', async () => {
  let calls = env({}, '');
  await HAK.Issued.add();
  assert.deepEqual(calls, ['add']);
  calls = env({ ...L('0401447476', NOW - 5), ...L('4000858740', NOW + 999) }, '');
  await HAK.Issued.add();
  assert.deepEqual(calls, ['add']);
  calls = env({ ...L('0401447476', NOW - 5), ...L('4000858740', NOW - 9) }, '');
  await assert.rejects(HAK.Issued.add(), (e) => e.code === 'LICENSE_EXPIRED');
});
test('mốc đồng hồ đã vượt hạn: không dùng đồng hồ lùi để ghi tiếp', async () => {
  const calls = env(L('0401447476', NOW + 3600), 'cA');
  HAK.Store.set('hak.license.v1', { licenses: L('0401447476', NOW + 3600), clockMark: NOW + 7200 });
  await assert.rejects(HAK.Issued.add(), (e) => e.code === 'LICENSE_EXPIRED');
  assert.deepEqual(calls, []);
});
test('điểm ghi nội bộ có kiểm tra: danh mục, Google Sheet, sao lưu/khôi phục, nạp gói', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '../app/js', f), 'utf8');
  assert.match(read('catalog.js'), /async function persist\(\) \{\n\s+if \(HAK\.LicenseGate\) HAK\.LicenseGate\.assertWritable/);
  for (const [f, fn] of [
    ['gsync.js', 'push'],
    ['gsync.js', 'pushSheets'],
    ['backup.js', 'restoreFile'],
    ['backup-pack.js', 'packApply'],
    ['backup.js', 'undoRestore'],
  ])
    assert.match(
      read(f),
      new RegExp('async function ' + fn + '\\([^\\n]*\\{\\n\\s+if \\(HAK\\.LicenseGate\\) HAK\\.LicenseGate\\.assertWritable'),
      f + ' ' + fn
    );
});

test('hết hạn giữa phiên: tick báo và ghi nhật ký đúng một lần; nạp giấy phép mới thì báo lại được', async () => {
  env(L('0401447476', NOW + 100), 'cA');
  const toasts = [],
    logs = [];
  HAK.UI = { toast: (m) => toasts.push(m) };
  HAK.Audit = { log: (e) => (logs.push(e.action), Promise.resolve()) };
  assert.equal(HAK.LicenseGate.tick(), false);
  HAK.Store.set('hak.license.v1', { licenses: L('0401447476', NOW - 1) }); // hết hạn trong lúc đang dùng
  assert.equal(HAK.LicenseGate.tick(), true);
  assert.equal(HAK.LicenseGate.tick(), true);
  assert.equal(toasts.length, 1);
  assert.deepEqual(logs, ['LICENSE_EXPIRED_IN_SESSION']);
  HAK.Store.set('hak.license.v1', { licenses: L('0401447476', NOW + 99999) });
  assert.equal(HAK.LicenseGate.tick(), false);
  HAK.Store.set('hak.license.v1', { licenses: L('0401447476', NOW - 1) });
  HAK.LicenseGate.tick();
  assert.equal(toasts.length, 2);
});
