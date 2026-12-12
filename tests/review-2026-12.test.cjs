/* Rà soát 12/2026: các lỗi tìm được khi đọc lại mã — mỗi test tái hiện đúng tình huống người dùng gặp. */
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');

global.window = global;
global.HAK = {
  UI: { esc: (s) => String(s), toast() {} },
  DB: { usable: () => false, kvGet: async () => undefined, kvPut: async () => {}, kvCas: async () => {} },
};
global.XLSX = require('../app/libs/xlsx.full.min.js');
require('../app/js/util.js');
require('../app/js/config.js');
require('../app/js/excel.js');
require('../app/js/numfmt.js');
require('../app/js/cert-model.js');
require('../app/js/generator.js');
require('../app/js/weigh-model.js');
require('../app/js/customs-model.js');
require('../app/js/customs-common.js');

test('Ủy thác: độ ẩm "49,981" (ô dec sau khi rời ô) là 49,981% — không bị đọc thành 49.981 rồi chặn tạo biên bản', () => {
  const shown = HAK.NumFmt.txt(HAK.NumFmt.parse('49.981', 'dec'), 'dec');
  assert.equal(shown, '49,981');
  assert.deepEqual(HAK.Cert.check({ mt: '26', moisture: shown }).errors, []);
  const ts = (y, m, d) => Date.UTC(y, m - 1, d, 8, 0);
  const rows = [
    {
      idx: 1,
      ticket: '1',
      plate: '43C-111.11',
      dateStr: '02/12/2026',
      time1: '02/12/2026 08:00:00',
      ts1: ts(2026, 12, 2),
      ts2: null,
      net: 26000,
    },
  ];
  const ds = { ok: true, rows, meta: {}, stats: HAK.Excel.computeStats(rows) };
  const res = HAK.Generator.build('uythac', ds, { giaoId: 'hak', nhanId: 'dn', ship: 'TAU A', certWet: '26', moisture: shown, filter: {} });
  assert.deepEqual(res.errors, []);
  assert.equal(res.files.length, 1);
});

test('Phiếu cân thật (excel.parseSheet): cùng biển số cân lại sau 8 phút được cảnh báo "cân lặp quá nhanh"', () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Số phiếu', 'Ngày cân', 'Giờ cân vào', 'Biển số', 'Khối lượng hàng'],
    ['P1', '25/11/2026', '08:00:00', '43C-111.11', 28500],
    ['P2', '25/11/2026', '08:08:00', '43C-111.11', 28200],
    ['P3', '05/11/2026', '08:00:00', '43C-222.22', 28500],
    ['P4', '05/11/2026', '09:00:00', '43C-222.22', 28200],
  ]);
  const ds = HAK.Excel.parseSheet({ SheetNames: ['S'], Sheets: { S: ws } }, 'S', {});
  const a = HAK.Weigh.detectAnomalies(ds.rows);
  assert.equal(a.rapidCount, 1);
  const hit = a.list.find((x) => x.row.ticket === 'P2');
  assert.ok(hit, 'phiếu P2 phải bị đánh dấu');
  assert.match(hit.issues[0].msg, /8 phút/);
});

test('Hải quan: thẻ "Còn phải nộp" không bù trừ tờ khai nộp thừa với tờ khai còn nợ', () => {
  const CM = HAK.CustomsModel;
  const A = CM.newDecl({ no: '100000000001', taxVnd: 10000000, payments: [] });
  const B = CM.newDecl({ no: '100000000002', taxVnd: 5000000, payments: [{ receiptNo: 'G2', amount: 15000000, kind: 'tax' }] });
  const s = HAK.CustomsCommon.sums([A, B]);
  assert.equal(s.owed, 10000000);
  assert.equal(s.over, 10000000);
  const html = HAK.CustomsCommon.owedCard(s, (n) => String(n));
  assert.match(html, /text-danger">10000000 đ/);
  assert.match(html, /Nộp thừa \(chờ hoàn\): 10000000 đ/);
});

test('Phím tắt Ctrl+S / Ctrl+P / Ctrl+F: tìm theo trang đang mở (#page-<loại>), không dùng id không tồn tại', () => {
  const src = fs.readFileSync(path.join(__dirname, '../app/js/main.js'), 'utf8');
  assert.doesNotMatch(src, /'#sec-'/);
  assert.doesNotMatch(src, /sfGlobalSearch/);
  assert.match(src, /\$\('#page-' \+ cur\)/);
});
