param(
  [Parameter(Mandatory)][string]$Directory,
  [Parameter(Mandatory)][string]$RunId,
  [Parameter(Mandatory)][string]$ExpectedCommit,
  [Parameter(Mandatory)][string]$ExpectedSha256,
  [Parameter(Mandatory)][string]$ExpectedVersion
)
$ErrorActionPreference = 'Stop'
if ($ExpectedCommit -cnotmatch '^[0-9a-f]{40}$' -or $ExpectedSha256 -cnotmatch '^[0-9a-f]{64}$' -or
    $RunId -notmatch '^\d+$' -or $ExpectedVersion -notmatch '^\d+\.\d+\.\d+$') {
  throw 'Thông tin ghim bộ cài QA không hợp lệ'
}
$files = @(Get-ChildItem -LiteralPath $Directory -File -Filter '*.exe')
$expectedName = "HAK_QuanLyXuatHang_Setup_v$ExpectedVersion.exe"
if ($files.Count -ne 1 -or $files[0].Name -cne $expectedName) {
  throw "Artifact phải có đúng một EXE tên $expectedName"
}
$exe = $files[0]
$actual = (Get-FileHash -LiteralPath $exe.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actual -cne $ExpectedSha256) { throw "SHA-256 EXE $actual khác bản ghim" }
$info = Get-Content -LiteralPath (Join-Path $Directory 'BUILD_INFO.json') -Raw | ConvertFrom-Json
$listed = (Get-Content -LiteralPath (Join-Path $Directory 'SHA256SUMS.txt') -Raw).Trim()
if ($listed -cne "$actual  $expectedName" -or $info.installer.sha256 -cne $actual -or
    $info.installer.name -cne $expectedName -or $info.installer.bytes -ne $exe.Length) {
  throw 'SHA256SUMS hoặc dữ liệu tệp trong BUILD_INFO không khớp EXE'
}
if ($info.commit -cne $ExpectedCommit -or [string]$info.runId -cne $RunId -or $info.version -cne $ExpectedVersion) {
  throw 'Commit, run hoặc phiên bản trong BUILD_INFO khác bản ghim'
}
if ($exe.VersionInfo.FileVersion -cne $ExpectedVersion) {
  throw "Phiên bản trong EXE '$($exe.VersionInfo.FileVersion)' khác $ExpectedVersion"
}
Write-Host "EXE đã xác minh: $expectedName, $($exe.Length) byte, SHA-256 $actual, nguồn $ExpectedCommit, run $RunId"
$exe
