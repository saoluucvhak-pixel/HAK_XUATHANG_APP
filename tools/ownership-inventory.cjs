#!/usr/bin/env node
'use strict';
/* Kiểm kê owner dữ liệu Danh mục (hak.catalog.v1) — CHỈ ĐỌC, không sửa dữ liệu.
 * Đầu vào: tệp JSON của Danh mục, hoặc gói sao lưu JSON có keys['hak.catalog.v1'].
 * Phân loại từng hợp đồng / hồ sơ hải quan theo căn cứ có trong dữ liệu:
 *   - DETERMINED: bên xuất (exporterId) trỏ tới khách hàng nội bộ có companyId xác minh được => owner ứng viên = companyId đó.
 *     (Đây chỉ là ứng viên; theo Data Ownership không được tự gán. Migration chỉ ghi owner khi chủ sở hữu xác nhận quy tắc này.)
 *   - UNKNOWN: bên xuất không phải khách hàng nội bộ có companyId, hoặc không tìm thấy.
 *   - CONFLICT: chuỗi cha–con trỏ tới owner khác nhau (ví dụ tờ khai thuộc hợp đồng của công ty A nhưng chi tiết thuộc hợp đồng của công ty B).
 * Đầu ra: số lượng và băm danh sách mã theo từng nhóm (không in nội dung nghiệp vụ). Dùng được lại nhiều lần (idempotent). */
const fs = require('node:fs');
const crypto = require('node:crypto');

function catalogOf(json) {
  if (json && json.keys && json.keys['hak.catalog.v1']) return json.keys['hak.catalog.v1'];
  if (json && Array.isArray(json.contracts)) return json;
  throw new Error('Không tìm thấy hak.catalog.v1 trong tệp.');
}
const digest = (ids) => crypto.createHash('sha256').update(ids.slice().sort().join('\n')).digest('hex');

function inventory(raw) {
  const cat = catalogOf(raw);
  const customers = new Map((cat.customers || []).map((c) => [c.id, c]));
  const ownerOfCustomer = (id) => {
    const c = customers.get(id);
    return c && c.companyId ? String(c.companyId) : null;
  };
  const out = { contracts: {}, children: {}, customs: {} };
  const ownerByContract = new Map();
  const bucket = (m, key, id) => ((m[key] = m[key] || []).push(id), m);
  const cm = {};
  for (const c of cat.contracts || []) {
    const owner = ownerOfCustomer(c.exporterId);
    ownerByContract.set(c.id, owner);
    bucket(cm, owner ? 'DETERMINED:' + owner : 'UNKNOWN', c.id);
  }
  out.contracts = cm;
  const chm = {};
  for (const c of cat.contracts || []) {
    for (const part of ['details', 'addenda']) {
      for (const d of c[part] || []) {
        const owner = ownerByContract.get(c.id);
        bucket(chm, part + ':' + (owner ? 'INHERITED:' + owner : 'UNKNOWN'), d.id || c.id + '/' + part);
      }
    }
  }
  out.children = chm;
  const km = {};
  const detailOwner = new Map();
  for (const c of cat.contracts || []) for (const d of c.details || []) detailOwner.set(d.id, ownerByContract.get(c.id));
  for (const t of cat.customs || []) {
    const a = ownerByContract.has(t.contractId) ? ownerByContract.get(t.contractId) : undefined;
    const b = detailOwner.has(t.detailId) ? detailOwner.get(t.detailId) : undefined;
    let key;
    if (a === undefined && b === undefined) key = 'UNKNOWN:orphan';
    else if (a && b && a !== b) key = 'CONFLICT';
    else if ((a || b) && (a || b)) key = 'INHERITED:' + (a || b);
    else key = 'UNKNOWN';
    bucket(km, key, t.id);
  }
  out.customs = km;
  const summary = {};
  for (const [group, m] of Object.entries(out)) {
    summary[group] = Object.fromEntries(Object.entries(m).map(([k, ids]) => [k, { count: ids.length, idsSha256: digest(ids) }]));
  }
  return summary;
}
module.exports = { inventory };
if (require.main === module) {
  const file = process.argv[2];
  if (!file) {
    console.error('Dùng: node tools/ownership-inventory.cjs <catalog.json | goi-sao-luu.json>');
    process.exit(2);
  }
  console.log(JSON.stringify(inventory(JSON.parse(fs.readFileSync(file, 'utf8'))), null, 2));
}
