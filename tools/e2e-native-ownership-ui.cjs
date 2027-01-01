// L4 — màn hình "Chủ sở hữu dữ liệu" trên ứng dụng thật (Edge/Chromium) + HAKDocs.exe thật + kho native giả, dữ liệu giả.
// Dữ liệu nạp bởi `tools/e2e-native-multicompany.cjs seed` (đợt thiếu owner, đợt mâu thuẫn, tệp thiếu owner) + tài khoản giả.
//   node tools/e2e-sqlite.cjs tools/e2e-native-ownership-ui.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const fx = require('./native-fixture.cjs');

const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const base = process.env.HAK_DB_URL || 'http://127.0.0.1:' + Number(process.env.HAK_DB_PORT || 31879);
const dbToken = process.env.HAK_DB_EXTERNAL_TOKEN;
assert.ok(dbToken, 'Cần HAKDocs.exe thật (HAK_DB_EXTERNAL_TOKEN).');

async function http(pathname, body, session) {
  const headers = { 'X-HAK-Client': 'documents-v1', 'X-HAK-Token': dbToken, 'Content-Type': 'application/json' };
  if (session) headers['X-HAK-Session'] = session;
  const r = await fetch(base + pathname, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (e) {
    /* không phải JSON */
  }
  return { status: r.status, json, text };
}
const apiLogin = async (u, company) =>
  (await http('/db/native/login', { username: u, password: fx.PASSWORD, ...(company ? { company } : {}) })).json.session;
const batchIds = async (u, co) =>
  (await http('/db/query', { table: 'batches', cols: ['id'] }, await apiLogin(u, co))).json.rows.map((r) => r.id);
const step = (s) => console.log('ĐẠT: ' + s);

async function login(page, user) {
  await page.goto(url);
  await page.evaluate(() => HAK.Storage.whenReady());
  await page.locator('#auPw').waitFor();
  await page.fill('#auUser', user);
  await page.fill('#auPw', fx.PASSWORD);
  await page.locator('#authForm button[type=submit]').click();
  await page.waitForFunction(() => document.querySelector('#auCos button') || document.querySelector('#btnLogout'));
  const co = page.locator('#auCos button').first();
  if (await co.isVisible()) await co.click();
  await page.locator('#btnLogout').waitFor({ timeout: 60000 });
  await page.evaluate(() => HAK.Storage.whenReady());
}
const openTab = async (page) => {
  await page.evaluate(() => {
    location.hash = '#/settings';
  });
  await page.locator('[data-bs-target="#tab-ownership"]').click();
};
const rowOf = (page, text) => page.locator('#ownershipBody tbody tr', { hasText: text });
const status = (page) => page.locator('#ownershipBody [aria-live=polite]').first();

async function main() {
  const browser = await chromium.launch(
    process.env.HAK_CHROMIUM ? { executablePath: process.env.HAK_CHROMIUM, args: ['--no-sandbox'] } : {}
  );
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let confirms = 0;
    let confirmAnswer = true;
    page.on('dialog', async (d) => {
      confirms++;
      if (confirmAnswer) await d.accept();
      else await d.dismiss();
    });

    // 1. Quản trị chính thấy danh sách dữ liệu chưa xác định / mâu thuẫn, không thấy bản ghi đã xác định.
    await login(page, 'qa_install');
    await openTab(page);
    await rowOf(page, 'orphan.xlsx').waitFor({ timeout: 30000 });
    assert.equal(
      await page.locator('#ownershipBody tbody tr').count(),
      3,
      'Có đúng 3 dòng cần xử lý: đợt thiếu owner, đợt mâu thuẫn, tệp thiếu owner'
    );
    assert.match(await rowOf(page, 'orphan.xlsx').innerText(), /Chưa xác định/);
    assert.match(await rowOf(page, 'both.xlsx').innerText(), /Mâu thuẫn/);
    assert.match(await rowOf(page, 'att-orphan').innerText(), /Chưa xác định/);
    assert.equal(await rowOf(page, 'hak.xlsx').count(), 0, 'Đợt đã xác định không nằm trong danh sách');
    step('Màn hình liệt kê đợt thiếu owner, đợt mâu thuẫn, tệp thiếu owner; không liệt kê dữ liệu đã xác định');
    // Không có công ty nào được chọn sẵn
    assert.equal(await rowOf(page, 'orphan.xlsx').locator('select').inputValue(), '', 'Không tự chọn công ty');

    // 2. Kiểm tra đầu vào trên giao diện: thiếu công ty, căn cứ quá ngắn
    await rowOf(page, 'orphan.xlsx').locator('button', { hasText: 'Gán chủ sở hữu' }).click();
    assert.notEqual((await status(page).innerText()).trim(), '', 'Báo lỗi khi chưa chọn công ty');
    await rowOf(page, 'orphan.xlsx').locator('select').selectOption('dh');
    await rowOf(page, 'orphan.xlsx').locator('input').fill('x');
    await rowOf(page, 'orphan.xlsx').locator('button', { hasText: 'Gán chủ sở hữu' }).click();
    assert.match(await status(page).innerText(), /căn cứ|Căn cứ/i);
    assert.equal(confirms, 0, 'Chưa hỏi xác nhận khi dữ liệu nhập chưa hợp lệ');
    step('Từ chối đầu vào thiếu công ty / căn cứ quá ngắn, chưa gọi máy chủ');

    // 3. Hủy ở hộp xác nhận: không đổi gì
    await rowOf(page, 'orphan.xlsx').locator('input').fill('Biên bản giao nhận số 15/2026 của DH');
    confirmAnswer = false;
    await rowOf(page, 'orphan.xlsx').locator('button', { hasText: 'Gán chủ sở hữu' }).click();
    assert.equal(confirms, 1);
    assert.ok(!(await batchIds('qa_b')).includes('T|orphan.xlsx'), 'Hủy xác nhận: chưa gán');
    step('Hủy ở hộp xác nhận: dữ liệu không đổi');

    // 4. Gián đoạn ở bước nhập mật khẩu (tải lại trang): không gán nửa chừng
    confirmAnswer = true;
    await rowOf(page, 'orphan.xlsx').locator('button', { hasText: 'Gán chủ sở hữu' }).click();
    await page.locator('#auStepPw').waitFor();
    await page.reload();
    await page.evaluate(() => HAK.Storage.whenReady());
    await page.waitForFunction(() => document.querySelector('#auCos button') || document.querySelector('#btnLogout'));
    if (await page.locator('#auCos button').first().isVisible()) await page.locator('#auCos button').first().click();
    assert.ok(!(await batchIds('qa_b')).includes('T|orphan.xlsx'), 'Gián đoạn khi nhập mật khẩu: chưa gán');
    assert.ok(!(await batchIds('qa_a')).includes('T|orphan.xlsx') && !(await batchIds('qa_c')).includes('T|orphan.xlsx'));
    step('Gián đoạn giữa chừng (tải lại ở bước mật khẩu): không có thay đổi nửa vời');

    // 5. Sai mật khẩu xác nhận: báo lỗi, dòng còn nguyên
    await page.locator('#btnLogout').waitFor({ timeout: 60000 });
    await openTab(page);
    await rowOf(page, 'orphan.xlsx').waitFor();
    await rowOf(page, 'orphan.xlsx').locator('select').selectOption('dh');
    await rowOf(page, 'orphan.xlsx').locator('input').fill('Biên bản giao nhận số 15/2026 của DH');
    await rowOf(page, 'orphan.xlsx').locator('button', { hasText: 'Gán chủ sở hữu' }).click();
    await page.locator('#auStepPw').fill('sai-mat-khau-1');
    await page.locator('#authStepUp button[type=submit]').click();
    await status(page).waitFor();
    await page.waitForFunction(() =>
      /không đúng|Sai|mật khẩu/i.test(document.querySelector('#ownershipBody [aria-live=polite]').textContent)
    );
    assert.ok(!(await batchIds('qa_b')).includes('T|orphan.xlsx'), 'Sai mật khẩu: chưa gán');
    assert.equal(await rowOf(page, 'orphan.xlsx').count(), 1, 'Dòng còn nguyên sau khi sai mật khẩu');
    step('Sai mật khẩu xác nhận: bị từ chối, dữ liệu không đổi');

    // 6. Gán đúng: dòng biến mất, chỉ DH thấy, nhật ký ghi người thực hiện
    await rowOf(page, 'orphan.xlsx').locator('select').selectOption('dh');
    await rowOf(page, 'orphan.xlsx').locator('input').fill('Biên bản giao nhận số 15/2026 của DH');
    await rowOf(page, 'orphan.xlsx').locator('button', { hasText: 'Gán chủ sở hữu' }).click();
    await page.locator('#auStepPw').fill(fx.PASSWORD);
    await page.locator('#authStepUp button[type=submit]').click();
    await page.waitForFunction(() => /Đã gán/.test(document.querySelector('#ownershipBody [aria-live=polite]').textContent));
    await page.waitForFunction(
      () => ![...document.querySelectorAll('#ownershipBody tbody tr')].some((r) => /orphan\.xlsx/.test(r.textContent))
    );
    assert.ok((await batchIds('qa_b')).includes('T|orphan.xlsx'), 'DH thấy đợt đã gán');
    assert.ok(
      !(await batchIds('qa_a')).includes('T|orphan.xlsx') && !(await batchIds('qa_c')).includes('T|orphan.xlsx'),
      'HAK/QN không thấy'
    );
    const inst = await apiLogin('qa_install');
    const audit = (await http('/db/query', { table: 'audit_log', where: { action: 'ownership-assign' } }, inst)).json.rows;
    const row = audit.find((r) => r.entity_id === 'T|orphan.xlsx');
    assert.ok(
      row && row.actor === 'qa_install' && row.after === 'dh' && /Biên bản/.test(row.reason) && row.at > 0,
      'Nhật ký: người thực hiện, thời điểm, owner mới, căn cứ'
    );
    step('Gán đợt thiếu owner cho DH qua giao diện: đúng công ty, nhật ký đầy đủ');

    // 7. Dữ liệu mâu thuẫn: hiển thị ứng viên, xử lý có kiểm soát
    assert.match(await rowOf(page, 'both.xlsx').innerText(), /HAK|Hoàng Anh Khôi|hak/i, 'Hiển thị ứng viên');
    await rowOf(page, 'both.xlsx').locator('select').selectOption('hak');
    await rowOf(page, 'both.xlsx').locator('input').fill('Phiếu phát hành gốc của HAK');
    await rowOf(page, 'both.xlsx').locator('button', { hasText: 'Gán chủ sở hữu' }).click();
    await page.locator('#auStepPw').fill(fx.PASSWORD);
    await page.locator('#authStepUp button[type=submit]').click();
    await page.waitForFunction(() => /Đã gán/.test(document.querySelector('#ownershipBody [aria-live=polite]').textContent));
    // Chữ "Đã gán" của bước 6 còn trên màn hình nên phải chờ đúng dòng vừa gán biến mất rồi mới kiểm dữ liệu.
    await page.waitForFunction(
      () => ![...document.querySelectorAll('#ownershipBody tbody tr')].some((r) => /both\.xlsx/.test(r.textContent))
    );
    assert.ok((await batchIds('qa_a')).includes('T|both.xlsx') && !(await batchIds('qa_b')).includes('T|both.xlsx'));
    step('Đợt mâu thuẫn được xử lý có kiểm soát (chọn một công ty ứng viên, có căn cứ)');

    // 8. Đồng bộ lại với máy chủ: dòng đã gán không còn; tệp thiếu owner còn nguyên (không tự gán cho công ty duy nhất)
    await page.locator('#ownershipBody button', { hasText: 'Tải lại' }).click();
    await rowOf(page, 'att-orphan').waitFor();
    assert.equal(await page.locator('#ownershipBody tbody tr').count(), 1);
    step('Tệp chưa có căn cứ vẫn bị cách ly; không tự gán cho công ty đang mở');

    // 9. Quản trị phụ và người nhập liệu không dùng được màn hình
    await page.locator('#btnLogout').click();
    await page.locator('#auPw').waitFor();
    await login(page, 'qa_admin');
    await page.evaluate(() => {
      location.hash = '#/settings';
    });
    await page.locator('[data-bs-target="#tab-account"]').waitFor();
    assert.equal(await page.locator('[data-bs-target="#tab-ownership"]').isVisible(), false, 'Quản trị phụ không thấy tab');
    assert.equal((await http('/db/ownership', { action: 'report' }, await apiLogin('qa_admin'))).status, 403);
    await page.locator('#btnLogout').click();
    await page.locator('#auPw').waitFor();
    await login(page, 'qa_entry');
    await page.evaluate(() => {
      location.hash = '#/settings';
    });
    await page.waitForTimeout(500);
    assert.equal(await page.locator('[data-bs-target="#tab-ownership"]').isVisible(), false, 'Người nhập liệu không thấy tab');
    step('Quản trị phụ và người nhập liệu không thấy tab; máy chủ cũng từ chối quản trị phụ (403)');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
main().then(
  () => console.log('Giao diện gán chủ sở hữu (L4) trên ứng dụng thật: đạt.'),
  (e) => {
    console.error(e);
    process.exitCode = 1;
  }
);
