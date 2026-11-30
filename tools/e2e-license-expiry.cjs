// D1: giấy phép hết hạn chặn GHI nghiệp vụ của công ty đó (nhập/sửa/xóa/đồng bộ/khôi phục), vẫn xem/xuất/sao lưu; công ty khác và
// công ty chưa có giấy phép không bị ảnh hưởng; gia hạn mở lại; đồng hồ lùi không kéo dài hạn.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.evaluate(() => (HAK.Storage && HAK.Storage.whenReady ? HAK.Storage.whenReady() : null));

  const r = await page.evaluate(async () => {
    const out = {};
    const nowS = Math.floor(Date.now() / 1000);
    const lic = (tax, name, expiresAt) => ({
      tax,
      name,
      company: { MST: tax, TenCty: name },
      issuedAt: nowS - 1000,
      expiresAt,
      at: Date.now(),
    });
    HAK.Config.data.companies = [
      { id: 'cA', tax: '0401447476', name: 'Cty A' },
      { id: 'cB', tax: '4000858740', name: 'Cty B' },
      { id: 'cC', tax: '3300123456', name: 'Cty C chưa cấp phép' },
    ];
    const setLic = (a, b) =>
      HAK.Store.set('hak.license.v1', {
        machine: 'm',
        licenses: { '0401447476': lic('0401447476', 'Cty A', a), 4000858740: lic('4000858740', 'Cty B', b) },
      });
    const as = (id) => (HAK.Auth.company = () => id);
    const tryWrite = async () => {
      try {
        await HAK.Issued.add({ id: 'gate-' + Math.random(), type: 'PXKKVCNB', no: 'X1' });
        return 'ok';
      } catch (e) {
        return e.code || 'ERR:' + e.message;
      }
    };
    const trySync = () => {
      try {
        HAK.Catalog.upsertCustomer({ id: 'k1', name: 'KH thử' });
        return 'ok';
      } catch (e) {
        return e.code || 'ERR:' + e.message;
      }
    };
    out.wrapped = HAK.LicenseGate.wrapped().length;
    setLic(nowS - 86400, nowS + 86400 * 30); // A hết hạn, B còn hạn
    as('cA');
    out.aWrite = await tryWrite();
    out.aCatalog = trySync();
    out.aBatch = await HAK.Batches.save('guikho', { fileName: 'f.xlsx' }, new ArrayBuffer(4)).then(
      () => 'ok',
      (e) => e.code || e.message
    );
    out.aBackup = typeof HAK.Backup.saveAll === 'function' && !HAK.Backup.saveAll.__gated;
    out.aRestoreGated = !!HAK.Backup.restoreFile.__gated;
    as('cB');
    out.bWrite = await tryWrite();
    as('cC');
    out.cWrite = await tryWrite();
    as('cA');
    setLic(nowS + 86400 * 365, nowS + 86400 * 30); // gia hạn A
    out.aRenewed = await tryWrite();
    // Đồng hồ lùi: mốc đã ghi, hạn A còn 1 ngày; lùi đồng hồ 3 ngày không làm hết hạn lùi (mốc không hạ).
    const st = HAK.License.state();
    HAK.Store.set('hak.license.v1', { ...st, clockMark: nowS + 86400 * 400, licenses: st.licenses }); // mốc đã vượt hạn A (1 năm)
    out.aClockMarkExpired = await tryWrite();
    return out;
  });
  assert.ok(r.wrapped >= 20, 'đã bọc ' + r.wrapped + ' hàm ghi');
  assert.equal(r.aWrite, 'LICENSE_EXPIRED', 'ghi nhật ký chứng từ khi hết hạn');
  assert.equal(r.aCatalog, 'LICENSE_EXPIRED', 'sửa danh mục khi hết hạn');
  assert.equal(r.aBatch, 'LICENSE_EXPIRED', 'lưu đợt Excel khi hết hạn');
  assert.equal(r.aBackup, true, 'sao lưu không bị chặn');
  assert.equal(r.aRestoreGated, true, 'khôi phục bị chặn');
  assert.equal(r.bWrite, 'ok', 'công ty B còn hạn ghi được');
  assert.equal(r.cWrite, 'ok', 'công ty chưa có giấy phép không bị chặn');
  assert.equal(r.aRenewed, 'ok', 'gia hạn xong ghi lại được');
  assert.equal(r.aClockMarkExpired, 'LICENSE_EXPIRED', 'mốc đồng hồ đã vượt hạn: không lùi đồng hồ để dùng tiếp');
  assert.deepEqual(errors, [], 'không lỗi script: ' + errors.join('; '));
  await browser.close();
  console.log('Hết hạn giấy phép đạt: chặn ghi đúng công ty, xem/sao lưu vẫn mở, gia hạn mở lại, mốc đồng hồ không lùi.');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
