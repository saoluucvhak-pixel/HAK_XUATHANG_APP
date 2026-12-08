param([switch]$Qa)

$ErrorActionPreference = 'Stop'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$framework = Split-Path $compiler
$metadata = Join-Path $env:WINDIR 'System32\WinMetadata'
$output = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\app\native\HAKDocs.exe'))
New-Item -ItemType Directory -Force -Path (Split-Path $output) | Out-Null
$references = @('System.Windows.Forms.dll','System.Drawing.dll','System.Web.Extensions.dll','System.Security.dll', (Join-Path $framework 'System.Runtime.dll'), (Join-Path $framework 'System.Runtime.WindowsRuntime.dll'))
foreach ($namespace in @('Foundation','Media','Data','Storage','Graphics','Globalization')) { $references += Join-Path $metadata "Windows.$namespace.winmd" }
$compilerArgs = @('/nologo','/target:winexe','/platform:x64','/optimize+',"/out:$output")
if ($Qa) { $compilerArgs += "/define:HAK_QA_BUILD" }
# Thư viện Ed25519/X25519/HKDF/AES-GCM đã ghim (BouncyCastle.Cryptography, MIT): tải đúng nupkg, kiểm SHA-256 rồi lấy DLL net461 (xem docs/ED25519_DANH_GIA_THU_VIEN.md).
$bcVersion = '2.6.2'
$bcNupkgSha256 = '623936fb1fd171579c706390390711282898cf2c759a5167852e5ab82208f8cb'
$bcDir = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\app\native'))
$bcDll = Join-Path $bcDir 'BouncyCastle.Cryptography.dll'
if (-not (Test-Path $bcDll)) {
  $nupkg = Join-Path ([IO.Path]::GetTempPath()) ("bouncycastle.cryptography." + $bcVersion + "." + [guid]::NewGuid().ToString('N') + ".nupkg")
  Invoke-WebRequest -UseBasicParsing -Uri "https://api.nuget.org/v3-flatcontainer/bouncycastle.cryptography/$bcVersion/bouncycastle.cryptography.$bcVersion.nupkg" -OutFile $nupkg
  $actual = (Get-FileHash -Algorithm SHA256 -Path $nupkg).Hash.ToLowerInvariant()
  if ($actual -ne $bcNupkgSha256) { throw "BouncyCastle nupkg SHA-256 khong khop: $actual" }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::OpenRead($nupkg)
  try {
    $entry = $zip.Entries | Where-Object { $_.FullName -eq 'lib/net461/BouncyCastle.Cryptography.dll' } | Select-Object -First 1
    if (-not $entry) { throw 'Khong thay lib/net461 trong nupkg' }
    New-Item -ItemType Directory -Force -Path $bcDir | Out-Null
    [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $bcDll, $true)
    $dllHash = (Get-FileHash -Algorithm SHA256 -Path $bcDll).Hash.ToLowerInvariant()
    if ($dllHash -ne 'd9a58c84baa55a12684cd2381bca03c8f2a9cbae21a6bf1e9ebd65f495629721') { Remove-Item -Force $bcDll; throw "BouncyCastle DLL SHA-256 khong khop: $dllHash" }
  } finally { $zip.Dispose(); Remove-Item -Force $nupkg -ErrorAction SilentlyContinue }
}
$references += $bcDll
foreach ($reference in $references) { $compilerArgs += "/reference:$reference" }
$schemaSql = Join-Path $PSScriptRoot 'db\schema.v1.sql'
$compilerArgs += "/resource:$schemaSql,hak.schema.v1.sql"   # schema SQLite nhúng vào HAKDocs.exe
$versionSource = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\app\js\version.js'))
$compilerArgs += "/resource:$versionSource,hak.app-version.js"
foreach ($source in 'HAKDocs.cs','HAKDocs.Http.cs','HAKDocs.Auth.cs','HAKDocs.Files.cs','HAKDocs.Ocr.cs','HAKDocs.SelfTest.cs') {
  $compilerArgs += Join-Path $PSScriptRoot $source
}
$compilerArgs += Join-Path $PSScriptRoot 'InstallLogin.cs'
$compilerArgs += Join-Path $PSScriptRoot 'InstallAdminAuth.cs'
$compilerArgs += Join-Path $PSScriptRoot 'HakDb.cs'
$compilerArgs += Join-Path $PSScriptRoot 'NativeLicense.cs'
& $compiler $compilerArgs
if ($LASTEXITCODE -ne 0) { throw 'Windows OCR build failed' }
