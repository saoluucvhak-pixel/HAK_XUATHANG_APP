# DATABASE_MIGRATION — HAK_XUATHANG_APP

Tài liệu chỉ mục theo chuẩn V3.3 mục 17. Nội dung chi tiết nằm ở các tài liệu đã có (không nhân bản): `docs/SQLITE_KIEN_TRUC.md`, `docs/NGHIEM_THU_SQLITE.md`, `docs/PARENT_CHILD_SCHEMA_V3.md`, `docs/HUONG_DAN_SQLITE.md`.

## Nguồn dữ liệu và đường chuyển
| Nguồn | Đích | Cơ chế | Kiểm chứng |
|---|---|---|---|
| IndexedDB + localStorage (bản trình duyệt / cũ) | SQLite do HAKDocs giữ (`%LOCALAPPDATA%\HAK_XUATHANG\data\hak.db`) | `app/js/migrate.js` + `migrate-ui.js`: đối chiếu số lượng / băm từng kho, chỉ đặt SQLite làm nguồn chính sau khi đạt; không xóa nguồn cũ | `tools/e2e-migrate.cjs`, `tests/migrate.test.cjs` |
| Schema SQLite v1 | các bước sau | `installer/native/db/schema.v1.sql`, hợp đồng `tools/hakdb/engine.cjs` ↔ `HakDb.cs` | `tests/hakdb-*.test.cjs` |
| Đăng nhập một tài khoản (≤ v2.26) | nhiều tài khoản + vai trò | `hak.auth.v1` v2: tài khoản cũ không có `role` = Quản trị; về chế độ một người giữ tài khoản ở `archivedUsers` | `tests/auth-schema-roles.test.cjs`, `tools/e2e-roles.cjs` |
| Giấy phép một công ty (`active`) | nhiều giấy phép (`licenses`) | `license.js state()` di trú trong bộ nhớ, ghi lại ở lần lưu kế tiếp | `tools/e2e-license-multi.cjs` |

## Giao dịch có journal (giấy phép)
Nạp / gia hạn / thêm công ty: journal nằm trong `hak.license.v1` (cùng khóa với danh sách giấy phép), ảnh chụp danh sách công ty trước khi đổi. Commit giấy phép và xóa journal là MỘT lần ghi. Lỗi / crash trước commit → khôi phục ảnh chụp khi chạy tiếp hoặc khi mở lại app; journal hỏng → chặn mở (`RECOVERY_REQUIRED`), giữ nguyên dữ liệu. Chi tiết: `HAK_CONFORMANCE_REPORT.md` mục 8; test `tests/license-journal.test.cjs`.

## Rollback và giới hạn
- Di trú IndexedDB → SQLite: nguồn cũ được giữ; quay lại bằng bản sao lưu toàn bộ (`HAK.Backup`). Không tự hạ schema; schema mới hơn app thì chặn ghi.
- Khôi phục sao lưu: chỉ chấp nhận khóa trong danh sách trắng, từ chối khác công ty (máy có giấy phép), bản chụp trước khi khôi phục cho phép hoàn tác (`undoRestore`). Trạng thái của MÁY (giấy phép, khóa đăng nhập) không nằm trong sao lưu và không bị khôi phục ghi đè.
- Chưa có: `databaseId` / binding MST trong DB, registry hồ sơ, tombstone (kiến trúc một kho, quyết định B1); crash injection ở mức tiến trình thật và trên Windows; journal cho toàn bộ DB.
