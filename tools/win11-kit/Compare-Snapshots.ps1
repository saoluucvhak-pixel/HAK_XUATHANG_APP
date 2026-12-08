<# So sánh ảnh chụp trước/sau nâng cấp: dữ liệu còn nguyên, kho tài khoản/giấy phép còn, phiên bản đã đổi. Kết thúc mã 1 nếu có lỗi. #>
param([Parameter(Mandatory=$true)][string]$OutDir)
$ErrorActionPreference = 'Stop'
$b = Get-Content (Join-Path $OutDir 'snapshot-before.json') -Raw | ConvertFrom-Json
$a = Get-Content (Join-Path $OutDir 'snapshot-after.json') -Raw | ConvertFrom-Json
$bad = 0
function Check($ok, $text) { if ($ok) { "ĐẠT : $text" } else { $script:bad++; "LỖI : $text" } }
Check $a.os.isWindows11 'Chạy trên Windows 11 (build >= 22000)'
Check ($b.install.displayVersion -ne $a.install.displayVersion) ("Phiên bản đã đổi: $($b.install.displayVersion) -> $($a.install.displayVersion)")
Check ($a.install.hakDocsExe.exists -and $a.install.hakDocsExe.sha256 -ne $b.install.hakDocsExe.sha256) 'HAKDocs.exe đã được thay bằng bản mới'
Check ($a.install.bouncyCastleDll.exists) 'Thư viện Ed25519 (BouncyCastle) có mặt cạnh HAKDocs.exe'
Check ($a.data.hakDb.exists) 'Cơ sở dữ liệu hak.db còn sau nâng cấp'
if ($b.database.counts -and $a.database.counts) {
  foreach ($p in $b.database.counts.PSObject.Properties) {
    $after = $a.database.counts.($p.Name)
    Check ($after -ge $p.Value) ("Bảng $($p.Name): trước $($p.Value), sau $after (không được giảm)")
  }
} else { Check $false 'Thiếu số bản ghi trước hoặc sau' }
if ($b.data.nativeLicenses.exists) { Check ($a.data.nativeLicenses.exists) 'Sổ giấy phép native còn' }
if ($b.data.nativeCredentials.exists) { Check ($a.data.nativeCredentials.exists) 'Kho tài khoản native còn' }
''
if ($bad) { "Có $bad mục LỖI."; exit 1 } else { 'Mọi mục tự động đều đạt. Còn các bước bằng tay trong README_WIN11.md.' }
