# Phiếu xác nhận nội dung QR trên BKLS (kế toán/pháp chế) — một bảng ngắn

Hiện trạng ứng viên (nguồn `99631cb`): QR in trên BKLS Word/PDF chứa 3 dòng UTF-8. Mẫu in thử: `docs/mau-a4-qr/` (dữ liệu giả; có bảng đối chiếu quét giấy). **Agent không tự thay quyết định này.** Chỉ cần đánh dấu từng dòng; nếu khác hiện trạng, Agent sửa một lượt rồi kiểm lại Word/PDF/bản giấy trên bản cuối.

| # | Câu hỏi | Hiện trạng (ứng viên) | Xác nhận | Nếu khác hiện trạng, ghi rõ |
|---|---|---|---|---|
| 1 | Dòng 1 — **Số BKLS** | Bản tổng: số của lô; bản từng xe: số riêng của xe (`<số lô>-0001`, `-0002`, …) đúng số in ở ô “Số(1)” | ☐ Đúng ☐ Khác | |
| 2 | Dòng 2 — **Tên chủ lâm sản** lấy từ trường nào? | Trường “Tên chủ lâm sản” trong **cấu hình công ty bên xuất** (`g.tenChu`) | ☐ Đúng ☐ Khác (trường: ____) | |
| 3 | Dòng 3 — **Địa chỉ chủ lâm sản** lấy từ trường nào? | Trường “Địa chỉ” trong **cấu hình công ty bên xuất** (`g.diaChiChu`). *Không mặc định đây là địa chỉ chủ lâm sản của từng lô hàng; xin xác nhận.* | ☐ Đúng ☐ Khác (trường: ____) | |
| 4 | **Khi thiếu** tên/địa chỉ trong cấu hình | Dùng đúng dòng đang in sẵn trên mẫu (“Tên chủ lâm sản(4)”, “Địa chỉ(6)”), bỏ nhãn; không để trống, không bịa | ☐ Đúng ☐ Chặn xuất và báo lỗi ☐ Khác | |
| 5 | **Định dạng** nội dung QR | `Số BKLS: …` ⏎ `Tên chủ lâm sản: …` ⏎ `Địa chỉ chủ lâm sản: …` (mỗi mục một dòng, có nhãn) | ☐ Đúng ☐ Chỉ giá trị, không nhãn ☐ Khác | |
| 6 | Các thông tin khác (MST, ngày, khối lượng, hồ sơ lâm sản liền kề…) | **Không** đưa vào QR | ☐ Đúng ☐ Thêm: ____ | |
| 7 | Mẫu 01 trống (biểu mẫu để điền tay) và mẫu người dùng tải lên | Không đổi; mẫu tải lên theo thẻ mã điền không có QR do ứng dụng sinh | ☐ Đúng ☐ Khác | |

Người xác nhận (họ tên/chức danh): __________  Ngày: ______  Chữ ký: __________ (Agent để trống)
