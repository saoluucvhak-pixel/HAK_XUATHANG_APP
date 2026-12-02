<#
 Dừng HAKDocs.exe CỦA THƯ MỤC CÀI NÀY (bộ cài và gỡ cài đặt dùng chung).
 Trước đây bộ cài dừng theo TÊN tiến trình (taskkill /IM HAKDocs.exe) nên dừng luôn HAKDocs của bản cài / bản portable khác trên cùng máy.
 Nay chỉ dừng tiến trình có đường dẫn nằm trong <InstallDir>\native\ ; không dừng gì nếu không xác định được đường dẫn.
 Dùng: powershell -NoProfile -ExecutionPolicy Bypass -File stop-hakdocs.ps1 -InstallDir "C:\...\QuanLyXuatHang"
#>
param([Parameter(Mandatory = $true)][string]$InstallDir)
$ErrorActionPreference = 'Stop'
$native = [System.IO.Path]::GetFullPath((Join-Path $InstallDir 'native')).TrimEnd('\') + '\'
$stopped = 0
foreach ($p in @(Get-Process -Name 'HAKDocs' -ErrorAction SilentlyContinue)) {
  $path = $p.Path
  if ($path -and $path.StartsWith($native, [System.StringComparison]::OrdinalIgnoreCase)) {
    try {
      if (!$p.HasExited) { Stop-Process -InputObject $p -Force }
      if (!$p.WaitForExit(5000)) { throw 'HAKDocs is still running' }
      $stopped++
    } catch {
      if (!$p.HasExited) {
        Write-Output "Khong dung duoc HAKDocs cua thu muc cai."
        exit 1
      }
    }
  }
}
Write-Output "HAKDocs da dung: $stopped (thu muc $native)"
exit 0
