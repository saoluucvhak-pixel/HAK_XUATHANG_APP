<#
 Thu thập log QA đã loại dữ liệu nhạy cảm để đính kèm hồ sơ. Che: mã yêu cầu HAK4, mã phản hồi HAKA4, nội dung .haksetup, token/phiên native, mật khẩu, khóa PEM, email.
 Cách dùng:  .\Collect-SanitizedLogs.ps1 -OutDir C:\HAK-Evidence\logs [-Source <thư mục log>]...
 KHÔNG thu thập tệp dữ liệu (db, wal, native-licenses.bin, native-credentials.bin).
#>
param(
  [Parameter(Mandatory = $true)][string]$OutDir,
  [string[]]$Source = @((Join-Path $env:LOCALAPPDATA 'HAK_XUATHANG\data\logs'))
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$rules = @(
  @('HAK4\.[A-Za-z0-9_\-]{8,}', 'HAK4.<đã-che>'),
  @('HAKA4\.[A-Za-z0-9_\-]{8,}', 'HAKA4.<đã-che>'),
  @('native\.[0-9a-fA-F]{64}', 'native.<đã-che>'),
  @('X-HAK-(Token|Session)\s*[:=]\s*\S+', 'X-HAK-$1: <đã-che>'),
  @('(?i)(password|mật khẩu|passwd|secret)\s*[:=]\s*\S+', '$1: <đã-che>'),
  @('-----BEGIN [A-Z ]+-----[\s\S]*?-----END [A-Z ]+-----', '<khóa-đã-che>'),
  @('[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}', '<email-đã-che>')
)
$n = 0
foreach ($dir in $Source) {
  if (-not (Test-Path -LiteralPath $dir)) { "Bỏ qua (không có): $dir"; continue }
  foreach ($f in Get-ChildItem -LiteralPath $dir -File -Recurse | Where-Object { $_.Extension -in '.log', '.txt', '.json' -and $_.Length -lt 20MB }) {
    $text = Get-Content -LiteralPath $f.FullName -Raw -ErrorAction SilentlyContinue
    if ($null -eq $text) { continue }
    foreach ($r in $rules) { $text = [regex]::Replace($text, $r[0], $r[1]) }
    Set-Content -LiteralPath (Join-Path $OutDir ('{0:D3}_{1}' -f $n, $f.Name)) -Value $text -Encoding UTF8
    $n++
  }
}
"Đã ghi $n tệp đã làm sạch vào $OutDir. Đọc lại bằng mắt trước khi gửi; không đăng lên GitHub."
