// Công cụ cấp phép HTML (License Center, phần có trong repo): khóa vault (tự khóa / khóa tay / tải lại), xác thực lại khi xuất khóa,
// đổi mật khẩu giữ vân tay, khôi phục .hakkey, không tự sinh khóa mới, ký đồng thời, sổ phát hành lỗi không báo thành công,
// danh mục công ty theo MST (di trú v1 → v2, trùng / xung đột / MST sai, đổi tên giữ lịch sử, nhập lại không nhân bản),
// kiểm tra bắt buộc theo sản phẩm (Báo cáo ngày), link Google Sheets, ngày hết hạn, không tải script / gọi mạng. Khóa tạo mới, không phải khóa thật.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const R = require('./hakr1-ref.cjs');
const { fix } = require('./hakr1-make-vectors.cjs');

const html = process.env.HAK_CAPPHEP_HTML || path.resolve(__dirname, 'HAK-CapPhep-MoiApp.html');
const base = pathToFileURL(path.resolve(html)).href;
const P1 = 'mat-khau-thu-nghiem-12',
  P2 = 'mat-khau-moi-thu-nghiem-34';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-issuer-'));
const b64u = (b) => Buffer.from(b).toString('base64url');
const co = (n, mst, extra = {}) => ({
  TenCty: n,
  DiaChi: 'Đ/c ' + n,
  MST: mst,
  SDT: '0911000111',
  DiaChiThuMua: '',
  MaHS: '',
  NhaMay: '',
  PhieuCan: '',
  DNTT: '',
  HDNCC: '',
  Hosokeo: '',
  XuatHang: '',
  ...extra,
});

async function fresh(browser, { seed, query = '' } = {}) {
  const context = await browser.newContext({ acceptDownloads: true });
  const requests = [];
  if (seed)
    await context.addInitScript((s) => {
      if (!localStorage.getItem('e2e.seeded')) {
        for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
        localStorage.setItem('e2e.seeded', '1');
      }
    }, seed);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('request', (r) => requests.push(r.url()));
  page.on('dialog', (d) => d.accept());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + query);
  return { context, page, errors, requests };
}
async function initVault(page, pw) {
  await page.locator('#issuerDetails summary').click();
  await page.fill('#newIssuerPassword', pw);
  await page.fill('#repeatIssuerPassword', pw);
  const d = await clickDownload(page, '#initializeIssuer button[type=submit]');
  const file = path.join(tmp, 'init-' + Date.now() + '.hakkey');
  await d.saveAs(file);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
async function clickDownload(page, selector) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click(selector)]);
  return download;
}
const vaultOf = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('hak-ed25519-issuer-v1')));
const status = (page, sel = '#issuerStatus') => page.locator(sel).innerText();
const hak4 = (product) => {
  const kp = crypto.generateKeyPairSync('x25519');
  return (
    'HAK4.' +
    b64u(
      JSON.stringify({
        product,
        machine: b64u(crypto.randomBytes(16)),
        nonce: b64u(crypto.randomBytes(16)),
        key: kp.publicKey.export({ format: 'jwk' }).x,
      })
    )
  );
};

(async () => {
  const browser = await chromium.launch();
  try {
    // ===== Khóa vault: tạo, khóa tay, tự khóa, tải lại, xuất cần mật khẩu, đổi mật khẩu =====
    const A = await fresh(browser, { query: '?lockms=1500' });
    const v0 = await initVault(A.page, P1);
    assert.equal(await A.page.locator('#lockIssuer').isVisible(), true, 'vừa tạo khóa: đang mở');
    // LC-25: khóa tay
    await A.page.click('#lockIssuer');
    assert.equal(await A.page.locator('#unlockIssuerLabel').isVisible(), true, 'khóa tay: phải nhập lại mật khẩu');
    assert.equal(await A.page.locator('#lockIssuer').isHidden(), true);
    // LC-25: tải lại khóa
    await A.page.reload();
    assert.equal(await A.page.locator('#unlockIssuerLabel').isVisible(), true, 'tải lại: khóa ký không còn trong bộ nhớ');
    // LC-26: xuất khóa cần xác thực lại bằng mật khẩu
    await A.page.locator('#issuerDetails summary').click();
    for (const password of ['', 'sai-mat-khau-xyz']) {
      await A.page.evaluate(() => (document.querySelector('#issuerStatus').textContent = ''));
      await A.page.fill('#exportPassword', password);
      await A.page.click('#exportIssuer');
      await A.page.waitForFunction(() => /Sai mật khẩu/.test(document.querySelector('#issuerStatus').textContent));
    }
    await A.page.fill('#exportPassword', P1);
    assert.equal((await clickDownload(A.page, '#exportIssuer')).suggestedFilename(), 'HAK-KhoaChung.hakkey');
    // LC-27: đổi mật khẩu giữ vân tay; mật khẩu cũ không mở được vault mới
    await A.page.fill('#cpOld', P1);
    await A.page.fill('#cpNew', P2);
    await A.page.fill('#cpNew2', P2);
    const d2 = await clickDownload(A.page, '#changePasswordForm button[type=submit]');
    const f2 = path.join(tmp, 'p2.hakkey');
    await d2.saveAs(f2);
    const v2 = JSON.parse(fs.readFileSync(f2, 'utf8'));
    assert.equal(v2.publicKey.x, v0.publicKey.x, 'vân tay khóa công khai không đổi');
    assert.notEqual(v2.encrypted, v0.encrypted);
    assert.notEqual(v2.salt, v0.salt);
    assert.deepEqual(await vaultOf(A.page), v2, 'vault đã lưu = bản sao mới');
    await A.page.fill('#exportPassword', P1);
    await A.page.click('#exportIssuer');
    await A.page.waitForFunction(() => /Sai mật khẩu/.test(document.querySelector('#issuerStatus').textContent));
    // mật khẩu quá ngắn / không khớp bị từ chối, vault không đổi
    await A.page.fill('#cpOld', P2);
    await A.page.fill('#cpNew', 'ngan');
    await A.page.fill('#cpNew2', 'ngan');
    await A.page.evaluate(
      () =>
        document.querySelector('#changePasswordForm').requestSubmit?.() ??
        document.querySelector('#changePasswordForm').dispatchEvent(new Event('submit', { cancelable: true }))
    );
    await A.page.waitForFunction(() => /ít nhất 12 ký tự/.test(document.querySelector('#issuerStatus').textContent));
    assert.deepEqual(await vaultOf(A.page), v2);

    // LC-25: tự khóa sau thời gian không hoạt động — mở khóa bằng một lần cấp khôi phục rồi để yên
    await A.page.locator('#recoveryDetails summary').click();
    const rq = R.makeRequest({
      product: 'com.hakgroup.xuathang',
      machine: fix('i-m', 16),
      rid: fix('i-rid', 16),
      nonce: fix('i-n', 16),
      acct: 'uAbCd1234efgh',
      ts: Math.floor(Date.now() / 1000),
      scope: 'company',
      mst: '0401447476',
    });
    await A.page.fill('#recRequest', rq);
    await A.page.check('#recVerified');
    await A.page.fill('#recReason', 'xác minh qua điện thoại');
    await A.page.fill('#recPassword', P2);
    await A.page.click('#recoveryForm button[type=submit]');
    await A.page.locator('#recReplyPanel').waitFor({ state: 'visible' });
    assert.match(await A.page.locator('#recReply').inputValue(), /^HAKRA1\./);
    await A.page.waitForFunction(
      () => !document.querySelector('#recReplyPanel').offsetParent && document.querySelector('#recReply').value === '',
      null,
      { timeout: 8000 }
    );
    assert.equal(await A.page.locator('#recPassword').inputValue(), '', 'ô mật khẩu đã xóa');

    // LC-31: hai thao tác ký đồng thời — chỉ một được ghi sổ
    await A.page.fill(
      '#recRequest',
      R.makeRequest({
        product: 'com.hakgroup.xuathang',
        machine: fix('i-m2', 16),
        rid: fix('i-rid2', 16),
        nonce: fix('i-n2', 16),
        ts: Math.floor(Date.now() / 1000),
        scope: 'install',
        acct: 'iXyZ98765abcd',
      })
    );
    await A.page.check('#recVerified');
    await A.page.fill('#recReason', 'đồng thời');
    await A.page.fill('#recPassword', P2);
    const msgs = await A.page.evaluate(async () => {
      const seen = [];
      const orig = window.report;
      window.report = (el, text, error) => (seen.push(text), orig(el, text, error));
      const f = document.querySelector('#recoveryForm');
      f.dispatchEvent(new Event('submit', { cancelable: true }));
      f.dispatchEvent(new Event('submit', { cancelable: true }));
      await new Promise((resolve) => {
        const result = document.querySelector('#recReply');
        const check = setInterval(() => {
          if (result.value) {
            clearInterval(check);
            clearTimeout(timeout);
            resolve();
          }
        }, 20);
        const timeout = setTimeout(() => {
          clearInterval(check);
          resolve();
        }, 5000);
      });
      window.report = orig;
      return seen;
    });
    assert.ok(
      msgs.some((m) => /Đang có thao tác ký khác|Tab khác đang ký/.test(m)),
      'thao tác ký thứ hai bị từ chối: ' + msgs.join(' | ')
    );
    const ledger1 = await A.page.evaluate(() => JSON.parse(localStorage.getItem('hak-recovery-ledger-v1')));
    assert.equal(ledger1.filter((e) => e.scope === 'install').length, 1, 'chỉ một dòng sổ cho yêu cầu ký đồng thời');

    // Một tab đang ký thì tab khác không được vào vùng ký chung.
    const otherTab = await A.context.newPage();
    await otherTab.goto(base);
    try {
      await otherTab.evaluate(
        () =>
          new Promise((ready) => {
            void navigator.locks.request(
              'hak-issuer-sign',
              () =>
                new Promise((release) => {
                  window.releaseIssuerLock = release;
                  ready();
                })
            );
          })
      );
      await A.page.fill('#recPassword', P2);
      await A.page.click('#recoveryForm button[type=submit]');
      await A.page.waitForFunction(() => /Tab khác đang ký/.test(document.querySelector('#recStatus').textContent));
      assert.equal(await A.page.locator('#recReplyPanel').isHidden(), true);
      assert.deepEqual(await A.page.evaluate(() => JSON.parse(localStorage.getItem('hak-recovery-ledger-v1'))), ledger1);
    } finally {
      await otherTab.close();
    }

    // LC-30: ghi sổ lỗi → không báo cấp thành công, không hiện mã
    await A.page.fill(
      '#recRequest',
      R.makeRequest({
        product: 'com.hakgroup.xuathang',
        machine: fix('i-m3', 16),
        rid: fix('i-rid3', 16),
        nonce: fix('i-n3', 16),
        ts: Math.floor(Date.now() / 1000),
        scope: 'install',
        acct: 'iXyZ98765abcd',
      })
    );
    await A.page.check('#recVerified');
    await A.page.fill('#recReason', 'sổ lỗi');
    await A.page.fill('#recPassword', P2);
    await A.page.evaluate(() => {
      window.__origSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === 'hak-recovery-ledger-v1') throw new Error('Quota');
        return window.__origSet.call(this, k, v);
      };
    });
    await A.page.evaluate(() => (document.querySelector('#recStatus').textContent = ''));
    await A.page.click('#recoveryForm button[type=submit]');
    await A.page.waitForFunction(() => document.querySelector('#recStatus').textContent.length > 0);
    assert.equal(await A.page.locator('#recReplyPanel').isHidden(), true, 'không hiện mã khi ghi sổ lỗi');
    assert.equal(await A.page.locator('#recReply').inputValue(), '');
    await A.page.evaluate(() => (Storage.prototype.setItem = window.__origSet));

    // LC-34: không tải script / gọi mạng
    const text = fs.readFileSync(html, 'utf8');
    assert.ok(!/<script[^>]+src=/i.test(text) && !/<link[^>]+href=["']https?:/i.test(text), 'không có script / link ngoài');
    assert.deepEqual(
      A.requests.filter((u) => !/^(file|data|blob|about):/.test(u)),
      [],
      'không có yêu cầu mạng'
    );
    assert.deepEqual(A.errors, [], A.errors.join('; '));
    await A.context.close();

    // ===== LC-28: khôi phục .hakkey trên máy mới; sai mật khẩu / tệp hỏng / sai định dạng bị chặn =====
    const restore = async (file, pw) => {
      const B = await fresh(browser);
      await B.page.locator('#issuerDetails summary').click();
      await B.page.setInputFiles('#restoreIssuer', file);
      await B.page.fill('#restoreIssuerPassword', pw);
      await B.page.click('#restoreIssuerForm button[type=submit]');
      await B.page.waitForFunction(() =>
        /Khóa HAK đã mở|Sai mật khẩu|Chỉ nạp|không hợp lệ|JSON/i.test(document.querySelector('#issuerStatus').textContent)
      );
      const out = { status: await status(B.page), vault: await vaultOf(B.page).catch(() => null) };
      await B.context.close();
      return out;
    };
    const ok = await restore(f2, P2);
    assert.match(ok.status, /đã mở/);
    assert.equal(ok.vault.publicKey.x, v0.publicKey.x);
    const wrong = await restore(f2, P1);
    assert.match(wrong.status, /Sai mật khẩu/);
    assert.equal(wrong.vault, null, 'sai mật khẩu: không lưu gì');
    const broken = path.join(tmp, 'broken.hakkey');
    fs.writeFileSync(broken, JSON.stringify({ ...v2, encrypted: b64u(crypto.randomBytes(48)) }));
    assert.equal((await restore(broken, P2)).vault, null, 'tệp hỏng: không lưu');
    const badFmt = path.join(tmp, 'bad.hakkey');
    fs.writeFileSync(badFmt, JSON.stringify({ format: 'khac' }));
    assert.equal((await restore(badFmt, P2)).vault, null, 'sai định dạng: không lưu');

    // ===== LC-29: mất bộ nhớ trình duyệt: KHÔNG sinh khóa mới âm thầm =====
    const C = await fresh(browser);
    assert.equal(await C.page.evaluate(() => localStorage.getItem('hak-ed25519-issuer-v1')), null);
    assert.match(await status(C.page), /Tạo khóa một lần hoặc nạp bản sao/);
    await C.page.fill('#requestCode', hak4('com.hakgroup.xuathang'));
    await C.page.locator('#companyDetails').evaluate((d) => (d.open = true));
    for (const [id, v] of Object.entries(co('Cty thử', '0401447476', { MaHS: '4401220090' }))) await C.page.fill('#' + id, v);
    await C.page.click('#issueForm button[type=submit]');
    await C.page
      .locator('#issueStatus')
      .getByText(/Tạo khóa chung HAK hoặc nạp bản sao/)
      .waitFor();
    assert.equal(await C.page.evaluate(() => localStorage.getItem('hak-ed25519-issuer-v1')), null, 'không tạo khóa ngầm');

    // ===== LC-10 / 12 / 13: kiểm tra bắt buộc theo sản phẩm, link Google Sheets, ngày hết hạn (Báo cáo ngày) =====
    const issue = async (fields, o = {}) => {
      await C.page.fill('#requestCode', o.wire || hak4('com.hakgroup.baocaongay'));
      await C.page.locator('#companyDetails').evaluate((d) => (d.open = true));
      for (const id of [
        'TenCty',
        'DiaChi',
        'MST',
        'SDT',
        'DiaChiThuMua',
        'MaHS',
        'NhaMay',
        'PhieuCan',
        'DNTT',
        'HDNCC',
        'Hosokeo',
        'XuatHang',
      ])
        await C.page.fill('#' + id, fields[id] ?? '');
      if (o.expiry) await C.page.fill('#expiry', o.expiry);
      await C.page.evaluate(() => (document.querySelector('#issueStatus').textContent = ''));
      await C.page.click('#issueForm button[type=submit]');
      await C.page.waitForFunction(() => document.querySelector('#issueStatus').textContent.length > 0);
      return status(C.page, '#issueStatus');
    };
    const sheet = 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefg/edit?gid=0#gid=0';
    const full = co('Cty Báo cáo ngày', '0401447476', { DiaChiThuMua: 'Thôn 1', MaHS: '4401220090', PhieuCan: sheet, DNTT: sheet });
    assert.match(await issue({ ...full, DiaChiThuMua: '' }), /thu mua/i, 'LC-10: thiếu địa chỉ thu mua');
    assert.match(await issue({ ...full, MaHS: '' }), /Mã HS/i, 'LC-10: thiếu Mã HS');
    assert.match(await issue({ ...full, PhieuCan: '' }), /phiếu cân|Google Sheets/i, 'LC-10: thiếu link phiếu cân');
    assert.match(await issue({ ...full, DNTT: '' }), /thanh toán|Google Sheets|DNTT/i, 'LC-10: thiếu link DNTT');
    assert.match(
      await issue({ ...full, PhieuCan: 'https://example.com/spreadsheets/d/abc/edit?gid=0' }),
      /Google|link|origin|hợp lệ/i,
      'LC-12: sai origin'
    );
    assert.match(
      await issue({ ...full, PhieuCan: 'https://docs.google.com/document/d/abcdefghijklmnopqrstuvwxyz0123456789/edit' }),
      /Google|link|đường dẫn|hợp lệ/i,
      'LC-12: sai đường dẫn'
    );
    assert.match(await issue(full, { expiry: '2020-01-01' }), /tương lai/, 'LC-13: ngày quá khứ');
    await C.page.locator('#expiry').evaluate((input) => (input.value = '2999-02-31'));
    assert.equal(await C.page.locator('#expiry').inputValue(), '', 'LC-13: trình duyệt từ chối ngày không tồn tại');
    assert.equal(await C.page.locator('#expiry').evaluate((input) => input.validity.valueMissing), true);
    assert.equal(await C.page.locator('#replyPanel').isHidden(), true, 'không cấp mã khi có lỗi');
    assert.deepEqual(C.errors, [], C.errors.join('; '));
    await C.context.close();

    // ===== LC-06 / 07 / 08 / 09: danh mục công ty theo MST =====
    const v1 = {
      format: 'hak-company-profiles-v1',
      companies: [
        co('Công ty Alpha', '0401447476'),
        co('Công ty Alpha (tên cũ)', '0401447476', { DiaChi: 'Đ/c Công ty Alpha' }), // chỉ khác tên → gộp, giữ lịch sử
        co('Công ty Beta', '4000858740'),
        co('Công ty Beta', '4000858740', { DiaChi: 'Địa chỉ KHÁC' }), // cùng MST, nội dung khác → cách ly
        co('Công ty Gamma', '123'), // MST sai → cách ly
        co('Công ty Alpha', '0100100100'), // trùng TÊN, khác MST → hồ sơ khác
        co('Công ty Delta', '0300300300001'), // 13 số liền → chuẩn hóa 10-3
      ],
    };
    const raw1 = JSON.stringify(v1);
    const D = await fresh(browser, { seed: { 'hak-company-profiles-v1': raw1 } });
    const store = () =>
      D.page.evaluate(() => ({
        v1: localStorage.getItem('hak-company-profiles-v1'),
        bak: localStorage.getItem('hak-company-profiles-v1.backup'),
        v2: localStorage.getItem('hak-company-profiles-v2'),
      }));
    let st = await store();
    assert.equal(st.v1, raw1, 'v1 giữ nguyên (không xóa)');
    assert.equal(st.bak, raw1, 'đã sao lưu nguyên bản trước khi chuyển');
    const dir = JSON.parse(st.v2);
    assert.equal(dir.format, 'hak-company-profiles-v2');
    const byMst = Object.fromEntries(dir.companies.map((c) => [c.MST, c]));
    assert.deepEqual(
      Object.keys(byMst).sort(),
      ['0100100100', '0300300300-001', '0401447476'].sort(),
      'Alpha gộp, Delta chuẩn hóa, trùng tên khác MST giữ riêng'
    );
    assert.equal(
      byMst['0401447476']._history.some((h) => h.TenCty === 'Công ty Alpha (tên cũ)'),
      true,
      'không mất tên cũ khi gộp'
    );
    assert.equal(dir.quarantine.length, 3, 'Beta xung đột (2) + MST sai (1) bị cách ly');
    assert.ok(
      dir.quarantine.some((q) => q.reason === 'MST_CONFLICT') &&
        dir.quarantine.some((q) => q.reason === 'INVALID_PROFILE' || q.reason === 'INVALID_MST')
    );
    assert.equal(await D.page.locator('#quarantineBox').isVisible(), true, 'báo hồ sơ cần xử lý thủ công');
    assert.equal(await D.page.locator('#savedCompany option').count(), 1 + 3, 'chỉ hồ sơ hợp lệ được chọn để cấp phép');
    // Chạy lại / tải lại: không nhân bản, không đổi
    await D.page.reload();
    st = await store();
    assert.equal(st.v2, JSON.stringify(dir), 'tải lại không đổi danh mục');
    // LC-08: đổi tên cùng MST giữ lịch sử
    await D.page.selectOption('#savedCompany', '0401447476');
    await D.page.fill('#TenCty', 'Công ty Alpha Mới');
    await D.page.click('#saveCompany');
    await D.page.waitForFunction(() => /Đã lưu/.test(document.querySelector('#issueStatus').textContent));
    const after = JSON.parse((await store()).v2);
    const alpha = after.companies.find((c) => c.MST === '0401447476');
    assert.equal(after.companies.length, 3, 'đổi tên không tạo hồ sơ mới');
    assert.equal(alpha.TenCty, 'Công ty Alpha Mới');
    assert.ok(
      alpha._history.some((h) => h.TenCty === 'Công ty Alpha'),
      'tên cũ nằm trong lịch sử'
    );
    // MST đã có không được thêm mới (khác MST = hồ sơ khác, cùng MST = cùng hồ sơ)
    await D.page.selectOption('#savedCompany', '');
    await D.page.click('#newCompany');
    for (const [id, v] of Object.entries(co('Một tên khác', '0401447476'))) await D.page.fill('#' + id, v);
    await D.page.click('#saveCompany');
    await D.page.waitForFunction(() => /đã có trong danh sách/.test(document.querySelector('#issueStatus').textContent));
    // LC-09: xuất → nhập lại không nhân bản; tệp hỏng / quá lớn không ghi đè
    await D.page.locator('summary').filter({ hasText: 'Sao lưu danh sách công ty' }).click();
    const ex = await clickDownload(D.page, '#exportCompanies');
    const exFile = path.join(tmp, 'dir.json');
    await ex.saveAs(exFile);
    const before = (await store()).v2;
    await D.page.setInputFiles('#importCompanies', exFile);
    await D.page.waitForFunction(() => /Đã nhập: Thêm 0/.test(document.querySelector('#issueStatus').textContent));
    assert.equal((await store()).v2, before, 'nhập lại cùng tệp: không nhân bản');
    const corrupt = path.join(tmp, 'corrupt.json');
    fs.writeFileSync(corrupt, '{"format":"hak-company-profiles-v2","companies":[{"TenCty":');
    await D.page.setInputFiles('#importCompanies', corrupt);
    await D.page.waitForFunction(() => document.querySelector('#issueStatus').classList.contains('error'));
    assert.equal((await store()).v2, before, 'tệp hỏng không ghi đè');
    const big = path.join(tmp, 'big.json');
    fs.writeFileSync(big, 'x'.repeat(5 * 1024 * 1024 + 10));
    await D.page.setInputFiles('#importCompanies', big);
    await D.page.waitForFunction(() => /vượt quá 5 MB/.test(document.querySelector('#issueStatus').textContent));
    assert.equal((await store()).v2, before, 'tệp quá lớn không ghi đè');
    assert.deepEqual(D.errors, [], D.errors.join('; '));
    await D.context.close();
    console.log(
      'Công cụ cấp phép đạt: khóa / tự khóa / xuất cần mật khẩu / đổi mật khẩu giữ vân tay / khôi phục .hakkey / không sinh khóa ngầm / ký đồng thời / sổ lỗi / danh mục theo MST (di trú, gộp, cách ly, lịch sử, nhập lại) / kiểm tra sản phẩm / không gọi mạng.'
    );
  } finally {
    await browser.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
