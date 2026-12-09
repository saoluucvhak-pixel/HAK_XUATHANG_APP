// Nâng cấp từ bộ cài PRODUCTION 2.27.1 đã kích hoạt giấy phép thật → bộ cài ứng viên, trên máy Windows của GitHub (Edge + HAKDocs.exe thật).
//   node tools/upgrade-prod/run.cjs before   (trên app 2.27.1: kích hoạt giấy phép, tạo tài khoản + dữ liệu thử)
//   node tools/upgrade-prod/run.cjs after    (trên app ứng viên: đăng nhập, chuyển tài khoản, đăng ký giấy phép ở native, kiểm dữ liệu)
// Giấy phép lấy từ HAK_TEST_LICENSE_BUNDLE (secret của kho); chỉ giữ trong bộ nhớ, KHÔNG in ra log, không ghi ra tệp/artifact.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const phase = process.argv[2];
const installDir = process.env.HAK_INSTALL_DIR;
const evidenceDir = process.env.HAK_EVIDENCE_DIR;
const bundleB64 = (process.env.HAK_TEST_LICENSE_BUNDLE || '').trim();
assert.ok(installDir && evidenceDir, 'Thiếu HAK_INSTALL_DIR / HAK_EVIDENCE_DIR');
assert.ok(bundleB64, 'Thiếu secret HAK_TEST_LICENSE_BUNDLE: thêm secret rồi chạy lại.');
const bundle = JSON.parse(Buffer.from(bundleB64, 'base64').toString('utf8'));
const USER = 'qa_prod';
const PASSWORD = 'synthetic-upgrade-secret-1'; // mật khẩu THỬ của tài khoản thử trên máy chạy một lần
const url = pathToFileURL(path.join(installDir, 'index.html')).href;
const base = 'http://127.0.0.1:31879';
const token = () => /HAK_DOCS_TOKEN='([0-9a-f]{32})'/.exec(fs.readFileSync(path.join(installDir, 'native', 'hakdocs-token.js'), 'utf8'))[1];
const watchdog = setTimeout(
  () => {
    console.error('Quá thời gian chờ của kịch bản (watchdog 12 phút).');
    process.exit(3);
  },
  12 * 60 * 1000
);
watchdog.unref();

async function http(pathname, body, session) {
  const headers = { 'X-HAK-Client': 'documents-v1', 'X-HAK-Token': token(), 'Content-Type': 'application/json' };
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
  return { status: r.status, json };
}
const step = (text) => console.log('ĐẠT: ' + text);
async function counts(session) {
  const r = await http('/db/status', undefined, session);
  assert.equal(r.status, 200);
  return r.json.counts;
}
async function open(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.HAK && window.HAK.Storage);
  await page.evaluate(() => HAK.Storage.whenReady());
  assert.equal(await page.evaluate(() => HAK.Storage.isSqlite()), true, 'Phải chạy trên SQLite của HAKDocs');
  return { context, page, errors };
}
async function chooseCompanyIfAsked(page) {
  await Promise.race([
    page.locator('#auCos button').first().waitFor({ timeout: 60000 }),
    page.locator('#btnLogout').waitFor({ timeout: 60000 }),
  ]).catch(() => {});
  const choose = page.locator('#auCos button').first();
  if (await choose.isVisible().catch(() => false)) await choose.click();
  await page.locator('#btnLogout').waitFor({ timeout: 90000 });
  await page.evaluate(() => HAK.Storage.whenReady());
}

async function before(browser) {
  const { context, page } = await open(browser);
  // Kích hoạt trên app đã cài qua giao diện, dùng yêu cầu QA đã được cấp phép.
  await page.locator('#liCode').waitFor({ timeout: 60000 });
  await page.evaluate(
    async (b) => {
      const st = HAK.Store.get('hak.license.v1', null) || {};
      HAK.Store.set('hak.license.v1', { ...st, machine: b.machine, pending: { wire: b.wire, at: Date.now(), x: b.x, d: b.d } });
      await HAK.Store.flush();
    },
    { machine: bundle.machine, wire: bundle.wire, x: bundle.x, d: bundle.d }
  );
  await page.fill('#liCode', bundle.code);
  await page.setInputFiles('#liSetup', { name: 'HAK.haksetup', mimeType: 'application/json', buffer: Buffer.from(bundle.setup, 'utf8') });
  await page.locator('#liForm button[type=submit]').click();
  await page.locator('#liCode').waitFor({ state: 'detached', timeout: 60000 });
  const lic = await page.evaluate(() => Object.keys((HAK.Store.get('hak.license.v1', {}) || {}).licenses || {}));
  assert.ok(lic.length === 1, 'Giấy phép phải được kích hoạt ở app 2.27.1');
  step('Kích hoạt qua giao diện trên app đã cài; có đúng một giấy phép');

  // 2. Tạo tài khoản quản trị thử (cách người dùng thật làm), rồi dữ liệu thử.
  await page.locator('#auName').waitFor({ timeout: 60000 });
  await page.fill('#auName', 'Quản trị thử');
  await page.fill('#auUser', USER);
  await page.fill('#auPw', PASSWORD);
  await page.fill('#auPw2', PASSWORD);
  await page.locator('#authForm button[type=submit]').click();
  await page.locator('#auKept').waitFor({ timeout: 60000 });
  await page.check('#auKept');
  await page.click('#auNext');
  await chooseCompanyIfAsked(page);
  const companyId = await page.evaluate(() => HAK.Auth.company());
  assert.ok(companyId, 'Có công ty đang làm việc');
  const ids = ['up-1', 'up-2', 'up-3'];
  await page.evaluate(
    async ([ids, cid]) => {
      for (const id of ids) await HAK.DB.put('issued', { id, cid, kind: 'e2e', no: id, period: '2026-12' });
      HAK.Store.set('hak.e2e.upgrade', { marker: 'truoc-nang-cap' });
      await HAK.Store.flush();
    },
    [ids, companyId]
  );
  const state = { companyId, ids, tax: lic[0], counts: await counts(await page.evaluate(() => HAK.Storage.session)) };
  // License/company identifiers are needed for comparison only within this runner.
  fs.writeFileSync(path.join(process.env.HAK_DATA_DIR, 'qa-upgrade-state.json'), JSON.stringify(state), { mode: 0o600 });
  fs.writeFileSync(path.join(evidenceDir, 'before.json'), JSON.stringify({ ids, counts: state.counts }, null, 1));
  step('Tạo tài khoản và ' + ids.length + ' bản ghi thử. Đã lưu số lượng bảng để đối chiếu.');
  if (process.env.HAK_VERIFY_DEFAULT_BACKUP === '1') {
    const defaults = path.join(process.env.HAK_DATA_DIR, 'backups');
    fs.mkdirSync(defaults, { recursive: true });
    const unmanaged = path.join(defaults, 'giu-nguyen.db');
    fs.writeFileSync(unmanaged, 'fixture');
    const results = await page.evaluate(async () => {
      // Exercise the minimal status response on the already activated installer.
      delete HAK.Storage.status.dataDir;
      HAK.Backup.sqlSet({ ...HAK.Backup.sqlCfg(), dir: '', keep: 2 });
      await HAK.Store.flush();
      const backups = [];
      for (let i = 1; i <= 3; i++) {
        const r = await HAK.Backup.sqlRunNow({ name: 'HAK_SQLite_20261201-00000' + i + '.db' });
        backups.push({ integrity: r.integrity, dir: r.dir });
      }
      return backups;
    });
    assert.equal(results.length, 3);
    for (const item of results) {
      assert.equal(item.integrity, 'ok');
      assert.equal(path.resolve(item.dir), path.resolve(defaults));
    }
    assert.deepEqual(
      fs
        .readdirSync(defaults)
        .filter((name) => /^HAK_SQLite_.*\.db$/.test(name))
        .sort(),
      ['HAK_SQLite_20261201-000002.db', 'HAK_SQLite_20261201-000003.db']
    );
    assert.equal(fs.readFileSync(unmanaged, 'utf8'), 'fixture');
    step('SQLite tự chọn thư mục mặc định, kiểm toàn vẹn, xoay vòng và giữ tệp ngoài danh sách');
  }
  await context.close();
}

async function after(browser) {
  const prior = JSON.parse(fs.readFileSync(path.join(process.env.HAK_DATA_DIR, 'qa-upgrade-state.json'), 'utf8'));
  const { context, page, errors } = await open(browser);
  // Sau nâng cấp: không đòi kích hoạt lại; vào màn hình đăng nhập; chưa có kho native (bản 2.27.1 chưa có).
  assert.equal(await page.locator('#liCode').count(), 0, 'Giấy phép cũ vẫn dùng được sau nâng cấp (không đòi kích hoạt lại)');
  await page.locator('#auPw').waitFor({ timeout: 60000 });
  assert.equal(
    await page.evaluate(() => HAK.Storage.bootstrapOnly),
    false,
    'Chưa có kho native: giữ hành vi cũ cho tới lần đăng nhập quản trị đầu tiên'
  );
  await page.fill('#auUser', USER);
  await page.fill('#auPw', PASSWORD);
  await page.locator('#authForm button[type=submit]').click();
  await chooseCompanyIfAsked(page);
  let info = await page.evaluate(() => ({
    state: HAK.NativeSession.state,
    role: HAK.NativeSession.account && HAK.NativeSession.account.role,
    company: HAK.NativeSession.company,
    session: HAK.Storage.session,
  }));
  assert.equal(info.state, 'active', 'Đăng nhập quản trị đầu tiên chuyển tài khoản sang kho native');
  assert.equal(info.role, 'admin', 'Giữ vai trò quản trị cũ (không tự nâng/hạ quyền)');
  assert.equal(info.company, prior.companyId, 'Phiên native đúng công ty đã kích hoạt');
  assert.ok(fs.existsSync(path.join(process.env.HAK_DATA_DIR, 'native-credentials.bin')), 'Kho tài khoản native đã được tạo');
  step('Đăng nhập tài khoản cũ bằng mật khẩu cũ; kho native được tạo; vai trò admin; đúng công ty');

  const rows = await page.evaluate(() => HAK.DB.getAll('issued').then((r) => r.map((x) => x.id).sort()));
  for (const id of prior.ids) assert.ok(rows.includes(id), 'Dữ liệu thử còn sau nâng cấp: ' + id);
  assert.equal(await page.evaluate(() => (HAK.Store.get('hak.e2e.upgrade', null) || {}).marker), 'truoc-nang-cap');
  const licAfter = await page.evaluate(() => Object.keys((HAK.Store.get('hak.license.v1', {}) || {}).licenses || {}));
  assert.deepEqual(licAfter, [prior.tax], 'Giấy phép còn nguyên sau nâng cấp');
  const nowCounts = await counts(info.session);
  for (const [table, n] of Object.entries(prior.counts)) assert.ok(nowCounts[table] >= n, 'Số bản ghi bảng ' + table + ' không giảm');
  step('Dữ liệu, giấy phép và số bản ghi từng bảng còn nguyên sau nâng cấp');

  // Giấy phép cũ chưa có chữ ký lưu lại ở native: nạp lại đúng giấy phép HAK thật vào sổ native (xác minh Ed25519 bằng khóa production).
  const status0 = await http('/db/native/license/status', undefined, info.session);
  assert.equal(
    status0.json.enforced,
    false,
    'Trước khi đăng ký: chưa áp dụng giới hạn giấy phép ở native (giấy phép cũ do lớp ứng dụng kiểm soát)'
  );
  const reg = await http(
    '/db/native/license/register',
    {
      wire: bundle.wire,
      code: bundle.code,
      setup: bundle.setup,
      x: bundle.x,
      d: bundle.d,
      companyId: prior.companyId,
      password: PASSWORD,
      tax: prior.tax,
    },
    info.session
  );
  assert.equal(reg.status, 200, 'Đăng ký giấy phép thật ở native: ' + JSON.stringify(reg.json && reg.json.error));
  assert.equal(reg.json.tax, prior.tax);
  assert.equal(reg.json.installationId, bundle.machine);
  step('Native xác minh giấy phép bằng khóa công khai production và ghi vào sổ DPAPI');
  const bad = await http(
    '/db/native/license/register',
    {
      wire: bundle.wire,
      code: bundle.code.slice(0, -3) + 'AAA',
      setup: bundle.setup,
      x: bundle.x,
      d: bundle.d,
      companyId: prior.companyId,
      password: PASSWORD,
    },
    info.session
  );
  assert.equal(bad.status, 422, 'Mã bị sửa phải bị từ chối');
  const status1 = await http('/db/native/license/status', undefined, info.session);
  assert.equal(status1.json.enforced, true);
  assert.equal(status1.json.entries[0].state, 'ok');
  await page.evaluate(async () => {
    await HAK.DB.put('issued', { id: 'up-after', cid: HAK.Auth.company(), kind: 'e2e', no: 'up-after', period: '2026-12' });
  });
  step('Sau khi đăng ký: giấy phép còn hạn, ghi dữ liệu mới vẫn được');
  await context.close();

  // Mở lại app (cửa sổ mới): trước đăng nhập không đọc được dữ liệu nghiệp vụ; đăng nhập native; dữ liệu còn; đăng xuất thu hồi phiên.
  const again = await open(browser);
  assert.equal(await again.page.evaluate(() => HAK.Storage.bootstrapOnly), true, 'Đã có kho native: phiên khởi động bị giới hạn');
  const pre = await again.page.evaluate(() =>
    HAK.Storage.call('/db/query', { table: 'issued' }).then(
      () => 'allowed',
      (e) => 'denied:' + e.status
    )
  );
  assert.equal(pre, 'denied:403', 'Trước đăng nhập không đọc được dữ liệu nghiệp vụ');
  await again.page.fill('#auUser', USER);
  await again.page.fill('#auPw', PASSWORD);
  await again.page.locator('#authForm button[type=submit]').click();
  await chooseCompanyIfAsked(again.page);
  info = await again.page.evaluate(() => ({
    state: HAK.NativeSession.state,
    session: HAK.Storage.session,
    company: HAK.NativeSession.company,
  }));
  assert.equal(info.state, 'active');
  assert.equal(info.company, prior.companyId);
  const rows2 = await again.page.evaluate(() => HAK.DB.getAll('issued').then((r) => r.map((x) => x.id).sort()));
  for (const id of [...prior.ids, 'up-after']) assert.ok(rows2.includes(id), 'Dữ liệu còn sau khi mở lại: ' + id);
  const old = info.session;
  const finalCounts = await counts(old);
  await again.page.locator('#btnLogout').click();
  await again.page.locator('#auPw').waitFor({ timeout: 60000 });
  assert.equal((await http('/db/native/session', undefined, old)).status, 401, 'Đăng xuất: phiên cũ bị thu hồi');
  assert.equal((await http('/db/query', { table: 'issued' }, old)).status, 401);
  step('Mở lại app: chặn dữ liệu trước đăng nhập, đăng nhập native, dữ liệu còn, đăng xuất thu hồi phiên');
  assert.deepEqual(again.errors, []);
  await again.context.close();
  assert.deepEqual(errors, []);
  fs.writeFileSync(path.join(evidenceDir, 'after.json'), JSON.stringify({ ids: rows2, counts: finalCounts }, null, 1));
}

let currentPage = null;
const diagnose = async () => {
  // Chỉ in tiêu đề màn hình và thông báo lỗi hiển thị cho người dùng (không có mã, khóa, nội dung giấy phép).
  if (!currentPage) return;
  try {
    const info = await currentPage.evaluate(() => ({
      url: location.pathname.split('/').pop(),
      titles: [...document.querySelectorAll('h5,h4,[role=alert],.auth-err,#liErr')]
        .map((e) => e.textContent.trim().slice(0, 160))
        .filter(Boolean)
        .slice(0, 8),
      ids: [...document.querySelectorAll('input[id],button[id]')].map((e) => e.id).slice(0, 25),
    }));
    console.error('Màn hình hiện tại: ' + JSON.stringify(info));
  } catch (e) {
    console.error('Không đọc được màn hình hiện tại.');
  }
};
(async () => {
  const browser = await chromium.launch(
    process.env.HAK_CHROMIUM ? { executablePath: process.env.HAK_CHROMIUM, args: ['--no-sandbox'] } : {}
  );
  const originalNewContext = browser.newContext.bind(browser);
  browser.newContext = async (...a) => {
    const c = await originalNewContext(...a);
    const originalNewPage = c.newPage.bind(c);
    c.newPage = async (...b) => (currentPage = await originalNewPage(...b));
    return c;
  };
  try {
    if (phase === 'before' || phase === 'clean') await before(browser);
    else if (phase === 'after') await after(browser);
    else throw new Error('Dùng: before | clean | after');
    console.log('Pha ' + phase + ' đạt.');
  } catch (e) {
    await diagnose();
    throw e;
  } finally {
    await browser.close().catch(() => {});
  }
})().catch((e) => {
  // Không in dữ liệu giấy phép: chỉ tên lỗi, thông điệp và vài dòng ngăn xếp của chính kịch bản.
  const stack = String((e && e.stack) || '')
    .split('\n')
    .filter((l) => /upgrade-prod/.test(l))
    .slice(0, 3)
    .join(' | ');
  console.error('LỖI ' + (e && e.name) + ': ' + String(e && e.message ? e.message : e).slice(0, 1200) + (stack ? ' @ ' + stack : ''));
  process.exit(1);
});
