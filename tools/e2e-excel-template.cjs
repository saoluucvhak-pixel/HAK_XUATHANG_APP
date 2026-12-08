/* Kiểm thử nhập, chuyển và khôi phục đợt Excel theo mẫu nhà cung cấp trên Chromium. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { stepUp } = require('./e2e-stepup.cjs');
const XLSX = require('../app/libs/xlsx.full.min.js');

const appUrl = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const headers = ['Mã phiếu', 'Số xe', 'Thời gian cân', 'Khối lượng hàng'];
const ticket = ['0101', '43C-123.45', '20/10/2026 08:30:00', 25];
const mainSheet = 'PhieuCan';
const sourceType = 'xuatkhogui';
const destinationType = 'xuatkhau';

function writeWorkbook(dir, name, sheets) {
  const workbook = XLSX.utils.book_new();
  for (const [sheet, rows, origin = 'A1', formats = {}] of sheets) {
    const worksheet = XLSX.utils.sheet_add_aoa({}, rows, { origin });
    for (const [address, format] of Object.entries(formats)) worksheet[address].z = format;
    const area = XLSX.utils.decode_range(worksheet['!ref']);
    area.s = XLSX.utils.decode_cell(origin);
    worksheet['!ref'] = XLSX.utils.encode_range(area);
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet);
  }
  const file = path.join(dir, name);
  fs.writeFileSync(file, XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
  return file;
}

async function login(page) {
  await page.goto(appUrl);
  await page.locator('#authForm').waitFor();
  await page.fill('#auName', 'Test Admin');
  await page.fill('#auUser', 'admin');
  await page.fill('#auPw', 'matkhau123');
  await page.fill('#auPw2', 'matkhau123');
  await page.click('#authForm button[type=submit]');
  await page.waitForTimeout(1200);
  for (let i = 0; i < 4; i++) {
    const next = page.getByRole('button', { name: 'Tiếp tục', exact: true }).first();
    if (!(await next.isVisible())) break;
    const kept = page.locator('#auKept');
    if (await kept.isVisible()) await kept.check();
    await next.click();
    await page.waitForTimeout(600);
  }
  const company = page.locator('[data-co="hak"]');
  if (await company.isVisible()) await company.click();
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-excel-template-'));
  let browser;
  try {
    const exe = process.env.HAK_CHROMIUM;
    browser = await chromium.launch(exe ? { executablePath: exe, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {});
    const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await login(page);

    const origin = 'C5';
    const decoy = ['CanThu', [headers, ['9999', '43C-999.99', '20/10/2026 06:30:00', 1000]]];
    const sample = writeWorkbook(dir, 'mau.xlsx', [[mainSheet, [headers, ticket], origin]]);
    await page.click('a[href="#/settings"]');
    await page.click('button[data-bs-target="#tab-excel-tpl"]');
    await page.click('#tplBtnNew');
    await page.fill('#wizTplName', 'Mẫu NCC Hải Vân');
    await page.setInputFiles('#wizFileInput', sample);
    await page.locator('#wizSheetSelect option[value=PhieuCan]').waitFor({ state: 'attached' });
    await page.fill('#wizHeaderRow', '5');
    await page.click('#wizBtnScan');
    assert.match(await page.locator('.wiz-col-select[data-field="ticket"] option:checked').innerText(), /Cột C/);
    await page.selectOption('#wizFallbackUnit', 'tan');
    await page.click('#wizBtnProbe');
    assert.match(await page.locator('#wizProbeResult').innerText(), /Đọc thử hợp lệ/);
    await page.check('#wizIsDefault');
    await page.click('#wizBtnSave');
    const defaultTemplate = await page.evaluate(() => HAK.ExcelTemplate.getDefault());
    assert.equal(defaultTemplate.headerRow, 5);

    await page.click('a[href="#/file"]');
    await page.click('button[data-ft="' + sourceType + '"]');

    const input = (file) => page.setInputFiles('#fileInput', file);
    const waitForSaved = (name) => page.waitForFunction((fileName) => HAK.App.cur().fileName === fileName && HAK.App.cur().saved, name);

    const kgFile = writeWorkbook(dir, 'kg.xlsx', [
      decoy,
      [
        mainSheet,
        [
          [...headers.slice(0, 3), 'Khối lượng hàng (kg)'],
          [101, ...ticket.slice(1, 3), 25000],
          ['101', '43C-123.46', '20/10/2026 08:35:00', 5000],
        ],
        origin,
        { C6: '0000' },
      ],
    ]);
    await input(kgFile);
    await waitForSaved('kg.xlsx');
    assert.equal(await page.evaluate(() => HAK.App.ds.stats.kg), 30000);
    assert.equal(await page.locator('#batchTemplateSelect').inputValue(), defaultTemplate.id);
    assert.deepEqual(await page.locator('#previewBody tr td:nth-child(2)').allInnerTexts(), ['0101', '101']);
    assert.doesNotMatch(await page.locator('#fileAlerts').innerText(), /không khớp hoàn toàn/);

    const shifted = writeWorkbook(dir, 'chen-dong.xlsx', [[mainSheet, [headers, ticket], 'C6']]);
    await input(shifted);
    await waitForSaved('chen-dong.xlsx');
    assert.equal(await page.evaluate(() => HAK.App.headerRow), 6);
    assert.equal(await page.evaluate(() => HAK.App.ds.stats.kg), 25000);
    assert.match(await page.locator('#fileAlerts').innerText(), /dòng tiêu đề.*dòng 6/i);

    const rejectedId = await page.evaluate((template) => {
      const saved = HAK.ExcelTemplate.save({ ...template, id: null, name: 'Dòng tiêu đề khác', headerRow: 50, isDefault: false });
      return saved.id;
    }, defaultTemplate);

    const tons = writeWorkbook(dir, 'tan.xlsx', [[mainSheet, [headers, ['0102', '43C-678.90', ...ticket.slice(2)]], origin]]);
    await input(tons);
    await waitForSaved('tan.xlsx');
    await page.selectOption('#batchTemplateSelect', rejectedId);
    assert.equal(await page.locator('#batchTemplateSelect').inputValue(), defaultTemplate.id);
    assert.equal(await page.evaluate(() => HAK.App.headerRow), 5);
    const transfer = await page.evaluate(
      async ({ source, dest }) => {
        const current = HAK.App.cur();
        const copied = await HAK.App.copyBatches(source, [current], dest);
        const batch = HAK.App.slots[dest].batches[0];
        const persisted = await HAK.DB.get('batches', dest + '|' + batch.fileName);
        return {
          copied,
          kg: batch.ds.stats.kg,
          sourceKg: current.ds.stats.kg,
          unit: persisted.fallbackUnit,
          templateId: persisted.templateId,
        };
      },
      { source: sourceType, dest: destinationType }
    );
    assert.deepEqual(transfer, { copied: true, kg: 25000, sourceKg: 25000, unit: 'tan', templateId: defaultTemplate.id });

    const dup = writeWorkbook(dir, 'trung.xlsx', [decoy, [mainSheet, [headers, ticket, ticket], origin]]);
    await input(dup);
    await page.getByText(/sheet "PhieuCan" có 1 dòng trùng hoàn toàn/).waitFor();
    assert.equal(await page.evaluate(() => HAK.App.cur().fileName), 'tan.xlsx');
    assert.ok(!(await page.evaluate((type) => HAK.DB.get('batches', type + '|trung.xlsx'), sourceType)));

    const otherHeaders = [...headers.slice(0, 3), 'Đơn giá', 'Trọng lượng hàng (kg)'];
    const wrong = writeWorkbook(dir, 'doi-cot.xlsx', [[mainSheet, [[...otherHeaders], [...ticket.slice(0, 3), 18000, 25000]], origin]]);
    await input(wrong);
    await page.locator('#btnSwitchAutoDetect').waitFor();
    assert.deepEqual(await page.evaluate((type) => ({ ok: HAK.App.ds.ok, kg: HAK.App.slots[type].ds.stats.kg }), sourceType), {
      ok: false,
      kg: 55000,
    });
    assert.ok(!(await page.evaluate((type) => HAK.DB.get('batches', type + '|doi-cot.xlsx'), sourceType)));
    await page.click('#btnSwitchAutoDetect');
    await waitForSaved('doi-cot.xlsx');
    assert.equal(await page.evaluate(() => HAK.App.ds.stats.kg), 25000);
    assert.equal(await page.locator('#batchTemplateSelect').inputValue(), '');

    await stepUp(page); // khôi phục hỏi lại mật khẩu ở chế độ tài khoản
    const restored = await page.evaluate(async () => {
      const backup = await HAK.Backup.buildFull();
      HAK.Store.remove(HAK.Constants.KEYS.EXCEL_TEMPLATES);
      await HAK.Store.flush();
      await HAK.Backup.restoreFile(new File(backup.parts, 'sao-luu.json', { type: 'application/json' }), {
        keepAuth: true,
        mode: 'replace',
      });
      return HAK.ExcelTemplate.load();
    });
    assert.equal(restored.defaultId, defaultTemplate.id);
    assert.deepEqual(restored.templates.map((t) => t.id).sort(), [defaultTemplate.id, rejectedId].sort());
    const snapshotImportState = () =>
      page.evaluate(async () => {
        const batches = await HAK.Batches.loadAll({ requireFiles: true });
        return {
          company: HAK.Auth.company(),
          templates: HAK.ExcelTemplate.load(),
          entries: batches
            .map(({ meta, bytes }) => ({ meta, bytes: Array.from(new Uint8Array(bytes)) }))
            .sort((a, b) => a.meta.id.localeCompare(b.meta.id)),
        };
      });
    const switchCompany = async (company) => {
      await page.locator('#btnCompany').click();
      await page.locator('#auCos [data-co="' + company + '"]').click();
      await page.waitForFunction((expected) => window.HAK?.Auth?.company() === expected, company);
      await page.locator('#authGate').waitFor({ state: 'hidden' });
    };
    const beforeSwitch = await snapshotImportState();
    assert.equal(beforeSwitch.company, 'hak');
    const kgBatch = beforeSwitch.entries.find(({ meta }) => meta.fileName === 'kg.xlsx');
    assert.ok(kgBatch, 'Bản ghi kg.xlsx phải tồn tại');
    assert.deepEqual(Buffer.from(kgBatch.bytes), fs.readFileSync(kgFile), 'Giữ nguyên byte tệp có mã định dạng 0000');

    await switchCompany('dh');
    assert.deepEqual(await snapshotImportState(), { ...beforeSwitch, company: 'dh' }, 'Đổi công ty không tự chép hoặc sửa đợt đã lưu');
    const alternateFile = writeWorkbook(dir, 'dai-hiep.xlsx', [
      [mainSheet, [headers, ticket], 'C5'],
      [
        'CanDaiHiep',
        [
          ['Số xe', 'Khối lượng hàng', 'Mã phiếu', 'Thời gian cân'],
          ['43C-111.22', 9, 7, ticket[2]],
        ],
        'B3',
        { D4: '0000' },
      ],
    ]);
    const alternateTemplate = await page.evaluate(() =>
      HAK.ExcelTemplate.save({
        name: 'Mẫu NCC Đại Hiệp',
        sheet: 'CanDaiHiep',
        headerRow: 3,
        headerNames: { plate: 'Số xe', net: 'Khối lượng hàng', ticket: 'Mã phiếu', datetime1: 'Thời gian cân' },
        columns: { plate: 1, net: 2, ticket: 3, datetime1: 4 },
        fallbackUnit: 'tan',
        isDefault: true,
      })
    );
    await page.click('a[href="#/file"]');
    await page.click('button[data-ft="' + sourceType + '"]');
    await input(alternateFile);
    await waitForSaved('dai-hiep.xlsx');
    assert.equal(await page.evaluate(() => HAK.App.ds.stats.kg), 9000);
    assert.deepEqual(await page.locator('#previewBody tr td:nth-child(2)').allInnerTexts(), ['0007']);
    assert.equal(await page.locator('#batchTemplateSelect').inputValue(), alternateTemplate.id);
    const afterImport = await snapshotImportState();
    assert.equal(afterImport.company, 'dh');
    assert.deepEqual(
      afterImport.templates.templates.map(({ id }) => id).sort(),
      [...beforeSwitch.templates.templates.map(({ id }) => id), alternateTemplate.id].sort()
    );
    const alternateBatch = afterImport.entries.find(({ meta }) => meta.fileName === 'dai-hiep.xlsx');
    assert.ok(alternateBatch, 'Chỉ tệp đã nạp thực sự tạo đợt');
    assert.equal(alternateBatch.meta.sheet, 'CanDaiHiep');
    assert.equal(alternateBatch.meta.headerRow, 3);
    assert.deepEqual(Buffer.from(alternateBatch.bytes), fs.readFileSync(alternateFile));
    assert.deepEqual(
      afterImport.entries.filter(({ meta }) => meta.fileName !== 'dai-hiep.xlsx'),
      beforeSwitch.entries,
      'Nạp bằng mẫu Đại Hiệp không đổi ánh xạ, phiên bản hay byte tệp của các đợt đã lưu ở HAK'
    );
    await switchCompany('hak');
    assert.deepEqual(await snapshotImportState(), { ...afterImport, company: 'hak' }, 'Quay lại HAK không tự sao chép tệp');

    assert.deepEqual(errors, []);
    console.log('✓ Mẫu Excel: C5/B3, kg/tấn, mã 0101/101/0007, chặn phiếu trùng, khôi phục và chuyển công ty không tự sao chép tệp.');
  } finally {
    if (browser) await browser.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
