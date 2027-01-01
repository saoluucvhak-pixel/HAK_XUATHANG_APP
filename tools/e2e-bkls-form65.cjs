/* E2E BKLS Mẫu số 01 Thông tư 65/2026/TT-BNNMT trên app thật: chọn mẫu mới, đọc lại Word (tổng, từng xe) và PDF in; mẫu cũ vẫn tạo được.
 * Dữ liệu giả lập. Chạy: node tools/e2e-bkls-form65.cjs (HAK_KEEP=<thư mục> để giữ file tạo ra). */
const { chromium } = require('playwright');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const XLSX = require('../app/libs/xlsx.full.min.js');
const JSZip = require('../app/libs/jszip.min.js');
const APP = process.env.HAK_APP_URL || require('node:url').pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const T = 'uythac';
const failures = [];
const check = (c, m) => {
  console.log((c ? '  ✓ ' : '  ✗ ') + m);
  if (!c) failures.push(m);
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-bkls-65-'));
const H = ['Số phiếu', 'Biển số', 'Ngày giờ cân', 'Trọng lượng xe + hàng', 'Trọng lượng xe', 'Trọng lượng hàng'];
const R = (t, p, d, n) => [t, p, d, n + 10000, 10000, n];
const file = path.join(tmp, 'can.xlsx');
{
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      H,
      R('B1', '43C-11111', '03/02/2026 07:00', 20000),
      R('B2', '43C-22222', '03/02/2026 08:00', 21000),
      R('B3', '51C-33333', '03/02/2026 09:00', 0), // KL = 0 → loại khỏi tổng (quy tắc 29)
      R('B4', '51C-44444', '03/02/2026 10:00', 19000),
    ]),
    'S'
  );
  fs.writeFileSync(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}
const docxText = async (f) =>
  (await (await JSZip.loadAsync(fs.readFileSync(f))).file('word/document.xml').async('string'))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
let pdfjs = null;
const pdfText = async (f) => {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(fs.readFileSync(f)),
    useSystemFonts: true,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    pages.push(
      (await page.getTextContent()).items
        .map((x) => x.str)
        .join(' ')
        .replace(/\s+/g, ' ')
    );
  }
  return pages;
};
(async () => {
  pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const exe = process.env.HAK_CHROMIUM || undefined;
  const browser = await chromium.launch(exe ? { executablePath: exe, args: ['--no-sandbox'] } : {});
  const p = await (await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto(APP);
  await p.waitForSelector('#authForm', { timeout: 15000 });
  await p.fill('#auName', 'Test');
  await p.fill('#auUser', 'tester');
  await p.fill('#auPw', 'matkhau123');
  await p.fill('#auPw2', 'matkhau123');
  await p.click('#authForm button[type=submit]');
  await p.waitForTimeout(1500);
  for (let i = 0; i < 4; i++) {
    const nb = await p.$('button:has-text("Tiếp tục")');
    if (!nb || !(await nb.isVisible())) break;
    const chk = await p.$('#auKept');
    if (chk && (await chk.isVisible())) await chk.check();
    await nb.click();
    await p.waitForTimeout(700);
  }
  const co = await p.$('[data-co="hak"]');
  if (co && (await co.isVisible())) {
    await co.click();
    await p.waitForTimeout(2000);
  }
  await p.evaluate(() => (location.hash = '#/file'));
  await p.waitForTimeout(600);
  await p.click('[data-ft="' + T + '"]');
  await p.setInputFiles('#fileInput', file);
  await p.waitForTimeout(1500);
  await p.evaluate((t) => (location.hash = '#/' + t), T);
  await p.waitForTimeout(800);
  const downloads = [];
  p.on('download', async (d) => {
    const f = path.join(tmp, 'd' + downloads.length + '-' + d.suggestedFilename());
    await d.saveAs(f);
    downloads.push(f);
  });
  const setTime = async (tf, tt) => {
    await p.evaluate(
      ([t, tf, tt]) => {
        for (const [id, v] of [
          ['tf-', tf],
          ['tt-', tt],
        ]) {
          const el = document.getElementById(id + t);
          el.value = v;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      },
      [T, tf, tt]
    );
    await p.waitForTimeout(500);
  };
  const makeBkls = async (scope, format, template = 'form65') => {
    downloads.length = 0;
    await p.evaluate(() => {
      window.__printed = 0;
      window.print = () => {
        window.__printed++;
      };
    });
    await p.evaluate(() => {
      for (const company of HAK.Config.data.companies) {
        company.bklsOwnerAddress = 'Địa chỉ chủ lâm sản QA ' + company.id;
      }
    });
    await p.click('#bkls-' + T);
    await p.waitForSelector('.modal.show .template-select', { timeout: 10000 });
    await p.selectOption('.modal.show .template-select', template);
    await p.selectOption('.modal.show .scope', scope);
    await p.selectOption('.modal.show .format', format);
    await p.click('.modal.show .create');
    await p.waitForTimeout(format === 'pdf' ? 5000 : 4500);
  };
  const plates = ['43C-11111', '43C-22222', '51C-44444'],
    bad = '51C-33333'; // phiếu KL = 0

  console.log('1) Danh sách mẫu: mẫu cũ còn nguyên, có thêm mẫu Thông tư 65/2026');
  const ids = await p.evaluate(async () => (await HAK.BklsTemplates.list()).map((x) => x.id));
  check(
    ['legacy', 'form01', 'form65'].every((x) => ids.includes(x)),
    'đủ 3 mẫu đi kèm: ' + ids.join(', ')
  );

  console.log('2) Word tổng và từng xe theo mẫu mới');
  await makeBkls('both', 'docx');
  const docs = downloads.slice();
  const tong = docs.find((f) => /tong\.docx$/.test(f)),
    xe = docs.filter((f) => /_xe_\d+\.docx$/.test(f)).sort();
  check(!!tong && xe.length === 3, 'có 1 file tổng và 3 file từng xe');
  if (tong) {
    const a = await docxText(tong);
    check(/ 60\.000 +kg /.test(a), 'bản tổng: 60.000 kg, không cộng phiếu KL = 0');
    check(plates.every((x) => a.includes(x)) && !a.includes(bad), 'bản tổng: liệt kê đúng 3 xe');
    check(/XÁC NHẬN CỦA CƠ QUAN CÓ THẨM QUYỀN/.test(a) && !/BDMT|RMT/.test(a), 'có phần xác nhận của Kiểm lâm, không có RMT/BDMT');
    check(/keo lai/.test(a) && /Acacia mangium × Acacia auriculiformis/.test(a), 'ghi keo lai và tên khoa học');
  }
  const kg = ['20.000', '21.000', '19.000'];
  for (let i = 0; i < xe.length; i++) {
    const a = await docxText(xe[i]);
    check(
      a.includes(plates[i]) && a.includes('-000' + (i + 1)) && a.includes(' ' + kg[i] + ' '),
      'xe ' + (i + 1) + ': đúng biển số, số BKLS, ' + kg[i] + ' kg'
    );
  }

  console.log('2b) Chỉ bản tổng: hồ sơ kèm theo là phiếu xuất kho, có số khi đợt đã lập PXK');
  await p.evaluate(async (t) => {
    const b = HAK.App.slots[t].batches[0];
    await HAK.Issued.add({ kind: 'pxk', type: t, cid: HAK.Issued.list[0].cid, batch: b.fileName, trips: 3, pxkFrom: 101, pxkTo: 103 });
  }, T);
  await makeBkls('total', 'docx');
  {
    const a = await docxText(downloads.find((x) => /tong\.docx$/.test(x)));
    check(/kiêm vận chuyển nội bộ số PXK000101 đến PXK000103\./.test(a), 'ghi đúng dải số phiếu xuất kho');
    check(!/\+ BKLS số/.test(a), 'không kê BKLS chi tiết');
  }

  console.log('3) PDF từng xe và tổng: mỗi bản 1 tờ đứng + 1 tờ ngang');
  fs.copyFileSync(
    downloads.find((x) => /tong\.docx$/.test(x)),
    path.join(tmp, 'chi-tong.docx')
  );
  await makeBkls('both', 'docx');
  fs.copyFileSync(
    downloads.find((x) => /tong\.docx$/.test(x)),
    path.join(tmp, 'tong-va-chi-tiet.docx')
  );
  for (const [scope, n] of [
    ['trip', 3],
    ['total', 1],
  ]) {
    await makeBkls(scope, 'pdf');
    check((await p.evaluate(() => window.__printed)) > 0, 'mở được hộp thoại in (' + scope + ')');
    const pf = path.join(tmp, scope + '.pdf');
    await p.pdf({ path: pf, printBackground: true, preferCSSPageSize: true });
    const pages = await pdfText(pf);
    check(pages.length === n * 2, scope + ': ' + pages.length + ' trang, cần ' + n * 2);
    check(
      pages.every((t, i) => (i % 2 ? /4\.4\./.test(t) && /LẬP BẢNG KÊ/.test(t) : /1\. Thông tin chủ lâm sản/.test(t))),
      scope + ': tờ 1 thông tin chung, tờ 2 bảng 4.4 và chữ ký'
    );
  }

  console.log('4) Mẫu cũ vẫn tạo như trước');
  for (const old of ['legacy', 'form01']) {
    await makeBkls('total', 'docx', old);
    const f = downloads.find((x) => /tong\.docx$/.test(x));
    const a = f ? await docxText(f) : '';
    check(/60,00/.test(a) && /BDMT/.test(a), 'mẫu ' + old + ': 60,00 tấn, có BDMT');
  }
  check(errs.length === 0, 'không có lỗi script' + (errs.length ? ': ' + errs.slice(0, 2).join(' | ') : ''));
  if (process.env.HAK_KEEP) fs.cpSync(tmp, process.env.HAK_KEEP, { recursive: true });
  await browser.close();
  if (failures.length) {
    console.error('\n✗ Lỗi: ' + failures.length);
    process.exit(1);
  }
  console.log('\n✓ Đạt toàn bộ');
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
