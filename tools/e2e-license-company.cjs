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

async function main() {
  const browser = await chromium.launch(
    process.env.HAK_CHROMIUM ? { executablePath: process.env.HAK_CHROMIUM, args: ['--no-sandbox'] } : {}
  );
  try {
    // 1) CÀI MỚI: công ty trong app = công ty trong giấy phép; khóa chỉnh sửa; mở lại không hỏi lại; sửa tay bị đưa về giấy phép.
    {
      const { context, page, errors } = await newContext(browser);
      await openApp(page);
      await setSeed(page, { id: 'seed-1', mode: 'new' });
      await reload(page);
      const wire = await gateRequest(page);
      assert.equal(JSON.parse(Buffer.from(wire.slice(5), 'base64url').toString()).product, 'com.hakgroup.xuathang');
      // Màn hình giấy phép: hộp thoại có tên, con trỏ ở ô mã, có nút sao chép mã yêu cầu.
      assert.equal(await page.locator('#licGate [role=dialog]').count(), 1);
      assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'liCode');
      await page.click('#liCopy');
      await page.waitForFunction(() => document.getElementById('liCopyMsg').textContent.length > 0); // sao chép có phản hồi
      await page.fill('#liCode', 'HAKA4.AAAA');
      await page.locator('#liForm button[type=submit]').click();
      await page.getByText('Chọn file .haksetup').waitFor();
      await submitGrant(page, wire, { TenCty: 'Thiếu MST', MST: '' });
      await page.getByText('không có thông tin công ty hợp lệ').waitFor();
      // Mã HS (Xuất hàng): thiếu hoặc không đúng 10 chữ số thì từ chối, không đổi dữ liệu (yêu cầu chờ giữ nguyên để thử lại).
      await submitGrant(page, wire, { ...NEW_CO, MaHS: undefined });
      await page.getByText('Giấy phép thiếu Mã HS').waitFor();
      await submitGrant(page, wire, { ...NEW_CO, MaHS: '44012' });
      await page.getByText('Mã HS phải gồm đúng 10 chữ số').waitFor();
      assert.equal(await page.evaluate(() => (HAK.License.state().journal ? 'journal' : 'sạch')), 'sạch');
      await submitGrant(page, wire, NEW_CO);
      await pickSingle(page);
      await enterApp(page);
      const cos = await companiesOf(page);
      assert.equal(cos.length, 1, 'cài mới: chỉ còn công ty của giấy phép');
      assert.equal(cos[0].tax, NEW_CO.MST);
      assert.equal(cos[0].name, NEW_CO.TenCty);
      assert.equal(cos[0].address, NEW_CO.DiaChi);
      assert.equal(cos[0].phone, NEW_CO.SDT);
      const st = await state(page);
      assert.equal(st.licenses[NEW_CO.MST].tax, NEW_CO.MST);
      assert.equal(st.pending, undefined, 'yêu cầu đã dùng bị bỏ');
      // Khóa: không thêm / xóa công ty, sửa tên-MST-địa chỉ-SĐT bị đưa về giấy phép.
      const guard = await page.evaluate(() => {
        const c = HAK.Config.data.companies[0];
        const values = {
          name: 'Tên sửa tay',
          tax: '0000000000',
          address: 'x',
          phone: '1',
          rep: 'Người mới',
          factory: 'Nhà máy sửa tay',
          email: 'a@b.vn',
        };
        return {
          addErrors: HAK.License.guardCompanyEdit({ isNew: true }),
          editErrors: HAK.License.guardCompanyEdit({ isNew: false, company: c, values }),
          values,
          canDelete: HAK.License.canDeleteCompany(c),
          locked: HAK.License.lockedKeys(c.tax),
        };
      });
      assert.equal(guard.addErrors.length, 1);
      assert.deepEqual(guard.editErrors, []);
      assert.equal(guard.values.name, NEW_CO.TenCty);
      assert.equal(guard.values.tax, NEW_CO.MST);
      assert.equal(guard.values.rep, 'Người mới', 'trường ngoài giấy phép vẫn sửa được');
      assert.equal(guard.values.email, 'a@b.vn', 'trường ngoài giấy phép vẫn sửa được');
      assert.equal(guard.values.factory, 'Nhà máy sửa tay', 'HTML để trống nhà máy → không khóa, sửa tay được');
      assert.deepEqual(
        guard.locked.sort(),
        ['address', 'maHs', 'name', 'phone', 'tax'],
        'chỉ khóa các trường trùng và có giá trị trong giấy phép'
      );
      assert.equal(guard.canDelete, false);
      await page.evaluate(() => {
        location.hash = '#/xuatkhau';
      });
      assert.equal(
        await page.locator('#f-xuatkhau-bklsMaHs').inputValue(),
        '4401220090',
        'giấy phép không có Mã HS → mặc định cố định của app'
      );
      await page.evaluate(() => {
        HAK.Config.data.companies[0].name = 'Tên sửa tay';
        HAK.Config.data.companies[0].address = 'Địa chỉ sửa tay';
        HAK.Config.save();
      });
      await reload(page); // cùng bộ cài (cùng seed) → không hỏi lại giấy phép
      await pickOrEnter(page);
      assert.equal(await page.locator('#licGate').count(), 0);
      const again = await companiesOf(page);
      assert.equal(again[0].name, NEW_CO.TenCty, 'sửa tay được đưa về theo giấy phép');
      assert.equal(again[0].address, NEW_CO.DiaChi);
      await page.getByText('Thông tin công ty đã đổi theo giấy phép HAK').waitFor({ timeout: 8000 });
      assert.ok(
        (await page.evaluate(() => HAK.Audit.list({ entity: 'company' }))).some((r) => r.action === 'LICENSE_COMPANY_RESTORED'),
        'ghi nhật ký đưa về giấy phép'
      );

      // 2) Hết hạn: chỉ cảnh báo, vẫn mở được.
      await page.evaluate(() => {
        const s = HAK.License.state();
        Object.values(s.licenses)[0].expiresAt = Math.floor(Date.now() / 1000) - 3600;
        HAK.Store.set(HAK.License.KEY, s);
      });
      await reload(page);
      await pickOrEnter(page);
      await page.getByText('đã hết hạn từ').waitFor({ timeout: 8000 });
      assert.equal(await page.locator('#licGate').count(), 0, 'hết hạn không khóa app');

      // 3) LỆCH MST khi mở app (dữ liệu bị đổi sang công ty khác): chặn, nêu lý do, không sửa dữ liệu; nạp giấy phép đúng thì mở lại.
      await page.evaluate(() => {
        const c = HAK.Store.get('hak.config.v1');
        c.companies = c.companies.map((x) => ({ ...x, tax: '3300999999' }));
        HAK.Store.set('hak.config.v1', c);
      });
      await reload(page);
      const wire2 = await gateRequest(page);
      await page.getByText('không khớp dữ liệu công ty lưu trên máy').waitFor();
      assert.equal(
        await page.evaluate(() => HAK.Store.get('hak.config.v1').companies[0].tax),
        '3300999999',
        'dữ liệu máy không bị sửa khi chặn'
      );
      await submitGrant(page, wire2, NEW_CO); // giấy phép vẫn là MST cũ → vẫn lệch
      await page.locator('#liErr').getByText('không khớp dữ liệu công ty lưu trên máy').waitFor();
      await submitGrant(page, wire2, { ...NEW_CO, MST: '3300999999', TenCty: 'Công ty Khác' });
      await pickOrEnter(page);
      assert.equal((await licOf(page, '3300999999')).tax, '3300999999');
      assert.deepEqual(errors, []);
      await context.close();
    }

    // 4) CÀI LẠI "cài mới" trên máy đã kích hoạt: bỏ giấy phép cũ, nạp giấy phép mới; máy có dữ liệu công ty khác phải tích xác nhận.
    {
      const { context, page, errors } = await newContext(browser);
      await openApp(page);
      await setSeed(page, { id: 'seed-a', mode: 'new' });
      await reload(page);
      let wire = await gateRequest(page);
      await submitGrant(page, wire, DH_CO);
      await pickSingle(page);
      await enterApp(page);
      assert.equal((await licOf(page, DH_CO.MST)).tax, DH_CO.MST);
      await page.evaluate(() => HAK.Config.save()); // máy đã có cấu hình lưu
      await setSeed(page, { id: 'seed-b', mode: 'new' });
      await reload(page);
      wire = await gateRequest(page);
      assert.equal(await licOf(page, NEW_CO.MST), undefined, 'cài mới: giấy phép cũ bị bỏ');
      await submitGrant(page, wire, NEW_CO);
      const warn = page.locator('#liErr');
      await warn.getByText('CẢNH BÁO: mã số thuế trong giấy phép (' + NEW_CO.MST).waitFor();
      assert.match(await warn.textContent(), new RegExp(DH_CO.MST), 'cảnh báo nêu MST công ty cũ trong dữ liệu');
      assert.match(await warn.textContent(), /Công ty TNHH Công Ty Mới/, 'cảnh báo nêu tên công ty trong giấy phép');
      assert.match(await page.locator('#liConfirmText').textContent(), /KHÁC công ty cũ trong dữ liệu/);
      assert.match(
        await warn.textContent(),
        /Dữ liệu hiện tại thuộc công ty cũ; cài mới cho công ty trong giấy phép sẽ tách dữ liệu cũ \(không xóa/
      );
      await page.check('#liConfirm');
      await page.locator('#liForm button[type=submit]').click();
      await pickOrEnter(page);
      assert.equal((await companiesOf(page))[0].tax, NEW_CO.MST);
      // Không xóa: cấu hình công ty cũ còn một bản sao; việc thay công ty được ghi nhật ký.
      const prev = await page.evaluate(() => HAK.Store.get('hak.config.v1.prev'));
      assert.ok(prev && prev.companies.some((c) => c.tax === '4000858740'), 'giữ bản sao danh sách công ty cũ');
      const replaced = await page.evaluate(() => HAK.Audit.list({ entity: 'company' }));
      assert.ok(
        replaced.some((r) => r.action === 'LICENSE_COMPANY_REPLACED'),
        'ghi nhật ký thay công ty'
      );
      assert.deepEqual(errors, []);
      await context.close();
    }

    // 5) CẬP NHẬT trên máy có sẵn 4 công ty mặc định: MST không có trong dữ liệu → chặn; có → kích hoạt, chỉ làm công ty đó.
    {
      const { context, page, errors } = await newContext(browser);
      await openApp(page);
      await setSeed(page, { id: 'seed-u', mode: 'update' });
      await reload(page);
      const wire = await gateRequest(page);
      await submitGrant(page, wire, NEW_CO);
      await page.locator('#liErr').getByText('không khớp dữ liệu công ty lưu trên máy').waitFor();
      assert.equal(await page.locator('#licGate').count(), 1, 'vẫn bị chặn');
      const msg = await page.locator('#liErr').textContent();
      assert.match(msg, /CẢNH BÁO/);
      assert.match(msg, new RegExp(NEW_CO.MST + ' — ' + NEW_CO.TenCty), 'cảnh báo nêu MST và tên của giấy phép');
      assert.match(msg, /0401447476/, 'cảnh báo nêu các công ty cũ (MST) đang có trong dữ liệu máy');
      await submitGrant(page, wire, DH_CO);
      await pickOrEnter(page);
      const cos = await companiesOf(page);
      assert.equal(cos.length, 4, 'cập nhật: giữ nguyên các công ty khác trong dữ liệu');
      const dh = cos.find((c) => c.tax === DH_CO.MST);
      assert.equal(dh.address, DH_CO.DiaChi);
      assert.equal(dh.phone, DH_CO.SDT);
      assert.deepEqual(await page.evaluate(() => HAK.Auth.allowedCompanies()), [dh.id], 'chỉ làm công ty của giấy phép');
      assert.equal(dh.factory, DH_CO.NhaMay, 'nhà máy có trong giấy phép → lấy theo giấy phép');
      assert.equal(
        await page.evaluate(() => HAK.Config.data.companies.find((c) => c.tax === '4000858740').maHs),
        DH_CO.MaHS,
        'Mã HS lấy theo giấy phép'
      );
      await page.evaluate(() => {
        location.hash = '#/xuatkhau';
      });
      assert.equal(
        await page.locator('#f-xuatkhau-bklsMaHs').inputValue(),
        DH_CO.MaHS,
        'BKLS xuất khẩu: Mã HS mặc định = Mã HS của công ty theo giấy phép'
      );
      // Form công ty trong Cài đặt: ô trùng với HTML cấp phép khóa (chỉ đọc), ô còn lại sửa tay và lưu tay được.
      await page.evaluate(() => {
        location.hash = '#/settings';
      });
      assert.match(
        await page.locator('#companyList tr', { hasText: 'Đại Hiệp' }).textContent(),
        /🔒/,
        'công ty có giấy phép có biểu tượng khóa'
      );
      await page.locator('#companyList tr', { hasText: 'Đại Hiệp' }).locator('[data-co-edit]').click();
      for (const k of ['name', 'tax', 'address', 'phone', 'factory', 'maHs'])
        assert.equal(await page.locator('#sf-' + k).getAttribute('readonly'), '', 'ô ' + k + ' phải khóa theo giấy phép');
      for (const k of ['short', 'rep', 'position', 'email', 'cua'])
        assert.equal(await page.locator('#sf-' + k).getAttribute('readonly'), null, 'ô ' + k + ' sửa tay được');
      assert.equal(await page.locator('#sf-address').inputValue(), DH_CO.DiaChi);
      await page.fill('#sf-rep', 'Người đại diện nhập tay');
      await page.fill('#sf-email', 'nhaptay@example.vn');
      await page.click('#setModalSave');
      await page.locator('#setModal').waitFor({ state: 'hidden' });
      const edited = (await companiesOf(page)).find((c) => c.tax === DH_CO.MST);
      assert.equal(edited.rep, 'Người đại diện nhập tay');
      assert.equal(edited.email, 'nhaptay@example.vn');
      assert.equal(edited.address, DH_CO.DiaChi, 'ô khóa vẫn theo giấy phép');
      await reload(page); // mở lại: phần sửa tay còn, phần theo giấy phép vẫn đúng
      await pickOrEnter(page);
      const reopened = (await companiesOf(page)).find((c) => c.tax === DH_CO.MST);
      assert.equal(reopened.rep, 'Người đại diện nhập tay');
      assert.equal(reopened.address, DH_CO.DiaChi);
      // Nạp giấy phép mới cho cùng công ty (đổi thông tin) ở tab Tài khoản.
      await page.evaluate(() => {
        location.hash = '#/settings';
      });
      await page.locator('[data-bs-target="#tab-account"]').click();
      await page.locator('.li-renew').first().click();
      const wire2 = await gateRequest(page);
      await submitGrant(page, wire2, { ...DH_CO, MST: '3300123456' });
      await page.getByText('khác công ty cần nạp lại').waitFor();
      await submitGrant(page, wire2, { ...DH_CO, DiaChi: 'Địa chỉ cập nhật lần 2' });
      // Chênh lệch trường khóa được hiển thị TRƯỚC khi ghi: chưa tích xác nhận thì dữ liệu chưa đổi.
      await page.getByText('sẽ đổi thông tin công ty').first().waitFor();
      await page.getByText('Địa chỉ cập nhật lần 2').first().waitFor();
      assert.notEqual((await companiesOf(page)).find((c) => c.tax === DH_CO.MST).address, 'Địa chỉ cập nhật lần 2');
      await page.check('#liConfirm');
      await page.locator('#liForm button[type=submit]').click();
      await page.locator('#licGate').waitFor({ state: 'detached' });
      assert.equal((await companiesOf(page)).find((c) => c.tax === DH_CO.MST).address, 'Địa chỉ cập nhật lần 2');
      await page.getByText('Thông tin công ty đã đổi theo giấy phép HAK').waitFor({ timeout: 8000 });
      const logRows = await page.evaluate(() => HAK.Audit.list({ entity: 'company' }));
      assert.ok(
        logRows.some((r) => r.action === 'LICENSE_COMPANY_UPDATED' && /Địa chỉ/.test(r.after)),
        'ghi nhật ký thay đổi cùng MST'
      );
      assert.match(await page.locator('#licenseCard').textContent(), /Lần cập nhật theo giấy phép gần nhất[\s\S]*Địa chỉ/);
      assert.deepEqual(errors, []);
      await context.close();
    }

    // 7) MST 13 số liền trong giấy phép khớp chi nhánh có MST dạng 10 số-3 số trong dữ liệu máy (chuẩn hóa).
    {
      const { context, page, errors } = await newContext(browser);
      await openApp(page);
      await setSeed(page, { id: 'seed-13', mode: 'update' });
      await reload(page);
      const wire = await gateRequest(page);
      await submitGrant(page, wire, {
        TenCty: 'Chi Nhánh Công ty TNHH Hoàng Anh Khôi',
        MST: '0401447476001',
        DiaChi: 'Đông Phú, Quế Sơn',
        SDT: '0911749449',
        MaHS: '4401220090',
      });
      await pickOrEnter(page);
      assert.equal((await licOf(page, '0401447476-001')).tax, '0401447476-001');
      assert.deepEqual(await page.evaluate(() => HAK.Auth.allowedCompanies()), ['cn']);
      assert.deepEqual(errors, []);
      await context.close();
    }

    // 8) Dữ liệu cũ CHƯA có mã số thuế: không nhận âm thầm. Một công ty chưa có MST → hỏi xác nhận rồi mới gán; nhiều công ty không rõ → chặn.
    {
      const { context, page, errors } = await newContext(browser);
      await openApp(page);
      await page.evaluate(() => {
        HAK.Config.data.companies = [
          { id: 'x1', kind: 'Công ty', name: 'Công ty Chưa Có MST', short: 'CCM', tax: '', address: 'Cũ', rep: 'Người cũ' },
        ];
        HAK.Config.save();
      });
      await setSeed(page, { id: 'seed-nomst', mode: 'update' });
      await reload(page);
      let wire = await gateRequest(page);
      await submitGrant(page, wire, NEW_CO);
      const msg = page.locator('#liErr');
      await msg.getByText('Dữ liệu cũ chưa có mã số thuế').waitFor();
      assert.match(await msg.textContent(), new RegExp(NEW_CO.MST));
      assert.match(await msg.textContent(), /Công ty Chưa Có MST|CCM/);
      assert.equal(Object.keys((await state(page)).licenses || {}).length, 0, 'chưa xác nhận thì chưa kích hoạt');
      await page.check('#liConfirm');
      await page.locator('#liForm button[type=submit]').click();
      await pickOrEnter(page);
      const cos = await companiesOf(page);
      assert.equal(cos.length, 1);
      assert.equal(cos[0].tax, NEW_CO.MST, 'công ty chưa có MST được gán MST theo giấy phép sau khi xác nhận');
      assert.equal(cos[0].rep, 'Người cũ', 'trường nhập tay vẫn giữ');
      assert.deepEqual(errors, []);
      await context.close();
    }
    {
      const { context, page, errors } = await newContext(browser);
      await openApp(page);
      await page.evaluate(() => {
        HAK.Config.data.companies = [
          { id: 'x1', kind: 'Công ty', name: 'Công ty Một', short: 'M1', tax: '' },
          { id: 'x2', kind: 'Công ty', name: 'Công ty Hai', short: 'M2', tax: '' },
        ];
        HAK.Config.save();
      });
      await setSeed(page, { id: 'seed-nomst2', mode: 'update' });
      await reload(page);
      const wire = await gateRequest(page);
      await submitGrant(page, wire, NEW_CO);
      await page.locator('#liErr').getByText('không biết công ty nào ứng với giấy phép').waitFor();
      assert.equal(
        await page.locator('#liConfirmBox').isHidden(),
        true,
        'nhiều công ty chưa có MST và không trùng tên: không cho xác nhận'
      );
      assert.deepEqual(errors, []);
      await context.close();
    }

    // 9) Khôi phục bản sao lưu / nhập gói của CÔNG TY KHÁC trên máy có giấy phép: bị chặn trước khi ghi, app vẫn mở được.
    // Cần HAI kho riêng (máy A và máy B). Chế độ SQLite (e2e-sqlite.cjs) dùng chung một kho qua cổng cố định nên không tách được; mã chặn
    // không phụ thuộc loại kho và đã được kiểm ở chế độ IndexedDB.
    if (process.env.HAK_E2E_DATA_DIR) console.log('Bỏ qua kịch bản 9 (khôi phục giữa hai máy) ở chế độ SQLite dùng chung kho.');
    else {
      const A = await newContext(browser);
      const B = await newContext(browser);
      const activateAs = async (page, seedId, company, target) => {
        await openApp(page, target);
        await setSeed(page, { id: seedId, mode: 'new' });
        await reload(page);
        const wire = await gateRequest(page);
        await submitGrant(page, wire, company);
        await pickSingle(page);
        await enterApp(page);
      };
      await activateAs(A.page, 'seed-A', NEW_CO);
      // Máy B luôn dùng IndexedDB riêng (file://): chế độ SQLite dùng chung một kho cho mọi cửa sổ nên sẽ lẫn dữ liệu máy A.
      await activateAs(
        B.page,
        'seed-B',
        { ...NEW_CO, TenCty: 'Công ty TNHH B', MST: '3300999888' },
        pathToFileURL(path.resolve(__dirname, '../app/index.html')).href
      );
      const backupB = await B.page.evaluate(async () => (await HAK.Backup.buildFull()).parts.join(''));
      const backupA = await A.page.evaluate(async () => (await HAK.Backup.buildFull()).parts.join(''));
      const restore = (text) =>
        A.page.evaluate(async (t) => {
          try {
            await HAK.Backup.restoreFile(new File([t], 'b.json', { type: 'application/json' }), { mode: 'replace' });
            return { ok: true };
          } catch (e) {
            return { ok: false, msg: e.message };
          }
        }, text);
      const refused = await restore(backupB);
      assert.equal(refused.ok, false, 'bản sao lưu của công ty khác bị từ chối');
      assert.match(refused.msg, /thiếu công ty đã có giấy phép/);
      assert.match(refused.msg, /3300999888/);
      assert.deepEqual(
        await A.page.evaluate(() => HAK.Store.get('hak.config.v1').companies.map((c) => c.tax)),
        [NEW_CO.MST],
        'cấu hình không bị ghi đè'
      );
      assert.equal((await restore(backupA)).ok, true, 'bản sao lưu của chính công ty vẫn khôi phục được');
      // Nhập gói cấu hình của công ty khác: bị chặn, và bản xem trước có cảnh báo đỏ.
      const pack = {
        config: { companies: [{ id: 'zz', name: 'Công ty TNHH B', short: 'B', tax: '3300999888' }] },
        tpl: {},
        catalog: null,
        gsync: {},
        auth: {},
      };
      const packResult = await A.page.evaluate(async (j) => {
        try {
          await HAK.Backup.packApply(j);
          return { ok: true };
        } catch (e) {
          return { ok: false, msg: e.message };
        }
      }, pack);
      assert.equal(packResult.ok, false);
      assert.match(packResult.msg, /Gói cấu hình này thiếu công ty đã có giấy phép/);
      assert.match(await A.page.evaluate((j) => HAK.Backup.packSummaryHtml(j), pack), /alert-danger/);
      assert.deepEqual(await A.page.evaluate(() => HAK.Store.get('hak.config.v1').companies.map((c) => c.tax)), [NEW_CO.MST]);
      await reload(A.page); // vẫn mở được, không bị cổng giấy phép chặn
      await pickOrEnter(A.page);
      assert.equal(await A.page.locator('#licGate').count(), 0);
      assert.deepEqual([...A.errors, ...B.errors], []);
      await A.context.close();
      await B.context.close();
    }

    // 6) Bản chạy trực tiếp (không bộ cài, chưa kích hoạt): không bị chặn.
    {
      const { context, page, errors } = await newContext(browser);
      await openApp(page);
      await pickSingle(page);
      await enterApp(page);
      assert.equal(await page.locator('#licGate').count(), 0);
      assert.equal(Object.keys((await state(page)).licenses || {}).length, 0);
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
      'Giấy phép gắn công ty đạt: cài mới, cập nhật, lệch MST bị chặn, hết hạn chỉ cảnh báo, khóa chỉnh sửa, cài lại, nạp giấy phép mới.'
    ),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
