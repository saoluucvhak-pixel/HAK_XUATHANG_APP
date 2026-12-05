// Đăng nhập native qua giao diện thật: chỉ chạy với HAKDocs.exe thật (kho DPAPI đã nạp tài khoản giả bằng --provision-native-fixture).
//   node tools/e2e-sqlite.cjs tools/e2e-native-login.cjs   (HAK_DB_EXTERNAL_TOKEN + HAK_DATA_DIR trỏ tới HAKDocs đang chạy)
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { pbkdf2Sync } = require('node:crypto');
const { chromium } = require('playwright');

const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const base = process.env.HAK_DB_URL || 'http://127.0.0.1:' + Number(process.env.HAK_DB_PORT || 31879);
const dbToken = process.env.HAK_DB_EXTERNAL_TOKEN;
assert.ok(dbToken, 'Cần HAKDocs.exe thật (HAK_DB_EXTERNAL_TOKEN).');
const USER = 'qa_admin';
const PASSWORD = 'synthetic-fixture-secret-1'; // trùng tài khoản giả do --provision-native-fixture tạo; không phải mật khẩu thật
const KEY = 'hak.native.v1';

async function http(pathname, body, session) {
  const headers = { 'X-HAK-Client': 'documents-v1', 'X-HAK-Token': dbToken, 'Content-Type': 'application/json' };
  if (session) headers['X-HAK-Session'] = session;
  const r = await fetch(base + pathname, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await r.json();
  } catch (e) {
    /* không phải JSON */
  }
  return { status: r.status, json };
}
const nativeState = (page) =>
  page.evaluate(() => ({
    state: HAK.NativeSession.state,
    company: HAK.NativeSession.company,
    session: HAK.Storage.session,
    saved: sessionStorage.getItem('hak.native.v1') ? JSON.parse(sessionStorage.getItem('hak.native.v1')).session : null,
  }));
async function enterApp(page) {
  await page.waitForFunction(() => document.querySelector('#auCos button') || !document.querySelector('#authGate'));
  const company = page.locator('#auCos button').first();
  if (await company.isVisible()) await company.click();
  await page.locator('#authGate').waitFor({ state: 'hidden' });
}

// Đổi công ty bằng chính nút "đổi công ty" của app (ghi công ty vào phiên đăng nhập rồi tải lại; phiên native được chuyển khi vào lại).
async function switchCompany(page, co) {
  await page.locator('#btnCompany').click();
  await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.locator('#auCos button[data-co="' + co + '"]').click()]);
  await page.evaluate(() => HAK.Storage.whenReady());
  await enterApp(page);
  await page.locator('#btnLogout').waitFor();
}

async function main() {
  const browser = await chromium.launch(
    process.env.HAK_CHROMIUM ? { executablePath: process.env.HAK_CHROMIUM, args: ['--no-sandbox'] } : {}
  );
  try {
    const context = await browser.newContext();
    const salt = 'native-e2e-seed-salt';
    const user = {
      id: 'native-e2e',
      username: USER,
      name: 'Tài khoản thử native',
      stamp: 'native-e2e-stamp',
      alg: 'p2',
      iter: 210000,
      salt,
      hash: pbkdf2Sync(PASSWORD, salt, 210000, 32, 'sha256').toString('hex'),
    };
    const seed = { v: 2, mode: 'account', profileId: user.id, users: [user] };
    await context.route('**/js/install-login.js', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: 'window.HAK_INSTALL_LOGIN = ' + JSON.stringify({ id: 'native-e2e', state: seed }) + ';',
      })
    );
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.evaluate(() => HAK.Storage.whenReady());
    assert.equal(await page.evaluate(() => HAK.Storage.isSqlite()), true, 'Phải chạy trên SQLite của HAKDocs');
    await page.locator('#auPw').waitFor();

    // 1. Sai mật khẩu: không có phiên native.
    await page.fill('#auUser', USER);
    await page.fill('#auPw', 'wrong-password-1');
    await page.locator('#authForm button[type=submit]').click();
    await page.getByText('Sai tên đăng nhập hoặc mật khẩu.').waitFor();
    let st = await nativeState(page);
    assert.notEqual(st.state, 'active');
    assert.equal(st.saved, null);
    assert.ok(!String(st.session).startsWith('native.'), 'Không được cấp phiên native khi sai mật khẩu');

    // 2. Đăng nhập đúng: phiên native đúng công ty, mọi yêu cầu dữ liệu mang phiên đó.
    await page.fill('#auPw', PASSWORD);
    await page.locator('#authForm button[type=submit]').click();
    await enterApp(page);
    await page.locator('#btnLogout').waitFor();
    st = await nativeState(page);
    assert.equal(st.state, 'active');
    assert.equal(st.company, 'hak');
    assert.match(st.session, /^native\.[0-9a-f]{64}$/);
    assert.equal(st.saved, st.session);
    const first = st.session;
    let r = await http('/db/native/session', undefined, first);
    assert.equal(r.status, 200);
    assert.equal(r.json.company, 'hak');
    assert.equal(r.json.account.role, 'admin');

    // 3. Ứng dụng ghi dữ liệu bằng phiên native (đường /db/tx thật) và đọc lại được.
    await page.evaluate(async () => {
      HAK.Store.set('hak.e2e.native', { at: 'A' });
      await HAK.Store.flush();
    });
    r = await http('/db/query', { table: 'kv', where: { key: 'hak.e2e.native' } }, first);
    assert.equal(r.status, 200);
    assert.equal(r.json.rows.length, 1);

    // 4. Mở lại app: phiên native được nối lại, cùng công ty, cùng mã.
    await page.reload();
    await page.evaluate(() => HAK.Storage.whenReady());
    await enterApp(page);
    await page.locator('#btnLogout').waitFor();
    st = await nativeState(page);
    assert.equal(st.state, 'active');
    assert.equal(st.company, 'hak');
    assert.equal(st.session, first);

    // 5. Đổi công ty: mã mới, mã cũ chết, công ty lạ bị từ chối mà phiên hiện tại giữ nguyên.
    await switchCompany(page, 'dh');
    st = await nativeState(page);
    assert.equal(st.state, 'active');
    assert.equal(st.company, 'dh');
    assert.notEqual(st.session, first);
    assert.equal((await http('/db/native/session', undefined, first)).status, 401);
    assert.equal((await http('/db/query', { table: 'kv' }, first)).status, 401);
    const second = st.session;
    const denied = await page.evaluate(() =>
      HAK.NativeSession.activate('qn').then(
        () => 'allowed',
        (e) => 'denied:' + (e.status || e.code)
      )
    );
    assert.match(denied, /^denied:/);
    assert.equal((await http('/db/native/session', undefined, second)).status, 200);
    await page.reload();
    await page.evaluate(() => HAK.Storage.whenReady());
    await enterApp(page);
    st = await nativeState(page);
    assert.equal(st.company, 'dh');
    assert.equal(st.session, second);

    // 6. Trở về công ty ban đầu: dữ liệu cũ còn, mã trung gian bị thu hồi.
    await switchCompany(page, 'hak');
    st = await nativeState(page);
    assert.equal(st.state, 'active');
    assert.equal(st.company, 'hak');
    assert.notEqual(st.session, second);
    assert.equal((await http('/db/native/session', undefined, second)).status, 401);
    const third = st.session;
    r = await http('/db/query', { table: 'kv', where: { key: 'hak.e2e.native' } }, third);
    assert.equal(r.json.rows.length, 1);

    // 7. Đăng xuất bằng nút trên giao diện: phiên cũ không dùng lại được, màn hình đăng nhập quay lại.
    await page.locator('#btnLogout').click();
    await page.locator('#auPw').waitFor();
    st = await nativeState(page);
    assert.equal(st.saved, null);
    assert.notEqual(st.state, 'active');
    assert.equal((await http('/db/native/session', undefined, third)).status, 401);
    assert.equal((await http('/db/query', { table: 'kv' }, third)).status, 401);
    assert.equal(
      (await http('/db/tx', { ops: [{ op: 'put', table: 'kv', row: { key: 'hak.e2e.after', value: '1' } }] }, third)).status,
      401
    );

    // 8. Đăng nhập lại bình thường sau đăng xuất.
    await page.fill('#auUser', USER);
    await page.fill('#auPw', PASSWORD);
    await page.locator('#authForm button[type=submit]').click();
    await enterApp(page);
    st = await nativeState(page);
    assert.equal(st.state, 'active');
    assert.notEqual(st.session, third);
    assert.deepEqual(errors, []);
    console.log(
      'Đăng nhập native qua giao diện: sai mật khẩu, đúng công ty/quyền, mở lại, đổi A→B→A, đăng xuất thu hồi phiên, đăng nhập lại đều đạt.'
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
