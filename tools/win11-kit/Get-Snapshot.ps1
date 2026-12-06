<#
 Chụp "ảnh chụp bằng chứng" của một bản cài HAK Quản lý xuất hàng trên Windows 11 (trước hoặc sau nâng cấp).
 CHỈ ghi tên, kích thước, SHA-256 và số bản ghi — KHÔNG ghi mật khẩu, mã yêu cầu, mã cấp phép, nội dung giấy phép, khóa hay token.
 Cách dùng:  .\Get-Snapshot.ps1 -Label before -OutDir C:\HAK-Evidence
#>
param(
  [Parameter(Mandatory=$true)][ValidateSet('before','after')][string]$Label,
  [Parameter(Mandatory=$true)][string]$OutDir,
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'HAK\QuanLyXuatHang'),
  [string]$DataDir = (Join-Path $env:LOCALAPPDATA 'HAK_XUATHANG\data')
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
function Hash($p) { if (Test-Path -LiteralPath $p -PathType Leaf) { (Get-FileHash -Algorithm SHA256 -LiteralPath $p).Hash.ToLowerInvariant() } else { $null } }
function FileInfoOf($p) { $i = Get-Item -LiteralPath $p -ErrorAction SilentlyContinue; if ($i) { [ordered]@{ exists = $true; bytes = $i.Length; sha256 = (Hash $p) } } else { [ordered]@{ exists = $false } } }

$os = Get-CimInstance Win32_OperatingSystem
$uninstall = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\HAK_QuanLyXuatHang' -ErrorAction SilentlyContinue
$exe = Join-Path $InstallDir 'native\HAKDocs.exe'
$snap = [ordered]@{
  label = $Label; takenAt = (Get-Date).ToUniversalTime().ToString('o')
  os = [ordered]@{ caption = $os.Caption; build = $os.BuildNumber; isWindows11 = ([int]$os.BuildNumber -ge 22000) }
  install = [ordered]@{
    dir = $InstallDir
    displayVersion = $uninstall.DisplayVersion
    hakDocsExe = FileInfoOf $exe
    hakDocsFileVersion = $(if (Test-Path $exe) { (Get-Item $exe).VersionInfo.FileVersion } else { $null })
    bouncyCastleDll = FileInfoOf (Join-Path $InstallDir 'native\BouncyCastle.Cryptography.dll')
    appVersionJs = $(if (Test-Path (Join-Path $InstallDir 'js\version.js')) { (Select-String -Path (Join-Path $InstallDir 'js\version.js') -Pattern "\d+\.\d+\.\d+" | Select-Object -First 1).Matches.Value } else { $null })
  }
  data = [ordered]@{
    dir = $DataDir
    hakDb = FileInfoOf (Join-Path $DataDir 'hak.db')
    nativeCredentials = FileInfoOf (Join-Path $DataDir 'native-credentials.bin')     # chỉ tồn tại/kích thước/hash của tệp đã niêm DPAPI
    nativeLicenses = FileInfoOf (Join-Path $DataDir 'native-licenses.bin')
    backupsCount = $(if (Test-Path (Join-Path $DataDir 'backups')) { @(Get-ChildItem (Join-Path $DataDir 'backups') -File).Count } else { 0 })
  }
}
# Số bản ghi từng bảng (bằng chứng "dữ liệu còn nguyên"): hỏi HAKDocs đang chạy, hoặc mở tạm rồi tắt.
$tokenFile = Join-Path $InstallDir 'native\hakdocs-token.js'
$started = $null
try {
  if (Test-Path $exe) {
    $running = Get-Process -Name HAKDocs -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }
    if (-not $running) { $started = Start-Process -FilePath $exe -ArgumentList '--serve' -PassThru -WindowStyle Hidden }
    $up = $false
    for ($i = 0; $i -lt 40 -and -not $up; $i++) { try { Invoke-RestMethod 'http://127.0.0.1:31879/status' -TimeoutSec 2 | Out-Null; $up = $true } catch { Start-Sleep -Milliseconds 500 } }
    if ($up -and (Test-Path $tokenFile)) {
      $tok = [regex]::Match((Get-Content $tokenFile -Raw), "HAK_DOCS_TOKEN='([0-9a-f]{32})'").Groups[1].Value
      $st = Invoke-RestMethod 'http://127.0.0.1:31879/db/status' -Headers @{ 'X-HAK-Client' = 'documents-v1'; 'X-HAK-Token' = $tok } -TimeoutSec 20
      $snap.database = [ordered]@{ backend = $st.backend; schema = $st.schema; counts = $st.counts }
    } else { $snap.database = [ordered]@{ error = 'HAKDocs không trả lời hoặc thiếu mã bảo vệ' } }
  }
} finally { if ($started) { Stop-Process -Id $started.Id -Force -ErrorAction SilentlyContinue } }
$file = Join-Path $OutDir ("snapshot-$Label.json")
$snap | ConvertTo-Json -Depth 6 | Set-Content -Path $file -Encoding UTF8
"Đã ghi $file"
