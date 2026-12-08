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

**Trạng thái ứng viên đã cập nhật:** chờ CI và bộ cài trên SHA mới.
