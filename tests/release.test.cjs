const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { execFileSync } = require('node:child_process');
test('release excludes recovery/reset tools but preserves runtime assets', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-release-test-'));
  try {
    fs.mkdirSync(path.join(dir, 'app/js'), { recursive: true });
    for (const f of ['index.html', 'MoKhoa_1Lan_1.html', 'XoaSach_DuLieu_HAK.html', 'js/main.js'])
      fs.writeFileSync(path.join(dir, 'app', f), 'test');
    execFileSync(process.execPath, [path.resolve('tools/build-release.cjs')], { cwd: dir });
    assert.ok(fs.existsSync(path.join(dir, 'dist/app/index.html')));
    assert.ok(fs.existsSync(path.join(dir, 'dist/app/js/main.js')));
    assert.ok(!fs.existsSync(path.join(dir, 'dist/app/MoKhoa_1Lan_1.html')));
    assert.ok(!fs.existsSync(path.join(dir, 'dist/app/XoaSach_DuLieu_HAK.html')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('bộ cài NSIS loại đúng các file khôi phục / cấu hình dev như bản portable (không đóng .hakquality.json vào bộ cài)', () => {
  const nsi = fs.readFileSync(path.resolve('installer/setup.nsi'), 'utf8'),
    line = nsi.split(/\r?\n/).find((l) => /File \/r/.test(l)) || '';
  for (const pat of ['MoKhoa_1Lan*.html', 'XoaSach_DuLieu*.html', '.hakquality.json'])
    assert.ok(line.includes('/x "' + pat + '"'), 'setup.nsi phải loại ' + pat + ' — dòng: ' + line);
});

test('workflow lưu bộ cài đã kiểm để phân phối nội bộ', () => {
  const y = fs.readFileSync(path.resolve('.github/workflows/build-setup.yml'), 'utf8');
  assert.match(y, /workflow_dispatch:/);
  assert.match(y, /contents: read/);
  assert.match(y, /actions\/upload-artifact@/);
  assert.doesNotMatch(y, /(?:softprops\/action-gh-release|gh release (?:create|upload))/);
  assert.doesNotMatch(y, /build\.ps1.*-Qa/);
});

test('workflow đăng bản chỉ đăng bộ cài đã ghim, chạy tay trên main và không đăng đè', () => {
  const y = fs.readFileSync(path.resolve('.github/workflows/publish-release.yml'), 'utf8');
  const on = y.slice(y.indexOf('\non:'), y.indexOf('\npermissions:'));
  assert.match(on, /workflow_dispatch:/);
  assert.doesNotMatch(on, /\b(?:push|pull_request|schedule|workflow_run):/);
  assert.match(y, /github\.ref == 'refs\/heads\/main'/);
  assert.match(y, /installer\/qa-artifact-pin\.json/);
  assert.match(y, /INPUT_VERSION" != "\$version"/, 'người chạy phải gõ lại đúng phiên bản ghim');
  assert.match(y, /sha256sum --check SHA256SUMS\.txt/);
  assert.match(y, /git diff --exit-code "\$source" "\$main" -- app installer\/native installer\/setup\.nsi/);
  assert.match(y, /đã có; không đăng đè/);
  assert.doesNotMatch(y, /\$\{\{\s*(?:inputs|github\.event)\.[^}]*\}\}[^\n]*\n?[^\n]*run:/, 'không chèn input thẳng vào lệnh');
  assert.doesNotMatch(y, /npm |build\.ps1|makensis/i, 'không dựng lại bộ cài khi đăng');
});

test('nút đăng bản đòi đủ ba cổng kiểm và không để lại tag hay nháp khi lỗi', () => {
  const y = fs.readFileSync(path.resolve('.github/workflows/publish-release.yml'), 'utf8');
  for (const wf of ['verify-build-artifact.yml', 'verify-pinned-exe.yml', 'upgrade-production.yml']) {
    assert.ok(y.includes(wf), `thiếu cổng ${wf}`);
  }
  assert.match(y, /runs\?status=success/);
  assert.match(y, /git merge-base --is-ancestor "\$head" "\$main"/, 'lượt đạt phải nằm trên commit thuộc main');
  assert.match(y, /git show "\$head:\$pin"/, 'lượt đạt phải mang đúng tệp ghim hiện tại');
  assert.match(y, /--draft --target "\$MAIN"/, 'dựng bản nháp trỏ main, chưa sinh tag');
  assert.doesNotMatch(y, /git push origin "refs\/tags/, 'không đẩy tag trước khi kiểm digest');
  assert.doesNotMatch(y, /--verify-tag/);
  assert.match(y, /trap cleanup EXIT/);
  assert.match(y, /DELETE "repos\/\$REPO\/releases\/\$draft_id"/, 'lỗi trước khi công bố thì xóa bản nháp');
  const digest = y.indexOf('.digest==$digest'),
    publish = y.indexOf('--draft=false');
  assert.ok(digest > 0 && publish > digest, 'chỉ công bố sau khi kiểm digest');
  assert.ok(y.indexOf('published=1') > publish, 'chỉ đánh dấu đã công bố sau lệnh công bố');
  assert.match(y, /select\(\.draft and \.tag_name==/, 'dừng nếu còn bản nháp cùng tag');
});

test('bộ cài chỉ dừng HAKDocs của thư mục cài (không dừng theo tên tiến trình làm ảnh hưởng bản cài / portable khác)', () => {
  const nsi = fs.readFileSync(path.resolve('installer/setup.nsi'), 'utf8'),
    ps = fs.readFileSync(path.resolve('installer/stop-hakdocs.ps1'), 'utf8');
  assert.ok(!/taskkill[^\n]*\/IM\s+HAKDocs/i.test(nsi.replace(/^;.*$/gm, '')), 'không được taskkill theo tên HAKDocs.exe');
  assert.match(nsi, /StopHakDocs "\$PLUGINSDIR\\stop-hakdocs\.ps1"/, 'cài / nâng cấp dùng stop-hakdocs.ps1');
  assert.match(nsi, /StopHakDocs "\$INSTDIR\\stop-hakdocs\.ps1"/, 'gỡ cài đặt dùng bản sao trong thư mục cài');
  assert.match(
    ps,
    /StartsWith\(\$native, \[System\.StringComparison\]::OrdinalIgnoreCase\)/,
    'lọc theo đường dẫn, không phân biệt hoa thường'
  );
  assert.ok(ps.includes("TrimEnd('\\') + '\\'"), 'có dấu \\ cuối để hak-a không khớp hak-a2');
  assert.ok(!/Get-Process[^\n]*\|\s*Stop-Process/.test(ps), 'phải lọc theo đường dẫn trước khi dừng');
});

test('bộ cài không bao giờ xóa dữ liệu SQLite: thư mục dữ liệu nằm ngoài thư mục cài và lời nhắn khi gỡ nêu đường dẫn', () => {
  const nsi = fs.readFileSync(path.join(__dirname, '..', 'installer', 'setup.nsi'), 'utf8');
  const code = nsi
    .split('\n')
    .filter((l) => !/^\s*;/.test(l))
    .join('\n');
  assert.ok(
    !/HAK_XUATHANG/i.test(code.replace(/MessageBox[^\n]*/g, '')),
    'không lệnh nào (Delete / RMDir) đụng thư mục dữ liệu HAK_XUATHANG'
  );
  assert.ok(/InstallDir "\$LOCALAPPDATA\\HAK\\QuanLyXuatHang"/.test(nsi), 'thư mục cài khác thư mục dữ liệu');
  assert.ok(/MessageBox[^\n]*HAK_XUATHANG\\data/.test(nsi), 'lời nhắn khi gỡ nêu nơi giữ dữ liệu');
  assert.ok(/IfSilent \+2/.test(nsi), 'gỡ im lặng không hiện hộp thoại');
  assert.ok(!/RMDir \/r "\$INSTDIR"/.test(nsi), 'không xóa cả thư mục cài theo kiểu đệ quy (chỉ xóa từng thư mục con của app)');
  const hdocs = fs.readFileSync(path.join(__dirname, '..', 'installer', 'native', 'HAKDocs.cs'), 'utf8');
  assert.ok(
    /HAK_XUATHANG[\s\S]{0,40}data/.test(hdocs) || /\"HAK_XUATHANG\",\"data\"/.test(hdocs),
    'HAKDocs đặt cơ sở dữ liệu trong %LOCALAPPDATA%\\HAK_XUATHANG\\data'
  );
});
