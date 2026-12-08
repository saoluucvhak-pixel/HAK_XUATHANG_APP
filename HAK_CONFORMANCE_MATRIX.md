# HAK_CONFORMANCE_MATRIX — ma trận nghiệm thu từng mã

Sinh tự động từ `HAK_CONFORMANCE_MATRIX.json` bằng `node tools/gen-conformance.cjs`; `tests/conformance-matrix.test.cjs` kiểm: đủ mã, PASS phải trỏ tới test có thật. **Tổng thể: PARTIAL, chưa phải release-ready toàn chuẩn.** PASS ở đây là "đã chạy test tự động, có bằng chứng trong repo" (khóa thử, Chromium/Linux; bộ cài trên runner Windows), không phải chứng nhận.

## Tóm tắt

- TC-01–TC-72 — PASS: 17 · PARTIAL: 47 · DEFERRED: 7 · N/A: 1
- LC-01–LC-48 — PASS: 26 · PARTIAL: 14 · IMPLEMENTED: 4 · DEFERRED: 2 · NOT_STARTED: 2
- XH-01–XH-15 — PARTIAL: 14 · NOT_RUN: 1
- RC-01–RC-60 (draft) — PARTIAL: 32 · NOT_RUN: 28
- Tất cả — PASS: 43 · PARTIAL: 107 · IMPLEMENTED: 4 · DEFERRED: 9 · NOT_STARTED: 2 · NOT_RUN: 29 · N/A: 1

Trạng thái: PASS: 43 · PARTIAL: 107 (tổng cộng 195 mã)

**DEFERRED** = ngoại lệ đã được chủ dự án phê duyệt (B1: một kho) hoặc P2 chưa được duyệt. **NOT_STARTED** = chưa làm, kể cả phạm vi License Center (công cụ cấp phép đầy đủ) chưa được giao.

## TC-01–TC-72 (ứng dụng)

| Mã | Kiểm thử | Trạng thái | Bằng chứng | Ghi chú |
|---|---|---|---|---|
| TC-01 | 3 công ty, mở tuần tự: DB, auth, backup, audit, cache riêng | DEFERRED | `tools/e2e-company-scope.cjs` | Ngoại lệ B1 đã được chủ dự án phê duyệt (2026-12-01): giữ một kho, lọc theo công ty; có lọc phạm vi nhưng không cô lập kho |
| TC-02 | HAKA4 của A nạp vào B: từ chối, license cũ nguyên vẹn | PASS | `tools/e2e-license-company.cjs`, `tools/e2e-license-multi.cjs` | Đã kiểm lại e2e-license-multi sau sửa 4b9c069. CI run 46877429430 và 46879249791 đạt; chờ xác nhận đúng SHA cuối. |
| TC-03 | MST 13 số và 10-3 trùng: DUPLICATE_MST; input sai bị từ chối | PARTIAL | `tests/license-fields.test.cjs`, `tools/e2e-license-company.cjs` | Chuẩn hóa MST đạt; chưa có mã lỗi DUPLICATE_MST riêng |
| TC-04 | License A hết hạn: A khóa nghiệp vụ, B/C bình thường | PASS | `tools/e2e-license-expiry.cjs`, `tests/license-gate.test.cjs` | Ở 8cdf219: kiểm thử E2E hết hạn/gia hạn và unit đồng hồ giả lập kiểm tra các mốc 30/15/7/3/1; chặn ghi ở lớp ứng dụng (D1). |
| TC-05 | Lùi clock A rồi mở B; migration clock | PARTIAL | `tests/license-clock.test.cjs` | Mốc đồng hồ không hạ; chưa có clock toàn app tách riêng và quy trình mất mốc |
| TC-06 | Gia hạn khác MST/product: từ chối trước khi ghi | PASS | `tools/e2e-license-company.cjs`, `tools/e2e-license-multi.cjs` | Đã kiểm lại e2e-license-multi sau sửa 4b9c069. CI run 46877429430 và 46879249791 đạt; chờ xác nhận đúng SHA cuối. |
| TC-07 | Hủy/lỗi gia hạn: giữ license và dữ liệu cũ | PASS | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` |  |
| TC-08 | Update/repair thông thường: giữ ID/license | PARTIAL | `installer/test-setup.ps1`, `.github/workflows/build-setup.yml`, `tools/e2e-license-company.cjs` | KCS: test-setup.ps1 kiểm DB identity nhưng không assert giấy phép; ca nâng cấp tự SKIP nếu thiếu bản trước (hạ từ PASS sau KCS độc lập) |
| TC-09 | IPC/native gọi thẳng bằng entry/view: default deny và audit | PARTIAL | `tools/e2e-roles.cjs`, `tests/hakdb-server.test.cjs`, `tools/e2e-native-login.cjs`, `tools/e2e-native-flows.cjs`, `tools/e2e-native-enroll.cjs`, `tools/e2e-native-security.cjs`, `tools/e2e-native-license.cjs` | Ứng dụng: default deny + audit. HAKDocs: bắt buộc token, Origin, phiên và phạm vi công ty. V2.28.0 (PR #95), HAKDocs.exe thật trên Windows CI: phiên khởi động chỉ đọc khóa tối thiểu; phiên native kiểm vai trò (người chỉ xem/nhập liệu không ghi được hồ sơ tài khoản, người chỉ xem không ghi nghiệp vụ). Chưa có nhật ký kiểm toán cho các từ chối này nên giữ PARTIAL \| M2 (step-up reset/activate/deactivate, khóa kv quản trị), M3 (thu hồi quyền tại native khi lưu hồ sơ tài khoản), M5 (Host, nhật ký bảo mật native), M6 (cổng giấy phép /db/native/query\|tx) — accept-windows xanh trên a1fc1ec, 583df16, 14b560b. Còn thiếu: owner cho bảng OWNER_UNKNOWN (HAK_DATA_OWNERSHIP_MATRIX.md). |
| TC-10 | Disable/xóa/hạ quyền admin cuối: LAST_ADMIN_PROTECTED | PARTIAL | `tests/permissions.test.cjs`, `tests/auth-schema-roles.test.cjs`, `tools/e2e-roles.cjs` | KCS: mã LAST_ADMIN_PROTECTED chỉ kiểm ở hàm thuần; đường E2E bị chặn bởi thông báo khác trước đó (hạ từ PASS sau KCS độc lập) |
| TC-11 | Restore khác MST: từ chối, DB không đổi | PARTIAL | `tools/e2e-license-multi.cjs`, `tools/e2e-license-company.cjs` | Máy có giấy phép từ chối khôi phục thiếu MST đã cấp phép; chưa có databaseId/binding DB \| KCS: e2e-license-company mục 9 từ chối restore/gói khác MST và assert DB không đổi. |
| TC-12 | Restore khác product: từ chối, DB không đổi | PARTIAL | `tests/backup-integrity.test.cjs` | Gói sao lưu mang thẻ ứng dụng; chưa có test riêng cho khác product |
| TC-13 | Crash từng pha migration: resume/rollback nhất quán | PARTIAL | `tests/migrate.test.cjs`, `tests/restore-resume.test.cjs` | Di trú IDB→SQLite và khôi phục có resume; chưa crash tiến trình thật từng pha |
| TC-14 | Crash từng pha renewal: không mở trạng thái nửa commit | PASS | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` | Crash injection trên trình duyệt thật + unit từng pha |
| TC-15 | Migration lặp lại: không trùng hồ sơ/record | PASS | `tests/migrate.test.cjs` |  |
| TC-16 | Switch khi backup/OCR/import/sync: drain/hủy an toàn | PARTIAL | `tests/tasks.test.cjs`, `tools/e2e-switch-guard.cjs`, `tests/pending-writes.test.cjs` | Sổ tác vụ + drain trước khi đổi công ty / đăng xuất: chờ, quá hạn hỏi, Hủy không ngắt tác vụ, việc mới bị từ chối (TASK_BUSY). Chỉ theo dõi lời gọi công khai của các mô-đun đã liệt kê (backup, đồng bộ, lưu trữ, nhập, xuất); OCR / nhập cụ thể chưa đo từng loại |
| TC-17 | Form chưa lưu: Lưu/Bỏ/Hủy đúng lựa chọn khi đổi công ty | PARTIAL | `tests/tasks.test.cjs`, `tools/e2e-switch-guard.cjs` | KCS: E2E dùng modal giả, thao tác Lưu chỉ kiểm ở unit (hạ từ PASS sau KCS độc lập) |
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
| TC-32 | Single và chuyển account mode: step-up, không bypass | PARTIAL | `tools/e2e-login-modes.cjs`, `tools/e2e-roles.cjs` | Ở 8cdf219: step-up ứng dụng ràng buộc tài khoản, công ty, vai trò và bản ghi xác thực trước/sau khi chờ; xác thực Windows theo SID và bootstrap Install Admin vẫn mở. |
| TC-33 | Reset mật khẩu A bằng recovery B: từ chối, không đổi mode | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` | Khóa thử |
| TC-34 | Gói backup hỏng/traversal/schema mới: từ chối trước swap | PARTIAL | `tests/backup-integrity.test.cjs`, `tests/schema-security.test.cjs` | ZIP/JSON ứng dụng ghi và kiểm Manifest V2 (metadata, phạm vi, SHA-256 và kích thước từng phần), đọc lại bản tự động trước khi công bố. Snapshot SQLite native, xác thực nguồn và swap có journal chưa nghiệm thu. |
| TC-35 | DB cùng MST khác databaseId: xác nhận admin trước thay thế | DEFERRED | — | Ngoại lệ B1 đã được chủ dự án phê duyệt (2026-12-01): giữ một kho, lọc theo công ty (chưa có databaseId) |
| TC-36 | DB chưa rõ binding: recovery, không tự gán MST | DEFERRED | — | Ngoại lệ B1 đã được chủ dự án phê duyệt (2026-12-01): giữ một kho, lọc theo công ty |
| TC-37 | Move qua volume, crash giữa copy | N/A | — | Ứng dụng không có chức năng di chuyển thư mục dữ liệu (dữ liệu ở %LOCALAPPDATA%\HAK_XUATHANG) |
| TC-38 | Hai tiến trình truy cập cùng DB: chặn ghi đồng thời | PARTIAL | `tests/hakdb-server.test.cjs` | HAKDocs một thể hiện; chưa test hai tiến trình |
| TC-39 | Registry hoặc lockout lỗi: recovery/fail closed | PARTIAL | `tests/auth-lockout.test.cjs`, `tools/e2e-native-login.cjs` | Lockout hỏng: tạm khóa 15 phút (fail closed); không có registry (B1). Native: khóa 5 lần sai bền vững qua khởi động lại HAKDocs (Windows CI) |
| TC-40 | Sửa trường khóa bằng import/UI/IPC: từ chối hoặc sync, audit | PARTIAL | `tests/license-fields.test.cjs`, `tools/e2e-license-company.cjs` | UI và import; chưa có kiểm tra ở HAKDocs |
| TC-41 | License optional rỗng/required thiếu | PASS | `tests/license-mahs.test.cjs`, `tools/e2e-license-company.cjs` |  |
| TC-42 | Downgrade schema không hỗ trợ: chặn ghi, hướng dẫn recovery | PARTIAL | `tests/hakdb-engine.test.cjs` | Bản tham chiếu Node từ chối cơ sở dữ liệu schema mới hơn kèm hướng dẫn; HakDb.cs cùng hợp đồng nhưng chưa có test C# riêng |
| TC-43 | Worker timeout khi switch: không ép thoát | PASS | `tests/tasks.test.cjs`, `tools/e2e-switch-guard.cjs` | Quá hạn: hỏi Đợi tiếp / Hủy; Hủy giữ nguyên tác vụ, không ép thoát, không báo thành công |
| TC-44 | Quản trị bản cài không có admin hồ sơ: không truy cập nghiệp vụ | PARTIAL | `tools/e2e-roles.cjs` | Mật khẩu bản cài chỉ dùng cho thêm giấy phép; không mở dữ liệu |
| TC-45 | Khác MST đối tác trên phiếu cân: nhập hợp lệ | PARTIAL | `tools/e2e-flow.cjs` | App không áp MST chủ lên dữ liệu đối tác; chưa có test riêng |
| TC-46 | Backup auth/clock/license không ghi đè trạng thái bảo mật | PARTIAL | `tests/auth-lockout.test.cjs`, `tools/e2e-login-modes.cjs`, `tests/license-clock.test.cjs` | KCS: phần giấy phép/đồng hồ/khóa đăng nhập chỉ kiểm bằng regex trên mã nguồn backup.js, chưa có test hành vi (hạ từ PASS sau KCS độc lập) |
| TC-47 | License hết hạn giữa phiên: dừng ghi mới, đóng giao dịch an toàn | PARTIAL | `tests/license-gate.test.cjs`, `tools/e2e-license-expiry.cjs` | Ở 8cdf219: cảnh báo theo mốc, chặn ghi mới và kiểm tra lại hạn trước khi restore. Nghiệm thu quyền tại các endpoint native còn mở. \| KCS: bổ sung e2e hết hạn giữa phiên; native: e2e-native-license (M6) ghi bị chặn, đọc vẫn được. |
| TC-48 | Fault injection registry commit, audit fail | PARTIAL | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` | Fault injection giấy phép; chưa có registry; chưa test audit lỗi |
| TC-49 | Quên mật khẩu admin hồ sơ, recovery CapPhep hợp lệ | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` | Khóa thử, cờ capability tắt mặc định |
| TC-50 | Quên mật khẩu quản trị bản cài | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` | Khóa thử |
| TC-51 | Recovery sai product/install/request/tài khoản/phạm vi | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| TC-52 | Recovery hết hạn, giả mạo, phát lại | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| TC-53 | Hủy hoặc crash khi đặt mật khẩu mới | PARTIAL | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` | Hủy/lỗi trước commit giữ nguyên; commit là một lần ghi CAS; chưa crash tiến trình thật |
| TC-54 | Reset khi lockout hoặc license hết hạn | PASS | `tools/e2e-recovery.cjs` | Khôi phục được, giấy phép vẫn hết hạn và vẫn chặn ghi |
| TC-55 | Reset thành công: phiên cũ và tài khoản khác | PARTIAL | `tools/e2e-recovery.cjs`, `tools/e2e-roles.cjs` | KCS: e2e-recovery chỉ có 1 người dùng, chưa assert thu hồi phiên/stamp khi khôi phục (hạ từ PASS sau KCS độc lập) |
| TC-56 | E2E app và CapPhep chính thức | PARTIAL | `tools/e2e-recovery-html.cjs` | KCS: test dùng khóa tự sinh, chưa chạy bản QA chính thức (e2e-recovery-rc2) trong CI (hạ từ PASS sau KCS độc lập) |
| TC-57 | Đọc DB lỗi/schema lạ/MST sai trước Store/migrator | PARTIAL | `tests/migrate.test.cjs` | Dữ liệu nguồn hỏng dừng trước khi ghi; chưa có binding MST |
| TC-58 | Crash đăng ký mới từng pha registry/license/settings | PARTIAL | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` | Pha giấy phép + cấu hình công ty; không có registry |
| TC-59 | Migration license legacy: đích tồn tại, lỗi giữa copy và commit | PARTIAL | `tools/e2e-license-multi.cjs`, `tests/license-journal.test.cjs` | Di trú active→licenses trong bộ nhớ; chưa qua journal riêng |
| TC-60 | Hai submit đồng thời; đổi màn hoặc hủy giữa xác minh | PARTIAL | `tests/license-journal.test.cjs` | Hai giao dịch đồng thời: một chạy (TASK_BUSY); chưa test hủy giữa xác minh bằng UI |
| TC-61 | IPC từ màn sai, iframe, session cũ, đang drain | PARTIAL | `tools/e2e-roles.cjs`, `tests/hakdb-server.test.cjs` | Phiên cũ mất quyền khi vai trò đổi; HAKDocs yêu cầu phiên; chưa test iframe / drain |
| TC-62 | Backup thành công/lỗi/hàng đợi nhiều tác vụ | PARTIAL | `tests/pending-writes.test.cjs` | Chưa có hàng đợi tác vụ riêng |
| TC-63 | Crash trong migration account và lockout | PARTIAL | `tests/auth-premode.test.cjs`, `tests/auth-lockout.test.cjs` | Không copy credential sang hồ sơ khác; lockout hỏng không tự reset |
| TC-64 | Installer chạy đồng thời với app hoặc journal chưa commit | PARTIAL | `installer/stop-hakdocs.ps1` | Bộ cài dừng HAKDocs trước khi cài; chưa test đồng thời |
| TC-65 | A→B→C→A qua tiến trình mới, vai trò khác nhau | DEFERRED | — | Ngoại lệ B1 đã được chủ dự án phê duyệt (2026-12-01): giữ một kho, lọc theo công ty (một tiến trình) |
| TC-66 | Nâng cấp bộ cài thực từ bản production liền trước | PARTIAL | `installer/test-setup.ps1`, `.github/workflows/build-setup.yml` | Windows QA run 46874190162 tại 8cdf219 đạt nâng cấp từ bộ cài production v2.27.1 đã xác minh checksum, giữ dữ liệu và tệp người dùng. Bản QA cùng số phiên bản; chưa kiểm license production. |
| TC-67 | Gia hạn/reattach: admin bản cài nhưng thiếu admin hồ sơ | PARTIAL | `tools/e2e-roles.cjs` | company.add yêu cầu vai trò Quản trị + mật khẩu bản cài; chưa có reattach |
| TC-68 | Journal hỏng/quá giới hạn/ngoài allowlist: fail closed | PASS | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` | Journal hỏng/quá 1 MB/sai phiên bản: chặn mở, giữ bằng chứng |
| TC-69 | CI bị hủy, test timeout, thiếu artifact hoặc SHA khác | PARTIAL | `.github/workflows/quality.yml` | Chỉ gộp khi CI xanh đúng SHA (đã áp dụng ở các PR #75–#81); chưa có kiểm tra tự động bắt buộc |
| TC-70 | Build QA và production: khóa ghim, không bypass | PARTIAL | `tests/scan-release.test.cjs`, `tools/scan-release.cjs`, `.github/workflows/build-setup.yml` | KCS: chưa có test so khóa công khai ghim; regex cờ HAKR1 neo đầu dòng nên bỏ sót biến thể (hạ từ PASS sau KCS độc lập) |
| TC-71 | Snapshot cũ / xóa clock: không tự coi lần đầu | PARTIAL | `tests/license-clock.test.cjs` | Mốc không hạ; mất mốc vẫn được coi như lần đầu (giới hạn offline) |
| TC-72 | Nghiệp vụ đặc thù và import/export trước/sau nâng cấp | PARTIAL | `tools/e2e-versions.cjs`, `tools/e2e-export-parity.cjs`, `tools/accept.cjs` | Hồi quy đạt; chưa so sánh số liệu bằng dữ liệu thật trước/sau nâng cấp bộ cài |

## LC-01–LC-48 (cấp phép; phía app và phần công cụ HTML có trong repo)

| Mã | Kiểm thử | Trạng thái | Bằng chứng | Ghi chú |
|---|---|---|---|---|
| LC-01 | V4 golden: HAK4/HAKA4/.haksetup tương thích verifier cũ | PARTIAL | `tests/auth-license.test.cjs`, `tools/e2e-license-html.cjs` | KCS: chưa có fixture vàng V4 độc lập; test V4 là issuer-sim cùng repo (hạ từ PASS sau KCS độc lập) |
| LC-02 | Sai chữ ký, encoding, key, nonce, size: từ chối | PASS | `tests/auth-license.test.cjs` |  |
| LC-03 | Sai product/machine/request: không kích hoạt | PARTIAL | `tests/auth-license.test.cjs` | KCS: auth-license.test.cjs chưa có ca Product sai ở grant/request (chỉ có ở lớp native) (hạ từ PASS sau KCS độc lập) |
| LC-04 | Product ngoài danh mục: không ký | PARTIAL | `tools/e2e-recovery-html.cjs` | Công cụ chỉ nhận com.hakgroup.*; chưa có danh mục sản phẩm bật/tắt |
| LC-05 | MST 10/13 số, giữ zero đầu, canonical | PASS | `tools/e2e-license-html.cjs` |  |
| LC-06 | Migration v1 trùng MST khác tên | PASS | `tools/e2e-issuer.cjs` | Di trú v1 giữ bản gốc, gộp cùng MST khi dữ liệu ngoài tên nhất quán và chuẩn hóa mã chi nhánh. |
| LC-07 | MST sai/thiếu hoặc xung đột: cách ly, xử lý thủ công | PASS | `tools/e2e-issuer.cjs` | Hồ sơ sai MST hoặc xung đột được cách ly và không có trong danh sách cấp phép. |
| LC-08 | Đổi tên cùng MST giữ lịch sử | PASS | `tools/e2e-issuer.cjs` | Đổi tên cùng MST giữ lịch sử tên trước. |
| LC-09 | Import lại không nhân bản; hỏng/oversize không ghi đè | PASS | `tools/e2e-issuer.cjs` | Nhập lại không nhân bản. Tệp hỏng hoặc quá lớn không ghi đè dữ liệu. |
| LC-10 | Báo cáo ngày thiếu trường bắt buộc: từ chối | IMPLEMENTED | `tools/HAK-CapPhep-MoiApp.html` | Mã có sẵn (validateCompanyProfile); chưa có test trong repo này |
| LC-11 | Xuất hàng thiếu MaHS hoặc sai định dạng: từ chối | PASS | `tools/e2e-license-html.cjs` |  |
| LC-12 | Google Sheets URL sai origin/path/gid: từ chối | IMPLEMENTED | `tools/HAK-CapPhep-MoiApp.html` | Mã có sẵn; chưa có test |
| LC-13 | Đúng hạn Việt Nam; ngày sai/quá khứ bị chặn | IMPLEMENTED | `tools/HAK-CapPhep-MoiApp.html` | +07:00; chưa có test |
| LC-14 | Gia hạn cùng MST giữ dữ liệu; khác MST bị chặn | PASS | `tools/e2e-license-company.cjs` | Phía app |
| LC-15 | Hủy/lỗi update giữ license cũ | PASS | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` | Phía app |
| LC-16 | Upgrade thông thường theo policy giữ license | PARTIAL | `tools/e2e-license-company.cjs` | KCS: chưa có nâng cấp thật giữ giấy phép; mới chứng minh mở lại cùng seed (hạ từ PASS sau KCS độc lập) |
| LC-17 | Cấp lại từng hồ sơ; lỗi một không chặn hồ sơ khác | PASS | `tools/e2e-license-multi.cjs` | Phía app Đã kiểm lại e2e-license-multi sau sửa 4b9c069. CI run 46877429430 và 46879249791 đạt; chờ xác nhận đúng SHA cuối. |
| LC-18 | Reset admin công ty thành công, không đổi license | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-19 | Reset admin bản cài không mở dữ liệu công ty | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-20 | Reset sai scope/MST/account/product/binding/request: từ chối | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-21 | Recovery hết hạn, giả mạo, phát lại: từ chối | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-22 | Crash/hủy reset: trạng thái nhất quán | PARTIAL | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` | Chưa crash tiến trình thật |
| LC-23 | Reset khi lockout/hết hạn: không bypass license | PASS | `tools/e2e-recovery.cjs` |  |
| LC-24 | Reset thu hồi session đích, giữ tài khoản khác | PARTIAL | `tools/e2e-recovery.cjs`, `tools/e2e-roles.cjs` | KCS: chưa assert thu hồi phiên đích khi khôi phục (e2e-recovery chỉ 1 người dùng) (hạ từ PASS sau KCS độc lập) |
| LC-25 | Tự khóa, khóa tay, reload: cần xác thực lại | PASS | `tools/e2e-issuer.cjs` | Kiểm khóa tay, tải lại và xóa mã sau khi hết thời gian không hoạt động. |
| LC-26 | Re-auth cho reset/export vault/đổi password/batch | PARTIAL | `tools/e2e-issuer.cjs`, `tools/e2e-recovery-html.cjs` | Đã xác thực lại khi cấp khôi phục, tải bản sao khóa và đổi mật khẩu. Cấp hàng loạt chưa thuộc luồng hiện hành. |
| LC-27 | Đổi mật khẩu vault giữ fingerprint | PASS | `tools/e2e-issuer.cjs` | Bản sao sau đổi mật khẩu giữ khóa công khai. Mật khẩu cũ bị từ chối. |
| LC-28 | Restore .hakkey cũ hợp lệ; sai pass/key/file lỗi bị chặn | PASS | `tools/e2e-issuer.cjs` | Khôi phục bản sao hợp lệ, từ chối mật khẩu sai và tệp hỏng. |
| LC-29 | Không sinh key mới âm thầm khi mất browser storage | PASS | `tools/e2e-issuer.cjs` | Trình duyệt mới yêu cầu thao tác tạo khóa hoặc nạp bản sao rõ ràng. |
| LC-30 | Sổ phát hành có journal; lỗi ghi sổ không báo thành công | PARTIAL | `tools/e2e-issuer.cjs`, `tools/e2e-recovery-html.cjs` | Lỗi ghi sổ khôi phục ngăn công bố phản hồi. Chưa có sổ kích hoạt hoặc gia hạn. |
| LC-31 | Nhiều tab/thao tác ký đồng thời không ghi đè lịch sử | PASS | `tools/e2e-issuer.cjs` | Kiểm hai thao tác cùng tab và xung đột khóa ký giữa các tab Chromium. Nhật ký khôi phục chỉ được ghi một lần. |
| LC-32 | Backup/restore danh mục không đổi key | NOT_STARTED | — | Chưa có gói sao lưu danh mục mã hóa |
| LC-33 | Log/export không lộ private material; CSV an toàn | PARTIAL | `tools/e2e-recovery-html.cjs` | Sổ khôi phục không lưu mã / mật khẩu; chưa có export CSV |
| LC-34 | UI không thực thi nội dung nhập, không tải script mạng | IMPLEMENTED | `tools/HAK-CapPhep-MoiApp.html` | Một tệp HTML offline; chưa có test |
| LC-35 | Hết hạn một công ty không ảnh hưởng công ty khác | PASS | `tools/e2e-license-multi.cjs`, `tools/e2e-license-expiry.cjs` | Đã kiểm lại e2e-license-multi sau sửa 4b9c069. CI run 46877429430 và 46879249791 đạt; chờ xác nhận đúng SHA cuối. |
| LC-36 | Clock rollback/restore không hạ mốc đã xác minh | PARTIAL | `tests/license-clock.test.cjs` | Phía app |
| LC-37 | Thu hồi offline hiển thị đúng giới hạn | DEFERRED | — | P2, chưa được phê duyệt |
| LC-38 | Revision/key rotation được verifier thực thi | DEFERRED | — | P2, chưa được phê duyệt; HAKR1 có kid để chuẩn bị |
| LC-39 | E2E CapPhep ↔ app bằng test key; reset và kích hoạt tách biệt | PASS | `tools/e2e-recovery-html.cjs`, `tools/e2e-license-html.cjs` | Kích hoạt (HAKA4) và khôi phục (HAKRA1) riêng biệt |
| LC-40 | Chrome/Edge Web Crypto, reload/mất storage/bản cài Windows | PARTIAL | `tools/e2e-license-html.cjs` | Chạy trên Chromium; chưa Edge/Chrome thật |
| LC-41 | Máy cũ offline sau chuyển thiết bị: không tuyên bố vô hiệu tức thì | NOT_STARTED | — | Chưa có TRANSFER_DEVICE |
| LC-42 | Không có chức năng chưa hỗ trợ được báo PASS giả | PARTIAL | `tests/conformance-matrix.test.cjs` | KCS: dòng tự tham chiếu, test chỉ kiểm tệp bằng chứng tồn tại (hạ từ PASS sau KCS độc lập) |
| LC-43 | HAKA4 kích hoạt đưa vào recovery: từ chối | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-44 | Recovery bản cài dùng phản hồi công ty và ngược lại: từ chối | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-45 | Hai recovery cùng lúc, phản hồi cũ, crash sau consume | PASS | `tools/e2e-recovery.cjs`, `tests/recovery-parity.test.cjs` |  |
| LC-46 | Renewal thất bại ở từng pha: giữ license cũ, DB và pending nhất quán | PASS | `tests/license-journal.test.cjs`, `tools/e2e-license-crash.cjs` |  |
| LC-47 | Issuer và verifier khác phiên bản: golden V4 đạt; capability không hỗ trợ bị chặn | PARTIAL | `tests/hakr1-ref.test.cjs`, `tools/e2e-license-html.cjs` | KCS: chưa có fixture vàng V4; phần app từ chối HAKR1 đã có test (hạ từ PASS sau KCS độc lập) |
| LC-48 | Thiếu/khôi phục clock: fail closed | PARTIAL | `tests/license-clock.test.cjs`, `tests/recovery-parity.test.cjs` | Recovery từ chối khi đồng hồ bất thường; mất mốc vẫn như lần đầu |

## XH-01–XH-15 (nghiệp vụ Xuất hàng)

| Mã | Kiểm thử | Trạng thái | Bằng chứng | Ghi chú |
|---|---|---|---|---|
| XH-01 | Nhập lại phiếu cân Excel, khác sheet/header/đơn vị và mã trùng — Kết quả mong đợi: Không nhân đôi; cảnh báo xung đột; giữ dữ liệu gốc và số 0 đầu | PARTIAL | `tools/e2e-excel-template.cjs` | Đã kiểm trên Chromium với IndexedDB và SQLite tham chiếu: tiêu đề biến đổi, kg/tấn, phiếu trùng, mã 0101/101/0007 và byte tệp gốc. Còn ma trận xung đột khi nhập lại đủ phạm vi. |
| XH-02 | Quy đổi kg/MT/BDMT, trống/0/âm, làm tròn — Kết quả mong đợi: Khớp công thức hiện hành và tổng kiểm soát; không tự đổi đơn vị | PARTIAL | `tools/e2e-nonpositive.cjs` | Đã kiểm tra phiếu không dương và tổng thực giao. Còn đối chiếu đủ kết hợp MT/BDMT và làm tròn trong bộ fixture nghiệm thu. |
| XH-03 | Hợp đồng cha–con, phụ lục, chứng thư; sửa một chi tiết — Kết quả mong đợi: Chỉ thay đúng chi tiết; liên kết/revision và lượng hiện hành đúng | PARTIAL | `tools/e2e-contract-status.cjs`, `tests/contract-model.test.cjs` | Đã kiểm trạng thái và mô hình cha–con. Còn đối chiếu thay đúng một chi tiết, phụ lục và chứng thư trong bộ fixture nghiệm thu. |
| XH-04 | Nhập trùng tờ khai/giấy nộp tiền, khai bổ sung/hoàn thuế — Kết quả mong đợi: Không cộng đôi khoản đã nộp; giữ nghi trùng và cảnh báo theo policy | PARTIAL | `tools/e2e-customs.cjs` | Đã kiểm thử luồng tờ khai, nộp và hoàn thuế. Cần bằng chứng đầy đủ các trường hợp nghi trùng và khai bổ sung trên cùng fixture nghiệm thu. |
| XH-05 | Báo cáo lọc kỳ/công ty/kho/hình thức — Kết quả mong đợi: Tổng khớp chi tiết, phân bổ và số thuế; không lẫn scope | PARTIAL | `tools/e2e-reports.cjs`, `tools/e2e-contract-status-scope.cjs` | Đã kiểm tổng cân/thực giao và phạm vi công ty. Còn đối chiếu đầy đủ tổ hợp kỳ, kho, hình thức và chi tiết thuế. |
| XH-06 | Word/Excel/PDF trên cùng fixture — Kết quả mong đợi: Đọc lại số liệu, đơn vị, pháp nhân, cột và mẫu; đối chiếu cả bố cục | PARTIAL | `tools/accept.cjs`, `tools/e2e-export-parity.cjs`, `tools/e2e-native-bkls.cjs` | Nghiệm thu local đọc lại Word, Excel, PDF và kiểm tra bố cục. Thêm trên HAKDocs.exe thật (CI Windows, phiên native, hai công ty): BKLS Word/PDF bằng mẫu hiện hành và mẫu tải lên — đọc lại khối lượng 60,00/22,00 tấn, số xe, phiếu 0 bị loại, tên và MST công ty, số trang PDF; tài khoản không có templates.manage không tải/xóa được mẫu; hak không lẫn dh. Còn đối chiếu đầy đủ đơn vị và mẫu của các loại chứng từ khác trên cùng bộ fixture (PARTIAL). Ngoài BKLS, accept:release trên Windows CI đọc lại biên bản tàu Word/Excel/PDF (4 phiếu, 82,00 tấn, xe trả về, không lẫn tàu B), báo cáo mẫu 3 và mẫu 4, PDF 4 trang tiêu đề bảng lặp ở mọi trang, 140 dòng không thiếu/lặp (xem docs/DOI_CHIEU_BANG_CHUNG_P0-3.md). Còn đối chiếu đơn vị MT/BDMT đầy đủ và các mẫu chứng từ khác. |
| XH-07 | Chốt năm/kỳ, đổi danh mục/license, nhập bổ sung — Kết quả mong đợi: Không sửa ngầm chứng từ lịch sử; mở lại chỉ đúng quyền | PARTIAL | `tools/e2e-archive-ops.cjs` | Đã kiểm thao tác lưu trữ và mở hồ sơ. Còn đối chiếu quyền mở lại và snapshot khi đổi đồng thời danh mục/giấy phép. |
| XH-08 | Đồng bộ Google Sheets nhiều công ty và gián đoạn — Kết quả mong đợi: Không gửi sai sheet/scope; không log token; retry không nhân đôi | PARTIAL | `tools/e2e-gsync-parity.cjs`, `tests/gsync-interrupt.test.cjs` | Đã kiểm retry, phạm vi và ngữ cảnh đổi giữa chừng với Google giả lập. Còn nghiệm thu môi trường tích hợp thực. |
| XH-09 | Mẫu nhập Excel A/B, thay sheet/header, mapping/default — Kết quả mong đợi: Đúng context; file mẫu không tự sao chép ngoài yêu cầu | PARTIAL | `tools/e2e-excel-template.cjs` | Đã kiểm với hai file A/B trên IndexedDB và SQLite tham chiếu: mẫu mặc định, mapping, sheet/header và chuyển công ty không tự sao chép mẫu hoặc đợt. Kho dùng chung; phân quyền mẫu ở tầng native còn mở. |
| XH-10 | Lưu trữ qua năm, đính kèm, hợp đồng/tờ khai — Kết quả mong đợi: Đọc lại đủ, không orphan, không mất liên kết | PARTIAL | `tools/e2e-archive-ops.cjs`, `tools/e2e-roundtrip.cjs` | Đã kiểm lưu trữ, khôi phục lặp và liên kết nghiệp vụ trên IndexedDB và SQLite tham chiếu. Còn đối chiếu đầy đủ liên kết qua năm trên bản cài chính thức. |
| XH-11 | Merge bản cũ/mới cùng ID, trùng khác ID — Kết quả mong đợi: Giữ revision mới, idempotent, không ghi đè/sai tổng | PARTIAL | `tools/e2e-roundtrip.cjs`, `tests/backup-merge.test.cjs` | Đã kiểm nhập lặp và hợp nhất theo revision. Còn đối chiếu dữ liệu và tổng cho các trường hợp trùng khác ID trên fixture nghiệm thu. |
| XH-12 | Crash khi import/backup/restore/chốt năm — Kết quả mong đợi: Rollback/resume đúng, không mất hoặc nhân đôi giao dịch | PARTIAL | `tests/restore-resume.test.cjs`, `tests/backup-rotate-newest.test.cjs` | Đã có kiểm thử gián đoạn khi nhập bản sao và bảo toàn backup không xác minh được. Còn kiểm crash cutover native, khóa liên tiến trình và chốt năm. |
| XH-13 | So sánh production v2.27.1 với candidate sau cài đè — Kết quả mong đợi: Đối chiếu counts, tổng nghiệp vụ, attachment, mẫu, auth, cấu hình | PARTIAL | `installer/test-setup.ps1` | Windows QA run 46878393403 tại 909a908 đã nâng cấp từ v2.27.1 đã kiểm SHA-256. Còn đối chiếu dữ liệu nghiệp vụ, tài khoản và giấy phép production trên candidate cuối. Cập nhật de02b19: nâng cấp từ v2.27.1 trên FIXTURE đạt (Run 47767988417, Job 146457517132). Fixture không thay thế bản production đã kích hoạt — đối chiếu production vẫn NOT_RUN. |
| XH-14 | Cài đè production có giấy phép hợp lệ — Kết quả mong đợi: Giữ binding, license, clock và tài khoản; không yêu cầu cấp lại sai policy | NOT_RUN | — | Tiêu chí từ HAK_XUATHANG_APP_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| XH-15 | Đối chiếu bộ cài chính thức và SHA đã nghiệm thu — Kết quả mong đợi: BUILD_INFO/version/hash khớp; QA không phát hành; quyền riêng | PARTIAL | `.github/workflows/verify-build-artifact.yml` | Verify run 47769359522 (success) đối chiếu SHA-256 EXE với SHA256SUMS và BUILD_INFO (commit 7c66954, version 2.27.1 theo thiết kế) cho artifact Run 47767931286. Chưa có đối chiếu với bộ cài chính thức đã ký/phát hành và chưa có xác nhận QA riêng (không phát hành) — vì vậy chỉ PARTIAL. |

## RC-01–RC-60 (nghiệm thu recovery draft)

| Mã | Kiểm thử | Trạng thái | Bằng chứng | Ghi chú |
|---|---|---|---|---|
| RC-01 | Request hợp lệ — Kết quả mong đợi: Parse thành công | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-02 | Response hợp lệ — Kết quả mong đợi: Xác minh thành công | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-03 | Sai chữ ký — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs hakr1-ref.test.cjs:54, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-04 | Sai khóa ghim — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs hakr1-ref.test.cjs:54, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-05 | Sai signature domain — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs hakr1-ref.test.cjs:54, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-06 | Sửa purpose — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :75, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-07 | Sửa scope — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :75, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-08 | Sửa request ID — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :75, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-09 | Encoding không hợp lệ — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :199, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-10 | Payload vượt giới hạn — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :199, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-11 | Sai Product ID — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :96, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-12 | Sai Machine binding — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :96, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-13 | Sai Installation ID — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :96, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-14 | Sai Company ID — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :96, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-15 | Sai MST — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :96, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-16 | Sai Account ID — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :96, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-17 | COMPANY_ADMIN dùng cho INSTALL_ADMIN — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :96, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-18 | INSTALL_ADMIN dùng cho COMPANY_ADMIN — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :96, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-19 | Response app A dùng cho app B — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :96, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-20 | HAKA4 thông thường dùng để reset — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :84, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-21 | Request hết hạn — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :155, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-22 | Response hết hạn — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :155, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-23 | Response phát lại — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :184, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-24 | Request cũ sau khi tạo request mới — Kết quả mong đợi: Từ chối | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :132 (+e2e-recovery.cjs:235-240), CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-25 | Hai lần submit đồng thời — Kết quả mong đợi: Chỉ một giao dịch hợp lệ | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-26 | Lùi đồng hồ — Kết quả mong đợi: Xử lý theo clock policy | PARTIAL | `tests/hakr1-ref.test.cjs` | KCS độc lập: có test chạy được (hakr1-ref.test.cjs :155, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-27 | Mất file clock — Kết quả mong đợi: Không bypass | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-28 | Khởi động lại trong phiên recovery — Kết quả mong đợi: Không tự gia hạn | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-29 | Hủy recovery — Kết quả mong đợi: Không cấp quyền | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-30 | Response cho tài khoản đã xóa — Kết quả mong đợi: Từ chối | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-31 | Reset admin hợp lệ — Kết quả mong đợi: Mật khẩu mới hoạt động | PARTIAL | `tools/e2e-recovery.cjs` | KCS độc lập: có test chạy được (e2e-recovery.cjs :196-209, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-32 | Mật khẩu cũ sau reset — Kết quả mong đợi: Không còn hoạt động | PARTIAL | `tools/e2e-recovery.cjs` | KCS độc lập: có test chạy được (e2e-recovery.cjs :196-209, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-33 | Mật khẩu mới không hợp lệ — Kết quả mong đợi: Không commit | PARTIAL | `tools/e2e-recovery.cjs` | KCS độc lập: có test chạy được (e2e-recovery.cjs :170-174, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-34 | Xác nhận mật khẩu không khớp — Kết quả mong đợi: Không commit | PARTIAL | `tools/e2e-recovery.cjs` | KCS độc lập: có test chạy được (e2e-recovery.cjs :170-174, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-35 | Crash trước commit — Kết quả mong đợi: Credential cũ được bảo toàn | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-36 | Crash sau commit — Kết quả mong đợi: Không replay; credential mới giữ nguyên | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-37 | Lỗi ghi journal — Kết quả mong đợi: Không mutation không kiểm soát | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-38 | Hết dung lượng — Kết quả mong đợi: Rollback an toàn | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-39 | Journal hỏng — Kết quả mong đợi: Fail closed | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-40 | Reset tài khoản A — Kết quả mong đợi: Tài khoản B không đổi | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-41 | Verify thành công nhưng chưa đổi mật khẩu — Kết quả mong đợi: Không vào nghiệp vụ | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-42 | Gọi IPC trực tiếp — Kết quả mong đợi: Trusted authorization | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-43 | Renderer tự khai admin — Kết quả mong đợi: Từ chối | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-44 | Reset khi license hết hạn — Kết quả mong đợi: Không gia hạn hoặc bypass | PARTIAL | `tools/e2e-recovery.cjs` | KCS độc lập: có test chạy được (e2e-recovery.cjs :258-296, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-45 | Reset khi lockout — Kết quả mong đợi: Chỉ xóa lockout đích sau commit | PARTIAL | `tools/e2e-recovery.cjs` | KCS độc lập: có test chạy được (e2e-recovery.cjs :258-296, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-46 | Reset thành công — Kết quả mong đợi: Thu hồi phiên cũ của tài khoản đích | PARTIAL | `tools/e2e-recovery.cjs` | KCS độc lập: có test chạy được (e2e-recovery.cjs :196-209, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-47 | Reset Install Admin — Kết quả mong đợi: Không mở nghiệp vụ công ty | PARTIAL | `tools/e2e-recovery.cjs` | KCS độc lập: có test chạy được (e2e-recovery.cjs :244-250, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-48 | Reset không đổi account mode — Kết quả mong đợi: Mode được bảo toàn | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-49 | So sánh license trước/sau — Kết quả mong đợi: Không thay đổi | PARTIAL | `tools/e2e-recovery.cjs` | KCS độc lập: có test chạy được (e2e-recovery.cjs :202, CI xanh trên 14b560b) nhưng khóa/bản QA là mô phỏng, HAKR1 production TẮT, đặc tả Recovery chưa duyệt — chưa thể PASS. |
| RC-50 | So sánh dữ liệu nghiệp vụ trước/sau — Kết quả mong đợi: Không sai lệch | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-51 | Product chưa đăng ký — Kết quả mong đợi: Từ chối ký | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-52 | Chưa xác minh quyền yêu cầu — Kết quả mong đợi: Không phát hành | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-53 | Vault chưa xác thực lại — Kết quả mong đợi: Không phát hành | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-54 | Lỗi ghi sổ phát hành — Kết quả mong đợi: Không báo thành công | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-55 | Golden fixture HAK V4 — Kết quả mong đợi: Vẫn tương thích | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-56 | Issuer mới, verifier chưa hỗ trợ — Kết quả mong đợi: Capability bị chặn | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-57 | E2E License Center ↔ app — Kết quả mong đợi: Đạt bằng khóa test | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-58 | Production artifact — Kết quả mong đợi: Không bypass hoặc khóa test | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-59 | Nâng cấp từ bản production trước — Kết quả mong đợi: Credential/license/dữ liệu giữ nguyên | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
| RC-60 | Kiểm thử hoàn chỉnh trên từng app — Kết quả mong đợi: Bằng chứng đúng SHA | NOT_RUN | — | Tiêu chí từ HAK_RECOVERY_ACCEPTANCE_CHECKLIST.md tại e595820. Chưa có bằng chứng đủ phạm vi trên candidate. |
