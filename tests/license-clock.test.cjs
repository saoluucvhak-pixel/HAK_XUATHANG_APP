'use strict';
/* Mốc đồng hồ đã xác minh (LC-36 / TC-05 / TC-71): đồng hồ lùi không kéo dài hạn, mốc không hạ, "Cài mới" và sao lưu không đặt lại. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

function env(raw) {
  const store = { 'hak.license.v1': raw || {} };
  global.HAK = {
    Store: { get: (k, d) => (k in store ? store[k] : d), set: (k, v) => ((store[k] = v), true), flush() {} },
    Config: { data: { companies: [] } },
  };
  delete require.cache[require.resolve('../app/js/license.js')];
  return { L: require('../app/js/license.js'), store };
}
const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);

test('lần đầu ghi mốc; không bất thường', () => {
  const { L, store } = env();
  const r = L.clockCheck(T0);
  assert.equal(r.anomaly, false);
  assert.equal(r.now, T0 / 1000);
  assert.equal(store['hak.license.v1'].clockMark, T0 / 1000);
});
test('đồng hồ lùi > 5 phút: bất thường, thời gian hiệu lực giữ theo mốc, mốc không bị hạ', () => {
  const { L, store } = env({ clockMark: T0 / 1000 });
  const r = L.clockCheck(T0 - 3 * 86400000);
  assert.equal(r.anomaly, true);
  assert.equal(r.now, T0 / 1000);
  assert.equal(store['hak.license.v1'].clockMark, T0 / 1000);
});
test('lệch nhỏ trong 5 phút không bị coi là bất thường; tiến lên thì mốc tăng theo bước 1 giờ', () => {
  const { L, store } = env({ clockMark: T0 / 1000 });
  assert.equal(L.clockCheck(T0 - 200000).anomaly, false);
  L.clockCheck(T0 + 1000);
  assert.equal(store['hak.license.v1'].clockMark, T0 / 1000, 'chưa đủ 1 giờ: không ghi lại');
  L.clockCheck(T0 + 7200000);
  assert.equal(store['hak.license.v1'].clockMark, (T0 + 7200000) / 1000);
});
test('ghi mốc giữ nguyên trạng thái giấy phép khác; mốc hỏng (không phải số) được coi như chưa có', () => {
  const lic = { '0100000000': { tax: '0100000000', expiresAt: 9e9 } };
  const { L, store } = env({ licenses: lic, machine: 'm', clockMark: 'xấu' });
  assert.equal(L.clockCheck(T0).anomaly, false);
  assert.deepEqual(store['hak.license.v1'].licenses, lic);
  assert.equal(store['hak.license.v1'].machine, 'm');
});
test('mốc đồng hồ không nằm trong sao lưu (khóa giấy phép của máy đã bị loại)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../app/js/backup.js'), 'utf8');
  assert.match(src, /LICENSE_KEY = 'hak\.license\.v1'/);
  assert.match(src, /!\[LAST_KEY,[^\]]*LICENSE_KEY[^\]]*\]\.includes\(k\)/); // export
  assert.match(src, /const canUndoKey = \(k\)[\s\S]*?\[[^\]]*LICENSE_KEY[^\]]*\]\.includes\(k\)/);
  assert.match(src, /if \(canUndoKey\(k\)\) keys\[k\]/); // snapshot
  assert.match(src, /if \(!canUndoKey\(k\)/); // undo
});

test('cảnh báo theo các mốc 30, 15, 7, 3, 1 ngày và hết hạn đúng giây', () => {
  const { L } = env();
  const now = T0 / 1000;
  for (const days of [30, 15, 7, 3, 1, 0]) {
    assert.deepEqual(L.expiryNotice(now + days * 86400, now), { days, milestone: days });
  }
  assert.equal(L.expiryNotice(now + 31 * 86400, now), null);
  assert.deepEqual(L.expiryNotice(now + 1, now), { days: 1, milestone: 1 });
  assert.deepEqual(L.expiryNotice(now + 14 * 86400, now), { days: 14, milestone: 15 });
});

test('cảnh báo đúng công ty, một lần mỗi mốc, theo dõi giấy phép sau khi gia hạn', () => {
  const now = T0 / 1000;
  const taxA = '0100000001',
    taxB = '0100000002';
  const { L, store } = env({
    licenses: {
      [taxA]: { tax: taxA, name: 'Công ty A', expiresAt: now + 30 * 86400 },
      [taxB]: { tax: taxB, name: 'Công ty B', expiresAt: now + 15 * 86400 },
    },
  });
  const seen = [];
  let active = 'a';
  HAK.Auth = { company: () => active, allowedCompanies: () => ['a', 'b'] };
  HAK.Config.data.companies = [
    { id: 'a', tax: taxA },
    { id: 'b', tax: taxB },
  ];
  HAK.UI = { toast: (m) => seen.push(m) };
  L.warnExpiry(T0);
  L.warnExpiry(T0 + 86400000);
  assert.equal(seen.length, 1);
  assert.match(seen[0], /Công ty A.*30 ngày/);
  active = 'b';
  L.warnExpiry(T0 + 86400000);
  assert.equal(seen.length, 2);
  assert.match(seen[1], /Công ty B.*14 ngày/);
  store['hak.license.v1'].licenses[taxB].expiresAt = now + 40 * 86400;
  L.warnExpiry(T0 + 86400000);
  assert.equal(seen.length, 2);
  L.warnExpiry(T0 + 10 * 86400000);
  assert.match(seen[2], /Công ty B.*30 ngày/);
  L.warnExpiry(T0 + 40 * 86400000);
  assert.match(seen[3], /Công ty B.*đã hết hạn/);
});
