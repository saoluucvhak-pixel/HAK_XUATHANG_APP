# Đánh giá thư viện Ed25519 cho HAKDocs (XH-D02) — V2.28.0

**Kết luận:** dùng **BouncyCastle.Cryptography 2.6.2** (gói NuGet `BouncyCastle.Cryptography`, bản `lib/net461`). Không tự viết thuật toán Ed25519, X25519, HKDF hay AES-GCM.

## Bối cảnh kỹ thuật
- HAKDocs.exe biên dịch bằng `csc.exe` của **.NET Framework 4.0.30319 (C# 5)**, nền x64, chạy trên Windows có .NET Framework 4.x. .NET Framework không có Ed25519, X25519 sẵn.
- Native cần: Ed25519 (xác minh chữ ký HAKA4/.haksetup), X25519 + HKDF-SHA256 + AES-256-GCM (giải mã thông tin công ty trong `.haksetup`). Đúng định dạng HAK V4 (`app/js/auth-license.js`, `tools/license-issuer-sim.cjs`).

## Tiêu chí và kết quả
| Tiêu chí | BouncyCastle.Cryptography 2.6.2 |
|---|---|
| Target Framework | Có `lib/net461` (tương thích .NET Framework 4.6.1 trở lên; HAKDocs đã dùng API 4.7.2 như `HashAlgorithmName`). Không phụ thuộc gói khác (nuspec không khai dependency). |
| Đóng gói cùng HAKDocs.exe | Một DLL thuần quản lý (`BouncyCastle.Cryptography.dll`, 4.694.688 byte) đặt cạnh `HAKDocs.exe` trong `native\`; không có DLL gốc (native). |
| Nguồn gốc | Legion of the Bouncy Castle Inc.; nuspec ghi kho `https://github.com/bcgit/bc-csharp`, nhánh `release/v2.6`, commit `b4f2f6ad76bcd1f11f365ee50cc7447fbce79077`. |
| Giấy phép | MIT (nuspec `license type="expression"` = `MIT`; `LICENSE.md` trong gói). |
| Bảo trì | Phát hành đều (nhiều bản 2.x năm 2024–2026; bản ổn định mới hơn 2.7.0 đã có). Chọn 2.6.2 là bản ổn định đã được công bố từ lâu. |
| Lỗ hổng đã biết | Tra cơ sở dữ liệu lỗ hổng của NuGet (`api.nuget.org/v3/vulnerabilities`): chỉ có 3 advisory (GHSA-v435-xc8x-wvr9, GHSA-m44j-cfrm-g8qc, GHSA-8xfc-gm6g-vgpv) cho các bản **< 2.3.1**. Bản 2.6.2 không bị ảnh hưởng. |
| Test vectors | Lõi Ed25519 của BouncyCastle kiểm theo RFC 8032 trong bộ test của dự án gốc. Phía HAK: `tools/gen-license-vectors.cjs` sinh vector bằng khóa thử (hợp lệ + 20 ca lỗi), `HAKDocs.exe --selftest-license-v4` chạy trên Windows CI; đối chiếu chéo bằng cùng vector với `app/js/auth-license.js` (WebCrypto) cho kết quả giống nhau. |
| Tương thích HAK V4 | Cùng văn bản ký (`hak-unlock-v4\n`+yêu cầu, `hak-setup-v4\n`+body), cùng cách dẫn xuất khóa (X25519 → HKDF-SHA256, salt = yêu cầu, info = `hak-company-v4`, AES-256-GCM, AAD = yêu cầu). Không đổi khóa công khai production, Product ID, App ID hay giao thức. |

## Ghim phụ thuộc và kiểm tra checksum
- `installer/native/build.ps1` tải đúng `bouncycastle.cryptography.2.6.2.nupkg` từ NuGet rồi **kiểm SHA-256 = `623936fb1fd171579c706390390711282898cf2c759a5167852e5ab82208f8cb`** (kích thước 8.276.422 byte); sai là dừng dựng bộ cài.
- Sau khi giải nén `lib/net461/BouncyCastle.Cryptography.dll`, kiểm tiếp **SHA-256 = `d9a58c84baa55a12684cd2381bca03c8f2a9cbae21a6bf1e9ebd65f495629721`**.
- CI ghi lại hash và trạng thái chữ ký Authenticode của DLL trong log (`accept-windows`).
- DLL không được commit vào repository (nằm trong `app\native\` khi dựng); bộ cài chứa DLL cạnh `HAKDocs.exe`; hash DLL nằm trong `SHA256SUMS`/payload manifest của bộ cài.

## Rủi ro còn lại
- Lõi chữ ký chạy trong tiến trình HAKDocs (không cô lập). Giảm nhẹ: chỉ dùng cho xác minh chữ ký/giải mã dữ liệu giấy phép, đầu vào bị giới hạn kích thước (yêu cầu ≤ 1 KB, `.haksetup` ≤ 32 KB), mọi lỗi đều đóng an toàn.
- Cập nhật phiên bản thư viện cần đổi hằng số hash trong `build.ps1` và chạy lại vector.
