# HAK XUATHANG APP IMPLEMENTATION STANDARD V1.0

**Ngày lập: 01/12/2026 | Phụ lục triển khai đề xuất | Trạng thái: PARTIAL, chưa nghiệm thu**

## 1. Phạm vi và thứ tự áp dụng

Áp dụng riêng cho [https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP), nền production v2.27.1, đích đề xuất v2.28.0 (chưa chốt). Giữ nguyên Group V3.3, License V1.1 và Development V1.0; tài liệu này là adapter nghiệp vụ, không sửa chuẩn chung hoặc tự phê duyệt ngoại lệ mới. Khi xung đột, báo BLOCKED; ưu tiên bảo toàn dữ liệu, bảo mật, cấp phép và nghiệp vụ. Không dùng CI xanh thay chứng cứ đầy đủ. Quyền ghi/push/merge/release/tag/sign/production phải được xác nhận riêng cho nhiệm vụ mới.

Checkpoint kiểm tra: main `80ddd853ee4f89f7210d61ec5f75fc66929a6825`; PR #82 HEAD `135cf9e55931c45456e59a9b70b6cb129c929b10`; [PR](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/82). Production [v2.27.1](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/releases/tag/v2.27.1); bộ cài `HAK_QuanLyXuatHang_Setup_v2.27.1.exe`, SHA-256 theo metadata GitHub `069fd7bb5dd32b1b65d1c73598ceddb0da9ec5f6bd788c1064d93556db4a5c98` (chưa tải kiểm độc lập). Kiểm tra lại remote trước triển khai; không ghi đè nhánh agent đang làm. [Checkpoint](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/blob/135cf9e55931c45456e59a9b70b6cb129c929b10/HAK_PROGRESS.md), [manifest](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/blob/135cf9e55931c45456e59a9b70b6cb129c929b10/HAK_IMPLEMENTATION_MANIFEST.json), [ma trận](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/blob/135cf9e55931c45456e59a9b70b6cb129c929b10/HAK_CONFORMANCE_MATRIX.json).

## 2. Quyết định hiện hữu và giới hạn

| Mã | Quyết định ghi trong checkpoint repo | Cách thực thi | Điều kiện nghiệm thu |
|---|---|---|---|
| B1 | Một kho, lọc theo công ty | Giữ kiến trúc một kho; trusted layer phân phạm vi bắt buộc; không chuyển vật lý mặc định | Ngoại lệ so với DB/auth/backup/cache riêng và relaunch V3.3; không tự PASS TC-01/65 hay các tiêu chí liên quan. Xác nhận lại phạm vi ngoại lệ trước release |
| D1 | Hết hạn chặn ghi, vẫn xem/xuất/sao lưu | Giữ quyền hiện hành nếu được xác nhận; chỉ dữ liệu thuộc phạm vi đã xác thực, không thêm quyền mới | Native guard chặn mutation, kể cả ghi gián tiếp; sao lưu không được đổi dữ liệu nghiệp vụ; log đúng |
| B4 | Install Admin + admin/entry/view | Tách quyền bản cài khỏi nghiệp vụ; duy trì single theo policy | Không tự cấp quyền, không admin mặc định; step-up, bảo vệ admin cuối |
| B3 | HAKR1 được ghi nhận đã duyệt 7/7, triển khai pha 0b–3; cờ tắt mặc định | Giữ V4; kiểm chứng capability, hồ sơ phê duyệt, khóa ghim và issuer thực tế | Không bật cờ production khi chưa có bằng chứng/phê duyệt; LC-18–24/39/43–45 còn gate |
| KDF | PBKDF2-SHA256 210.000 vòng đang dùng | Giữ hash cũ, không hạ tham số; đánh giá scrypt trong native hoặc ngoại lệ có phê duyệt | Benchmark, rehash sau login hợp lệ; không reset credential |

Các quyết định trên được trích từ repo, không phải xác nhận độc lập của người lập phụ lục. B1 là điểm khác biệt lớn: lọc theo công ty không tương đương cô lập vật lý. Nếu chủ dự án muốn đạt V3.3 đầy đủ phải mở thiết kế migration tách hồ sơ riêng, kiểm chứng mapping owner và rollback, không lén thay B1. Nếu giữ B1, kết luận phải nêu phạm vi ngoại lệ và không tuyên bố đạt đầy đủ V3.3. Không DEFERRED P0/P1 bắt buộc chỉ vì khó triển khai.

## 3. Kiến trúc adapter

HTML/JS offline Chrome/Edge là lớp hiển thị, không phải ranh giới tin cậy; HAKDocs C# là trusted layer đích, SQLite là store chính của bản cài, IndexedDB là store legacy/portable cần kiểm soát riêng. NSIS/HAKSetup giữ đường dẫn và định danh cũ. Không buộc Electron; Fuses/preload chỉ N/A sau xác minh stack, vẫn phải có bảo vệ tương đương.

- Native tạo session và CompanyContext bất biến (product, owner/company, databaseId, canonical paths, actor, role, session, trạng thái); không tin user/scope/role do renderer khai. Với B1, context phải gắn phạm vi được cấp thực sự, mọi query/tx giới hạn theo context; phân biệt danh mục dùng chung hợp lệ với bản ghi nghiệp vụ thiếu owner. Không mặc định null là quyền toàn bộ.
- Liệt kê mọi endpoint `/db/*`, OCR, save/download, backup, install-login, các tác vụ đọc/ghi; phân quyền theo hành vi, không theo tên nút. Xác thực credential và license ở native, session revoke khi logout/lock/switch/reset/role change, hết hạn phiên; recheck sau await, default deny. Không mở DB nghiệp vụ trước kiểm tra identity/schema/license/auth thích hợp. Token localhost không phải chứng cứ vai trò. Guard cả ghi KV, journal, import, backup, cấu hình và tác vụ nền. Audit actor từ session tin cậy; không log secret.
- Portable HTML không được tuyên bố bảo mật tương đương native. Xác định phạm vi hỗ trợ, chặn fallback ngoài ý muốn khi native mất kết nối; nếu không thể cưỡng chế yêu cầu bắt buộc trên portable, ghi BLOCKED, đề xuất giới hạn mode và xin duyệt. Không tự bỏ tính năng portable.
- Giữ đường dẫn legacy theo manifest đã kiểm: `%LOCALAPPDATA%\HAK_XUATHANG\data`, cài `%LOCALAPPDATA%\HAK\QuanLyXuatHang`; xác minh thực tế trước sửa. Không tự gắn MST/DB ID khi nguồn không rõ. Không tạo DB trắng khi DB đăng ký bị mất. Backup nhất quán, staging, hash, binding, schema, khóa liên tiến trình, journal có allowlist; kiểm tra canonical paths ngay trước ghi, không xóa nguồn.

## 4. Bản đồ module và yêu cầu triển khai

| Nhóm | Module hiện có (xác minh trước sửa) | Yêu cầu bổ sung | TC/LC liên quan |
|---|---|---|---|
| XH-A Native và DB | installer/native/HAKDocs.cs, HakDb.cs, InstallLogin.cs; app/js/db-sqlite.js, db.js, storage.js | Trusted session, phân quyền từng endpoint, owner binding trước mở, schema future fail closed, path, lock; không dùng scope tự khai | TC-09/21/38/42/57/61/68 |
| XH-B License | license.js, auth-license.js, license-gate.js, recovery.js, recovery-key.js | Giữ HAK4/HAKA4/.haksetup, Product ID, fingerprint và binding; kiểm native, clock, journal, recovery theo capability; khóa TenCty/DiaChi/MST/SDT/MaHS (10 số); NhaMay optional theo policy | TC-02–08/14/40/41/47/49–56/71; LC-01–48 theo phạm vi |
| XH-C Auth | auth.js, permissions.js, permission-gate.js, audit.js | Role admin/entry/view/single, Install Admin độc lập, step-up, revoke, last admin, lockout bền, audit đáng tin | TC-09/10/31–33/39/44/61/63/67 |
| XH-D Phiếu cân | excel.js, excel-template.js, records.js, weigh-model.js, vehicles.js | Mapping riêng theo context, kiểm đơn vị, mã/biển số, cảnh báo trùng; giữ số 0 đầu, không yêu cầu MST owner trên phiếu cân thường | TC-26/29/45/72; XH-01/02/09 |
| XH-E Hợp đồng | contract-model.js, contract-status.js, contract-file.js, catalog.js, cert-model.js | Quan hệ cha–con, phụ lục, chứng thư, revision, đóng/mở theo quy tắc, không ghi đè dữ liệu mới | XH-03/10/11 |
| XH-F Hải quan | customs-model.js, customs-parser.js, customs-*.js | Đối chiếu tờ khai, khai bổ sung, giấy nộp tiền, hoàn thuế; không cộng đôi, giữ bản ghi lịch sử | XH-04/05/11 |
| XH-G Chứng từ | bkls*.js, chungtu.js, pxk-model.js, generator.js, word.js | Bảo toàn template, số chứng từ, thông tin pháp nhân đúng vai trò, hồ sơ đã chốt không đổi ngầm | XH-06/07/10 |
| XH-H Báo cáo | report.js, exporter.js, report-tpl.js, dashboard.js | Cùng tập dữ liệu lọc, đối chiếu tổng/chi tiết và đơn vị, không đổi công thức; số và ngày đúng định dạng hiện hữu | XH-02/05/06 |
| XH-I Đồng bộ | gsync.js, gsync-contracts.js, config.js | Scope riêng, URL/token đúng context, không ghi log bí mật, retry idempotent, chống formula injection | TC-25; XH-08/11 |
| XH-J Sao lưu/chốt | backup.js, backup-month.js, backup-schedule.js, archive.js, year-close.js, yearbook.js | Role, kỳ khóa, manifest, integrity, journal, chống traversal; tách trạng thái bảo mật khỏi backup nghiệp vụ | TC-11–13/18–24/34–39/46/48/62; XH-07/10/12 |
| XH-K Lifecycle/bộ cài | main.js, tasks.js (kiểm PR), installer/setup.nsi, installer/test-setup.ps1, .github/workflows/* | Drain/Lưu/Bỏ/Hủy, không callback lạc context; kiểm installer -WX, update/reinstall, production hash, không bypass | TC-16/17/27/28/30/43/60/64–66/69/70; XH-13–15 |

## 5. Bất biến nghiệp vụ

1. MST của chủ hồ sơ/giấy phép khác với MST khách hàng, người bán, nhà cung cấp, bên mua, đơn vị ủy thác, đơn vị vận chuyển. Chỉ khóa thông tin định danh của chủ hồ sơ; giữ MST đối tác và vai trò thực trong tờ khai/BKLS/hợp đồng. Không áp MaHS giấy phép lên mọi mặt hàng hoặc sửa chứng từ đã chốt; trường cấu hình chủ hồ sơ tuân policy issuer. Nếu không rõ trường nào thuộc chủ hồ sơ, đối chiếu mẫu và nghiệp vụ trước khi sửa.
2. Phiếu cân giữ mã, ngày, đơn vị, số lượng, quy tắc làm tròn và xử lý trùng hiện hành; không ép số âm/0/trống thành một giá trị. Quy đổi BDMT theo công thức nghiệp vụ hiện hữu, không tự đặt công thức mới. Kiểm chứng bằng fixture và báo cáo nguồn.
3. Hợp đồng/chi tiết/phụ lục/chứng thư/tờ khai/giấy nộp tiền có định danh và liên kết ổn định; không mất lịch sử khi ngừng dùng. Các quy tắc merge, revision, khóa kỳ và xử lý nghi trùng phải giữ theo quy tắc đã xác nhận. Không tự sửa bất đồng nghiệp vụ trong tài liệu `docs/QUY_TAC_NGHIEP_VU_CAN_XAC_NHAN.md`.
4. In/xuất báo cáo phải đối chiếu tổng và chi tiết theo cùng phạm vi, kỳ, đơn vị, bộ lọc; so sánh nội dung và số liệu trước/sau, không chỉ file tồn tại. Dữ liệu năm đã chốt không tự cập nhật khi danh mục hoặc license thay đổi.
5. Không đưa dữ liệu thật, credential, private key, license thật vào Git, CI, báo cáo. Chỉ fixture có khóa thử trong CI; thử bộ cài production với license hợp lệ trong môi trường cô lập được phép, ghi chứng cứ đã lọc.

## 6. Lộ trình thực thi

| Đợt | Nội dung | Điều kiện ra |
|---|---|---|
| 0 | Đọc 6 chuẩn, checkpoint, manifest, matrix, PR #82; xác minh main/head/release, baseline và quyền; phân loại B1/D1/B3 | G0; không lặp việc agent khác, không sửa remote nếu chưa có quyền |
| 1 | Sửa test switch-guard flaky: kiểm nguyên nhân lifecycle, chờ app ready với kiểm tra HAK tồn tại và xác thực context; không nới assertion nghiệp vụ. Xác minh cả hai CI cùng SHA | Test lặp ổn định và negative test; giữ bằng chứng lỗi trước sửa |
| 2 | Native auth/session/context/permissions, deny-by-default, audit, role và expiry | Unit + native integration; direct endpoint bằng view/entry phải bị chặn; Windows thật |
| 3 | DB identity/schema/paths, ownership, lock/journal; B1 và backup | Không ghi sai scope; lỗi DB không tạo mới; rollback và test lỗi từng pha |
| 4 | License/clock/locked fields, HAKR1 theo capability; migration auth | Golden V4, scope/purpose/replay, expiry, không đổi trust |
| 5 | Lifecycle/task drain/backup/import/sync; không lẫn context | A→B→C→A; nếu B1 không relaunch/không tách DB thì ghi ngoại lệ, không PASS giả |
| 6 | Regression nghiệp vụ XH, kiểm thử import hostile, roundtrip, báo cáo | G1/G2; so sánh số liệu và template |
| 7 | Windows production v2.27.1 → candidate; clean/install/update/uninstall/reinstall, QA/production tách; build info và hash | G3; kiểm dữ liệu, license, tài khoản thật theo policy |
| 8 | Full CI exact SHA, review, checklist; merge/release chỉ nếu quyền riêng và gate đạt | G4/G5; nếu blocker thì PARTIAL/BLOCKED |

## 7. Gate và bàn giao

Giữ G0–G5 và toàn bộ TC-01–72, LC-01–48 trong checklist gốc; 15 XH bổ sung không thay thế tiêu chí gốc. LC issuer-only ghi phạm vi phụ thuộc, N/A chỉ khi thực sự không áp dụng, không gắn signer/private key vào app. Mọi PASS có SHA, môi trường, lệnh, fixture, expected/actual, log/artifact; không lấy tên file test làm chứng cứ chạy. CI failure `HAK is not defined` tại `tools/e2e-switch-guard.cjs:92` run 46625575868; run 46625585318 cùng SHA thành công. Cần điều tra ổn định, không bỏ test. Ma trận trong repo có thể khác checkpoint cũ; dùng JSON thực tế tại HEAD, không lấy số tổng cũ làm nghiệm thu.

Cập nhật file hiện hữu HAK_PROGRESS.md, HAK_IMPLEMENTATION_MANIFEST.json, HAK_CONFORMANCE_MATRIX.json/MD, HAK_CONFORMANCE_REPORT.md, DATABASE_MIGRATION.md, LICENSE_PROTOCOL_COMPATIBILITY.md, hướng dẫn, nhật ký phiên bản. Không tạo hai hệ thống song song. Chỉ DONE khi mọi gate áp dụng PASS, không còn blocker P0/P1. Nếu giữ ngoại lệ B1 thì báo rõ sai khác chuẩn, không chứng nhận V3.3 đầy đủ. Tài liệu này chưa thay mã nguồn, chưa chạy test mới, chưa phê duyệt phiên bản/phát hành.


## Cập nhật thực thi 02/12/2026
Đọc [Execution Master](../11_ACCEPTANCE_EXECUTION/HAK_EXECUTION_MASTER_V3.3_CONSOLIDATED.md), [O04](../11_ACCEPTANCE_EXECUTION/HAK_O04_RECOVERY_IMPLEMENTATION_DIRECTIVE.md), [Data Ownership](../11_ACCEPTANCE_EXECUTION/HAK_DATA_OWNERSHIP_STANDARD.md). O04 development/QA thực hiện ngay; wire/trust/cutover production review riêng, production OFF trước gate. Chủ động sửa code/schema/migration tương thích, scoped review, focused test, full CI checkpoint; chỉ chặn dependency thật. Giữ ID/expected checklist gốc. Giữ B1/D1/B4, C# HAKDocs/HTML Chromium/SQLite-IndexedDB, không ép Electron. Xác minh 20 bảng và 12 bảng owner chưa rõ theo checkpoint; 8 OWN tiêu chí bổ sung. Giữ PBKDF2 210000 và HAK V4.
