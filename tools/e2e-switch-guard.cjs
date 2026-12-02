// TC-16 / TC-17 / TC-43: đổi công ty khi còn tác vụ nền hoặc biểu mẫu chưa lưu — drain an toàn, không ép thoát, không nhận việc mới,
// Hủy giữ nguyên công ty và tác vụ, chọn Đợi tiếp thì chuyển khi tác vụ xong, Bỏ thay đổi thì chuyển. Dữ liệu thử, không dùng dữ liệu thật.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const MST = ['0401447476', '4000858740'];

async function seed(page) {
  await page.evaluate(async (msts) => {
    const nowS = Math.floor(Date.now() / 1000);
    const mk = (mst, n) => ({ TenCty: 'Công ty ' + n, DiaChi: 'Đ/c ' + n, MST: mst, SDT: '0911000111', MaHS: '4401220090' });
    HAK.Config.data.companies = msts.map((m, i) => ({
      id: i ? 'cb' : 'hak',
      name: 'Công ty ' + (i ? 'B' : 'A'),
      short: i ? 'B' : 'A',
      tax: m,
      address: 'Đ/c ' + (i ? 'B' : 'A'),
      phone: '0911000111',
      maHs: '4401220090',
    }));
    HAK.Config.save();
    const machine = await HAK.License.ensureMachine();
    const licenses = {};
    msts.forEach(
      (m, i) =>
        (licenses[m] = {
          tax: m,
          name: 'Công ty ' + (i ? 'B' : 'A'),
          company: mk(m, i ? 'B' : 'A'),
          issuedAt: nowS - 10,
          expiresAt: nowS + 86400 * 30,
          at: Date.now(),
        })
    );
    HAK.Store.set('hak.license.v1', { machine, required: true, licenses });
    await HAK.Store.flush();
  }, MST);
}
const company = (page) => page.evaluate(() => HAK.Auth.company());
async function waitCompanyReady(page, expected) {
  await page.waitForFunction((id) => window.HAK && HAK.Auth && HAK.Tasks && HAK.Auth.company() === id, expected, {
    timeout: 20000,
  });
  await page.locator('#btnCompany').waitFor();
}
async function openSwitch(page) {
  await page.click('#btnCompany');
  await page.locator('#auCos [data-co="cb"]').waitFor();
}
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
    await seed(page);
    await page.reload();
    await waitCompanyReady(page, 'hak');
    assert.equal(await company(page), 'hak');
    await page.evaluate(() => (HAK.Tasks.timeoutMs = 300));

    // 1) Tác vụ đang chạy: quá hạn → hỏi; Hủy → ở lại, tác vụ còn nguyên, nhận việc lại
    await page.evaluate(() => {
      window.__d = new Promise((r) => (window.__res = r));
      HAK.Tasks.track('Sao lưu thử', () => window.__d);
    });
    await openSwitch(page);
    await page.click('#auCos [data-co="cb"]');
    await page.locator('#hakTaskDlg').getByText('Còn việc đang chạy').waitFor();
    await page.locator('#hakTaskDlg').getByText('Sao lưu thử').waitFor();
    // trong lúc drain: việc mới bị từ chối, không lẫn vào ngữ cảnh mới
    const busy = await page.evaluate(async () => {
      try {
        await HAK.Backup.saveAll();
        return 'ok';
      } catch (e) {
        return e.code;
      }
    });
    assert.equal(busy, 'TASK_BUSY');
    await page.locator('#hakTaskDlg [data-v=cancel]').click();
    await page.locator('#hakTaskDlg').waitFor({ state: 'detached' });
    assert.equal(await company(page), 'hak', 'Hủy: vẫn ở công ty cũ');
    assert.equal(await page.evaluate(() => HAK.Tasks.pending()), 1, 'tác vụ không bị ngắt');
    assert.equal(await page.evaluate(() => HAK.Tasks.draining), false);

    // 2) Đợi tiếp: tác vụ xong thì mới chuyển (tải lại với công ty mới)
    await page.click('#auCos [data-co="cb"]'); // hộp chọn công ty vẫn mở sau khi Hủy
    await page.locator('#hakTaskDlg [data-v=wait]').click();
    assert.equal(await company(page), 'hak', 'chưa xong thì chưa chuyển');
    await page.evaluate(() => window.__res());
    await waitCompanyReady(page, 'cb');
    assert.equal(await company(page), 'cb');
    await page.evaluate(() => (HAK.Tasks.timeoutMs = 300));

    // 3) Biểu mẫu chưa lưu: Hủy ở lại; Bỏ thay đổi thì chuyển
    await page.evaluate(() => {
      const m = document.createElement('div');
      m.className = 'modal show';
      m.innerHTML = '<div class="modal-title">Sửa hợp đồng HD-1</div><form><input id="fakeIn" value="a"></form>';
      document.body.appendChild(m);
      const i = m.querySelector('input');
      i.value = 'b';
      i.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await openSwitch(page);
    await page.click('#auCos [data-co="hak"]');
    await page.locator('#hakTaskDlg').getByText('Còn biểu mẫu chưa lưu').waitFor();
    await page.locator('#hakTaskDlg').getByText('Sửa hợp đồng HD-1').waitFor();
    await page.locator('#hakTaskDlg [data-v=cancel]').click();
    assert.equal(await company(page), 'cb', 'Hủy: ở lại để lưu');
    assert.equal(await page.locator('.modal.show #fakeIn').inputValue(), 'b', 'biểu mẫu còn nguyên');
    await page.click('#auCos [data-co="hak"]');
    await page.locator('#hakTaskDlg [data-v=discard]').click();
    await waitCompanyReady(page, 'hak');
    assert.equal(await company(page), 'hak');
    // 4) Excel trả kết quả khi đã bắt đầu đổi công ty: không thêm đợt trong cả hai phiên.
    await page.evaluate(() => {
      location.hash = '#/file';
      HAK.Excel.readFile = async () => {
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(
          workbook,
          XLSX.utils.aoa_to_sheet([
            ['Số phiếu', 'Biển số', 'Ngày cân', 'Khối lượng hàng'],
            ['P01', '43C-12345', '01/12/2026', 19000],
          ]),
          'Can'
        );
        await new Promise((resolve) => (window.finishExcel = resolve));
        return { workbook, sheetNames: workbook.SheetNames };
      };
    });
    await page.waitForFunction(() => !!document.querySelector('[data-ft="uythac"]'));
    await page.locator('[data-ft="uythac"]').click();
    await page.setInputFiles('#fileInput', { name: 'drain-excel.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from([1]) });
    await page.waitForFunction(() => typeof window.finishExcel === 'function');
    assert.ok((await page.evaluate(() => HAK.Tasks.list())).some((task) => task.name === 'Nhập phiếu cân Excel'));
    await page.evaluate(() => (HAK.Tasks.timeoutMs = 300));
    // Mô phỏng yêu cầu đổi ngữ cảnh đến trong lúc lớp loading của thao tác nhập đang hiện.
    await page.locator('#btnCompany').dispatchEvent('click');
    await page.locator('#auCos [data-co="cb"]').waitFor();
    await page.locator('#auCos [data-co="cb"]').dispatchEvent('click');
    await page.locator('#hakTaskDlg').getByText('Nhập phiếu cân Excel').waitFor();
    await page.locator('#hakTaskDlg [data-v=wait]').dispatchEvent('click');
    await page.evaluate(() => window.finishExcel());
    await waitCompanyReady(page, 'cb');
    assert.equal(
      (await page.evaluate(() => HAK.Batches.loadAll())).some((entry) => entry.meta.fileName === 'drain-excel.xlsx'),
      false
    );
    assert.deepEqual(errors, [], errors.join('; '));
    await context.close();
    console.log(
      'Đổi công ty an toàn đạt: hỏi khi còn tác vụ / biểu mẫu chưa lưu, Hủy giữ nguyên, Đợi tiếp rồi chuyển, Bỏ thay đổi rồi chuyển, việc mới bị từ chối khi đang drain.'
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
