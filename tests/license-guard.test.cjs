'use strict';
const test = require('node:test');
const assert = require('node:assert');

function env(active, companies, saveOk = true) {
  const store = { 'hak.license.v1': active ? { active } : {} };
  global.HAK = {
    Store: { get: (k, d) => (k in store ? store[k] : d), set: (k, v) => ((store[k] = v), true) },
    Config: {
      conflict: false,
      data: { companies },
      save() {
        if (!saveOk) {
          this.conflict = true;
          return false;
        }
        return true;
      },
    },
  };
  delete require.cache[require.resolve('../app/js/license.js')];
  return require('../app/js/license.js');
}
const ACTIVE = {
  tax: '3300123456',
  name: 'Cong ty A',
  company: { TenCty: 'Cong ty A', MST: '3300123456', DiaChi: 'DC A', SDT: '0905123456' },
};

test('restoreGuard: máy chưa có giấy phép thì không chặn', () => {
  const L = env(null, []);
  assert.strictEqual(L.restoreGuard([{ name: 'B', tax: '3300999888' }], 'Bản sao lưu'), '');
});

test('restoreGuard: danh sách có công ty của giấy phép (kể cả MST 13 số liền) hoặc trống thì cho qua', () => {
  const L = env(ACTIVE, [{ tax: '3300123456' }]);
  assert.strictEqual(L.restoreGuard([{ tax: '3300123456' }, { tax: '3300999888' }], 'Bản sao lưu'), '');
  assert.strictEqual(L.restoreGuard([], 'Bản sao lưu'), '');
  assert.strictEqual(L.restoreGuard(undefined, 'Bản sao lưu'), '');
  const branch = { ...ACTIVE, tax: '0401447476-001' };
  assert.strictEqual(env(branch, []).restoreGuard([{ tax: '0401447476001' }], 'Gói'), '');
});

test('restoreGuard: công ty khác thì chặn, nêu công ty của dữ liệu và của giấy phép', () => {
  const L = env(ACTIVE, [{ tax: '3300123456' }]);
  const why = L.restoreGuard([{ short: 'B', name: 'Cong ty B', tax: '3300999888' }, { name: 'Cty C' }], 'Bản sao lưu');
  assert.match(why, /^Bản sao lưu này thuộc công ty khác/);
  assert.match(why, /B \(MST 3300999888\)/);
  assert.match(why, /Cty C \(MST chưa có\)/);
  assert.match(why, /Cong ty A \(MST 3300123456\)/);
  assert.match(why, /không ghi đè cấu hình công ty/);
});

test('enforce: xung đột khi lưu (cửa sổ khác) báo conflict, không nhầm với lệch giấy phép', () => {
  const L = env(ACTIVE, [{ id: 'a', tax: '3300123456', name: 'Tên cũ', address: 'DC cũ', phone: '1' }], false);
  const r = L.enforce({ active: ACTIVE });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.conflict, true);
  assert.match(r.reason, /có cửa sổ khác/);
});

test('enforce: lệch MST báo lý do lệch, không phải xung đột', () => {
  const L = env(ACTIVE, [{ id: 'b', tax: '3300999888', name: 'Cong ty B' }]);
  const r = L.enforce({ active: ACTIVE });
  assert.strictEqual(r.ok, false);
  assert.ok(!r.conflict);
  assert.match(r.reason, /KHÁC công ty cũ trong dữ liệu/);
});
