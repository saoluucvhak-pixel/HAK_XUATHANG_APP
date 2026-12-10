# Nhật ký thay đổi

## Chưa phát hành

- Hardening đang nghiệm thu: ngày nghiệp vụ dùng ngày địa phương ổn định quanh nửa đêm UTC; bộ kiểm tra cập nhật chỉ chấp nhận HTTPS trên repo chuẩn.
- Tăng kiểm tra native cho MaHS có đủ 10 chữ số, trạng thái lùi đồng hồ, và thời gian khóa trả về cùng `Retry-After`; chặn đường dẫn tải qua reparse point.
- Chưa có bản Windows mới, SHA-256 installer ghim, hay CI cho nhánh này; xem trạng thái và các nhánh còn commit riêng trong `HAK_ACCEPTANCE.md`.

- Giới hạn đăng ký và xem giấy phép theo phạm vi công ty của phiên native. Khóa đăng nhập theo tài khoản và báo rõ trạng thái tạm khóa khi xác nhận mật khẩu.
- Áp dụng quyền ghi cho OCR và tạo thư mục. Tách lịch sử tải theo tài khoản và công ty. Từ chối UNC và điểm chuyển hướng khi mở hoặc kiểm tra tệp đã lưu.
- Bỏ qua có thông báo cấu hình Google Sheet trong khôi phục và gói cài đặt khi thiếu quyền quản trị bản cài. Đồng bộ kiểm tra Host và khóa KV của máy chủ Node tham chiếu.
- Mở rộng quét cờ Recovery và kiểm trường sản phẩm trong yêu cầu cấp phép.

- HAKDocs chọn thư mục sao lưu SQLite mặc định, kể cả khi phản hồi trạng thái trước đăng nhập không có đường dẫn dữ liệu.

- Bảo vệ khóa quản trị, Google Sheet và các tác vụ OCR/lưu tệp ở lớp native. Trạng thái SQLite trước đăng nhập chỉ có thông tin tối thiểu.
- Tách HAKDocs thành các tệp partial và biên dịch Windows từ mã nguồn. Gỡ helper cũ và tiện ích mở khóa/xóa dữ liệu khỏi cây app.
- Dựng bộ cài ứng viên cùng phiên bản 2.28.0, kiểm nâng cấp từ 2.27.1 và xác nhận ba cổng kiểm tra trên đúng artifact trong hồ sơ nghiệm thu.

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
