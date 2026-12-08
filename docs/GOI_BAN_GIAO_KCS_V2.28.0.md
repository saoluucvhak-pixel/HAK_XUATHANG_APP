# Gói bàn giao KCS độc lập — HAK_XUATHANG_APP 2.28.0 (ứng viên `4882e44`)

Tài liệu kỹ thuật, KHÔNG phải biên bản ký. Agent không ký thay KCS; mọi mục “KCS” bên dưới để trống cho người có thẩm quyền. Không có mã giấy phép, khóa, mật khẩu hay dữ liệu production trong tệp này.

## 1. Định danh ứng viên
| Mục | Giá trị |
|---|---|
| Nhánh / PR | `claude/intelligent-brahmagupta-utz19c` / #95 (Issue #94) |
| Source SHA mã sản phẩm | `4882e4419c2bcbaf2639bf992dc4c18a8c7fac59` |
| HEAD hồ sơ | `de6e6f32f4a10bfadf2d6cfea897f15dd08d8175` — khác `4882e44` chỉ ở `docs/DOI_CHIEU_BANG_CHUNG_P0-3.md` và `verify-build-artifact.yml` (RUN_ID); không đụng mã sản phẩm ⇒ EXE vẫn hợp lệ, không dựng lại |
| EXE | `HAK_QuanLyXuatHang_Setup_v2.27.1.exe` (nhãn 2.27.1 trong BUILD_INFO; số phiên bản KHÔNG đổi theo quyết định) |
| SHA-256 EXE | `0c2813ac1cc91f9209d6c24716753a617ce25cea7dac7ae3bcee545438df5caa` |
| Dựng | Setup run 47968855876 / job 147149492082 / artifact 16127456092, `publish=false`, head_sha = `4882e44` |
| Lockfile SHA-256 | `c9528f71f42ae1a867ef0cffa0b7e51bc9d1535249847733f35def628145d9c5` |
| Kiểm chứng | verify run 47971655960: SHA-256 = SHA256SUMS = BUILD_INFO; BUILD_INFO.commit = head_sha; attestation nguồn gốc khớp; Authenticode `NotSigned` |
| CI HEAD `de6e6f3` | push 47971803027, 47971807526; PR 47971813130 — mỗi run 5/5 job success (accept-windows, smoke, test 18/20/22) |
| CI mã sản phẩm `4882e44` | run 47968394600 success; nâng cấp fixture run 47968859487 success |
| Mốc đối chiếu 2.27.1 | artifact 16118119789, SHA-256 `9b03169fdfd3352d81509c2c6dad089b464898d33323d5304bf0da77b34eb51d` (nguồn a2dab30) — chỉ để so sánh, không chuyển PASS |

## 2. Ma trận tiêu chí (mỗi dòng: yêu cầu → test → bằng chứng → trạng thái → KCS)
| ID | Yêu cầu | Test / mã | Bằng chứng (SHA, CI) | Trạng thái | KCS |
|---|---|---|---|---|---|
| SEC-01 | Không lỗ hổng High/Critical trong cây npm | `npm audit --audit-level=high` (job test) | 4882e44, run 47968394600; 0 lỗ hổng, 0 gói unzipper/glob/archiver | PASS | ☐ |
| SEC-02 | Tên mục ZIP nguy hiểm không ghi đĩa, không nhận nhầm | `tests/zip-hostile.test.cjs` (7 ca), `Util.isSafeZipEntryName` | 871 unit test; 0 lệnh ghi đĩa | PASS (unit) | ☐ |
| SEC-03 | Thư viện nhúng ghim SHA-256 | cùng test | jszip 3.10.2, SheetJS 0.20.3, ExcelJS 4.4.0 build | PASS | ☐ |
| AUD-01 | PERMISSION_DENIED do HAKDocs tự ghi, gộp lặp, giới hạn, lỗi ghi vẫn từ chối | `--selftest-denial-audit`, `e2e-native-kcs-adversarial.cjs`, `e2e-native-license.cjs` (hết hạn) | accept-windows trên 4882e44 | PASS (CI, fixture) | ☐ |
| LIC-A | Verifier thuộc Xuất hàng: hết hạn, sai Product ID/MST/máy/chữ ký, công ty chưa cấp, đăng ký lại | `e2e-native-license.cjs` pha A/B, `LicenseV4SelfTest` | accept-windows | PASS (giấy phép THỬ) | ☐ |
| ISO-01 | Cách ly công ty/tài khoản A→B→C→A, HAK→ĐH→HAK qua giao diện | `e2e-native-ui-abca.cjs`, `e2e-native-account-switch.cjs` | accept-windows | PASS (CI, fixture) | ☐ |
| BKLS-01 | Xuất Word/PDF, số liệu, đơn vị, làm tròn, 250 xe | `bkls-units-templates.test.cjs`, `e2e-native-bkls.cjs` | 4882e44 | PASS (unit+CI) | ☐ |
| BKLS-02 | Ngắt tiến trình khi xuất (5 điểm dừng × docx/pdf), tệp khóa thật; đĩa đầy MÔ PHỎNG | `--selftest-atomic-save` | accept-windows | PASS (khóa thật) / PARTIAL (đĩa đầy chỉ mô phỏng) | ☐ |
| TPL-01 | Mẫu in không có ghi chú kỹ thuật/AI/phiên bản | máy quét mẫu (9 mẫu + BKLS + Mẫu 01) | 4882e44 | PASS | ☐ |
| TPL-02 | Mã QR trong Mẫu 01/BKLS | xem mục 4 | — | **CHỜ PHÊ DUYỆT NGHIỆP VỤ** | ☐ |
| OWN-01 | Kiểm kê quyền sở hữu chỉ đọc | `--ownership-inventory`, `qa-inventory-readonly.ps1` | CI fixture; bản sao production NOT_RUN | PARTIAL | ☐ |
| BAK-01 | Backup/restore tháng/toàn bộ | `e2e-month-backup`, `e2e-backup-ui`, `backup-integrity` | accept-windows | PASS (CI) | ☐ |
| UPG-01 | Nâng cấp từ production 2.27.1 đã kích hoạt, giữ giấy phép, rollback | `upgrade-production.yml` (fixture) | run 47968859487 (fixture) | fixture PASS; production **BLOCKED_ENV** | ☐ |
| WIN-01 | SmartScreen, Save dialog, cài lùi trên Windows 10 | gói mục 5 | — | **BLOCKED_ENV** | ☐ |
| SIG-01 | Authenticode | mục 6 | EXE `NotSigned` | NOT_RUN (chờ phê duyệt) | ☐ |

Giới hạn production đã biết: không có máy Windows 10 kích hoạt thật; giấy phép trong CI là giấy phép THỬ ký bằng khóa thử; đĩa đầy chỉ mô phỏng; fixture ≠ dữ liệu production; lỗi runner `ERR_NO_BUFFER_SPACE` (6e45c9d) chưa xác định nguyên nhân gốc (xanh ở 67a9ca9, 4882e44, de6e6f3).

## 3. Phân định trách nhiệm License Center
| ID | Phần Xuất hàng (đã làm) | Phần License Center | Cần nhận | Điều kiện nghiệm thu | Đầu mối |
|---|---|---|---|---|---|
| LIC-1 | Verifier HAK V4 (Ed25519), Product ID, MST, ràng buộc máy, hết hạn, sai công ty, bảo toàn khi nâng cấp — test trong CI bằng khóa thử | Xác nhận giao thức HAK4/HAKA4/`.haksetup` và khóa công khai production khớp bản phát hành | Văn bản xác nhận vector kiểm thử/khóa công khai (không gửi khóa bí mật) | Verifier chấp nhận mã thật do License Center ký trên máy QA | License Center |
| LIC-2 | Gói sinh mã yêu cầu HAK4 thật trên máy QA (mục 5) | Cấp HAKA4 + `.haksetup` cho đúng mã yêu cầu | HAKA4 + `.haksetup` qua kênh riêng được xác thực | Kích hoạt đúng máy QA; nâng cấp giữ giấy phép | Chủ sở hữu → License Center |
Không gửi mã yêu cầu/phản hồi lên GitHub.

## 4. Mã QR trong mẫu — phân loại và đề nghị phê duyệt (MỘT yêu cầu)
**Sự thật đã kiểm:** Mẫu 01/BKLS (TT 84/2025/TT-BNNMT) có chú thích (3): “Mã phản hồi nhanh (QR) tích hợp vào Bảng kê lâm sản chứa đựng thông tin hồ sơ lâm sản mua bán/chuyển giao quyền sở hữu liền kề trước đó hoặc phương án khai thác gỗ (nếu có)”. Hình trong mẫu là ảnh TĨNH giống nhau cho mọi lần xuất (SHA-256 `1156bdf2…e3c4`, ghi nhận trong HUONG_DAN_2.9.2: “hình có sẵn của mẫu hiện hành, không phải QR động chứa dữ liệu hồ sơ mới”), có chữ “Mã QR(3)” đè giữa. Dữ liệu QR đúng nghĩa là hồ sơ lâm sản trước đó/phương án khai thác — **nguồn bên ngoài ứng dụng** ⇒ phân loại **C** (không tự sinh). Chưa giải mã máy được hình (không có bộ giải mã).
**Phương án A/C đã chuẩn bị, KHÔNG áp vào mẫu:** bỏ hình khỏi bản xuất, giữ nguyên mọi nội dung khác. Đối chiếu trước/sau bằng LibreOffice (cùng dữ liệu mẫu): `docs/so-sanh-qr/BKLS_truoc.png` ↔ `BKLS_sau.png`, `Mau01_truoc.png` ↔ `Mau01_sau.png`; số trang không đổi (BKLS 2 trang, Mẫu 01 5 trang); chỉ còn một khoảng trắng nhỏ ở vị trí cũ.
**Yêu cầu phê duyệt duy nhất (kế toán/pháp chế):** chọn một trong (1) bỏ hình giữ chỗ khỏi bản xuất chính thức; (2) giữ hình hiện hành như mẫu HAK hiện hành; (3) cung cấp nguồn dữ liệu QR hồ sơ lâm sản để triển khai phương án B (sinh + giải mã + quét A4). Đến khi có quyết định: sản phẩm giữ hành vi hiện tại (đã ghi trong hướng dẫn 2.9.2); kiểm thử xuất khẳng định hình có mặt và nguyên vẹn (SHA-256), không khẳng định là QR hợp lệ.

## 5. Gói Windows 10 QA — MỘT phiên cách ly (BLOCKED_ENV đến khi có máy)
Chạy trước trên CI (đã đạt, fixture): nâng cấp, chuyển công ty, giấy phép THỬ, backup/restore, kiểm kê trên bản sao fixture. Cần máy thật cho: SmartScreen, nâng cấp từ 2.27.1 đã kích hoạt, cài lùi, Save dialog, kiểm kê bản sao được phép.
Thành phần (đều có sẵn trong repo, không chứa dữ liệu thật): EXE ứng viên + SHA-256 (mục 1); bộ cài production 2.27.1 chính thức do chủ sở hữu cung cấp (không nằm trong repo); `tools/win11-kit/Get-Snapshot.ps1` + `Compare-Snapshots.ps1` (ảnh chụp trước/sau chỉ tên/kích thước/SHA/số đếm); `tools/qa-inventory-readonly.ps1` (kiểm kê chỉ đọc, SHA trước/sau); `tools/win11-kit/Collect-SanitizedLogs.ps1` (che HAK4/HAKA4/token/mật khẩu/khóa/email); `tools/win11-kit/Verify-Release.ps1`.
Trình tự: (1) snapshot máy/VM Windows 10, SmartScreen mặc định → (2) cài 2.27.1, kích hoạt đúng máy QA (HAK4 → HAKA4 qua kênh riêng) → `Get-Snapshot -Label before` → (3) bản sao dữ liệu được phép + kiểm kê chỉ đọc → (4) nâng cấp tương tác lên EXE ứng viên (ghi hộp thoại SmartScreen) → `Get-Snapshot -Label after` + `Compare-Snapshots` → (5) silent upgrade trên snapshot khác → (6) xuất BKLS qua hộp thoại Lưu, đối chiếu số liệu → (7) cài lùi 2.27.1, kiểm giấy phép/dữ liệu còn nguyên → (8) `Collect-SanitizedLogs`, điền Expected/Actual.
Việc DUY NHẤT cần anh Khôi khi phiên sẵn sàng: cấp HAKA4/.haksetup cho mã HAK4 do máy QA tạo.

| Ca | Expected | Actual | Trạng thái |
|---|---|---|---|
| SmartScreen khi chạy EXE chưa ký | ghi nhận đúng hành vi mặc định | — | BLOCKED_ENV |
| Nâng cấp tương tác/silent | giữ giấy phép, tài khoản, dữ liệu (so snapshot) | — | BLOCKED_ENV |
| Save dialog xuất BKLS | tệp lưu đúng, tệp cũ không hỏng | — | BLOCKED_ENV |
| Cài lùi | khôi phục 2.27.1, dữ liệu nguyên | — | BLOCKED_ENV |
| Kiểm kê bản sao production | chỉ số đếm; SHA nguồn trước = sau | — | BLOCKED_ENV |

## 6. Quy trình Authenticode (chưa phê duyệt ký; không thực hiện)
Người giữ chứng chỉ có thẩm quyền: (1) lấy EXE ứng viên `0c2813ac…5caa`, chạy `Verify-Release.ps1 -Phase pre` (phải khớp SHA, `NotSigned`); (2) ký bằng chứng chỉ thật, có timestamp RFC 3161; (3) chạy `Verify-Release.ps1 -Phase post -ExpectedPublisher <tên>`: trạng thái `Valid`, đơn vị ký, hạn chứng chỉ, có dấu thời gian; (4) ghi SHA-256 sau ký vào release manifest cùng SHA-256 trước ký; (5) chạy lại nhóm cài/nâng cấp/SmartScreen trên EXE ĐÃ KÝ (SmartScreen có thể vẫn cảnh báo cho tới khi tích lũy danh tiếng — ghi nhận thực tế); (6) rollback nếu bản ký không đạt: giữ EXE ứng viên chưa ký, không phát hành. Việc ký, chứng chỉ, phát hành thuộc chủ sở hữu/người có thẩm quyền.

## 7. Biên bản nghiệm thu (để KCS có thẩm quyền xác nhận)
Kết luận KCS: ☐ PASS ☐ PARTIAL ☐ FAIL — Họ tên/chức danh: ______ — Ngày: ______ — Chữ ký: ______ (agent để trống).
