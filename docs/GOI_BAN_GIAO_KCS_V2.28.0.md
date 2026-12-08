# Gói bàn giao KCS độc lập — HAK_XUATHANG_APP — nghiệm thu hướng tới 2.28.0 (EXE QA nguồn `99631cb`)

Tài liệu kỹ thuật, KHÔNG phải biên bản ký. Agent không ký thay KCS; mọi mục “KCS” bên dưới để trống cho người có thẩm quyền. Không có mã giấy phép, khóa, mật khẩu hay dữ liệu production trong tệp này.

## 1. Định danh EXE được kiểm (MỘT EXE — mọi mục khác trong hồ sơ chỉ lấy từ bảng này)
| Mục | Giá trị |
|---|---|
| Nhánh / PR / Issue | `claude/intelligent-brahmagupta-utz19c` / #95 / #94 |
| SHA nguồn mã sản phẩm | `99631cbe9ef49cb31fc86b3f27495308d529282a` (các commit sau chỉ đổi tài liệu, workflow CI và công cụ kiểm thử — không đổi mã trong EXE) |
| Tên tệp EXE | `HAK_QuanLyXuatHang_Setup_v2.27.1.exe` |
| **Phiên bản thực trong EXE** | **2.27.1** (số phiên bản chưa đổi; chưa có phê duyệt mốc 2.28.0 — xem mục 8) |
| Dựng | Setup run 47986192984 / job 147207128173 / artifact **16135221491**, `publish=false` |
| **SHA-256 EXE** | `394bcff0d5b80f25afcddaa48c08046d6a76b65b84df28fc6e5a8ee5ea30d364` |
| Kích thước EXE | 5.171.527 byte |
| Chữ ký Authenticode | `NotSigned` (chưa ký; attestation nguồn gốc là việc khác) |
| Kiểm chứng bản tải | verify run 48001004515: SHA-256 = SHA256SUMS = BUILD_INFO; `BUILD_INFO.commit` = SHA nguồn; attestation khớp. Đã tải lại artifact 16135221491 qua kết nối GitHub và tự đối chiếu tên, kích thước, SHA-256, `SHA256SUMS.txt` và `BUILD_INFO.json` ngày 08/12/2026. |
| Lockfile SHA-256 | `c9528f71f42ae1a867ef0cffa0b7e51bc9d1535249847733f35def628145d9c5` |
| Cổng CI trên mã nguồn (không phải trên EXE này) | HAK quality push 47986194166 5/5 job (accept-windows 147207125646) |
| **Cổng CI trên ĐÚNG EXE này (tải từ artifact, kiểm SHA, cài im lặng)** | nâng cấp từ production 2.27.1: run 48002529976 / job 147260870957 — xem mục 5; nhóm E2E native trên EXE đã cài: run 48002990083 / job 147262362781 — xem mục 5 |
| Mốc đối chiếu 2.27.1 | production release v2.27.1 SHA-256 `069fd7bb5dd32b1b65d1c73598ceddb0da9ec5f6bd788c1064d93556db4a5c98`; artifact 16118119789 (`9b03169f…eb51d`, nguồn a2dab30) chỉ để so sánh |

**Bằng chứng KHÔNG được chuyển sang EXE này:** run nâng cấp 47986196138 (cùng commit nhưng workflow tự dựng EXE khác, SHA `4151160a6a63419860fcbe39cc14bf9cbe050c1c1104efe8e13531a1725fc845`); các EXE ứng viên trước (`0c2813ac…`, `9d97b7ed…`) đã bị thay. Mỗi lần có EXE mới (kể cả bản 2.28.0 cuối) phải lặp lại các cổng trên đúng EXE đó.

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
| TPL-02 | Mã QR trên BKLS Word/PDF (Số BKLS, Tên chủ, Địa chỉ chủ) | `qr.test`, `bkls-qr-export.test`, e2e-native-bkls (mục 4) | CI + giải mã độc lập, 300 dpi | **PASS (CI/giải mã máy)**; quét thiết bị thật: NOT_RUN; xác nhận ánh xạ/định dạng: chờ kế toán/pháp chế | ☐ |
| OWN-01 | Kiểm kê quyền sở hữu chỉ đọc | `--ownership-inventory`, `qa-inventory-readonly.ps1` | CI fixture; bản sao production NOT_RUN | PARTIAL | ☐ |
| BAK-01 | Backup/restore tháng/toàn bộ | `e2e-month-backup`, `e2e-backup-ui`, `backup-integrity` | accept-windows | PASS (CI) | ☐ |
| UPG-01 | Nâng cấp từ bộ cài production 2.27.1, giữ giấy phép/tài khoản/dữ liệu; kiểm riêng cài lùi | `upgrade-production.yml` (đúng EXE ghim, dữ liệu thử) | run 48002529976 / job 147260870957 | PASS trên Windows CI; nâng cấp tương tác và cài lùi trên Windows 10 QA **BLOCKED_ENV** | ☐ |
| WIN-01 | SmartScreen, Save dialog, cài lùi trên Windows 10 | gói mục 5 | — | **BLOCKED_ENV** | ☐ |
| SIG-01 | Authenticode | mục 6 | EXE `NotSigned` | NOT_RUN (chờ phê duyệt) | ☐ |

Giới hạn production đã biết: không có máy Windows 10 kích hoạt thật; giấy phép trong CI là giấy phép THỬ ký bằng khóa thử; đĩa đầy chỉ mô phỏng; fixture ≠ dữ liệu production; lỗi runner `ERR_NO_BUFFER_SPACE` (6e45c9d) chưa xác định nguyên nhân gốc (xanh ở 67a9ca9, 4882e44, de6e6f3).

## 3. Phân định trách nhiệm License Center
| ID | Phần Xuất hàng (đã làm) | Phần License Center | Cần nhận | Điều kiện nghiệm thu | Đầu mối |
|---|---|---|---|---|---|
| LIC-1 | Verifier HAK V4 (Ed25519), Product ID, MST, ràng buộc máy, hết hạn, sai công ty, bảo toàn khi nâng cấp — test trong CI bằng khóa thử | Xác nhận giao thức HAK4/HAKA4/`.haksetup` và khóa công khai production khớp bản phát hành | Văn bản xác nhận vector kiểm thử/khóa công khai (không gửi khóa bí mật) | Verifier chấp nhận mã thật do License Center ký trên máy QA | License Center |
| LIC-2 | Gói sinh mã yêu cầu HAK4 thật trên máy QA (mục 5) | Cấp HAKA4 + `.haksetup` cho đúng mã yêu cầu | HAKA4 + `.haksetup` qua kênh riêng được xác thực | Kích hoạt đúng máy QA; nâng cấp giữ giấy phép | Chủ sở hữu → License Center |
Không gửi mã yêu cầu/phản hồi lên GitHub.

## 4. Mã QR trong mẫu — Phương án B đã triển khai theo quyết định của chủ lâm sản
**Quyết định (chủ lâm sản):** nội dung QR = **Số BKLS, Tên chủ lâm sản, Địa chỉ chủ lâm sản** (đã chỉnh: không có địa chỉ rừng trồng). Hình tĩnh cũ (SHA-256 `1156bdf2…e3c4`) **không còn xuất ra**; thay bằng QR sinh từ dữ liệu thật của từng bản.
**Định dạng nội dung (UTF-8, 3 dòng):** `Số BKLS: <số in trên bản>` / `Tên chủ lâm sản: <g.tenChu>` / `Địa chỉ chủ lâm sản: <g.diaChiChu>`. Bản từng xe dùng đúng số riêng của xe (`<số>-0001`, …); bản tổng dùng số của lô. Tên hoặc địa chỉ trống trong cấu hình ⇒ dùng dòng tương ứng đang in trên mẫu; quá dài (> sức chứa phiên bản 20, mức sửa lỗi M) ⇒ báo lỗi tiếng Việt, không sinh QR giả.
**Cách làm:** `app/js/qr.js` (bộ sinh ISO/IEC 18004, byte mode, mức M, phiên bản 1–20, không phụ thuộc ngoài), `app/js/bkls.js` (thay ảnh trong gói Word, mỗi xe một ảnh PNG riêng; ô ảnh vuông ≈ 2,5 cm, không méo; mô tả ảnh thay chữ “automatically generated” của mẫu).
**Bằng chứng (đánh giá riêng từng mức):**
- Bộ sinh ↔ bộ giải mã ĐỘC LẬP (`tests/helpers/qr-decode.cjs`, kiểm hội chứng Reed–Solomon) ↔ ma trận do thư viện reportlab sinh: `tests/qr.test.cjs` (4 ca).
- Word xuất thật (DOMParser trình duyệt thật, mã sản phẩm): giải mã từng ảnh QR trong .docx, khớp số/tên/địa chỉ in trên văn bản (tổng 1 QR; từng xe 3 QR số riêng): `tests/bkls-qr-export.test.cjs`.
- Word → PDF (LibreOffice) → ảnh A4 300 dpi → giải mã: 4/4 trang khớp; số trang không đổi (tổng 1, 3 xe = 3 trang); không cắt/méo (xem ảnh trang trong biên bản KCS).
- Ứng dụng thật (HAKDocs.exe, Edge, CI Windows): `tools/e2e-native-bkls.cjs` giải mã QR từ Word và từ PDF in, đối chiếu văn bản.
**Giá trị in = giá trị trong QR:** tên/địa chỉ chủ lấy từ cấu hình; nếu cấu hình trống thì lấy đúng dòng đang in từ mẫu.
**Giới hạn nói rõ:** chưa quét bằng điện thoại/đầu đọc thật (mô-đun ≈ 0,38 mm ở 2,5 cm; phiên bản 10, 57×57) — cần KCS quét thử trên bản in thực tế; ánh xạ “địa chỉ chủ lâm sản” = địa chỉ công ty bên xuất trong cấu hình (`g.diaChiChu`) và định dạng nội dung cần chủ lâm sản/kế toán xác nhận. Mẫu 01 trống (`HAK.BklsForm01`) là biểu mẫu để điền tay, không phải bản xuất dữ liệu ⇒ giữ nguyên. Mẫu người dùng tải lên (thẻ mã điền) không đổi.

## 5. Gói Windows 10 QA — MỘT phiên cách ly (BLOCKED_ENV đến khi có máy)
### Cổng tự động trên đúng EXE ở mục 1

| Ca | Expected | Actual | Kết quả |
|---|---|---|---|
| Định danh và cài im lặng | Hash và SHA nguồn khớp, cài từ artifact 16135221491 | Runner đối chiếu SHA-256 và BUILD_INFO, cài đúng EXE ghim | PASS — [run 48002990083 / job 147262362781](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48002990083/job/147262362781) |
| Kiểm thử native và phạm vi công ty | Các ca native chạy trên HAKDocs.exe đã cài; giữ phạm vi khi đổi công ty và từ chối các ca ngoài quyền | E2E native, chuỗi A→B→C→A và HAK→ĐH→HAK, các ca KCS L3/L4/L6/L9/L10/L11 đều đạt trên runner | PASS — cùng run 48002990083 |
| Xác minh giấy phép | Kịch bản native HAK V4 cho kết quả đúng với khóa thử | Bước xác minh dùng HAKDocs.exe đã cài và khóa thử đạt | PASS — cùng run 48002990083; chỉ áp dụng cho dữ liệu thử |
| Nâng cấp từ bộ cài phát hành 2.27.1 | Dùng đúng EXE ghim và giữ giấy phép, tài khoản, phiên và dữ liệu | Runner lấy tệp nguồn production, kiểm hash hai EXE, nâng cấp khi HAKDocs cũ đang chạy và đạt ca đối chiếu sau nâng cấp | PASS — [run 48002529976 / job 147260870957](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48002529976/job/147260870957) |

BUILD_INFO ghi nguồn nâng cấp 2.27.0 của lượt dựng. Bằng chứng nâng cấp từ bộ cài phát hành 2.27.1 đến từ lượt riêng 48002529976, dùng lại cùng EXE ghim. Lượt 48002625677 thất bại do tên thư mục fixture sai quy ước. Lượt 48002990083 đạt sau khi đổi tên fixture tại `6c16c38`; SHA sản phẩm và SHA EXE giữ nguyên.

### Windows 10 QA tương tác

**BLOCKED_ENV.** Môi trường gắn với phiên kiểm tra là Linux. Các kết quả Windows CI ở trên dùng fixture; các ca SmartScreen mặc định, máy QA đã kích hoạt, hộp thoại Lưu, cài lùi, và kiểm kê bản sao được phép vẫn chờ Windows 10 QA cách ly.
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
Người giữ chứng chỉ có thẩm quyền: (1) lấy đúng EXE ở bảng định danh mục 1 (hoặc EXE cuối đã chốt ở mục 8), chạy `Verify-Release.ps1 -Phase pre` (phải khớp SHA, `NotSigned`); (2) ký bằng chứng chỉ thật, có timestamp RFC 3161; (3) chạy `Verify-Release.ps1 -Phase post -ExpectedPublisher <tên>`: trạng thái `Valid`, đơn vị ký, hạn chứng chỉ, có dấu thời gian; (4) ghi SHA-256 sau ký vào release manifest cùng SHA-256 trước ký; (5) chạy lại nhóm cài/nâng cấp/SmartScreen trên EXE ĐÃ KÝ (SmartScreen có thể vẫn cảnh báo cho tới khi tích lũy danh tiếng — ghi nhận thực tế); (6) rollback nếu bản ký không đạt: giữ EXE ứng viên chưa ký, không phát hành. Việc ký, chứng chỉ, phát hành thuộc chủ sở hữu/người có thẩm quyền.

## 7. Biên bản nghiệm thu (để KCS có thẩm quyền xác nhận)
Kết luận KCS: ☐ PASS ☐ PARTIAL ☐ FAIL — Họ tên/chức danh: ______ — Ngày: ______ — Chữ ký: ______ (agent để trống).


## 8. Bản QA mang số 2.28.0 — chờ duyệt phiên bản

Trạng thái **CHỜ PHÊ DUYỆT**. Bộ cài đã kiểm ở mục 1 mang số 2.27.1. Khi chủ repo duyệt 2.28.0:

1. Đồng bộ `app/js/version.js` và `installer/setup.nsi`, chạy kiểm tra phiên bản rồi ghim SHA commit cuối.
2. Dựng bằng `build-setup.yml` với `publish=false`. Tải artifact, đối chiếu tên, kích thước, SHA-256 EXE, `SHA256SUMS.txt`, `BUILD_INFO.json` và nguồn gốc bản dựng.
3. Dùng cùng EXE đã ghim cho `verify-build-artifact.yml`, `verify-pinned-exe.yml` và `upgrade-production.yml`. Với nâng cấp, truyền `candidate_run_id` và `candidate_sha256` để workflow dùng artifact thay vì dựng tệp khác.
4. Cập nhật bảng định danh và Expected/Actual theo từng ca trên EXE 2.28.0. Nghiệm thu máy Windows 10 QA và KCS độc lập giữ trạng thái riêng. Quyền ký và phát hành được duyệt riêng.

## 9. Gói A4 để KCS quét QR trên giấy

- [Gói mẫu A4](mau-a4-qr) có năm mẫu M1–M5 bằng Word và PDF, ảnh xem 300 dpi và [bảng đối chiếu từng trang](mau-a4-qr/BANG_DOI_CHIEU_QUET.md). Đã đối chiếu SHA-256 của cả 10 tệp Word/PDF với bảng. [Bằng chứng giải mã máy](mau-a4-qr/ket_qua_may_giai_ma.json) ghi khớp 9/9 trang.
- In PDF khổ A4 ở tỷ lệ 100% rồi dùng điện thoại quét đủ 9 trang. Kiểm ba dòng, dấu tiếng Việt, khoảng trắng quanh QR và đúng công ty/xe. Điền kết quả vào bảng đối chiếu. **Quét giấy: NOT_RUN.**
- Kế toán/pháp chế điền [phiếu xác nhận ánh xạ](XAC_NHAN_ANH_XA_QR.md), gồm nguồn tên, địa chỉ và cách xử lý ô thiếu. Cột xác nhận đang trống. Nếu kết quả xác nhận khác cách lấy dữ liệu hiện hành, cập nhật mã rồi kiểm lại Word, PDF 300 dpi và giấy trên bản cuối.
