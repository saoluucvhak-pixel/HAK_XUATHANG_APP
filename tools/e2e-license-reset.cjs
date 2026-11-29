// Khôi phục mật khẩu bằng giấy phép HAK trên giao diện thật: yêu cầu HAK4 → mã HAKA4 → mật khẩu mới.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { generate } = require('./recovery-keygen.cjs');
const { issue } = require('./recovery-sign.cjs');

const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const keys = generate();
const name = 'nguoidung';
const oldPassword = 'matkhau123';
const newPassword = 'matkhau-moi-456';
const submit = (page) => page.locator('#authForm button[type=submit]').click();
const state = (page) => page.evaluate(() => HAK.Store.get('hak.auth.v1'));

async function toLogin(page) {
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await page.locator('#auForgot').waitFor();
}
async function openLicense(page) {
  await page.click('#auForgot');
  await page.click('#auLicense');
  await page.locator('#auReq').waitFor();
  return (await page.locator('#auReq').textContent()).trim();
}
async function fillReset(page, code, password) {
  await page.fill('#auUser', name);
  await page.fill('#auCode', code);
  await page.fill('#auPw', password);
  await page.fill('#auPw2', password);
  await submit(page);
}
const sign = (request, extra) => issue({ privatePem: keys.privatePem, request, user: name, ...extra });
const enterApp = async (page) => {
  await page.waitForFunction(() => document.querySelector('#auCos button') || !document.querySelector('#authGate'));
  const company = page.locator('#auCos button').first();
  if (await company.isVisible()) await company.click();
  await page.locator('#authGate').waitFor({ state: 'hidden' });
};

async function main() {
  const browser = await chromium.launch(
    process.env.HAK_CHROMIUM ? { executablePath: process.env.HAK_CHROMIUM, args: ['--no-sandbox'] } : {}
  );
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.fill('#auName', 'Người dùng thử');
    await page.fill('#auUser', name);
    await page.fill('#auPw', oldPassword);
    await page.fill('#auPw2', oldPassword);
    await submit(page);
    await page.check('#auKept');
    await page.click('#auNext');
    await enterApp(page);
    const before = await state(page);

    // 1) Chưa có khóa công khai của HAK: báo rõ, không khôi phục được.
    await toLogin(page);
    await page.click('#auForgot');
    await page.click('#auLicense');
    await page.getByText('chưa có khóa công khai của HAK').waitFor();

    // 2) Có khóa: mã sai bị từ chối, mật khẩu cũ vẫn dùng được.
    await toLogin(page);
    await page.evaluate((pub) => {
      window.HAK_RECOVERY_PUB = pub;
    }, keys.pub);
    const request = await openLicense(page);
    assert.match(request, /^HAK4\.[A-Z2-9]{16}\.[A-Z2-9]{12}$/);
    await fillReset(page, 'HAKA4.AAAA', newPassword);
    await page.getByText('Mã cấp phép không đúng định dạng').waitFor();
    const forged = issue({ privatePem: generate().privatePem, request, user: name });
    await fillReset(page, forged, newPassword);
    await page.getByText('Mã cấp phép không khớp').waitFor();
    assert.equal((await state(page)).users[0].hash, before.users[0].hash, 'mật khẩu không đổi khi mã sai');

    // 3) Mã đúng: đặt mật khẩu mới, vào app, ghi nhật ký; tài khoản và mã khôi phục giữ nguyên.
    const good = sign(request);
    await fillReset(page, good, newPassword);
    await enterApp(page);
    const after = await state(page);
    assert.equal(after.users[0].id, before.users[0].id);
    assert.equal(after.users[0].username, before.users[0].username);
    assert.notEqual(after.users[0].hash, before.users[0].hash);
    assert.deepEqual(after.rec, before.rec);
    assert.equal(after.reset, undefined, 'yêu cầu đã dùng phải bị bỏ');
    const log = await page.evaluate(() => HAK.Audit.list({ entity: 'auth' }));
    assert.ok(
      log.some((r) => r.action === 'AUTH_RESET_BY_LICENSE' && r.actor === 'nguoidung'),
      'có nhật ký AUTH_RESET_BY_LICENSE'
    );

    // 4) Mật khẩu cũ không còn dùng, mật khẩu mới đăng nhập được; mã đã dùng không dùng lại được.
    await toLogin(page);
    await page.fill('#auUser', name);
    await page.fill('#auPw', oldPassword);
    await submit(page);
    await page.getByText('Sai tên đăng nhập hoặc mật khẩu').waitFor();
    await page.fill('#auPw', newPassword);
    await submit(page);
    await enterApp(page);
    await toLogin(page);
    await page.evaluate((pub) => {
      window.HAK_RECOVERY_PUB = pub;
    }, keys.pub);
    await openLicense(page);
    await fillReset(page, good, 'mat-khau-khac-789');
    await page.getByText('Mã cấp phép không khớp').waitFor();

    assert.deepEqual(errors, []);
  } finally {
    await context.close();
    await browser.close();
  }
}
main().then(
  () =>
    console.log('Khôi phục bằng giấy phép HAK đạt: mã sai bị từ chối, mã đúng đặt được mật khẩu mới, ghi nhật ký, mã cũ không dùng lại.'),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
