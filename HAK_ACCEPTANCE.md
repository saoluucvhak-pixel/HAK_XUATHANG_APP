# Nghiệm thu Xuất hàng 2.28.0

Chuẩn áp dụng là [HAK Master V4.0](HAK_MASTER_V4.0.md). Hệ thống dùng chung một kho và kiểm phạm vi công ty ở HAKDocs theo ngoại lệ B1 đã duyệt. Không bật Recovery mới trong bản này.

| Tiêu chí V4.0 | Phạm vi và CI cần đối chiếu |
|---|---|
| TC01–TC06 | Nghiệp vụ xuất hàng và số liệu: `accept:release`, `e2e:customs`, `e2e:reports`, `e2e:carrier`, `e2e:excel-template`, `e2e:archive-ops`, `e2e:export-parity`. |
| TC07–TC08, TC27 | Mẫu in, khổ trang, nội dung, tiếng Việt và dấu: `accept:release`, `e2e:bkls-readback`, `e2e-native-bkls.cjs`, `ui-audit`. |
| TC09–TC13, TC16 | SQLite, chủ sở hữu, quyền, backup và khôi phục: `accept-windows`, bao gồm ca SQLite, backup sai databaseId, backup hỏng và phục hồi khi ngắt giữa chừng. |
| TC14–TC15, TC23–TC25 | `Build Windows setup` xác minh bộ cài phát hành 2.27.1 và chạy `installer/test-setup.ps1` trên EXE ứng viên. Kiểm giữ bản ghi SQLite, databaseId, lỗi cài, gỡ cài đặt và cài lùi. |
| TC17–TC22 | Khóa Ed25519 QA sinh trên runner. Kiểm kích hoạt, sửa chữ ký, hết hạn, định danh và bảo toàn sổ giấy phép. Mã thử khóa, tạo kho QA và mô phỏng lỗi chỉ biên dịch ở bản dựng QA. Job bộ cài kiểm không đóng các mã này. |
| TC26, TC28–TC30 | Đối chiếu CI, phiên bản, SHA nguồn, SHA-256 EXE và phạm vi đã kiểm trước khi bàn giao. |

Mốc lịch sử 2.28.0 trước đợt V4.0 ở [Issue #94](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/issues/94#issuecomment-7509382616). Chỉ sử dụng các kết quả lịch sử cho phần mã không thay đổi. Quét QR bản giấy là kiểm thử bổ sung. Microsoft SmartScreen và chữ ký Authenticode không phải cổng bắt buộc V4.0.

## Ứng viên siết quyền native và Google Sheet

Bổ sung quyền đăng ký và danh sách giấy phép, khóa đăng nhập theo tài khoản, kiểm quyền OCR và tạo thư mục, lịch sử tải theo tài khoản và công ty. Khôi phục và gói cấu hình báo khi bỏ qua Google Sheet do thiếu quyền. Quét giấy và backfill trên dữ liệu thực tế vẫn chưa có bằng chứng.

| Bằng chứng | Kết quả |
|---|---|
| Commit dựng | f68e854331462d93725cc129d34301e63122098b |
| Bộ cài | 2.28.0, 5.177.143 byte, SHA-256 `4007a0336c6d841e0392f4584bbec1d064262f9c40b6ab68c93edb999009b86b`. |
| Build Windows QA | [48223246533](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48223246533) đạt tự kiểm native, NSIS, cài sạch, nâng cấp và cài lùi. |
| Đối chiếu độc lập | Đã tải lại [artifact 16246067236](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48223246533/artifacts/16246067236), đối chiếu SHA-256 ZIP/EXE, BUILD_INFO, SHA256SUMS và pin. |
| Ba cổng đối chiếu đúng EXE | Đang chạy dưới cấu hình pin mới. |

Các bằng chứng lịch sử ở dưới thuộc các ứng viên trước.

## Bằng chứng lịch sử sau sửa tự sao lưu SQLite

| Bằng chứng | Kết quả |
|---|---|
| Commit dựng | d61470445b3624699a9d07ed26ab290f22763806 |
| EXE | HAK_QuanLyXuatHang_Setup_v2.28.0.exe, 5174663 byte, SHA-256 49db5a538c2d1a9e91d13aa3d461d8a0ed5069762f3329667d463604f92128a8 |
| Windows build QA | [48215317508](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48215317508) đạt tự kiểm native, dựng NSIS, cài sạch, nâng cấp 2.27.1, gỡ và cài lùi. |
| Đối chiếu độc lập | Đã tải lại [artifact 16242392893](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48215317508/artifacts/16242392893) và đối chiếu SHA-256 ZIP, EXE, BUILD_INFO, SHA256SUMS và pin. |
| Linux | verify 885/885 và smoke đạt. Quality 0 lỗi, 0 cảnh báo, 0 vòng phụ thuộc. UI audit 168 lượt, 0 lỗi script, 0 vi phạm. Quét portable và E2E tự sao lưu SQLite cũng đạt. |
| verify-build-artifact | [48215733148](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48215733148) đạt. Commit nguồn, phiên bản và SHA-256 khớp pin. |
| upgrade-production | [48215732848](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48215732848) đạt. Nâng cấp từ 2.27.1 đã kích hoạt và đối chiếu giấy phép, tài khoản, định danh và dữ liệu QA. |
| verify-pinned-exe | [48216021179](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48216021179) đạt. Cài sạch, kích hoạt, đăng nhập, chọn thư mục sao lưu mặc định, kiểm toàn vẹn, xoay vòng SQLite và giữ tệp ngoài danh sách trên đúng EXE. Các nhóm quyền, cách ly công ty, nghiệp vụ và BKLS cũng đạt. |
| accept-windows | Job [148001526949](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48215317361/job/148001526949) đạt trên commit dựng. |

## Bằng chứng hardening trước sửa tự sao lưu

| Bằng chứng | Kết quả |
|---|---|
| Commit dựng | `c19664d7d063ba596a84c31741b126304bd07eb9` |
| Bộ cài | `HAK_QuanLyXuatHang_Setup_v2.28.0.exe`, 5.174.654 byte, SHA-256 `9fb0178d25296f2230e96d516a8737c9c637899707f7ff9386f4b608ecebc18b` |
| Windows build QA | [48191707717](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48191707717) đạt cổng tự kiểm native, NSIS /WX, cài sạch, nâng cấp 2.27.1, gỡ và cài lùi, giữ dữ liệu thử và databaseId. |
| Đối chiếu độc lập | Tải lại [artifact 16230573759](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48191707717/artifacts/16230573759) và xác minh SHA-256 ZIP/EXE khớp GitHub, BUILD_INFO, SHA256SUMS và pin. |
| Linux | verify 885/885, quality 0 lỗi và 0 cảnh báo, quét gói portable đạt. E2E cấp phép, quyền, backup qua SQLite tham chiếu và đọc lại BKLS đạt. |
| verify-build-artifact | [48192260404](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48192260404) đạt. Commit nguồn, phiên bản và SHA-256 khớp pin. |
| verify-pinned-exe | [48192259966](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48192259966) đạt. Kiểm HAKDocs trên bộ cài đã ghim, cài sạch, tài khoản, quyền, chuyển công ty, nghiệp vụ và BKLS. Công cụ QA chỉ chuẩn bị tài khoản thử. |
| upgrade-production | [48192544093](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48192544093) đạt trên đúng artifact. Giữ giấy phép, dữ liệu và quyền khi nâng cấp từ 2.27.1 đã kích hoạt. Bằng chứng công khai chỉ gồm hash, số lượng và ID bản ghi thử. |
| HAK quality | [48191856766](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48191856766) đạt ba job Node và ca P0 qua HAKDocs Windows. Xem checks PR #97 để biết trạng thái toàn bộ workflow. |

Quét QR bản giấy và backfill trên dữ liệu thực tế chưa có bằng chứng. HAKR1 mặc định tắt.

## Bằng chứng bộ cài trước đợt hardening

- Phiên bản `2.28.0`. SHA dựng `f112152aadf183320d7612efc3c329f6de2748d3`. Các commit sau SHA dựng chỉ bổ sung công cụ kiểm thử và hồ sơ.
- EXE `HAK_QuanLyXuatHang_Setup_v2.28.0.exe`, 5.170.570 byte. SHA-256 `cf64953b7ede6cd7c55347c31080ed23f85683f2686c340e9b9cffad16270683`. Đã tải lại ZIP, tính lại SHA-256 và đối chiếu `BUILD_INFO.json` và `SHA256SUMS.txt`. [Artifact 16209602986](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48150778226/artifacts/16209602986)
- Windows runner đã đạt cài sạch, gỡ/cài lại, nâng cấp từ EXE phát hành 2.27.1, từ chối cài vào thư mục không hợp lệ và cài lùi giữ bản ghi thử, databaseId và tính toàn vẹn SQLite. [Run 48150778226 · job 147777015718](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48150778226/job/147777015718)
- Kiểm thử độc lập bằng cách đọc lại kết quả xuất từ mã ứng viên: 879 unit test, 27 ca nghiệm thu phát hành và ca đối chiếu màn hình/Excel/Word/PDF đã đạt cục bộ. Nghiệp vụ BKLS đối chiếu đủ số phiếu, tổng và từng xe. Rà trực quan 12 mẫu PDF A4 trên 24 trang. Hai mẫu biên bản giữ chữ ký trên trang nội dung và BKLS từng xe giữ mỗi xe một trang. Máy giải mã đúng 5 QR trong nhóm mẫu hiện hành. Ca quét giấy bằng điện thoại chưa chạy.
- Kết luận CI của nhánh tích hợp và nhật ký từng job nằm ở [checks của PR #95](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/95/checks). Repository công khai. Workflow dựng ghi artifact và không đăng GitHub Release. Bộ cài chỉ dành cho phân phối nội bộ.
