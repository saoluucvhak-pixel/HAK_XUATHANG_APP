# Kiểm kê quyền sở hữu CHỈ ĐỌC trên BẢN SAO dữ liệu được phép. Chỉ in số đếm; không in id, tên khách hàng hay dữ liệu nghiệp vụ.
# Dùng:  powershell -File tools\qa-inventory-readonly.ps1 -Db "D:\ban-sao\hak.db" -Exe "C:\...\HAKDocs.exe"
param([Parameter(Mandatory = $true)][string]$Db, [Parameter(Mandatory = $true)][string]$Exe)
$ErrorActionPreference = 'Stop'
$files = @($Db) + @("$Db-wal", "$Db-shm") | Where-Object { Test-Path -LiteralPath $_ }
function Get-Sums { $files | ForEach-Object { '{0}  {1}' -f (Get-FileHash -LiteralPath $_ -Algorithm SHA256).Hash.ToLower(), (Split-Path $_ -Leaf) } }
$before = Get-Sums
"SHA-256 TRƯỚC:"; $before
$out = & $Exe --ownership-inventory $Db
if ($LASTEXITCODE -ne 0) { throw "Kiểm kê lỗi (mã $LASTEXITCODE)" }
"SỐ ĐẾM:"; $out
$after = Get-Sums
"SHA-256 SAU:"; $after
if (($before -join "`n") -ne ($after -join "`n")) { throw 'NGUỒN ĐÃ THAY ĐỔI — dừng, không dùng kết quả' }
'ĐẠT: checksum nguồn trước = sau; chỉ báo số đếm.'
