const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const source = readFileSync(path.join(__dirname, '../installer/native/HAKDocs.cs'), 'utf8');
const workflow = readFileSync(path.join(__dirname, '../.github/workflows/quality.yml'), 'utf8');

test('phiên khởi động chỉ cấp token từ máy chủ và kiểm thử giới hạn thời gian trên Windows', () => {
  const serve = source.slice(source.indexOf('static void Serve()'), source.indexOf('static bool ServerListening()'));
  assert.match(serve, /single\.WaitOne\(0\)[\s\S]*?NewToken\(TokenFile\)[\s\S]*?listener\.Start/);
  assert.doesNotMatch(serve, /ReadAllText/);
  assert.match(source, /token\.Matches\(newValue,StartupTokenTtl-TimeSpan\.FromTicks\(1\)\)/);
  assert.match(source, /!token\.Matches\(newValue,StartupTokenTtl\)/);
  assert.match(workflow, /--selftest-token-rotation/);
  assert.match(workflow, /HAK_DB_PREVIOUS_TOKEN = \$seedTok\s+node tools\/e2e-native-security\.cjs/);
});

test('giao dịch audit native ràng buộc cùng danh sách thao tác trước khi ghi', () => {
  assert.match(source, /if\(ses\.Role!=null\)BindAuditActor\(ops,ses\);[\s\S]*?db\.Tx\(ops,ses\.Scope\)/);
  assert.match(source, /row\["actor"\]=ses\.User/);
  assert.match(workflow, /--selftest-denial-audit/);
});
