# Đối chiếu bằng chứng P0-3 — HAK_XUATHANG_APP 2.28.0 (PR #95)

Mã sản phẩm: `7c66954b18d59d258a7728ea0e5bf65d3bd42b92`. Commit đối chiếu CI: `de02b19a3b96ce9b016f55d884ea6fd744dc342d`. Phiên bản vẫn 2.27.1 theo thiết kế. Tài liệu này không nâng mã nào lên PASS; quyết định nghiệm thu thuộc chủ sở hữu và KCS độc lập.

## 1. Chạy thực tế trên `de02b19` (GitHub Actions)

| Run | Job | Kết quả |
|---|---|---|
| PR CI 47769365181 | accept-windows 146461883234, smoke 146461883150, test 18/20/22 | success |
| Push CI 47769359418 | accept-windows 146461864143, smoke 146461864169, test 18/20/22 | success |
| Verify artifact 47769359522 | verify | success |
| Build Setup 47767931286 (SHA 7c66954) | setup 146457333454, artifact 16037735147 | success |
| Nâng cấp 2.27.1 trên fixture 47767988417 | upgrade 146457517132, artifact 16037216294 | success (fixture, không phải production) |

Các dòng kết quả trong log job accept-windows 146461864143: `Tổng: 499 ca, 0 FAIL.`; `Đa công ty: 231 kiểm tra đạt.`; `Xuất BKLS Word/PDF trên ứng dụng thật qua phiên native: đạt toàn bộ.`; `Chuyển tài khoản qua giao diện: A→B→A, đổi công ty hak→dh→hak, đăng xuất khi đang ghi…`; `Đăng nhập native qua giao diện: … đổi A→B→A, đăng xuất thu hồi phiên …`.

## 2. Danh mục 499 ca KCS và 231 kiểm tra đa công ty

- Mã nguồn: `tools/e2e-native-kcs-adversarial.cjs` (khởi chạy bằng HAKDocs.exe thật, kho DPAPI giả, 3 công ty hak/dh/qn). Tổng 499 là số đếm lúc chạy; tệp có ~370 lệnh `T(...)` tĩnh, phần còn lại do vòng lặp tham số sinh ra (mỗi bảng × toán tử × vai trò). Nhóm tĩnh theo tiền tố tên ca: Dò tìm 32, Phiên 31, Owner 31, Truyền tải 30, L6 30, Native 30, Native tx 28, L3 20, L9 19, Chéo 13, Đọc 10, Nhật ký 9, GAP 6, Hợp lệ 6, Sao lưu 6, Quản trị 5, còn lại là ca đơn lẻ (xóa theo where, clear, ghi cột lạ, thao tác thiếu trường…).
- Đa công ty 231: `tools/e2e-native-multicompany.cjs` (A→B→C→A, thiếu owner/mâu thuẫn, gán owner, sao lưu, hoàn tác).
- Hạn chế trung thực: tệp không xuất danh sách 499 ca theo ID riêng; việc đối chiếu từng ca với danh sách chốt ban đầu dựa vào số đếm tổng của chương trình, không phải bản kê từng ca.

## 3. Nhóm kiểm thử → mã nguồn → bằng chứng

| Nhóm | Mã nguồn | Chạy ở |
|---|---|---|
| KCS đối kháng, phạm vi/ghi/xóa/clear/backup/quản trị tài khoản (L3/L6/L9, Sao lưu, Quản trị) | `tools/e2e-native-kcs-adversarial.cjs` | accept-windows, 499 ca 0 FAIL |
| Đa công ty 231 | `tools/e2e-native-multicompany.cjs` | accept-windows |
| BKLS Word/PDF, mẫu, templates.manage, hai công ty | `tools/e2e-native-bkls.cjs` | accept-windows |
| Chuyển tài khoản A→B→A, đổi công ty, đăng xuất khi đang ghi, thu hồi phiên | `tools/e2e-native-account-switch.cjs`, `tools/e2e-native-login.cjs` | accept-windows |
| Chuyển tài khoản từ 2.27.1 qua giao diện | `tools/e2e-native-enroll-ui.cjs` | accept-windows |
| Biên bản tàu Word/Excel/PDF, mẫu 3, mẫu 4, phân trang 4 trang, 140 dòng | `tools/accept.cjs` (npm run accept:release) | accept-windows; `tools/e2e-export-parity.cjs` (màn hình = Excel = Word = PDF) chạy ở job smoke |
| Gắn công ty cho đợt cân, đợt cũ không bị tự gán | `tests/batches-cid.test.cjs` (4 ca) | test Node 18/20/22 |
| Thăm dò trạng thái quá thời gian được thử lại | `tests/db-sqlite.test.cjs` | test Node 18/20/22 |

## 4. Bốn lỗi đã sửa ↔ kiểm thử hồi quy

| Lỗi | Sửa | Hồi quy |
|---|---|---|
| `/db/tx` thiếu key/row/table/op trả 500/400 | `installer/native/HakDb.cs` trả 400 | 4 ca "Thao tác … thiếu … → 400" trong KCS đối kháng |
| BKLS hak lẫn phiếu dh (quản trị chính) | `app/js/records.js` (`cid`), `app/js/main.js` (chỉ nạp đợt của công ty đang làm việc) | `tests/batches-cid.test.cjs`; bước 6 `tools/e2e-native-bkls.cjs` (60,00 tấn, không xe dh) |
| "Chuyển tài khoản qua giao diện" chập chờn | `app/js/storage.js` (thử lại thăm dò quá thời gian) + harness chịu tải lại trang | ca thăm dò quá thời gian trong `tests/db-sqlite.test.cjs`; `tools/e2e-native-enroll-ui.cjs` |
| `importFile` timeout | harness chờ "N xe · X tấn" | chính `tools/e2e-native-bkls.cjs` |

## 5. Bản ghi thiếu `cid`

- Không có di trú, không tự gán công ty. Đợt cũ chưa có `cid` giữ `cid = null` khi cập nhật thông số (kiểm bởi `tests/batches-cid.test.cjs`) và vẫn hiện cho mọi công ty của quản trị chính. Đợt đã có `cid` của công ty khác không bị đóng dấu lại.
- Xác minh nguồn gốc (mỗi đợt thuộc công ty nào) chỉ làm được trên bản sao production được phép bằng `ownership-inventory.cjs` (chỉ số đếm, chỉ đọc) — mục NOT_RUN số 3.
- `cid` là lọc bộ làm việc phía giao diện; ranh giới quyền do máy chủ thực thi (phạm vi phiên). Chính sách quản trị chính đọc mọi công ty được giữ nguyên.

## 6. Mục PARTIAL / NOT_RUN

- XH-06: thêm bằng chứng ngoài BKLS (mục 3); vẫn PARTIAL — còn đối chiếu đủ đơn vị MT/BDMT và các mẫu chứng từ khác.
- XH-13 (so sánh production vs candidate): chỉ có fixture; production NOT_RUN.
- XH-14 (cài đè production có giấy phép hợp lệ): NOT_RUN.
- XH-15: nâng từ NOT_RUN lên PARTIAL nhờ verify run 47769359522 (SHA-256/BUILD_INFO khớp); chưa có đối chiếu với bộ cài chính thức đã ký và xác nhận QA riêng.
- Lưu ý: ba mã XH-13/14/15 là mục cài đặt/production, không phải đơn vị tính/mẫu chứng từ; phần đơn vị tính và mẫu chứng từ nằm ở XH-02/XH-06/XH-09, hiện vẫn PARTIAL.

## 7. NOT_RUN — cần chủ sở hữu cung cấp điều kiện

1. Windows 10 QA thật: SmartScreen (ghi nhận trạng thái thật, không tắt bảo vệ), cài mới, đăng nhập/đăng xuất/đổi công ty, hộp thoại xác thực/giấy phép, dữ liệu và giấy phép sau mở lại.
2. Bản sao production 2.27.1 đã kích hoạt trên máy QA cô lập + kênh riêng cung cấp giấy phép: nâng cấp lên đúng EXE cuối, đối chiếu giấy phép/tài khoản/databaseId/hợp đồng/tờ khai/đợt/tệp, chủ sở hữu, tài liệu đã xuất, sao lưu/khôi phục/quay lui.
3. Cho phép chạy `ownership-inventory.cjs` (chỉ đọc) trên bản sao đó; chỉ báo số đếm determined/unknown/conflict.

Không dùng fixture thay thế production; không đưa bí mật cấp phép lên GitHub; không đổi Product ID/khóa cấp phép; Recovery/HAKR1/HAKRA1 production vẫn tắt.

## 8. Bàn giao delta P0-3 cho KCS độc lập

Phạm vi delta: `installer/native/HakDb.cs`, `app/js/records.js`, `app/js/main.js`, `app/js/storage.js`, `tools/e2e-native-bkls.cjs`, `tools/e2e-native-account-switch.cjs`, `tools/e2e-native-enroll-ui.cjs`, `tools/e2e-native-kcs-adversarial.cjs`, `tests/batches-cid.test.cjs`, `tests/db-sqlite.test.cjs`, `.github/workflows/quality.yml`. KCS xác nhận hoặc phản đối độc lập; tác giả không ký thay KCS. Tình trạng: **chưa có xác nhận KCS cho delta P0-3**.

## 9. Cập nhật sau `b9e3e87`

**BKLS bước 6 (lượt pull_request đỏ trên `7355a01`).** Nguyên nhân khả dĩ nhất theo bằng chứng log: log chỉ có `download.saveAs: Target page, context or browser has been closed` ở `tools/e2e-native-bkls.cjs` (trình nghe tải xuống) và mã thoát 1; không có dòng `✗` nào. Harness chờ tệp tải xuống bằng **sleep cố định 500 ms**; trên runner chậm, việc lưu tệp có thể chưa xong khi trình duyệt đóng → lời hứa bị từ chối làm sập tiến trình. Giả thuyết này **không được xác nhận**: lượt đỏ tiếp theo trên `65e02e8` (push, accept-windows job 146544768121) cho thấy nguyên nhân thật — xem đoạn dưới. Đã sửa: chờ đúng lúc mọi `saveAs` hoàn tất (không chờ giờ cố định), lỗi lưu được in rõ, lỗi kịch bản được ghi vào danh sách lỗi. Hồi quy = chính bước 6 và các bước xuất khác của `tools/e2e-native-bkls.cjs` chạy lại ở mọi lượt CI; nếu tái diễn, log sẽ in lỗi thật.

**`tools/ownership-inventory.cjs`** (chạy chỉ đọc trên bản sao được phép): đầu ra mặc định nay chỉ gồm **số lượng theo nhóm** (DETERMINED:<mã công ty>/UNKNOWN/CONFLICT/INHERITED) — không mã bản ghi, không tên, không băm; `--hash` (tùy chọn) mới thêm SHA-256 danh sách mã để đối chiếu hai lần chạy. Lỗi đọc tệp chỉ báo chung, không trích đoạn dữ liệu (thông báo của `JSON.parse` có thể chứa đoạn nội dung). Có ca kiểm thử xác nhận cả ba điểm. Chưa chạy trên dữ liệu production (NOT_RUN).

**Máy Windows 10 QA và kích hoạt production.** Chủ sở hữu xác nhận sẽ cấp mã phản hồi HAKA4 sau khi nhận mã yêu cầu HAK4 thật. Môi trường của agent là cloud Linux, không có máy tính nào được gắn (danh sách thư mục máy tính trống) và runner CI là tạm thời nên không thể giữ yêu cầu chờ phản hồi; do đó agent **không tự tạo được** mã yêu cầu thật. Cần chủ sở hữu/QA: cài đúng EXE cuối (kiểm SHA-256 theo Run 47767931286) trên máy QA, lấy mã yêu cầu từ cửa sổ kích hoạt, gửi qua kênh riêng cùng Product ID, tên pháp nhân thử và định danh cài đặt; không đưa lên GitHub. Ba điều kiện bên ngoài vẫn NOT_RUN.

**Nguyên nhân gốc BKLS bước 6 — ĐÃ CHỨNG MINH (log job 146544768121, commit `65e02e8`):** sau khi bấm Đăng xuất, `loginUi` chờ `#auPw` quá 30 giây; log cho thấy 401 `native-auth`/`no-session` trên `/db/tx` ("Không ghi được nhật ký thao tác") ngay sau khi phiên bị thu hồi. `logout()` thu hồi phiên rồi gọi `reloadAfterWrites`, hàm này chờ các lần ghi còn dở (bị 401 vĩnh viễn) tới hết hạn rồi báo "Chưa tải lại app" mà không tải lại → màn hình kẹt ở "Đang đăng xuất…". Đây là **lỗi sản phẩm**, không phải harness. Sửa `app/js/auth.js`: ghi nốt dữ liệu chờ khi phiên còn hợp lệ (≤ 8 s), sau đó thu hồi phiên và `location.reload()` thẳng. Hồi quy: bước 6 của `tools/e2e-native-account-switch.cjs` (thu hồi phiên ở nơi khác + còn ghi dở → vẫn về màn hình đăng nhập < 60 s). Vì mã sản phẩm đổi (`app/js/auth.js`), cần dựng lại Setup/nâng cấp/verify trên SHA mới trước khi nghiệm thu.

## 10. EXE dựng lại cho mã sản phẩm `fdf50ab269d1a9d972a56b24cb7af8375c770e91`

Mã sản phẩm cuối của P0-3 là `fdf50ab` (thêm `app/js/auth.js` so với `7c66954`). Các ID ở mục 1 cho Setup/nâng cấp (Run 47767931286, 47767988417) chỉ áp dụng cho `7c66954`; **EXE cuối phải dùng bộ dưới đây**:

| Hạng mục | Run | Job | Artifact |
|---|---|---|---|
| Build Windows Setup | 47802065761 | 146570386692 | 16051003046 (`HAK_QuanLyXuatHang_Setup`) |
| Nâng cấp từ 2.27.1 trên FIXTURE (không phải production) | 47802069834 | 146570400126 | 16051197846 (`upgrade-evidence`) |
| CI đầy đủ trên `fdf50ab` | PR 47798436083; push 47798422079, 47798415757 | — | cả 3 success (gồm hồi quy đăng xuất treo ở `tools/e2e-native-account-switch.cjs`) |

Kết quả `verify-build-artifact` cho Run 47802065761 chạy khi đẩy commit chứa tệp workflow đã cập nhật lên nhánh PR #95; kết quả ghi trên PR #95. Phiên bản vẫn 2.27.1.

## 11. P0-01 `PERMISSION_DENIED` — nguyên nhân, sửa, bằng chứng (mã sản phẩm `83cca17`, hồ sơ `31738d8`)

| Hạng mục | Nội dung |
|---|---|
| Đường mã | `HAK.Auth.authorize(perm)` (`app/js/auth.js`) → `HAK.Audit.log` → `/db/tx {op:'append', table:'audit_log'}` → `DataSession` (`installer/native/HAKDocs.cs`) → `BindAuditActor` ép actor/công ty theo phiên → `HakDb.Tx` |
| Tương quan | Mỗi lần từ chối có `seq` cục bộ ghi vào `after` (`perm=…; role=…; seq=N`), không chứa dữ liệu nhạy cảm; `HAK.Auth.denials()` trả `{seq,perm,logged}`; `auditSettled()` chờ mọi ghi nhật ký đang bay (dùng trước đăng xuất) |
| Phân biệt nhất quán cuối cùng với mất sự kiện | Trên đường không-native: mỗi `seq` có đúng 1 dòng, lặp 8 lần trong job smoke, không mất/trùng. Trên đường native: **mất sự kiện thật** — `DataSession` đòi `biz.write` cho mọi `/db/tx`, nên vai trò xem bị 403 `scope` khi ghi dòng từ chối (log CI job 146674474305) |
| Sửa | `DenialAuditOnly` (`HAKDocs.cs`): `/db/tx` chỉ gồm `append` vào `audit_log` với `action=PERMISSION_DENIED`, `entity=auth` (≤10 thao tác) chỉ cần quyền đọc; actor và `company_id` vẫn do phiên ép; mọi ghi khác của vai trò xem vẫn 403 |
| Kiểm thử âm/dương | 9 ca mới trong `tools/e2e-native-kcs-adversarial.cjs` (ghi từ chối được; không giả mạo actor; không giả mạo công ty — server ép `hak`; trộn với ghi khác → 403; action/entity khác → 403; del/clear/put nhật ký → 403) + khối từ chối của B trong `tools/e2e-native-account-switch.cjs` (đúng 1 dòng, `logged===true`) + 7 thao tác của `view` trong `tools/e2e-roles.cjs` |
| CI | Hồi quy: `cb24ac7` đỏ accept-windows ×3 (đúng lỗi trên); `83cca17` đỏ 1 ca KCS do kỳ vọng sai (server ép công ty chứ không từ chối — sửa kỳ vọng sang bất biến thật, KHÔNG nới yêu cầu); `31738d8`: accept-windows, smoke (gồm lặp roles ×8), test 18/20/22 đều success trên cả 3 lần chạy (PR + 2 push) |
| EXE dựng lại cho `31738d8` | Setup run 47844662219 / job 146717153151 / artifact 16069539265 (zip sha256 `32bee09a…692fd4`); EXE `HAK_QuanLyXuatHang_Setup_v2.27.1.exe` 5 157 656 byte, **SHA-256 `a70c86505c6635d898829e6a4198fb65c6d94ef23dfabcca5e81b36f7af7c613`**; HAKDocs.exe `994458422f78f0dcd29df14e0f9df4b5d0df3e9973684e9ca8a356aed2c86e50`; BUILD_INFO.commit = `31738d8…` |
| Nâng cấp fixture | run 47844667197 / job 146717167576 / artifact 16071108389 (fixture, không phải production) |
| Kiểm chứng artifact | run 47845014781 success: SHA-256 EXE khớp `SHA256SUMS.txt` và `BUILD_INFO.json`, commit khớp head_sha của run |

Hết hiệu lực các ID EXE ở mục 10 (`fdf50ab`): thay bằng mục 11 vì mã sản phẩm (C#) đã đổi. Phiên bản vẫn 2.27.1. Chưa chạy được: SmartScreen/Windows 10, nâng cấp từ production đã kích hoạt, tồn kho sở hữu trên bản sao production (NOT_RUN).

## 12. Vòng chỉ đạo P0 (run 47846721640 đỏ) — mã sản phẩm `beb5d9e63fb4dd164ea4ac39cedf553507cc7325`

**Nguyên nhân gốc lỗi `ERR_NO_BUFFER_SPACE` / `#btnLogout` quá 60 giây** (job 146724330313, tệp `tools/e2e-native-login.cjs:104`): một yêu cầu `POST /db/tx` ghi khóa kv "công ty gần nhất" bị hủy ở tầng truyền (Windows hết bộ đệm socket — lỗi tài nguyên runner, 14 yêu cầu `/db/` trong cả lượt nên không phải quá tải do test). Lỗi ứng dụng thật nằm ở cách xử lý: ghi bị hủy → `writeErrors` → `HAK.reloadAfterWrites` **không ném lỗi** mà chỉ báo toast và trả `false` → cổng đăng nhập không bao giờ nạp lại. Không có thao tác nào ghi lại hoặc thử lại.

| Hạng mục | Sửa | Kiểm thử |
|---|---|---|
| Truyền | `app/js/storage.js`: giao dịch chỉ gồm `put`/`del` khóa kv (lặp lại được) thử lại tối đa 3 lần khi lỗi truyền; `append`, bảng nghiệp vụ, giao dịch rỗng, `AbortError` KHÔNG thử lại; bộ đếm `HAK.Storage.netFaults` (không chứa dữ liệu) | `tests/db-sqlite.test.cjs` (ca mới): 2 lần hủy→thành công ở lần 3; 9 lần hủy→bỏ cuộc đúng 4 lần gọi; append/bảng nghiệp vụ/AbortError đúng 1 lần gọi; kết quả đúng 1 dòng |
| Giao diện | `app/js/config.js` (`set(..., {optional:true})`), `app/js/auth.js` (`rememberCompany` tùy chọn; `reloadResilient` đọc kết quả `reloadAfterWrites`, thử lại rồi nạp lại) | `tools/e2e-native-net-faults.cjs` trên HAKDocs.exe: 12 chu kỳ đăng nhập/đăng xuất (phiên cũ luôn chết), hủy có chủ đích 3 yêu cầu lần đầu, hủy kéo dài, 60 `/db/tx` đồng thời mỗi khóa bị hủy lần đầu (đủ 60, không mất, không trùng), `append` mất kết nối (không thử lại, không ghi trùng, phục hồi), 8 phiên song song, không rò kết nối (netstat ESTABLISHED ≤ trước) và không tăng số tiến trình HAKDocs |
| Chẩn đoán | `tools/e2e-native-login.cjs` in số kết nối TCP theo trạng thái và số tiến trình khi lỗi (không in token/mật khẩu) | — |

Lượt đỏ trung gian đã sửa đúng nguyên nhân, không nới kiểm thử: `3d25a27` (bộ đếm bị mất khi nạp lại trang → lưu vào sessionStorage), `6b75280` (`reloadAfterWrites` trả `false` chứ không ném → sửa vòng thử lại). CI xanh trên `beb5d9e`: HAK quality push 47858353640 + 47858358620, pull_request 47858372322 (accept-windows, smoke, test 18/20/22).

**Chứng từ (XH-13/14/15 theo mô tả chỉ đạo — lưu ý: ID XH-13/14/15 trong ma trận là tiêu chí nâng cấp/đối chiếu production/bộ cài chính thức, vẫn PARTIAL/NOT_RUN vì cần điều kiện ngoài; phần "đơn vị tính – mẫu chứng từ" được kiểm bằng các ca dưới)**
- Lỗi thật tìm thấy: `soThanhChu` đọc phần thập phân 1 chữ số thiếu "không" (12,05 thành "năm" = 12,5) và dùng phép làm tròn khác `formatSoVN`. Sửa `app/js/bkls.js` (đọc đúng chuỗi `toFixed(2)`). `tests/bkls-units-templates.test.cjs`: 2.200 cặp chữ/số với bộ đọc ngược độc lập; làm tròn sát .005; tổng 250 xe; quét 9 mẫu Word + mẫu BKLS + Mẫu 01: không có ghi chú kỹ thuật, AI, phiên bản phần mềm, trạng thái kiểm thử, bình luận Word; ca kiểm chứng ngược chứng minh máy quét bắt được vi phạm.

**Dừng tiến trình khi xuất (P0-04 cũ)**
- Lỗi thật tìm thấy: `SaveDownload` dùng `File.WriteAllBytes` ghi thẳng đè tệp đích (dừng giữa chừng để lại tệp cắt cụt mang tên chứng từ, hoặc mất bản trước). Sửa `installer/native/HAKDocs.cs`: `AtomicWriteFile` (tệp tạm cùng thư mục → Flush → kiểm kích thước + SHA-256 → `File.Replace`/`Move`; dọn `.part` mồ côi).
- `HAKDocs.exe --selftest-atomic-save` (chạy trong job accept-windows): tiến trình con tự `Kill` ở 5 điểm (trước tạo tệp, vừa tạo tệp tạm, giữa lúc ghi, trước thay thế, sau ghi trước khi báo thành công) × docx/pdf × (ghi đè bản cũ | tệp mới) = 20 kịch bản, mỗi kịch bản mở lại và xuất lại; kiểm mã thoát ≠ 0, tệp đích hoặc không có hoặc là bản cũ nguyên vẹn (SHA-256), `.part` không phải chứng từ, xuất lại đúng bản mới, SHA-256 đầu vào không đổi, `.part` được dọn, và tệp không được ghi vào lịch sử "đã lưu" khi dừng trước thông báo.
- Chưa kiểm: hộp thoại Lưu thật (cần phiên Windows tương tác); không thể dừng bằng mất điện; xuất nhầm công ty được chặn ở e2e BKLS đa công ty hiện có (`tools/e2e-native-bkls.cjs`, `tools/e2e-native-multicompany.cjs`), không thuộc lớp ghi tệp.

**EXE dựng lại cho `beb5d9e`** (C# đổi): Setup run 47865985265 / job 146792327258 / artifact 16081271524 (zip sha256 `a3884e47…a622b`); `HAK_QuanLyXuatHang_Setup_v2.27.1.exe` 5 160 971 byte, **SHA-256 `9067ca9b9830615ba276feb3cd8be8964175672d73a4f0e3c71f8d1793c2dd9c`**; HAKDocs.exe `49b295f32f56ea50b280a853871586eabe4a064a5376d1dd56f182e711aa3f72`; BUILD_INFO.commit = `beb5d9e…`. Nâng cấp FIXTURE: run 47865990201 / job 146792343388 / artifact 16079852946. Kiểm chứng artifact: run 47866475744 success (SHA-256 khớp `SHA256SUMS.txt` và `BUILD_INFO.json`). Các ID mục 11 (`31738d8`) hết hiệu lực. Attestation chuỗi cung ứng: workflow hiện KHÔNG tạo attestation (không có `attest-build-provenance`) → không thể xác minh, ghi NOT_RUN/chưa triển khai; bằng chứng hiện có là BUILD_INFO + SHA256SUMS + verify run.

Vẫn NOT_RUN (cần chủ sở hữu): SmartScreen Windows 10; nâng cấp từ production 2.27.1 đã kích hoạt → EXE cuối + rollback; inventory trên bản sao production; KCS độc lập ký.

## 13. Chốt P0: nhật ký từ chối quyền do HAKDocs tự tạo — mã sản phẩm `82c42746074df42868853840ed2091a08e68618f`

Bốn nhóm bằng chứng tách riêng (không gộp, không chuyển PASS giữa các nhóm):

| Nhóm | Nội dung | Trạng thái |
|---|---|---|
| A. CI tự động | push 47875359132, 47875366277; PR 47875381878 — accept-windows, smoke, test 18/20/22 xanh ×3 trên `82c4274` | ĐẠT |
| B. Windows QA tương tác có kích hoạt | SmartScreen, hộp thoại Lưu thật, nâng cấp từ 2.27.1 đã kích hoạt, phục hồi, cài lùi, inventory thật | NOT_RUN |
| C. Duyệt mẫu kế toán/pháp chế | nội dung số bằng chữ, mẫu in ký, ảnh nhúng (3 ảnh đã ghim SHA-256, chưa ai xem trực quan) | CHƯA DUYỆT |
| D. Phê duyệt ký số/phát hành | Authenticode `NotSigned`; chưa xin ký; chưa phát hành | CHƯA |

**Thay đổi (installer/native/HAKDocs.cs, class `DenialAudit`)**: HAKDocs tự dựng dòng `PERMISSION_DENIED` — thời điểm (đồng hồ máy chủ), người dùng, công ty, vai trò lấy từ phiên native; mã quyền chỉ nhận trong danh sách đóng (ngoài danh sách → `unknown`); mọi trường khác từ giao diện bị bỏ (`entity_id`, `before`, `reason`, `at`, `actor`, `company_id`). Giới hạn: 1 dòng / 60 giây / (người dùng, công ty, quyền), các lần lặp được đếm vào dòng kế tiếp (`repeats=N`); tối đa 120 dòng/giờ/người dùng; tối đa 10 sự kiện/yêu cầu. Từ chối phía máy chủ (`NativeCan`) tự ghi; giao diện chỉ *báo* từ chối UI. Lỗi ghi nhật ký không đổi kết quả từ chối. Giấy phép hết hạn/đồng hồ lùi: vẫn ghi sự kiện tối thiểu này, không cấp thêm quyền (mọi ghi khác vẫn bị chặn; công ty chưa có giấy phép vẫn bị từ chối).

**Kiểm thử**: `HAKDocs.exe --selftest-denial-audit` (đồng hồ giả lập: ghi hợp lệ, trường do máy chủ đặt, gộp, `repeats`, chuẩn hóa mã quyền/vai trò, giới hạn đúng 120/giờ, người dùng khác không ảnh hưởng, không cơ sở dữ liệu → không ném); `tools/e2e-native-kcs-adversarial.cjs` (ca P0-01 viết lại: 1 dòng do máy chủ dựng, trường tùy ý bị bỏ, `unknown`, gộp 30×10 sự kiện còn 1 dòng, 11 sự kiện bị từ chối, tổng ≤120, trộn/khác action/entity/del/clear/put đều 403, gửi lại put/del KV khi lần đầu đã áp dụng: 1 dòng, không phát sinh nhật ký thêm); `tests/db-sqlite.test.cjs` (put/del KV thử lại, append/bảng nghiệp vụ không); `e2e-native-account-switch.cjs` (đúng 1 dòng của B). Lỗi gặp và đã sửa trong lúc làm: `HakDb.Tx` chỉ nhận `object[]` (không nhận `List<object>`) và bài selftest giới hạn giờ tự sai (đồng hồ giả lập nhảy quá 1 giờ) — sửa kiểm thử đúng ý nghĩa, không nới.

**Chứng từ**: `soThanhChu` hỗ trợ tới `triệu tỷ` (trước đó từ 1 nghìn tỷ trở lên mất đơn vị); test số âm, trên một tỷ/nghìn tỷ, làm tròn. Bộ quét mẫu nay quét `w:t`/`w:instrText`/`w:delText`, đầu/chân trang, chú thích, `docProps`, `customXml`, tên liên kết `.rels`, cấm đối tượng nhúng/macro và ghim SHA-256 ảnh nhúng (BKLS `image1.jpeg` = `1156bdf2…`; Mẫu 01 `image1.jpeg` = `f34e9588…`, `hak-current-qr.jpeg` = `1156bdf2…`). Máy không đọc được nội dung ảnh ⇒ **cần KCS/kế toán xem trực quan 3 ảnh** (phạm vi: logo/QR); đổi ảnh làm test đỏ.

**Ghi nguyên tử**: `--selftest-atomic-save` thêm ca lỗi IO giữa chừng và trước thay thế (MÔ PHỎNG lỗi IO bằng ngoại lệ — **chưa phải đĩa đầy thật**), và ca tệp đích đang bị khóa (khóa thật bằng `FileShare.None`): bản cũ còn nguyên SHA-256, không còn `.part`, xuất lại thành công. Đã bỏ ca tự đúng (tautology) về "lịch sử đã lưu".

**A→B→C→A qua giao diện: CHƯA CHẠY** (fixture đăng nhập UI chỉ có 2 công ty); bằng chứng hiện có là mức API (`e2e-native-multicompany.cjs` mục 6).

**EXE ứng viên (nhãn 2.27.1, chỉ dùng đối chiếu QA)**: Setup run 47879797723 / job 146841132023 / artifact 16087865151 (zip `cfc80494…1c6b`); `HAK_QuanLyXuatHang_Setup_v2.27.1.exe` **SHA-256 `cfa725c5377a73392101a10af0b99d9e4506159e5a3d232bcce6b301fbe3aca1`**; HAKDocs.exe `46fdb7826207d01663124383b1b04c88702cf4f255cf33b5906bf08a7aee9455`; `BUILD_INFO.commit` = `82c4274…`. Fixture nâng cấp: run 47879803513 / job 146841148733 / artifact 16088030364. **Verify run 47880376238 (commit `7ba1d88`) thành công**: SHA-256 khớp `SHA256SUMS.txt` + `BUILD_INFO.json`; **attestation nguồn gốc xác minh ĐẠT** (`gh attestation verify`, attestation đăng tại `…/attestations/77638931`); Authenticode = `NotSigned`. Attestation và ký số là hai lớp riêng. Các ID mục 12 (`beb5d9e`) hết hiệu lực.

Khi chốt ứng viên 2.28.0: ghim SHA nguồn mới, dựng lại `publish=false`, chạy lại attestation + verify + các ca nhóm B trên đúng EXE đó; không chuyển PASS từ EXE này.

## 14. Ứng viên dựng lại sau sửa nhật ký từ chối quyền (nguồn a2dab30)

Mã C# đã đổi (DenialAudit tự ghi, hoàn tác chỗ giữ khi ghi lỗi), nên EXE ở mục 13 (82c4274) KHÔNG còn là ứng viên. Không chuyển kết quả cũ sang.

| Mục | Giá trị |
|---|---|
| Commit nguồn | `a2dab306207cddf6a99929757f7aa49fa655ff9e` |
| CI HAK quality (accept-windows: biên dịch C#, selftest native, e2e) | run 47950618926 – success (accept-windows job 147087432779) |
| Dựng bộ cài (nhãn 2.27.1, chỉ đối chiếu QA, không phát hành) | run 47953882134 / job 147098748762 / artifact 16118119789 |
| SHA-256 EXE bộ cài | `9b03169fdfd3352d81509c2c6dad089b464898d33323d5304bf0da77b34eb51d` |
| Nâng cấp từ fixture | run 47953884679 – success (artifact 16121197745) – KHÔNG phải bằng chứng production |
| Kiểm chứng artifact | run 47954211321 – SHA-256 khớp SHA256SUMS và BUILD_INFO; attestation nguồn gốc khớp; Authenticode `NotSigned` |

Còn NOT_RUN: Windows 10 QA kích hoạt thật, SmartScreen, hộp thoại Lưu, nâng cấp/cài lùi production, kiểm kê bản sao thật, A→B→C→A qua giao diện, xem ảnh nhúng bằng mắt, chữ ký KCS, duyệt mẫu kế toán/pháp chế, duyệt ký/phát hành.

## 15. Ca bổ sung trên Windows CI (nguồn 115bc80) và mức bằng chứng

Mốc đối chiếu 2.27.1 giữ nguyên: artifact 16118119789, SHA-256 `9b03169fdfd3352d81509c2c6dad089b464898d33323d5304bf0da77b34eb51d` (nguồn a2dab30). Đây là mốc ĐỐI CHIẾU, không phải ứng viên 2.28.0; không chuyển PASS giữa hai EXE. Khi chốt ứng viên 2.28.0 sẽ ghim SHA mới và chạy lại các ca phụ thuộc bộ cài.

### 15.1 Giấy phép hết hạn bằng hồ sơ QA + nhật ký từ chối
- Hồ sơ QA: giấy phép THỬ (khóa thử sinh tại chỗ, không phải khóa HAK), công ty `dh` hết hạn giữa phiên; tài khoản giả `qa_viewer` được cấp thêm `dh` chỉ trong bước này (`HAK_FIXTURE_VIEW_DH=1`, chỉ khi `HAK_NATIVE_TEST_FIXTURE=1`).
- Kiểm (`tools/e2e-native-license.cjs`, pha A): khi hết hạn — ghi nghiệp vụ bị 403 (quản trị, người xem); đọc/sao lưu vẫn mở; người xem báo từ chối → HAKDocs vẫn ghi đúng 1 dòng PERMISSION_DENIED (công ty `dh`, `at` do native đặt, không lấy `at=1` của giao diện); trộn nghiệp vụ vào đường nhật ký tối thiểu → 403 và không có bản ghi nghiệp vụ nào được thêm; chưa có giấy phép → người xem không đăng nhập được `dh`.
- Mức bằng chứng: CI Windows, HAKDocs.exe thật, giấy phép thử. KHÔNG phải giấy phép production.

### 15.2 Chuyển công ty qua giao diện
- `tools/e2e-native-ui-abca.cjs` (Edge, HAKDocs.exe thật, kho native giả 3 công ty). Hai lượt, KHÔNG gộp:
  1. Quản trị `qa_admin` (được cấp cả 3 công ty) chuyển hak→dh→qn→hak rồi hak→dh→hak: mỗi bước mã phiên mới, mọi mã cũ trả 401, công ty phiên khớp, mã cũ không còn trong bộ nhớ trình duyệt, bản nháp đúng nội dung, bản ghi vừa ghi thuộc đúng công ty đang chọn. Thiết kế đã duyệt: ĐỌC theo mọi công ty tài khoản được cấp (lần chạy đầu của ca này đã sai kỳ vọng “chỉ thấy công ty hiện hành” và được sửa theo thiết kế, không phải nới lỏng sản phẩm), GHI chỉ ở công ty đang chọn.
  2. Tài khoản một công ty `qa_a`→`qa_b`→`qa_c`→`qa_a` (đăng nhập/đăng xuất qua giao diện): mỗi tài khoản chỉ thấy dữ liệu công ty mình, không thấy bản ghi công ty khác, ghi chéo sang công ty khác không tạo bản ghi, phiên trước chết sau đăng xuất.
- Phạm vi: fixture giả; không thay Windows 10 QA kích hoạt.

### 15.3 Hai mức bằng chứng ghi riêng (tệp bị khóa ≠ đĩa đầy)
| Tình huống | Cách thực hiện | Mức bằng chứng |
|---|---|---|
| Tệp đích bị khóa | Khóa thật bằng hệ điều hành trên Windows (`FileShare.None`), chạy lưu | Thực: bản cũ còn nguyên (băm trước = sau) |
| Đĩa đầy | Mô phỏng: chèn `IOException` tại điểm ghi/thay thế | Mô phỏng: chỉ chứng minh xử lý lỗi và bản cũ nguyên vẹn; CHƯA phải đĩa đầy thật |

### 15.4 Ba hình mã QR trong mẫu — kết quả xem bằng mắt
Trích từ gói mẫu đóng sẵn (khớp SHA-256 đã ghim trong `tests/bkls-units-templates.test.cjs`):
| Hình | SHA-256 | Quan sát |
|---|---|---|
| BKLS `word/media/image1.jpeg` | `1156bdf2…e3c4` | Khung vuông họa tiết QR, ở giữa chữ “Mã QR⁽³⁾” (hình giữ chỗ theo mẫu, chú thích số 3) |
| Mẫu 01 `hak-current-qr.jpeg` | `1156bdf2…e3c4` | Cùng tệp với hình BKLS (trùng SHA-256) |
| Mẫu 01 `image1.jpeg` | `f34e9588…f7aa49` | Khung nhỏ cùng kiểu “Mã QR⁽³⁾” |
- Người xem: agent (ảnh đọc được bằng mắt, không có bộ giải mã QR trong môi trường). KHÔNG giải mã bằng máy, nên chưa khẳng định hình quét được; theo quan sát đây là hình giữ chỗ có chữ che giữa, không phải mã quét được. Việc quyết định giữ nguyên hay thay bằng mã thật thuộc kế toán/pháp chế/KCS — chưa được duyệt.
- Kiểm xuất (`tools/e2e-native-bkls.cjs`): Word xuất từ dữ liệu mẫu còn ảnh cùng SHA-256 và được tham chiếu; PDF bản in có ≥ 1 ảnh.

## 16. Nhóm Windows 10 QA cách ly — BLOCKED_ENV

Gộp thành MỘT phiên: SmartScreen mặc định; cài 2.27.1 chính thức đã kích hoạt (snapshot); nâng cấp tương tác và silent lên ứng viên 2.28.0 đã chốt; hộp thoại Lưu chứng từ; phục hồi; cài lùi; kiểm kê chỉ đọc trên bản sao dữ liệu được phép (SHA-256 trước/sau, chỉ số đếm). Kịch bản chuẩn bị sẵn: `tools/qa-inventory-readonly.ps1`, `docs/YEU_CAU_HO_TRO_PRODUCTION_VA_BAN_GIAO_KCS.md`.

| Nhóm | Trạng thái | Lý do |
|---|---|---|
| SmartScreen thực tế | BLOCKED_ENV | Không có máy Windows 10 QA cách ly gắn với phiên này |
| Nâng cấp từ 2.27.1 đã kích hoạt (tương tác/silent) | BLOCKED_ENV | Cần máy QA + bản đã kích hoạt |
| Cài lùi / phục hồi | BLOCKED_ENV | Như trên |
| Hộp thoại Lưu chứng từ | BLOCKED_ENV | Cần giao diện Windows thật |
| Kiểm kê chỉ đọc bản sao | BLOCKED_ENV | Cần bản sao dữ liệu được phép trên máy QA |

Việc duy nhất sẽ nhờ anh Khôi khi phiên đã sẵn sàng: cấp mã phản hồi HAKA4 cho mã yêu cầu HAK4 do máy QA tạo (qua kênh riêng, không qua GitHub). Chưa nhờ vì chưa có máy QA và chưa chốt ứng viên 2.28.0. Không dùng máy vận hành.

## 17. Rà soát lỗ hổng thư viện (`unzipper`, `glob`, `exceljs` và liên quan)

**Kết luận có bằng chứng: trong repo này KHÔNG có `unzipper`, `glob`, `archiver`, `archiver-utils`, `zip-stream`, `rimraf` trong cây phụ thuộc npm, và `exceljs` không phải gói npm.** Hai advisory nêu trong chỉ đạo không áp dụng cho repo này ở HEAD `67a9ca9`; tôi KHÔNG thay đổi phụ thuộc để “chữa” một lỗi không tồn tại. Nếu cảnh báo đến từ nguồn khác (repo/PR khác, công cụ quét ngoài), cần cung cấp advisory ID/đường dẫn tệp để đối chiếu.

| Kiểm tra | Kết quả |
|---|---|
| `npm ci` + `npm audit` (lockfile `c9528f71…d9c5`) | 0 lỗ hổng (info/low/moderate/high/critical = 0); cây prod = 1, dev = 127 |
| `npm ls exceljs unzipper glob archiver archiver-utils zip-stream rimraf` | rỗng (không gói nào) |
| `package-lock.json` chứa các gói trên | Không (kiểm trong `tests/zip-hostile.test.cjs`) |
| `exceljs` | Bản dựng trình duyệt NHÚNG `app/libs/exceljs.min.js` (“ExcelJS 19-10-2023”, = 4.4.0), SHA-256 `7e49da68…42c9`; bản dựng này không chứa `unzipper`, `archiver-utils`, `rimraf`, `glob@` (kiểm tự động); `npm audit` không thấy được nhưng không có đường vào của các advisory trên |
| JSZip | v3.10.2 nhúng (đã vá CVE-2021-23413, CVE-2022-48285), SHA-256 `7f839b2d…2c1` |
| SheetJS | 0.20.3 nhúng (đã vá CVE-2023-30533, CVE-2024-22363), SHA-256 `cc015130…6f41` |
| Giải nén ZIP ra đĩa theo tên mục | Không có mã nào (quét tĩnh `ExtractToDirectory`, `extractAllTo`, `unzipper`, `adm-zip`, `Expand-Archive`…); `installer/native/build.ps1` chỉ trích đúng một mục theo tên cố định tới đường dẫn cố định |

**Việc đã làm (commit sau mục này):**
1. Cổng CI mới: `npm audit --audit-level=high` trong job test (không tắt, không hạ mức).
2. `tests/zip-hostile.test.cjs` (7 ca): ZIP thô có tên `../`, `../../`, tuyệt đối, `C:\`, `..\`, UNC, Unicode, 300 ký tự, lồng 200 cấp, ký tự NUL; chặn cứng mọi lệnh ghi đĩa trong lúc đọc (0 lần ghi, không tạo tệp ở thư mục tạm, không có `../evil.txt`); ZIP hỏng/cắt cụt → báo lỗi tiếng Việt và vẫn đọc được tệp tốt sau đó; giới hạn kích thước/tổng; trùng tên mục; ghim mã băm các thư viện nhúng để đổi là phải rà soát lại.
3. **Phát hiện thật từ test đối kháng và đã sửa:** khi không có mục `HAK_SaoLuuToanBo.json`, bộ đọc sao lưu (`backup.js`) và `migrate-ui.js` lấy “mục `.json` đầu tiên” bất kể tên, có thể nhận mục tên `\..\x.json`/`C:\x.json`/`/x/…`. Nay chỉ nhận mục có tên an toàn (`Util.isSafeZipEntryName`: không `..`, không tuyệt đối/ổ đĩa/UNC, không `\`, không ký tự điều khiển, ≤255). Đây vẫn chỉ là đọc trong bộ nhớ (không có đường ghi đĩa), tức là gia cố phòng thủ chiều sâu.
4. JSZip 3.10.2 tự làm sạch `../` khi đọc; test xác nhận không thành phần `..` nào tới mã ứng dụng.

**Không thay đổi:** `package.json`, `package-lock.json`, `app/libs/*` (SHA-256 như trên) ⇒ kết quả Excel trước/sau nâng cấp phụ thuộc là đồng nhất vì không có nâng cấp; các ca Excel hiện có (`e2e-excel-template`, `e2e-import-*`, export parity, 871 unit test) tiếp tục chạy trong CI. Trạng thái: PASS (npm audit, ZIP đối kháng — unit, Node 18/20/22 chờ CI). Việc kiểm Excel “trước/sau nâng cấp” = NOT_APPLICABLE (không có nâng cấp). Excel tệp lớn đa công ty trên EXE mới: sẽ chạy cùng bộ CI khi dựng ứng viên mới.

## 18. Ứng viên dựng lại sau rà soát phụ thuộc (nguồn 4882e44)

Mã đổi sau mục 14 (a2dab30): `backup.js`, `migrate-ui.js`, `util.js` (tên mục ZIP an toàn), e2e giấy phép/chuyển công ty/BKLS-QR, CI. Vì vậy EXE mục 14 KHÔNG còn là ứng viên; mốc đối chiếu 2.27.1 (artifact 16118119789, SHA-256 `9b03169f…eb51d`) giữ nguyên chỉ để so sánh.

| Mục | Giá trị |
|---|---|
| Commit nguồn | `4882e4419c2bcbaf2639bf992dc4c18a8c7fac59` |
| Lockfile `package-lock.json` SHA-256 | `c9528f71f42ae1a867ef0cffa0b7e51bc9d1535249847733f35def628145d9c5` (không đổi) |
| CI HAK quality (push) | run 47968394600 – 5/5 job success (accept-windows 147147911229, smoke, test 18/20/22) |
| Dựng bộ cài (publish=false, nhãn 2.27.1 trong BUILD_INFO) | run 47968855876 / job 147149492082 / artifact 16127456092 |
| SHA-256 EXE | `0c2813ac1cc91f9209d6c24716753a617ce25cea7dac7ae3bcee545438df5caa` |
| Nâng cấp từ fixture | run 47968859487 – success (artifact 16127337265) – KHÔNG phải bằng chứng production |
| Kiểm chứng artifact | run 47971655960 – SHA khớp SHA256SUMS + BUILD_INFO, BUILD_INFO.commit = head_sha, attestation khớp, Authenticode `NotSigned` |

Ghi chú CI: lượt 6e45c9d (accept-windows) đỏ vì `net::ERR_NO_BUFFER_SPACE` ở `e2e-month-backup`; lượt 67a9ca9 và 4882e44 xanh sau khi thêm chẩn đoán TCP + chờ TIME_WAIT. Chẩn đoán cho thấy ~240–580 kết nối TIME_WAIT, 1 LISTENING, không có ESTABLISHED tồn đọng; NGUYÊN NHÂN GỐC CỦA LẦN ĐỎ ĐÓ CHƯA ĐƯỢC XÁC ĐỊNH (lỗi tài nguyên runner nghi vấn). Không gọi là đã sửa.


## 19. Ứng viên có mã QR sinh từ dữ liệu thật (nguồn 5e8a12f)

Mã sản phẩm đổi: `app/js/qr.js` (mới), `app/js/bkls.js`, `app/index.html`. Theo quy tắc “đổi mã ⇒ dựng lại”, dựng lại và ghim SHA mới; **không chuyển PASS từ EXE `0c2813ac…` sang EXE này**.

| Mục | Giá trị |
|---|---|
| Quyết định nghiệp vụ | Nội dung QR = Số BKLS, Tên chủ lâm sản, Địa chỉ chủ lâm sản (chủ lâm sản chỉ định) |
| Commit nguồn | `5e8a12f2b2fa5591537ef8db322455487dd66242` |
| CI HAK quality (push) | run 47978455641 – 5/5 job success (accept-windows 147181619201, smoke, test 18/20/22); run 47978452364 (lượt push trùng) accept-windows + test success |
| Dựng bộ cài (publish=false) | run 47978467237 / job 147181663623 / artifact 16132235349 |
| SHA-256 EXE | `9d97b7ed01ba27274423be9422565b451c6d33a0d568b3968563df457b7b13e2` |
| Nâng cấp từ fixture | run 47978470000 – success (job 147181674564) – KHÔNG phải bằng chứng production |
| Kiểm chứng artifact | run 47979015293 – SHA khớp SHA256SUMS + BUILD_INFO, BUILD_INFO.commit = 5e8a12f, attestation khớp, Authenticode `NotSigned` |

Bằng chứng QR trên ứng dụng thật (accept-windows, `tools/e2e-native-bkls.cjs`): Word có đúng 1 QR được tham chiếu; QR giải mã (bộ giải mã độc lập) = Số BKLS `001/2026/BKLS` + tên + địa chỉ in trên văn bản; PDF in có 1 QR giải mã đúng như Word. Máy phát triển thêm: Word→PDF→ảnh A4 300 dpi, 4/4 trang giải mã khớp, số trang không đổi.

Còn NOT_RUN: quét bằng điện thoại/đầu đọc thật; xác nhận ánh xạ “địa chỉ chủ lâm sản” = địa chỉ công ty bên xuất và định dạng nội dung (kế toán/pháp chế); KCS độc lập.

## 20. Ứng viên hiện hành sau sửa nội dung QR (nguồn 99631cb)

Sửa: QR lấy đúng tên/địa chỉ chủ lâm sản ĐANG IN trên bản (cấu hình trống thì dùng dòng của mẫu, không để trống). Đổi `app/js/bkls.js` ⇒ dựng lại; **EXE `9d97b7ed…` (mục 19) bị thay thế, không dùng**.

| Mục | Giá trị |
|---|---|
| Commit nguồn | `99631cbe9ef49cb31fc86b3f27495308d529282a` |
| CI HAK quality | push 47986194166 (5/5: accept-windows 147207125646, smoke, test 18/20/22), push 47986190682, PR 47986200476 – success |
| Dựng bộ cài (publish=false) | run 47986192984 / job 147207128173 / artifact 16135221491 |
| SHA-256 EXE | `394bcff0d5b80f25afcddaa48c08046d6a76b65b84df28fc6e5a8ee5ea30d364` |
| Nâng cấp từ fixture | run 47986196138 – success (job 147207137661) – không phải bằng chứng production |
| Kiểm chứng artifact | run 48001004515 – SHA khớp SHA256SUMS + BUILD_INFO, BUILD_INFO.commit = 99631cb, attestation khớp, Authenticode `NotSigned` |

Test mới: cấu hình không có tên/địa chỉ chủ ⇒ QR = đúng dòng “Tên chủ lâm sản(4)/Địa chỉ(6)” in từ mẫu (`tests/bkls-qr-export.test.cjs`, ca 4). Còn NOT_RUN như mục 19.
