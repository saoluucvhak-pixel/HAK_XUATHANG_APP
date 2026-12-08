// Xuất BKLS Word/PDF trên ứng dụng thật qua phiên native (HAKDocs.exe thật + kho DPAPI giả, hai công ty hak/dh):
//  - nhập file cân của từng công ty, chọn mẫu, xuất Word/PDF, đọc lại số dòng/khối lượng/thông tin công ty;
//  - tài khoản chỉ có quyền xem/chọn mẫu (không có templates.manage) không tải lên / xóa được (giao diện VÀ máy chủ);
//  - quản trị thay mẫu, xuất lại, đối chiếu; dữ liệu công ty này không xuất hiện ở công ty kia.
//   node tools/e2e-sqlite.cjs tools/e2e-native-bkls.cjs   (HAK_E2E_NO_RESET=1, HAK_DB_EXTERNAL_TOKEN, HAK_DATA_DIR)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const XLSX = require('../app/libs/xlsx.full.min.js');
const JSZip = require('../app/libs/jszip.min.js');
const fx = require('./native-fixture.cjs');

const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const T = 'uythac';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-native-bkls-'));
const H = ['Số phiếu', 'Biển số', 'Ngày giờ cân', 'Trọng lượng xe + hàng', 'Trọng lượng xe', 'Trọng lượng hàng'];
const row = (t, p, d, n) => [t, p, d, n + 10000, 10000, n];
const A_PLATES = ['43C-11111', '43C-22222', '51C-44444'];
const B_PLATES = ['77C-70001', '77C-70002'];

function writeXlsx(name, rows) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([H, ...rows]), 'S');
  const f = path.join(tmp, name);
  fs.writeFileSync(f, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  return f;
}
const fileA = writeXlsx('can-a.xlsx', [
  row('A1', A_PLATES[0], '03/02/2026 07:00', 20000),
  row('A2', A_PLATES[1], '03/02/2026 08:00', 21000),
  row('A3', '51C-33333', '03/02/2026 09:00', 0), // khối lượng 0: không được vào BKLS
  row('A4', A_PLATES[2], '03/02/2026 10:00', 19000),
]);
const fileB = writeXlsx('can-b.xlsx', [
  row('B1', B_PLATES[0], '04/02/2026 07:00', 10000),
  row('B2', B_PLATES[1], '04/02/2026 08:00', 12000),
]);

// Mẫu dùng mã điền ({{...}}) tối thiểu: có dấu nhận diện để biết đúng mẫu đã được dùng.
async function tagsDocx(marker) {
  const z = new JSZip();
  z.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  );
  z.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  );
  z.file(
    'word/document.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>' +
      marker +
      ' SOBKLS={{SO_BKLS}} KL={{KHOI_LUONG}} CHU={{CHU_LAM_SAN}} MST={{MST_CHU}}</w:t></w:r></w:p></w:body></w:document>'
  );
  const f = path.join(tmp, marker + '.docx');
  fs.writeFileSync(f, await z.generateAsync({ type: 'nodebuffer' }));
  return f;
}
const docxText = async (f) =>
  (await (await JSZip.loadAsync(fs.readFileSync(f))).file('word/document.xml').async('string'))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
// Mã QR trên BKLS (chủ lâm sản duyệt nội dung): Số BKLS, Tên chủ lâm sản, Địa chỉ chủ lâm sản — SINH TỪ DỮ LIỆU THẬT của từng bản.
// Bộ giải mã là bộ ĐỘC LẬP trong tests/helpers (không dùng mã sản phẩm). Không khẳng định đã quét bằng điện thoại thật.
const { scanGray, pngToGray } = require('../tests/helpers/qr-raster.cjs');
async function docxQr(f) {
  const z = await JSZip.loadAsync(fs.readFileSync(f));
  const doc = await z.file('word/document.xml').async('string');
  const rels = await z.file('word/_rels/document.xml.rels').async('string');
  const embedded = [...doc.matchAll(/r:embed="([^"]+)"/g)].map((m) => m[1]);
  const texts = [];
  let referenced = embedded.length > 0;
  for (const id of embedded) {
    const t = (rels.match(new RegExp('Id="' + id + '"[^>]*Target="([^"]+)"')) ||
      rels.match(new RegExp('Target="([^"]+)"[^>]*Id="' + id + '"')) ||
      [])[1];
    const file = t && z.file('word/' + t);
    if (!file) {
      referenced = false;
      continue;
    }
    try {
      texts.push(scanGray(pngToGray(await file.async('nodebuffer'))).text);
    } catch (e) {
      texts.push('LỖI GIẢI MÃ: ' + e.message.split('\n')[0]);
    }
  }
  return { count: embedded.length, referenced, texts };
}
// Ảnh nhúng trong PDF (bản in): lấy điểm ảnh từ pdfjs, đổi sang độ xám và giải mã QR.
async function pdfQr(f) {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(fs.readFileSync(f)),
    useSystemFonts: true,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;
  const ops = pdfjs.OPS,
    out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const list = await page.getOperatorList();
    for (let k = 0; k < list.fnArray.length; k++) {
      if (list.fnArray[k] !== ops.paintImageXObject && list.fnArray[k] !== ops.paintInlineImageXObject) continue;
      let img = list.argsArray[k][0];
      if (typeof img === 'string') img = await new Promise((res) => page.objs.get(img, res));
      if (!img || !img.data || !img.width || Math.abs(img.width - img.height) > 2) continue;
      const w = img.width,
        h = img.height,
        px = new Uint8Array(w * h),
        d = img.data;
      const bpp = d.length / (w * h);
      if (bpp === 4 || bpp === 3) for (let j = 0; j < w * h; j++) px[j] = Math.round((d[j * bpp] + d[j * bpp + 1] + d[j * bpp + 2]) / 3);
      else if (bpp === 1) px.set(d);
      else {
        const stride = Math.ceil(w / 8); // 1 bit/điểm
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * w + x] = (d[y * stride + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
      }
      try {
        out.push(scanGray({ width: w, height: h, data: px }).text);
      } catch (e) {
        out.push('LỖI GIẢI MÃ: ' + e.message.split('\n')[0]);
      }
    }
  }
  return out;
}
let pdfjs = null;
const pdfText = async (f) => {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(fs.readFileSync(f)),
    useSystemFonts: true,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;
  let t = '';
  let pages = doc.numPages;
  for (let i = 1; i <= pages; i++) t += (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ') + '\n';
  return { text: t.replace(/\s+/g, ' '), pages };
};

const step = (m) => console.log('== ' + m);
const t0 = Date.now();
const mark = (m) => console.log('   [' + String(Date.now() - t0).padStart(6) + ' ms] ' + m);

async function loginUi(page, username) {
  await page.locator('#auPw').waitFor();
  await page.fill('#auUser', username);
  await page.fill('#auPw', fx.PASSWORD);
  await page.locator('#authForm button[type=submit]').click();
  await Promise.race([page.locator('#auCos button').first().waitFor(), page.locator('#btnLogout').waitFor({ timeout: 90000 })]);
  const choose = page.locator('#auCos button').first();
  if (await choose.isVisible().catch(() => false)) await choose.click();
  await page.locator('#btnLogout').waitFor({ timeout: 90000 });
  await page.evaluate(() => HAK.Storage.whenReady());
}
async function switchCompany(page, co) {
  await page.locator('#btnCompany').click();
  await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.locator('#auCos button[data-co="' + co + '"]').click()]);
  await page.evaluate(() => HAK.Storage.whenReady());
  await page.locator('#btnLogout').waitFor({ timeout: 90000 });
}
async function importFile(page, file, expectTickets) {
  await page.evaluate(() => (location.hash = '#/file'));
  await page.click('[data-ft="' + T + '"]');
  await page.setInputFiles('#fileInput', file);
  // Chờ trạng thái thật: có hồ sơ/phiếu hiển thị ở trang loại hồ sơ, không chờ giờ cố định.
  await page.evaluate((t) => (location.hash = '#/' + t), T);
  await page.locator('#bkls-' + T).waitFor({ timeout: 60000 });
  try {
    await page.waitForFunction((n) => document.body.innerText.includes(n), expectTickets, { timeout: 60000 });
  } catch (e) {
    const d = await page.evaluate(() => ({
      hash: location.hash,
      text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 1500),
      toasts: Array.from(document.querySelectorAll('.toast,.alert'))
        .map((x) => x.innerText)
        .join(' | '),
    }));
    console.log('   [chẩn đoán importFile] ' + JSON.stringify(d));
    throw e;
  }
}
async function exportBkls(page, { scope = 'total', format = 'docx', template = null, giao = null }) {
  await page.evaluate(() => {
    window.__printed = 0;
    window.print = () => {
      window.__printed++;
    };
  });
  if (
    giao &&
    (await page
      .locator('#f-' + T + '-giaoId')
      .isVisible()
      .catch(() => false))
  ) {
    // Ô chỉ hiện khi người dùng được chọn công ty giao; phiên một công ty thì công ty đã cố định theo phiên.
    await page.selectOption('#f-' + T + '-giaoId', giao);
  }
  await page.evaluate(() => {
    for (const company of HAK.Config.data.companies) {
      company.bklsOwnerAddress = 'Địa chỉ chủ lâm sản QA ' + company.id;
    }
  });
  await page.click('#bkls-' + T);
  await page.waitForSelector('.modal.show .template-select', { timeout: 15000 });
  if (template) await page.selectOption('.modal.show .template-select', template);
  await page.selectOption('.modal.show .scope', scope);
  await page.selectOption('.modal.show .format', format);
  const files = [];
  const saves = [];
  const onDownload = (d) => {
    saves.push(save(d));
  };
  const save = async (d) => {
    try {
      const f = path.join(tmp, 'd' + files.length + '-' + d.suggestedFilename());
      await d.saveAs(f);
      files.push(f);
    } catch (e) {
      console.log('   [tải xuống không lưu được] ' + e.message); // không để lời hứa bị từ chối làm sập tiến trình và che lỗi thật
    }
  };
  page.on('download', onDownload);
  await page.click('.modal.show .create');
  if (format === 'docx') await page.waitForEvent('download', { timeout: 60000 });
  else await page.waitForFunction(() => window.__printed > 0, null, { timeout: 60000 });
  // Chờ ĐÚNG lúc mọi tệp đã lưu xong (không chờ giờ cố định 500 ms: trên runner chậm, tệp lưu muộn làm mất tệp hoặc lời hứa bị bỏ lửng khi đóng trình duyệt).
  await Promise.all(saves);
  page.off('download', onDownload);
  if (format === 'docx') assert.ok(files.length >= 1, 'Không lưu được tệp Word đã tải xuống');
  return files;
}

async function main() {
  pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const browser = await chromium.launch(
    process.env.HAK_CHROMIUM ? { executablePath: process.env.HAK_CHROMIUM, args: ['--no-sandbox'] } : {}
  );
  const failures = [];
  const check = (c, m) => {
    console.log((c ? '  ✓ ' : '  ✗ ') + m);
    if (!c) failures.push(m);
  };
  try {
    const page = await (await browser.newContext({ acceptDownloads: true, viewport: { width: 1500, height: 1000 } })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    await page.goto(url);
    await page.evaluate(() => HAK.Storage.whenReady());

    // ---------- Công ty hak (quản trị) ----------
    step('1) Quản trị, công ty hak: nhập file cân, xuất BKLS Word bằng mẫu hiện hành');
    await loginUi(page, 'qa_admin');
    mark('đã đăng nhập, công ty = ' + (await page.evaluate(() => HAK.NativeSession.company)));
    await importFile(page, fileA, '3 xe · 60,00 tấn');
    mark('đã nhập file cân hak');
    let files = await exportBkls(page, { scope: 'total', format: 'docx', giao: 'hak' });
    let a = await docxText(files[0]);
    check(/60,00 \(Sáu mươi\)/.test(a), 'hak (mẫu hiện hành): khối lượng 60,00 tấn (20 + 21 + 19)');
    check(
      A_PLATES.every((p) => a.includes(p)),
      'hak: có đủ 3 xe hợp lệ'
    );
    check(!a.includes('51C-33333'), 'hak: phiếu khối lượng 0 không vào BKLS');
    check(!B_PLATES.some((p) => a.includes(p)), 'hak: không có xe của công ty dh');
    check(/HOÀNG ANH KHÔI/i.test(a) && a.includes('0401447476'), 'hak: đúng tên và mã số thuế công ty bên xuất');
    check(/BKLS/.test(a), 'hak: có số BKLS');
    const qr1 = await docxQr(files[0]);
    const soIn = (a.match(/Số\(1\):\s*(\S+)/) || [])[1];
    check(qr1.count === 1 && qr1.referenced, 'hak: Word xuất ra có đúng 1 hình QR và được tham chiếu (' + qr1.count + ' ảnh)');
    const qt = qr1.texts[0] || '';
    check(!!soIn && qt.startsWith('Số BKLS: ' + soIn + '\n'), 'hak: QR giải mã ra đúng Số BKLS in trên văn bản (' + soIn + ')');
    const qName = (qt.match(/Tên chủ lâm sản: (.*)\n/) || [])[1] || '',
      qAddr = (qt.match(/Địa chỉ chủ lâm sản: (.*)$/) || [])[1] || '';
    check(/HOÀNG ANH KHÔI/i.test(qName) && a.includes(qName), 'hak: QR giải mã ra đúng Tên chủ lâm sản như văn bản (' + qName + ')');
    check(qAddr.length > 0 && a.includes(qAddr), 'hak: QR giải mã ra đúng Địa chỉ chủ lâm sản như văn bản (' + qAddr + ')');

    step('2) Quản trị tải mẫu dùng mã điền lên, chọn mẫu đó, xuất lại và đối chiếu');
    const tpl1 = await tagsDocx('MAUMOT');
    await page.click('#bkls-' + T);
    await page.waitForSelector('.modal.show .template-select', { timeout: 15000 });
    check(await page.locator('.modal.show .upload-template').isEnabled(), 'quản trị: nút tải mẫu lên bật');
    await page.setInputFiles('.modal.show .upload-template', tpl1);
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.modal.show .template-select option')).length >= 3, null, {
      timeout: 30000,
    });
    await page.click('.modal.show .btn-secondary');
    const ids1 = await page.evaluate(() => HAK.DB.getAll('bklsTemplates').then((r) => r.map((x) => x.id)));
    check(ids1.length === 1, 'mẫu đã lưu vào kho dùng chung (1 mẫu)');
    files = await exportBkls(page, { scope: 'total', format: 'docx', template: ids1[0], giao: 'hak' });
    a = await docxText(files[0]);
    check(a.includes('MAUMOT'), 'xuất bằng đúng mẫu đã chọn (có dấu nhận diện MAUMOT)');
    check(/KL=\s*60,00/.test(a) || a.includes('60,00'), 'mẫu mã điền: khối lượng 60,00 tấn');
    check(a.includes('0401447476') && /HOÀNG ANH KHÔI/i.test(a), 'mẫu mã điền: đúng thông tin công ty hak');
    check(!B_PLATES.some((p) => a.includes(p)), 'mẫu mã điền: không có dữ liệu dh');

    step('3) PDF (bản in thật) từ mẫu hiện hành: đọc lại số liệu và số trang');
    await exportBkls(page, { scope: 'total', format: 'pdf', template: 'legacy', giao: 'hak' });
    const pf = path.join(tmp, 'bkls-hak.pdf');
    await page.pdf({ path: pf, printBackground: true, preferCSSPageSize: true });
    const pdf = await pdfText(pf);
    const pdfOk = /60,00/.test(pdf.text) && A_PLATES.every((p) => pdf.text.includes(p));
    if (!pdfOk) console.log('   [chẩn đoán PDF] ' + pdf.pages + ' trang: ' + pdf.text.slice(0, 1200));
    check(pdfOk, 'PDF hak: 60,00 tấn và đủ 3 xe');
    check(!pdf.text.includes('51C-33333') && !B_PLATES.some((p) => pdf.text.includes(p)), 'PDF hak: không có phiếu 0 và không có xe dh');
    check(pdf.pages >= 1 && pdf.pages <= 3, 'PDF hak: số trang hợp lý (' + pdf.pages + ')');
    const pdfQrs = await pdfQr(pf);
    check(pdfQrs.length >= 1, 'PDF hak: có hình QR trong bản in (' + pdfQrs.length + ' ảnh)');
    check(
      pdfQrs.length >= 1 && pdfQrs.every((t) => t === qt),
      'PDF hak: QR trong bản in giải mã đúng như QR của Word (' + pdfQrs.map((t) => t.split('\n')[0]).join(' | ') + ')'
    );

    // ---------- Công ty dh (nhập liệu chỉ có quyền xem/chọn mẫu) ----------
    step('4) Người nhập liệu công ty dh: thấy mẫu dùng chung, KHÔNG quản lý được mẫu');
    await page.locator('#btnLogout').click();
    await loginUi(page, 'qa_entry');
    mark('qa_entry: công ty = ' + (await page.evaluate(() => HAK.NativeSession.company)));
    check((await page.evaluate(() => HAK.NativeSession.company)) === 'dh', 'qa_entry vào công ty dh');
    await importFile(page, fileB, '2 xe · 22,00 tấn');
    await page.click('#bkls-' + T);
    await page.waitForSelector('.modal.show .template-select', { timeout: 15000 });
    const optionIds = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.modal.show .template-select option')).map((o) => o.value)
    );
    check(optionIds.includes(ids1[0]), 'nhập liệu thấy mẫu quản trị đã tải lên (xem/chọn)');
    check(await page.locator('.modal.show .upload-template').isDisabled(), 'nhập liệu: nút tải mẫu bị khóa');
    check(await page.locator('.modal.show .delete-template').isDisabled(), 'nhập liệu: nút xóa mẫu bị khóa');
    await page.click('.modal.show .btn-secondary');
    const denyPut = await page.evaluate(() =>
      HAK.DB.put('bklsTemplates', { id: 'qk-x', name: 'x.docx', kind: 'tags', base64: 'AA==' }).then(
        () => 'ok',
        (e) => 'denied:' + (e.status || e.code)
      )
    );
    check(denyPut === 'denied:403', 'máy chủ chặn ghi mẫu của nhập liệu (' + denyPut + ')');
    const denyDel = await page.evaluate(
      (id) =>
        HAK.DB.del('bklsTemplates', id).then(
          () => 'ok',
          (e) => 'denied:' + (e.status || e.code)
        ),
      ids1[0]
    );
    check(denyDel === 'denied:403', 'máy chủ chặn xóa mẫu của nhập liệu (' + denyDel + ')');
    check(
      (await page.evaluate(() => HAK.DB.getAll('bklsTemplates').then((r) => r.length))) === 1,
      'mẫu của quản trị còn nguyên sau khi bị thử xóa'
    );

    step('5) dh xuất BKLS bằng mẫu dùng chung và bằng mẫu hiện hành: chỉ có dữ liệu dh');
    files = await exportBkls(page, { scope: 'total', format: 'docx', template: ids1[0], giao: 'dh' });
    let b = await docxText(files[0]);
    check(b.includes('MAUMOT'), 'dh: xuất đúng mẫu dùng chung');
    check(B_PLATES.every((p) => b.includes(p)) || /22,00/.test(b), 'dh: có dữ liệu của dh (22,00 tấn)');
    check(!A_PLATES.some((p) => b.includes(p)) && !b.includes('60,00'), 'dh: KHÔNG có xe / khối lượng của hak');
    check(/Đại Hiệp/i.test(b), 'dh: đúng tên công ty dh');
    files = await exportBkls(page, { scope: 'total', format: 'docx', template: 'legacy', giao: 'dh' });
    b = await docxText(files[0]);
    check(B_PLATES.every((p) => b.includes(p)) && /22,00 \(Hai mươi hai\)/.test(b), 'dh (mẫu hiện hành): 22,00 tấn, đủ 2 xe');
    check(!A_PLATES.some((p) => b.includes(p)), 'dh (mẫu hiện hành): không có xe hak');

    // ---------- Quản trị thay mẫu, xuất lại ----------
    step('6) Quản trị thay mẫu (xóa mẫu cũ, tải mẫu mới), xuất lại và đối chiếu; hak không có dữ liệu dh');
    await page.locator('#btnLogout').click();
    await loginUi(page, 'qa_admin');
    await page.evaluate(() => (location.hash = '#/' + 'uythac'));
    // Sau đăng nhập lại app nạp lại các đợt đã lưu của CÔNG TY ĐANG LÀM VIỆC (hak): chờ trạng thái thật, không chờ giờ cố định.
    await page.waitForFunction(() => document.body.innerText.includes('3 xe · 60,00 tấn'), null, { timeout: 60000 });
    await page.click('#bkls-' + T);
    await page.waitForSelector('.modal.show .template-select', { timeout: 15000 });
    await page.selectOption('.modal.show .template-select', ids1[0]);
    check(await page.locator('.modal.show .delete-template').isEnabled(), 'quản trị: nút xóa mẫu bật');
    await page.click('.modal.show .delete-template');
    await page.waitForFunction(
      (id) => !Array.from(document.querySelectorAll('.modal.show .template-select option')).some((o) => o.value === id),
      ids1[0],
      { timeout: 30000 }
    );
    const tpl2 = await tagsDocx('MAUHAI');
    await page.setInputFiles('.modal.show .upload-template', tpl2);
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.modal.show .template-select option')).length >= 3, null, {
      timeout: 30000,
    });
    await page.click('.modal.show .btn-secondary');
    const ids2 = await page.evaluate(() => HAK.DB.getAll('bklsTemplates').then((r) => r.map((x) => x.id)));
    check(ids2.length === 1 && ids2[0] !== ids1[0], 'mẫu cũ đã được thay bằng mẫu mới');
    files = await exportBkls(page, { scope: 'total', format: 'docx', template: ids2[0], giao: 'hak' });
    a = await docxText(files[0]);
    check(a.includes('MAUHAI') && !a.includes('MAUMOT'), 'xuất lại bằng mẫu mới (MAUHAI), không còn mẫu cũ');
    check(a.includes('60,00'), 'xuất lại: số liệu hak không đổi (60,00 tấn)');
    check(!B_PLATES.some((p) => a.includes(p)) && !a.includes('22,00'), 'hak sau khi thay mẫu: vẫn không có dữ liệu dh');

    check(
      errors.filter((e) => !/403|scope|PERMISSION/i.test(e)).length === 0,
      'không có lỗi script ngoài các từ chối quyền dự kiến' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : '')
    );
  } catch (e) {
    console.log('   [lỗi kịch bản BKLS] ' + (e && e.stack ? e.stack : e));
    failures.push('Kịch bản BKLS dừng giữa chừng: ' + (e && e.message ? e.message.split('\n')[0] : e));
  } finally {
    await browser.close();
  }
  if (failures.length) {
    console.error('\n✗ Lỗi: ' + failures.length + '\n - ' + failures.join('\n - '));
    process.exit(1);
  }
  console.log('\nXuất BKLS Word/PDF trên ứng dụng thật qua phiên native: đạt toàn bộ.');
}
main().catch((e) => {
  console.error(e);
  process.exit(2);
});
