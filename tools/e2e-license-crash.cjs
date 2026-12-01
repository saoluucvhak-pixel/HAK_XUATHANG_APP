// Crash injection trên trình duyệt thật (TC-14 / TC-46 / TC-58): giao dịch nạp giấy phép bị "chết" giữa chừng — journal đã ghi, cấu hình
// công ty đã đổi, commit và cả hoàn tác đều không ghi được — rồi MỞ LẠI app: app tự phục hồi về công ty + giấy phép cũ, journal biến mất.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const MST = '0401447476';

(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.click('#auSingle');
    await page.locator('#authGate').waitFor({ state: 'hidden' });
    await page.evaluate(async (mst) => {
      const nowS = Math.floor(Date.now() / 1000);
      const company = { TenCty: 'Công ty Thử', DiaChi: 'Địa chỉ CŨ', MST: mst, SDT: '0911000111', MaHS: '4401220090' };
      HAK.Config.data.companies = [
        { id: 'hak', name: 'Công ty Thử', short: 'Thử', tax: mst, address: 'Địa chỉ CŨ', phone: '0911000111', maHs: '4401220090' },
      ];
      HAK.Config.save();
      const machine = await HAK.License.ensureMachine();
      HAK.Store.set('hak.license.v1', {
        machine,
        required: true,
        licenses: { [mst]: { tax: mst, name: 'Công ty Thử', company, issuedAt: nowS - 10, expiresAt: nowS + 86400 * 30, at: Date.now() } },
      });
      await HAK.Store.flush();
    }, MST);
    await page.reload();
    await page.locator('#btnCompany').waitFor();
    const before = await page.evaluate(() => ({
      addr: HAK.Config.data.companies[0].address,
      exp: HAK.License.state().licenses['0401447476'].expiresAt,
    }));
    assert.equal(before.addr, 'Địa chỉ CŨ');

    // "Crash": mọi lần ghi giấy phép từ lần thứ 2 (commit) trở đi đều hỏng, nên cả hoàn tác trong tiến trình cũng không chạy được
    const crashed = await page.evaluate(async (mst) => {
      const orig = HAK.Store.set;
      const origSave = HAK.Config.save;
      let writes = 0,
        saves = 0;
      // Tiến trình "chết" sau lần lưu cấu hình đầu: hoàn tác trong tiến trình cũng không chạy được
      HAK.Config.save = function () {
        if (++saves >= 2) throw new Error('CRASH');
        return origSave.call(HAK.Config);
      };
      HAK.Store.set = function (k, v, o) {
        if (k === 'hak.license.v1' && ++writes >= 2) throw new Error('CRASH');
        return orig.call(HAK.Store, k, v, o);
      };
      try {
        const nowS = Math.floor(Date.now() / 1000);
        await HAK.License.commitGrant({
          mode: 'renew',
          grant: {
            company: { TenCty: 'Công ty Thử', DiaChi: 'Địa chỉ MỚI', MST: mst, SDT: '0911000111', MaHS: '4401220090' },
            issuedAt: nowS,
            expiresAt: nowS + 86400 * 365,
          },
          adopt: null,
          have: HAK.License.state().licenses,
          tax: mst,
        });
        return 'không crash';
      } catch (e) {
        return e.message;
      } finally {
        HAK.Store.set = orig;
        HAK.Config.save = origSave;
      }
    }, MST);
    assert.match(crashed, /CRASH/);
    const half = await page.evaluate(() => ({
      addr: HAK.Store.get('hak.config.v1').companies[0].address, // bản đã lưu bền (bộ nhớ của tiến trình đã hoàn tác dở)
      journal: !!HAK.License.state().journal,
      exp: HAK.License.state().licenses['0401447476'].expiresAt,
    }));
    assert.equal(half.addr, 'Địa chỉ MỚI', 'trạng thái dở dang: cấu hình đã đổi');
    assert.equal(half.journal, true, 'journal còn lại làm bằng chứng');
    assert.equal(half.exp, before.exp, 'giấy phép mới chưa được commit');
    await page.evaluate(() => HAK.Store.flush());

    // Mở lại app: phục hồi tự động
    await page.reload();
    await page.locator('#btnCompany').waitFor();
    const after = await page.evaluate(() => ({
      addr: HAK.Config.data.companies[0].address,
      journal: !!HAK.License.state().journal,
      exp: HAK.License.state().licenses['0401447476'].expiresAt,
      gate: !!document.querySelector('#licGate'),
    }));
    assert.equal(after.addr, 'Địa chỉ CŨ', 'công ty quay về như cũ');
    assert.equal(after.journal, false, 'journal đã dọn');
    assert.equal(after.exp, before.exp, 'giấy phép cũ nguyên vẹn');
    assert.equal(after.gate, false);
    const audit = await page.evaluate(async () => (await HAK.Audit.list({ entity: 'license' })).map((r) => r.action));
    assert.ok(audit.includes('LICENSE_TX_ROLLED_BACK'), 'ghi nhật ký phục hồi');

    // Journal HỎNG: app không mở, không đụng dữ liệu (fail closed)
    await page.evaluate(() => {
      HAK.Store.set('hak.license.v1', {
        ...HAK.License.state(),
        journal: { v: 1, id: 'x', prevCompanies: 'khong-phai-json', prevPrevConfig: null },
      });
    });
    await page.evaluate(() => HAK.Store.flush());
    await page.reload();
    await page.getByText('Cần khôi phục dữ liệu').waitFor();
    assert.equal(await page.evaluate(() => HAK.Config.data.companies[0].address), 'Địa chỉ CŨ', 'không sửa dữ liệu khi journal hỏng');
    assert.deepEqual(errors, [], errors.join('; '));
    await context.close();
    console.log('Crash giao dịch giấy phép đạt: dở dang → mở lại tự phục hồi, ghi nhật ký; journal hỏng → chặn mở, giữ dữ liệu.');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
