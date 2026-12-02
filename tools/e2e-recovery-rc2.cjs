// Source: HAK_APP_FSC @ 42a17a4637ecf07488598aa6c56b60f064d1b532,
// 10_LICENSE_CENTER/HAK_LICENSE_CENTER_V2.0_RC2_RECOVERY_QA.html.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash, webcrypto } = require('node:crypto');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

if (!global.crypto) global.crypto = webcrypto;
const recovery = require('../app/js/recovery.js');
const FSC_SHA256 = '32976137265643c769da3c6a1f19a268bbea4e1480119897c4432dd4fcad4ce0';
const password = 'mat-khau-kho-qa-rc2';
const now = () => Math.floor(Date.now() / 1000);

async function run() {
  assert.ok(process.argv[2], 'Truyền đường dẫn tệp License Center RC2 đã xác minh từ repo HAK_APP_FSC.');
  const file = resolve(process.argv[2]);
  const raw = readFileSync(file);
  assert.equal(createHash('sha256').update(raw).digest('hex'), FSC_SHA256, 'Tệp License Center Recovery QA sai SHA-256.');
  assert.equal(recovery.enabled(), false, 'Recovery production giữ mặc định tắt.');
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(pathToFileURL(file).href + '#recovery');
    await page.fill('#rqNew', password);
    await page.fill('#rqRepeat', password);
    await page.locator('#rqKeyForm button[type=submit]').click();
    await page.locator('#rqPublic').waitFor({ state: 'visible' });
    const publicKey = await page.evaluate(() => JSON.parse(localStorage.getItem('hak-recovery-qa-vault-v1')).publicKey.x);
    const pinnedPub = new Uint8Array(Buffer.from(publicKey, 'base64url'));
    const product = 'com.hakgroup.xuathang';
    const machine = recovery.randomB64u(16);
    const request = (screenScope, acct, mst) => {
      const wire = recovery.makeRequest({
        scope: screenScope,
        product,
        machine,
        rid: recovery.randomB64u(16),
        nonce: recovery.randomB64u(16),
        acct,
        mst,
        ts: now(),
      });
      return {
        pinnedPub,
        product,
        machine,
        acct,
        mst,
        screenScope,
        pending: { scope: screenScope, wire, state: 'pending' },
        consumed: new Set(),
      };
    };
    async function sign(wire) {
      await page.fill('#rqWire', wire);
      await page.click('#rqInspect');
      await page.selectOption('#rqChannel', { index: 1 });
      await page.fill('#rqOperator', 'Kiểm thử liên thông FSC - Xuất hàng');
      await page.fill('#rqReason', 'Yêu cầu thử nghiệm bằng khóa QA riêng');
      await page.check('#rqVerified');
      await page.fill('#rqPassword', password);
      await page.locator('#rqStatus').evaluate((e) => (e.textContent = ''));
      await page.click('#rqSign');
      await page.locator('#rqStatus').getByText(/\S/).waitFor();
      return {
        reply: await page.locator('#rqReply').inputValue(),
        status: await page.locator('#rqStatus').innerText(),
      };
    }
    const company = request('company', 'uCompanyAdminQA', '0401447476');
    const install = request('install', 'iInstallAdminQA');
    const companyReply = await sign(company.pending.wire);
    const installReply = await sign(install.pending.wire);
    for (const [ctx, issued, other] of [
      [company, companyReply, install],
      [install, installReply, company],
    ]) {
      assert.match(issued.reply, /^HAKRA1\./, issued.status);
      const result = await recovery.verifyGrant(issued.reply, { ...ctx, now: now() });
      assert.equal(result.ok, true);
      assert.equal(result.grant.exp - result.grant.iat, 900);
      await assert.rejects(recovery.verifyGrant(issued.reply, { ...other, now: now() }), { code: 'RECOVERY_REQUEST_MISMATCH' });
      await assert.rejects(recovery.verifyGrant(issued.reply, { ...ctx, now: result.grant.exp + 61 }), { code: 'RECOVERY_EXPIRED' });
    }
    const duplicate = await sign(company.pending.wire);
    assert.equal(duplicate.reply, '');
    assert.match(duplicate.status, /Yêu cầu đã cấp/);
    const ledger = await page.evaluate(() => localStorage.getItem('hak-recovery-qa-ledger-v1'));
    assert.equal(JSON.parse(ledger).length, 2);
    assert.ok(!ledger.includes('HAKRA1.') && !ledger.includes(password));
    assert.deepEqual(errors, []);
    console.log('License Center RC2 FSC → Xuất hàng: khóa QA riêng, phạm vi công ty/bản cài, TTL 15 phút, chặn chéo và cấp lặp đạt.');
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
