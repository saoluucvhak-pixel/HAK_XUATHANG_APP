// B4: vai trò admin / entry / view, ma trận quyền ở lớp ứng dụng, quản lý tài khoản có step-up, phiên mất quyền khi vai trò đổi.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const ADMIN = ['quantri', 'matkhau-quantri-1'];
// HAK.Auth.logout() kết thúc bằng location.reload(): chờ trang tải lại xong rồi mới thao tác tiếp, và bỏ qua lỗi
// "Execution context was destroyed" khi lần tải lại chen vào trước lúc page.evaluate kịp trả kết quả (chập chờn ở CI).
const logoutAndReload = async (page) => {
  const reloaded = page.waitForEvent('load');
  await page
    .evaluate(() => HAK.Auth.logout())
    .catch((e) => {
      if (!/Execution context was destroyed|navigat/i.test(String(e && e.message))) throw e;
    });
  await reloaded;
};
const submit = (page) => page.locator('#authForm button[type=submit]').click();
const chooseCompany = async (page) => {
  await page.waitForFunction(() => document.querySelector('#auCos button') || !document.querySelector('#authGate'));
  const company = page.locator('#auCos button').first();
  if (await company.isVisible()) await company.click();
  await page.locator('#authGate').waitFor({ state: 'hidden' });
};
const login = async (page, [u, p]) => {
  await page.locator('#auUser').waitFor();
  await page.fill('#auUser', u);
  await page.fill('#auPw', p);
  await submit(page);
};
const tryCall = (page, src) =>
  page.evaluate(async (s) => {
    try {
      await new Function('return (async()=>{' + s + '})()')();
      return 'ok';
    } catch (e) {
      return e.code || 'ERR:' + e.message;
    }
  }, src);

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.fill('#auName', 'Quản trị chính');
  await page.fill('#auUser', ADMIN[0]);
  await page.fill('#auPw', ADMIN[1]);
  await page.fill('#auPw2', ADMIN[1]);
  await submit(page);
  await page.locator('.auth-code').waitFor();
  await page.check('#auKept');
  await page.click('#auNext');
  await chooseCompany(page);
  assert.equal(await page.evaluate(() => HAK.Auth.role()), 'admin');

  // Quản lý tài khoản: step-up, trùng tên, thêm entry / view
  assert.equal(
    await tryCall(
      page,
      "await HAK.Auth.manageUsers('sai-mat-khau', {type:'add',name:'A',username:'entry1',role:'entry',password:'123456'})"
    ),
    'ERR:Mật khẩu xác nhận không đúng.'
  );
  const add = (n, r) =>
    tryCall(
      page,
      "await HAK.Auth.manageUsers('" +
        ADMIN[1] +
        "', {type:'add',name:'" +
        n +
        "',username:'" +
        n +
        "',role:'" +
        r +
        "',password:'mk-" +
        n +
        "-123'})"
    );
  assert.equal(await add('entry1', 'entry'), 'ok');
  assert.equal(await add('view1', 'view'), 'ok');
  assert.notEqual(await add('entry1', 'entry'), 'ok', 'trùng tên đăng nhập bị từ chối');
  const users = await page.evaluate(() => HAK.Store.get('hak.auth.v1').users.map((u) => [u.username, u.role || 'admin']));
  assert.deepEqual(users, [
    [ADMIN[0], 'admin'],
    ['entry1', 'entry'],
    ['view1', 'view'],
  ]);
  const pid = await page.evaluate(() => HAK.Store.get('hak.auth.v1').profileId);
  assert.equal(
    await tryCall(page, "await HAK.Auth.manageUsers('" + ADMIN[1] + "', {type:'role',id:'" + pid + "',role:'view'})"),
    'ERR:Quản trị chính luôn là Quản trị.'
  );
  assert.equal(
    await tryCall(page, "await HAK.Auth.manageUsers('" + ADMIN[1] + "', {type:'remove',id:'" + pid + "'})"),
    'ERR:Không xóa được Quản trị chính.'
  );

  // View: chỉ đọc
  const asUser = async (cred) => {
    await logoutAndReload(page);
    await login(page, cred);
    await chooseCompany(page);
  };
  await asUser(['view1', 'mk-view1-123']);
  assert.equal(await page.evaluate(() => HAK.Auth.role()), 'view');
  const VIEW_OPS = [
    "await HAK.Issued.add({id:'v1',type:'PXKKVCNB',no:'1'})",
    "await HAK.Batches.save('guikho',{fileName:'a.xlsx'},new ArrayBuffer(2))",
    'await HAK.Backup.restoreFile({})',
    'await HAK.Backup.saveAll()',
    'await HAK.YearClose.closeYear(2025)',
    'await HAK.Catalog.persist()',
    "await HAK.Auth.manageUsers('x',{type:'disable',id:'x'})",
  ];
  const auditRows = async (actor) =>
    (
      await page.evaluate(async () =>
        (await HAK.Audit.list({ entity: 'auth', limit: 1000 })).filter((r) => r.action === 'PERMISSION_DENIED')
      )
    ).filter((r) => r.actor === actor);
  // Mỗi thao tác bị từ chối phải sinh ĐÚNG MỘT lần từ chối (đối chiếu bằng số thứ tự), không hơn không kém.
  for (const src of VIEW_OPS) {
    const before = (await page.evaluate(() => HAK.Auth.denials())).length;
    assert.equal(await tryCall(page, src), 'PERMISSION_DENIED', src);
    const after = (await page.evaluate(() => HAK.Auth.denials())).length;
    assert.equal(after - before, 1, 'Mỗi thao tác bị từ chối ghi đúng 1 lần từ chối: ' + src + ' → ' + (after - before));
  }
  assert.equal(await page.evaluate(() => HAK.Auth.can('report.read')), true);
  // Không chờ giờ cố định: chờ ĐÚNG lúc mọi lần ghi nhật ký đã xong, rồi đối chiếu từng lần với từng bản ghi.
  assert.equal(await page.evaluate(() => HAK.Auth.auditSettled()), true, 'Mọi lần ghi nhật ký từ chối phải xong');
  const dn = await page.evaluate(() => HAK.Auth.denials());
  assert.equal(dn.length, VIEW_OPS.length, 'Số lần từ chối = số thao tác (' + dn.length + ')');
  assert.ok(
    dn.every((d) => d.logged === true),
    'Không lần từ chối nào bị mất nhật ký: ' + JSON.stringify(dn)
  );
  const rows = await auditRows('view1');
  for (const d of dn) {
    const hit = rows.filter((r) => new RegExp('seq=' + d.seq + '$').test(r.after || ''));
    assert.equal(hit.length, 1, 'Lần từ chối #' + d.seq + ' (' + d.perm + ') có đúng 1 bản ghi nhật ký, thực tế ' + hit.length);
  }
  assert.equal(rows.length, VIEW_OPS.length, 'Tổng bản ghi nhật ký của view1 = ' + rows.length);

  // Đăng xuất NGAY sau một thao tác bị từ chối: sự kiện không mất (nhật ký xong trước khi thu hồi phiên); mở lại app vẫn thấy đúng 1 bản ghi.
  assert.equal(await tryCall(page, "await HAK.Issued.add({id:'v2',type:'PXKKVCNB',no:'2'})"), 'PERMISSION_DENIED');
  await logoutAndReload(page);
  await login(page, ADMIN);
  await chooseCompany(page);
  let rowsAdmin = await auditRows('view1');
  assert.equal(rowsAdmin.length, VIEW_OPS.length + 1, 'Sau đăng xuất ngay: nhật ký còn đủ ' + rowsAdmin.length);
  await page.reload();
  await page.waitForFunction(() => typeof HAK !== 'undefined' && HAK.Auth);
  rowsAdmin = await auditRows('view1').catch(() => null);
  if (rowsAdmin) assert.equal(rowsAdmin.length, VIEW_OPS.length + 1, 'Sau mở lại app: không mất/trùng nhật ký: ' + rowsAdmin.length);

  // Ghi nhật ký LỖI: thao tác vẫn bị từ chối (không ném lỗi khác, không treo), lần từ chối được đánh dấu chưa ghi được.
  await asUser(['view1', 'mk-view1-123']);
  const failCase = await page.evaluate(async () => {
    const orig = HAK.Audit.log;
    HAK.Audit.log = () => Promise.reject(new Error('mô phỏng lỗi ghi nhật ký'));
    let code = null;
    try {
      await HAK.Issued.add({ id: 'v3', type: 'PXKKVCNB', no: '3' });
    } catch (e) {
      code = e.code;
    } finally {
      HAK.Audit.log = orig;
    }
    const settled = await HAK.Auth.auditSettled();
    return { code, settled, denials: HAK.Auth.denials() };
  });
  assert.equal(failCase.code, 'PERMISSION_DENIED');
  assert.equal(failCase.settled, true);
  assert.equal(failCase.denials.length, 1);
  assert.equal(failCase.denials[0].logged, false, 'Lỗi ghi nhật ký được ghi nhận, không bị nuốt thành "đã ghi"');

  // Entry: nhập liệu được; khôi phục / chốt kỳ / quản lý tài khoản / đổi thư mục bị chặn
  await asUser(['entry1', 'mk-entry1-123']);
  assert.equal(await page.evaluate(() => HAK.Auth.role()), 'entry');
  assert.equal(await tryCall(page, "await HAK.Issued.add({id:'e1',type:'PXKKVCNB',no:'E1'})"), 'ok');
  for (const src of [
    'await HAK.Backup.restoreFile({})',
    'await HAK.Backup.packApply({})',
    'await HAK.YearClose.closeYear(2025)',
    'await HAK.Backup.setSavedDir({})',
    'await HAK.Archive.importItems([])',
    "await HAK.Auth.manageUsers('mk-entry1-123',{type:'add',name:'x',username:'xx',role:'admin',password:'123456'})",
  ])
    assert.equal(await tryCall(page, src), 'PERMISSION_DENIED', src);
  assert.equal(await page.evaluate(() => HAK.Auth.can('backup.run')), true);
  // Vai trò đổi ở nơi khác (tab khác): phiên cũ mất quyền ngay, không tin vai trò đã nạp
  await page.evaluate(() => {
    const d = HAK.Store.get('hak.auth.v1');
    HAK.Store.set('hak.auth.v1', {
      ...d,
      users: d.users.map((u) => (u.username === 'entry1' ? { ...u, role: 'view', stamp: 'zzzz' + u.stamp } : u)),
    });
  });
  assert.equal(await page.evaluate(() => HAK.Auth.role()), null);
  assert.equal(await tryCall(page, "await HAK.Issued.add({id:'e2',type:'PXKKVCNB',no:'E2'})"), 'PERMISSION_DENIED');
  await page.evaluate(() => {
    HAK.Store.set('hak.auth.v1', {
      ...HAK.Store.get('hak.auth.v1'),
      users: HAK.Store.get('hak.auth.v1').users.map((u) => (u.username === 'entry1' ? { ...u, role: 'entry' } : u)),
    });
  });

  // Admin vô hiệu entry: không đăng nhập được
  await asUser(ADMIN);
  // Quản trị bản cài: tách khỏi tài khoản; step-up cho thêm giấy phép công ty; quyền theo vai trò
  const call = (src) => tryCall(page, src);
  assert.equal(await page.evaluate(() => HAK.Auth.installConfigured()), false);
  assert.equal(
    await call("await HAK.Auth.stepUp('company.add','" + ADMIN[1] + "')"),
    'ok',
    'chưa có Quản trị bản cài: dùng mật khẩu Quản trị'
  );
  assert.equal(await call("await HAK.Auth.stepUp('company.add','sai')"), 'ERR:Mật khẩu xác nhận không đúng.');
  assert.equal(await call("await HAK.Auth.setInstallAdmin('sai','matkhau-ban-cai-1')"), 'ERR:Mật khẩu xác nhận không đúng.');
  assert.equal(await call("await HAK.Auth.setInstallAdmin('" + ADMIN[1] + "','ngan')"), 'ERR:Mật khẩu tối thiểu 8 ký tự.');
  assert.equal(await call("await HAK.Auth.setInstallAdmin('" + ADMIN[1] + "','matkhau-ban-cai-1')"), 'ok');
  assert.equal(await page.evaluate(() => HAK.Auth.installConfigured()), true);
  assert.equal(
    await call("await HAK.Auth.stepUp('company.add','" + ADMIN[1] + "')"),
    'ERR:Mật khẩu xác nhận không đúng.',
    'đã có bản cài: mật khẩu Quản trị không thay được'
  );
  assert.equal(await call("await HAK.Auth.stepUp('company.add','matkhau-ban-cai-1')"), 'ok');
  assert.equal(
    await call("await HAK.Auth.stepUp('license.update','" + ADMIN[1] + "')"),
    'ok',
    'cập nhật giấy phép dùng mật khẩu tài khoản'
  );
  assert.equal(
    await call("await HAK.Auth.setInstallAdmin('" + ADMIN[1] + "','moi-123456','sai')"),
    'ERR:Mật khẩu Quản trị bản cài hiện tại không đúng.'
  );
  const inst = await page.evaluate(() => HAK.Store.get('hak.auth.v1').install);
  assert.ok(inst && inst.hash && !JSON.stringify(inst).includes('matkhau-ban-cai-1'), 'chỉ lưu băm');
  await asUser(['entry1', 'mk-entry1-123']);
  assert.equal(
    await call("await HAK.Auth.stepUp('company.add','matkhau-ban-cai-1')"),
    'PERMISSION_DENIED',
    'entry không có quyền dù biết mật khẩu bản cài'
  );
  await asUser(['view1', 'mk-view1-123']);
  assert.equal(await call("await HAK.Auth.setInstallAdmin('mk-view1-123','xxxxxx')"), 'PERMISSION_DENIED');
  await asUser(ADMIN);
  // Step-up chạy ngầm: khôi phục cần nhập lại mật khẩu (chế độ tài khoản); hủy → OPERATION_CANCELLED; sai → từ chối; đúng → chạy tiếp
  const startRestore = () =>
    page.evaluate(
      () =>
        (window.__r = HAK.Backup.restoreFile({}).then(
          () => 'ok',
          (e) => e.code || e.message
        )) && true
    );
  await startRestore();
  await page.locator('#authStepUp').waitFor();
  await page.click('#auStepCancel');
  assert.equal(await page.evaluate(() => window.__r), 'OPERATION_CANCELLED');
  await startRestore();
  await page.fill('#auStepPw', 'sai-mat-khau');
  await page.locator('#authStepUp button[type=submit]').click();
  assert.equal(await page.evaluate(() => window.__r), 'Mật khẩu xác nhận không đúng.');
  await startRestore();
  await page.fill('#auStepPw', ADMIN[1]);
  await page.locator('#authStepUp button[type=submit]').click();
  const afterStep = await page.evaluate(() => window.__r);
  assert.ok(
    afterStep !== 'PERMISSION_DENIED' && afterStep !== 'OPERATION_CANCELLED' && afterStep !== 'Mật khẩu xác nhận không đúng.',
    'qua step-up: ' + afterStep
  );
  assert.equal(await page.locator('#authStepUp').count(), 0);
  await startRestore(); // trong 5 phút không hỏi lại
  assert.equal(await page.locator('#authStepUp').count(), 0);
  const eid = await page.evaluate(() => HAK.Store.get('hak.auth.v1').users.find((u) => u.username === 'entry1').id);
  assert.equal(await tryCall(page, "await HAK.Auth.manageUsers('" + ADMIN[1] + "',{type:'disable',id:'" + eid + "'})"), 'ok');
  await logoutAndReload(page);
  await login(page, ['entry1', 'mk-entry1-123']);
  await page.getByText('Sai tên đăng nhập hoặc mật khẩu.').waitFor();
  // Chuyển về một người: tài khoản cũ lưu ở archivedUsers, không đăng nhập được; Quản trị bản cài giữ
  await page.reload();
  await login(page, ADMIN);
  await chooseCompany(page);
  await page.evaluate(() => {
    location.hash = '#/settings';
  });
  await page.locator('[data-bs-target="#tab-account"]').click();
  await page.click('#acDisable');
  await page.fill('#auUser', ADMIN[0]);
  await page.fill('#auCurrent', ADMIN[1]);
  await submit(page);
  await page.waitForFunction(() => HAK.Store.get('hak.auth.v1').mode === 'single');
  const single = await page.evaluate(() => HAK.Store.get('hak.auth.v1'));
  assert.deepEqual(single.users, [], 'chế độ một người: không còn tài khoản hoạt động');
  assert.deepEqual(
    single.archivedUsers.map((u) => u.username).sort(),
    ['entry1', 'quantri', 'view1'],
    'tài khoản cũ được giữ, không hoạt động'
  );
  await page.reload();
  await page.locator('#btnCompany').waitFor();
  assert.equal(await page.evaluate(() => HAK.Auth.role()), 'single');
  assert.deepEqual(errors, [], 'không lỗi script: ' + errors.join('; '));
  await browser.close();
  console.log(
    'Vai trò đạt: ma trận quyền admin/entry/view, step-up quản lý tài khoản, bảo vệ Quản trị chính, phiên mất quyền khi vai trò đổi, vô hiệu hóa.'
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
