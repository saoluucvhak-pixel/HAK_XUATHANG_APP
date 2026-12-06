# Báo cáo bộ cài Windows và nâng cấp production — PR #95 (ứng viên)

## Nâng cấp từ production 2.27.1 (Windows CI, workflow `upgrade-production.yml`)
- Lần chạy: [47639329383](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/47639329383), SHA nguồn `0a040243f95c70a8b60a31b13c8f403e695d85d1`, kết quả **success**.
- Bộ cài production chính thức 2.27.1 tải từ Release, **SHA-256 khớp** `069fd7bb5dd32b1b65d1c73598ceddb0da9ec5f6bd788c1064d93556db4a5c98` trước khi cài.
- Bộ cài ứng viên dựng từ đúng SHA nguồn: SHA-256 `87d84451cab1ecabaf8ee9cf7de3b93cdc4549d6d30a307a610436cf17ee5266`. Mọi kết quả dưới đây chỉ áp dụng cho bộ cài có SHA này; không chuyển sang EXE khác.
- Kịch bản (log chỉ có hash, số bản ghi, ĐẠT/LỖI): kích hoạt giấy phép thật ở 2.27.1 (MST 0401447476) → tạo tài khoản thử và 3 bản ghi → **nâng cấp khi HAKDocs 2.27.1 đang chạy** → HAKDocs.exe đổi hash.
- ĐẠT sau nâng cấp: đăng nhập tài khoản cũ bằng mật khẩu cũ, kho native được tạo, vai trò admin, đúng công ty; dữ liệu, giấy phép và số bản ghi từng bảng còn nguyên; native xác minh giấy phép thật bằng khóa công khai production; còn hạn thì ghi được; mở lại app chặn dữ liệu trước đăng nhập, đăng xuất thu hồi phiên.
- Phiên bản hiển thị của ứng viên vẫn là **2.27.1** (theo quyết định chủ sở hữu, chưa đổi nhãn 2.28.0).

## Cài mới / sửa / gỡ / cài lại
Chạy trong job `accept-windows` bằng `installer/test-setup.ps1` (bộ cài silent thật trên Windows). Xem log job tại SHA cuối; ma trận TC-08 giữ PARTIAL vì test chưa assert giấy phép và installId (KCS).

## Chưa kiểm
- Hộp thoại bộ cài, hiển thị Task Manager (tương tác tay).
- Nâng cấp qua bộ cài đã ký (chưa ký; không ký khi chưa có phép).
- Rollback bộ cài khi crash giữa chừng bằng cách ngắt tiến trình thật.
- Hết hạn giấy phép giữa phiên khi nâng cấp (đã có `e2e-native-license` cho hết hạn giữa phiên, riêng khỏi nâng cấp).
