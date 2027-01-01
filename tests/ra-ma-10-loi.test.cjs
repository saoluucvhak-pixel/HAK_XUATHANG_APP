'use strict';
/* Các lỗi tìm thấy khi rà toàn bộ mã: dòng "Công ty…" bị coi là dòng tổng; nguồn gốc BKLS bị hợp đồng ghi đè; tổng "Còn phải nộp" bù trừ; keepalive vượt hạn mức. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const js = (f) => fs.readFileSync(path.join(__dirname, '../app/js', f), 'utf8');
globalThis.XLSX = globalThis.XLSX || require('../app/libs/xlsx.full.min.js');
require('../app/js/excel.js');
const parse = (rows) => globalThis.HAK.Excel.parseSheet({ Sheets: { A: globalThis.XLSX.utils.aoa_to_sheet(rows) } }, 'A', {});

test('cột đầu là tên công ty: không bỏ sót xe; dòng tổng thật vẫn bị bỏ', () => {
  const H = ['Đơn vị vận chuyển', 'Số phiếu', 'Ngày cân', 'Số xe', 'Khối lượng hàng'];
  const d = parse([
    H,
    ['Công ty TNHH A', 1, '01/12/2026', '43C-11111', 31000],
    ['Tổng kho Liên Chiểu', 2, '01/12/2026', '43C-22222', 31000],
    ['HHH', 3, '01/12/2026', '43C-33333', 31000],
    ['Cộng ngày', null, '01/12/2026', null, 93000],
    ['Tổng cộng', '3 phiếu', null, '3 xe', 93000],
    ['Tổng cộng', null, null, '43C-11111', 31000],
    ['Cộng', null, null, null, 93000],
  ]);
  assert.equal(d.rows.length, 3);
  assert.equal(d.stats.kg, 93000);
});
test('số phiếu ở cột đầu: dòng "Tổng cộng" có biển số / ngày vẫn là dòng tổng', () => {
  const d = parse([
    ['Số phiếu', 'Ngày cân', 'Số xe', 'Khối lượng hàng'],
    ['1', '01/12/2026', '43C-11111', 31000],
    ['Tổng cộng', null, '1 xe', 31000],
    ['Tổng ngày', '01/12/2026', null, 31000],
  ]);
  assert.equal(d.rows.length, 1);
});
test('keepalive: tổng các yêu cầu đang bay không vượt 60 KB, xong thì trả chỗ', async () => {
  const reqs = [],
    done = [];
  const ctx = {
    console,
    TextEncoder,
    AbortController,
    setTimeout,
    clearTimeout,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  ctx.fetch = (_, o) => {
    reqs.push(o.keepalive);
    return new Promise((ok) => done.push(() => ok({ ok: true, json: async () => ({}) })));
  };
  vm.createContext(ctx);
  vm.runInContext(js('storage.js'), ctx);
  const S = ctx.HAK.Storage,
    big = { text: 'x'.repeat(40000) };
  const a = S.call('/db/tx', big),
    b = S.call('/db/tx', big);
  done.splice(0).forEach((f) => f());
  await Promise.all([a, b]);
  const c = S.call('/db/tx', big);
  done.splice(0).forEach((f) => f());
  await c;
  assert.deepEqual(reqs, [true, false, true]);
});
test('Lưu trữ: bốn nút ghi trên trang đều kiểm tra quyền và hạn giấy phép trước', () => {
  const s = js('archive.js');
  assert.match(s, /PermissionGate\.allow\('biz\.write'\)[\s\S]{0,80}LicenseGate\.assertWritable\(\)/);
  assert.match(s, /!canWrite\(\)\) return;\s*await delOne\(id\)/);
  assert.match(s, /!canWrite\(\)\) return;\s*await clearAll\(\)/);
  assert.match(s, /!f \|\| !canWrite\(\)\) return;/);
  assert.match(s, /!pruneItems \|\| !canWrite\(\)\) return;/);
});
