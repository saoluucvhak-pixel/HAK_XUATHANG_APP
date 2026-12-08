# Yêu cầu hỗ trợ production duy nhất và bàn giao KCS độc lập — HAK_XUATHANG_APP 2.28.0

Mã sản phẩm kiểm chứng: `82c42746074df42868853840ed2091a08e68618f` (phiên bản vẫn 2.27.1). Không chứa bí mật cấp phép; không gửi mã yêu cầu/phản hồi qua GitHub, PR hay log CI.

## A. Một yêu cầu hỗ trợ production (chủ sở hữu cung cấp một lần)
1. Máy Windows 10 QA tương tác (có người ngồi trước màn hình, SmartScreen mặc định bật).
2. Bản production 2.27.1 chính thức cài sẵn hoặc cài theo quy trình hợp lệ trên máy đó.
3. Mã yêu cầu HAK4 sinh từ chính cửa sổ kích hoạt của máy QA, gửi qua kênh riêng cùng Product ID, tên pháp nhân thử và định danh cài đặt; chủ sở hữu trả mã phản hồi HAKA4 và `.haksetup` qua cùng kênh riêng.
4. Bản sao dữ liệu production được phép kiểm thử (chỉ đọc cho inventory) hoặc dữ liệu QA.
5. EXE cuối: `HAK_QuanLyXuatHang_Setup_v2.27.1.exe`, SHA-256 `cfa725c5377a73392101a10af0b99d9e4506159e5a3d232bcce6b301fbe3aca1` (Setup run 47879797723, artifact 16087865151, attestation đã xác minh; chỉ để đối chiếu QA); người nhận tự tính lại SHA-256 trước khi chạy.

## B. Việc thực hiện khi có đủ điều kiện (giữ NOT_RUN đến lúc có bằng chứng)
1. SmartScreen: chạy EXE tải về trên máy QA, ghi nhận cảnh báo/xác nhận thực tế (EXE chưa ký số).
2. Kích hoạt production 2.27.1 bằng HAKA4; ghi số tài khoản, công ty, giấy phép, số bản ghi từng bảng (đếm, không xuất dữ liệu).
3. Nâng cấp lên EXE cuối: đối chiếu tài khoản, công ty, giấy phép, dữ liệu, mẫu, cấu hình trước/sau (XH-13/XH-14).
4. Sao lưu rồi khôi phục; rollback về 2.27.1: đối chiếu dữ liệu và giấy phép (XH-14).
5. `node tools/ownership-inventory.cjs <bản sao>` chỉ đọc (mặc định chỉ đếm; `--hash` chỉ khi cần); ghi SHA-256 tệp nguồn trước/sau.
6. Đối chiếu bộ cài chính thức/QA riêng (XH-15).

## C. Bàn giao KCS độc lập (không ký thay KCS)
Phạm vi cần kiểm: (1) lỗi đăng nhập native/CI (`tools/e2e-native-net-faults.cjs`, `tools/e2e-native-login.cjs`, unit `tests/db-sqlite.test.cjs`); (2) quyền và audit `PERMISSION_DENIED` (`tools/e2e-roles.cjs`, `tools/e2e-native-kcs-adversarial.cjs`, `tools/e2e-native-account-switch.cjs`); (3) BKLS Word/PDF và số bằng chữ (`tools/e2e-native-bkls.cjs`, `tests/bkls-units-templates.test.cjs`); (4) ghi chứng từ nguyên tử và dừng tiến trình (`HAKDocs.exe --selftest-atomic-save`); (5) chuyển tài khoản/công ty và A→B→C→A (`tools/e2e-native-account-switch.cjs`, `tools/e2e-native-multicompany.cjs`); (6) ownership inventory (`tools/ownership-inventory.cjs`, `tests/ownership-inventory.test.cjs`); (7) backup/restore; (8) EXE cuối, BUILD_INFO, SHA-256, verify run 47880376238.

Bằng chứng: `docs/DOI_CHIEU_BANG_CHUNG_P0-3.md` mục 11–13; CI `82c4274` (push 47875359132, 47875366277; PR 47875381878).

Trạng thái trung thực: PASS mức CI/fixture cho các nhóm (1)–(6); PARTIAL cho EXE cuối (chưa có attestation, chưa ký số); NOT_RUN cho SmartScreen, nâng cấp từ production đã kích hoạt, rollback, inventory trên bản sao production, hộp thoại Lưu thật, và chữ ký KCS.
