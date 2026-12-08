<#
 Kiểm EXE bộ cài trước và sau khi KÝ SỐ (Authenticode). Script này KHÔNG ký; chỉ người giữ chứng chỉ có thẩm quyền mới ký.
 Cách dùng trước ký:   .\Verify-Release.ps1 -Exe .\Setup.exe -ExpectedSha256 <SHA-256 ứng viên> -Phase pre
 Cách dùng sau ký:     .\Verify-Release.ps1 -Exe .\Setup_signed.exe -ExpectedSha256 <SHA-256 ứng viên> -Phase post -ExpectedPublisher "<tên đơn vị phát hành>"
 Sau ký, SHA-256 của tệp ĐỔI (chữ ký nằm trong tệp): script ghi cả hai mã để lập release manifest; nội dung trước ký phải khớp ứng viên đã nghiệm thu.
#>
param(
  [Parameter(Mandatory = $true)][string]$Exe,
  [Parameter(Mandatory = $true)][string]$ExpectedSha256,
  [Parameter(Mandatory = $true)][ValidateSet('pre', 'post')][string]$Phase,
  [string]$ExpectedPublisher
)
$ErrorActionPreference = 'Stop'
$sha = (Get-FileHash -LiteralPath $Exe -Algorithm SHA256).Hash.ToLowerInvariant()
$sig = Get-AuthenticodeSignature -LiteralPath $Exe
"Tệp: $Exe"
"SHA-256 hiện tại: $sha"
"Trạng thái chữ ký: $($sig.Status)"
$fail = @()
if ($Phase -eq 'pre') {
  if ($sha -ne $ExpectedSha256.ToLowerInvariant()) { $fail += 'SHA-256 trước ký khác ứng viên đã nghiệm thu' }
  if ($sig.Status -ne 'NotSigned') { $fail += 'EXE trước ký không được có chữ ký' }
}
else {
  if ($sig.Status -ne 'Valid') { $fail += "Chữ ký không hợp lệ: $($sig.Status)" }
  "Đơn vị ký (Subject): $($sig.SignerCertificate.Subject)"
  "Hạn chứng chỉ: $($sig.SignerCertificate.NotAfter.ToString('o'))"
  "Dấu thời gian: $(if ($sig.TimeStamperCertificate) { $sig.TimeStamperCertificate.Subject } else { 'KHÔNG CÓ' })"
  if (-not $sig.TimeStamperCertificate) { $fail += 'Thiếu dấu thời gian (timestamp)' }
  if ($ExpectedPublisher -and $sig.SignerCertificate.Subject -notmatch [regex]::Escape($ExpectedPublisher)) { $fail += 'Tên đơn vị phát hành không khớp' }
  "Ghi SHA-256 SAU KÝ vào release manifest (khác SHA-256 ứng viên là bình thường): $sha"
}
if ($fail.Count) { $fail | ForEach-Object { "LỖI: $_" }; exit 1 }
"ĐẠT: giai đoạn $Phase"
