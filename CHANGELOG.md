# Nhật ký thay đổi

## Chưa phát hành

- Siết chính sách nạp script và áp dụng giao diện ngay khi mở ứng dụng.
- HAKDocs cấp mã cục bộ mới mỗi lần máy chủ khởi động. Mã hết hạn sau 24 giờ. Xác minh nhật ký ghi đúng tài khoản từ phiên native.
- Hoàn thiện khóa tự động, tải bản sao khóa có xác thực và danh mục theo mã số thuế trong công cụ License Center ngoại tuyến.

## 2.28.0

- Tích hợp đăng nhập native, chuyển tài khoản hiện có và giữ quyền theo công ty. HAKDocs kiểm tra quyền và chủ sở hữu của dữ liệu khi đọc hoặc ghi.
- Kiểm định danh cơ sở dữ liệu và tính toàn vẹn của bản sao lưu trước khi khôi phục. Từ chối bản sao hỏng, lệch định danh hoặc sai phạm vi.
- Xác minh giấy phép HAK V4 ngoại tuyến. Bộ cài thường chỉ dùng khóa công khai production. Khóa ký tạo trong CI chỉ dùng với bản dựng QA.
- Word và PDF BKLS tạo QR theo số bảng kê, tên và địa chỉ chủ lâm sản. Cài đặt công ty có trường riêng cho địa chỉ đã xác nhận. Nếu trường này thiếu, ứng dụng báo rõ trước khi xuất.
- Bản in BKLS từng xe ngắt đúng mỗi xe một trang. Căn lại phần chữ ký ở biên bản điều chuyển và xác nhận gửi kho theo tháng. Mẫu 01 xuất từ hồ sơ có QR theo dữ liệu của chính bảng kê.
- Kiểm tra cài đặt, gỡ cài đặt, nâng cấp và cài lùi từ bản phát hành 2.27.1 trên Windows runner.

Các bản trước được ghi tại [nhật ký phiên bản cũ](NHAT_KY_PHIEN_BAN.md).
