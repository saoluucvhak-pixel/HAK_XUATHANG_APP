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

test('lối tắt HAK thay máy chủ còn dưới 2 giờ mã bằng máy chủ mới, không nới thời hạn mã', () => {
  const launcher = readFileSync(path.join(__dirname, '../installer/native/HAKDocs.cs'), 'utf8');
  const serve = source.slice(source.indexOf('static void Serve()'), source.indexOf('static void RetireExpiringServer()'));
  const retire = source.slice(source.indexOf('static void RetireExpiringServer()'), source.indexOf('static bool ServerListening()'));
  // Thời hạn mã giữ nguyên 24 giờ tính từ khi khởi động; ngưỡng đổi 2 giờ trước khi hết hạn.
  assert.match(source, /StartupTokenTtl=TimeSpan\.FromHours\(24\)/);
  assert.match(source, /TokenRenewMargin=TimeSpan\.FromHours\(2\)/);
  assert.match(source, /static bool TokenNeedsRenewal\(TimeSpan elapsed\)\{return elapsed>=StartupTokenTtl-TokenRenewMargin;\}/);
  assert.match(source, /internal bool Matches\(string given,TimeSpan elapsed\)\{\s*if\(elapsed>=StartupTokenTtl\|\|given==null/);
  // Máy chủ tự quyết theo tuổi mã của chính nó: còn hạn thì trả lời "dùng tiếp", tới ngưỡng thì dừng nhận yêu cầu, hoàn tất yêu cầu đang chạy, xóa mã, nhả mutex.
  assert.match(serve, /if\(renew\.WaitOne\(0\)\)\{if\(TokenNeedsRenewal\(token\.Elapsed\)\)\{renewing=true;break;\}answer\.Set\(\);\}/);
  assert.match(
    serve,
    /listener\.Stop\(\);\s*if\(renewing\)answer\.Set\(\);[\s\S]*?Task\.WaitAll[\s\S]*?File\.Delete\(TokenFile\)[\s\S]*?single\.ReleaseMutex\(\)/
  );
  // Trình mở không đọc mã; chờ máy chủ cũ nhả mutex trước khi khởi động máy chủ mới.
  assert.doesNotMatch(retire, /ReadAllText|TokenFile|HAK_DOCS_TOKEN/);
  assert.match(
    retire,
    /renew\.Set\(\);[\s\S]*?answer\.WaitOne\(3000\)[\s\S]*?if\(ServerListening\(\)\)return;[\s\S]*?single\.WaitOne\(TimeSpan\.FromMinutes\(2\)\)/
  );
  assert.match(launcher, /if\(ServerListening\(\)\)RetireExpiringServer\(\);\s*if\(!ServerListening\(\)\)\{/);
  // Giả lập mã đã cũ chỉ có trong bản QA.
  const aged = source.slice(source.indexOf('static TimeSpan InitialTokenAge()'), source.indexOf('static bool TokenOk('));
  assert.match(aged, /#if HAK_QA_BUILD[\s\S]*?HAK_NATIVE_TEST_FIXTURE[\s\S]*?HAK_TEST_TOKEN_AGED[\s\S]*?#endif\s*return TimeSpan\.Zero;/);
  assert.match(launcher, /--selftest-token-renewal"\)return TokenRenewalSelfTest\(\)/);
  assert.match(selftests, /--selftest-token-renewal/);
  assert.match(selftests, /Local\\HAK\.Renew\.31879/);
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
