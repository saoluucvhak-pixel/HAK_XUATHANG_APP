'use strict';
// Sinh HAK_CONFORMANCE_MATRIX.md từ HAK_CONFORMANCE_MATRIX.json (nguồn sự thật duy nhất). Chạy: node tools/gen-conformance.cjs
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const M = JSON.parse(fs.readFileSync(path.join(root, 'HAK_CONFORMANCE_MATRIX.json'), 'utf8'));
const order = ['PASS', 'PARTIAL', 'IMPLEMENTED', 'DEFERRED', 'NOT_STARTED', 'NOT_RUN', 'BLOCKED', 'FAIL', 'N/A'];
const count = (rows, s) => rows.filter((r) => r.status === s).length;
const sum = (rows) =>
  order
    .filter((s) => count(rows, s))
    .map((s) => s + ': ' + count(rows, s))
    .join(' · ');
const tc = M.rows.filter((r) => r.id.startsWith('TC-')),
  lc = M.rows.filter((r) => r.id.startsWith('LC-')),
  xh = M.rows.filter((r) => r.id.startsWith('XH-')),
  rc = M.rows.filter((r) => r.id.startsWith('RC-'));
const esc = (s) => String(s).replace(/\|/g, '\\|');
const table = (rows) =>
  '| Mã | Kiểm thử | Trạng thái | Bằng chứng | Ghi chú |\n|---|---|---|---|---|\n' +
  rows
    .map(
      (r) =>
        '| ' +
        r.id +
        ' | ' +
        esc(r.title + (r.expected ? ' — Kết quả mong đợi: ' + r.expected : '')) +
        ' | ' +
        r.status +
        ' | ' +
        (r.evidence.map((e) => '`' + e + '`').join(', ') || '—') +
        ' | ' +
        esc(r.note || '') +
        ' |'
    )
    .join('\n');
const out =
  '# HAK_CONFORMANCE_MATRIX — ma trận nghiệm thu từng mã\n\n' +
  'Sinh tự động từ `HAK_CONFORMANCE_MATRIX.json` bằng `node tools/gen-conformance.cjs`; `tests/conformance-matrix.test.cjs` kiểm: đủ mã, PASS phải trỏ tới test có thật. **Tổng thể: PARTIAL, chưa phải release-ready toàn chuẩn.** PASS ở đây là "đã chạy test tự động, có bằng chứng trong repo" (khóa thử, Chromium/Linux; bộ cài trên runner Windows), không phải chứng nhận.\n\n' +
  '## Tóm tắt\n\n- TC-01–TC-72 — ' +
  sum(tc) +
  '\n- LC-01–LC-48 — ' +
  sum(lc) +
  '\n- XH-01–XH-15 — ' +
  sum(xh) +
  '\n- RC-01–RC-60 (draft) — ' +
  sum(rc) +
  '\n- Tất cả — ' +
  sum(M.rows) +
  '\n\nTrạng thái: PASS: ' +
  count(M.rows, 'PASS') +
  ' · PARTIAL: ' +
  count(M.rows, 'PARTIAL') +
  ' (tổng cộng ' +
  M.rows.length +
  ' mã)\n\n' +
  '**DEFERRED** = ngoại lệ đã được chủ dự án phê duyệt (B1: một kho) hoặc P2 chưa được duyệt. **NOT_STARTED** = chưa làm, kể cả phạm vi License Center (công cụ cấp phép đầy đủ) chưa được giao.\n\n' +
  '## TC-01–TC-72 (ứng dụng)\n\n' +
  table(tc) +
  '\n\n## LC-01–LC-48 (cấp phép; phía app và phần công cụ HTML có trong repo)\n\n' +
  table(lc) +
  '\n\n## XH-01–XH-15 (nghiệp vụ Xuất hàng)\n\n' +
  table(xh) +
  '\n\n## RC-01–RC-60 (nghiệm thu recovery draft)\n\n' +
  table(rc) +
  '\n';
fs.writeFileSync(path.join(root, 'HAK_CONFORMANCE_MATRIX.md'), out);
console.log('Đã ghi HAK_CONFORMANCE_MATRIX.md —', sum(M.rows));
