'use strict';
const test = require('node:test');
const assert = require('node:assert');
const L = require('../app/js/license.js');

test('bảng đối chiếu trường HTML cấp phép ↔ công ty trong app', () => {
  assert.deepStrictEqual(L.FIELD_MAP, [
    ['TenCty', 'name'],
    ['MST', 'tax'],
    ['DiaChi', 'address'],
    ['SDT', 'phone'],
    ['NhaMay', 'factory'],
    ['MaHS', 'maHs'],
  ]);
});

test('trường trùng lấy theo giấy phép; MST chuẩn hóa; trường để trống không ghi đè và không khóa', () => {
  const f = L.licensedFields({ TenCty: ' Công ty A ', MST: ' 0401 447476 ', DiaChi: '', SDT: '0905000000', NhaMay: null });
  assert.deepStrictEqual(f, { name: 'Công ty A', tax: '0401447476', phone: '0905000000' });
});

test('trường chỉ có ở HTML (địa chỉ thu mua, link Google Sheets…) không đi vào công ty trong app', () => {
  const f = L.licensedFields({ TenCty: 'A', MST: '0401447476', DiaChiThuMua: 'x', PhieuCan: 'https://docs.google.com/', XuatHang: 'y' });
  assert.deepStrictEqual(Object.keys(f).sort(), ['name', 'tax']);
});

test('Mã HS lấy theo giấy phép (bỏ dấu chấm, khoảng trắng); MST 13 số chuẩn hóa thành 10 số-3 số', () => {
  assert.strictEqual(L.licensedFields({ TenCty: 'A', MST: '0401447476', MaHS: '4401.22.00.90' }).maHs, '4401220090');
  assert.strictEqual(L.normTax('0401447476001'), '0401447476-001');
  assert.strictEqual(L.normTax(' 0401 447476 '), '0401447476');
  assert.strictEqual(L.normTax('0401447476-001'), '0401447476-001');
  assert.strictEqual(L.normTax('4000858740'), '4000858740');
});

test('chưa kích hoạt giấy phép thì không khóa trường nào', () => {
  assert.deepStrictEqual(L.lockedKeys('3300123456'), []);
});
