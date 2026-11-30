'use strict';
const test = require('node:test');
const assert = require('node:assert');

function env(active, companies, saveOk = true, raw = null) {
  const store = { 'hak.license.v1': raw || (active ? { active } : {}) };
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

test('restoreGuard: thiếu công ty có giấy phép thì chặn, nêu công ty nhận vào và MST thiếu', () => {
  const L = env(ACTIVE, [{ tax: '3300123456' }]);
  const why = L.restoreGuard([{ short: 'B', name: 'Cong ty B', tax: '3300999888' }, { name: 'Cty C' }], 'Bản sao lưu');
  assert.match(why, /^Bản sao lưu này thiếu công ty đã có giấy phép/);
  assert.match(why, /B \(MST 3300999888\)/);
  assert.match(why, /Cty C \(MST chưa có\)/);
  assert.match(why, /Cong ty A \(MST 3300123456\)/);
  assert.match(why, /ghi đè cấu hình công ty/);
});

test('enforce: xung đột khi lưu (cửa sổ khác) báo conflict, không nhầm với lệch giấy phép', () => {
  const L = env(ACTIVE, [{ id: 'a', tax: '3300123456', name: 'Tên cũ', address: 'DC cũ', phone: '1' }], false);
  const r = L.enforce(L.state());
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.conflict, true);
  assert.match(r.reason, /có cửa sổ khác/);
});

test('enforce: lệch MST báo lý do lệch, không phải xung đột', () => {
  const L = env(ACTIVE, [{ id: 'b', tax: '3300999888', name: 'Cong ty B' }]);
  const r = L.enforce(L.state());
  assert.strictEqual(r.ok, false);
  assert.ok(!r.conflict);
  assert.match(r.reason, /KHÁC công ty cũ trong dữ liệu/);
});

const B = { tax: '0401447476-001', name: 'CN B', company: { TenCty: 'CN B', MST: '0401447476-001' }, expiresAt: 1, issuedAt: 0 };
const MULTI = { licenses: { [ACTIVE.tax]: ACTIVE, [B.tax]: B } };

test('di trú: trạng thái một giấy phép (active, lastChange chung) sang licenses', () => {
  const L = env(null, [], true, { required: true, installMode: 'update', active: ACTIVE, lastChange: { at: 1, text: 'x' } });
  const st = L.state();
  assert.strictEqual(st.active, undefined);
  assert.deepStrictEqual(Object.keys(st.licenses), [ACTIVE.tax]);
  assert.deepStrictEqual(st.licenses[ACTIVE.tax].lastChange, { at: 1, text: 'x' });
  assert.strictEqual(st.installMode, 'update');
  assert.strictEqual(L.list().length, 1);
  assert.strictEqual(L.get('3300123456').name, 'Cong ty A');
});

test('companyIds: chỉ các công ty có giấy phép và có trong dữ liệu máy', () => {
  const L = env(
    null,
    [
      { id: 'a', tax: '3300123456' },
      { id: 'b', tax: '0401447476001' },
      { id: 'c', tax: '111' },
    ],
    true,
    MULTI
  );
  assert.deepStrictEqual(L.companyIds(), ['a', 'b']);
  assert.strictEqual(L.companyId(), 'a');
  assert.deepStrictEqual(env(null, [{ id: 'a', tax: '3300123456' }], true, MULTI).companyIds(), ['a']);
  assert.deepStrictEqual(env(null, [{ id: 'a', tax: '1' }], true, {}).companyIds(), []);
});

test('enforce: một giấy phép lệch MST chỉ chặn công ty đó, công ty còn lại vẫn mở', () => {
  const L = env(null, [{ id: 'a', tax: '3300123456' }], true, MULTI);
  const r = L.enforce(L.state());
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.bad.length, 1);
  assert.strictEqual(r.bad[0].tax, B.tax);
  assert.match(r.bad[0].reason, /0401447476-001/);
  const none = env(null, [{ id: 'z', tax: '999' }], true, MULTI);
  const r2 = none.enforce(none.state());
  assert.strictEqual(r2.ok, false);
  assert.strictEqual(r2.bad.length, 2);
});

test('restoreGuard: phải chứa mọi MST đã có giấy phép, nêu MST thiếu', () => {
  const L = env(null, [], true, MULTI);
  assert.strictEqual(L.restoreGuard([{ tax: '3300123456' }, { tax: '0401447476001' }], 'Gói'), '');
  const why = L.restoreGuard([{ tax: '3300123456' }], 'Gói cấu hình');
  assert.match(why, /thiếu công ty đã có giấy phép trên máy: CN B \(MST 0401447476-001\)/);
  assert.doesNotMatch(why, /thiếu công ty đã có giấy phép trên máy: Cong ty A/);
});

test('khóa trường, sửa, xóa: theo từng công ty có giấy phép', () => {
  const L = env(null, [], true, MULTI);
  assert.ok(L.lockedKeys('3300123456').includes('name'));
  assert.deepStrictEqual(L.lockedKeys('999'), []);
  assert.strictEqual(L.canDeleteCompany({ tax: '0401447476001' }), false);
  assert.strictEqual(L.canDeleteCompany({ tax: '999' }), true);
  assert.strictEqual(L.guardCompanyEdit({ isNew: true }).length, 1);
  const v = { name: 'sửa tay', short: 'ok' };
  L.guardCompanyEdit({ isNew: false, company: { tax: '3300123456' }, values: v });
  assert.strictEqual(v.name, 'Cong ty A');
  assert.strictEqual(v.short, 'ok');
});

test('recoveryTaxReason: MST thuộc một trong các giấy phép thì cho qua', () => {
  const L = env(null, [], true, MULTI);
  assert.strictEqual(L.recoveryTaxReason({ MST: '0401447476001' }), '');
  assert.strictEqual(L.recoveryTaxReason({ MST: '3300123456' }), '');
  assert.match(L.recoveryTaxReason({ MST: '999' }), /không thuộc các công ty đã kích hoạt/);
});
