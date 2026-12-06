'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { inventory } = require('../tools/ownership-inventory.cjs');

const cat = {
  customers: [
    { id: 'kh1', name: 'Công ty A', companyId: 'A', kind: 'noibo' },
    { id: 'kh2', name: 'Công ty B', companyId: 'B', kind: 'noibo' },
    { id: 'kh3', name: 'Đối tác ngoài', kind: 'ngoai' },
  ],
  contracts: [
    { id: 'c1', exporterId: 'kh1', details: [{ id: 'd1' }], addenda: [{ id: 'a1' }] },
    { id: 'c2', exporterId: 'kh2', details: [{ id: 'd2' }] },
    { id: 'c3', exporterId: 'kh3', details: [{ id: 'd3' }] },
    { id: 'c4', exporterId: 'khKhongCo' },
  ],
  customs: [
    { id: 't1', contractId: 'c1', detailId: 'd1' },
    { id: 't2', contractId: 'c1', detailId: 'd2' },
    { id: 't3', contractId: 'c3', detailId: 'd3' },
    { id: 't4', contractId: 'xx', detailId: 'yy' },
  ],
};
const count = (g, k) => (g[k] ? g[k].count : 0);

test('hợp đồng: ứng viên owner chỉ khi bên xuất là khách hàng nội bộ có companyId; còn lại UNKNOWN (không đoán theo đối tác)', () => {
  const r = inventory(cat);
  assert.equal(count(r.contracts, 'DETERMINED:A'), 1);
  assert.equal(count(r.contracts, 'DETERMINED:B'), 1);
  assert.equal(count(r.contracts, 'UNKNOWN'), 2); // đối tác ngoài và bên xuất không tồn tại
});
test('chi tiết, phụ lục kế thừa theo hợp đồng cha', () => {
  const r = inventory(cat);
  assert.equal(count(r.children, 'details:INHERITED:A'), 1);
  assert.equal(count(r.children, 'addenda:INHERITED:A'), 1);
  assert.equal(count(r.children, 'details:UNKNOWN'), 1);
});
test('tờ khai: kế thừa, xung đột khi cha–con khác owner, mồ côi là UNKNOWN', () => {
  const r = inventory(cat);
  assert.equal(count(r.customs, 'INHERITED:A'), 1); // t1
  assert.equal(count(r.customs, 'CONFLICT'), 1); // t2: hợp đồng c1 (A) nhưng chi tiết d2 thuộc B
  assert.equal(count(r.customs, 'UNKNOWN'), 1); // t3: hợp đồng c3 owner chưa xác định
  assert.equal(count(r.customs, 'UNKNOWN:orphan'), 1);
});
test('chạy lại cho kết quả giống hệt (idempotent) và nhận gói sao lưu JSON', () => {
  assert.deepEqual(inventory(cat), inventory({ keys: { 'hak.catalog.v1': cat } }));
});
