# Giấy phép HAK: thông tin công ty và khôi phục mật khẩu

App dùng chung công cụ HTML "Quản trị giấy phép HAK" (bản đã vá cho XUATHANG, xem mục "Công cụ cấp phép"). Mã ứng dụng là `com.hakgroup.xuathang`. **Một giấy phép = một công ty (một mã số thuế).** Từ v2.27.0 một máy giữ được **nhiều giấy phép** (mỗi công ty một giấy phép riêng): Cài đặt → Tài khoản → Giấy phép HAK liệt kê từng công ty, có nút "Nạp giấy phép mới" (cùng MST) và "Thêm giấy phép công ty". Trạng thái lưu ở `hak.license.v1` dạng `licenses: { [MST]: … }`; dạng một giấy phép cũ (`active`) tự di trú. Mỗi lần mở app: giấy phép lệch MST chỉ chặn công ty đó (còn giấy phép khớp thì vẫn mở), hạn từng giấy phép độc lập (chỉ cảnh báo). Sao lưu / gói nhận vào phải có đủ mọi MST đã cấp phép; khôi phục mật khẩu nhận giấy phép của bất kỳ công ty nào trên máy. Kiểm chứng: `node tools/e2e-license-multi.cjs`.

## Thông tin công ty lấy từ giấy phép
Đối chiếu trường giữa công cụ cấp phép (HTML) và công ty trong app:

| HTML cấp phép | Công ty trong app | Cách xử lý |
|---|---|---|
| Tên công ty (`TenCty`) | Tên công ty (`name`) | Trùng: lấy theo giấy phép, **khóa** |
| Mã số thuế (`MST`) | Mã số thuế (`tax`) | Trùng: lấy theo giấy phép, **khóa** |
| Địa chỉ công ty (`DiaChi`) | Địa chỉ (`address`) | Trùng: lấy theo giấy phép, **khóa** |
| Số điện thoại (`SDT`) | Số điện thoại (`phone`) | Trùng: lấy theo giấy phép, **khóa** |
| Nhà máy (`NhaMay`) | Nhà máy (`factory`) | Trùng: lấy theo giấy phép, **khóa** |
| Mã HS (`MaHS`) | Mã HS (`maHs`) | Trùng: lấy theo giấy phép, **khóa**; làm mặc định cho BKLS xuất khẩu (xuất khẩu, ủy thác) |
| (không có) | Tên viết tắt, loại, người đại diện, xưng hô, chức vụ, email, tên ghi trên chứng từ, kho xuất mặc định | Sửa tay, lưu tay như bình thường |
| Địa chỉ thu mua, link Google Sheets… | (không có chỗ tương ứng) | Bỏ qua |

- Trường trùng mà HTML để trống thì không ghi đè và không khóa (sửa tay được).
- Sửa trường bị khóa phải xin HAK cấp lại mã `HAKA4` và file `.haksetup` rồi nạp lại (Cài đặt → Tài khoản → Giấy phép HAK → Nạp giấy phép mới, cùng mã số thuế). Trong form Sửa công ty các ô khóa chỉ đọc; app cũng đưa các ô này về đúng giấy phép mỗi lần mở.
- Không thêm, không xóa công ty được cấp phép trong app. App chỉ làm việc với công ty của giấy phép; công ty khác trong dữ liệu không hiện.

## Mã HS và giao dịch nạp giấy phép
- Giấy phép mới bắt buộc có **Mã HS đúng 10 chữ số** (chuỗi, giữ số 0 đầu). Thiếu hoặc sai thì app từ chối ngay, không đổi dữ liệu; xin HAK cấp lại bằng công cụ cấp phép bản mới. Nhập / khôi phục cấu hình có Mã HS công ty sai cũng bị từ chối.
- Mỗi lần nạp / gia hạn / thêm công ty là một giao dịch có nhật ký: lỗi hoặc tắt app giữa chừng thì danh sách công ty và giấy phép quay về như trước, yêu cầu đang chờ giữ nguyên để thử lại. Mở lại app tự phục hồi; nếu nhật ký giao dịch hỏng, app không mở, hiện hướng dẫn khôi phục từ bản sao lưu và không sửa dữ liệu.

## Bộ cài: Cài mới hay Cập nhật
Bộ cài ghi `js/install-mode.js`:
- **Cài mới** (máy chưa có bản cài, hoặc chọn "Không" khi bộ cài hỏi trên máy đã có bản cài): giấy phép cũ bị bỏ; lần mở app đầu tiên yêu cầu nạp giấy phép, rồi công ty trong app đúng như giấy phép. Máy đã có dữ liệu công ty khác phải tích xác nhận trước khi thay.
- **Cập nhật** (chọn "Có", hoặc cài ở chế độ im lặng trên máy đã có bản cài): giữ giấy phép đang dùng. Nếu chưa kích hoạt, mã số thuế trong giấy phép phải trùng một công ty trong dữ liệu máy; không trùng thì chặn và nêu rõ lý do.

## Không ghi đè cấu hình công ty của công ty khác
Máy có giấy phép KHÔNG cho **khôi phục bản sao lưu** (Thay thế) hoặc **nhập gói cấu hình** của công ty khác: app từ chối trước khi ghi và nêu công ty của dữ liệu cùng công ty của giấy phép. Xem trước gói cũng hiện cảnh báo đỏ. Lý do: ghi đè cấu hình công ty sẽ khiến lần mở sau bị chặn mà không hoàn tác được từ trong app. Muốn chuyển máy sang công ty khác, cài lại bằng "Cài mới" với giấy phép của công ty đó.

## Cảnh báo khi mã số thuế khác công ty cũ trong dữ liệu
- **Cập nhật:** mã số thuế giấy phép khác công ty cũ trong dữ liệu thì chặn, cảnh báo nêu rõ MST và tên trong giấy phép cùng các công ty đang lưu trên máy (tên, MST).
- **Cài mới** cho công ty khác: cảnh báo "dữ liệu hiện tại thuộc công ty cũ; cài mới sẽ tách dữ liệu cũ (không xóa)", phải tích xác nhận. Hồ sơ cũ không bị xóa; cấu hình danh sách công ty cũ được giữ một bản sao (khóa `hak.config.v1.prev`) và việc thay được ghi nhật ký `LICENSE_COMPANY_REPLACED`.
- **Dữ liệu cũ chưa có mã số thuế:** không nhận âm thầm. Chỉ khi máy có đúng một công ty chưa có MST (hoặc đúng một công ty trùng tên giấy phép) mới cho gán MST và phải tích xác nhận; còn lại chặn và hướng dẫn nhập MST hoặc Cài mới.
- **Cùng mã số thuế nhưng tên, địa chỉ, SĐT… đổi trong giấy phép:** app cập nhật, hiện thông báo nêu từng trường (cũ → mới), ghi nhật ký `LICENSE_COMPANY_UPDATED` và lưu ghi chú ở thẻ Giấy phép HAK (Cài đặt → Tài khoản). Công ty có giấy phép có biểu tượng 🔒 ở danh sách công ty. Sửa tay làm lệch giấy phép được đưa về giấy phép kèm thông báo và nhật ký `LICENSE_COMPANY_RESTORED`.

## Kiểm tra mỗi lần mở app
- Mã số thuế của giấy phép phải có trong dữ liệu công ty lưu trên máy. Lệch (copy dữ liệu sang máy khác, khôi phục sao lưu của công ty khác…) thì **không mở app**, hiện lý do và yêu cầu nạp giấy phép đúng; dữ liệu trên máy không bị sửa hay xóa.
- Giấy phép hết hạn: cảnh báo 14 ngày trước hạn. **Sau hạn, công ty đó chỉ xem / in / xuất báo cáo / sao lưu / gia hạn / khôi phục mật khẩu được; chặn nhập, sửa, xóa, đồng bộ Google Sheet và khôi phục sao lưu** (`app/js/license-gate.js`, mã lỗi `LICENSE_EXPIRED`). Hạn tính theo mốc đồng hồ đã xác minh (lùi đồng hồ không kéo dài hạn). Công ty khác còn hạn và công ty chưa có giấy phép không bị ảnh hưởng. Nạp giấy phép mới thì ghi lại được ngay.
- Chỉ bật khi có bộ cài hoặc máy đã kích hoạt; bản chạy trực tiếp / thử nghiệm không bị chặn.
- Trạng thái giấy phép gắn với máy (mã máy, khóa giải mã, giấy phép đang dùng) nên **không** nằm trong sao lưu và không bị khôi phục ghi đè.

## Khôi phục mật khẩu bằng giấy phép
1. Màn đăng nhập → **Quên mật khẩu?** → **Khôi phục bằng giấy phép HAK**. App tạo yêu cầu `HAK4.…` (mỗi lần mở là một yêu cầu mới) và hiện mã.
2. Gửi mã cho HAK. HAK dán vào HTML cấp phép, kiểm tra **Ứng dụng** = `com.hakgroup.xuathang`, nhập thông tin công ty, chọn hạn, bấm **Tạo mã và file HAK**, gửi lại mã `HAKA4.…` và file `.haksetup`.
3. Nhập mã và chọn file, đặt mật khẩu mới. App kiểm tra chữ ký Ed25519 của HAK trên mã và file, file đúng yêu cầu đang chờ (tối đa 7 ngày), đúng ứng dụng và máy, còn hạn, và **mã số thuế trong giấy phép khớp công ty đã kích hoạt (hoặc dữ liệu trên máy)**; lệch thì từ chối và nêu lý do. Hợp lệ thì đặt mật khẩu mới, ghi nhật ký `AUTH_RESET_BY_LICENSE`, giữ nguyên tài khoản, dữ liệu, mã khôi phục. Cặp mã và file đã dùng không dùng lại được.

## Thiết lập một lần
Khóa công khai Ed25519 của HAK (`HAK-PublicKey.jwk`, nút "Tải khóa công khai để đóng bộ cài" trong HTML) nằm ở `app/js/recovery-key.js`. Khóa riêng (`HAK-KhoaChung.hakkey`) chỉ HAK giữ, không đưa vào repo.

## Công cụ cấp phép
HTML "Quản trị giấy phép HAK" (bản chính thức) nằm ở `tools/HAK-CapPhep-MoiApp.html` (dùng cho mọi app HAK). Với XUATHANG, HTML bắt buộc nhập tên công ty, địa chỉ, số điện thoại (ít nhất 8 chữ số), mã số thuế đúng định dạng (10 số, 10 số-3 số chi nhánh hoặc 13 số liền; HTML chuẩn hóa về 10 số-3 số) và Mã HS 10 số (HTML chuẩn hóa bỏ dấu chấm) rồi mới cho lưu công ty và tạo mã. Nhà máy là tùy chọn: để trống thì app giữ nhà máy đang có và cho sửa tay. Báo cáo ngày còn bắt buộc thêm link Google Sheets. App cũng chuẩn hóa mã số thuế 13 số liền về 10 số-3 số khi đối chiếu. Kiểm chứng: `node tools/e2e-license-html.cjs`.

Giấy phép cấp bằng bản HTML cũ (không kèm thông tin công ty) không dùng được ở XUATHANG.

## Định dạng
- Yêu cầu: `HAK4.` + base64url(JSON `{product, machine (16 byte), nonce (16 byte), key (X25519, 32 byte)}`); app giữ khóa riêng X25519 để giải mã thông tin công ty.
- Mã trả lời: `HAKA4.` + base64url(chữ ký Ed25519 trên `hak-unlock-v4\n` + yêu cầu).
- File `.haksetup` (`haksetup-ed25519-v4`): `body` (JSON gồm `request`, `issuedAt`, `expiresAt`, `ephemeral`, `iv`, `ciphertext` = thông tin công ty mã hóa) và chữ ký Ed25519 trên `hak-setup-v4\n` + `body`. Hạn dùng chỉ có trong file này nên cần cả hai.

## Giới hạn
"Đúng máy" nghĩa là đúng bản cài này (mã máy lưu trên máy), không gắn phần cứng. Kiểm tra chạy ở trình duyệt (cần Chrome/Edge hỗ trợ Ed25519 và X25519, như chính HTML cấp phép) nên chỉ ngăn dùng nhầm công ty và quên mật khẩu, không chống được người có quyền sửa tệp app hoặc dữ liệu trên máy. `tools/license-issuer-sim.cjs` chỉ mô phỏng HTML cấp phép để kiểm thử.
