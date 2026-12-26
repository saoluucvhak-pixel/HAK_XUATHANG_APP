$ErrorActionPreference = 'Stop'
$temp = Join-Path ([IO.Path]::GetTempPath()) ('hak-native-selftest-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp | Out-Null
$denialLog = Join-Path $temp 'denial-audit.log'
$atomicLog = Join-Path $temp 'atomic-save.log'
try {
  $boundary = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-native-boundary' -Wait -PassThru
  if ($boundary.ExitCode -ne 0) { throw 'Native boundary self-test failed' }
  # Synthetic vectors from Node crypto, never production credentials.
  $fixture = Join-Path $temp 'hak-password-fixture.json'
  node -e "const c=require('node:crypto'),f=require('node:fs'),secret='Mat khau tieng Viet',salt='abcdefghijklmnop',sha=s=>c.createHash('sha256').update(s,'utf8').digest('hex');let legacy=sha(salt+':'+secret);for(let i=0;i<2000;i++)legacy=sha(legacy+salt);const hash=c.pbkdf2Sync(secret,salt,210000,32,'sha256').toString('hex');const p={secret,salt,hash,alg:'p2',iter:210000,expected:true};f.writeFileSync(process.argv[1],JSON.stringify([p,{...p,secret:'wrong',expected:false},{...p,iter:1,expected:false},{...p,alg:'unknown',expected:false},{...p,hash:'bad',expected:false},{...p,hash:legacy,alg:null,iter:0},{...p,hash:legacy,alg:null,iter:0,secret:'wrong',expected:false}]))" $fixture
  if ($LASTEXITCODE -ne 0) { throw 'Password fixture generation failed' }
  $verify = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList @('--selftest-password', ('"' + $fixture + '"')) -Wait -PassThru
  Remove-Item $fixture -Force
  if ($verify.ExitCode -ne 0) { throw 'Native password compatibility failed' }
  $throttle = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-login-throttle' -Wait -PassThru
  if ($throttle.ExitCode -ne 0) { throw 'Native login throttle self-test failed' }
  $accounts = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-native-accounts' -Wait -PassThru
  if ($accounts.ExitCode -ne 0) { throw 'Native account validation self-test failed' }
  $installAdmin = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-install-admin' -Wait -PassThru
  if ($installAdmin.ExitCode -ne 0) { throw 'Install Admin SID binding self-test failed' }
  $denial = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-denial-audit' -Wait -PassThru -RedirectStandardOutput $denialLog
  Get-Content $denialLog | Select-Object -Last 14
  if ($denial.ExitCode -ne 0) { Get-Content $denialLog | Where-Object { $_ -like 'FAIL*' } | Select-Object -First 20; throw 'Nhật ký từ chối quyền do HAKDocs tạo (giới hạn, gộp, chuẩn hóa) lỗi' }
  $paths = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-download-paths' -Wait -PassThru
  if ($paths.ExitCode -ne 0) { throw 'Native download path self-test failed' }
  Write-Host 'Native download paths: deleted file, directory and UNC checks passed'
  $atomic = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList @('--selftest-atomic-save', ('"' + (Join-Path $temp 'atomic-save') + '"')) -Wait -PassThru -RedirectStandardOutput $atomicLog
  Get-Content $atomicLog | Select-Object -Last 12
  if ($atomic.ExitCode -ne 0) { Get-Content $atomicLog | Where-Object { $_ -like 'FAIL*' } | Select-Object -First 20; throw 'Ghi chứng từ nguyên tử: dừng tiến trình giữa lúc xuất (Word/PDF) lỗi' }
  $store = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-credential-store' -Wait -PassThru
  if ($store.ExitCode -ne 0) { throw 'Native credential store self-test failed' }
  $login = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-native-login' -Wait -PassThru
  if ($login.ExitCode -ne 0) { throw 'Native login integration self-test failed' }
  $retryAfter = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-retry-after' -Wait -PassThru
  if ($retryAfter.ExitCode -ne 0) { throw 'Native Retry-After response self-test failed' }
  $nativeRoutes = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-native-account-routes' -Wait -PassThru
  if ($nativeRoutes.ExitCode -ne 0) { throw 'Native account endpoint dispatch self-test failed' }
  $sessions = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-native-sessions' -Wait -PassThru
  if ($sessions.ExitCode -ne 0) { throw 'Native authenticated session self-test failed' }
  # Compare native account-mode permission matrix against the existing JS policy.
  $permFixture = Join-Path $temp 'hak-native-permissions.json'
  node -e "const p=require('./app/js/permissions.js'),fs=require('node:fs'),rows=[];for(const role of ['admin','entry','view','unknown',null])for(const permission of [...Object.keys(p.MATRIX),'unknown',null])rows.push({role,permission,allowed:p.can(role,permission),stepUp:p.needsStepUp(permission)});fs.writeFileSync(process.argv[1],JSON.stringify(rows))" $permFixture
  if ($LASTEXITCODE -ne 0) { throw 'Permission fixture generation failed' }
  $perms = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList @('--selftest-native-permissions', ('"' + $permFixture + '"')) -Wait -PassThru
  Remove-Item $permFixture -Force
  if ($perms.ExitCode -ne 0) { throw 'Native permission matrix differs from JS policy' }
  $context = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-company-context' -Wait -PassThru
  if ($context.ExitCode -ne 0) { throw 'Native company context self-test failed' }
  $ownedError = Join-Path $temp 'hak-owned-query-stderr.txt'
  $owned = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-owned-query' -RedirectStandardError $ownedError -Wait -PassThru
  if ($owned.ExitCode -ne 0) {
    Get-Content -LiteralPath $ownedError
    throw 'Native SQLite owner query and restore preflight self-test failed'
  }
  $ownMigErr = Join-Path $temp 'hak-own-migration-stderr.txt'
  $ownMig = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-ownership-migration' -RedirectStandardError $ownMigErr -Wait -PassThru
  if ($ownMig.ExitCode -ne 0) { Get-Content -LiteralPath $ownMigErr; throw 'Ownership migration self-test failed' }
  $lockout = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-persistent-lockout' -Wait -PassThru
  if ($lockout.ExitCode -ne 0) { throw 'Native persistent lockout self-test failed' }
  $manifestErr = Join-Path $temp 'hak-manifest-stderr.txt'
  $manifestRun = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-backup-manifest-restore' -RedirectStandardError $manifestErr -Wait -PassThru
  if ($manifestRun.ExitCode -ne 0) { Get-Content -LiteralPath $manifestErr; throw 'Backup Manifest V2 restore binding self-test failed' }
  $tokenRot = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-token-rotation' -Wait -PassThru
  if ($tokenRot.ExitCode -ne 0) { throw 'Token rotation self-test failed' }
  $tokenRenew = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-token-renewal' -Wait -PassThru
  if ($tokenRenew.ExitCode -ne 0) { throw 'Token renewal self-test failed' }
  # Lối tắt HAK mở lại app khi máy chủ còn dưới 2 giờ mã: máy chủ còn hạn trả lời "dùng tiếp", giữ mã; máy chủ tới ngưỡng (giả lập, chỉ bản QA) dừng, xóa mã, nhả cổng.
  $exeText = [Text.Encoding]::Latin1.GetString([IO.File]::ReadAllBytes((Resolve-Path app/native/HAKDocs.exe).Path))
  $qaBuild = $exeText.Contains([Text.Encoding]::Latin1.GetString([Text.Encoding]::Unicode.GetBytes('HAK_TEST_TOKEN_AGED')))
  function Test-Listening { $c = New-Object Net.Sockets.TcpClient; try { $c.Connect('127.0.0.1', 31879); return $true } catch { return $false } finally { $c.Dispose() } }
  function Request-Renewal {
    $req = New-Object Threading.EventWaitHandle($false, [Threading.EventResetMode]::AutoReset, 'Local\HAK.Renew.31879')
    $ans = New-Object Threading.EventWaitHandle($false, [Threading.EventResetMode]::AutoReset, 'Local\HAK.RenewAnswer.31879')
    try { [void]$ans.Reset(); [void]$req.Set(); return $ans.WaitOne(5000) } finally { $req.Dispose(); $ans.Dispose() }
  }
  function Start-TestServe {
    $p = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--serve' -PassThru -WindowStyle Hidden
    for ($i = 0; $i -lt 50 -and -not (Test-Listening); $i++) { Start-Sleep -Milliseconds 100 }
    if (-not (Test-Listening)) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; throw 'HAKDocs --serve không mở cổng' }
    return $p
  }
  $oldDataDir = $env:HAK_DATA_DIR
  $env:HAK_DATA_DIR = Join-Path $temp 'renew-data'
  try {
    $fresh = Start-TestServe
    try {
      $before = Get-Content app/native/hakdocs-token.js -Raw
      if (-not (Request-Renewal)) { throw 'Máy chủ còn hạn mã phải trả lời yêu cầu đổi mã' }
      Start-Sleep -Milliseconds 500
      if ($fresh.HasExited -or -not (Test-Listening)) { throw 'Máy chủ còn hạn mã không được tự dừng' }
      if ((Get-Content app/native/hakdocs-token.js -Raw) -ne $before) { throw 'Máy chủ còn hạn mã không được đổi mã' }
    } finally { Stop-Process -Id $fresh.Id -Force -ErrorAction SilentlyContinue; [void]$fresh.WaitForExit(5000) }
    if ($qaBuild) {
      $env:HAK_NATIVE_TEST_FIXTURE = '1'; $env:HAK_TEST_TOKEN_AGED = '1'
      try { $aged = Start-TestServe } finally { Remove-Item Env:HAK_NATIVE_TEST_FIXTURE, Env:HAK_TEST_TOKEN_AGED }
      try {
        if (-not (Request-Renewal)) { throw 'Máy chủ tới ngưỡng đổi mã phải trả lời yêu cầu' }
        if (-not $aged.WaitForExit(10000)) { throw 'Máy chủ tới ngưỡng đổi mã phải tự dừng' }
        if (Test-Listening) { throw 'Máy chủ tới ngưỡng đổi mã vẫn mở cổng' }
        if (Test-Path app/native/hakdocs-token.js) { throw 'Máy chủ dừng để đổi mã phải xóa mã cũ' }
      } finally { Stop-Process -Id $aged.Id -Force -ErrorAction SilentlyContinue }
      Write-Host 'Đổi máy chủ khi mã sắp hết hạn: đúng'
    }
  } finally { $env:HAK_DATA_DIR = $oldDataDir }
  $cutover = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-sqlite-restore-cutover' -Wait -PassThru
  if ($cutover.ExitCode -ne 0) { throw 'SQLite restore cutover self-test failed' }
  # Thư viện Ed25519 đã ghim: ghi hash/chữ ký Authenticode của DLL để đối chiếu; rồi chạy vector giấy phép V4 của lớp native.
  $bc = Join-Path (Resolve-Path app/native) 'BouncyCastle.Cryptography.dll'
  'BouncyCastle.Cryptography 2.6.2 net461 SHA-256: ' + (Get-FileHash -Algorithm SHA256 $bc).Hash.ToLowerInvariant()
  $sig = Get-AuthenticodeSignature $bc
  'Authenticode: ' + $sig.Status + ' / ' + ($sig.SignerCertificate.Subject)
  $vectors = Join-Path $temp 'license-vectors.json'
  node tools/gen-license-vectors.cjs $vectors
  if ($LASTEXITCODE -ne 0) { throw 'Không sinh được vector giấy phép' }
  $lic = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-license-v4', $vectors -Wait -PassThru -RedirectStandardOutput (Join-Path $temp 'license-vectors.out')
  Get-Content (Join-Path $temp 'license-vectors.out')
  if ($lic.ExitCode -ne 0) { throw 'Native license V4 self-test failed' }
  $reg = Start-Process -FilePath app/native/HAKDocs.exe -ArgumentList '--selftest-license-registry' -Wait -PassThru
  if ($reg.ExitCode -ne 0) { throw 'Native license registry self-test failed' }
} finally { Remove-Item -LiteralPath $temp -Recurse -Force }
