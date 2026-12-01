// HAKR1 pha 1 + 3: CHÍNH công cụ HTML "Quản trị giấy phép HAK" (tools/HAK-CapPhep-MoiApp.html) cấp phản hồi khôi phục;
// phản hồi được xác minh bằng bộ kiểm tra của APP (app/js/recovery.js) với khóa công khai của HTML. Khóa tạo mới trong bài test, không phải khóa thật.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const R = require('./hakr1-ref.cjs');
const { fix } = require('./hakr1-make-vectors.cjs');
global.window = global;
if (!global.crypto) global.crypto = require('node:crypto').webcrypto;
global.HAK = {};
const A = require('../app/js/recovery.js');

const html = process.env.HAK_CAPPHEP_HTML || path.resolve(__dirname, 'HAK-CapPhep-MoiApp.html');
const PW = 'mat-khau-thu-nghiem-12';
const base = {
  product: 'com.hakgroup.xuathang',
  machine: fix('html-machine', 16),
  rid: fix('html-rid', 16),
  nonce: fix('html-nonce', 16),
  acct: 'uAbCd1234efgh',
  ts: Math.floor(Date.now() / 1000),
};
const reqCompany = R.makeRequest({ ...base, scope: 'company', mst: '0401447476' });
const reqInstall = R.makeRequest({
  ...base,
  rid: fix('html-rid-i', 16),
  nonce: fix('html-nonce-i', 16),
  scope: 'install',
  acct: 'iXyZ98765abcd',
});

(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ acceptDownloads: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(path.resolve(html)).href);
    await page.locator('#issuerDetails summary').click();
    await page.fill('#newIssuerPassword', PW);
    await page.fill('#repeatIssuerPassword', PW);
    const dl = page.waitForEvent('download');
    await page.click('#initializeIssuer button[type=submit]');
    await dl;
    const pub = JSON.parse(await page.evaluate(() => localStorage.getItem('hak-ed25519-issuer-v1'))).publicKey;
    const pinned = new Uint8Array(Buffer.from(pub.x, 'base64url'));
    await page.locator('#recoveryDetails summary').click();

    const run = async (wire, o = {}) => {
      await page.fill('#recRequest', wire);
      if (o.verified !== false) await page.check('#recVerified');
      else await page.uncheck('#recVerified');
      await page.fill('#recReason', o.reason ?? 'Gọi lại số đã đăng ký, người được ủy quyền xác nhận');
      await page.fill('#recPassword', o.password ?? PW);
      await page.evaluate(() => {
        document.getElementById('recStatus').textContent = ''; // tránh đọc nhầm thông báo của lần trước
      });
      await page.click('#recoveryForm button[type=submit]');
      await page.locator('#recStatus').getByText(/\S/).waitFor();
      const hidden = await page.locator('#recReplyPanel').isHidden();
      return { reply: hidden ? '' : await page.locator('#recReply').inputValue(), status: await page.locator('#recStatus').innerText() };
    };
    const ctxFor = (kind, wire, over = {}) => {
      const b = R.parseRequest(wire).body;
      return {
        pinnedPub: pinned,
        product: base.product,
        machine: base.machine,
        pending: { scope: kind, wire, state: 'pending' },
        screenScope: kind,
        mst: b.mst,
        acct: b.acct,
        now: Math.floor(Date.now() / 1000),
        clockAnomaly: false,
        consumed: new Set(),
        ...over,
      };
    };

    // Tóm tắt hiển thị để người cấp đối chiếu
    await page.fill('#recRequest', reqCompany);
    await page.locator('#recSummary').getByText('Quản trị CÔNG TY · MST 0401447476').waitFor();
    await page.fill('#recRequest', reqInstall);
    await page.locator('#recSummary').getByText('Quản trị BẢN CÀI').waitFor();

    // Bị chặn: mã kích hoạt, thiếu xác minh kênh độc lập, thiếu lý do, sai mật khẩu, sản phẩm lạ
    assert.match((await run('HAK4.AAAA')).status, /không hợp lệ/);
    assert.match((await run(reqCompany, { verified: false })).status, /kênh độc lập/);
    assert.match((await run(reqCompany, { reason: ' ' })).status, /lý do/i);
    const wrongPw = await run(reqCompany, { password: 'sai-mat-khau-99' });
    assert.equal(wrongPw.reply, '', 'sai mật khẩu không được cấp');
    const badProduct = R.makeRequest({ ...base, product: 'com.khac.app', scope: 'install', acct: 'iXyZ98765abcd' });
    assert.equal((await run(badProduct)).reply, '', 'sản phẩm không thuộc HAK');

    // Cấp phản hồi công ty: app xác minh bằng khóa công khai của HTML
    const c1 = await run(reqCompany);
    assert.match(c1.reply, /^HAKRA1\./);
    assert.equal((await A.verifyGrant(c1.reply, ctxFor('company', reqCompany))).ok, true, 'app xác minh phản hồi của HTML (công ty)');
    // Cấp trùng cùng yêu cầu: xuất lại CÙNG phản hồi (không tạo gid mới)
    const c2 = await run(reqCompany);
    assert.equal(c2.reply, c1.reply, 'cùng gói');
    assert.match(c2.status, /Xuất lại cùng phản hồi/);
    // Cấp phản hồi bản cài
    const i1 = await run(reqInstall);
    assert.equal((await A.verifyGrant(i1.reply, ctxFor('install', reqInstall))).ok, true, 'app xác minh phản hồi của HTML (bản cài)');
    // Chéo phạm vi bị app từ chối
    await assert.rejects(A.verifyGrant(i1.reply, ctxFor('company', reqCompany)), (e) => e.code === 'RECOVERY_REQUEST_MISMATCH');
    await assert.rejects(A.verifyGrant(c1.reply, ctxFor('install', reqInstall)), (e) => e.code === 'RECOVERY_REQUEST_MISMATCH');
    // Chữ ký của HTML khác khóa ghim khác: bị từ chối
    await assert.rejects(A.verifyGrant(c1.reply, { ...ctxFor('company', reqCompany), pinnedPub: new Uint8Array(32).fill(7) }), (e) =>
      ['RECOVERY_UNKNOWN_KEY', 'RECOVERY_BAD_SIGNATURE'].includes(e.code)
    );
    // TTL 15 phút, hết hạn theo thời gian
    const g = R.verifyGrant ? (await A.verifyGrant(c1.reply, ctxFor('company', reqCompany))).grant : null;
    assert.equal(g.exp - g.iat, 900);
    await assert.rejects(A.verifyGrant(c1.reply, ctxFor('company', reqCompany, { now: g.exp + 1 })), (e) => e.code === 'RECOVERY_EXPIRED');
    // Sổ phát hành: không lưu mã phản hồi / mật khẩu
    const ledger = await page.evaluate(() => localStorage.getItem('hak-recovery-ledger-v1'));
    assert.ok(!ledger.includes('HAKRA1') && !ledger.includes(PW), 'sổ không lưu mã đầy đủ hay mật khẩu');
    assert.equal(JSON.parse(ledger).length, 2, 'một dòng cho mỗi yêu cầu (trùng không thêm dòng)');
    // Luồng kích hoạt V4 của HTML không đổi: ô yêu cầu HAK4 và nút cấp vẫn nguyên
    assert.equal(await page.locator('#issueForm').count(), 1);
    assert.deepEqual(errors, [], errors.join('; '));
    await ctx.close();
    console.log(
      'HTML cấp phép khôi phục HAKR1 đạt: app xác minh phản hồi của HTML cho công ty và bản cài, cấp trùng cùng gói, chặn mã V4 / thiếu xác minh / sai mật khẩu / sản phẩm lạ, TTL 15 phút, sổ không lưu mã.'
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
