'use strict';
/* Ma trận nghiệm thu TC-01–TC-72 và LC-01–LC-48 (HAK_CONFORMANCE_MATRIX.json) được kiểm máy: đủ mã, trạng thái hợp lệ,
 * PASS / PARTIAL / IMPLEMENTED phải trỏ tới tệp bằng chứng CÓ THẬT, PASS không được chỉ dựa vào tài liệu; mọi trạng thái khác PASS phải có ghi chú. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const M = JSON.parse(fs.readFileSync(path.join(root, 'HAK_CONFORMANCE_MATRIX.json'), 'utf8'));
const STATUS = ['NOT_STARTED', 'NOT_RUN', 'IMPLEMENTED', 'PARTIAL', 'BLOCKED', 'FAIL', 'PASS', 'N/A', 'DEFERRED'];
const ids = (p, n) => Array.from({ length: n }, (_, i) => p + '-' + String(i + 1).padStart(2, '0'));

test('đủ và duy nhất các mã TC, LC, XH, RC từ bộ checklist', () => {
  const got = M.rows.map((r) => r.id);
  assert.equal(new Set(got).size, got.length, 'mã trùng');
  assert.deepEqual([...got].sort(), [...ids('TC', 72), ...ids('LC', 48), ...ids('XH', 15), ...ids('RC', 60)].sort());
});
test('trạng thái hợp lệ; trạng thái khác PASS có ghi chú; N/A / DEFERRED có lý do', () => {
  for (const r of M.rows) {
    assert.ok(STATUS.includes(r.status), r.id + ' trạng thái ' + r.status);
    assert.ok(r.title && r.title.length > 3, r.id + ' thiếu tên');
    if (/^(XH|RC)-/.test(r.id)) assert.ok(r.expected, r.id + ' thiếu kết quả mong đợi');
    if (r.status !== 'PASS') assert.ok(r.note && r.note.length > 5, r.id + ' (' + r.status + ') thiếu ghi chú');
  }
});
test('PASS / PARTIAL / IMPLEMENTED có bằng chứng là tệp tồn tại; PASS có ít nhất một test chạy được', () => {
  for (const r of M.rows) {
    if (['PASS', 'PARTIAL', 'IMPLEMENTED'].includes(r.status)) assert.ok(r.evidence.length > 0, r.id + ' thiếu bằng chứng');
    for (const f of r.evidence) assert.ok(fs.existsSync(path.join(root, f)), r.id + ': không có tệp ' + f);
    if (r.status === 'PASS')
      assert.ok(
        r.evidence.some((f) => /^(tests\/.+\.test\.cjs|tools\/e2e-.+\.cjs|installer\/test-setup\.ps1|tools\/accept\.cjs)$/.test(f)),
        r.id + ': PASS cần bằng chứng là test chạy được'
      );
    if (['NOT_STARTED', 'DEFERRED', 'N/A'].includes(r.status))
      assert.deepEqual(
        r.evidence.filter((f) => !fs.existsSync(path.join(root, f))),
        []
      );
  }
});
test('báo cáo đối chiếu và tiến độ nhắc tới ma trận; số liệu tóm tắt khớp', () => {
  const rep = fs.readFileSync(path.join(root, 'HAK_CONFORMANCE_MATRIX.md'), 'utf8');
  for (const r of M.rows) assert.ok(rep.includes('| ' + r.id + ' |'), r.id + ' thiếu trong HAK_CONFORMANCE_MATRIX.md');
  const count = (s) => M.rows.filter((r) => r.status === s).length;
  assert.ok(rep.includes('PASS: ' + count('PASS')), 'tóm tắt PASS không khớp (chạy node tools/gen-conformance.cjs)');
});
