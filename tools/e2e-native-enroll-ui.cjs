// Nâng cấp từ 2.27.1 qua giao diện thật: tài khoản của app (chưa có kho native) → quản trị đăng nhập lần đầu → HAKDocs tạo kho native;
// mở lại app thì phiên khởi động bị chặn dữ liệu nghiệp vụ và người khác phải đăng nhập native.
//   HAK_E2E_NATIVE_ENROLL=1 HAK_E2E_NO_RESET=1 node tools/e2e-sqlite.cjs tools/e2e-native-enroll-ui.cjs   (HAKDocs.exe thật, thư mục dữ liệu mới + tài khoản giả đã ghi)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const fx = require('./native-fixture.cjs');

const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const dataDir = process.env.HAK_DATA_DIR;
assert.ok(dataDir, 'Cần HAKDocs.exe thật (HAK_DATA_DIR).');
const store = path.join(dataDir, 'native-credentials.bin');

async function loginUi(page, username, password) {
  await page.locator('#auPw').waitFor();
  await page.fill('#auUser', username);
  await page.fill('#auPw', password);
  await page.locator('#authForm button[type=submit]').click();
}
async function pickCompanyAndWait(page) {
  await Promise.race([page.locator('#auCos button').first().waitFor(), page.locator('#btnLogout').waitFor({ timeout: 60000 })]);
  const choose = page.locator('#auCos button').first();
  if (await choose.isVisible().catch(() => false)) await choose.click();
  await page.locator('#btnLogout').waitFor({ timeout: 60000 });
  await page.evaluate(() => HAK.Storage.whenReady());
}
const info = (page) =>
  page.evaluate(() => ({
    state: HAK.NativeSession.state,
    company: HAK.NativeSession.company,
    companies: HAK.NativeSession.companies,
    role: HAK.NativeSession.account && HAK.NativeSession.account.role,
    bootstrap: HAK.Storage.bootstrapOnly,
    session: HAK.Storage.session,
  }));

async function main() {
  const browser = await chromium.launch(
    process.env.HAK_CHROMIUM ? { executablePath: process.env.HAK_CHROMIUM, args: ['--no-sandbox'] } : {}
  );
  try {
    assert.ok(!fs.existsSync(store), 'Bản cài chưa chuyển tài khoản: chưa có kho native');
    // 1. Quản trị đăng nhập lần đầu sau nâng cấp: kho native được tạo từ tài khoản hiện có, vào app bằng phiên native.
    const first = await browser.newContext();
    let page = await first.newPage();
    await page.goto(url);
    await page.evaluate(() => HAK.Storage.whenReady());
    assert.equal(
      await page.evaluate(() => HAK.Storage.bootstrapOnly),
      false,
      'Trước khi chuyển: phiên khởi động chưa bị giới hạn (hành vi cũ)'
    );
    await loginUi(page, 'qa_install', fx.PASSWORD);
    await pickCompanyAndWait(page);
    assert.ok(fs.existsSync(store), 'Đăng nhập quản trị đầu tiên phải tạo kho native');
    let st = await info(page);
    assert.equal(st.state, 'active');
    assert.equal(st.role, 'admin');
    assert.match(st.session, /^native\./);
    assert.deepEqual([...st.companies].sort(), ['dh', 'hak']);
    await first.close();

    // 2. Mở lại app: phiên khởi động chỉ đọc khóa tối thiểu; người nhập liệu đăng nhập native, vai trò không đổi.
    const second = await browser.newContext();
    page = await second.newPage();
    await page.goto(url);
    await page.evaluate(() => HAK.Storage.whenReady());
    assert.equal(await page.evaluate(() => HAK.Storage.bootstrapOnly), true, 'Sau khi chuyển: phiên khởi động bị giới hạn');
    const blocked = await page.evaluate(() =>
      HAK.Storage.call('/db/query', { table: 'archive_records' }).then(
        () => 'allowed',
        (e) => 'denied:' + e.status
      )
    );
    assert.equal(blocked, 'denied:403');
    await loginUi(page, 'qa_entry', fx.PASSWORD);
    await pickCompanyAndWait(page);
    st = await info(page);
    assert.equal(st.state, 'active');
    assert.equal(st.role, 'entry', 'Không tự nâng quyền khi chuyển');
    assert.equal(st.bootstrap, false);
    await second.close();
    console.log(
      'Chuyển tài khoản qua giao diện: tạo kho native ở lần đăng nhập quản trị đầu tiên, mở lại bị chặn dữ liệu khi chưa đăng nhập, vai trò giữ nguyên.'
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
