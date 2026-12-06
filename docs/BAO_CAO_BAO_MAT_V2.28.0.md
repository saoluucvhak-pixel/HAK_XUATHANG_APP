# Báo cáo bảo mật lớp dữ liệu native — PR #95 (V2.28.0, ứng viên)

Nguồn: rà soát độc lập đọc mã tại `23bb023` + kiểm thử trên `HAKDocs.exe` thật (job `accept-windows`).

## Đã xử lý và có bằng chứng chạy thật
| Mã | Lỗi | Sửa | Bằng chứng |
|---|---|---|---|
| H1 | Người chỉ có công ty A đọc/ghi/xóa dữ liệu hồ sơ lưu trữ của công ty B qua `/db/query`, `/db/tx` (bảng con `archive_data`, `archive_tickets` không có `company_id`) | Chủ sở hữu suy ra từ `archive_records.company_id`; lọc khi đọc, kiểm khi put/del/clear (`HakDb.cs`) | `tools/e2e-native-security.cjs`, run accept-windows trên `fc6134e`: xóa/ghi đè/xóa toàn bảng chéo công ty đều 403, dữ liệu không đổi; ghi hợp lệ 200 |
| H2 | `row.key` khác `key` hoặc xóa `kv` theo `where` qua mặt kiểm tra khóa; xóa được `hak.auth.v1` | `KvKeyOf` tính khóa theo đúng loại thao tác như `OneOp`; ghi/xóa `kv` không rõ khóa bị từ chối với phiên giới hạn | cùng test: 5 ca không hợp lệ 403, 3 ca hợp lệ 200, số khóa `kv` chỉ tăng đúng số khóa hợp lệ |
| H3 | Băm mật khẩu, muối, mã khôi phục của mọi tài khoản đọc được qua `/db/query` | Phiên bootstrap và phiên không phải quản trị nhận bản che (giữ hình dạng hợp lệ để giao diện nạp được) | cùng test: không chứa băm/muối thật; quản trị vẫn đọc đủ |
| M1 | Quản trị phụ đổi băm của quản trị chính rồi đồng bộ native | `Sync` từ chối khi bản ghi quản trị chính đổi băm/muối/tên/alg/iter mà người gọi không phải quản trị chính | ca M1 trong `e2e-native-security.cjs` (xem run của commit `d3543f7`) |
| — | `keep` phân tích khác Node | C# chỉ nhận số nguyên ≥ 1 như `tools/hakdb/server.cjs` | đọc mã; selftest xoay vòng hiện có |

## Ngoại lệ đã được phê duyệt (không phải lỗi mới)
- B1 (01/12/2026): một kho, lọc theo công ty. Các bảng không có cột chủ sở hữu (`contracts`, `customs_*`, `batches`, `attachments`, `bkls_templates`, `record_versions`, `quarantine`) chưa cô lập theo công ty ở lớp dữ liệu.

## Còn mở
- M2: mới 3 quyền được thực thi native; cần ánh xạ `reset/activate/deactivate` sang `data.restore` + nhập lại mật khẩu, danh sách trắng khóa `kv` cho vai trò nhập liệu.
- M3: thu hồi quyền phụ thuộc trình duyệt quản trị gọi `Sync`.
- M4: danh sách công ty khi `Enroll` lấy từ trình duyệt.
- M5: token HAKDocs tĩnh, Origin `null` được chấp nhận, chưa có CSP.
- M6: `/db/native/query|tx` chưa kiểm giấy phép (chưa có đường JS gọi).
- L1–L11 trong báo cáo rà soát (khóa đăng nhập toàn cục, `/db/status` lộ đường dẫn, không kiểm Host, cổng cố định, audit_log tự khai người thực hiện…).
- Nhật ký kiểm toán native cho thao tác bị từ chối chưa có.
- Cần phê duyệt riêng nếu dùng thư viện Ed25519 cho .NET Framework 4.

Không nội dung nào ở trên được ghi PASS cho toàn bộ tiêu chí; chỉ các ca đã chạy thật ở cột bằng chứng.
