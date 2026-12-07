// Chuyển tài khoản A → B qua giao diện thật (HAKDocs.exe thật, kho DPAPI giả, Chromium/Edge): phiên cũ chết, bộ nhớ đệm/quyền/dữ liệu cách ly,
// đổi công ty HAK → ĐH → HAK, đăng xuất khi đang ghi, đăng nhập lại — mọi bước chờ TRẠNG THÁI THẬT (không chờ giờ cố định), có ghi thời gian từng thao tác.
//   node tools/e2e-sqlite.cjs tools/e2e-native-account-switch.cjs   (HAK_DB_EXTERNAL_TOKEN + HAK_DATA_DIR trỏ tới HAKDocs đang chạy)
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const fx = require('./native-fixture.cjs');

const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const base = process.env.HAK_DB_URL || 'http://127.0.0.1:' + Number(process.env.HAK_DB_PORT || 31879);
const dbToken = process.env.HAK_DB_EXTERNAL_TOKEN;
assert.ok(dbToken, 'Cần HAKDocs.exe thật (HAK_DB_EXTERNAL_TOKEN).');
const t0 = Date.now();
const timings = [];
const mark = (m, since) => {
  const d = since ? Date.now() - since : null;
  timings.push({ m, d });
  console.log('   [' + String(Date.now() - t0).padStart(6) + ' ms] ' + m + (d == null ? '' : ' (' + d + ' ms)'));
};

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
const sess = (page) =>
  page.evaluate(() => ({ state: HAK.NativeSession.state, company: HAK.NativeSession.company, session: HAK.Storage.session }));

async function loginUi(page, username) {
  const t = Date.now();
  await page.locator('#auPw').waitFor({ timeout: 60000 });
  await page.fill('#auUser', username);
  await page.fill('#auPw', fx.PASSWORD);
  await page.locator('#authForm button[type=submit]').click();
  // Trạng thái thật: hoặc hiện nút chọn công ty, hoặc đã vào app (có nút đăng xuất).
  await Promise.race([
    page.locator('#auCos button').first().waitFor({ timeout: 90000 }),
    page.locator('#btnLogout').waitFor({ timeout: 90000 }),
  ]);
  if (
    await page
      .locator('#auCos button')
      .first()
      .isVisible()
      .catch(() => false)
  )
    await page.locator('#auCos button').first().click();
  await page.locator('#btnLogout').waitFor({ timeout: 90000 });
  await page.evaluate(() => HAK.Storage.whenReady());
  mark('đăng nhập ' + username, t);
}
async function switchCompany(page, co) {
  const t = Date.now();
  await page.locator('#btnCompany').click();
  await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.locator('#auCos button[data-co="' + co + '"]').click()]);
  await page.evaluate(() => HAK.Storage.whenReady());
  await page.locator('#btnLogout').waitFor({ timeout: 90000 });
  mark('đổi công ty → ' + co, t);
}
async function logoutUi(page) {
  const t = Date.now();
  await page.locator('#btnLogout').click();
  await page.locator('#auPw').waitFor({ timeout: 60000 });
  mark('đăng xuất → màn hình đăng nhập', t);
}
const leaks = (page, needle) =>
  page.evaluate((n) => {
    const out = [];
    for (const st of [localStorage, sessionStorage])
      for (let i = 0; i < st.length; i++) {
        const k = st.key(i);
        if (String(st.getItem(k)).includes(n) || k.includes(n)) out.push(k);
      }
    return out;
  }, needle);

async function main() {
  const browser = await chromium.launch(
    process.env.HAK_CHROMIUM ? { executablePath: process.env.HAK_CHROMIUM, args: ['--no-sandbox'] } : {}
  );
  const errors = [];
  try {
    const page = await (await browser.newContext()).newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    await page.goto(url);
    await page.evaluate(() => HAK.Storage.whenReady());

    // 1. Tài khoản A (quản trị): ghi dữ liệu riêng và đệm cục bộ.
    await loginUi(page, 'qa_admin');
    let a = await sess(page);
    assert.equal(a.state, 'active');
    assert.match(a.session, /^native\.[0-9a-f]{64}$/);
    await page.evaluate(async () => {
      HAK.Store.set('hak.e2e.acct.a', { owner: 'A' });
      await HAK.Store.flush();
    });
    assert.equal((await http('/db/query', { table: 'kv', where: { key: 'hak.e2e.acct.a' } }, a.session)).json.rows.length, 1);
    const sessA = a.session;

    // 2. Chuyển sang tài khoản B (chỉ xem): phiên A chết, B có phiên mới, không còn dấu vết phiên A trong bộ nhớ trình duyệt.
    await logoutUi(page);
    assert.equal((await http('/db/native/session', undefined, sessA)).status, 401, 'Phiên A phải bị thu hồi sau đăng xuất');
    assert.equal((await http('/db/query', { table: 'kv' }, sessA)).status, 401);
    await loginUi(page, 'qa_viewer');
    let b = await sess(page);
    assert.equal(b.state, 'active');
    assert.notEqual(b.session, sessA);
    assert.deepEqual(await leaks(page, sessA), [], 'Không còn mã phiên A trong localStorage/sessionStorage');
    assert.equal((await http('/db/query', { table: 'kv' }, sessA)).status, 401, 'Mã cũ vẫn chết khi B đang dùng');
    const who = await http('/db/native/session', undefined, b.session);
    assert.equal(who.json.account.role, 'view');
    // B (chỉ xem) thực hiện một thao tác không được phép rồi đăng xuất ngay: sự kiện từ chối phải được ghi đủ, đúng một lần, bằng phiên B.
    const den = await page.evaluate(async () => {
      let code = null;
      try {
        await HAK.Issued.add({ id: 'nv1', type: 'PXKKVCNB', no: '1' });
      } catch (e) {
        code = e.code;
      }
      return { code, settled: await HAK.Auth.auditSettled(), d: HAK.Auth.denials() };
    });
    assert.equal(den.code, 'PERMISSION_DENIED');
    assert.equal(den.settled, true);
    assert.equal(den.d.length, 1);
    assert.equal(den.d[0].logged, true, 'Nhật ký từ chối của B phải ghi được');
    // Quyền của B: không ghi được; quyền của A không thừa hưởng.
    const wr = await http(
      '/db/tx',
      { ops: [{ op: 'put', table: 'kv', row: { key: 'hak.e2e.acct.b', val: '1', updated_at: 1 } }] },
      b.session
    );
    assert.equal(wr.status, 403, 'Người xem không được ghi (' + wr.status + ')');
    const permB = await page.evaluate((r) => HAK.Permissions.can(r, 'templates.manage'), who.json.account.role);
    assert.equal(permB, false);
    // Bộ đệm giao diện không giữ dữ liệu cũ của A dưới danh nghĩa B (tài khoản đang đăng nhập đúng B).
    assert.equal(await page.evaluate(() => (HAK.Auth.current && HAK.Auth.current() ? HAK.Auth.current().username : null)), 'qa_viewer');

    // 3. Đổi công ty HAK → ĐH → HAK dưới tài khoản B (nếu B có quyền hai công ty) hoặc qua A; mỗi lần mã phiên đổi và mã trung gian chết.
    await logoutUi(page);
    await loginUi(page, 'qa_admin');
    const hakSess = (await sess(page)).session;
    await switchCompany(page, 'dh');
    const dhSess = (await sess(page)).session;
    assert.notEqual(dhSess, hakSess);
    assert.equal((await http('/db/native/session', undefined, hakSess)).status, 401);
    await switchCompany(page, 'hak');
    const hak2 = (await sess(page)).session;
    assert.notEqual(hak2, dhSess);
    assert.equal((await http('/db/native/session', undefined, dhSess)).status, 401);
    assert.equal((await sess(page)).company, 'hak');

    // 4. Đăng xuất KHI ĐANG GHI: không treo, phiên chết, dữ liệu hoặc có đủ hoặc không có (không ghi nửa chừng).
    const big = 'x'.repeat(200000);
    await page.evaluate((v) => {
      for (let i = 0; i < 20; i++) HAK.Store.set('hak.e2e.inflight.' + i, { n: i, v });
      window.__flush = HAK.Store.flush().then(
        () => 'ok',
        (e) => 'err:' + (e && (e.status || e.code || e.message))
      );
    }, big);
    const tl = Date.now();
    await page.locator('#btnLogout').click();
    await page.locator('#auPw').waitFor({ timeout: 60000 });
    mark('đăng xuất khi đang ghi → màn hình đăng nhập (không treo)', tl);
    assert.ok(Date.now() - tl < 60000, 'Đăng xuất khi đang ghi không được chờ vô hạn');
    assert.equal((await http('/db/query', { table: 'kv' }, hak2)).status, 401, 'Phiên đang ghi phải bị thu hồi');
    assert.deepEqual(errors, [], 'Không có lỗi script khi đăng xuất lúc đang ghi');

    // 5. Đăng nhập lại: dữ liệu ghi dở nhất quán (mỗi khóa hoặc đủ nội dung hoặc không có), không lẫn bản hỏng.
    await loginUi(page, 'qa_admin');
    const after = await sess(page);
    assert.notEqual(after.session, hak2);
    const rows = (await http('/db/query', { table: 'kv', where: {} }, after.session)).json.rows.filter((r) =>
      r.key.startsWith('hak.e2e.inflight.')
    );
    for (const r of rows) assert.ok(String(r.val).length >= 200000, 'Khóa ' + r.key + ' ghi thiếu nội dung');
    mark('khóa ghi dở còn lại sau đăng nhập lại: ' + rows.length + '/20 (đủ nội dung)');
    assert.equal(
      (await http('/db/query', { table: 'kv', where: { key: 'hak.e2e.acct.a' } }, after.session)).json.rows.length,
      1,
      'Dữ liệu của A còn nguyên'
    );
    // Bản ghi nhật ký từ chối của B còn đủ và đúng một sau khi đã đăng xuất / đổi tài khoản / đổi công ty (đọc bằng phiên mới của A).
    const denRows = (
      await http('/db/query', { table: 'audit_log', where: { entity: 'auth', action: 'PERMISSION_DENIED' } }, after.session)
    ).json.rows.filter((r) => r.actor === 'qa_viewer' && /seq=1$/.test(r.after || ''));
    assert.equal(denRows.length, 1, 'Đúng 1 bản ghi từ chối của qa_viewer, thực tế ' + denRows.length);
    // 6. Đăng xuất khi phiên đã bị thu hồi NƠI KHÁC và còn lần ghi dở (sẽ bị 401): màn hình đăng nhập vẫn phải hiện, không treo ở "Đang đăng xuất…"
    //    (lỗi thật đã gặp ở e2e BKLS bước 6: reloadAfterWrites chờ ghi không bao giờ thành công).
    await http('/db/native/logout', {}, after.session);
    await page.evaluate(() => {
      HAK.Store.set('hak.e2e.stale.write', { n: 1 });
    });
    const ts = Date.now();
    await page.locator('#btnLogout').click();
    await page.locator('#auPw').waitFor({ timeout: 60000 });
    mark('đăng xuất khi phiên đã thu hồi và còn ghi dở → màn hình đăng nhập (không treo)', ts);
    assert.ok(Date.now() - ts < 60000);
    assert.deepEqual(errors, []);
    console.log(
      'Chuyển tài khoản qua giao diện: A→B→A, đổi công ty hak→dh→hak, đăng xuất khi đang ghi, phiên cũ bị thu hồi, đệm/quyền cách ly đều đạt.'
    );
    console.log('Thời gian: ' + timings.map((x) => x.m + (x.d == null ? '' : '=' + x.d + 'ms')).join('; '));
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
