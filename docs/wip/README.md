# Việc dở dang (CHƯA nghiệm thu, KHÔNG nằm trong bản phát hành)

## issuer-license-center.patch — nâng cấp công cụ cấp phép HTML (License Center)
Áp dụng: `git apply docs/wip/issuer-license-center.patch` (thêm `tools/e2e-issuer.cjs` và sửa `tools/HAK-CapPhep-MoiApp.html`).

Nội dung (đã viết, chưa nghiệm thu): tự khóa 5 phút + khóa tay + khóa khi tải lại (LC-25); xuất khóa cần nhập lại mật khẩu (LC-26); đổi mật khẩu khóa giữ vân tay (LC-27); ký độc quyền, hủy khi đã khóa giữa chừng (LC-31); sổ khôi phục ghi trước khi hiện mã (LC-30); danh mục công ty theo MST với di trú v1 → v2, gộp cùng MST nhất quán, cách ly MST sai / xung đột, lịch sử đổi tên, xem trước khi nhập (LC-06–09).

Trạng thái kiểm thử: `e2e-license-html` và `e2e-recovery-html` vẫn đạt khi áp dụng patch; bài `tools/e2e-issuer.cjs` MỚI viết nhưng **đang đỏ** ở bước tải bản sao khóa sau khi tải lại trang (hết hạn chờ sự kiện download) — chưa xác định lỗi nằm ở bài test hay ở tính năng. Cần chạy từng đoạn để khoanh vùng trước khi đưa vào CI.

Khi tiếp tục: áp dụng patch → chạy `node tools/e2e-issuer.cjs` → sửa tới khi đạt → thêm vào `quality.yml` → cập nhật các mã LC-06–09, 25–27, 31 trong `HAK_CONFORMANCE_MATRIX.json` → chạy `node tools/gen-conformance.cjs` → xóa thư mục này.
