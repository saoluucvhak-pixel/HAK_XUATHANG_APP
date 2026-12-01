# HAK_CONFORMANCE_MATRIX — ma trận nghiệm thu từng mã

Sinh tự động từ `HAK_CONFORMANCE_MATRIX.json` bằng `node tools/gen-conformance.cjs`; `tests/conformance-matrix.test.cjs` kiểm: đủ mã, PASS phải trỏ tới test có thật. **Tổng thể: PARTIAL, chưa phải release-ready toàn chuẩn.** PASS ở đây là "đã chạy test tự động, có bằng chứng trong repo" (khóa thử, Chromium/Linux; bộ cài trên runner Windows), không phải chứng nhận.

## Tóm tắt

- TC-01–TC-72 — PASS: 24 · PARTIAL: 40 · DEFERRED: 7 · N/A: 1
- LC-01–LC-48 — PASS: 23 · PARTIAL: 8 · IMPLEMENTED: 6 · DEFERRED: 2 · NOT_STARTED: 9
- Tất cả — PASS: 47 · PARTIAL: 48 · IMPLEMENTED: 6 · DEFERRED: 9 · NOT_STARTED: 9 · N/A: 1

Trạng thái: PASS: 47 · PARTIAL: 48 (tổng cộng 120 mã)

**DEFERRED** = ngoại lệ đã được chủ dự án phê duyệt (B1: một kho) hoặc P2 chưa được duyệt. **NOT_STARTED** = chưa làm, kể cả phạm vi License Center (công cụ cấp phép đầy đủ) chưa được giao.

## TC-01–TC-72 (ứng dụng)

| Mã | Kiểm thử | Trạng thái | Bằng chứng | Ghi chú |
|---|---|---|---|---|
| TC-01 | 3 công ty, mở tuần tự: DB, auth, backup, audit, cache riêng | DEFERRED | `tools/e2e-company-scope.cjs` | Ngoại lệ B1 đã được chủ dự án phê duyệt (2026-12-01): giữ một kho, lọc theo công ty; có lọc phạm vi nhưng không cô lập kho |
| TC-02 | HAKA4 của A nạp vào B: từ chối, license cũ nguyên vẹn | PASS | `tools/e2e-license-company.cjs`, `tools/e2e-license-multi.cjs` |  |
| TC-03 | MST 13 số và 10-3 trùng: DUPLICATE_MST; input sai bị từ chối | PARTIAL | `tests/license-fields.test.cjs`, `tools/e2e-license-company.cjs` | Chuẩn hóa MST đạt; chưa có mã lỗi DUPLICATE_MST riêng |
| TC-04 | License A hết hạn: A khóa nghiệp vụ, B/C bình thường | PASS | `tools/e2e-license-expiry.cjs`, `tests/license-gate.test.cjs` | Chặn ghi ở lớp ứng dụng (D1) |
| TC-05 | Lùi clock A rồi mở B; migration clock | PARTIAL | `tests/license-clock.test.cjs` | Mốc đồng hồ không hạ; chưa có clock toàn app tách riêng và quy trình mất mốc |
| TC-06 | Gia hạn khác MST/product: từ chối trước khi ghi | PASS | `tools/e2e-license-company.cjs`, `tools/e2e-license-multi.cjs` |  |
| TC-07 | Hủy/lỗi gia hạn: giữ license và dữ liệu cũ | PASS | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` |  |
| TC-08 | Update/repair thông thường: giữ ID/license | PASS | `installer/test-setup.ps1`, `.github/workflows/build-setup.yml`, `tools/e2e-license-company.cjs` | Cài đè và nâng cấp trên runner Windows (workflow_dispatch run 46595313070) |
| TC-09 | IPC/native gọi thẳng bằng entry/view: default deny và audit | PARTIAL | `tools/e2e-roles.cjs`, `tests/hakdb-server.test.cjs` | Ứng dụng: default deny + audit. HAKDocs: bắt buộc token, Origin, phiên và phạm vi công ty; CHƯA kiểm vai trò ở HAKDocs |
| TC-10 | Disable/xóa/hạ quyền admin cuối: LAST_ADMIN_PROTECTED | PASS | `tests/permissions.test.cjs`, `tests/auth-schema-roles.test.cjs`, `tools/e2e-roles.cjs` | Lớp ứng dụng |
| TC-11 | Restore khác MST: từ chối, DB không đổi | PARTIAL | `tools/e2e-license-multi.cjs` | Máy có giấy phép từ chối khôi phục thiếu MST đã cấp phép; chưa có databaseId/binding DB |
| TC-12 | Restore khác product: từ chối, DB không đổi | PARTIAL | `tests/backup-integrity.test.cjs` | Gói sao lưu mang thẻ ứng dụng; chưa có test riêng cho khác product |
| TC-13 | Crash từng pha migration: resume/rollback nhất quán | PARTIAL | `tests/migrate.test.cjs`, `tests/restore-resume.test.cjs` | Di trú IDB→SQLite và khôi phục có resume; chưa crash tiến trình thật từng pha |
| TC-14 | Crash từng pha renewal: không mở trạng thái nửa commit | PASS | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` | Crash injection trên trình duyệt thật + unit từng pha |
| TC-15 | Migration lặp lại: không trùng hồ sơ/record | PASS | `tests/migrate.test.cjs` |  |
| TC-16 | Switch khi backup/OCR/import/sync: drain/hủy an toàn | PARTIAL | `tests/tasks.test.cjs`, `tools/e2e-switch-guard.cjs`, `tests/pending-writes.test.cjs` | Sổ tác vụ + drain trước khi đổi công ty / đăng xuất: chờ, quá hạn hỏi, Hủy không ngắt tác vụ, việc mới bị từ chối (TASK_BUSY). Chỉ theo dõi lời gọi công khai của các mô-đun đã liệt kê (backup, đồng bộ, lưu trữ, nhập, xuất); OCR / nhập cụ thể chưa đo từng loại |
| TC-17 | Form chưa lưu: Lưu/Bỏ/Hủy đúng lựa chọn khi đổi công ty | PASS | `tests/tasks.test.cjs`, `tools/e2e-switch-guard.cjs` | Hộp thoại / biểu mẫu đang mở có chỉnh sửa: Lưu / Bỏ / Hủy đúng lựa chọn, Lưu không xong thì ở lại. Chỉ phát hiện hộp thoại (modal) và biểu mẫu đăng ký; chưa phát hiện biểu mẫu nằm ngoài hộp thoại |
| TC-18 | Rút ổ dữ liệu ngoài: khóa ghi, không tạo DB trắng | PARTIAL | `tests/pending-writes.test.cjs` | Mất kết nối SQLite chặn app, không quay về IndexedDB (docs/SQLITE_KIEN_TRUC.md); chưa test rút ổ thật |
| TC-19 | Hết dung lượng khi backup/move/restore: giữ nguồn và backup tốt | PARTIAL | `tests/batches-atomic.test.cjs`, `tests/restore-resume.test.cjs` | Mô phỏng hết dung lượng; không có chức năng move |
| TC-20 | Path chồng lấn giữa hồ sơ: từ chối | DEFERRED | — | Ngoại lệ B1 đã được chủ dự án phê duyệt (2026-12-01): giữ một kho, lọc theo công ty |
| TC-21 | Traversal/junction/symlink/UNC/case: chặn vượt phạm vi | PARTIAL | `tests/hakdb-server.test.cjs` | Thư mục sao lưu: từ chối ".." / đường dẫn không tuyệt đối (bản tham chiếu + cùng hợp đồng ở HakDb.cs); chưa test junction / symlink / UNC / phân biệt hoa thường |
| TC-22 | Gỡ hồ sơ nội bộ/ngoài: giữ dữ liệu, auth, backup | DEFERRED | — | Ngoại lệ B1 đã được chủ dự án phê duyệt (2026-12-01): giữ một kho, lọc theo công ty (không có chức năng gỡ hồ sơ) |
| TC-23 | Đăng ký lại tombstone: đúng identity, không reset auth | DEFERRED | — | Ngoại lệ B1 đã được chủ dự án phê duyệt (2026-12-01): giữ một kho, lọc theo công ty |
| TC-24 | Browser storage/temp/drafts: không đọc nhầm hồ sơ | PARTIAL | `tests/storage-keys-static.test.cjs`, `tools/e2e-persist-keys.cjs` | Khóa có phạm vi theo công ty cho bộ lọc / bản nháp; kho dùng chung |
| TC-25 | Google Sheets/OAuth: không sync sai spreadsheet/context | PARTIAL | `tools/e2e-gsync-parity.cjs`, `tests/gsync-snapshot-key.test.cjs` | Cấu hình Sheet theo từng công ty; không dùng OAuth |
| TC-26 | Excel template A/B: mapping/default tách biệt | PARTIAL | `tests/excel-template.test.cjs`, `tools/e2e-excel-template.cjs` | Mẫu nhập dùng chung toàn máy (một kho) |
| TC-27 | Build NSIS -WX: không lỗi/cảnh báo | PASS | `installer/test-setup.ps1`, `.github/workflows/build-setup.yml`, `installer/setup.nsi` | makensis /WX trên runner Windows |
| TC-28 | Silent install/argv/log: không lộ credential, không bypass setup | PARTIAL | `installer/test-setup.ps1` | /S không tạo tài khoản trống, thông tin đăng nhập nhập ở lần mở đầu; chưa có provisioning không giám sát |
| TC-29 | Regression nghiệp vụ: baseline và test mới đạt | PASS | `tools/accept.cjs`, `tools/e2e-flow.cjs`, `tools/e2e-export-parity.cjs`, `tools/e2e-reports.cjs` | npm test + toàn bộ e2e của workflow CI |
| TC-30 | Windows sạch: new/update/uninstall/reinstall | PARTIAL | `installer/test-setup.ps1`, `.github/workflows/build-setup.yml` | Runner Windows sạch: dữ liệu ngoài thư mục cài được giữ; license/tài khoản nằm trong kho trình duyệt chưa kiểm được bằng script |
| TC-31 | Launcher chưa auth, entry thao tác license: từ chối mutation | PARTIAL | `tools/e2e-roles.cjs` | Không có Launcher (B1); entry/view bị từ chối thao tác giấy phép |
| TC-32 | Single và chuyển account mode: step-up, không bypass | PARTIAL | `tools/e2e-login-modes.cjs`, `tools/e2e-roles.cjs` | Chế độ một người chưa có xác thực OS (chưa hỗ trợ) |
| TC-33 | Reset mật khẩu A bằng recovery B: từ chối, không đổi mode | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` | Khóa thử |
| TC-34 | Gói backup hỏng/traversal/schema mới: từ chối trước swap | PARTIAL | `tests/backup-integrity.test.cjs`, `tests/schema-security.test.cjs` | Manifest SHA-256, danh sách trắng khóa; chưa test schema mới hơn |
| TC-35 | DB cùng MST khác databaseId: xác nhận admin trước thay thế | DEFERRED | — | Ngoại lệ B1 đã được chủ dự án phê duyệt (2026-12-01): giữ một kho, lọc theo công ty (chưa có databaseId) |
| TC-36 | DB chưa rõ binding: recovery, không tự gán MST | DEFERRED | — | Ngoại lệ B1 đã được chủ dự án phê duyệt (2026-12-01): giữ một kho, lọc theo công ty |
| TC-37 | Move qua volume, crash giữa copy | N/A | — | Ứng dụng không có chức năng di chuyển thư mục dữ liệu (dữ liệu ở %LOCALAPPDATA%\HAK_XUATHANG) |
| TC-38 | Hai tiến trình truy cập cùng DB: chặn ghi đồng thời | PARTIAL | `tests/hakdb-server.test.cjs` | HAKDocs một thể hiện; chưa test hai tiến trình |
| TC-39 | Registry hoặc lockout lỗi: recovery/fail closed | PARTIAL | `tests/auth-lockout.test.cjs` | Lockout hỏng: tạm khóa 15 phút (fail closed); không có registry (B1) |
| TC-40 | Sửa trường khóa bằng import/UI/IPC: từ chối hoặc sync, audit | PARTIAL | `tests/license-fields.test.cjs`, `tools/e2e-license-company.cjs` | UI và import; chưa có kiểm tra ở HAKDocs |
| TC-41 | License optional rỗng/required thiếu | PASS | `tests/license-mahs.test.cjs`, `tools/e2e-license-company.cjs` |  |
| TC-42 | Downgrade schema không hỗ trợ: chặn ghi, hướng dẫn recovery | PARTIAL | `tests/hakdb-engine.test.cjs` | Bản tham chiếu Node từ chối cơ sở dữ liệu schema mới hơn kèm hướng dẫn; HakDb.cs cùng hợp đồng nhưng chưa có test C# riêng |
| TC-43 | Worker timeout khi switch: không ép thoát | PASS | `tests/tasks.test.cjs`, `tools/e2e-switch-guard.cjs` | Quá hạn: hỏi Đợi tiếp / Hủy; Hủy giữ nguyên tác vụ, không ép thoát, không báo thành công |
| TC-44 | Quản trị bản cài không có admin hồ sơ: không truy cập nghiệp vụ | PARTIAL | `tools/e2e-roles.cjs` | Mật khẩu bản cài chỉ dùng cho thêm giấy phép; không mở dữ liệu |
| TC-45 | Khác MST đối tác trên phiếu cân: nhập hợp lệ | PARTIAL | `tools/e2e-flow.cjs` | App không áp MST chủ lên dữ liệu đối tác; chưa có test riêng |
| TC-46 | Backup auth/clock/license không ghi đè trạng thái bảo mật | PASS | `tests/auth-lockout.test.cjs`, `tools/e2e-login-modes.cjs`, `tests/license-clock.test.cjs` | Giấy phép, mốc đồng hồ, khóa đăng nhập không đi theo sao lưu |
| TC-47 | License hết hạn giữa phiên: dừng ghi mới, đóng giao dịch an toàn | PARTIAL | `tests/license-gate.test.cjs` | Báo và chặn ghi mới; giao dịch đang chạy tự hoàn tất |
| TC-48 | Fault injection registry commit, audit fail | PARTIAL | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` | Fault injection giấy phép; chưa có registry; chưa test audit lỗi |
| TC-49 | Quên mật khẩu admin hồ sơ, recovery CapPhep hợp lệ | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` | Khóa thử, cờ capability tắt mặc định |
| TC-50 | Quên mật khẩu quản trị bản cài | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` | Khóa thử |
| TC-51 | Recovery sai product/install/request/tài khoản/phạm vi | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| TC-52 | Recovery hết hạn, giả mạo, phát lại | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| TC-53 | Hủy hoặc crash khi đặt mật khẩu mới | PARTIAL | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` | Hủy/lỗi trước commit giữ nguyên; commit là một lần ghi CAS; chưa crash tiến trình thật |
| TC-54 | Reset khi lockout hoặc license hết hạn | PASS | `tools/e2e-recovery.cjs` | Khôi phục được, giấy phép vẫn hết hạn và vẫn chặn ghi |
| TC-55 | Reset thành công: phiên cũ và tài khoản khác | PASS | `tools/e2e-recovery.cjs`, `tools/e2e-roles.cjs` | stamp đổi thu hồi phiên đích; tài khoản khác không đổi |
| TC-56 | E2E app và CapPhep chính thức | PASS | `tools/e2e-recovery-html.cjs` | Công cụ HTML cấp, app xác minh (khóa thử) |
| TC-57 | Đọc DB lỗi/schema lạ/MST sai trước Store/migrator | PARTIAL | `tests/migrate.test.cjs` | Dữ liệu nguồn hỏng dừng trước khi ghi; chưa có binding MST |
| TC-58 | Crash đăng ký mới từng pha registry/license/settings | PARTIAL | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` | Pha giấy phép + cấu hình công ty; không có registry |
| TC-59 | Migration license legacy: đích tồn tại, lỗi giữa copy và commit | PARTIAL | `tools/e2e-license-multi.cjs`, `tests/license-journal.test.cjs` | Di trú active→licenses trong bộ nhớ; chưa qua journal riêng |
| TC-60 | Hai submit đồng thời; đổi màn hoặc hủy giữa xác minh | PARTIAL | `tests/license-journal.test.cjs` | Hai giao dịch đồng thời: một chạy (TASK_BUSY); chưa test hủy giữa xác minh bằng UI |
| TC-61 | IPC từ màn sai, iframe, session cũ, đang drain | PARTIAL | `tools/e2e-roles.cjs`, `tests/hakdb-server.test.cjs` | Phiên cũ mất quyền khi vai trò đổi; HAKDocs yêu cầu phiên; chưa test iframe / drain |
| TC-62 | Backup thành công/lỗi/hàng đợi nhiều tác vụ | PARTIAL | `tests/pending-writes.test.cjs` | Chưa có hàng đợi tác vụ riêng |
| TC-63 | Crash trong migration account và lockout | PARTIAL | `tests/auth-premode.test.cjs`, `tests/auth-lockout.test.cjs` | Không copy credential sang hồ sơ khác; lockout hỏng không tự reset |
| TC-64 | Installer chạy đồng thời với app hoặc journal chưa commit | PARTIAL | `installer/stop-hakdocs.ps1` | Bộ cài dừng HAKDocs trước khi cài; chưa test đồng thời |
| TC-65 | A→B→C→A qua tiến trình mới, vai trò khác nhau | DEFERRED | — | Ngoại lệ B1 đã được chủ dự án phê duyệt (2026-12-01): giữ một kho, lọc theo công ty (một tiến trình) |
| TC-66 | Nâng cấp bộ cài thực từ bản production liền trước | PARTIAL | `installer/test-setup.ps1`, `.github/workflows/build-setup.yml` | Đạt trên runner Windows (v2.27.0 → bản ứng viên): dữ liệu ngoài thư mục cài, tệp người dùng, bản sao bản cũ; license/tài khoản trong kho trình duyệt chưa kiểm được |
| TC-67 | Gia hạn/reattach: admin bản cài nhưng thiếu admin hồ sơ | PARTIAL | `tools/e2e-roles.cjs` | company.add yêu cầu vai trò Quản trị + mật khẩu bản cài; chưa có reattach |
| TC-68 | Journal hỏng/quá giới hạn/ngoài allowlist: fail closed | PASS | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` | Journal hỏng/quá 1 MB/sai phiên bản: chặn mở, giữ bằng chứng |
| TC-69 | CI bị hủy, test timeout, thiếu artifact hoặc SHA khác | PARTIAL | `.github/workflows/quality.yml` | Chỉ gộp khi CI xanh đúng SHA (đã áp dụng ở các PR #75–#81); chưa có kiểm tra tự động bắt buộc |
| TC-70 | Build QA và production: khóa ghim, không bypass | PASS | `tests/scan-release.test.cjs`, `tools/scan-release.cjs`, `.github/workflows/build-setup.yml` | Không có bản QA riêng; quét gói chặn bypass và khóa thử; cờ HAKR1 tắt |
| TC-71 | Snapshot cũ / xóa clock: không tự coi lần đầu | PARTIAL | `tests/license-clock.test.cjs` | Mốc không hạ; mất mốc vẫn được coi như lần đầu (giới hạn offline) |
| TC-72 | Nghiệp vụ đặc thù và import/export trước/sau nâng cấp | PARTIAL | `tools/e2e-versions.cjs`, `tools/e2e-export-parity.cjs`, `tools/accept.cjs` | Hồi quy đạt; chưa so sánh số liệu bằng dữ liệu thật trước/sau nâng cấp bộ cài |

## LC-01–LC-48 (cấp phép; phía app và phần công cụ HTML có trong repo)

| Mã | Kiểm thử | Trạng thái | Bằng chứng | Ghi chú |
|---|---|---|---|---|
| LC-01 | V4 golden: HAK4/HAKA4/.haksetup tương thích verifier cũ | PASS | `tests/auth-license.test.cjs`, `tools/e2e-license-html.cjs` |  |
| LC-02 | Sai chữ ký, encoding, key, nonce, size: từ chối | PASS | `tests/auth-license.test.cjs` |  |
| LC-03 | Sai product/machine/request: không kích hoạt | PASS | `tests/auth-license.test.cjs` |  |
| LC-04 | Product ngoài danh mục: không ký | PARTIAL | `tools/e2e-recovery-html.cjs` | Công cụ chỉ nhận com.hakgroup.*; chưa có danh mục sản phẩm bật/tắt |
| LC-05 | MST 10/13 số, giữ zero đầu, canonical | PASS | `tools/e2e-license-html.cjs` |  |
| LC-06 | Migration v1 trùng MST khác tên | NOT_STARTED | — | Phạm vi License Center (danh mục công ty theo MST) chưa được giao nâng cấp |
| LC-07 | MST sai/thiếu hoặc xung đột: cách ly, xử lý thủ công | NOT_STARTED | — | Như LC-06 |
| LC-08 | Đổi tên cùng MST giữ lịch sử | NOT_STARTED | — | Như LC-06 |
| LC-09 | Import lại không nhân bản; hỏng/oversize không ghi đè | NOT_STARTED | — | Như LC-06 |
| LC-10 | Báo cáo ngày thiếu trường bắt buộc: từ chối | IMPLEMENTED | `tools/HAK-CapPhep-MoiApp.html` | Mã có sẵn (validateCompanyProfile); chưa có test trong repo này |
| LC-11 | Xuất hàng thiếu MaHS hoặc sai định dạng: từ chối | PASS | `tools/e2e-license-html.cjs` |  |
| LC-12 | Google Sheets URL sai origin/path/gid: từ chối | IMPLEMENTED | `tools/HAK-CapPhep-MoiApp.html` | Mã có sẵn; chưa có test |
| LC-13 | Đúng hạn Việt Nam; ngày sai/quá khứ bị chặn | IMPLEMENTED | `tools/HAK-CapPhep-MoiApp.html` | +07:00; chưa có test |
| LC-14 | Gia hạn cùng MST giữ dữ liệu; khác MST bị chặn | PASS | `tools/e2e-license-company.cjs` | Phía app |
| LC-15 | Hủy/lỗi update giữ license cũ | PASS | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` | Phía app |
| LC-16 | Upgrade thông thường theo policy giữ license | PASS | `tools/e2e-license-company.cjs` | Phía app |
| LC-17 | Cấp lại từng hồ sơ; lỗi một không chặn hồ sơ khác | PASS | `tools/e2e-license-multi.cjs` | Phía app |
| LC-18 | Reset admin công ty thành công, không đổi license | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-19 | Reset admin bản cài không mở dữ liệu công ty | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-20 | Reset sai scope/MST/account/product/binding/request: từ chối | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-21 | Recovery hết hạn, giả mạo, phát lại: từ chối | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-22 | Crash/hủy reset: trạng thái nhất quán | PARTIAL | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` | Chưa crash tiến trình thật |
| LC-23 | Reset khi lockout/hết hạn: không bypass license | PASS | `tools/e2e-recovery.cjs` |  |
| LC-24 | Reset thu hồi session đích, giữ tài khoản khác | PASS | `tools/e2e-recovery.cjs`, `tools/e2e-roles.cjs` |  |
| LC-25 | Tự khóa, khóa tay, reload: cần xác thực lại | NOT_STARTED | — | Công cụ cấp phép chưa có tự khóa khóa vault |
| LC-26 | Re-auth cho reset/export vault/đổi password/batch | PARTIAL | `tools/e2e-recovery-html.cjs` | Đã có cho cấp khôi phục; chưa cho export vault / đổi mật khẩu / cấp hàng loạt |
| LC-27 | Đổi mật khẩu vault giữ fingerprint | NOT_STARTED | — | Chưa có chức năng |
| LC-28 | Restore .hakkey cũ hợp lệ; sai pass/key/file lỗi bị chặn | IMPLEMENTED | `tools/HAK-CapPhep-MoiApp.html` | Mã có sẵn; chưa có test |
| LC-29 | Không sinh key mới âm thầm khi mất browser storage | IMPLEMENTED | `tools/HAK-CapPhep-MoiApp.html` | Phải bấm tạo khóa; chưa có test |
| LC-30 | Sổ phát hành có journal; lỗi ghi sổ không báo thành công | PARTIAL | `tools/e2e-recovery-html.cjs` | Sổ RECOVERY có; chưa có sổ cho kích hoạt / gia hạn |
| LC-31 | Nhiều tab/thao tác ký đồng thời không ghi đè lịch sử | NOT_STARTED | — | Chưa có |
| LC-32 | Backup/restore danh mục không đổi key | NOT_STARTED | — | Chưa có gói sao lưu danh mục mã hóa |
| LC-33 | Log/export không lộ private material; CSV an toàn | PARTIAL | `tools/e2e-recovery-html.cjs` | Sổ khôi phục không lưu mã / mật khẩu; chưa có export CSV |
| LC-34 | UI không thực thi nội dung nhập, không tải script mạng | IMPLEMENTED | `tools/HAK-CapPhep-MoiApp.html` | Một tệp HTML offline; chưa có test |
| LC-35 | Hết hạn một công ty không ảnh hưởng công ty khác | PASS | `tools/e2e-license-multi.cjs`, `tools/e2e-license-expiry.cjs` |  |
| LC-36 | Clock rollback/restore không hạ mốc đã xác minh | PARTIAL | `tests/license-clock.test.cjs` | Phía app |
| LC-37 | Thu hồi offline hiển thị đúng giới hạn | DEFERRED | — | P2, chưa được phê duyệt |
| LC-38 | Revision/key rotation được verifier thực thi | DEFERRED | — | P2, chưa được phê duyệt; HAKR1 có kid để chuẩn bị |
| LC-39 | E2E CapPhep ↔ app bằng test key; reset và kích hoạt tách biệt | PASS | `tools/e2e-recovery-html.cjs`, `tools/e2e-license-html.cjs` | Kích hoạt (HAKA4) và khôi phục (HAKRA1) riêng biệt |
| LC-40 | Chrome/Edge Web Crypto, reload/mất storage/bản cài Windows | PARTIAL | `tools/e2e-license-html.cjs` | Chạy trên Chromium; chưa Edge/Chrome thật |
| LC-41 | Máy cũ offline sau chuyển thiết bị: không tuyên bố vô hiệu tức thì | NOT_STARTED | — | Chưa có TRANSFER_DEVICE |
| LC-42 | Không có chức năng chưa hỗ trợ được báo PASS giả | PASS | `tests/conformance-matrix.test.cjs` | Ma trận được kiểm máy: PASS phải có bằng chứng tồn tại |
| LC-43 | HAKA4 kích hoạt đưa vào recovery: từ chối | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-44 | Recovery bản cài dùng phản hồi công ty và ngược lại: từ chối | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-45 | Hai recovery cùng lúc, phản hồi cũ, crash sau consume | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-46 | Renewal thất bại ở từng pha: giữ license cũ, DB và pending nhất quán | PASS | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` |  |
| LC-47 | Issuer và verifier khác phiên bản: golden V4 đạt; capability không hỗ trợ bị chặn | PASS | `tests/hakr1-ref.test.cjs`, `tools/e2e-license-html.cjs` |  |
| LC-48 | Thiếu/khôi phục clock: fail closed | PARTIAL | `tests/license-clock.test.cjs`, `tests/recovery-parity.test.cjs` | Recovery từ chối khi đồng hồ bất thường; mất mốc vẫn như lần đầu |
