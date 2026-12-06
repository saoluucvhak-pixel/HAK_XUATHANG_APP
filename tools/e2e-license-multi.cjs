// Nhiều giấy phép trên một máy: thêm giấy phép công ty, phạm vi công ty, hết hạn riêng, lệch MST chỉ chặn công ty đó, di trú.
// Giấy phép HAK gắn với công ty: cài mới / cập nhật, đối chiếu mã số thuế khi mở app, hết hạn, khóa chỉnh sửa, cài lại.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { generateIssuer, issue } = require('./license-issuer-sim.cjs');

const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const issuer = generateIssuer();
const HAK_CO = {
  TenCty: 'Công ty TNHH Hoàng Anh Khôi',
  DiaChi: 'Địa chỉ mới theo giấy phép',
  MST: '0401447476',
  SDT: '0911000111',
  MaHS: '4401220090',
};
const DH_CO = {
  TenCty: 'Công ty TNHH SX-TM-DV Đại Hiệp',
  DiaChi: 'Địa chỉ Đại Hiệp mới',
  MST: '4000858740',
  SDT: '02353000000',
  NhaMay: 'Nhà máy Đại Hiệp (theo giấy phép)',
  MaHS: '4403120090',
};
const NEW_CO = {
  TenCty: 'Công ty TNHH Công Ty Mới',
  DiaChi: '9 Đường Mới, Đà Nẵng',
  MST: '3300123456',
  SDT: '0905123456',
  MaHS: '4401220090',
};

const state = (page) => page.evaluate(() => HAK.License.state());
const licOf = async (page, tax) => ((await state(page)).licenses || {})[tax];
// Chế độ cài đặt giả lập được truyền qua window.name: giữ nguyên qua lần tải lại của cùng tab (localStorage của file:// không ổn định).
// Tải lại sau khi chờ ghi nền xong: ở chế độ SQLite lệnh ghi là bất đồng bộ, tải lại ngay có thể làm mất thay đổi vừa ghi.
const reload = async (page) => {
  await page.evaluate(() => (window.HAK && HAK.Store && HAK.Store.flush ? HAK.Store.flush() : null));
  await page.reload();
};
// Mở app và chờ kho lưu trữ sẵn sàng (SQLite chuyển chế độ sau khi tải): ghi cấu hình quá sớm sẽ không vào kho thật.
const openApp = async (page, target = url) => {
  await page.goto(target);
  await page.evaluate(() => (HAK.Storage && HAK.Storage.whenReady ? HAK.Storage.whenReady() : null));
};
const setSeed = (page, seed) => page.evaluate((s) => (window.name = 'e2e-seed:' + JSON.stringify(s)), seed);

async function newContext(browser) {
  const context = await browser.newContext();
  // Khóa công khai và chế độ cài đặt đặt trước khi script của app chạy (install-mode.js / recovery-key.js sẽ không ghi đè được).
  await context.addInitScript((pub) => {
    const raw = window.name.startsWith('e2e-seed:') ? window.name.slice(9) : null;
    const def = (k, v) => {
      try {
        Object.defineProperty(window, k, { value: v, writable: false, configurable: false });
      } catch (e) {
        /* đã đặt */
      }
    };
    def('HAK_RECOVERY_PUB', pub);
    if (raw) def('HAK_INSTALL_MODE', JSON.parse(raw));
  }, issuer.pub);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { context, page, errors };
}
async function gateRequest(page) {
  await page.locator('#licGate #liReq').waitFor();
  return (await page.locator('#liReq').inputValue()).trim();
}
async function submitGrant(page, wire, company, extra) {
  const g = issue({ privateKey: issuer.privateKey, wire, company, ...extra });
  await page.fill('#liCode', g.code);
  await page.setInputFiles('#liSetup', {
    name: 'HAK-CaiDat.haksetup',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(g.setup)),
  });
  await page.locator('#liForm button[type=submit]').click();
  return g;
}
async function pickSingle(page) {
  await page.locator('#auSingle').waitFor();
  await page.click('#auSingle');
}
async function enterApp(page) {
  await page.waitForFunction(
    () => document.querySelector('#auCos button') || (!document.querySelector('#authGate') && !document.querySelector('#licGate'))
  );
  const company = page.locator('#auCos button').first();
  if (await company.isVisible()) await company.click();
  await page.locator('#authGate').waitFor({ state: 'hidden' });
}
const companiesOf = (page) =>
  page.evaluate(() =>
    HAK.Config.data.companies.map((c) => ({
      id: c.id,
      tax: c.tax,
      name: c.name,
      address: c.address,
      phone: c.phone,
      factory: c.factory,
      rep: c.rep,
      email: c.email,
    }))
  );

const BRANCH = { TenCty: 'Chi nhánh Quế Sơn', DiaChi: 'Quế Sơn, Quảng Nam', MST: '0401447476-001', SDT: '0235111222', MaHS: '4401220090' };

const cards = (page) => page.locator('#licenseCard .li-renew').count();
async function openCard(page) {
  await page.evaluate(() => {
    location.hash = '#/settings';
  });
  await page.locator('[data-bs-target="#tab-account"]').click();
  await page.locator('#liAdd').waitFor();
}
async function addLicense(page, company, extra) {
  await openCard(page);
  await page.click('#liAdd');
  const wire = await gateRequest(page);
  await submitGrant(page, wire, company, extra);
  return wire;
}
const allowed = (page) => page.evaluate(() => HAK.Auth.allowedCompanies());
const taxesOf = async (page) => (await companiesOf(page)).map((c) => c.tax);

async function main() {
  const browser = await chromium.launch(
    process.env.HAK_CHROMIUM ? { executablePath: process.env.HAK_CHROMIUM, args: ['--no-sandbox'] } : {}
  );
  try {
    // 1) Máy chính 4 công ty: kích hoạt công ty đầu, thêm lần lượt giấy phép 2, 3, rồi một công ty chưa có trong dữ liệu máy.
    {
      const { context, page, errors } = await newContext(browser);
      await openApp(page);
      await setSeed(page, { id: 'seed-m', mode: 'update' });
      await reload(page);
      await submitGrant(page, await gateRequest(page), HAK_CO);
      await pickOrEnter(page);
      assert.equal((await allowed(page)).length, 1, 'một giấy phép: một công ty');
      assert.equal((await companiesOf(page)).length, 4);

      await addLicense(page, DH_CO);
      await pickOrEnter(page);
      assert.equal((await allowed(page)).length, 2, 'thêm giấy phép thứ hai: làm được hai công ty');
      assert.equal((await companiesOf(page)).length, 4, 'thêm giấy phép không thay danh sách công ty');
      assert.deepEqual(Object.keys((await state(page)).licenses).sort(), ['0401447476', '4000858740']);

      // Cùng MST đã có giấy phép: không thêm lần hai.
      await openCard(page);
      await page.click('#liAdd');
      const w = await gateRequest(page);
      await submitGrant(page, w, DH_CO);
      await page.locator('#liErr').getByText('đã có giấy phép trên máy').waitFor();
      await submitGrant(page, w, BRANCH);
      await page.locator('#licGate').waitFor({ state: 'detached' });
      assert.equal((await allowed(page)).length, 3);
      assert.equal(await cards(page), 3, 'thẻ giấy phép liệt kê từng công ty');
      assert.match(await page.locator('#licenseCard').textContent(), /Quế Sơn[\s\S]*MST 0401447476-001/);

      // MST chưa có trong dữ liệu máy: phải xác nhận rồi mới thêm công ty mới.
      await openCard(page);
      await page.click('#liAdd');
      const w2 = await gateRequest(page);
      await submitGrant(page, w2, NEW_CO);
      await page.locator('#liErr').getByText('chưa có trong dữ liệu máy').waitFor();
      assert.equal((await companiesOf(page)).length, 4, 'chưa xác nhận thì chưa thêm');
      await page.check('#liConfirm');
      await page.locator('#liForm button[type=submit]').click();
      await page.locator('#licGate').waitFor({ state: 'detached' });
      assert.equal((await companiesOf(page)).length, 5);
      assert.equal((await allowed(page)).length, 4);
      assert.ok(
        (await page.evaluate(() => HAK.Audit.list({ entity: 'company' }))).some((r) => r.action === 'LICENSE_COMPANY_ADDED'),
        'ghi nhật ký thêm giấy phép công ty'
      );
      // Cài đặt: công ty có giấy phép không xóa được, công ty không có giấy phép bị ẩn khỏi phạm vi.
      assert.equal(await page.evaluate(() => HAK.License.canDeleteCompany(HAK.Config.data.companies[0])), false);

      // Khôi phục sao lưu / gói thiếu MST đã có giấy phép bị chặn, nêu MST thiếu.
      const guard = await page.evaluate(() => HAK.License.restoreGuard([{ tax: '0401447476' }, { tax: '4000858740' }], 'Gói'));
      assert.match(guard, /thiếu công ty đã có giấy phép trên máy/);
      assert.match(guard, /3300123456/);
      assert.match(guard, /0401447476-001/);
      assert.equal(
        await page.evaluate(
          (all) =>
            HAK.License.restoreGuard(
              all.map((tax) => ({ tax })),
              'Gói'
            ),
          await taxesOf(page)
        ),
        ''
      );
      // Khôi phục mật khẩu: giấy phép của công ty thứ hai được nhận.
      assert.equal(await page.evaluate(() => HAK.License.recoveryTaxReason({ MST: '4000858740' })), '');
      assert.match(await page.evaluate(() => HAK.License.recoveryTaxReason({ MST: '4000956057' })), /không thuộc các công ty đã kích hoạt/);

      // Mở lại: bộ chọn công ty (nút đổi công ty) chỉ hiện các công ty có giấy phép; đổi công ty được.
      await reload(page);
      await pickOrEnter(page);
      await page.click('#btnCompany');
      await page.locator('#auCos button').first().waitFor();
      assert.equal(await page.locator('#auCos button').count(), 4, 'bộ chọn công ty chỉ có các công ty có giấy phép');
      const before = await page.evaluate(() => HAK.Auth.company());
      await page.locator('#auCos button:not(.active)').first().click();
      await page.waitForFunction((was) => window.HAK && HAK.Auth && HAK.Auth.company() && HAK.Auth.company() !== was, before);
      assert.equal((await allowed(page)).length, 4);
      assert.deepEqual(errors, []);
      await context.close();
    }

    // 2) Cảnh báo hết hạn theo công ty đang làm việc; vẫn cho phép mở công ty.
    {
      const { context, page, errors } = await newContext(browser);
      await openApp(page);
      await setSeed(page, { id: 'seed-e', mode: 'update' });
      await reload(page);
      await submitGrant(page, await gateRequest(page), HAK_CO);
      await pickOrEnter(page);
      await addLicense(page, DH_CO);
      await pickOrEnter(page);
      await page.evaluate(() => {
        const s = HAK.License.state();
        s.licenses['4000858740'].expiresAt = Math.floor(Date.now() / 1000) - 3600;
        HAK.Store.set(HAK.License.KEY, s);
      });
      await reload(page);
      const expired = page.getByText('(MST 4000858740) đã hết hạn');
      await pickOrEnter(page);
      const licensed = await companiesOf(page);
      const validCompany = licensed.find((company) => company.tax === HAK_CO.MST);
      const expiredCompany = licensed.find((company) => company.tax === DH_CO.MST);
      assert.equal(await page.evaluate(() => HAK.Auth.company()), validCompany.id);
      assert.equal(await expired.count(), 0, 'công ty còn hạn không thấy cảnh báo của công ty khác');
      await page.locator('#btnCompany').click();
      await page.locator('#auCos button[data-co=' + JSON.stringify(expiredCompany.id) + ']').click();
      await expired.waitFor({ timeout: 8000 });
      assert.equal(await page.locator('#licGate').count(), 0, 'hết hạn vẫn mở được công ty');
      assert.equal(await page.getByText('(MST 0401447476) đã hết hạn').count(), 0);
      assert.equal((await allowed(page)).length, 2);
      assert.deepEqual(errors, []);
      await context.close();
    }

    // 3) Một giấy phép lệch MST: chỉ công ty đó bị chặn, còn lại vẫn mở; hết giấy phép khớp thì chặn cả máy.
    {
      const { context, page, errors } = await newContext(browser);
      await openApp(page);
      await setSeed(page, { id: 'seed-b', mode: 'update' });
      await reload(page);
      await submitGrant(page, await gateRequest(page), HAK_CO);
      await pickOrEnter(page);
      await addLicense(page, DH_CO);
      await pickOrEnter(page);
      await page.evaluate(() => {
        HAK.Config.data.companies = HAK.Config.data.companies.filter((c) => c.tax !== '4000858740');
        HAK.Config.save();
      });
      await reload(page);
      await page.getByText('Công ty bị chặn do giấy phép không khớp').waitFor({ timeout: 8000 });
      assert.equal(await page.locator('#licGate').count(), 0, 'còn giấy phép khớp: vẫn mở app');
      await pickOrEnter(page);
      assert.equal((await allowed(page)).length, 1, 'chỉ còn công ty khớp');
      assert.equal(
        await page.evaluate(() => HAK.License.state().licenses['4000858740'].name.length > 0),
        true,
        'giấy phép lệch không bị xóa'
      );
      await page.evaluate(() => {
        HAK.Config.data.companies = HAK.Config.data.companies.filter((c) => c.tax !== '0401447476');
        HAK.Config.save();
      });
      await reload(page);
      await page.locator('#licGate').waitFor();
      assert.match(
        await page.locator('#licGate .alert').textContent(),
        /KHÁC công ty cũ/,
        'không còn giấy phép khớp: chặn cả máy, nêu lý do'
      );
      assert.deepEqual(errors, []);
      await context.close();
    }

    // 4) Di trú: trạng thái một giấy phép cũ (active) mở được và chuyển sang danh sách; thêm giấy phép thứ hai sau đó.
    {
      const { context, page, errors } = await newContext(browser);
      await openApp(page);
      await setSeed(page, { id: 'seed-v', mode: 'update' });
      await reload(page);
      await submitGrant(page, await gateRequest(page), HAK_CO);
      await pickOrEnter(page);
      await page.evaluate(() => {
        const s = HAK.License.state();
        const active = s.licenses['0401447476'];
        const old = { ...s, active };
        delete old.licenses;
        HAK.Store.set(HAK.License.KEY, old);
      });
      await reload(page);
      await pickOrEnter(page);
      const st = await state(page);
      assert.equal(st.active, undefined);
      assert.deepEqual(Object.keys(st.licenses), ['0401447476'], 'di trú từ trạng thái một giấy phép');
      assert.equal((await allowed(page)).length, 1);
      await addLicense(page, DH_CO);
      await pickOrEnter(page);
      assert.equal((await allowed(page)).length, 2);
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
async function pickOrEnter(page) {
  await page.waitForFunction(
    () =>
      document.querySelector('#auSingle') ||
      document.querySelector('#auCos button') ||
      (!document.querySelector('#authGate') && !document.querySelector('#licGate'))
  );
  if (await page.locator('#auSingle').count()) await page.click('#auSingle');
  await enterApp(page);
}
main().then(
  () =>
    console.log(
      'Nhiều giấy phép đạt: thêm giấy phép, bộ chọn công ty, hết hạn riêng, lệch MST chỉ chặn công ty đó, chặn khôi phục thiếu MST, di trú.'
    ),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
