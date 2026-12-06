'use strict';
/* L4: logic thuần của màn "Dữ liệu chưa xác định chủ sở hữu". */
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../app/js/ownership-ui.js');
const fs = require('node:fs');
const path = require('node:path');

const COS = [
  { id: 'c1', short: 'A' },
  { id: 'c2', short: 'B' },
];
const report = {
  enforced: true,
  batches: [
    { id: 'b1', state: 'unknown', filename: 'x.xlsx', candidates: [] },
    { id: 'b2', state: 'conflict', filename: 'y.xlsx', candidates: ['c1', 'c2'], extra: 1 },
    { id: 'b3', state: 'owned' },
    null,
    { state: 'unknown' },
  ],
  attachments: [{ id: 'a1', state: 'unknown', size: 2048, mime: 'application/pdf' }],
};

test('rowsFrom bỏ dòng lạ, chịu trường thiếu', () => {
  const r = U.rowsFrom(report);
  assert.deepEqual(
    r.map((x) => x.id),
    ['b1', 'b2', 'a1']
  );
  assert.deepEqual(r[1].candidates, ['c1', 'c2']);
  assert.equal(r[2].entity, 'attachments');
  assert.deepEqual(U.rowsFrom(null), []);
  assert.deepEqual(U.rowsFrom({ batches: 5 }), []);
});
test('filterRows theo loại và trạng thái', () => {
  const r = U.rowsFrom(report);
  assert.equal(U.filterRows(r, 'batches', 'all').length, 2);
  assert.equal(U.filterRows(r, 'all', 'conflict').length, 1);
  assert.equal(U.filterRows(r, 'attachments', 'conflict').length, 0);
  assert.equal(U.filterRows(r).length, 3);
});
test('lý do bắt buộc', () => {
  assert.equal(U.reasonOk(''), false);
  assert.equal(U.reasonOk('   ab  '), false);
  assert.equal(U.reasonOk('Hợp đồng số 12 của công ty A'), true);
});
test('buildAssign: không tự chọn công ty, kiểm hợp lệ', () => {
  const row = U.rowsFrom(report)[0];
  assert.ok(U.buildAssign(row, '', 'căn cứ đầy đủ', 'pw', COS).error);
  assert.ok(U.buildAssign(row, 'zz', 'căn cứ đầy đủ', 'pw', COS).error);
  assert.ok(U.buildAssign(row, 'c1', 'ngắn', 'pw', COS).error);
  assert.ok(U.buildAssign({ id: 'x', entity: 'khac' }, 'c1', 'căn cứ đầy đủ', 'pw', COS).error);
  assert.deepEqual(U.buildAssign(row, 'c1', '  căn cứ đầy đủ ', 'pw', COS).body, {
    action: 'assign',
    entity: 'batches',
    id: 'b1',
    company: 'c1',
    reason: 'căn cứ đầy đủ',
    password: 'pw',
  });
});
test('errorMessage ánh xạ 400/401/403', () => {
  assert.match(U.errorMessage({ status: 400 }), /không hợp lệ/);
  assert.match(U.errorMessage({ status: 401 }), /Mật khẩu/);
  assert.match(U.errorMessage({ status: 403 }), /quyền/);
  assert.match(U.errorMessage({ code: 'OPERATION_CANCELLED' }), /hủy/);
  assert.match(U.errorMessage(new Error('boom')), /boom/);
});
test('confirmText nêu dữ liệu, công ty, không hoàn tác', () => {
  const t = U.confirmText(U.rowsFrom(report)[0], COS[0]);
  assert.match(t, /x\.xlsx/);
  assert.match(t, /công ty: A/);
  assert.match(t, /KHÔNG thể tự hoàn tác/);
});
test('index.html nạp ownership-ui.js và có tab', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8');
  assert.match(html, /js\/ownership-ui\.js/);
  assert.match(html, /id="tab-ownership"/);
});
