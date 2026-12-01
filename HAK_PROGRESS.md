# HAK_PROGRESS — HAK_XUATHANG_APP

**Mục tiêu:** nâng cấp theo HAK Group V3.3 / License V1.1 / Development V1.0. **Trạng thái: PARTIAL (checkpoint 1, 2026-11-30).**

- Repo `saoluucvhak-pixel/hak_xuathang_app` · base `main` @ `3c58a63a3b62ca9e8eaac6239e424ffc4bbc9a7f` (v2.27.1) · nhánh `claude/epic-volta-sw0cz3` (head = commit chứa tệp này; `git log -1`). PR: chưa tạo.
- Quyền: commit/push lên nhánh trên (theo cấu hình phiên). KHÔNG: PR, merge, release, tag, ký, production. Không suy diễn thêm.
- Working tree khi bắt đầu: sạch (chỉ `.claude-flow/` không theo dõi, không động tới).

## Baseline (trước khi sửa, SHA 3c58a63, Node 22.23.5, Linux)
`npm run check` OK · `format:check` OK · `lint` OK · `npm test` **741/741** · smoke OK · e2e license-reset OK. Không có lỗi sẵn có phát hiện. Chưa chạy: `quality`, `release`, toàn bộ `e2e:*` còn lại, CI GitHub, mọi thứ cần Windows.

## Đã làm (chi tiết ở `HAK_CONFORMANCE_REPORT.md` mục 3)
Khóa thử sai bền · loại khỏi sao lưu/khôi phục · mốc đồng hồ giấy phép · 9 test mới · manifest/báo cáo/tiến độ. Sau thay đổi: `npm test` 750/750, lint/format/check OK, smoke + e2e (license-reset/multi/company, login-modes, roundtrip, roundtrip-cross, persist-keys + SQLite, month-backup) đạt.

## Quyết định đã nhận
B1: giữ một kho, lọc theo công ty. D1: chặn ghi khi hết hạn (đã triển khai, đợt 2).

B4: làm Install Admin + 3 vai trò (đã triển khai lớp ứng dụng, đợt 3).

## Blocker
B2 không có Windows/bộ cài liền trước · B3 recovery cần protocol có mục đích đã ký (kể cả quên mật khẩu Quản trị bản cài). Chi tiết và quyết định cần chủ dự án: báo cáo mục 4.

## Bước tiếp theo có thể làm ngay (độc lập với blocker)
1. Chạy `npm run quality`, `npm run release`, toàn bộ `e2e:*` và full CI GitHub trên SHA ổn định (cần quyền chạy workflow/PR).
2. ~~Kiểm MaHS~~ ĐÃ LÀM (đợt 4): giấy phép mới, nhập/khôi phục cấu hình, form công ty.
3. Danh mục endpoint HAKDocs (HakDb.cs, HAKDocs.cs) ↔ quyền, test default-deny khi gọi thẳng HTTP localhost (TC-09/61).
4. ~~Journal nạp/gia hạn giấy phép~~ ĐÃ LÀM (đợt 4). Còn: diff trường khóa trước commit, journal cho registry/DB (cần B1), crash thật trên Windows.
5. Sau khi chủ dự án chốt B1/B4/D1: registry → auth/Install Admin → clock/expiry policy → migration → Launcher.

CI run ID / artifact: chưa có (chưa push workflow chạy trên SHA cuối khi viết tệp này).
