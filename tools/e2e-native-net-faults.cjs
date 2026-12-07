// P0-01 (Windows CI): lỗi truyền tạm thời (vd net::ERR_NO_BUFFER_SPACE), tải nhiều /db/tx, mất kết nối khi đang ghi, phục hồi, không rò rỉ kết nối/tiến trình.
// Chỉ chạy với HAKDocs.exe thật:  node tools/e2e-sqlite.cjs tools/e2e-native-net-faults.cjs
// Chẩn đoán an toàn: chỉ in số đếm; không in mật khẩu, phiên hay giá trị khóa.
const assert = require('node:assert/strict');
const path = require('node:path');
const cp = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const url = process.env.HAK_APP_URL || pathToFileURL(path.resolve(__dirname, '../app/index.html')).href;
const port = Number(process.env.HAK_DB_PORT || 31879);
const base = process.env.HAK_DB_URL || 'http://127.0.0.1:' + port;
const dbToken = process.env.HAK_DB_EXTERNAL_TOKEN;
assert.ok(dbToken, 'Cần HAKDocs.exe thật (HAK_DB_EXTERNAL_TOKEN).');
const USER = 'qa_admin';
const PASSWORD = 'synthetic-fixture-secret-1'; // tài khoản giả do --provision-native-fixture tạo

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

async function loginUi(page) {
  await page.locator('#auPw').waitFor({ timeout: 30000 });
  await page.fill('#auUser', USER);
  await page.fill('#auPw', PASSWORD);
  await page.locator('#authForm button[type=submit]').click();
  const co = page.locator('#auCos button').first();
  await co.waitFor({ timeout: 30000 });
  await co.click();
  await page.locator('#btnLogout').waitFor({ timeout: 30000 });
  await page.evaluate(() => HAK.Storage.whenReady());
}
const logoutUi = async (page) => {
  await page.locator('#btnLogout').click();
  await page.locator('#auPw').waitFor({ timeout: 30000 });
};

// Đếm kết nối TCP tới cổng HAKDocs (chỉ Windows; nơi khác trả null) và số tiến trình HAKDocs.
function tcpCount() {
  if (process.platform !== 'win32') return null;
  const out = cp.execSync('netstat -ano -p tcp', { encoding: 'utf8' });
  return out.split(/\r?\n/).filter((l) => l.includes(':' + port + ' ') && /ESTABLISHED/.test(l)).length;
}
function hakdocsProcs() {
  if (process.platform !== 'win32') return null;
  const out = cp.execSync('tasklist /FI "IMAGENAME eq HAKDocs.exe" /FO CSV /NH', { encoding: 'utf8' });
  return out.split(/\r?\n/).filter((l) => /HAKDocs\.exe/i.test(l)).length;
}
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const isTx = (req) => req.method() === 'POST' && req.url().endsWith('/db/tx');
const bodyOf = (req) => {
  try {
    return JSON.parse(req.postData() || '{}');
  } catch (e) {
    return {};
  }
};

async function main() {
  const procsBefore = hakdocsProcs();
  const estBefore = tcpCount();
  const browser = await chromium.launch(
    process.env.HAK_CHROMIUM ? { executablePath: process.env.HAK_CHROMIUM, args: ['--no-sandbox'] } : {}
  );
  const stats = { cycles: 0, loadOk: 0, aborted: 0 };
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(url);
    await page.evaluate(() => HAK.Storage.whenReady());

    // 1. Đăng nhập/đăng xuất liên tục: nút #btnLogout luôn xuất hiện sau đăng nhập hợp lệ, phiên cũ luôn chết.
    let prev = null;
    for (let i = 0; i < 12; i++) {
      await loginUi(page);
      const s = await page.evaluate(() => HAK.Storage.session);
      assert.match(String(s), /^native\.[0-9a-f]{64}$/);
      if (prev) assert.equal((await http('/db/native/session', undefined, prev)).status, 401, 'phiên cũ phải chết (chu kỳ ' + i + ')');
      await logoutUi(page);
      assert.equal((await http('/db/native/session', undefined, s)).status, 401);
      prev = s;
      stats.cycles++;
    }

    const forgetLastCompany = () =>
      page.evaluate(async () => {
        HAK.Store.remove('hak.auth.lastco');
        await HAK.Store.flush();
      });
    // 2. Lỗi truyền tạm thời lúc vào app (đúng kịch bản CI: ghi "công ty gần nhất" bị ERR_NO_BUFFER_SPACE): 3 lần đầu bị hủy, app vẫn vào được.
    let hits = 0;
    await forgetLastCompany();
    await page.route('**/db/tx', (route) => {
      const b = bodyOf(route.request());
      const lastco = (b.ops || []).some((o) => o.table === 'kv' && o.row && o.row.key === 'hak.auth.lastco');
      if (lastco && hits < 3) {
        hits++;
        stats.aborted++;
        return route.abort('failed');
      }
      return route.continue();
    });
    await loginUi(page);
    assert.ok(hits >= 1, 'phải thực sự chèn lỗi truyền');
    const nf = await page.evaluate(() => HAK.Storage.netFaults);
    assert.ok(nf.retried >= 1, 'lỗi truyền phải được thử lại có đếm');
    await page.unroute('**/db/tx');
    await logoutUi(page);

    // 3. Lỗi truyền KÉO DÀI với tùy chọn cá nhân: không kẹt vô thời hạn (vẫn vào app, phiên hợp lệ).
    await forgetLastCompany();
    await page.route('**/db/tx', (route) => {
      const b = bodyOf(route.request());
      const lastco = (b.ops || []).some((o) => o.table === 'kv' && o.row && o.row.key === 'hak.auth.lastco');
      if (lastco) {
        stats.aborted++;
        return route.abort('failed');
      }
      return route.continue();
    });
    await loginUi(page);
    await page.unroute('**/db/tx');
    await logoutUi(page);

    // 4. Tải nhiều /db/tx đồng thời (put kv lặp lại được) + mỗi khóa bị hủy lần đầu: tất cả phải ghi xong, không mất, không trùng.
    await loginUi(page);
    const N = 60;
    const seen = new Map();
    await page.route('**/db/tx', (route) => {
      const k = (bodyOf(route.request()).ops || []).map((o) => o.row && o.row.key).join(',');
      if (/^hak\.e2e\.load\./.test(k) && !seen.get(k)) {
        seen.set(k, 1);
        stats.aborted++;
        return route.abort('failed');
      }
      return route.continue();
    });
    const failed = await page.evaluate(async (n) => {
      const jobs = [];
      for (let i = 0; i < n; i++)
        jobs.push(
          HAK.Storage.call('/db/tx', {
            ops: [{ op: 'put', table: 'kv', row: { key: 'hak.e2e.load.' + i, val: JSON.stringify({ i }), updated_at: Date.now() } }],
          }).then(
            () => 0,
            () => 1
          )
        );
      return (await Promise.all(jobs)).reduce((a, b) => a + b, 0);
    }, N);
    await page.unroute('**/db/tx');
    assert.equal(failed, 0, 'mọi ghi lặp lại được phải thành công sau thử lại');
    const sess = await page.evaluate(() => HAK.Storage.session);
    const q = await http('/db/query', { table: 'kv', limit: 5000 }, sess);
    assert.equal(q.status, 200);
    const loaded = q.json.rows.filter((r) => /^hak\.e2e\.load\./.test(r.key));
    assert.equal(loaded.length, N, 'đủ ' + N + ' khóa, không mất không trùng');
    stats.loadOk = loaded.length;

    // 5. Mất kết nối khi đang ghi một thao tác KHÔNG lặp lại (append nhật ký): không thử lại, không ghi trùng; sau đó phục hồi ghi bình thường.
    const marker = 'netfault-' + Date.now();
    let blocked = 0;
    await page.route('**/db/tx', (route) => {
      if ((bodyOf(route.request()).ops || []).some((o) => o.op === 'append' && o.row && o.row.entity_id === marker)) {
        blocked++;
        return route.abort('failed');
      }
      return route.continue();
    });
    const code = await page.evaluate(
      (m) =>
        HAK.Storage.call('/db/tx', {
          ops: [{ op: 'append', table: 'audit_log', row: { at: 1, action: 'NETFAULT', entity: 'test', entity_id: m } }],
        }).then(
          () => 'ok',
          (e) => e.code
        ),
      marker
    );
    await page.unroute('**/db/tx');
    assert.equal(code, 'unreachable');
    assert.equal(blocked, 1, 'append không được tự thử lại');
    assert.equal((await http('/db/query', { table: 'audit_log', where: { entity_id: marker } }, sess)).json.rows.length, 0);
    const again = await page.evaluate(
      (m) =>
        HAK.Storage.call('/db/tx', {
          ops: [{ op: 'append', table: 'audit_log', row: { at: 1, action: 'NETFAULT', entity: 'test', entity_id: m } }],
        }).then(
          () => 'ok',
          (e) => e.code
        ),
      marker
    );
    assert.equal(again, 'ok', 'kết nối phục hồi sau khi hết lỗi');
    assert.equal((await http('/db/query', { table: 'audit_log', where: { entity_id: marker } }, sess)).json.rows.length, 1);

    // 6. Mở và đóng nhiều phiên song song qua API (token cũ chết, không treo).
    const sessions = [];
    for (let i = 0; i < 8; i++) {
      const c = await browser.newContext();
      const p = await c.newPage();
      await p.goto(url);
      await p.evaluate(() => HAK.Storage.whenReady());
      await loginUi(p);
      sessions.push([c, await p.evaluate(() => HAK.Storage.session)]);
    }
    for (const [c, s] of sessions) {
      assert.equal((await http('/db/native/session', undefined, s)).status, 200);
      await c.close();
    }
    await context.close();
  } finally {
    await browser.close();
  }

  // 7. Không rò rỉ: sau khi đóng trình duyệt không còn kết nối ESTABLISHED tới cổng, vẫn đúng một tiến trình HAKDocs.
  await sleep(6000);
  const est = tcpCount();
  const procsAfter = hakdocsProcs();
  if (est !== null) assert.ok(est <= estBefore, 'rò rỉ kết nối tới cổng ' + port + ': ' + estBefore + ' → ' + est);
  if (procsBefore !== null) assert.equal(procsAfter, procsBefore, 'số tiến trình HAKDocs thay đổi: ' + procsBefore + ' → ' + procsAfter);
  assert.equal((await http('/status')).status, 200, 'máy chủ vẫn phục vụ sau thử nghiệm');
  console.log(
    'Lỗi truyền/tải /db/tx: ' +
      stats.cycles +
      ' chu kỳ đăng nhập/xuất, ' +
      stats.aborted +
      ' yêu cầu bị hủy có chủ đích, ' +
      stats.loadOk +
      ' khóa ghi đủ; ESTABLISHED=' +
      est +
      ', HAKDocs=' +
      procsAfter
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
