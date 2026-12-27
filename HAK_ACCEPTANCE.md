# Nghiệm thu Xuất hàng 2.28.5

Chuẩn áp dụng là [HAK Master V4.0](HAK_MASTER_V4.0.md).

## Đã phát hành 2.28.5

[PR #114](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/114) sửa HAKDocs tự tắt sau 24 giờ khi mở lại app và số BKLS gợi ý khi sang năm mới. [PR #115](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/115) nâng phiên bản và ghim bộ cài.

| Bằng chứng | Kết quả |
|---|---|
| Commit dựng | `b225cedc017289aff392a99856b43faf29406cc2` |
| Artifact | [Run 52039214406 · artifact 17947980402](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/52039214406/artifacts/17947980402) |
| EXE | `HAK_QuanLyXuatHang_Setup_v2.28.5.exe`, 5187777 byte, SHA-256 `9099627934ef86a89efb80aa9f1e197e82574a42860167bd945ccafc0ece3687` |
| Windows runner | Cài mới, nâng cấp từ 2.28.4, xử lý lỗi cài, gỡ và quay về 2.28.4 đã đạt. Ca quay về giữ dữ liệu, định danh SQLite và kiểm tra toàn vẹn. |
| Kiểm artifact | [Run 52039532302](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/52039532302) đạt. |
| Kiểm native trên EXE đã ghim | [Run 52039534300](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/52039534300) đạt. |
| Nâng cấp từ 2.27.1 đã kích hoạt | [Run 52039536071](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/52039536071) đạt. |
| HAK quality | PR #115 [Run 52041089282](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/52041089282) và main [Run 52043638672](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/52043638672) đều đạt 5/5. |
| Phát hành | [Release v2.28.5](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/releases/tag/v2.28.5) qua [Run 52046137931](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/52046137931). Tag trỏ `3799939003cc3f713539dc76fa6f8fd592d4f9b2`. Đã tải lại EXE và đối chiếu SHA-256 với bản ghim. |

### Nghiệm thu thực địa còn lại

- [ ] Quét QR BKLS trên bản giấy A4 bằng điện thoại và đối chiếu thông tin chủ lâm sản.
- [ ] Chạy `ownership-inventory` trên bản sao dữ liệu thật của từng công ty.

## Đã phát hành 2.28.4

[PR #111](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/111) sửa tổng khối lượng khi nhập Excel và cách đối chiếu, ghi nhật ký khi lập lại BKLS. [PR #112](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/112) đồng bộ phiên bản và ghim bộ cài.

| Bằng chứng | Kết quả |
|---|---|
| CI sửa lỗi #111 | [Run 50678172896](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/50678172896) đạt 5/5. |
| Commit dựng | `faa8b7d1c9d08f808b4ca1266a04e19a812707f3` |
| Artifact | [Run 50752098947 · artifact 17417071330](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/50752098947/artifacts/17417071330) |
| EXE | `HAK_QuanLyXuatHang_Setup_v2.28.4.exe`, 5186556 byte, SHA-256 `0778266a381553ee2c38d76d3ab62e55921615811e56c923824fc41bb2a0dcd4` |
| Windows runner | Cài mới, nâng cấp từ 2.28.3, xử lý lỗi cài, gỡ và quay về 2.28.3 đã đạt. Ca quay về giữ dữ liệu, định danh SQLite và kiểm tra toàn vẹn. |
| Kiểm artifact | [Run 50752499573](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/50752499573) đạt. |
| Kiểm native trên EXE đã ghim | [Run 50752506001](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/50752506001) đạt. |
| Nâng cấp từ 2.27.1 đã kích hoạt | [Run 50752511863](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/50752511863) đạt. |
| HAK quality | PR #112 [Run 50752504575](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/50752504575) và main [Run 50753427849](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/50753427849) đều đạt 5/5. |
| Phát hành | [Release v2.28.4](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/releases/tag/v2.28.4) qua [Run 50756829502](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/50756829502). Tag trỏ `00c29334f665452b5a8dbc71f707d52dfde1e2f6`. Đã tải lại EXE và đối chiếu SHA-256 với bản ghim. |

Chuẩn áp dụng là [HAK Master V4.0](HAK_MASTER_V4.0.md). Hệ thống dùng chung một kho và kiểm phạm vi công ty ở HAKDocs theo ngoại lệ B1 đã duyệt. Không bật Recovery mới trong bản này.

## Đã phát hành 2.28.3

[Release v2.28.3](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/releases/tag/v2.28.3) đã công bố. Tag `v2.28.3` trỏ `3bbdac5389fa0798d2235546a326f0fee1c4eb68` trên `main` (merge commit của [PR #109](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/109)). Bộ cài được đăng bằng nút **Đăng bản cài đã ghim**, [Run 49948006144](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49948006144). Digest của tệp EXE trên Release là `sha256:b4ea3b8901dc064a03e066b74e2d8ca78bf7bfac17a35f627c8359e690e8182e`, 5186167 byte, khớp bản đã ghim và kiểm. HAK quality trên `main` sau gộp: [Run 49944469084](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49944469084) đạt.

Không sửa hay đăng đè tag và Release `v2.28.2`, `v2.28.3`.

### Nghiệm thu thực địa còn lại (ngoài CI)

Chủ repo xác nhận hai mục sau trên bản 2.28.3 rồi chuyển `status` trong `HAK_IMPLEMENTATION_MANIFEST.json` sang `DONE`.

- [ ] Quét QR BKLS trên bản giấy A4 bằng điện thoại: in Word/PDF BKLS tổng và từng xe từ bản 2.28.3, quét bằng điện thoại, đối chiếu số BKLS, tên và địa chỉ chủ lâm sản.
- [ ] Chạy `ownership-inventory` trên dữ liệu thật: chạy trên bản sao dữ liệu thực tế của từng công ty, xác nhận không có hồ sơ lệch chủ sở hữu hoặc sai phạm vi công ty.

## Ứng viên 2.28.3 (bằng chứng trước khi đăng)

[PR #109](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/109) nâng phiên bản lên 2.28.3 để đóng gói sửa của [PR #108](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/108): bảng điều khiển không còn báo trùng số BKLS khi một lần lập gộp nhiều đợt, chỉ báo khi cùng số BKLS của cùng công ty được dùng ở từ hai lần lập khác nhau (so không phân biệt hoa/thường, khoảng trắng), và lập lại BKLS gộp nhiều đợt không còn hỏi trùng với chính nó. Mã ứng dụng chỉ đổi số phiên bản so với `main` `78f4c6f`.

| Bằng chứng 2.28.3 | Kết quả |
|---|---|
| Commit dựng | `baea724df739f0e602c10ff614bf4bf4063a7ec8` |
| Artifact | [Run 49938564103 · artifact 17063997099](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49938564103/artifacts/17063997099) |
| EXE | `HAK_QuanLyXuatHang_Setup_v2.28.3.exe`, 5186167 byte, SHA-256 `b4ea3b8901dc064a03e066b74e2d8ca78bf7bfac17a35f627c8359e690e8182e` |
| Kiểm artifact | [Run 49939002922](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49939002922) đạt. |
| Kiểm EXE đã ghim | [Run 49939005800](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49939005800) đạt ở lần chạy lại thứ 2. Lần 1 dừng ở `tools/e2e-native-account-switch.cjs`, bước đăng xuất khi đang ghi (phiên vẫn trả 200 thay vì 401 ngay sau khi về màn hình đăng nhập); bản này không đổi mã đăng xuất hay HAKDocs. |
| Nâng cấp production | [Run 49939009023](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49939009023) đạt nâng cấp từ 2.27.1 đã kích hoạt. |
| Dựng bộ cài | Bước thử cài, nâng cấp từ 2.28.2 và gỡ trong run dựng đạt. |
| HAK quality | Đạt trên PR #109 (10/10: [Run 49940720647](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49940720647), [Run 49940726786](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49940726786)). |

Không kiểm tay trên máy Windows thật cho bản này; mọi kiểm thử ở trên là CI với dữ liệu giả.

PR #109 đã gộp bằng merge commit `3bbdac5`, giữ commit dựng `baea724` là tổ tiên của `main`.

## Đã phát hành 2.28.2

[Release v2.28.2](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/releases/tag/v2.28.2) đã công bố. Tag `v2.28.2` trỏ `838db865e505b70e1a5d6f663afd93ef349e35d4` trên `main` (merge commit của [PR #106](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/106)). Bộ cài được đăng bằng nút **Đăng bản cài đã ghim**, [Run 49065568352](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49065568352). Digest của tệp EXE trên Release là `sha256:8bf90cedf283b681948479c74146a04a3b524bde28a8e8e87799e3be2772f60c`, 5185692 byte, khớp bản đã ghim và kiểm. HAK quality trên `main` sau gộp: [Run 49062822286](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49062822286) đạt.

Không sửa hay đăng đè tag và Release `v2.28.1`, `v2.28.2`.

Hai mục nghiệm thu thực địa chuyển sang bản 2.28.3 (xem mục trên).

## Ứng viên 2.28.2 (bằng chứng trước khi đăng)

[PR #106](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/106) gom các yêu cầu SQLite chỉ đọc (`/db/query`, `/db/check`, `/db/status`) vào một danh sách dùng chung trong `storage.js` và tách giao diện lịch tự sao lưu SQLite cùng dải nhắc sao lưu sang `app/js/backup-schedule-ui.js`. Retry cho `/db/status` (commit `a555b9b`) đã có trên `main` từ PR #99; PR này thêm test cho đường đọc và đường ghi không thử lại.

| Bằng chứng 2.28.2 | Kết quả |
|---|---|
| Commit dựng | `fc5846fae459d719ed29470ea4a5a14997b4f14d` |
| Artifact | [Run 49059952328 · artifact 16653417250](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49059952328/artifacts/16653417250) |
| EXE | `HAK_QuanLyXuatHang_Setup_v2.28.2.exe`, 5185692 byte, SHA-256 `8bf90cedf283b681948479c74146a04a3b524bde28a8e8e87799e3be2772f60c` |
| Kiểm artifact | [Run 49060232203](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49060232203) đạt. |
| Kiểm EXE đã ghim | [Run 49060234761](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49060234761) đạt. |
| Nâng cấp production | [Run 49060237297](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49060237297) đạt nâng cấp từ 2.27.1 đã kích hoạt. |
| HAK quality | Đạt trên PR #106 (10/10: [Run 49060838409](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49060838409), [Run 49060842970](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49060842970)), gồm `e2e:sqlite-backup`, `e2e:backup-ui`, `e2e:backup-ui-sqlite`. |

Linux trên `fc5846f`: `node tools/check.cjs`, format và lint đạt. Unit 910 đạt ở UTC và Asia/Ho_Chi_Minh; 3 bài QR BKLS cần Chromium chạy trong CI.

PR #106 đã gộp bằng merge commit `838db86`, giữ commit dựng `fc5846f` là tổ tiên của `main`.

## Đã phát hành 2.28.1

[Release v2.28.1](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/releases/tag/v2.28.1) đã công bố; bản mới nhất hiện là 2.28.2. Tag `v2.28.1` trỏ `4c4c70f20da80dc60567150dafd2795676a09f00` trên `main`, sau khi gộp [PR #103](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/103) và [PR #104](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/104). Bộ cài được đăng bằng nút **Đăng bản cài đã ghim**, [Run 49056826440](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49056826440). Digest của tệp EXE trên Release là `sha256:3adbd5784d9652b35ff56fd16f021e00a7d4458c2a001660aece0a407b1b5001`, khớp bản đã ghim và kiểm.

Không sửa hay đăng đè tag và Release `v2.28.1`.

Hai mục nghiệm thu thực địa chuyển sang bản 2.28.2 (xem mục trên).

## Ứng viên 2.28.1 (bằng chứng trước khi đăng)

[PR #100](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/100) tách kiểm đường dẫn ghi khỏi kiểm tệp hiện có, cập nhật SHA-256 và đồng bộ phiên bản. Nhánh `claude/phat-hanh-2.28.1` gộp PR #100 với `main` sau hai đợt rà soát 12/2026 ([PR #101](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/101), [PR #102](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/102)) và dựng lại bộ cài. Bản dựng trước từ `e616c28` không dùng để phát hành.

| Bằng chứng 2.28.1 | Kết quả |
|---|---|
| Commit dựng | `69e86d83bd443604ffbc3d0eb3d87e9135ce62a3` |
| Artifact | [Run 49046192581 · artifact 16647297851](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49046192581/artifacts/16647297851) |
| EXE | `HAK_QuanLyXuatHang_Setup_v2.28.1.exe`, 5183471 byte, SHA-256 `3adbd5784d9652b35ff56fd16f021e00a7d4458c2a001660aece0a407b1b5001` |
| Build Windows | Đạt biên dịch, native self-test, NSIS /WX, cài sạch, nâng cấp từ 2.28.0 chính thức, cài lùi và gỡ. |
| Kiểm artifact | [Run 49046369404](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49046369404) đạt đối chiếu EXE, phiên bản, commit, byte và SHA-256. |
| Kiểm EXE đã ghim | [Run 49046371120](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49046371120) đạt cài và kiểm nghiệp vụ/native trên đúng EXE. |
| Nâng cấp production | [Run 49046372906](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/49046372906) đạt nâng cấp từ 2.27.1 đã kích hoạt trên đúng EXE. |
| HAK quality | Đạt trên PR #103 (10/10) và trên `main` sau gộp. |

Linux trên `69e86d8`: `node tools/check.cjs`, format và lint đạt. Unit 901 đạt; 3 bài QR BKLS cần Chromium không chạy được cục bộ và chạy trong CI. Dựng portable và quét 131 tệp đạt.

## Bằng chứng lịch sử của PR #99

[PR #99](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/99) đã gộp vào `main` tại `f019a35`. Bảng sau lưu kết quả của ứng viên 2.28.0 để đối chiếu lịch sử.

| Kiểm tra | Kết quả |
|---|---|
| `node tools/check.cjs`, `npm run format:check`, `npm run lint` | Đạt cục bộ trên commit `0cba547dbaaec24217e4f3de3b8b45268009a873`; CI test matrix Node 20/22/24 cũng đạt trên `3de26dd`. |
| `node --test tests/*.test.cjs` | 892 đạt, 0 lỗi, 1 bỏ qua. |
| `TZ=Asia/Ho_Chi_Minh node --test tests/*.test.cjs` | 892 đạt, 0 lỗi, 1 bỏ qua. |
| `TZ=Asia/Ho_Chi_Minh npm run verify` | Đạt: check, format, lint, 892 test (1 bỏ qua), smoke. |
| `npm run quality` | Gate đạt: 0 lỗi, 0 cảnh báo; báo cáo `incomplete=true`. |
| `npm run release` / `npm run scan:release` | Bị sandbox từ chối khi chạy cục bộ; CI trên `3de26dd` đã chạy `npm run release` và `node tools/scan-release.cjs dist/app` thành công trên Node 20/22/24. |
| Build Windows + native self-test + NSIS + test cài/nâng cấp/gỡ | [Run 48470576656](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48470576656) đạt và tạo artifact; [accept-windows trên SHA `3de26dd`](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48487168916) đạt toàn bộ build/native/installer/Edge acceptance. Lượt build đầu 48470274122 phát hiện self-test registry dùng thời điểm cũ sau khi LastSeen đã tiến; đã sửa ở 0cba547. Một lượt acceptance trước đó bắt gặp test cũ kỳ vọng 401 cho tài khoản khóa; test đã đồng bộ contract 429 trong 3de26dd và chạy xanh. |
| Artifact QA | `HAK_QuanLyXuatHang_Setup_v2.28.0.exe`, 5,179,662 bytes, SHA-256 `20e1b17c0d84f45b54fa7fade13d8c2e9356a45261378fe013fbf3fb46170328`; HAKDocs SHA-256 `a5dfb5b3f958dcd363fe1ac96329bebc49a6087785e64eb7effdda20a16ac0c5`. Pin cập nhật trong `installer/qa-artifact-pin.json`. |
| `verify-build-artifact`, `verify-pinned-exe`, `upgrade-production` | Đạt sau cập nhật pin: [artifact verify 48485891866](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48485891866), [pinned EXE/native/license 48485892886](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48485892886), [production upgrade 48485892033](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48485892033). Upgrade từ 2.27.1, license thật và dữ liệu được xác minh thành công. Trên SHA `3484c73`: [push CI 48499933599](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48499933599) và [PR CI 48499940000](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48499940000), gồm `accept-windows`, smoke và Node 20/22/24, đều đạt. Attempt 1 của PR run gặp lỗi bài `e2e-company-scope` tại kiểm tra bộ lọc `BL-HAK` sau khi mở lại app; attempt 2 và push run đều đạt, không thay đổi mã/test. |
| License QA | Không có workflow riêng trong `.github/workflows`; 31 vector V4 và native license registry self-test đạt trong build. Pinned EXE QA chạy e2e native/license và production boundaries; workflow upgrade xác minh license production thật. |

Các PR cũ #91, #92, #93 đã đóng theo yêu cầu. Đã đối chiếu các commit còn riêng trên ba nhánh remote: `native-credential-validation` và `native-credential-store` có cùng một diff về retry lỗi mạng tạm thời cho thăm dò trạng thái SQLite; `native-login-core` không có diff so với `origin/main`. Hai review không phát hiện vấn đề hành vi/chuẩn mã và các test SQLite, archive, year-close được báo đạt. Thay đổi SQLite nằm ngoài phạm vi hardening native/múi giờ nên không gộp vào PR #99; giữ nguyên cả ba nhánh remote, không xóa.

| Tiêu chí V4.0 | Phạm vi và CI cần đối chiếu |
|---|---|
| TC01–TC06 | Nghiệp vụ xuất hàng và số liệu: `accept:release`, `e2e:customs`, `e2e:reports`, `e2e:carrier`, `e2e:excel-template`, `e2e:archive-ops`, `e2e:export-parity`. |
| TC07–TC08, TC27 | Mẫu in, khổ trang, nội dung, tiếng Việt và dấu: `accept:release`, `e2e:bkls-readback`, `e2e-native-bkls.cjs`, `ui-audit`. |
| TC09–TC13, TC16 | SQLite, chủ sở hữu, quyền, backup và khôi phục: `accept-windows`, bao gồm ca SQLite, backup sai databaseId, backup hỏng và phục hồi khi ngắt giữa chừng. |
| TC14–TC15, TC23–TC25 | `Build Windows setup` xác minh bộ cài phát hành 2.28.0 và chạy `installer/test-setup.ps1` trên EXE ứng viên. Kiểm giữ bản ghi SQLite, databaseId, lỗi cài, gỡ cài đặt và cài lùi. |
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
| Linux | Verify (888/888 và smoke), quality (0 lỗi, 0 cảnh báo, 0 vòng phụ thuộc), đóng gói portable và quét Recovery đều đạt. E2E issuer, backup-ui-sqlite, sqlite-backup, roles, license-multi, bkls-readback và gsync-parity đạt. UI audit 168 lượt, 0 lỗi script, 0 vi phạm. |
| verify-build-artifact | [48223605220](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48223605220) đạt. |
| upgrade-production | [48223612988](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48223612988) đạt nâng cấp 2.27.1 đã kích hoạt trên đúng EXE. |
| verify-pinned-exe | [48223609137](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48223609137) đạt trên đúng EXE. [48223712952](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48223712952) đạt ca nhập gói và khôi phục bằng quản trị phụ; bài đổi công ty phía sau bị timeout. [48225014063](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48225014063) đạt toàn bộ trên đúng EXE, gồm cả hai ca trong các phiên trình duyệt riêng. |
| Giấy phép với khóa QA | [48224777828](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/48224777828) đạt Windows native với khóa sinh riêng cho bài kiểm. Kiểm giới hạn đăng ký, lọc danh sách, gia hạn, hết hạn và sổ hỏng. |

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

## Đăng bản bằng nút trên Actions

Sau khi gộp và CI của `main` xanh, vào Actions, chọn **Đăng bản cài đã ghim**, bấm **Run workflow** trên nhánh `main` và gõ phiên bản. Workflow `publish-release.yml`:

- đọc `installer/qa-artifact-pin.json` và đòi phiên bản gõ vào khớp tệp ghim, `version.js` và `setup.nsi`;
- đòi lượt dựng ghim đạt, CI `quality.yml` của `main` đạt, và cả ba cổng `verify-build-artifact.yml`, `verify-pinned-exe.yml`, `upgrade-production.yml` có lượt đạt trên một commit thuộc `main` mang đúng tệp ghim này;
- tải đúng artifact, đối chiếu SHA-256, byte, commit và `BUILD_INFO.json`, kiểm mã ứng dụng không đổi sau commit dựng;
- dựng Release ở dạng nháp với `--target` là `main`, kiểm digest từng tệp, rồi mới công bố. Tag chỉ sinh ra khi công bố. Lỗi trước bước công bố thì bản nháp bị xóa, nên không còn tag hay nháp chặn lần chạy lại.

Workflow dừng nếu tag, Release hoặc bản nháp cùng tag đã có.

## Chốt phát hành 2.28.1 (đã thực hiện, giữ để tham khảo)

Đã đăng bằng nút trên Actions, Run 49056826440. Các lệnh dưới đây là cách làm tay tương đương lúc chuẩn bị.

Dùng phương thức **Create a merge commit** cho [PR #103](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/103) để commit dựng vẫn nằm trong lịch sử `main`. Chạy tại checkout của repo bằng Bash có `gh`, `jq` và `sha256sum`. Kho GitHub công khai nên bước chuyển bản nháp sang Release công bố bộ cài. Kiểm tra quyền phân phối trước khi thực hiện bước đó.

```bash
set -euo pipefail
repo=saoluucvhak-pixel/HAK_XUATHANG_APP
tag=v2.28.1
exe=HAK_QuanLyXuatHang_Setup_v2.28.1.exe
source=69e86d83bd443604ffbc3d0eb3d87e9135ce62a3
pr=103
sha=3adbd5784d9652b35ff56fd16f021e00a7d4458c2a001660aece0a407b1b5001
build=49046192581

git fetch origin refs/heads/main:refs/remotes/origin/main
main="$(git rev-parse origin/main)"
gh api "repos/$repo/pulls/$pr" --jq .merged | grep -Fx true
git merge-base --is-ancestor "$(gh api "repos/$repo/pulls/$pr" --jq .merge_commit_sha)" "$main"
git merge-base --is-ancestor "$source" "$main"
git diff --exit-code "$source" "$main" -- app installer/native installer/setup.nsi
gh run list --repo "$repo" --workflow quality.yml --commit "$main" --branch main --event push --limit 1 \
  --json conclusion,status --jq '.[0] | select(.status=="completed") | .conclusion' | grep -Fx success
test "$(git ls-remote --heads origin refs/heads/main | cut -f1)" = "$main"
test -z "$(git ls-remote --tags origin "refs/tags/$tag")"

dir="$(mktemp -d)"
gh run download "$build" --repo "$repo" --name HAK_QuanLyXuatHang_Setup --dir "$dir"
(
  cd "$dir"
  sha256sum --check SHA256SUMS.txt
  printf '%s  %s\n' "$sha" "$exe" | sha256sum --check -
  test "$(wc -c < "$exe" | tr -d ' ')" = 5183471
  jq -e --arg sha "$sha" --arg source "$source" --arg exe "$exe" --arg run "$build" \
    '.version=="2.28.1" and .commit==$source and .runId==$run and
     .installer.name==$exe and .installer.sha256==$sha and .installer.bytes==5183471' BUILD_INFO.json >/dev/null
)
printf '%s\n\nSHA-256: `%s`\n\nCommit dựng: `%s`. CI dựng: %s.\n' \
  'HAK Quản lý xuất hàng 2.28.1' "$sha" "$source" "$build" > "$dir/notes.md"
git tag -a "$tag" "$main" -m 'HAK Quản lý xuất hàng 2.28.1'
git push origin "refs/tags/$tag"
test "$(git ls-remote --tags origin "refs/tags/$tag^{}" | cut -f1)" = "$main"
gh release create "$tag" "$dir/$exe" "$dir/BUILD_INFO.json" "$dir/SHA256SUMS.txt" \
  --repo "$repo" --verify-tag --draft --title 'HAK Quản lý xuất hàng 2.28.1' --notes-file "$dir/notes.md"
for file in "$exe" BUILD_INFO.json SHA256SUMS.txt; do
  digest="sha256:$(sha256sum "$dir/$file" | cut -d ' ' -f1)"
  gh api "repos/$repo/releases" --jq '.[] | select(.tag_name=="v2.28.1" and .draft)' |
    jq -e --arg name "$file" --arg digest "$digest" \
      '.assets[] | select(.name==$name) | .state=="uploaded" and .digest==$digest' >/dev/null
done
gh release edit "$tag" --repo "$repo" --draft=false --latest
gh api "repos/$repo/releases/tags/$tag" --jq '{html_url,draft,assets:[.assets[]|{name,digest}]}'
```

## Lưu trữ và dọn bốn nhánh cũ

`native-login-core` là tổ tiên của `main`. Hai nhánh `native-credential-*` còn bốn commit riêng mỗi nhánh. `handoff/license-center-rc1` còn một commit riêng. PR #91–#93 đã đóng. Các lệnh sau ghim riêng đầu nhánh cần lưu, rồi kiểm tra trên GitHub trước khi xóa. Nếu đầu nhánh thay đổi hoặc có PR mở, lệnh dừng để đối chiếu lại.

```bash
set -euo pipefail
repo=saoluucvhak-pixel/HAK_XUATHANG_APP
gh api "repos/$repo/releases/tags/v2.28.1" --jq .draft | grep -Fx false
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
branches=(
  hak/v2.28.0-native-login-core
  hak/v2.28.0-native-credential-store
  hak/v2.28.0-native-credential-validation
  handoff/license-center-rc1
)
expected=(
  858fc5a82dcdcf98305f70c0b7c9d664247e5b2e
  7b5be8db3c81669f1e3eb65b8c773754ad82ae1b
  cd671e6deb1e2b5617bbfdcf6472307fd8669ac0
  96f586d3a4dc7095d9c88c856fd37451f52a8e7b
)
open_refs="$(gh pr list --repo "$repo" --state open --limit 100 --json headRefName,baseRefName --jq '.[] | .headRefName,.baseRefName')"
leases=()
deletes=()
for i in "${!branches[@]}"; do
  branch="${branches[$i]}"
  tip="$(git rev-parse "refs/remotes/origin/$branch")"
  test "$tip" = "${expected[$i]}"
  if grep -Fxq "$branch" <<< "$open_refs"; then
    printf 'Còn PR mở dùng %s\n' "$branch" >&2
    exit 1
  fi
  if ! git merge-base --is-ancestor "$tip" origin/main; then
    archive="archive/v2.28.1/${branch##*/}"
    remote="$(git ls-remote --tags origin "refs/tags/$archive^{}" | cut -f1)"
    if [[ -z "$remote" ]]; then
      git tag -a "$archive" "$tip" -m "Lưu đầu nhánh $branch"
      git push origin "refs/tags/$archive"
    fi
    test "$(git ls-remote --tags origin "refs/tags/$archive^{}" | cut -f1)" = "$tip"
  fi
  leases+=("--force-with-lease=refs/heads/$branch:$tip")
  deletes+=(":refs/heads/$branch")
done
git push --atomic "${leases[@]}" origin "${deletes[@]}"
for branch in "${branches[@]}"; do test -z "$(git ls-remote --heads origin "refs/heads/$branch")"; done
gh issue close 94 --repo "$repo" --reason completed
```
