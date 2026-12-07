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

test('đầu ra mặc định chỉ có số lượng (không mã, không băm); --hash mới thêm băm; lỗi đọc không lộ dữ liệu', () => {
  const { execFileSync, spawnSync } = require('node:child_process');
  const os = require('node:os'),
    path = require('node:path'),
    fs2 = require('node:fs');
  const dir = fs2.mkdtempSync(path.join(os.tmpdir(), 'inv-'));
  const good = path.join(dir, 'c.json');
  fs2.writeFileSync(
    good,
    JSON.stringify({ customers: [{ id: 'k1', companyId: 'hak' }], contracts: [{ id: 'SECRET-HD-1', exporterId: 'k1' }], customs: [] })
  );
  const tool = path.join(__dirname, '../tools/ownership-inventory.cjs');
  const plain = execFileSync(process.execPath, [tool, good], { encoding: 'utf8' });
  assert.ok(!plain.includes('idsSha256') && !plain.includes('SECRET-HD-1'));
  assert.ok(execFileSync(process.execPath, [tool, good, '--hash'], { encoding: 'utf8' }).includes('idsSha256'));
  const bad = path.join(dir, 'b.json');
  fs2.writeFileSync(bad, '{"contracts": [ {"id":"SECRET-HD-2"} xx');
  const r = spawnSync(process.execPath, [tool, bad], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.ok(!(r.stdout + r.stderr).includes('SECRET-HD-2'));
  fs2.rmSync(dir, { recursive: true, force: true });
});

test('đợt cân: đếm theo cid đã ghi, thiếu cid là MISSING_CID (không đoán, không gán owner); nguồn không đổi (SHA-256 trước = sau)', () => {
  const { execFileSync } = require('node:child_process');
  const os = require('node:os'),
    path = require('node:path'),
    fs2 = require('node:fs'),
    crypto2 = require('node:crypto');
  const dir = fs2.mkdtempSync(path.join(os.tmpdir(), 'inv2-'));
  const f = path.join(dir, 'pack.json');
  fs2.writeFileSync(
    f,
    JSON.stringify({
      keys: { 'hak.catalog.v1': { customers: [], contracts: [], customs: [] } },
      batches: [{ meta: { id: 'b1', cid: 'hak' } }, { meta: { id: 'b2', cid: 'dh' } }, { meta: { id: 'b3' } }, { meta: { id: 'b4' } }],
    })
  );
  const sha = () => crypto2.createHash('sha256').update(fs2.readFileSync(f)).digest('hex');
  const before = sha();
  const tool = path.join(__dirname, '../tools/ownership-inventory.cjs');
  const out = JSON.parse(execFileSync(process.execPath, [tool, f], { encoding: 'utf8' }));
  assert.equal(out.batches['cid:hak'].count, 1);
  assert.equal(out.batches['cid:dh'].count, 1);
  assert.equal(out.batches.MISSING_CID.count, 2);
  assert.ok(!JSON.stringify(out).includes('b3'), 'không in mã bản ghi');
  assert.equal(sha(), before, 'Công cụ không được ghi/đổi tệp nguồn');
  assert.deepEqual(fs2.readdirSync(dir), ['pack.json'], 'Không tạo thêm tệp nào cạnh nguồn');
  fs2.rmSync(dir, { recursive: true, force: true });
});
