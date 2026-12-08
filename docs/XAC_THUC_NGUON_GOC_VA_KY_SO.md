# Hai lớp tin cậy bộ cài — tách riêng (chưa xin ký, chưa phát hành)

| | Attestation nguồn gốc (provenance) | Ký số Windows (Authenticode) |
|---|---|---|
| Trả lời | EXE này do workflow nào, từ commit nào, trên runner nào | Nhà phát hành là ai; SmartScreen/UAC tin tưởng thế nào |
| Công cụ | `actions/attest-build-provenance` (đã thêm vào `build-setup.yml`, `continue-on-error`) | Chứng thư mã hóa ký (OV/EV) + `signtool` |
| Kiểm | `gh attestation verify <exe> -R saoluucvhak-pixel/HAK_XUATHANG_APP` | `Get-AuthenticodeSignature`; SmartScreen trên Windows 10 thật |
| Trạng thái | Đã chuẩn bị workflow; CHƯA chạy trên ứng viên (không dựng lại để giữ nguyên EXE đã kiểm); nếu kho/gói không hỗ trợ thì step báo lỗi mềm và kết quả là NOT_RUN | CHƯA có chứng thư; CHƯA xin ký; EXE hiện không ký ⇒ SmartScreen có thể cảnh báo |
| Cần người có thẩm quyền | Bật tính năng nếu gói yêu cầu | Chủ sở hữu quyết định mua/cấp chứng thư và nơi giữ khóa (không đưa khóa lên GitHub) |

Quy tắc: attestation không thay cho ký số và ngược lại; không PASS SmartScreen nếu chưa thử trên Windows 10 thật. Khi chốt ứng viên 2.28.0: ghim SHA nguồn mới, dựng lại `publish=false`, chạy attestation + verify trên đúng EXE đó, rồi mới (nếu được duyệt) ký số; mọi ca QA lặp lại trên đúng EXE đó, không chuyển PASS từ EXE cũ.
