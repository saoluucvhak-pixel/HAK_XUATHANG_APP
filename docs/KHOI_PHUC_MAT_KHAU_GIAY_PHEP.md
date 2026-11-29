# Khôi phục mật khẩu tài khoản bằng giấy phép HAK

Dùng khi người dùng ở chế độ đăng nhập quên mật khẩu **và** mất mã khôi phục. Dùng chung công cụ HTML "Quản trị giấy phép HAK" (không cần sửa HTML); app báo mã ứng dụng `com.hakgroup.xuathang`.

## Luồng
1. Màn đăng nhập → **Quên mật khẩu?** → **Khôi phục bằng giấy phép HAK**. App tạo yêu cầu `HAK4.…` (mỗi lần mở là một yêu cầu mới, yêu cầu cũ hết tác dụng) và hiện mã.
2. Người dùng gửi mã yêu cầu cho HAK. HAK dán vào HTML cấp phép, kiểm tra **Ứng dụng** = `com.hakgroup.xuathang`, chọn ngày hết hạn, bấm **Tạo mã và file HAK**, gửi lại mã `HAKA4.…` và file `.haksetup`.
3. Người dùng nhập mã `HAKA4.…`, chọn file `.haksetup` và mật khẩu mới. App kiểm tra: chữ ký Ed25519 của HAK trên mã và trên file, file thuộc đúng yêu cầu đang chờ, yêu cầu còn chờ (tối đa 7 ngày), đúng ứng dụng và đúng mã máy của bản cài, giấy phép còn hạn (`expiresAt`). Hợp lệ thì đặt mật khẩu mới, ghi nhật ký `AUTH_RESET_BY_LICENSE`, giữ nguyên tài khoản, dữ liệu và mã khôi phục. Cặp mã và file đã dùng không dùng lại được.

## Thiết lập một lần
Trong HTML cấp phép bấm **Tải khóa công khai để đóng bộ cài** để lấy `HAK-PublicKey.jwk`, rồi dán nội dung vào `app/js/recovery-key.js`:
```js
window.HAK_RECOVERY_PUB = { kty: 'OKP', crv: 'Ed25519', x: '…' };
```
Đây là khóa công khai (đã dùng chung cho các app HAK). Khóa riêng chỉ nằm trong HTML cấp phép của HAK. Khi chưa có khóa công khai, nút vẫn hiện nhưng báo chưa dùng được.

## Định dạng
- Yêu cầu: `HAK4.` + base64url(JSON `{product, machine (16 byte), nonce (16 byte), key (32 byte)}`).
- Mã trả lời: `HAKA4.` + base64url(chữ ký Ed25519 trên `hak-unlock-v4\n` + yêu cầu).
- File `.haksetup` (`haksetup-ed25519-v4`): `body` (JSON gồm `request`, `issuedAt`, `expiresAt`, …) và chữ ký Ed25519 trên `hak-setup-v4\n` + `body`. Hạn dùng chỉ có trong file này, nên app bắt buộc phải có cả hai.

## Giới hạn
"Đúng máy" nghĩa là đúng bản cài này (mã máy lưu trong cấu hình đăng nhập), không gắn phần cứng. Kiểm tra chạy ở trình duyệt (cần Chrome/Edge hỗ trợ Ed25519, như chính HTML cấp phép) nên chỉ bảo vệ trước người quên mật khẩu, không chống được người có quyền sửa tệp app. `tools/license-issuer-sim.cjs` chỉ mô phỏng HTML cấp phép để kiểm thử.
