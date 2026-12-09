// Nghiệp vụ qua phiên native trên giao diện thật (HAKDocs.exe thật + kho DPAPI giả): ghi/đọc theo công ty, đổi công ty rồi quay lại,
// sao lưu theo phạm vi tài khoản, người chỉ xem không ghi được, đăng xuất rồi vào tài khoản khác.
//   node tools/e2e-sqlite.cjs tools/e2e-native-flows.cjs   (HAK_E2E_NO_RESET=1, HAK_DB_EXTERNAL_TOKEN, HAK_DATA_DIR)
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const fx = require('./native-fixture.cjs');

const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;

async function loginUi(page, username) {
  await page.locator('#auPw').waitFor();
  await page.fill('#auUser', username);
  await page.fill('#auPw', fx.PASSWORD);
  await page.locator('#authForm button[type=submit]').click();
  await Promise.race([page.locator('#auCos button').first().waitFor(), page.locator('#btnLogout').waitFor({ timeout: 60000 })]);
  const choose = page.locator('#auCos button').first();
  if (await choose.isVisible().catch(() => false)) await choose.click();
  await page.locator('#btnLogout').waitFor({ timeout: 60000 });
  await page.evaluate(() => HAK.Storage.whenReady());
}
async function switchCompany(page, co) {
  await page.locator('#btnCompany').click();
  await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.locator('#auCos button[data-co="' + co + '"]').click()]);
  await page.evaluate(() => HAK.Storage.whenReady());
  await page.locator('#btnLogout').waitFor({ timeout: 60000 });
}
const putIssued = (page, id, cid) =>
  page.evaluate(
    ([id, cid]) =>
      HAK.DB.put('issued', { id, cid, kind: 'e2e', no: id, period: '2026-12' }).then(
        () => 'ok',
        (e) => 'denied:' + (e.status || e.code)
      ),
    [id, cid]
  );
const issuedIds = (page) => page.evaluate(() => HAK.DB.getAll('issued').then((rows) => rows.map((r) => r.id).sort()));
const backupText = (page) => page.evaluate(async () => (await HAK.Backup.buildFull()).parts.join(''));
const company = (page) => page.evaluate(() => HAK.NativeSession.company);

async function main() {
  const browser = await chromium.launch(
    process.env.HAK_CHROMIUM ? { executablePath: process.env.HAK_CHROMIUM, args: ['--no-sandbox'] } : {}
  );
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.evaluate(() => HAK.Storage.whenReady());

    // Quản trị (hak, dh): ghi đúng công ty đang làm việc, chặn ghi sang công ty khác.
    await loginUi(page, 'qa_admin');
    assert.equal(await company(page), 'hak');
    assert.equal(await putIssued(page, 'i-hak-1', 'hak'), 'ok');
    assert.equal(await putIssued(page, 'i-dh-x', 'dh'), 'denied:403', 'Ghi sang công ty khác phải bị HAKDocs chặn');

    // Đổi sang dh bằng nút của app, ghi dữ liệu dh, rồi quay lại hak: dữ liệu mỗi công ty còn nguyên.
    await switchCompany(page, 'dh');
    assert.equal(await company(page), 'dh');
    assert.equal(await putIssued(page, 'i-dh-1', 'dh'), 'ok');
    assert.equal(await putIssued(page, 'i-hak-x', 'hak'), 'denied:403');
    await switchCompany(page, 'hak');
    assert.equal(await company(page), 'hak');
    assert.deepEqual(await issuedIds(page), ['i-dh-1', 'i-hak-1'], 'Quản trị có cả hai công ty nên đọc được cả hai');
    const adminBackup = await backupText(page);
    assert.ok(adminBackup.includes('i-hak-1') && adminBackup.includes('i-dh-1'), 'Sao lưu của quản trị gồm hai công ty được cấp');

    // Đăng xuất, vào người chỉ xem (chỉ công ty hak): chỉ thấy dữ liệu hak, sao lưu không có dh, không ghi được.
    await page.locator('#btnLogout').click();
    await loginUi(page, 'qa_viewer');
    assert.equal(await company(page), 'hak');
    assert.deepEqual(await issuedIds(page), ['i-hak-1'], 'Người chỉ xem công ty hak không thấy dữ liệu dh');
    const viewerBackup = await backupText(page);
    assert.ok(viewerBackup.includes('i-hak-1'), 'Sao lưu của người chỉ xem có dữ liệu hak');
    assert.ok(!viewerBackup.includes('i-dh-1'), 'Sao lưu của người chỉ xem không được chứa dữ liệu công ty khác');
    assert.equal(await putIssued(page, 'i-view-1', 'hak'), 'denied:403', 'Người chỉ xem không ghi được');
    assert.deepEqual(await issuedIds(page), ['i-hak-1']);
    assert.deepEqual(
      errors.filter((e) => !/403|scope|PERMISSION/i.test(e)),
      []
    );
    // Tách luồng nhập cấu hình khỏi ca đổi công ty để mỗi ca chỉ thay đổi dữ liệu của chính nó.
    const restorePage = await (await browser.newContext()).newPage();
    await restorePage.goto(url);
    await loginUi(restorePage, 'qa_admin');
    assert.equal(await restorePage.evaluate(() => HAK.GSync.canConfigure()), false, 'Quản trị phụ không có quyền Google Sheet');
    const restoration = restorePage.evaluate(async () => {
      const gsync = { hak: { url: 'https://script.google.com/', token: 'synthetic-fixture' } };
      const pack = HAK.Backup.packBuild();
      if (!pack.gsyncOmitted || pack.gsync) throw Error('Gói của quản trị phụ phải loại Google Sheet');
      const packed = await HAK.Backup.packApply({ ...pack, gsyncOmitted: false, gsync });
      await HAK.Store.flush();
      const legacy = { app: 'hak-bienban-backup', v: 1, keys: { 'hak.gsync.v2': { cos: gsync } }, archive: [] };
      const restored = await HAK.Backup.restoreFile(new File([JSON.stringify(legacy)], 'backup-qa.json'), { mode: 'merge' });
      return { packSkipped: packed.gsSkipped, restoreSkipped: restored.gsyncSkipped };
    });
    const confirm = restorePage.locator('#authStepUp');
    await confirm.locator('input').fill(fx.PASSWORD);
    await confirm.locator('button[type=submit]').click();
    assert.deepEqual(await restoration, { packSkipped: true, restoreSkipped: 1 });
    console.log('Quản trị phụ khôi phục và nhập gói, nhận thông báo bỏ qua Google Sheet.');
    console.log(
      'Nghiệp vụ qua phiên native: ghi theo công ty, đổi công ty rồi quay lại, sao lưu theo phạm vi, người chỉ xem không ghi được đều đạt.'
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
