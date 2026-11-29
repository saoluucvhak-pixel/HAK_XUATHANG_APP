# Khôi phục mật khẩu tài khoản bằng giấy phép HAK

Dùng khi người dùng ở chế độ đăng nhập quên mật khẩu **và** mất mã khôi phục.

## Luồng
1. Màn đăng nhập → **Quên mật khẩu?** → **Khôi phục bằng giấy phép HAK**. App tạo yêu cầu mới `HAK4.<16 ký tự>.<12 ký tự>` và hiện mã. Mỗi lần mở màn hình sinh yêu cầu mới, yêu cầu cũ hết tác dụng.
2. Người dùng gửi mã yêu cầu và tên đăng nhập cho HAK. HAK cấp mã:
   ```bash
   node tools/recovery-sign.cjs <khóa riêng .pem> HAK4.XXXXXXXXXXXXXXXX.YYYYYYYYYYYY <tên đăng nhập> [số ngày, mặc định 2, tối đa 30]
   ```
   Kết quả là mã `HAKA4.…`.
3. Người dùng nhập mã `HAKA4.…` và mật khẩu mới. App kiểm tra chữ ký của HAK, yêu cầu còn chờ (tối đa 7 ngày), đúng máy, đúng tên đăng nhập, còn hạn. Hợp lệ thì đặt mật khẩu mới, ghi nhật ký `AUTH_RESET_BY_LICENSE`, giữ nguyên tài khoản, dữ liệu và mã khôi phục. Mã đã dùng không dùng lại được.

## Thiết lập một lần (người giữ khóa của HAK)
```bash
node tools/recovery-keygen.cjs <đường dẫn lưu khóa riêng .pem>
```
Dán khóa công khai in ra vào `app/js/recovery-key.js` (`window.HAK_RECOVERY_PUB`). **Khóa riêng không đưa vào repo.** Khi chưa có khóa công khai, nút vẫn hiện nhưng báo chưa dùng được.

## Định dạng (để trang quản trị HTML của HAK cấp cùng mã)
- Phản hồi: `HAKA4.` + base64url( `hạn dùng (uint32 BE, giây)` ‖ `chữ ký ECDSA P-256/SHA-256 dạng r‖s 64 byte` ).
- Nội dung ký (UTF-8): `HAK-LICENSE-RESET|1|com.hakgroup.xuathang|<mã máy>|<mã yêu cầu>|<tên đăng nhập viết thường>|<hạn dùng>`.

## Giới hạn
"Đúng máy" nghĩa là đúng hồ sơ cài đặt này (mã máy lưu trong cấu hình đăng nhập), không gắn phần cứng. Kiểm tra chữ ký chạy ở trình duyệt nên chỉ bảo vệ trước người quên mật khẩu, không chống được người có quyền sửa tệp app.
