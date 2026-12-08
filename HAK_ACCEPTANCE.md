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

## Bộ cài đã đối chiếu

- Phiên bản `2.28.0`. SHA dựng `f112152aadf183320d7612efc3c329f6de2748d3`. Các commit sau SHA dựng chỉ bổ sung công cụ kiểm thử và hồ sơ.
- EXE `HAK_QuanLyXuatHang_Setup_v2.28.0.exe`, 5.170.570 byte. SHA-256 `cf64953b7ede6cd7c55347c31080ed23f85683f2686c340e9b9cffad16270683`. Đã tải lại ZIP, tính lại SHA-256 và đối chiếu `BUILD_INFO.json` và `SHA256SUMS.txt`. [Artifact 16209602986](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48150778226/artifacts/16209602986)
- Windows runner đã đạt cài sạch, gỡ/cài lại, nâng cấp từ EXE phát hành 2.27.1, từ chối cài vào thư mục không hợp lệ và cài lùi giữ bản ghi thử, databaseId và tính toàn vẹn SQLite. [Run 48150778226 · job 147777015718](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48150778226/job/147777015718)
- Kiểm thử độc lập bằng cách đọc lại kết quả xuất từ mã ứng viên: 879 unit test, 27 ca nghiệm thu phát hành và ca đối chiếu màn hình/Excel/Word/PDF đã đạt cục bộ. Nghiệp vụ BKLS đối chiếu đủ số phiếu, tổng và từng xe. Rà trực quan 12 mẫu PDF A4 trên 24 trang. Hai mẫu biên bản giữ chữ ký trên trang nội dung và BKLS từng xe giữ mỗi xe một trang. Máy giải mã đúng 5 QR trong nhóm mẫu hiện hành. Ca quét giấy bằng điện thoại chưa chạy.
- Kết luận CI của nhánh tích hợp và nhật ký từng job nằm ở [checks của PR #95](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/95/checks). Repository công khai. Workflow dựng ghi artifact và không đăng GitHub Release. Bộ cài chỉ dành cho phân phối nội bộ.
