# Kế hoạch Data Ownership cho kho dùng chung B1 (PR #95)

## Phát hiện từ mã và dữ liệu (đã kiểm)
1. **Danh mục (khách hàng, hợp đồng, chi tiết, phụ lục, tờ khai hải quan, giấy nộp tiền) được lưu thành MỘT khối `kv['hak.catalog.v1']` cho mọi công ty.** Các bảng `contracts`, `contract_*`, `customs_*` là phần chiếu quan hệ, ghi cùng giao dịch khi lưu Danh mục (`app/js/db-sqlite.js`, `app/js/catalog-rows.js`). Mọi phiên có `report.read` đọc được cả khối.
2. `batches` (tệp Excel đã nhập) khóa theo `loại|tên tệp`, **không có trường công ty**; `attachments` (PDF) khóa theo SHA-256 nội dung, không có liên kết hồ sơ; `bkls_templates` do người dùng tải lên, khóa theo SHA-256, không có phân quyền sửa; `record_versions` giao diện không dùng.
3. Chỉ `customers` (khách hàng nội bộ có `companyId`), `archive_records`, `issued`, `audit_log` có owner trực tiếp; `archive_data/archive_tickets` kế thừa (đã thực thi, H1).

## Đã thực thi
- `record_versions`: từ chối mặc định (OWNER_UNKNOWN, giao diện không dùng).
- `archive_data/archive_tickets`: OWNER_INHERITED qua `archive_records.company_id`.
- `kv`: khóa `hak.auth.*`, `hak.config.*`, `hak.license*`, `hak.scope.*` chỉ quản trị; băm mật khẩu bị che.
- `tools/ownership-inventory.cjs`: kiểm kê CHỈ ĐỌC ứng viên owner của hợp đồng và chuỗi con từ chính dữ liệu (bên xuất → khách hàng nội bộ có `companyId`), phân loại DETERMINED / INHERITED / UNKNOWN / CONFLICT, in số lượng và băm danh sách mã. Chạy được trên bản sao lưu production để lập số liệu thật trước khi quyết định.

## Chưa thực hiện được nếu không đổi mô hình dữ liệu (cần quyết định kiến trúc, không phải quyết định phê duyệt hàng loạt)
Chuyển giao diện sang `/db/native/query|tx` (từ chối bảng chưa có owner) làm hỏng ngay: lưu Danh mục (khối kv + phần chiếu), nhập Excel (`batches`), PDF đính kèm (`attachments`), mẫu BKLS. Cần đủ ba việc **cùng một đợt phát hành**:
1. **Schema v2** (migration có journal): thêm `company_id` vào `contracts`, `batches`, `attachments`, `bkls_templates`; con kế thừa qua FK có sẵn (`contract_details`, `contract_addenda`, `customs_*`, `batch_files`).
2. **Tách Danh mục theo công ty**: `hak.catalog.v1` → mỗi hợp đồng/tờ khai mang owner; khách hàng nội bộ giữ owner bằng `companyId`; đối tác ngoài dùng chung (SHARED_REFERENCE có phê duyệt, tách quyền đọc/sửa). Đây là đổi mô hình dữ liệu của tính năng cốt lõi (Danh mục) nên cần thiết kế chi tiết và phê duyệt.
3. **Backfill dữ liệu lịch sử**: chạy `ownership-inventory` trên dữ liệu thật; chỉ ghi owner cho bản ghi DETERMINED khi chủ sở hữu xác nhận quy tắc "bên xuất là khách hàng nội bộ"; CONFLICT/UNKNOWN giữ nguyên, cách ly, không xóa, không gán mặc định; migration có sao lưu, journal, kiểm đếm trước/sau, chạy lại an toàn, rollback.
Không thể làm đúng ba việc này mà không có dữ liệu thật và quy tắc backfill được xác nhận; làm mù sẽ hoặc mất khả năng truy cập dữ liệu lịch sử hoặc gán owner sai.

## Đề nghị tiến hành
- B1: chạy `ownership-inventory` trên bản sao lưu production (chủ sở hữu hoặc môi trường có dữ liệu) để có số liệu DETERMINED/UNKNOWN/CONFLICT.
- B2: dựa số liệu, chủ sở hữu xác nhận quy tắc backfill và phân loại `attachments`, `bkls_templates`.
- B3: triển khai schema v2 + tách Danh mục + chuyển giao diện sang đường nghiêm ngặt, kiểm thử A→B→C→A và truy cập chéo trên dữ liệu thật đã ẩn danh.
