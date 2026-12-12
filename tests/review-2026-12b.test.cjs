/* Rà soát đợt 2 (12/2026): làm tròn tấn BKLS, sao lưu theo tháng, Excel hồ sơ hợp đồng, dọn Lưu trữ, Tình trạng hợp đồng. */
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const src = (f) => fs.readFileSync(path.join(__dirname, '../app/js', f), 'utf8');

test('BKLS làm tròn tấn giống PXK: 1005 kg → 1,01 tấn; không lệch 0,01 với Math.round(kg/10)/100', () => {
  const line = src('bkls.js').match(/const r2 = (\(x\) => [^;]+);/);
  assert.ok(line, 'tìm thấy r2');
  const r2 = eval(line[1]);
  assert.equal(r2(1005 / 1000), 1.01);
  let bad = 0;
  for (let kg = 10005; kg <= 60005; kg += 10) if (r2(kg / 1000) !== Math.round(kg / 10) / 100) bad++;
  assert.equal(bad, 0);
  assert.equal(r2(-1.005), -1);
  assert.equal(r2(12.344), 12.34);
});

test('Khôi phục theo tháng: số hợp đồng / tờ khai / khách hàng từ file được ép về số (không chèn HTML)', () => {
  const s = src('backup.js');
  for (const k of ['contracts', 'customs', 'customers']) {
    assert.ok(s.includes('(Number(cn.' + k + ') || 0)'), k);
    assert.ok(!s.includes('(cn.' + k + ' || 0)'), k);
  }
});

test('Excel hồ sơ hợp đồng: chỉ đổi ô đúng dạng số, giữ nguyên tên tàu / số chứng thư', () => {
  const m = src('contract-file.js').match(/!(\/\^-\?\(\\d\{1,3\}[^/]+\/)\.test\(String\(v\)\.trim\(\)\)/);
  assert.ok(m, 'có kiểm dạng số');
  const re = eval(m[1]);
  for (const v of ['1.234,5', '152', '-0,5', '1.234.567', '45,5']) assert.ok(re.test(v), v);
  for (const v of ['MV. GREEN PEGASUS V.152', '24/1234/VNC', 'USD 45,5/BDMT', 'tỷ giá 25.400']) assert.ok(!re.test(v), v);
});

test('Dọn hồ sơ cũ trong Lưu trữ chỉ xóa khi hồ sơ còn đúng như bản vừa xuất', () => {
  const s = src('archive.js');
  const del = s.slice(s.indexOf("getElementById('archPruneDel').addEventListener"));
  assert.ok(/await closeVerified\(pruneItems\)/.test(del));
  assert.ok(!/for \(const id of ids\) await delOne\(id\)/.test(del));
});

test('Tình trạng hợp đồng: thay đổi đến khi đang đọc thì đọc lại một lần sau đó', () => {
  const s = src('contract-status.js');
  assert.ok(/if \(state\.loading\) \{\s*state\.again = true;/.test(s));
  assert.ok(/if \(state\.again\) \{\s*state\.again = false;\s*return render\(\);/.test(s));
});
