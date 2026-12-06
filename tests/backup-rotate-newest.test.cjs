if (require('./helpers/needs-sqlite.cjs')()) return;
// BK-1: xoay vòng SQLite xóa chính bản vừa ghi khi có bản cũ mang mtime ở tương lai (đồng hồ chỉnh lùi / sao chép từ máy khác)
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  http = require('node:http');
const { createServer } = require(require('node:path').join(__dirname, '..', 'tools/hakdb/server.cjs'));
test('xoay vòng giữ bản vừa ghi và chỉ xóa bản cũ có xác nhận hợp lệ sau khi mở lại', async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'hk-d-')),
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hk-b-'));
  const TOKEN = 'a'.repeat(32);
  let srv;
  const start = async () => {
    srv = createServer({ dataDir: data, token: TOKEN });
    await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  };
  const stop = () => new Promise((ok, no) => srv.close((e) => (e ? no(e) : ok())));
  t.after(async () => {
    if (srv?.listening) await stop();
    for (const folder of [data, dir]) fs.rmSync(folder, { recursive: true, force: true });
  });
  await start();
  const call = (p, body, h) =>
    new Promise((ok, no) => {
      const d = Buffer.from(JSON.stringify(body || {}));
      const r = http.request(
        {
          host: '127.0.0.1',
          port: srv.address().port,
          method: 'POST',
          path: p,
          headers: Object.assign(
            { Origin: 'null', 'X-HAK-Client': 'documents-v1', 'X-HAK-Token': TOKEN, 'Content-Length': d.length },
            h || {}
          ),
        },
        (rs) => {
          const c = [];
          rs.on('data', (x) => c.push(x));
          rs.on('end', () => ok({ status: rs.statusCode, body: JSON.parse(Buffer.concat(c).toString() || 'null') }));
        }
      );
      r.on('error', no);
      r.write(d);
      r.end();
    });
  const sessionHeaders = async () => ({ 'X-HAK-Session': (await call('/db/session', { scope: null, user: 't' })).body.session });
  const { HakDb } = require('../tools/hakdb/engine.cjs');
  const { DatabaseSync } = require('node:sqlite');
  const headers = await sessionHeaders();
  const old = path.join(dir, 'HAK_SQLite_20260101-000000.db');
  const first = await call('/db/backup', { dir, name: path.basename(old) }, headers);
  assert.equal(first.status, 200);
  const foreign = path.join(dir, 'HAK_SQLite_20260102-000000.db');
  const foreignDb = HakDb.open(path.join(data, 'foreign.db'));
  try {
    foreignDb.backup(foreign);
  } finally {
    foreignDb.close();
  }
  const corrupt = path.join(dir, 'HAK_SQLite_20260103-000000.db');
  fs.writeFileSync(corrupt, 'not a database');
  const legacy = path.join(dir, 'HAK_SQLite_20260104-000000.db');
  const legacyDb = new DatabaseSync(legacy);
  try {
    legacyDb.exec('CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  } finally {
    legacyDb.close();
  }
  const proof = (file) => file + '.retention';
  assert.ok(fs.existsSync(proof(old)));
  const sameLineage = path.join(dir, 'HAK_SQLite_20260105-000000.db');
  const copied = path.join(dir, 'HAK_SQLite_20260106-000000.db');
  fs.copyFileSync(old, sameLineage); // hợp lệ và cùng databaseId, thiếu xác nhận
  fs.copyFileSync(old, copied);
  fs.copyFileSync(proof(old), proof(copied)); // xác nhận của một đường dẫn khác
  const altered = path.join(dir, 'HAK_SQLite_20260107-000000.db');
  assert.equal((await call('/db/backup', { dir, name: path.basename(altered) }, headers)).status, 200);
  const alteredDb = new DatabaseSync(altered);
  try {
    alteredDb.exec('PRAGMA user_version = 123');
  } finally {
    alteredDb.close();
  }
  assert.equal(HakDb.inspectSnapshot(altered, first.body.databaseId), first.body.databaseId);
  const journaled = path.join(dir, 'HAK_SQLite_20260108-000000.db');
  assert.equal((await call('/db/backup', { dir, name: path.basename(journaled) }, headers)).status, 200);
  fs.writeFileSync(journaled + '-journal', 'unverified journal');
  const preserved = [
    foreign,
    corrupt,
    legacy,
    sameLineage,
    copied,
    proof(copied),
    altered,
    proof(altered),
    journaled,
    proof(journaled),
    journaled + '-journal',
  ].map((file) => ({ file, bytes: fs.readFileSync(file) }));
  const fut = new Date(Date.now() + 30 * 864e5);
  fs.utimesSync(old, fut, fut); // đồng hồ máy từng chạy lệch +30 ngày
  await stop();
  await start();
  const activeHeaders = await sessionHeaders();
  const blockedProof = path.join(dir, 'HAK_SQLite_20260109-000000.db');
  fs.writeFileSync(proof(blockedProof), 'tệp đã tồn tại');
  const rejected = await call('/db/backup', { dir, name: path.basename(blockedProof), keep: 1 }, activeHeaders);
  assert.equal(rejected.status, 500);
  assert.match(rejected.body.error.message, /giữ lại bản SQLite/);
  assert.equal(fs.readFileSync(proof(blockedProof), 'utf8'), 'tệp đã tồn tại');
  assert.equal(HakDb.inspectSnapshot(blockedProof, first.body.databaseId), first.body.databaseId);
  assert.ok(fs.existsSync(old), 'không xoay vòng nếu chưa công bố được xác nhận cho bản mới');
  const r = await call('/db/backup', { dir, keep: 1 }, activeHeaders);
  assert.equal(r.status, 200);
  assert.ok(fs.existsSync(r.body.path), 'bản vừa ghi phải còn tồn tại');
  assert.deepEqual(r.body.removed, [path.basename(old)]);
  assert.equal(fs.existsSync(old), false);
  assert.equal(fs.existsSync(proof(old)), false);
  assert.ok(fs.existsSync(proof(r.body.path)));
  assert.ok(fs.existsSync(blockedProof));
  for (const { file, bytes } of preserved) assert.deepEqual(fs.readFileSync(file), bytes);
});
