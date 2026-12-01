'use strict';
/* Mã HS (chuẩn V3.3 mục 07, Xuất hàng): đúng 10 chữ số, giữ số 0 đầu, kiểu chuỗi; sai/thiếu bị từ chối TRƯỚC khi đụng dữ liệu. */
const test = require('node:test');
const assert = require('node:assert');
global.window = global;
const store = { 'hak.license.v1': { machine: 'm', licenses: {} } };
global.HAK = {
  Store: { get: (k, d) => (k in store ? store[k] : d), set: (k, v) => ((store[k] = v), true), flush() {} },
  Config: { data: { companies: [{ id: 'cA', name: 'A', tax: '0401447476' }] }, save: () => true },
};
const L = require('../app/js/license.js');
require('../app/js/util.js');

test('checkMaHs: 10 số hợp lệ, bỏ khoảng trắng / dấu chấm, giữ số 0 đầu', () => {
  assert.deepEqual(L.checkMaHs('4401220090'), { value: '4401220090' });
  assert.deepEqual(L.checkMaHs(' 4401.22.00.90 '), { value: '4401220090' });
  assert.deepEqual(L.checkMaHs('0123456789'), { value: '0123456789' });
  assert.deepEqual(L.checkMaHs(''), { value: '' });
  assert.deepEqual(L.checkMaHs(undefined), { value: '' });
});
test('checkMaHs: từ chối 9 / 11 số, chữ, kiểu số (mất số 0 đầu), đối tượng', () => {
  for (const bad of ['440122009', '44012200901', '44012200AB', 'B11 3', 4401220090, 123456789, {}, [], true])
    assert.ok(L.checkMaHs(bad).error, String(bad));
});
test('grantCompanyProblem: bắt buộc cho giấy phép mới', () => {
  assert.equal(L.grantCompanyProblem({ MaHS: '4401220090' }), '');
  assert.match(L.grantCompanyProblem({}), /thiếu Mã HS/);
  assert.match(L.grantCompanyProblem({ MaHS: '123' }), /10 chữ số/);
  assert.match(L.grantCompanyProblem({ MaHS: 4401220090 }), /chuỗi/);
});
test('commitGrant từ chối Mã HS thiếu/sai trước khi mở journal hay sửa dữ liệu', async () => {
  for (const MaHS of [undefined, '12345', 4401220090]) {
    const before = JSON.stringify([store['hak.license.v1'], HAK.Config.data]);
    await assert.rejects(
      L.commitGrant({
        mode: 'update',
        grant: { company: { TenCty: 'A', MST: '0401447476', MaHS }, issuedAt: 1, expiresAt: 9e9 },
        adopt: null,
        have: {},
        tax: '0401447476',
      }),
      (e) => e.code === 'LOCKED_FIELD_WRITE'
    );
    assert.equal(JSON.stringify([store['hak.license.v1'], HAK.Config.data]), before);
    assert.equal(store['hak.license.v1'].journal, undefined);
  }
});
test('licensedFields: giấy phép cũ đã lưu có Mã HS sai không bị sao chép / khóa vào công ty', () => {
  assert.equal(L.licensedFields({ TenCty: 'A', MST: '0401447476', MaHS: 'B11 3' }).maHs, undefined);
  assert.equal(L.licensedFields({ TenCty: 'A', MST: '0401447476', MaHS: 4401220090 }).maHs, undefined);
  assert.equal(L.licensedFields({ TenCty: 'A', MST: '0401447476', MaHS: '4401.22.00.90' }).maHs, '4401220090');
});
test('nhập / khôi phục cấu hình: Mã HS công ty sai bị từ chối, để trống hoặc 10 số được nhận', () => {
  const V = (maHs) => HAK.Util.validateBackupKey('hak.config.v1', { companies: [{ id: 'c1', name: 'A', maHs }] });
  assert.doesNotThrow(() => V(undefined));
  assert.doesNotThrow(() => V(''));
  assert.doesNotThrow(() => V('4401220090'));
  for (const bad of ['123', 'abcdefghij', 4401220090, '44012200901']) assert.throws(() => V(bad), /Mã HS/);
});
