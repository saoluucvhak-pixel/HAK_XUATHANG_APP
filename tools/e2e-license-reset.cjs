// Khôi phục mật khẩu bằng giấy phép HAK trên giao diện thật: yêu cầu HAK4 → mã HAKA4 + file .haksetup → mật khẩu mới.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { generateIssuer, issue } = require('./license-issuer-sim.cjs');

const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const issuer = generateIssuer();
const company = { TenCty: 'Công ty TNHH Hoàng Anh Khôi', DiaChi: 'Đà Nẵng', MST: '0401447476', SDT: '0911749449' }; // MST có trong dữ liệu mặc định của máy
const name = 'nguoidung';
const oldPassword = 'matkhau123';
const newPassword = 'matkhau-moi-456';
const submit = (page) => page.locator('#authForm button[type=submit]').click();
const state = (page) => page.evaluate(() => HAK.Store.get('hak.auth.v1'));
const file = (setup) => ({ name: 'HAK-CaiDat.haksetup', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(setup)) });

async function toLogin(page) {
  await page.evaluate(() => sessionStorage.clear());
  // Khóa thử sai nay bền qua tải lại (chuẩn V3.3 mục 08); kịch bản mô phỏng người dùng ĐÃ chờ hết thời gian khóa trước khi thử lại.
  await page.evaluate(() => HAK.Store.set('hak.auth.lockout.v1', { fails: 0, rounds: 0, until: 0 }));
  await page.evaluate(() => (window.HAK && HAK.Store && HAK.Store.flush ? HAK.Store.flush() : null)); // chờ ghi nền (SQLite) xong
  await page.reload();
  await page.locator('#auForgot').waitFor();
}
async function openLicense(page) {
  await page.evaluate((pub) => {
    window.HAK_RECOVERY_PUB = pub;
  }, issuer.pub);
  await page.click('#auForgot');
  await page.click('#auLicense');
  await page.locator('#auReq').waitFor();
  return (await page.locator('#auReq').inputValue()).trim();
}
async function fillReset(page, code, setup, password) {
  await page.fill('#auCode', code);
  if (setup) await page.setInputFiles('#auSetup', file(setup));
  else await page.setInputFiles('#auSetup', []);
  await page.fill('#auPw', password);
  await page.fill('#auPw2', password);
  await submit(page);
}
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
    const installedKey = await page.evaluate(() => window.HAK_RECOVERY_PUB);
    assert.equal(installedKey && installedKey.crv, 'Ed25519', 'bản cài có sẵn khóa công khai của HAK');
    await page.evaluate(() => {
      window.HAK_RECOVERY_PUB = null;
    });
    await page.click('#auForgot');
    await page.click('#auLicense');
    await page.getByText('chưa có khóa công khai của HAK').waitFor();

    // 2) Có khóa: yêu cầu đúng định dạng HTML cấp phép; mã sai / thiếu file / khóa giả bị từ chối; mật khẩu cũ vẫn dùng được.
    await toLogin(page);
    let request = await openLicense(page);
    const parsed = JSON.parse(Buffer.from(request.slice(5), 'base64url').toString('utf8'));
    assert.equal(parsed.product, 'com.hakgroup.xuathang');
    assert.equal(Buffer.from(parsed.machine, 'base64url').length, 16);
    assert.equal(Buffer.from(parsed.nonce, 'base64url').length, 16);
    assert.equal(Buffer.from(parsed.key, 'base64url').length, 32);
    let good = issue({ privateKey: issuer.privateKey, wire: request, company });
    await fillReset(page, 'HAKA4.AAAA', good.setup, newPassword);
    await page.getByText('Mã cấp phép không đúng định dạng').waitFor();
    await fillReset(page, good.code, null, newPassword);
    await page.getByText('Chọn file .haksetup').waitFor();
    const fake = issue({ privateKey: generateIssuer().privateKey, wire: request, company });
    await fillReset(page, fake.code, fake.setup, newPassword);
    await page.getByText('Mã cấp phép không khớp').waitFor();
    const otherTax = issue({ privateKey: issuer.privateKey, wire: request, company: { ...company, MST: '3300123456' } });
    await fillReset(page, otherTax.code, otherTax.setup, newPassword);
    await page.getByText('không khớp dữ liệu công ty lưu trên máy').waitFor();
    // Mở lại màn hình khôi phục (như người dùng thật): bộ đếm nhập sai về 0; yêu cầu HAK4 đang chờ còn hợp lệ được GIỮ (không tự tạo yêu cầu mới).
    const oldRequest = request;
    await toLogin(page);
    request = await openLicense(page);
    assert.equal(request, oldRequest, 'mở lại màn hình phải giữ yêu cầu đang chờ còn hợp lệ');
    good = issue({ privateKey: issuer.privateKey, wire: request, company });
    await fillReset(page, good.code, null, newPassword);
    await page.getByText('Chọn file .haksetup').waitFor();
    // Giấy phép của MỘT YÊU CẦU KHÁC (cùng máy, khác nonce) vẫn bị từ chối.
    const otherWire =
      'HAK4.' + Buffer.from(JSON.stringify({ ...parsed, nonce: Buffer.alloc(16, 7).toString('base64url') })).toString('base64url');
    const stale = issue({ privateKey: issuer.privateKey, wire: otherWire, company });
    await fillReset(page, stale.code, stale.setup, newPassword);
    await page.getByText('Mã cấp phép không khớp').waitFor();
    const noCompany = issue({ privateKey: issuer.privateKey, wire: request });
    await fillReset(page, noCompany.code, noCompany.setup, newPassword);
    await page.getByText('không có thông tin công ty hợp lệ').waitFor();
    const expired = issue({
      privateKey: issuer.privateKey,
      wire: request,
      company,
      issuedAt: Math.floor(Date.now() / 1000) - 7200,
      expiresAt: Math.floor(Date.now() / 1000) - 3600,
    });
    await fillReset(page, expired.code, expired.setup, newPassword);
    await page.getByText('hết hạn').waitFor();
    assert.equal((await state(page)).users[0].hash, before.users[0].hash, 'mật khẩu không đổi khi mã sai');

    // 3) Mã và file đúng: đặt mật khẩu mới, vào app, ghi nhật ký; tài khoản và mã khôi phục giữ nguyên.
    await fillReset(page, good.code, good.setup, newPassword);
    await enterApp(page);
    const after = await state(page);
    assert.equal(after.users[0].id, before.users[0].id);
    assert.equal(after.users[0].username, before.users[0].username);
    assert.notEqual(after.users[0].hash, before.users[0].hash);
    assert.deepEqual(after.rec, before.rec);
    assert.equal(after.reset, undefined, 'yêu cầu đã dùng phải bị bỏ');
    assert.equal(
      (await page.evaluate(() => HAK.License.state())).pending,
      undefined,
      'yêu cầu đã dùng phải bị bỏ khỏi trạng thái giấy phép'
    );
    const log = await page.evaluate(() => HAK.Audit.list({ entity: 'auth' }));
    assert.ok(
      log.some((r) => r.action === 'AUTH_RESET_BY_LICENSE' && r.actor === 'nguoidung'),
      'có nhật ký AUTH_RESET_BY_LICENSE'
    );

    // 4) Mật khẩu cũ không còn dùng, mật khẩu mới đăng nhập được; cặp mã + file đã dùng không dùng lại được.
    await toLogin(page);
    await page.fill('#auUser', name);
    await page.fill('#auPw', oldPassword);
    await submit(page);
    await page.getByText('Sai tên đăng nhập hoặc mật khẩu').waitFor();
    await page.fill('#auPw', newPassword);
    await submit(page);
    await enterApp(page);
    await toLogin(page);
    await openLicense(page);
    await fillReset(page, good.code, good.setup, 'mat-khau-khac-789');
    await page.getByText('Mã cấp phép không khớp').waitFor();

    assert.deepEqual(errors, []);
  } finally {
    await context.close();
    await browser.close();
  }
}
main().then(
  () =>
    console.log(
      'Khôi phục bằng giấy phép HAK đạt: yêu cầu đúng định dạng, mã sai / thiếu file / hết hạn bị từ chối, mã đúng đặt được mật khẩu mới, ghi nhật ký, cặp đã dùng không dùng lại.'
    ),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
