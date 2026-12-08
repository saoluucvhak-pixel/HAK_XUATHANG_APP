param(
  [Parameter(Mandatory=$true)][string]$SetupPath,
  [string]$ExpectedVersion='2.22.2',
  [switch]$AllowExistingInstall,
  [string]$PreviousSetupPath,
  [string]$PreviousVersion
)
$ErrorActionPreference='Stop'
$setup=(Resolve-Path -LiteralPath $SetupPath).Path
$base=[IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$root=Join-Path $base ('hak-install-test-'+[guid]::NewGuid().ToString('N'))
$install=Join-Path $root 'app'
$keys=@('HKCU\Software\HAK\QuanLyXuatHang','HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\HAK_QuanLyXuatHang')
$hadKeys=@($keys|ForEach-Object {Test-Path ($_.Replace('HKCU\','HKCU:\'))})
if(($hadKeys -contains $true) -and !$AllowExistingInstall){throw 'An existing HAK installation is registered. Use a disposable Windows user or explicitly allow a backed-up test.'}
$links=@(
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'HAK - Quan ly xuat hang.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'HAK\Quan ly xuat hang.lnk')
)
$hadLinks=@($links|ForEach-Object {Test-Path -LiteralPath $_})
New-Item -ItemType Directory -Path $root | Out-Null
for($i=0;$i -lt $keys.Count;$i++){
  if($hadKeys[$i]){& reg.exe export $keys[$i] (Join-Path $root "$i.reg") /y | Out-Null; if($LASTEXITCODE -ne 0){throw 'Cannot back up existing registry'}}
  if($hadLinks[$i]){Copy-Item -LiteralPath $links[$i] -Destination (Join-Path $root "$i.lnk")}
}
function Run-Setup {
  $p=Start-Process -FilePath $setup -ArgumentList "/S /D=$install" -WorkingDirectory $root -WindowStyle Hidden -Wait -PassThru
  if($p.ExitCode -ne 0){throw "Setup failed with exit $($p.ExitCode)"}
}
function Start-FixtureHelper([string]$DataPath) {
  $savedData=$env:HAK_DATA_DIR
  $savedActivate=$env:HAK_DB_ACTIVATE
  try {
    $env:HAK_DATA_DIR=$DataPath
    $env:HAK_DB_ACTIVATE='1'
    $helper=Start-Process -FilePath (Join-Path $install 'native/HAKDocs.exe') -ArgumentList '--serve' -WorkingDirectory $root -WindowStyle Hidden -PassThru
    return $helper
  } finally {
    $env:HAK_DATA_DIR=$savedData
    $env:HAK_DB_ACTIVATE=$savedActivate
  }
}
function Connect-FixtureHelper($Helper,[string]$DataPath) {
  $baseUrl='http://127.0.0.1:31879'
  $tokenPath=Join-Path $install 'native/hakdocs-token.js'
  for($attempt=0;$attempt -lt 30;$attempt++){
    $Helper.Refresh()
    if($Helper.HasExited){throw 'Fixture helper exited before startup'}
    try {
      $source=Get-Content -LiteralPath $tokenPath -Raw
      $token=[regex]::Match($source,"HAK_DOCS_TOKEN='([0-9a-f]{32})'").Groups[1].Value
      if($token){
        $headers=@{'X-HAK-Client'='documents-v1';'X-HAK-Token'=$token}
        $status=Invoke-RestMethod "$baseUrl/db/status" -Headers $headers -TimeoutSec 2
        if(($status.dataDir -eq $DataPath -or (Test-Path (Join-Path $DataPath 'hak.db.identity'))) -and $status.active -eq 'sqlite'){
          $session=Invoke-RestMethod "$baseUrl/db/session" -Headers $headers -Method Post -ContentType 'application/json' -Body '{"user":"setup-fixture"}' -TimeoutSec 2
          $headers['X-HAK-Session']=$session.session
          return $headers
        }
      }
    } catch {
      # A starting fixture may not yet have published its token or opened its DB.
    }
    Start-Sleep -Milliseconds 300
  }
  throw 'Isolated SQLite helper did not start'
}
function Invoke-FixtureDb($Headers,[string]$Operation,$Body) {
  Invoke-RestMethod "http://127.0.0.1:31879/db/$Operation" -Headers $Headers -Method Post -ContentType 'application/json' -Body (ConvertTo-Json -InputObject $Body -Depth 8 -Compress) -TimeoutSec 10
}
function Verify-Install {
  $text=Get-Content (Join-Path $install 'js\version.js') -Raw
  if(!$text.Contains("HAK.VERSION = '$ExpectedVersion'")){throw 'Installed application version mismatch'}
  if((Get-Item (Join-Path $install 'native\HAKDocs.exe')).Length -lt 80000){throw 'Obsolete native helper'}
  $reg=Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\HAK_QuanLyXuatHang'
  if($reg.DisplayVersion -ne $ExpectedVersion -or $reg.InstallLocation -ne $install){throw 'Uninstall metadata mismatch'}
  if($reg.UninstallString -ne ('"'+(Join-Path $install 'Uninstall.exe')+'"')){throw 'Uninstall command must quote the path'}
  $shell=New-Object -ComObject WScript.Shell
  foreach($link in $links){
    if(!(Test-Path -LiteralPath $link)){throw "Missing shortcut $link"}
    if($shell.CreateShortcut($link).TargetPath -ne (Join-Path $install 'native\HAKDocs.exe')){throw 'Shortcut target mismatch'}
  }
  if(Get-ChildItem -LiteralPath $install -File | Where-Object Name -Match '^(MoKhoa_1Lan|XoaSach_DuLieu)|^\.hakquality\.json$'){throw 'Development/reset utility shipped'}
}
try {
  $data=Join-Path $root 'SQLite data outside app'
  New-Item -ItemType Directory -Path $data | Out-Null
  $sentinel=Join-Path $data 'hak.db'
  [IO.File]::WriteAllBytes($sentinel,[byte[]](0,1,2,127,128,255))
  $hash=(Get-FileHash -LiteralPath $sentinel).Hash
  Run-Setup
  Verify-Install
  $modeFile=Join-Path $install 'js\install-mode.js'
  if((Get-Content -LiteralPath $modeFile -Raw) -notmatch '"mode":"new"'){throw 'Fresh install did not record the new-install mode'}
  'PASS fresh install, shortcuts, version and uninstall metadata'
  # Hold the same kernel object as an active Setup, with no race against extraction time.
  $created=$false
  $mutex=[Threading.Mutex]::new($false,'Local\HAK.QuanLyXuatHang.Setup',[ref]$created)
  try {
    if(!$created){throw 'An unexpected concurrent Setup is already running'}
    $versionFile=Join-Path $install 'js/version.js'
    $versionHash=(Get-FileHash -LiteralPath $versionFile).Hash
    $blocked=Start-Process -FilePath $setup -ArgumentList "/S /D=$install" -WorkingDirectory $root -WindowStyle Hidden -Wait -PassThru
    if($blocked.ExitCode -eq 0){throw 'Concurrent Setup reported success'}
    $blockedUninstall=Start-Process -FilePath (Join-Path $install 'Uninstall.exe') -ArgumentList "/S _?=$install" -WorkingDirectory $root -WindowStyle Hidden -Wait -PassThru
    if($blockedUninstall.ExitCode -eq 0){throw 'Uninstaller ran while Setup was active'}
    Verify-Install
    if((Get-FileHash -LiteralPath $versionFile).Hash -ne $versionHash){throw 'Concurrent Setup changed application files'}
    if(@(Get-ChildItem -LiteralPath $root -Directory -Filter 'app.hak-stage-*').Count){throw 'Concurrent Setup staged changes'}
    'PASS Setup and uninstall reject an active Setup mutex and preserve the installed app'
  } finally {
    $mutex.Dispose()
  }
  [IO.File]::WriteAllText((Join-Path $install 'user-note.txt'),'preserve user-added files')
  $pendingLogin='window.HAK_INSTALL_LOGIN = {"id":"11111111111111111111111111111111","state":{"v":2,"mode":"single","profileId":"local","users":[]}};'
  $loginFile=Join-Path $install 'js\install-login.js'
  [IO.File]::WriteAllText($loginFile,$pendingLogin)
  Run-Setup
  Verify-Install
  $previous=@(Get-ChildItem -LiteralPath $root -Directory -Filter "app.previous-v$ExpectedVersion-*")
  if($previous.Count -ne 1){throw 'Expected exactly one preserved previous installation'}
  if((Get-Content (Join-Path $previous[0].FullName 'user-note.txt') -Raw) -ne 'preserve user-added files'){throw 'Previous user file was lost'}
  if((Get-Content -LiteralPath $loginFile -Raw) -ne $pendingLogin){throw 'Pending first-run login choice was lost during upgrade'}
  if((Get-Content -LiteralPath $modeFile -Raw) -notmatch '"mode":"update"'){throw 'Upgrade did not record the update mode'}
  'PASS upgrade preserves previous user files and pending login choice'
  $occupied=Join-Path $root 'not a HAK installation'
  New-Item -ItemType Directory -Path $occupied | Out-Null
  $foreignFile=Join-Path $occupied 'user-file.txt'
  [IO.File]::WriteAllText($foreignFile,'keep this file')
  $failed=Start-Process -FilePath $setup -ArgumentList "/S /D=$occupied" -WorkingDirectory $root -WindowStyle Hidden -Wait -PassThru
  if($failed.ExitCode -eq 0){throw 'Failed install reported success'}
  if((Get-Content -LiteralPath $foreignFile -Raw) -ne 'keep this file'){throw 'Failed install changed destination file'}
  Verify-Install
  'PASS failed install returns nonzero, retains destination and registered application'
  $un=Start-Process -FilePath (Join-Path $install 'Uninstall.exe') -ArgumentList "/S _?=$install" -WorkingDirectory $root -WindowStyle Hidden -Wait -PassThru
  if($un.ExitCode -ne 0){throw "Uninstall failed with exit $($un.ExitCode)"}
  if((Test-Path (Join-Path $install 'index.html')) -or (Test-Path (Join-Path $install 'native\HAKDocs.exe'))){throw 'Application payload remains'}
  if(Test-Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\HAK_QuanLyXuatHang'){throw 'Uninstall registration remains'}
  if((Get-FileHash -LiteralPath $sentinel).Hash -ne $hash){throw 'Uninstall changed data outside installation'}
  if(!(Test-Path (Join-Path $previous[0].FullName 'user-note.txt'))){throw 'Uninstall removed previous user files'}
  Run-Setup
  Verify-Install
  if((Get-FileHash -LiteralPath $sentinel).Hash -ne $hash){throw 'Reinstall changed external data'}
  'PASS uninstall/reinstall preserves data outside the application'
  if($PreviousSetupPath){
    # G3: nâng cấp từ BỘ CÀI PRODUCTION LIỀN TRƯỚC (đã phát hành) lên bộ cài ứng viên, trên môi trường sạch
    if(!$PreviousVersion){throw 'PreviousVersion is required with PreviousSetupPath'}
    $prevSetup=(Resolve-Path -LiteralPath $PreviousSetupPath).Path
    $un2=Start-Process -FilePath (Join-Path $install 'Uninstall.exe') -ArgumentList "/S _?=$install" -WorkingDirectory $root -WindowStyle Hidden -Wait -PassThru
    if($un2.ExitCode -ne 0){throw "Uninstall before previous-version test failed with exit $($un2.ExitCode)"}
    $pi=Start-Process -FilePath $prevSetup -ArgumentList "/S /D=$install" -WorkingDirectory $root -WindowStyle Hidden -Wait -PassThru
    if($pi.ExitCode -ne 0){throw "Previous production setup failed with exit $($pi.ExitCode)"}
    if(!(Get-Content (Join-Path $install 'js\version.js') -Raw).Contains("HAK.VERSION = '$PreviousVersion'")){throw 'Previous production setup installed an unexpected version'}
    [IO.File]::WriteAllText((Join-Path $install 'user-note.txt'),'preserve user-added files across production upgrade')
    $beforePrev=@(Get-ChildItem -LiteralPath $root -Directory -Filter "app.previous-v$ExpectedVersion-*").Count
    $fixtureDir=Join-Path $root 'production-upgrade-fixture'
    $fixtureKey='hak.setup.qa'
    $fixtureValue='{"kind":"installer-test","count":28}'
    $beforeHelper=$null
    $afterHelper=$null
    try {
      $beforeHelper=Start-FixtureHelper $fixtureDir
      $beforeHeaders=Connect-FixtureHelper $beforeHelper $fixtureDir
      $write=@{ops=@(@{op='put';table='kv';row=@{key=$fixtureKey;val=$fixtureValue;updated_at=([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())}})}
      $null=Invoke-FixtureDb $beforeHeaders 'tx' $write
      $query=@{table='kv';where=@{key=$fixtureKey};cols=@('key','val')}
      $before=Invoke-FixtureDb $beforeHeaders 'query' $query
      if(@($before.rows).Count -ne 1 -or $before.rows[0].val -cne $fixtureValue){throw 'Could not seed real production SQLite fixture'}
      $bindingPath=Join-Path $fixtureDir 'hak.db.identity'
      $identity=if(Test-Path -LiteralPath $bindingPath){Get-Content -LiteralPath $bindingPath -Raw}
      Run-Setup
      if(!$beforeHelper.WaitForExit(5000)){throw 'Upgrade left the previous installation helper running'}
      Verify-Install
      $afterHelper=Start-FixtureHelper $fixtureDir
      $afterHeaders=Connect-FixtureHelper $afterHelper $fixtureDir
      $after=Invoke-FixtureDb $afterHeaders 'query' $query
      if(@($after.rows).Count -ne 1 -or $after.rows[0].val -cne $fixtureValue){throw 'Upgrade did not preserve the real SQLite record'}
      $afterIdentity=(Get-Content -LiteralPath $bindingPath -Raw).Trim()
      $parsedIdentity=[guid]::Empty
      if(![guid]::TryParseExact($afterIdentity,'D',[ref]$parsedIdentity)){throw 'Upgrade did not create a valid SQLite database identity'}
      if($identity -and $afterIdentity -cne $identity.Trim()){throw 'Upgrade changed an existing SQLite database identity'}
      $integrity=Invoke-FixtureDb $afterHeaders 'check' @{}
      if(!$integrity.ok){throw 'SQLite integrity failed after production upgrade'}
      'PASS production upgrade shuts down installed HAKDocs and preserves real SQLite record and integrity, and verifies database identity'
    } finally {
      foreach($helper in @($beforeHelper,$afterHelper)){
        if($null -ne $helper){
          $helper.Refresh()
          if(!$helper.HasExited){Stop-Process -Id $helper.Id -Force; $null=$helper.WaitForExit(5000)}
          $helper.Dispose()
        }
      }
    }
    if((Get-Content -LiteralPath $modeFile -Raw) -notmatch '"mode":"update"'){throw 'Upgrade from previous production did not record the update mode'}
    $prevDirs=@(Get-ChildItem -LiteralPath $root -Directory -Filter "app.previous-v$ExpectedVersion-*")
    if($prevDirs.Count -ne ($beforePrev+1)){throw 'Upgrade from previous production did not preserve exactly one new previous installation'}
    $kept=@($prevDirs|Where-Object { Test-Path (Join-Path $_.FullName 'user-note.txt') } | Where-Object { (Get-Content (Join-Path $_.FullName 'user-note.txt') -Raw) -eq 'preserve user-added files across production upgrade' })
    if(!$kept){throw 'User file from the previous production installation was lost'}
    if(!(Get-Content (Join-Path $kept[0].FullName 'js\version.js') -Raw).Contains("HAK.VERSION = '$PreviousVersion'")){throw 'Preserved previous installation is not the previous production version'}
    if((Get-FileHash -LiteralPath $sentinel).Hash -ne $hash){throw 'Upgrade from previous production changed data outside installation'}
    "PASS upgrade from previous production installer v$PreviousVersion to v$ExpectedVersion preserves data, user files and previous copy"
    # Roll back with the published previous installer against the same data directory.
    $rollback=Start-Process -FilePath $prevSetup -ArgumentList "/S /D=$install" -WorkingDirectory $root -WindowStyle Hidden -Wait -PassThru
    if($rollback.ExitCode -ne 0){throw "Rollback setup failed with exit $($rollback.ExitCode)"}
    if(!(Get-Content (Join-Path $install 'js\version.js') -Raw).Contains("HAK.VERSION = '$PreviousVersion'")){throw 'Rollback installed an unexpected version'}
    $rollbackHelper=Start-FixtureHelper $fixtureDir
    try {
      $rollbackHeaders=Connect-FixtureHelper $rollbackHelper $fixtureDir
      $restored=Invoke-FixtureDb $rollbackHeaders 'query' $query
      if(@($restored.rows).Count -ne 1 -or $restored.rows[0].val -cne $fixtureValue){throw 'Rollback did not preserve the real SQLite record'}
      if((Get-Content -LiteralPath $bindingPath -Raw).Trim() -cne $afterIdentity){throw 'Rollback changed database identity'}
      if(!(Invoke-FixtureDb $rollbackHeaders 'check' @{}).ok){throw 'SQLite integrity failed after rollback'}
      "PASS rollback to v$PreviousVersion preserves real SQLite data, database identity and integrity"
    } finally {
      if(!$rollbackHelper.HasExited){Stop-Process -Id $rollbackHelper.Id -Force; $null=$rollbackHelper.WaitForExit(5000)}
      $rollbackHelper.Dispose()
    }
  } else { 'SKIP upgrade from previous production installer (no previous release available)' }
} finally {
  for($i=0;$i -lt $keys.Count;$i++){
    if($hadKeys[$i]){& reg.exe import (Join-Path $root "$i.reg") | Out-Null}
    else{Remove-Item -LiteralPath ($keys[$i].Replace('HKCU\','HKCU:\')) -Recurse -Force -ErrorAction SilentlyContinue}
    if($hadLinks[$i]){Copy-Item -LiteralPath (Join-Path $root "$i.lnk") -Destination $links[$i] -Force}
    else{Remove-Item -LiteralPath $links[$i] -Force -ErrorAction SilentlyContinue}
  }
  $resolved=[IO.Path]::GetFullPath($root)
  if(!$resolved.StartsWith($base.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase) -or [IO.Path]::GetFileName($resolved) -notlike 'hak-install-test-*'){throw 'Unsafe test cleanup path'}
  Remove-Item -LiteralPath $resolved -Recurse -Force
}
