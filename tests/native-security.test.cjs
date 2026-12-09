const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const native = (part) => readFileSync(path.join(__dirname, '../installer/native/HAKDocs.' + part + '.cs'), 'utf8');
const source = native('Http');
const selftests = readFileSync(path.join(__dirname, '../installer/native/test.ps1'), 'utf8');
const workflow = readFileSync(path.join(__dirname, '../.github/workflows/quality.yml'), 'utf8');

test('phiên khởi động chỉ cấp token từ máy chủ và kiểm thử giới hạn thời gian trên Windows', () => {
  const serve = source.slice(source.indexOf('static void Serve()'), source.indexOf('static bool ServerListening()'));
  assert.match(serve, /single\.WaitOne\(0\)[\s\S]*?NewToken\(TokenFile\)[\s\S]*?listener\.Start/);
  assert.doesNotMatch(serve, /ReadAllText/);
  assert.match(native('Http'), /token\.Matches\(newValue,StartupTokenTtl-TimeSpan\.FromTicks\(1\)\)/);
  assert.match(source, /!token\.Matches\(newValue,StartupTokenTtl\)/);
  assert.match(selftests, /--selftest-token-rotation/);
  assert.match(workflow, /HAK_DB_PREVIOUS_TOKEN = \$seedTok\s+node tools\/e2e-native-security\.cjs/);
});

test('giao dịch audit native ràng buộc cùng danh sách thao tác trước khi ghi', () => {
  assert.match(source, /if\(ses\.Role!=null\)BindAuditActor\(ops,ses\);[\s\S]*?db\.Tx\(ops,ses\.Scope\)/);
  assert.match(native('Auth'), /row\["actor"\]=ses\.User/);
  assert.match(selftests, /--selftest-denial-audit/);
});

test('mọi route kiểm Host trước khi chọn hành động và công cụ dùng phiên đã xác thực', () => {
  const handle = source.slice(source.indexOf('static async Task Handle(TcpClient'));
  assert.match(handle, /!headers\.TryGetValue\("Host",out hostHeader\)\|\|!HostOk\(hostHeader\)[\s\S]*?if\(method=="OPTIONS"\)/);
  assert.match(handle, /path!="\/install-login\/consumed"&&NativeAccounts\.Value\.Enrolled\(\)[\s\S]*?DataSession\(session,path/);
  assert.match(source, /if\(principal!=null\)[\s\S]*?status\["dataDir"\]=DataDir/);
});
test('chính sách khóa quản trị bao gồm tích hợp, mẫu, sổ năm và sao lưu', () => {
  const auth = native('Auth');
  const prefixes = auth.match(/AdminKvPrefixes=\{([^}]+)\}/)[1];
  for (const key of [
    'hak.auth.',
    'hak.config.',
    'hak.license',
    'hak.scope.',
    'hak.gsync.',
    'hak.tpl.',
    'hak.excel.templates.',
    'hak.yearbook.',
    'hak.autobk',
    'hak.sqlbk.',
    'hak.prerestore.',
    'hak.restore.undo.',
    'hak.users.',
  ])
    assert.ok(prefixes.includes('"' + key + '"'), key);
  assert.doesNotMatch(auth.match(/BootstrapPrefixes=([^;]+)/)[1], /hak\.backup\./);
  assert.match(selftests, /--selftest-native-boundary/);
});

test('route hỗ trợ chuyển nguyên lỗi phiên, chặn OCR/tạo thư mục của vai trò chỉ xem và giữ lịch sử theo phiên', () => {
  const handle = source.slice(source.indexOf('static async Task Handle(TcpClient'));
  assert.match(handle, /Reply\(stream,sessionCode,sessionError/);
  assert.match(handle, /action=="create".*?"biz\.write"/);
  assert.match(native('Auth'), /path=="\/ocr"\?"biz\.write"/);
  assert.match(native('Files'), /session\.AccountId,session\.ActiveCompany/);
  assert.match(native('Files'), /FileAttributes\.ReparsePoint/);
});
