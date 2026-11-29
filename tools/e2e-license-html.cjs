// Kiểm chứng với CHÍNH công cụ HTML "Quản trị giấy phép HAK" (không nằm trong repo): HTML cấp mã + file → app kích hoạt.
// Dùng: HAK_CAPPHEP_HTML=<đường dẫn HTML cấp phép> node tools/e2e-license-html.cjs   (không đặt biến thì bỏ qua)
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const html = process.env.HAK_CAPPHEP_HTML;
if (!html) {
  console.log('Bỏ qua: chưa đặt HAK_CAPPHEP_HTML.');
  process.exit(0);
}
const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const company = {
  TenCty: 'Công ty TNHH Đại Hiệp Thử',
  MST: '4000858740',
  DiaChi: 'Thôn Phú Quý, Đại Lộc, Đà Nẵng',
  SDT: '02353762678',
  NhaMay: 'Nhà máy Đại Hiệp',
};

async function main() {
  const browser = await chromium.launch(
    process.env.HAK_CHROMIUM ? { executablePath: process.env.HAK_CHROMIUM, args: ['--no-sandbox'] } : {}
  );
  try {
    // Công cụ cấp phép: tạo khóa chung, lấy khóa công khai.
    const issuerCtx = await browser.newContext({ acceptDownloads: true });
    const issuer = await issuerCtx.newPage();
    const issuerErrors = [];
    issuer.on('pageerror', (e) => issuerErrors.push(e.message));
    await issuer.goto(pathToFileURL(path.resolve(html)).href);
    await issuer.locator('#issuerDetails summary').click();
    await issuer.fill('#newIssuerPassword', 'mat-khau-thu-nghiem-12');
    await issuer.fill('#repeatIssuerPassword', 'mat-khau-thu-nghiem-12');
    const keyDownload = issuer.waitForEvent('download');
    await issuer.click('#initializeIssuer button[type=submit]');
    await keyDownload;
    const pub = JSON.parse(await issuer.evaluate(() => localStorage.getItem('hak-ed25519-issuer-v1'))).publicKey;

    // App: cài mới, mở màn hình kích hoạt, lấy yêu cầu HAK4.
    const appCtx = await browser.newContext();
    await appCtx.addInitScript((k) => {
      Object.defineProperty(window, 'HAK_RECOVERY_PUB', { value: k, writable: false, configurable: false });
      if (!localStorage.getItem('e2e.done'))
        Object.defineProperty(window, 'HAK_INSTALL_MODE', { value: { id: 'html-1', mode: 'new' }, writable: false, configurable: false });
    }, pub);
    const app = await appCtx.newPage();
    const appErrors = [];
    app.on('pageerror', (e) => appErrors.push(e.message));
    await app.goto(url);
    await app.locator('#liReq').waitFor();
    const wire = (await app.locator('#liReq').inputValue()).trim();

    // Công cụ cấp phép: dán yêu cầu, nhập thông tin công ty, tạo mã + file.
    await issuer.fill('#requestCode', wire);
    await issuer.locator('#requestSummary').getByText('com.hakgroup.xuathang').waitFor();
    await issuer.locator('#companyDetails').evaluate((d) => {
      d.open = true;
    });
    for (const [field, value] of Object.entries({
      TenCty: company.TenCty,
      MST: company.MST,
      DiaChi: company.DiaChi,
      SDT: company.SDT,
      NhaMay: company.NhaMay,
    }))
      await issuer.fill('#' + field, value);
    const setupDownload = issuer.waitForEvent('download');
    await issuer.click('#issueForm button[type=submit]');
    const download = await setupDownload;
    const code = await issuer.locator('#replyCode').inputValue();
    assert.match(code, /^HAKA4\./);
    const setupPath = await download.path();

    // App: nạp mã + file do HTML cấp.
    await app.fill('#liCode', code);
    await app.setInputFiles('#liSetup', setupPath);
    await app.locator('#liForm button[type=submit]').click();
    await app.locator('#auSingle').waitFor();
    const cos = await app.evaluate(() =>
      HAK.Config.data.companies.map((c) => ({ tax: c.tax, name: c.name, address: c.address, phone: c.phone, factory: c.factory }))
    );
    assert.equal(cos.length, 1);
    assert.equal(cos[0].tax, company.MST);
    assert.equal(cos[0].name, company.TenCty);
    assert.equal(cos[0].address, company.DiaChi);
    assert.equal(cos[0].phone, company.SDT);
    assert.equal(cos[0].factory, company.NhaMay);
    assert.deepEqual(issuerErrors, []);
    assert.deepEqual(appErrors, []);
  } finally {
    await browser.close();
  }
}
main().then(
  () => console.log('Đạt với công cụ HTML cấp phép thật: mã HAKA4 + file .haksetup do HTML cấp được app nhận, thông tin công ty khớp.'),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
