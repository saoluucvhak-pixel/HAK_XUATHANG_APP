# Gói bàn giao KCS độc lập — HAK_XUATHANG_APP — nghiệm thu bộ cài QA 2.28.0

Tài liệu kỹ thuật, KHÔNG phải biên bản ký. Agent không ký thay KCS; mọi mục “KCS” bên dưới để trống cho người có thẩm quyền. Không có mã giấy phép, khóa, mật khẩu hay dữ liệu production trong tệp này.

## 1. Định danh duy nhất của EXE QA 2.28.0

| Mục | Giá trị |
|---|---|
| Nhánh / PR / Issue | `claude/intelligent-brahmagupta-utz19c` / #95 / #94 |
| SHA nguồn mã sản phẩm | `3e72d1c5fd64bd5b12d2b585dd4dca59e1e0831f`, nằm trong lịch sử PR #95. `BUILD_INFO.ref` ghi ref điều phối `refs/heads/claude/zealous-noether-cgyke9` tại SHA này. |
| Tên tệp / phiên bản thực | `HAK_QuanLyXuatHang_Setup_v2.28.0.exe` / **2.28.0** |
| Kích thước EXE | 5.171.522 byte |
| Dựng và lưu artifact | [run 48005894997 / job 147271903805](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48005894997/job/147271903805) / [artifact 16143339088](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48005894997/artifacts/16143339088), `publish=false` |
| SHA-256 EXE | `eef103354ebf4a4d42196a41a2da5a800cfe95907bc775b4b8efb3beded1e2b2` |
| SHA-256 ZIP tải từ Actions | `626f4521396cf19e4677b72f8b9107b0415f563540e8bd5ece0719acc36b3a22` |
| SHA đối chiếu của workflow nghiệm thu | `4d72301c80fff87c6c1bf4b77fd8ed04055f03bd` |
| Xác minh bản tải và nguồn gốc | **PASS.** Đã tải lại ZIP và đối chiếu SHA-256, phiên bản PE, BUILD_INFO, SHA256SUMS và chứng thực nguồn gốc GitHub · [run 48006505532 / job 147273914734](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48006505532/job/147273914734) |
| Authenticode | Chưa ký. Chứng thực nguồn gốc GitHub là bằng chứng riêng. |
| Bản phát hành dùng làm nguồn nâng cấp | `v2.27.1`, SHA-256 `069fd7bb5dd32b1b65d1c73598ceddb0da9ec5f6bd788c1064d93556db4a5c98` |
| CI mã nguồn | 879/879 kiểm thử cục bộ đã đạt. Xem kết luận CI GitHub ở [HAK quality 48008416981](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48008416981) cho commit kiểm thử ở bảng này. |
| Cài sạch / nâng cấp trên tệp ở bảng này | Xem mục 5. |

**Lịch sử riêng — EXE QA 2.27.1.** Tệp `394bcff0d5b80f25afcddaa48c08046d6a76b65b84df28fc6e5a8ee5ea30d364` từ nguồn `99631cb`, artifact 16135221491, đã đạt kiểm thử tự động trên đúng tệp ở run 48002990083 và 48002529976. Kết quả lịch sử chi tiết tại [hồ sơ c33951d](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/blob/c33951daccd133f2d1a8aeef64b6fe5e897b45d1/docs/GOI_BAN_GIAO_KCS_V2.28.0.md).

## 2. Ma trận tiêu chí (mỗi dòng: yêu cầu → test → bằng chứng → trạng thái → KCS)

Đối chiếu [ma trận Group Master V3.3](../HAK_CONFORMANCE_MATRIX.md). TC-08 và TC-30 có bằng chứng CI mới ở mục 5. XH-06 có thêm bằng chứng QR ở mục 4 và mục 9. Các ca này vẫn cần kết luận của KCS theo đúng phạm vi. Các mốc gắn commit cũ dưới đây là bằng chứng lịch sử theo nguồn đã nêu.

| ID | Yêu cầu | Test / mã | Bằng chứng (SHA, CI) | Trạng thái | KCS |
|---|---|---|---|---|---|
| SEC-01 | Không lỗ hổng High/Critical trong cây npm | `npm audit --audit-level=high` (job test) | 4882e44, run 47968394600; 0 lỗ hổng, 0 gói unzipper/glob/archiver | PASS | ☐ |
| SEC-02 | Tên mục ZIP nguy hiểm không ghi đĩa, không nhận nhầm | `tests/zip-hostile.test.cjs` (7 ca), `Util.isSafeZipEntryName` | 871 unit test; 0 lệnh ghi đĩa | PASS (unit) | ☐ |
| SEC-03 | Thư viện nhúng ghim SHA-256 | cùng test | jszip 3.10.2, SheetJS 0.20.3, ExcelJS 4.4.0 build | PASS | ☐ |
| AUD-01 | PERMISSION_DENIED do HAKDocs tự ghi, gộp lặp, giới hạn, lỗi ghi vẫn từ chối | `--selftest-denial-audit`, `e2e-native-kcs-adversarial.cjs`, `e2e-native-license.cjs` (hết hạn) | accept-windows trên 4882e44 | PASS (CI, fixture) | ☐ |
| LIC-A | Verifier thuộc Xuất hàng: hết hạn, sai Product ID/MST/máy/chữ ký, công ty chưa cấp, đăng ký lại | `e2e-native-license.cjs` pha A/B, `LicenseV4SelfTest` | accept-windows | PASS (giấy phép THỬ) | ☐ |
| ISO-01 | Cách ly công ty/tài khoản A→B→C→A, HAK→ĐH→HAK qua giao diện | `e2e-native-ui-abca.cjs`, `e2e-native-account-switch.cjs` | [run 48008416972 / job 147280156964](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48008416972/job/147280156964) | **PASS trên EXE ghim (Windows CI, fixture)** | ☐ |
| BKLS-01 | Xuất Word/PDF, số liệu, đơn vị, làm tròn, 250 xe | `bkls-units-templates.test.cjs`, `e2e-native-bkls.cjs` | 4882e44 | PASS (unit+CI) | ☐ |
| BKLS-02 | Ngắt tiến trình khi xuất (5 điểm dừng × docx/pdf), tệp khóa thật; đĩa đầy MÔ PHỎNG | `--selftest-atomic-save` | accept-windows | PASS (khóa thật) / PARTIAL (đĩa đầy chỉ mô phỏng) | ☐ |
| TPL-01 | Mẫu in không có ghi chú kỹ thuật/AI/phiên bản | máy quét mẫu (9 mẫu + BKLS + Mẫu 01) | 4882e44 | PASS | ☐ |
| TPL-02 | Mã QR trên BKLS Word/PDF (Số BKLS, Tên chủ, Địa chỉ chủ) | `qr.test`, `bkls-qr-export.test`, e2e-native-bkls (mục 4) | CI + giải mã độc lập, 300 dpi | **PASS (CI/giải mã máy)**; quét thiết bị thật: NOT_RUN; xác nhận ánh xạ/định dạng: chờ kế toán/pháp chế | ☐ |
| OWN-01 | Kiểm kê quyền sở hữu chỉ đọc | `--ownership-inventory`, `qa-inventory-readonly.ps1` | CI fixture; bản sao production NOT_RUN | PARTIAL | ☐ |
| BAK-01 | Backup/restore tháng/toàn bộ | `e2e-month-backup`, `e2e-backup-ui`, `backup-integrity` | accept-windows | PASS (CI) | ☐ |
| UPG-01 | Nâng cấp từ bộ cài phát hành 2.27.1; kiểm riêng cài lùi | `upgrade-production.yml` (đúng EXE ghim) | [run 48006505577 / job 147273915155](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48006505577/job/147273915155) | **PASS trên Windows CI.** Nâng cấp 2.27.1 → 2.28.0 bằng đúng SHA ghim. Giữ định danh cài đặt, giấy phép QA, công ty, tài khoản quản trị và 3 hồ sơ thử. Đăng nhập lại và ghi được hồ sơ thứ 4 sau nâng cấp; cài lùi trên máy QA **BLOCKED_ENV** | ☐ |
| WIN-01 | SmartScreen, Save dialog, cài lùi trên Windows 10 | gói mục 5 | — | **BLOCKED_ENV** | ☐ |
| SIG-01 | Authenticode | mục 6 | EXE `NotSigned` | NOT_RUN (chờ phê duyệt) | ☐ |

CI dùng dữ liệu và giấy phép thử. Ca đĩa đầy được mô phỏng. Trạng thái Windows 10 QA và lỗi truyền loopback được ghi ở mục 5.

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

| Ca | Expected | Actual / Trạng thái |
|---|---|---|
| Định danh | Phiên bản thực 2.28.0, SHA nguồn, SHA-256, BUILD_INFO, SHA256SUMS và chứng thực nguồn gốc khớp | **PASS.** Đã tải lại ZIP và đối chiếu SHA-256, phiên bản PE, BUILD_INFO, SHA256SUMS và chứng thực nguồn gốc GitHub · [run 48006505532 / job 147273914734](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48006505532/job/147273914734) |
| Cài sạch và E2E | Tải đúng artifact, xác minh trước khi chạy; cài im lặng và kiểm đăng nhập, đổi công ty, quyền, BKLS và giấy phép thử từ app đã cài | **PASS trên Windows CI.** Đã cài im lặng, kích hoạt từ app vừa cài, kiểm đăng nhập, đổi công ty, quyền, Word/PDF BKLS và giấy phép HAK V4. Mọi ca dùng đúng bản cài đã ghim · [run 48008416972 / job 147280156964](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48008416972/job/147280156964) |
| Nâng cấp | Từ EXE phát hành 2.27.1 đã kích hoạt thử khi HAKDocs cũ đang chạy; so tài khoản, giấy phép và dữ liệu theo công ty sau nâng cấp | **PASS trên Windows CI.** Nâng cấp 2.27.1 → 2.28.0 bằng đúng SHA ghim. Giữ định danh cài đặt, giấy phép QA, công ty, tài khoản quản trị và 3 hồ sơ thử. Đăng nhập lại và ghi được hồ sơ thứ 4 sau nâng cấp · [run 48006505577 / job 147273915155](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48006505577/job/147273915155) |

Lượt [48006505591](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48006505591) dùng fixture đã có tài khoản trong khi bản cài mới chưa kích hoạt, làm ghi SQLite bị từ chối. Commit `8929ce1` tách ca kích hoạt cài sạch qua giao diện khỏi kho fixture đã cấp quyền. Lượt [48007217168](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48007217168/job/147276228578) đã kích hoạt và qua nhóm native nhưng dừng vì `ERR_NO_BUFFER_SPACE` trong ca chuyển công ty. Log ghi 1.164 kết nối `TIME_WAIT` trên cổng HAKDocs lúc lỗi. Lượt [CI mã nguồn trước](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48005885078/job/147271865111) cũng ghi 1.372 tại lỗi tương tự. Commit `4d72301` chạy ca chuyển công ty trước các nhóm E2E dài và ghi chẩn đoán TCP. Lượt mới bắt đầu ca ở mức 144, hoàn tất toàn bộ ca và không lặp lỗi. Số liệu phù hợp với tồn đọng kết nối trên runner. Chưa xác định giới hạn tài nguyên cụ thể đã bị chạm. Không có giao dịch ghi nào được tự gửi lại để cho qua ca.

### Windows 10 QA tương tác

**BLOCKED_ENV.** Môi trường gắn với phiên kiểm tra là Linux. Các kết quả Windows CI ở trên dùng fixture; các ca SmartScreen mặc định, máy QA đã kích hoạt, hộp thoại Lưu, cài lùi, và kiểm kê bản sao được phép vẫn chờ Windows 10 QA cách ly.
Thành phần (đều có sẵn trong repo, không chứa dữ liệu thật): EXE ứng viên + SHA-256 (mục 1); bộ cài production 2.27.1 chính thức do chủ sở hữu cung cấp (không nằm trong repo); `tools/win11-kit/Get-Snapshot.ps1` + `Compare-Snapshots.ps1` (ảnh chụp trước/sau chỉ tên/kích thước/SHA/số đếm); `tools/qa-inventory-readonly.ps1` (kiểm kê chỉ đọc, SHA trước/sau); `tools/win11-kit/Collect-SanitizedLogs.ps1` (che HAK4/HAKA4/token/mật khẩu/khóa/email); `tools/win11-kit/Verify-Release.ps1`.
Trình tự: (1) snapshot máy/VM Windows 10, SmartScreen mặc định → (2) cài 2.27.1, kích hoạt đúng máy QA (HAK4 → HAKA4 qua kênh riêng) → `Get-Snapshot -Label before` → (3) bản sao dữ liệu được phép + kiểm kê chỉ đọc → (4) nâng cấp tương tác lên EXE ứng viên (ghi hộp thoại SmartScreen) → `Get-Snapshot -Label after` + `Compare-Snapshots` → (5) silent upgrade trên snapshot khác → (6) xuất BKLS qua hộp thoại Lưu, đối chiếu số liệu → (7) cài lùi 2.27.1, kiểm giấy phép/dữ liệu còn nguyên → (8) `Collect-SanitizedLogs`, điền Expected/Actual.
Ưu tiên giấy phép QA hợp lệ có sẵn. Chỉ khi máy QA đã sẵn sàng, đã sinh mã yêu cầu và cần kích hoạt mới thì xin một phản hồi HAKA4/.haksetup qua kênh riêng.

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


## 8. Phê duyệt và mốc sử dụng

Chủ repo đã duyệt đặt số 2.28.0 và dựng QA với `publish=false`. PR #95 là nhánh tích hợp duy nhất. Khi EXE thay đổi, cập nhật file ghim, kiểm lại chứng thực nguồn gốc, cài sạch và nâng cấp trên chính artifact đó. Ký Authenticode và phát hành cần phê duyệt riêng.

## 9. Gói A4 để KCS quét QR trên giấy

- [Gói mẫu A4](mau-a4-qr) có năm mẫu M1–M5 bằng Word và PDF, ảnh xem 300 dpi và [bảng đối chiếu từng trang](mau-a4-qr/BANG_DOI_CHIEU_QUET.md). Đã đối chiếu SHA-256 của cả 10 tệp Word/PDF với bảng. [Bằng chứng giải mã máy](mau-a4-qr/ket_qua_may_giai_ma.json) ghi khớp 9/9 trang.
- In PDF khổ A4 ở tỷ lệ 100% rồi dùng điện thoại quét đủ 9 trang. Kiểm ba dòng, dấu tiếng Việt, khoảng trắng quanh QR và đúng công ty/xe. Điền kết quả vào bảng đối chiếu. **Quét giấy: NOT_RUN.**
- Kế toán/pháp chế điền [phiếu xác nhận ánh xạ](XAC_NHAN_ANH_XA_QR.md), gồm nguồn tên, địa chỉ và cách xử lý ô thiếu. Cột xác nhận đang trống. Nếu kết quả xác nhận khác cách lấy dữ liệu hiện hành, cập nhật mã rồi kiểm lại Word, PDF 300 dpi và giấy trên bản cuối.
