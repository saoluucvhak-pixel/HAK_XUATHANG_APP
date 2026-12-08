# Bộ kiểm thử nâng cấp trên Windows 11 cách ly — V2.28.0

Mục đích: chứng minh trên máy Windows 11 thật (hoặc VM) rằng bộ cài ứng viên V2.28.0 nâng cấp đúng từ bộ cài production **2.27.1 đã kích hoạt giấy phép**, giữ dữ liệu, tài khoản, giấy phép và phạm vi công ty.
**Không đưa lên GitHub/Issue/PR/artifact:** mã yêu cầu `HAK4.…`, mã cấp phép `HAKA4.…`, tệp `.haksetup`, khóa, vault, mật khẩu thật, ảnh chụp có chứa các thứ đó. Các tệp JSON do bộ kịch bản tạo chỉ có tên, kích thước, SHA-256 và số bản ghi.

## 0. Máy thử
- Windows 11 (build ≥ 22000), tài khoản Windows thường (không cần quản trị; bộ cài cài vào `%LOCALAPPDATA%`). Khuyến nghị VM (Hyper-V/VMware/VirtualBox) để quay lại bằng snapshot.
- Tạo snapshot **`00-sach`** khi máy chưa cài gì của HAK. Không dùng máy nghiệp vụ, không có dữ liệu thật.
- Cần Internet chỉ để tải bộ cài 2.27.1 (hoặc chép sẵn bằng USB).

## 1. Cài bản production 2.27.1 (bản "trước")
1. Tải `HAK_QuanLyXuatHang_Setup_v2.27.1.exe` từ GitHub Release v2.27.1.
2. Kiểm hash: `(Get-FileHash .\HAK_QuanLyXuatHang_Setup_v2.27.1.exe -Algorithm SHA256).Hash` phải là `069FD7BB5DD32B1B65D1C73598CEDDB0DA9EC5F6BD788C1064D93556DB4A5C98` (2.551.897 byte).
3. Chạy bộ cài, **chọn "Bỏ qua" hoặc tạo tài khoản quản trị thử** (tên + mật khẩu thử, ghi lại để đăng nhập sau). Mở app.
4. Tạo **hồ sơ thử** (dữ liệu giả): vài khách hàng, vài hồ sơ/chứng từ, ít nhất 2 công ty nếu bản có nhiều công ty. Ghi lại vài con số để so sánh bằng mắt (số hồ sơ, tên một chứng từ).

## 2. Kích hoạt giấy phép (cần người có thẩm quyền cấp phép)
1. Trong app, mở màn kích hoạt giấy phép: app hiện **mã yêu cầu `HAK4.…`** của máy này.
2. Gửi mã đó qua kênh riêng (không phải GitHub) cho người cấp phép; họ trả lại **mã `HAKA4.…`** và **tệp `.haksetup`**.
3. Nhập mã và chọn tệp trong app. Thấy công ty được kích hoạt, ngày hết hạn đúng.
4. Mở `Cài đặt` → xác nhận có giấy phép; thử ghi một hồ sơ (phải được).

## 3. Chụp bản "trước"
Trong PowerShell (thư mục chứa bộ kịch bản này), khi app đã **đóng**:
```powershell
.\Get-Snapshot.ps1 -Label before -OutDir C:\HAK-Evidence
```
Sau đó tạo snapshot VM **`10-2.27.1-da-kich-hoat`** (để lặp lại bước 4–5 nhiều lần).

## 4. Nâng cấp lên bộ cài ứng viên 2.28.0
Lấy bộ cài ứng viên và `SHA256SUMS.txt` từ link tôi gửi (kiểm hash trước khi chạy). Làm lần lượt, mỗi kịch bản quay về snapshot `10-…` trước khi làm kịch bản kế:
- **4a. App đã đóng:** chạy bộ cài (đè lên bản cũ).
- **4b. App đang mở (HAKDocs đang chạy):** để app mở, chạy bộ cài; bộ cài phải tự dừng HAKDocs của thư mục này và nâng cấp được, không báo lỗi tệp bị khóa.
- **4c. Hủy giữa chừng:** chạy bộ cài rồi bấm Hủy ở bước đầu; bản 2.27.1 phải còn dùng được.
- **4d. Gỡ rồi cài lại:** gỡ cài đặt, cài lại bản 2.28.0; dữ liệu trong `%LOCALAPPDATA%\HAK_XUATHANG\data` phải còn.

## 5. Chụp bản "sau" và so sánh
```powershell
.\Get-Snapshot.ps1 -Label after -OutDir C:\HAK-Evidence
.\Compare-Snapshots.ps1 -OutDir C:\HAK-Evidence
```
Mọi dòng phải "ĐẠT" (phiên bản đổi, `hak.db` còn, số bản ghi từng bảng không giảm, BouncyCastle có mặt).

## 6. Kiểm bằng tay sau nâng cấp (đánh dấu PASS/FAIL, chụp màn hình không chứa mã)
| # | Việc | Kỳ vọng |
|---|---|---|
| 1 | Mở app lần đầu sau nâng cấp | Hiện đăng nhập; **không** thấy dữ liệu nghiệp vụ trước khi đăng nhập |
| 2 | Đăng nhập bằng tài khoản cũ (mật khẩu cũ) | Vào được; vai trò đúng như trước; không được nâng quyền |
| 3 | Công ty được phép | Chỉ thấy công ty có giấy phép và được cấp cho tài khoản |
| 4 | Đổi công ty A → B → C → A | Dữ liệu từng công ty đúng; quay lại A thấy dữ liệu A |
| 5 | Ghi một hồ sơ mới | Được (còn hạn); hồ sơ còn sau khi đóng/mở lại |
| 6 | Sao lưu trong app | Tạo được tệp sao lưu; mở xem trước được |
| 7 | Khôi phục bản sao lưu vừa tạo (tài khoản quản trị, nhập mật khẩu xác nhận) | Thành công, dữ liệu đúng; tài khoản/giấy phép không mất |
| 8 | Xuất báo cáo/Excel, in chứng từ (xem trước/PDF) | Đúng dữ liệu công ty đang làm việc |
| 9 | Tài khoản không phải quản trị: **Đổi mật khẩu** | Thành công; đăng nhập lại bằng mật khẩu mới; mật khẩu cũ bị từ chối |
| 10 | Đăng xuất rồi đăng nhập lại | Bình thường; phiên cũ không dùng được |
| 11 | Nhập sai mật khẩu 5 lần | Bị khóa tạm; mở lại app vẫn còn khóa; hết ~30 giây đăng nhập lại được |
| 12 | Đóng/mở lại app, khởi động lại máy | Dữ liệu, tài khoản, giấy phép còn |
| 13 | Gỡ cài đặt (giữ dữ liệu) rồi cài lại 2.28.0 | App chạy lại, dữ liệu còn |

## 7. Gửi lại cho tôi
Nén thư mục `C:\HAK-Evidence` (chỉ có `snapshot-before.json`, `snapshot-after.json`, kết quả `Compare-Snapshots.ps1` và ảnh chụp màn hình đã kiểm không có mã/khóa/mật khẩu) và điền bảng mục 6. Tôi đưa kết quả vào hồ sơ nghiệm thu cùng SHA-256 của EXE đã dùng.

## 8. Hoàn tác
Quay máy ảo về snapshot `00-sach`. Không có gì cần dọn trên máy khác.
