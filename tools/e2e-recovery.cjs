// HAKR1 pha 2/3: khôi phục mật khẩu quản trị bằng phản hồi do "người cấp phép" (bản mô phỏng, KHÓA THỬ) ký. Cờ capability BẬT ở đây;
// mặc định app TẮT. Kiểm: công ty + bản cài, phát lại, chéo phạm vi, hết hạn, khóa lạ, HAKA4, hủy / lỗi trước commit, khóa thử sai, cờ tắt, hết hạn + khóa vẫn khôi phục được nhưng không ghi được.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const R = require('./hakr1-ref.cjs');
const { keyFromSeed, SEED, fix } = require('./hakr1-make-vectors.cjs');

const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const K = keyFromSeed(SEED);
const PUB = { kty: 'OKP', crv: 'Ed25519', x: R.b64u(K.rawPub) };
const OTHER = keyFromSeed(Buffer.from('HAKR1-OTHER-TEST-KEY-NOT-PINNED!'.slice(0, 32), 'utf8'));
const ADMIN = ['quantri', 'matkhau-quantri-1'];
const MST = '0401447476';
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
const sign = (wire, o = {}) => {
  const iat = o.iat ?? Math.floor(Date.now() / 1000);
  return R.signGrant({
    privateKey: (o.key || K).privateKey,
    rawPub: (o.key || K).rawPub,
    requestWire: wire,
    gid: o.gid || fix('gid-' + Math.random(), 16),
    iat,
    exp: o.exp ?? iat + 900,
  });
};
const call = (page, src) =>
  page.evaluate(async (s) => {
    try {
      const v = await new Function('return (async()=>{' + s + '})()')();
      return v === undefined ? 'ok' : v;
    } catch (e) {
      return 'ERR:' + e.message;
    }
  }, src);
async function open(browser, { flag = true } = {}) {
  const context = await browser.newContext();
  await context.addInitScript(
    ({ pub, flag: f }) => {
      const def = (k, v) => {
        try {
          Object.defineProperty(window, k, { value: v, writable: false, configurable: false });
        } catch (e) {
          /* đã đặt */
        }
      };
      def('HAK_RECOVERY_PUB', pub);
      if (f) def('HAK_RECOVERY_V1', true);
    },
    { pub: PUB, flag }
  );
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { context, page, errors };
}
const chooseCompany = async (page) => {
  await page.waitForFunction(() => document.querySelector('#auCos button') || !document.querySelector('#authGate'));
  const c = page.locator('#auCos button').first();
  if (await c.isVisible()) await c.click();
  await page.locator('#authGate').waitFor({ state: 'hidden' });
};
async function setup(page, expired = false) {
  await page.goto(url);
  await page.fill('#auName', 'Quản trị');
  await page.fill('#auUser', ADMIN[0]);
  await page.fill('#auPw', ADMIN[1]);
  await page.fill('#auPw2', ADMIN[1]);
  await submit(page);
  await page.locator('.auth-code').waitFor();
  await page.check('#auKept');
  await page.click('#auNext');
  await chooseCompany(page);
  // Giấy phép và công ty cùng MST (dữ liệu thử), rồi mở lại app như người dùng thật
  await page.evaluate(
    async ([mst, expired]) => {
      const nowS = Math.floor(Date.now() / 1000);
      const company = { TenCty: 'Công ty Thử', DiaChi: 'Đ/c thử', MST: mst, SDT: '0911000111', MaHS: '4401220090' };
      HAK.Config.data.companies = [
        { id: 'hak', name: 'Công ty Thử', short: 'Thử', tax: mst, address: 'Đ/c thử', phone: '0911000111', maHs: '4401220090' },
      ];
      HAK.Config.save();
      const machine = await HAK.License.ensureMachine();
      HAK.Store.set('hak.license.v1', {
        machine,
        required: true,
        licenses: {
          [mst]: {
            tax: mst,
            name: 'Công ty Thử',
            company,
            issuedAt: nowS - 10,
            expiresAt: expired ? nowS - 86400 : nowS + 86400 * 30,
            at: Date.now(),
          },
        },
      });
      await HAK.Store.flush();
    },
    [MST, expired]
  );
}
async function toForgot(page) {
  await logoutAndReload(page);
  await page.locator('#auForgot').waitFor();
  await page.click('#auForgot');
}
const login = async (page, [u, p]) => {
  await page.fill('#auUser', u);
  await page.fill('#auPw', p);
  await submit(page);
};

(async () => {
  const browser = await chromium.launch();
  try {
    // ---- Cờ TẮT (mặc định): không có đường khôi phục HAKR1 ----
    {
      const { context, page, errors } = await open(browser, { flag: false });
      await setup(page);
      await toForgot(page);
      assert.equal(await page.locator('#auRec1').count(), 0, 'cờ tắt: không có nút');
      assert.equal(await page.evaluate(() => HAK.Auth.recoveryAvailable()), false);
      assert.match(await call(page, "await HAK.Auth.recoveryRequest('company',{})"), /chưa được bật/);
      assert.deepEqual(errors, []);
      await context.close();
    }

    const { context, page, errors } = await open(browser);
    await setup(page);
    await page.reload(); // phiên còn hiệu lực: mở thẳng app với giấy phép đã nạp
    await chooseCompany(page);
    const acct = await page.evaluate(() => HAK.Store.get('hak.auth.v1').users[0].id);
    const usersBefore = await page.evaluate(() =>
      JSON.stringify(HAK.Store.get('hak.auth.v1').users.map((u) => [u.id, u.username, u.role]))
    );
    const licBefore = await page.evaluate(() => JSON.stringify(HAK.Store.get('hak.license.v1').licenses));

    // Quản trị bản cài (để có phạm vi install)
    assert.equal(await call(page, "await HAK.Auth.setInstallAdmin('" + ADMIN[1] + "','matkhau-ban-cai-1')"), 'ok');

    // ---- 1) Quản trị công ty: đường UI đầy đủ ----
    await toForgot(page);
    await page.click('#auRec1');
    await page.locator('#auR1Mst').waitFor();
    assert.equal(await page.locator('#auR1Acct option').count(), 1);
    await submit(page);
    await page.locator('#auR1Req').waitFor();
    const reqC = await page.locator('#auR1Req').inputValue();
    assert.equal(R.parseRequest(reqC).body.scope, 'company');
    assert.equal(R.parseRequest(reqC).body.mst, MST);
    assert.equal(R.parseRequest(reqC).body.acct, acct, 'mã nội bộ, không phải tên đăng nhập');
    assert.ok(!reqC.includes(Buffer.from(ADMIN[0]).toString('base64url')), 'không lộ tên đăng nhập');
    // Phản hồi sai trước: mã kích hoạt HAKA4, khóa lạ, hết hạn, mật khẩu yếu — KHÔNG làm mất khả năng dùng phản hồi đúng
    const fillGrant = async (g, pw, repeated = pw) => {
      await page.fill('#auCode', g);
      await page.fill('#auPw', pw);
      await page.fill('#auPw2', repeated);
      await submit(page);
    };
    await fillGrant('HAKA4.AAAA', 'matkhau-moi-12345');
    await page.getByText('không dùng để đặt lại mật khẩu').waitFor();
    await fillGrant(sign(reqC, { key: OTHER }), 'matkhau-moi-12345');
    await page.getByText('không do HAK cấp').first().waitFor();
    const nowS = Math.floor(Date.now() / 1000);
    await fillGrant(sign(reqC, { iat: nowS - 2000, exp: nowS - 1100 }), 'matkhau-moi-12345');
    await page.getByText('đã hết hạn').waitFor();
    const good = sign(reqC, { gid: fix('gid-good-company', 16) });
    await fillGrant(good, 'ngan'); // mật khẩu yếu: hủy trước commit
    await page.getByText('tối thiểu 8 ký tự').waitFor();
    assert.equal(await page.evaluate(() => HAK.Store.get('hak.auth.v1').recovery.consumed.length), 0, 'chưa tiêu thụ');
    await fillGrant(good, 'matkhau-moi-12345', 'lap-lai-khong-khop');
    await page.getByText('Hai lần nhập mật khẩu không khớp.').waitFor();
    const beforeExpiry = await page.evaluate(() => HAK.Store.get('hak.auth.v1'));
    const issuedAt = Math.floor(Date.now() / 1000);
    const expiring = sign(reqC, { iat: issuedAt - 899, exp: issuedAt + 1 });
    const late = await page.evaluate(
      async ([wire, now]) => {
        const originalClock = HAK.License.clockCheck;
        let checks = 0;
        HAK.License.clockCheck = () => ({ now: ++checks === 1 ? now : now + 2, anomaly: false });
        try {
          await HAK.Auth.recoveryCommit('company', wire, 'matkhau-moi-12345');
          return '';
        } catch (error) {
          return error.message;
        } finally {
          HAK.License.clockCheck = originalClock;
        }
      },
      [expiring, issuedAt]
    );
    assert.match(late, /đã hết hạn/, 'kiểm lại hạn phản hồi trước khi ghi mật khẩu');
    assert.deepEqual(await page.evaluate(() => HAK.Store.get('hak.auth.v1')), beforeExpiry, 'giữ credential, pending và mã đã dùng');
    await fillGrant(good, 'matkhau-moi-12345');
    await page.locator('#auForgot').waitFor();
    const afterC = await page.evaluate(() => HAK.Store.get('hak.auth.v1'));
    assert.deepEqual(afterC.recovery.consumed, [fix('gid-good-company', 16)], 'đã tiêu thụ đúng gid');
    assert.equal(afterC.recovery.pending.company, undefined, 'pending đã bỏ');
    assert.equal(JSON.stringify(afterC.users.map((u) => [u.id, u.username, u.role])), usersBefore, 'không đổi tài khoản / vai trò');
    assert.equal(await page.evaluate(() => JSON.stringify(HAK.Store.get('hak.license.v1').licenses)), licBefore, 'không đổi giấy phép');
    await login(page, [ADMIN[0], ADMIN[1]]);
    await page.getByText('Sai tên đăng nhập hoặc mật khẩu.').waitFor();
    await login(page, [ADMIN[0], 'matkhau-moi-12345']);
    await chooseCompany(page);
    assert.equal(await page.evaluate(() => HAK.Auth.role()), 'admin');
    const audit1 = await page.evaluate(async () => (await HAK.Audit.list({ entity: 'auth' })).map((r) => r.action));
    assert.ok(audit1.includes('AUTH_RESET') && audit1.includes('RECOVERY_REQUESTED') && audit1.includes('RECOVERY_REJECTED'));

    // ---- 2) Phát lại / yêu cầu cũ ----
    assert.match(
      await call(page, "await HAK.Auth.recoveryCommit('company'," + JSON.stringify(good) + ",'matkhau-khac-12345')"),
      /không thuộc yêu cầu khôi phục đang chờ/
    );
    assert.equal(await page.evaluate(() => HAK.Store.get('hak.auth.v1').recovery.consumed.length), 1);

    // ---- 3) Chéo phạm vi hai chiều + hai yêu cầu cùng lúc ----
    const reqC2 = await page.evaluate(([m, a]) => HAK.Auth.recoveryRequest('company', { mst: m, acct: a }), [MST, acct]);
    const reqI = await page.evaluate(() => HAK.Auth.recoveryRequest('install', {}));
    assert.equal(R.parseRequest(reqI).body.scope, 'install');
    assert.equal(R.parseRequest(reqI).body.mst, undefined);
    const gC2 = sign(reqC2),
      gI = sign(reqI);
    assert.match(
      await call(page, "await HAK.Auth.recoveryCommit('install'," + JSON.stringify(gC2) + ",'matkhau-khac-12345')"),
      /không thuộc yêu cầu khôi phục đang chờ/,
      'phản hồi công ty vào bản cài'
    );
    assert.match(
      await call(page, "await HAK.Auth.recoveryCommit('company'," + JSON.stringify(gI) + ",'matkhau-khac-12345')"),
      /không thuộc yêu cầu khôi phục đang chờ/,
      'phản hồi bản cài vào công ty'
    );
    const reqC3 = await page.evaluate(([m, a]) => HAK.Auth.recoveryRequest('company', { mst: m, acct: a }), [MST, acct]); // thay thế yêu cầu cũ
    assert.match(
      await call(page, "await HAK.Auth.recoveryCommit('company'," + JSON.stringify(gC2) + ",'matkhau-khac-12345')"),
      /không thuộc yêu cầu khôi phục đang chờ/,
      'phản hồi của yêu cầu cũ'
    );
    assert.notEqual(reqC3, reqC2);

    // ---- 4) Quản trị bản cài: đặt mật khẩu mới; mật khẩu cũ không còn; chỉ đổi đúng phạm vi ----
    assert.equal(await call(page, "await HAK.Auth.recoveryCommit('install'," + JSON.stringify(gI) + ",'matkhau-ban-cai-moi-2')"), 'ok');
    assert.match(await call(page, "await HAK.Auth.stepUp('company.add','matkhau-ban-cai-1')"), /Mật khẩu xác nhận không đúng/);
    assert.equal(await call(page, "await HAK.Auth.stepUp('company.add','matkhau-ban-cai-moi-2')"), 'ok');
    const finalState = await page.evaluate(() => HAK.Store.get('hak.auth.v1'));
    assert.equal(finalState.recovery.consumed.length, 2);
    assert.ok(finalState.recovery.pending.company, 'yêu cầu công ty còn chờ không bị đụng tới');
    assert.equal(await page.evaluate(() => HAK.Store.get('hak.auth.v1').users.length), 1);

    // ---- 5) Khóa thử sai: 5 phản hồi sai liên tiếp bị khóa; ghi RECOVERY_REJECTED ----
    let last = '';
    for (let i = 0; i < 6; i++) last = await call(page, "await HAK.Auth.recoveryVerify('company','HAKRA1.rac" + i + "')");
    assert.match(last, /Sai nhiều lần/);
    assert.deepEqual(errors, [], 'không lỗi script: ' + errors.join('; '));
    await context.close();
    // ---- TC-54: khôi phục khi tài khoản bị khóa thử sai VÀ giấy phép đã hết hạn: khôi phục hợp lệ, nhưng KHÔNG mở lại quyền ghi nghiệp vụ ----
    {
      const exp = await open(browser);
      await setup(exp.page, true);
      await logoutAndReload(exp.page);
      await exp.page.locator('#auForgot').waitFor();
      for (let i = 0; i < 5; i++) {
        await login(exp.page, [ADMIN[0], 'sai-mat-khau-' + i]);
        await exp.page.getByText('Sai tên đăng nhập hoặc mật khẩu.').waitFor();
        await exp.page.evaluate(() => {
          document.querySelector('.auth-err').textContent = '';
        });
      }
      await login(exp.page, [ADMIN[0], ADMIN[1]]);
      await exp.page.getByText('Sai nhiều lần').waitFor(); // đã bị khóa: ngay cả mật khẩu đúng cũng bị từ chối
      await exp.page.click('#auForgot');
      await exp.page.click('#auRec1');
      await exp.page.locator('#auR1Mst').waitFor();
      await submit(exp.page);
      await exp.page.locator('#auR1Req').waitFor();
      const reqE = await exp.page.locator('#auR1Req').inputValue();
      await exp.page.fill('#auCode', sign(reqE));
      await exp.page.fill('#auPw', 'matkhau-het-han-123');
      await exp.page.fill('#auPw2', 'matkhau-het-han-123');
      await submit(exp.page);
      await exp.page.locator('#auForgot').waitFor();
      await login(exp.page, [ADMIN[0], 'matkhau-het-han-123']); // khóa của tài khoản này đã được xóa
      await chooseCompany(exp.page);
      assert.equal(await exp.page.evaluate(() => HAK.Auth.role()), 'admin');
      assert.equal(await exp.page.evaluate(() => HAK.LicenseGate.status().expired), true, 'giấy phép vẫn hết hạn');
      const blocked = await exp.page.evaluate(async () => {
        try {
          await HAK.Issued.add({ id: 'x1', type: 'PXKKVCNB', no: 'X1' });
          return 'ok';
        } catch (e) {
          return e.code;
        }
      });
      assert.equal(blocked, 'LICENSE_EXPIRED', 'khôi phục mật khẩu không thay cho gia hạn: ghi nghiệp vụ vẫn bị chặn');
      assert.deepEqual(exp.errors, []);
      await exp.context.close();
    }
    console.log(
      'Khôi phục HAKR1 đạt: công ty + bản cài, phát lại, chéo phạm vi, hết hạn, khóa lạ, HAKA4, hủy trước commit, khóa thử sai, cờ tắt, hết hạn + khóa vẫn khôi phục được nhưng không ghi được.'
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
