# Nhật ký thay đổi

## 2.28.8

- BKLS có thêm mẫu "Mẫu 01/BKLS Thông tư 65/2026/TT-BNNMT (từ 15/01/2027)", chọn trong hộp "Chọn mẫu" khi bấm Tạo BKLS. Các mẫu cũ giữ nguyên, dùng song song. Mẫu mới ghi dăm gỗ keo lai ở mục 4.4, khối lượng bằng kg theo số cân, có phần xác nhận của Kiểm lâm, không có mã QR (theo ghi chú 3 của mẫu). Mục 5 bản tổng ghi phiếu xuất kho kiêm vận chuyển nội bộ (tự điền số phiếu khi đợt cân đã lập PXK); khi tạo cả bản tổng và từng xe thì kê thêm BKLS chi tiết.
- Tab BKLS có thêm ô "Tên khoa học của gỗ", chỉ dùng cho mẫu mới. Để trống thì ghi tên khoa học của keo lai.
- Nhập Excel: phiếu cân có cột đầu bắt đầu bằng "Công ty…" hoặc "Tổng kho…" không còn bị coi là dòng tổng và bỏ sót.
- Chuyển từ Xuất kho gửi sang hình thức khác: phiếu đã bỏ ở trang nguồn cũng bị bỏ ở trang đích, kèm lý do.
- "Dùng phạm vi đang xem" chỉ lấy đợt đang xem khi trang có nhiều đợt; thông báo đúng số phiếu và số tấn.
- Dán số phiếu xe trả về: số khớp nhiều phiếu thì app liệt kê để chọn và xác nhận, không đánh dấu tất cả.
- Chọn hợp đồng không ghi nguồn gốc lâm sản thì giữ câu đang có trên trang. Máy đã bị đổi câu này cần sửa lại ô một lần.
- Mở lại app: hộp "Bỏ phiếu cân" mở được, phiếu đã bỏ còn đủ số phiếu, biển số và lý do.
- Excel báo cáo tờ khai: "Còn phải nộp" không trừ tiền nộp thừa của tờ khai khác.
- Lưu trữ: các nút xóa, dọn và khôi phục kiểm tra quyền ghi và hạn giấy phép.
- Nhiều thao tác lưu dữ liệu lớn cùng lúc không còn bị trình duyệt từ chối.
- Kiểm tra sức khỏe: mục "Mẫu nhập Excel" không còn luôn cảnh báo.

## 2.28.7

- Khi nhập phiếu cân, ô khối lượng dạng chữ ở cột tấn (tiêu đề "(tấn)", cột ĐVT "tấn" hoặc mẫu nhập có đơn vị dự phòng tấn) như "12,345" hay "12.345" nay đọc là 12,345 tấn. Trước đây bị hiểu là dấu nghìn nên gấp 1.000 lần. Cột kg giữ cách đọc cũ.
- Ô hệ số RMT → BDMT trên BKLS đọc số kiểu Việt ("0,47" và "0.47" đều đúng), hiện dạng "0,468". Trước đây "0,47" bị đọc là 0 rồi âm thầm dùng mặc định 0,468, làm số BDMT trên BKLS sai. Gõ sai (chữ, 0, số âm) thì báo lỗi và dừng; để trống vẫn dùng mặc định 0,468 kèm cảnh báo.

## 2.28.6

- Tên tệp sao lưu tạo trước khi chuyển sang SQLite, trước khi kích hoạt SQLite, trước khi đổi chủ sở hữu dữ liệu và tên mặc định của bản sao lưu nay theo giờ máy (giờ Việt Nam), giống bản sao lưu tự động. Trước đây theo giờ UTC, lệch 7 giờ.
- Ghim mã băm thêm 6 thư viện nhúng (jspdf, docxtemplater, docx-preview, bootstrap js và css, FileSaver) để đổi thư viện phải rà lại lỗ hổng.

## 2.28.5

- Mở lại app bằng lối tắt HAK khi máy chủ nội bộ đã chạy trên 22 giờ thì app khởi động máy chủ mới, không còn tự ngắt giữa chừng khi đủ 24 giờ. Cửa sổ app đã mở từ trước cần mở lại bằng lối tắt; lưu dữ liệu đang nhập trước khi mở thêm cửa sổ.
- Sang năm mới, số BKLS gợi ý bắt đầu lại từ 001 theo năm hiện tại (giờ Việt Nam), ví dụ 099/2026/BKLS thì gợi ý 001/2027/BKLS.

## 2.28.4

- Khi nhập phiếu cân, bỏ qua dòng tổng không nhãn chỉ có khối lượng và báo số dòng Excel để đối soát.
- Khi lập lại BKLS cùng công ty, loại chứng từ và đợt, số BKLS được đối chiếu không phân biệt chữ hoa, chữ thường hay khoảng trắng.
- Ghi nhật ký của một lần lập BKLS trong cùng giao dịch. Nếu ghi lỗi, giữ nhật ký cũ và cảnh báo sau khi xuất tệp.

## 2.28.3

- Lập một BKLS cho nhiều đợt cùng lúc không còn bị bảng điều khiển báo trùng số BKLS. Bảng điều khiển chỉ cảnh báo khi cùng một số BKLS của cùng công ty được dùng ở từ hai lần lập khác nhau, và so số không phân biệt hoa/thường hay khoảng trắng.
- Lập lại đúng BKLS gộp nhiều đợt không còn hỏi trùng với chính nó. Dòng nhật ký lập từ trước bản này vẫn tính mỗi dòng là một lần lập, nên cảnh báo cũ của BKLS gộp đã lập sẽ hết khi lập lại.

## 2.28.2

- Kết nối SQLite (HAKDocs) gom các yêu cầu chỉ đọc (đọc bảng, kiểm tra, thăm dò trạng thái) vào một danh sách dùng chung. Chỉ những yêu cầu này được thử lại ngắn khi lỗi mạng tạm thời; yêu cầu ghi, sao lưu, kích hoạt không thử lại để tránh ghi trùng.
- Tách giao diện lịch tự sao lưu SQLite (khối ④ ở Cài đặt → Sao lưu) và dải nhắc sao lưu ở mọi trang ra tệp riêng `backup-schedule-ui.js`. Giao diện và cách dùng không đổi.

## 2.28.1

- Rà soát 12/2026: độ ẩm hàng ủy thác đọc đúng số thập phân; cảnh báo cân bất thường dùng đúng thời điểm; báo cáo hải quan tính đúng phần còn thiếu và phần dư; phím tắt Ctrl+S/P/E/F làm việc trên trang đang mở; lưu danh mục lỗi thì hoàn tác; khôi phục cài đặt giữ bản chụp an toàn.
- BKLS làm tròn số tấn khớp phiếu xuất kho (1.005 kg in 1,01 tấn). Chọn tháng sao lưu không còn chèn được mã HTML.
- Dọn hồ sơ lưu trữ chỉ xóa đúng hồ sơ đã xuất và dừng nếu hồ sơ đổi sau khi xuất. Sổ năm không báo trùng với hồ sơ đã xóa, mở được phiên bản trong bản xem ngoại tuyến và lưu liên tiếp trong cùng cửa sổ không bị chặn nhầm.
- Xuất Excel hợp đồng giữ nguyên văn bản trông giống số. Trạng thái hợp đồng tải lại khi có yêu cầu mới trong lúc đang tải.
- Đồng bộ giao diện bốn chủ đề sáng và tối: màu chữ phụ, nền bảng, nhãn, nút nhỏ, viền bo góc, biểu đồ báo cáo và vùng bấm tối thiểu 24 px.
- Hộp Lưu kiểm đường dẫn trước khi ghi và cho lưu tệp mới. Lịch sử tải báo đúng khi tệp đã bị xóa hoặc được thay bằng thư mục.
- Kiểm tra cập nhật ưu tiên SHA-256 của asset GitHub và hỗ trợ cả ghi chú có và không có dấu backtick.

- Ngày nghiệp vụ dùng ngày địa phương ổn định quanh nửa đêm UTC; bộ kiểm tra cập nhật chỉ chấp nhận HTTPS trên repo chuẩn.
- Tăng kiểm tra native cho MaHS có đủ 10 chữ số, trạng thái lùi đồng hồ, và thời gian khóa trả về cùng `Retry-After`; chặn đường dẫn tải qua reparse point.

- Giới hạn đăng ký và xem giấy phép theo phạm vi công ty của phiên native. Khóa đăng nhập theo tài khoản và báo rõ trạng thái tạm khóa khi xác nhận mật khẩu.
- Áp dụng quyền ghi cho OCR và tạo thư mục. Tách lịch sử tải theo tài khoản và công ty. Từ chối UNC và điểm chuyển hướng khi mở hoặc kiểm tra tệp đã lưu.
- Bỏ qua có thông báo cấu hình Google Sheet trong khôi phục và gói cài đặt khi thiếu quyền quản trị bản cài. Đồng bộ kiểm tra Host và khóa KV của máy chủ Node tham chiếu.
- Mở rộng quét cờ Recovery và kiểm trường sản phẩm trong yêu cầu cấp phép.

- HAKDocs chọn thư mục sao lưu SQLite mặc định, kể cả khi phản hồi trạng thái trước đăng nhập không có đường dẫn dữ liệu.

- Bảo vệ khóa quản trị, Google Sheet và các tác vụ OCR/lưu tệp ở lớp native. Trạng thái SQLite trước đăng nhập chỉ có thông tin tối thiểu.
- Tách HAKDocs thành các tệp partial và biên dịch Windows từ mã nguồn. Gỡ helper cũ và tiện ích mở khóa/xóa dữ liệu khỏi cây app.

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
