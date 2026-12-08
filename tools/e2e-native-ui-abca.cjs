// Chuyển công ty A→B→C→A (và HAK→ĐH→HAK) QUA GIAO DIỆN trên HAKDocs.exe thật (kho native giả ba công ty, dữ liệu giả).
// Đối chiếu từng bước: phiên (mã mới, mã cũ chết), công ty của phiên, bản nháp cục bộ, dữ liệu từng công ty, rò rỉ bộ nhớ trình duyệt.
//   node tools/e2e-sqlite.cjs tools/e2e-native-ui-abca.cjs      (HAK_FIXTURE_COMPANIES3=1 khi tạo kho native)
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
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
const step = (s) => console.log('ĐẠT: ' + s);
const state = (page) =>
  page.evaluate(() => ({ company: HAK.NativeSession.company, session: HAK.Storage.session, state: HAK.NativeSession.state }));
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

async function loginUi(page, username, company) {
  await page.locator('#auPw').waitFor({ timeout: 60000 });
  await page.fill('#auUser', username);
  await page.fill('#auPw', fx.PASSWORD);
  await page.locator('#authForm button[type=submit]').click();
  await Promise.race([
    page.locator('#auCos button').first().waitFor({ timeout: 90000 }),
    page.locator('#btnLogout').waitFor({ timeout: 90000 }),
  ]);
  const pick = page.locator('#auCos button[data-co="' + company + '"]');
  if (await pick.isVisible().catch(() => false)) await pick.click();
  await page.locator('#btnLogout').waitFor({ timeout: 90000 });
  await page.evaluate(() => HAK.Storage.whenReady());
}
async function switchUi(page, co) {
  await page.locator('#btnCompany').click();
  await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.locator('#auCos button[data-co="' + co + '"]').click()]);
  await page.evaluate(() => HAK.Storage.whenReady());
  await page.locator('#btnLogout').waitFor({ timeout: 90000 });
}
const ids = async (session) => (await http('/db/query', { table: 'archive_records', cols: ['id', 'company_id'] }, session)).json.rows;

async function walk(page, install, seq, tag) {
  const seen = []; // mọi mã phiên đã dùng, theo thứ tự
  const mine = {}; // công ty → các id ghi trong lần ghé đầu
  for (let i = 0; i < seq.length; i++) {
    const co = seq[i];
    if (i === 0) await loginUi(page, 'qa_admin', co);
    else await switchUi(page, co);
    const s = await state(page);
    assert.equal(s.state, 'active');
    assert.equal(s.company, co, 'phiên giao diện phải thuộc công ty ' + co);
    assert.match(String(s.session), /^native\.[0-9a-f]{64}$/);
    const who = (await http('/db/native/session', undefined, s.session)).json;
    assert.equal(who.company, co, 'HAKDocs xác nhận công ty của phiên');
    for (const old of seen) {
      assert.notEqual(old, s.session, 'mỗi lần đổi công ty phải có mã phiên mới');
      assert.equal((await http('/db/native/session', undefined, old)).status, 401, 'mã phiên cũ phải chết (' + tag + ' → ' + co + ')');
      assert.deepEqual(await leaks(page, old), [], 'không còn mã phiên cũ trong bộ nhớ trình duyệt');
    }
    seen.push(s.session);

    // Bản nháp cục bộ + bản ghi nghiệp vụ riêng của công ty này (ghi qua giao diện/HAK.Storage bằng phiên hiện hành).
    const first = !mine[co];
    if (first) {
      const id = tag + '-rec-' + co + '-' + i;
      const w = await page.evaluate(
        async ([rid, c]) => {
          HAK.Store.set('hak.e2e.draft.' + c, { note: 'nháp ' + c });
          await HAK.Store.flush();
          try {
            await HAK.Storage.call('/db/tx', {
              ops: [{ op: 'put', table: 'archive_records', row: { id: rid, company_id: c, meta: '{}' } }],
            });
            return 'ok';
          } catch (e) {
            return String(e.code || e.status || e.message);
          }
        },
        [id, co]
      );
      assert.equal(w, 'ok', 'ghi bản ghi của ' + co + ' bằng phiên ' + co);
      mine[co] = id;
    }
    // Thiết kế đã duyệt: ĐỌC theo các công ty tài khoản được cấp, GHI chỉ ở công ty đang chọn. Bản ghi vừa ghi phải thuộc đúng công ty đang chọn.
    const visible = await ids(s.session);
    assert.ok(
      visible.every((r) => ['hak', 'dh', 'qn'].includes(r.company_id)),
      'chỉ thấy công ty được cấp'
    );
    const own = visible.find((r) => r.id === mine[co]);
    assert.ok(own && own.company_id === co, 'bản ghi vừa ghi thuộc công ty ' + co);
    const draft = await page.evaluate((c) => HAK.Store.get('hak.e2e.draft.' + c, null), co);
    assert.deepEqual(draft, { note: 'nháp ' + co }, 'bản nháp ' + co + ' đúng nội dung');
    // Giao diện không dùng dữ liệu công ty khác: bản ghi công ty khác không thể ghi bằng phiên này.
    const other = seq.find((c) => c !== co);
    const cross = await http(
      '/db/tx',
      { ops: [{ op: 'put', table: 'archive_records', row: { id: tag + '-cross-' + i, company_id: other, meta: '{}' } }] },
      s.session
    );
    const afterCross = await ids(install);
    assert.ok(
      !afterCross.some((r) => r.id === tag + '-cross-' + i && r.company_id !== co),
      'ghi chéo sang ' + other + ' không được tạo bản ghi (trạng thái ' + cross.status + ')'
    );
    step(tag + ' bước ' + (i + 1) + ': ' + co + ' — phiên mới, phiên cũ chết, dữ liệu/bản nháp đúng công ty');
  }
  return mine;
}

// A→B→C→A theo TÀI KHOẢN một công ty (qa_a/qa_b/qa_c): ranh giới đọc/ghi của native khớp từng công ty.
async function walkAccounts(page, install) {
  const seq = [
    ['qa_a', 'hak'],
    ['qa_b', 'dh'],
    ['qa_c', 'qn'],
    ['qa_a', 'hak'],
  ];
  const ownIds = {};
  let prev = null;
  for (let i = 0; i < seq.length; i++) {
    const [user, co] = seq[i];
    await loginUi(page, user, co);
    const s = await state(page);
    assert.equal(s.company, co);
    if (prev) assert.equal((await http('/db/native/session', undefined, prev)).status, 401, 'phiên tài khoản trước đã chết');
    assert.deepEqual(prev ? await leaks(page, prev) : [], []);
    if (!ownIds[co]) {
      const id = 'acct-rec-' + co;
      const w = await page.evaluate(
        async ([rid, c]) => {
          try {
            await HAK.Storage.call('/db/tx', {
              ops: [{ op: 'put', table: 'archive_records', row: { id: rid, company_id: c, meta: '{}' } }],
            });
            return 'ok';
          } catch (e) {
            return String(e.code || e.status || e.message);
          }
        },
        [id, co]
      );
      assert.equal(w, 'ok');
      ownIds[co] = id;
    }
    const visible = await ids(s.session);
    assert.ok(
      visible.length > 0 && visible.every((r) => r.company_id === co),
      user + ' chỉ thấy dữ liệu công ty ' + co + ': ' + JSON.stringify(visible)
    );
    assert.ok(visible.some((r) => r.id === ownIds[co]));
    for (const [oc, oid] of Object.entries(ownIds))
      if (oc !== co) assert.ok(!visible.some((r) => r.id === oid), user + ' không thấy dữ liệu ' + oc);
    const other = ['hak', 'dh', 'qn'].find((c) => c !== co);
    const cross = await http(
      '/db/tx',
      { ops: [{ op: 'put', table: 'archive_records', row: { id: 'acct-cross-' + i, company_id: other, meta: '{}' } }] },
      s.session
    );
    const all = await ids(install);
    assert.ok(
      !all.some((r) => r.id === 'acct-cross-' + i && r.company_id === other),
      'ghi chéo sang ' + other + ' phải bị chặn (trạng thái ' + cross.status + ')'
    );
    step('tài khoản ' + user + ' (' + co + ') bước ' + (i + 1) + ': chỉ thấy/ghi công ty mình, phiên trước đã chết');
    prev = s.session;
    await page.locator('#btnLogout').click();
    await page.locator('#auPw').waitFor({ timeout: 60000 });
    assert.equal((await http('/db/native/session', undefined, prev)).status, 401, 'đăng xuất thu hồi phiên');
    prev = null;
  }
}

function logTcpCounts(stage) {
  if (process.platform !== 'win32') return;
  try {
    const port = ':' + new URL(base).port;
    const counts = { total: {}, hakDocs: {} };
    const lines = execFileSync('netstat.exe', ['-ano', '-p', 'tcp'], { encoding: 'utf8', timeout: 10000 });
    for (const line of lines.split(/\r?\n/)) {
      const [protocol, local, remote, state] = line.trim().split(/\s+/);
      if (protocol !== 'TCP') continue;
      counts.total[state] = (counts.total[state] || 0) + 1;
      if (local.endsWith(port) || remote.endsWith(port)) {
        counts.hakDocs[state] = (counts.hakDocs[state] || 0) + 1;
      }
    }
    console.log('[tcp] ' + stage + ' ' + JSON.stringify(counts));
  } catch (error) {
    console.warn('[tcp] ' + stage + ' không đọc được trạng thái (' + error.code + ')');
  }
}

async function main() {
  logTcpCounts('trước ca chuyển công ty');
  const browser = await chromium.launch(
    process.env.HAK_CHROMIUM ? { executablePath: process.env.HAK_CHROMIUM, args: ['--no-sandbox'] } : {}
  );
  const errors = [];
  try {
    const install = (await http('/db/native/login', { username: 'qa_install', password: fx.PASSWORD })).json.session;
    assert.ok(install, 'quản trị chính đăng nhập bằng API để đối chiếu');
    const page = await (await browser.newContext()).newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('requestfailed', (request) => {
      const target = new URL(request.url());
      if (target.origin === base) {
        console.warn('[tcp] ' + request.method() + ' ' + target.pathname + ' ' + request.failure()?.errorText);
      }
    });
    page.on('dialog', (d) => d.accept());
    await page.goto(url);
    await page.evaluate(() => HAK.Storage.whenReady());

    // A→B→C→A (hak → dh → qn → hak)
    const m1 = await walk(page, install, ['hak', 'dh', 'qn', 'hak'], 'abca');
    // quay lại A: dữ liệu A còn đúng, không thêm bản ghi lạ; B và C không thấy dữ liệu của A
    const total = await ids(install);
    for (const co of ['hak', 'dh', 'qn']) {
      const own = total.filter((r) => r.company_id === co && /^abca-rec-/.test(r.id));
      assert.deepEqual(
        own.map((r) => r.id),
        [m1[co]],
        'đúng một bản ghi của ' + co + ' từ lượt A→B→C→A'
      );
    }
    await page.locator('#btnLogout').click();
    await page.locator('#auPw').waitFor({ timeout: 60000 });
    const last = (await page.evaluate(() => HAK.Storage.session)) || null;
    assert.ok(!last || (await http('/db/native/session', undefined, last)).status === 401, 'sau đăng xuất phiên chết');
    await walkAccounts(page, install);
    // HAK → ĐẠI HIỆP → HAK (lượt thứ hai, đăng nhập mới)
    await walk(page, install, ['hak', 'dh', 'hak'], 'hdh');
    await page.locator('#btnLogout').click();
    await page.locator('#auPw').waitFor({ timeout: 60000 });
    assert.deepEqual(errors, [], 'không có lỗi trang: ' + errors.join(' | '));
    console.log('Chuyển công ty qua giao diện A→B→C→A và HAK→ĐH→HAK: đạt');
  } catch (error) {
    logTcpCounts('khi ca chuyển công ty lỗi');
    throw error;
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
