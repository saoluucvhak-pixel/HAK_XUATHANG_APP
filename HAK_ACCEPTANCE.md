# Nghiệm thu Xuất hàng 2.28.0

Chuẩn áp dụng là [HAK Master V4.0](HAK_MASTER_V4.0.md). Hệ thống dùng chung một kho và kiểm phạm vi công ty ở HAKDocs theo ngoại lệ B1 đã duyệt. Không bật Recovery mới trong bản này.

## Đợt hardening native / múi giờ (đang nghiệm thu)

Nhánh `codex/v4-native-license-and-tz-hardening` tạo từ `origin/main` SHA `f070eb28f90ed577e08b01b68f2f14a38c1a7e72`. PR [#99](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/pull/99) vẫn mở trên SHA `3484c73f19667755d4d60ac59c79b3c38779293f`; push CI và PR CI đều đạt (PR run `48499940000`, attempt 2), chưa có review và trạng thái merge là `CLEAN`. Merge chưa được phép theo manifest. Giữ nguyên Product ID `com.hakgroup.xuathang`, giao thức HAK4/HAKA4, public key production và trạng thái OFF của HAK_RECOVERY_V1. Đã sửa ngày địa phương, URL cập nhật chỉ nhận HTTPS từ repo chuẩn, xác thực MaHS 10 chữ số giữ số 0 đầu, tiến triển LastSeen với dung sai rollback 300 giây, khóa đăng nhập kèm retryAfter/Retry-After, và chặn reparse point trong đường dẫn tải.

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

## Dọn 9 nhánh remote cũ

Đã đối chiếu với `main` tại `ca93a7f`. Tag được đề xuất trỏ tới `origin/handoff/v33-consolidated-20261202` chỉ bao phủ năm trong sáu nhánh bàn giao. `handoff/license-center-rc1` và hai nhánh `native-credential-*` còn commit ngoài cả tag đề xuất lẫn `main`. Các PR #91–#93 đang dùng ba nhánh native. Trước khi dọn toàn bộ, cần lưu các đầu nhánh còn riêng và xử lý ba PR đó. Chưa tạo tag hoặc xóa nhánh trong đợt này.

Các lệnh dưới đây đối chiếu lại dữ liệu trước khi xóa. Bước xóa sẽ dừng nếu còn đầu nhánh chưa được lưu hoặc còn PR đang mở.

```bash
set -euo pipefail
git fetch --prune origin '+refs/heads/*:refs/remotes/origin/*'
archive=archive/handoff-v33-20261202
git tag -a "$archive" origin/handoff/v33-consolidated-20261202 -m "HAK V3.3 handoff"
git push origin "refs/tags/$archive"

branches=(
  hak/v2.28.0-native-credential-store
  hak/v2.28.0-native-credential-validation
  hak/v2.28.0-native-login-core
  handoff/acceptance-execution-v1-20261201
  handoff/data-ownership-v1-20261201
  handoff/license-center-rc1
  handoff/o04-recovery-20261202
  handoff/v33-consolidated-20261202
  handoff/xuathang-v33-acceptance-20261201
)
open_refs="$(gh pr list --state open --limit 100 --json headRefName,baseRefName --jq '.[]|.headRefName,.baseRefName')"
leases=()
refs=()
for branch in "${branches[@]}"; do
  tip="$(git rev-parse "refs/remotes/origin/$branch")"
  if printf '%s\n' "$open_refs" | rg -Fxq "$branch"; then
    printf 'Còn PR mở dùng %s\n' "$branch" >&2
    exit 1
  fi
  if ! git merge-base --is-ancestor "$tip" origin/main &&
     ! git merge-base --is-ancestor "$tip" "$archive"; then
    printf 'Còn commit riêng trên %s\n' "$branch" >&2
    exit 1
  fi
  leases+=("--force-with-lease=refs/heads/$branch:$tip")
  refs+=(":refs/heads/$branch")
done
git push --atomic "${leases[@]}" origin "${refs[@]}"
```
