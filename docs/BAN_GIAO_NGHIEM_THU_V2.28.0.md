# Biên bản bàn giao nghiệm thu HAK_XUATHANG_APP v2.28.0

**Trạng thái: PARTIAL.** Dừng ở candidate theo yêu cầu chủ dự án. Tiếp tục lúc **04:43 ngày 03/12/2026, giờ Việt Nam (UTC+7)**.

## Cập nhật 03/12/2026

- Run 46978960702 xanh 5/5 job đúng `30444cf`. Bộ cài Windows QA cùng SHA ở run 46978957699, artifact 15659190484. EXE 2.603.617 byte, SHA-256 `e7cabe16e5d0eed856a6ccb92b070f281c5419319ec9906fb76e11f26001d67f`. Phiên bản QA v2.27.1. Dùng HEAD và run mới cho nghiệm thu kế tiếp.
- Bổ sung route native đăng nhập, đọc danh tính và đăng xuất dựa trên credential DPAPI. Token danh tính không cấp quyền nghiệp vụ. Còn migration từ tài khoản đang dùng, trusted owner registry, SID step-up ở luồng ứng dụng và thực thi quyền tại các endpoint.
- CLI chuẩn bị phục hồi qua SID: khóa liên tiến trình, pin nguồn/đích, kiểm proof, tạo staging và journal prepared bảo vệ DPAPI. Giai đoạn cutover, postcheck, rollback thực tế và phục hồi sau crash còn mở.
- Kiểm thêm E2E Recovery khi mã hết hạn trong lúc chuẩn bị ghi và khi nhập mật khẩu xác nhận sai. Kiểm fixture Excel giữ số 0 đầu, giữ byte gốc và đổi công ty khi dùng hai mẫu. Các test ứng dụng này đã chạy trên Chromium với IndexedDB và SQLite tham chiếu.
- Windows Setup bổ sung fixture SQLite thật trên ứng dụng v2.27.1 đang chạy. Kiểm payload nghiệp vụ, tính toàn vẹn và databaseId sau nâng cấp. Chờ kết quả từ run mới.
- Rà soát độc lập đợt này tìm được 195 mã duy nhất. 47 nhãn PASS lịch sử chỉ có tên tệp bằng chứng, cần bổ sung fixture, expected/actual, môi trường, SHA và run theo chuẩn trước khi chốt. Nguồn e595820 và issue #94 có nhắc 8 OWN nhưng chưa có định danh và expected gốc.

## Cập nhật Windows QA 03/12/2026

- Checkpoint `affc1402707d90dcbe678f7efa02b75778ba0326` đạt 5/5 job CI, gồm Windows native. Build Windows QA 46995133313 kiểm thành công nâng cấp từ v2.27.1 khi HAKDocs cũ đang chạy. Fixture SQLite xác minh bản ghi, integrity và định danh sau migration.
- Đã tải lại artifact 15667353169 và kiểm đúng commit, dung lượng 2.609.845 byte và SHA-256 EXE `495b069df8ccc8c1188d379cacbd9c714bfb258b0ba0dc4885edfa6d53914d96`.
- Candidate tiếp theo thêm mutex cho Setup và trình gỡ trong cùng phiên Windows. Test giữ trước mutex rồi chạy hai đường cài/gỡ, yêu cầu trả lỗi và giữ ứng dụng. Tính năng không thay thế khóa giữa các phiên Windows hoặc ca kiểm thử đầy đĩa. Đọc CI và artifact theo HEAD mới trước khi kết luận.
- [Bộ cài QA tại affc140](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/46995133313/artifacts/15667353169) · [Full CI tại affc140](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/46995134173).

## Mốc bàn giao

- Repository `saoluucvhak-pixel/HAK_XUATHANG_APP`, nhánh `hak/v2.28.0-integration-candidate`, issue #94. Commit mã ứng dụng và quy trình đóng gói đã kiểm tại checkpoint này: `2f14ebb07dff5a1879434414bdc7bd749847d87c`. Commit bàn giao bổ sung kiểm thử RC2 và tài liệu. Đọc HEAD từ GitHub trước khi tiếp tục.
- Main tại mốc đối chiếu `98edcdb12ca1746ff1cb80660e93bec54a1598f9`. Production hiện hành v2.27.1. Product ID `com.hakgroup.xuathang`, App ID `hak-xuathang-app`. Bản QA giữ số v2.27.1. V2.28.0 chờ duyệt phiên bản và điều kiện phát hành.
- Giữ B1, dùng một kho dữ liệu có phạm vi theo công ty. Giữ D1, hết hạn chặn ghi nghiệp vụ. Tuân thủ Group Master V3.3, License Master V1.1 và Development Master V1.0. Nguồn checklist đã đối chiếu ở commit `e595820b3f57646851c2b0a484ca6854f414621c`.

## Kết quả có bằng chứng

| Nhóm | Kết quả |
|---|---|
| CI cũ | Run main 46659591208 thiếu bộ lọc `BL-HAK` khi quay lại HAK. Test dùng tải lại trực tiếp có thể bỏ qua ghi SQLite đang chờ. Candidate chờ flush và xác nhận đúng công ty. Test đã đạt trên Linux/Chromium + SQLite tham chiếu, gồm ca riêng mô phỏng ghi chậm 1,5 giây qua reload thật của app. Lỗi lịch sử chưa tái hiện trên cùng Windows runner. |
| Nhiều giấy phép | Run 46874191730 thất bại vì test chờ cảnh báo trước khi vào công ty tương ứng. Sửa tại `4b9c069`. Run 46877429430 và 46879249791 đã thành công. |
| Local | 832/832 unit tại checkpoint mới, syntax/lint đạt và quét gói portable 126 tệp đạt. Hồi quy nghiệp vụ 12/12 E2E trình duyệt và 4/4 với SQLite tham chiếu tại đợt kiểm tra này. Nghiệm thu đọc lại Word/Excel/PDF 27/27 đã đạt tại checkpoint trước `446beb9`. Phân biệt bằng chứng của từng SHA. |
| Xác thực | Bổ sung CLI đăng ký và xác thực lại qua Windows CredUI/LogonUser, so SID, chỉ lưu SID bằng DPAPI CurrentUser và ghi lần đầu. Có self-test Windows cho lưu, đọc, chống ghi đè, bản sao đổi đường dẫn và dữ liệu hỏng. CLI chưa cấp quyền cho endpoint nghiệp vụ. |
| Backup và restore | ZIP/JSON có Manifest V2. Hoàn tác cài đặt có nhật ký theo khóa đã ghi. Retention SQLite kiểm nguồn của bản do chính backend tạo, databaseId, kích thước và hash. Windows dùng DPAPI, Node tham chiếu dùng HMAC có khóa lưu bền. Các bản cũ thiếu bằng chứng, bản khác nguồn, hỏng hoặc có journal được giữ. |
| License và RC2 | E2E cảnh báo hết hạn, chuyển công ty và Recovery QA đã đạt trên Chromium và SQLite tham chiếu. GSync kiểm lại quyền/ngữ cảnh trước từng lần gửi. License Center RC2 từ FSC `42a17a4637ecf07488598aa6c56b60f064d1b532` phát hành mã QA được verifier Xuất hàng chấp nhận cho cả hai phạm vi, TTL 15 phút, từ chối sai phạm vi, hết hạn và cấp lặp. Cờ Recovery production tắt. |
| Bộ cài QA | Run 46929850827 thành công tại `2f14ebb`, artifact 15632867262. Đã tải lại và xác minh BUILD_INFO, SHA256SUMS, số byte và SHA commit. Tệp EXE 2.602.997 byte, SHA-256 `7e0224457b4ac950ab4bf3cff863de051d812460a7abf5e11842b8ada4d3cbc0`. Bộ cài nguồn production v2.27.1 có SHA-256 `069fd7bb5dd32b1b65d1c73598ceddb0da9ec5f6bd788c1064d93556db4a5c98`. |
| CI checkpoint | HAK Control Center đã xác minh CI 46929853162 và Windows QA 46929850827 đều trỏ đúng `2f14ebb`. Kiểm tra GitHub theo exact SHA mỗi lần. Nếu trang Actions chưa hiện, đọc `commits/<SHA>/check-runs` để lấy run ID. |

[Tệp bộ cài QA đã xác minh](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/46929850827/artifacts/15632867262) · [CI mã ứng dụng](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/46929853162)

## Chạy lại đối chiếu RC2

Lấy tệp `10_LICENSE_CENTER/HAK_LICENSE_CENTER_V2.0_RC2_RECOVERY_QA.html` từ repo `saoluucvhak-pixel/HAK_APP_FSC` tại commit nêu trên. Chạy `node tools/e2e-recovery-rc2.cjs /đường/dẫn/tới/tệp.html` sau khi cài Chromium của Playwright. Test kiểm SHA-256 `32976137265643c769da3c6a1f19a268bbea4e1480119897c4432dd4fcad4ce0` trước khi mở. Các khóa QA mới sinh trong phiên kiểm thử.

## Việc phải làm để hoàn thành nghiệm thu

1. **P0/P1 xác thực và ownership.** Nối đăng ký SID và Windows step-up với quyền Install Admin độc lập. Hoàn thiện xác thực và thu hồi phiên native, migration credential có rollback, lockout qua restart, last-admin và quản lý quyền theo từng endpoint. Xác định quyền và phạm vi tại lớp native. Kiểm đủ SQLite, IndexedDB, KV, file, cache, nháp, báo cáo, xuất, sao lưu và tác vụ nền. Xác minh kịch bản A/B/C, thao tác tổng hợp hợp lệ và dữ liệu chưa có owner. Kiểm hộp thoại tương tác với các loại tài khoản Windows được hỗ trợ.
2. **P0/P1 sao lưu và phục hồi native.** Nối Manifest V2 vào endpoint thực bằng identity và owner lấy từ nguồn tin cậy. Xác minh legacy provenance, hỗ trợ đúng phạm vi, giữ dữ liệu bảo mật khỏi bị ghi đè. Hoàn thiện staging, khóa liên tiến trình, journal bền, commit point, rollback và khởi động sau crash. Kiểm thử hai yêu cầu đồng thời, đầy đĩa, mất ổ và ngắt tiến trình ở từng pha. Ghi riêng phần mất điện trên máy thật.
3. **Giấy phép, task drain và Recovery.** Cưỡng chế license tại lớp native, kiểm hết hạn trong thao tác dài, stale callback và thu hồi session khi đổi công ty/tài khoản. Kiểm Worker, Excel, GSync, backup/restore và chốt năm. RC2 hiện có bằng chứng wire QA. Còn nghiệm thu journal credential, consume một lần và thu hồi phiên qua luồng native cuối, review wire/trust/cutover O04, R0–R6 và giấy phép production hợp lệ. Giữ Recovery production OFF đến khi được duyệt.
4. **Hồi quy nghiệp vụ và UI.** Hoàn thành XH-01–XH-15 với bộ dữ liệu chuẩn có expected/actual theo từng dòng và tổng. Kiểm số 0 đầu, đổi mẫu Excel và phạm vi A/B, hợp đồng–phụ lục–chứng thư, tờ khai và thuế, BKLS, chốt năm, báo cáo và bản xuất. Đối chiếu trước/sau nâng cấp từ v2.27.1. Kiểm bản cài Windows ở DPI 100/125/150%, chủ đề sáng/tối và lưu ảnh các lỗi đã sửa.
5. **Bộ cài và nâng cấp production.** Tiếp tục test cài mới, nâng cấp từ đúng release, khóa DB/WAL/journal khi app đang chạy, hủy/rollback, repair nếu hỗ trợ, gỡ/cài lại. So sánh dữ liệu, tài khoản, cấu hình và giấy phép hợp lệ trước/sau. Sau khi duyệt số phiên bản, đồng bộ `version.js`, `setup.nsi`, nhật ký và build v2.28.0. Giữ tách bản QA và production. Đối chiếu artifact, SHA256SUMS và BUILD_INFO tại đúng SHA.
6. **Bằng chứng và G0–G5.** Ma trận có 195 mã, 13/15 mục XH đang PARTIAL, hai mục production còn NOT_RUN. Xác minh nguồn ID/expected của 8 OWN, giữ nguyên ID khi bổ sung. Mỗi PASS cần có SHA, môi trường, lệnh, fixture, expected/actual, run/job hoặc log/artifact và thời điểm. Rà lại các PASS từng dựa vào bài nhiều giấy phép. Cập nhật implementation manifest, báo cáo đối chiếu, migration/rollback, Recovery, Windows acceptance, KCS và nhật ký phiên bản. KCS độc lập do người không sửa phần mã đó thực hiện. Hoàn thành G0–G4 và hồ sơ đúng SHA rồi chuyển G5. Chỉ merge, nâng phiên bản chính thức, ký/tag hoặc publish khi có đủ điều kiện và quyền.

## Prompt tiếp tục

> Tiếp tục nghiệm thu HAK_XUATHANG_APP v2.28.0 theo issue #94 và biên bản này. Dùng HAK Control Center và các skill HAK phù hợp. Lấy HEAD mới nhất của `hak/v2.28.0-integration-candidate`, đối chiếu CI và Windows QA đúng SHA, trước hết xử lý lỗi còn đỏ nếu có. Giữ assertion và timeout theo mục đích test. Ưu tiên đưa xác thực SID và phân quyền native vào luồng thực, sau đó hoàn tất xác minh nguồn, journal và rollback của phục hồi SQLite. Tiếp tục các nhóm độc lập về Recovery QA, nghiệp vụ, installer và hồ sơ nghiệm thu. Giữ quyết định B1, bảo toàn dữ liệu và giấy phép, dùng fixture và khóa thử. Chỉ ghi PASS khi có bằng chứng đúng SHA. Dùng KCS độc lập cho G5. Giữ Recovery production OFF và không merge, tag, ký hoặc publish khi thiếu điều kiện hay quyền.

---
## Cập nhật nghiệm thu — SHA f23c50e (2026-12-06)

**CI đúng SHA f23c50e (HAK Quality):** accept-windows, smoke, test (Node 18/20/22) đều thành công. Production Upgrade (2.27.1 → ứng viên, kiểm checksum) thành công tại 0a04024 trước đó; chưa chạy lại trên SHA cuối.

**Data Ownership (quyết định của chủ sở hữu: giữ `hak.catalog.v1` dùng chung, chỉ cách ly dữ liệu thuộc riêng công ty):**
| Nhóm | Trạng thái |
|---|---|
| customers, archive_records, issued, audit_log | OWNER_DIRECT, thực thi ở đường nghiêm ngặt |
| archive_data, archive_tickets | OWNER_INHERITED, thực thi cả đường cũ và nghiêm ngặt (H1) |
| contracts và chuỗi con (details, addenda, customs_*) | Owner = bên xuất là khách hàng nội bộ có company_id; con kế thừa; không rõ/mâu thuẫn bị từ chối. Thực thi ở đường nghiêm ngặt + selftest. Đường cũ và giao diện chưa chuyển |
| record_versions | Từ chối mặc định (không dùng ở thời điểm chạy) |
| batches, batch_files, attachments | Đã có owner trên đường cũ (/db/query, /db/tx) và đọc ở đường nghiêm ngặt: xác định từ chứng từ phát hành / hợp đồng tham chiếu; bản ghi mới đóng dấu công ty đang làm việc; chưa xác định hoặc mâu thuẫn bị cách ly và chỉ gán qua /db/ownership (toàn quyền + nhập lại mật khẩu + audit). Hạn chế đã biết: giao diện chưa có màn hình gán owner; đợt/tệp chưa xác định không hiện cho người dùng thường. |
| bkls_templates | SHARED_REFERENCE (giữ dùng chung theo chỉ đạo) |
| kv hak.catalog.v1 | SHARED theo quyết định chủ sở hữu (ghi nhận, không phải ngoại lệ ngầm) |

**Chưa nghiệm thu được (nêu rõ, không đánh PASS):**
1. `ownership-inventory` chưa chạy trên bản sao lưu production (chưa có bản sao lưu trong môi trường).
2. Chuyển giao diện/đường cũ `/db/query|tx` sang đường nghiêm ngặt cho nhóm contracts; owner cho batches/attachments/bkls_templates; migration lịch sử (cần số liệu thật ở mục 1).
3. Kiểm thử thủ công bộ cài trên Windows (hộp thoại), chạy lại upgrade-production trên SHA cuối, BUILD_INFO/SHA256SUMS/CHANGELOG, KCS độc lập trên SHA cuối.
4. Tiêu chí OWN-* chưa tìm thấy nguồn; không tự đặt mã.
5. Chưa đổi version, merge, tag, ký, phát hành.

---
## Bằng chứng trên SHA mã nguồn cuối `ef7dd5f` (2026-12-06)
Các commit sau `ef7dd5f` (nếu có) chỉ đổi tài liệu.
| Kiểm | Kết quả |
|---|---|
| HAK quality — accept-windows (selftest C# trên HAKDocs.exe thật, gồm `--selftest-ownership-migration`; e2e native: login, flows, security, enroll, license) | ĐẠT |
| HAK quality — test Node 18 / 20 / 22 | ĐẠT |
| HAK quality — smoke | xem trạng thái run `HAK quality` của SHA này |
| Nâng cấp từ production 2.27.1 → ứng viên (run 47666485306) | ĐẠT; trước đó cũng đạt trên `8f1b463` (run 47666264891) |
| Dựng bộ cài (run Build Windows setup 47666483025, từ nhánh ứng viên, không phát hành vì không phải main/tag) | ĐẠT; `BUILD_INFO.json` và `SHA256SUMS.txt` là artifact của run này (môi trường phiên làm việc không tải được artifact do proxy chặn host lưu trữ — chủ sở hữu tải từ trang run) |
| Dữ liệu thật production | CHƯA kiểm kê (chưa có bản sao lưu); `tools/ownership-inventory.cjs` sẵn sàng |

**Tồn đọng cần quyết định / thực hiện của chủ sở hữu (không còn việc kỹ thuật chặn):**
1. Cung cấp bản sao lưu production để chạy kiểm kê owner trong môi trường cách ly (chỉ đọc); đợt/tệp chưa xác định sẽ được cách ly và xử lý qua `/db/ownership`.
2. Kiểm thủ công hộp thoại bộ cài trên Windows (CI không làm được).
3. Câu hỏi cũ: giữ yêu cầu HAK4 đang chờ khi mở lại hộp thoại giấy phép (v2.27.2) hay không.
4. KCS độc lập trên hành vi thật của SHA cuối; quyết định tăng phiên bản, merge, tag, ký, phát hành.

---
## KCS độc lập trên `ef7dd5f` và xử lý (2026-12-06)
Người kiểm: agent độc lập chỉ đọc (không dùng ngữ cảnh tác giả). `npm test` 840/840. Không có compiler C#/Windows trong phiên kiểm: kết luận về C# dựa trên đọc mã; hành vi thật do accept-windows chứng minh.

| Mã | Mức | Nội dung | Xử lý |
|---|---|---|---|
| L1 | High | Đọc `kv` bằng `cols:["val"]` lộ băm mật khẩu cho vai trò thấp | ĐÃ SỬA: máy chủ luôn lấy thêm cột `key` rồi che; thêm ca e2e |
| L2 | High | Đồng sở hữu `attachments` dựa trên sha256 do client khai | ĐÃ SỬA: máy chủ tự băm `bytes`; thêm ca selftest (sha giả, thiếu bytes, nội dung khác) |
| L3 | High (đã nêu) | Hợp đồng/tờ khai/`bkls_templates`/`quarantine` không lọc theo công ty trên đường cũ; app chạy hoàn toàn trên đường cũ | GIỮ THEO QUYẾT ĐỊNH CHỦ SỞ HỮU (Danh mục dùng chung, `catalogOps` cần đọc/ghi cả bảng). Owner hợp đồng chỉ thực thi ở `/db/native/*`. KHÔNG tuyên bố PASS cho cách ly hợp đồng trên đường cũ |
| L4 | High (nghiệp vụ) | Đợt/tệp chưa xác định owner không hiện, nhập lại cùng tên bị 409/403, thiếu màn hình gán | MỘT PHẦN: backfill chạy lại mỗi lần khởi động (bắt kịp dữ liệu mới có chứng từ); tồn đọng: màn hình gán owner và quyết định cho cài đặt một công ty (xem dưới) |
| L5 | Medium | Phiên bootstrap ghi được khóa quản trị | ĐÃ SỬA: sau khi ghi danh native, khóa quản trị không ghi được từ phiên bootstrap |
| L6 | Medium | Quản trị phụ ghi đè `hak.auth.v1` (bản giả vẫn lưu, M1 chặn đồng bộ) | GHI NHẬN, chưa sửa: cần thiết kế riêng (chặn ghi bản ghi tài khoản chính ở tầng kv) |
| L7 | Medium | Giả mạo audit qua `put` | ĐÃ SỬA: phiên native chỉ được `append` audit_log; thêm ca e2e |
| L8 | Medium | Backfill lỗi → mở (fail-open); sao lưu `pre-ownership` không qua đường khôi phục chính thức; cờ tắt bị bỏ qua khi khởi động | ĐÃ SỬA fail-closed + tôn trọng cờ tắt + `/db/ownership action=rollback` (migration chỉ thêm khóa `meta`, quay lui không cần khôi phục). Bản `pre-ownership-*.db` là ảnh chụp đối chiếu, không dùng để khôi phục chính thức |
| L9 | Low | Phiên cũ còn sau ghi danh native | GHI NHẬN |
| L10 | Low | Đua mã bảo vệ khi mở app hai lần liên tiếp | GHI NHẬN, chưa tái hiện (cần Windows) |
| L11 | Low | Khóa owner dùng `|`; `Sync` danh sách công ty | GHI NHẬN (không khai thác được hiện tại) |

**Ca CHƯA được chứng minh (không kết luận PASS):** backfill trên dữ liệu production thật; nâng cấp trên hồ sơ production ĐÃ KÍCH HOẠT qua di trú thật (CI dùng `HAK_DB_ACTIVATE` + fixture `issued`, không có batches/attachments/owner); nâng cấp từ bản trước 2.27.1; hiển thị đợt/PDF cũ cho phiên native sau nâng cấp; hộp thoại cài đặt tương tác/SmartScreen; quay lui về 2.27.1 sau khi có khóa `own|…`.

---
## CHỐT: SHA mã nguồn cuối `b159a76` (2026-12-06)
Mã sản phẩm đổi so với `ef7dd5f` (sửa KCS L1, L2, L5, L7, L8), nên bộ cài được dựng lại đúng một lần trên SHA này; các commit sau `b159a76` chỉ đổi tài liệu/workflow kiểm chứng.

| Bằng chứng | Kết quả |
|---|---|
| HAK quality (2 lần chạy: push + dispatch): accept-windows, smoke, test Node 18/20/22 | ĐẠT (runs 47669894339, 47669900545) |
| Nâng cấp tự động từ production 2.27.1 → ứng viên, fixture, `HAK_DB_ACTIVATE` | ĐẠT (run 47671801002) |
| Build Windows setup (run 47671798763, artifact ID 15996966708, digest artifact `sha256:b61a0c98…8ffc`) | ĐẠT |
| Kiểm chứng artifact trên runner (run 47672750229): tải artifact, tính lại SHA-256 | EXE `HAK_QuanLyXuatHang_Setup_v2.27.1.exe` 5.135.063 byte, SHA-256 `38b6c770ed50eb941a8dcc712350c5a0ef0d547fe01cc3e598c826be506f1390` khớp SHA256SUMS.txt và BUILD_INFO.json; BUILD_INFO.commit = `b159a76…`; HAKDocs.exe SHA-256 `de1dad626525893c459a42b85ce6280dd3d49c7474f55a3d4c126134b06bf230` |
| KCS độc lập (agent chỉ đọc) | Đã thực hiện trên `ef7dd5f`; lỗi còn tồn tại đã xử lý như bảng trên; các mục L3, L6, L9, L10, L11 giữ nguyên ghi nhận |

Nhãn phiên bản của bộ cài vẫn là 2.27.1 (chưa đổi phiên bản theo ràng buộc). Release v2.27.1 không bị ghi đè (workflow chỉ phát hành từ main/tag).

### Phân biệt kiểm thử nâng cấp
- **Đã chạy (tự động):** cài production 2.27.1 chính thức (kiểm SHA-256 `069fd7bb…5c98`), kích hoạt giấy phép bằng secret, tạo tài khoản + dữ liệu thử, nâng cấp bằng bộ cài ứng viên, kiểm dữ liệu/tài khoản/giấy phép/phiên native. Kích hoạt SQLite bằng đường thử `HAK_DB_ACTIVATE`; fixture không có đợt/tệp/hợp đồng nhiều công ty.
- **CHƯA chạy, không kết luận PASS:** nâng cấp trên hồ sơ production đã kích hoạt qua di trú `migrate.js` thật; nâng cấp từ bản trước 2.27.1; backfill owner trên dữ liệu thật; hộp thoại cài đặt tương tác/SmartScreen/Windows 10 thật.

### HAK4
Mã yêu cầu đang chờ được lưu trong kho của app (`app/js/license.js`, giữ yêu cầu đang chờ khi khôi phục/lỗi). Phiên này không có bản cài thật với hồ sơ cấp phép nên không đọc được trạng thái yêu cầu/phiên hiện có; không tạo yêu cầu mới, không thêm quy trình niêm phong. Chỉ cần tổng hợp yêu cầu mới khi chủ sở hữu thực hiện cấp phép thật.

### Kết luận điều kiện phát hành: CHƯA ĐỦ
Lý do (đều đã nêu ở trên, không bị che bởi CI xanh):
1. Cách ly dữ liệu hợp đồng/tờ khai trên đường cũ KHÔNG có (theo quyết định Danh mục dùng chung); chỉ thực thi ở `/db/native/*` mà giao diện chưa dùng.
2. Đợt/tệp chưa xác định owner bị cách ly nhưng giao diện chưa có màn hình gán owner (chỉ API `/db/ownership`).
3. Chưa kiểm kê owner trên dữ liệu production; chưa chạy nâng cấp trên hồ sơ production đã kích hoạt.
4. Ma trận giữ nguyên PARTIAL/DEFERRED/NOT_STARTED/NOT_RUN như `HAK_CONFORMANCE_MATRIX.*`; không nâng mục nào lên PASS ngoài các mục đã có bằng chứng hành vi + SHA + CI. Recovery production (HAKR1/HAKRA1) vẫn TẮT.

### Yêu cầu duy nhất gửi chủ sở hữu (sau KCS)
Quyết định thuộc thẩm quyền phát hành:
- **A.** Chấp nhận phát hành với hạn chế (1)–(2), hay yêu cầu bổ sung trước: (i) màn hình gán owner trong giao diện, (ii) quy tắc mặc định cho cài đặt MỘT công ty (dữ liệu chưa xác định thuộc công ty duy nhất đã cấp phép — chỉ áp dụng nếu bạn xác nhận chính sách này).
- **B.** Nếu cần bằng chứng nâng cấp trên hồ sơ thật: một bản sao dữ liệu production ĐÃ ẨN DANH hoặc chạy cục bộ trên máy bạn công cụ `tools/ownership-inventory.cjs` (chỉ đọc) và chỉ gửi số lượng tổng hợp (determined/conflict/unknown); không đưa dữ liệu lên GitHub. Đây là phương án duy nhất cho tiêu chí nâng cấp trên hồ sơ production đã kích hoạt.
- **C.** Tăng phiên bản, merge, tag, ký, phát hành; và câu hỏi HAK4 v2.27.2 (giữ yêu cầu chờ khi mở lại hộp thoại).

## CHỐT L3/L4: SHA mã nguồn cuối `13134690fb93ad12d1df51dcebce833e4a5e8120` (2026-12-06)

Commit sau SHA này chỉ đổi hồ sơ và run id của workflow xác minh (không đổi mã sản phẩm).

### Đã làm (có bằng chứng)

| Hạng mục | Kết quả |
| --- | --- |
| L3: hợp đồng, tờ khai (blob `hak.catalog.v1` và các bảng chuỗi hợp đồng/tờ khai) cách ly theo công ty trên đường cũ `/db/query`, `/db/tx` | Có selftest F(50–66) và e2e `e2e-native-security.cjs`; accept-windows xanh |
| L3: bảng `batches`, `batch_files`, `attachments` | Có từ trước (selftest + e2e) |
| L4: màn hình và API gán owner có kiểm soát (`/db/ownership`: report, assign, rollback) | API có test; màn hình chỉ có test đơn vị (`tests/ownership-ui.test.cjs`), CHƯA mở thử trong app thật |
| Full CI (accept-windows, test Node 18/20/22) trên `1313469` | Xanh (gồm smoke) |
| Windows Setup, Run 47680197582 | Đạt |
| Nâng cấp từ production 2.27.1 (fixture), Run 47680199963 | Đạt |
| Xác minh artifact trên runner (Run 47680443349, Job 146180003292) | EXE SHA-256 `9a81b5b4f471b65992e1a056db2bd4fc876972206520c470d2ffe36b66029842` khớp SHA256SUMS.txt và BUILD_INFO.json; Artifact 15999833575; BUILD_INFO.commit = `1313469…` |

### KCS độc lập (hai vòng, chỉ đọc, đọc mã tĩnh — không chạy)

- Vòng 1 (trên `f566eab`): 4 mức cao + 4 mức vừa. Đã sửa: đổi chủ qua `customers[].companyId`; ghi đè hàng con của hợp đồng/tờ khai; khối Danh mục hỏng/không phải đối tượng/`val` không phải chuỗi; `del` theo `where` và `clear kv`; dò nội dung qua `where`/`order` trên `kv.val`; backfill chỉ chạy khi truy cập bảng sở hữu; ghi đè tệp đồng sở hữu; gán owner (ứng viên cho đợt mâu thuẫn, yêu cầu phiên native, báo cáo theo phạm vi).
- Vòng 2 (trên `f50b653`): 1 mức cao + 2 vừa + 5 thấp. Đã sửa: khóa xóa dạng đối tượng; dò `val` qua `del`; `clear kv` của phiên có phạm vi bị chặn; đổi thuộc tính tệp đồng sở hữu; ứng viên lọc theo phạm vi. Các sửa này nằm ở `1313469`; chưa có vòng KCS thứ ba.

### Chưa xác nhận / còn mở (không tuyên bố ĐẠT)

- Chưa có KCS vòng 3 trên đúng `1313469`; hai vòng trước là đọc mã, chưa có người chạy đối kháng.
- Kiểm thử A→B→C→A đa công ty, Excel, báo cáo, xuất, sao lưu/phục hồi, rollback cho hợp đồng/tờ khai: chỉ có phạm vi selftest/e2e hiện có; chưa có bộ fixture nâng cấp đa công ty đầy đủ (hợp đồng/đợt/tệp với chủ xác định/thiếu/mâu thuẫn) chạy trên EXE cuối.
- Phục hồi/nhập `clear` + `put` bằng phiên có phạm vi nhiều công ty sẽ bị từ chối khi còn dữ liệu công ty khác (thiết kế); chưa xác nhận luồng khôi phục chạy ở phiên không giới hạn.
- Nâng cấp từ bản production đã kích hoạt thật trên đúng EXE cuối: chưa có (chỉ fixture).
- Kiểm kê dữ liệu production: chưa thực hiện; `tools/ownership-inventory.cjs` sẵn sàng chạy chỉ đọc trên bản sao cách ly.
- Gán owner cần phạm vi công ty (cài đặt chưa có giấy phép thì chưa gán được); chính sách mặc định cho cài đặt một công ty chưa quyết.
- `OwnEnsure()` chạy cho mọi truy cập có phạm vi vào `kv`/bảng chuỗi: nếu backfill lỗi (ví dụ không ghi được thư mục sao lưu) sẽ chặn truy cập có phạm vi (fail-closed).
- L6, L9, L10, L11 (xem bảng KCS ở trên) vẫn chưa sửa. Mục đã biết: chủ sở hữu suy ra từ `customers[].companyId` — xóa/hủy liên kết khách hàng của chính công ty mình làm hợp đồng thành dùng chung.

### Kết luận điều kiện phát hành: CHƯA ĐỦ

Không merge, tag, ký, phát hành. Không đổi version, Product ID, App ID, khóa công khai, HAK V4; HAKR1/HAKRA1 production vẫn TẮT; không thêm vòng niêm phong HAK4.

## CHỐT P0: SHA mã nguồn cuối `fc78d0a23d68e3d809bdc4225c4142b921f300a9` (2026-12-07)

Các commit sau SHA này chỉ đổi workflow kiểm chứng/tài liệu, không đổi mã sản phẩm. Nhánh PR #95 đã được chuyển tiếp (fast-forward) tới `9350c47`.

**Sửa trong vòng P0 (mỗi mục có ca âm và ca dương trên EXE thật):**

- L6: quản trị phụ không đổi được `station.cos`, không ghi được hồ sơ tài khoản sai cấu trúc (chế độ, id/tên trùng hoặc sai, băm không phải hex, vai trò lạ). Khóa/giá trị kv chứa NUL bị từ chối (chặn bí danh `hak.auth.v1\0x`).
- L3: Danh mục từ chối mục không có id chuỗi và `contractId` sai kiểu; cấm gán khách dùng chung cho một công ty (đổi hợp đồng dùng chung thành riêng) ngoài luồng gán chủ sở hữu có xác thực; `guard` coi dòng ngoài phạm vi như không tồn tại, `del` có `ifRev` trả 403 thay vì 409 lộ số phiên bản.
- Đầu vào truy vấn sai (`cols`, `order`, `limit`, `ifRev`) trả 400 thay vì 500.
- Theo quyết định chủ sở hữu: `quarantine` = SYSTEM_INTERNAL (phiên thường không đọc; chỉ ghi dòng dẫn xuất `source=catalog` cùng giao dịch lưu Danh mục); `bkls_templates` = SHARED_REFERENCE (mọi vai trò xem; tải lên/thay/xóa cần quyền mới `templates.manage` = quản trị, kiểm ở lớp tin cậy và ẩn nút ở giao diện).
- Fixture ba công ty: hồ sơ tài khoản JS khớp kho native (trước đây thiếu qa_a/qa_b/qa_c).

**Bằng chứng (Windows runner, EXE thật):**

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| Full CI trên `fc78d0a` (accept-windows, smoke, test Node 18/20/22) | Đạt | check-runs của commit |
| KCS đối kháng (`tools/e2e-native-kcs-adversarial.cjs`) | Đạt: 489 ca, 0 FAIL | log accept-windows |
| Đa công ty 231 kiểm tra; kiểm kê owner (chỉ đọc, trên bản sao); UI gán owner | Đạt | log accept-windows |
| Build Windows Setup | Đạt: Run 47731216788, Job 146340790264, Artifact 16021757457 | workflow Build |
| Nâng cấp từ production 2.27.1 (fixture) | Đạt: Run 47731219202, Job 146340796683, Artifact 16022215384 | tài khoản, giấy phép, số bản ghi còn nguyên |
| Kiểm chứng artifact | Đạt: Run 47731500881 | SHA-256 EXE `48d266e054a4956e65890aec9cdd7bd0364dcbf2dbec4b3398b9a00303ef9929` khớp SHA256SUMS.txt và BUILD_INFO.json; commit khớp |

Bản dựng giữ version 2.27.1 trong BUILD_INFO (không tăng version theo chỉ đạo).

**Giới hạn còn lại (không che giấu):**

- Chưa kiểm kê production (cần chủ sở hữu cho phép chạy `--ownership-inventory` trên bản sao cô lập).
- Nâng cấp mới chứng minh bằng fixture, chưa phải production thật đã kích hoạt trên EXE cuối.
- Chưa kiểm Windows 10 thật, SmartScreen, hộp thoại tương tác.
- Còn tồn tại khả năng dò sự tồn tại của id (403 so với 200 khi xóa) vì id không đoán được; mức thấp.
- Chuyển đổi `OwnershipBackfill` tin chứng cứ `issued.doc`/mảng `*Files` do người dùng ghi (mức thấp, cần khởi động lại); chưa xử lý.
- Câu hỏi cũ chưa trả lời: giữ yêu cầu HAK4 đang chờ khi mở lại hộp thoại giấy phép (v2.27.2).

## CHỐT CUỐI P0-2: SHA mã nguồn cuối `5d73e39e13bff2b5ca2768a9a7d5b3c56ce2b2bd` (2026-12-07)

Thay thế mục `fc78d0a` ở trên cho mọi kết luận về EXE. Các commit sau SHA này chỉ đổi workflow kiểm chứng và tài liệu.

**Sửa theo quyết định chủ sở hữu ngày 2026-12-07:**

- HAK4: yêu cầu đang chờ được GIỮ khi đóng/mở lại hộp thoại cấp phép nếu còn hợp lệ (đúng sản phẩm, đúng mã máy, khóa công khai khớp khóa riêng đã giữ, trong 7 ngày, chưa hoàn thành). Hết hạn, sai máy/sản phẩm/khóa, hỏng hoặc đã hoàn thành thì tạo mới. Không đổi cơ chế ký/cấp phép. Test: `tests/license-pending-reuse.test.cjs`, `tools/e2e-license-reset.cjs` (cập nhật theo quy tắc mới: giữ yêu cầu; giấy phép của yêu cầu khác nonce vẫn bị từ chối).
- Hồ sơ tài khoản: chỉ kiểm cấu trúc với tài khoản MỚI hoặc ĐÃ ĐỔI so với hồ sơ đã lưu; tài khoản cũ giữ nguyên không bị kiểm lại; tài khoản mới/đổi không được trùng tên với tài khoản giữ nguyên (KCS độc lập phát hiện lỗi hồi quy này, đã sửa, có 2 ca âm mới).
- Danh mục: cho gắn khách hàng MỚI với công ty trong luồng tạo mới (sửa hợp đồng dùng chung trỏ tới khách mới); đổi `companyId` của khách đã có vẫn bị chặn. Không suy owner từ tên khách hay tài khoản đối tác; dữ liệu cũ không tự chuyển owner.
- Ma trận và manifest ownership: `quarantine` = ENFORCED (SYSTEM_INTERNAL), `bkls_templates` = ENFORCED_SHARED_REFERENCE.

**Bằng chứng:**

| Hạng mục | Kết quả |
|---|---|
| KCS đối kháng trên EXE thật | 494 ca, 0 FAIL (accept-windows, SHA 5d73e39) |
| Đa công ty 231 kiểm tra | Đạt |
| Build Windows Setup | Run 47741588294, Job 146373784986, Artifact 16025768155 |
| Nâng cấp từ production 2.27.1 (fixture) | Run 47741590483, Job 146373791460, Artifact 16026127031 |
| Kiểm chứng artifact | Chạy trên Run 47741588294; xem log (SHA-256 EXE khớp SHA256SUMS.txt và BUILD_INFO.json) |
| KCS độc lập (agent khác tác giả) | Xác nhận trên `c5de598`; lỗi hồi quy trùng tên đã sửa ở `5d73e39` và được CI đối kháng kiểm lại |

**Lưu ý trung thực:** trên SHA `5d73e39`, ở lần chạy sự kiện `pull_request` bước "Chuyển tài khoản qua giao diện" (`tools/e2e-native-enroll-ui.cjs`) quá thời gian 60 giây ở cả hai lần thử, trong khi hai lần chạy `push` cùng SHA đều đạt. Nguyên nhân chưa xác định (log cho thấy các yêu cầu đăng nhập chậm 3–8 giây trên runner đó). Các lần chạy sau trên SHA tài liệu `98d3ac4` (cùng mã sản phẩm) đều đạt, kể cả `pull_request` (Run 47741845795); nguyên nhân vẫn chưa được xác định, ghi nhận là không ổn định theo thời gian của runner, chưa có bằng chứng lỗi mã.

**Còn mở (không đổi):** chưa kiểm kê production; chưa có nâng cấp production thật trên EXE cuối (hồ sơ production hợp lệ chưa được cấp, giữ NOT_RUN/PARTIAL); chưa Windows 10 thật/SmartScreen/hộp thoại tương tác; việc chiếm hợp đồng dùng chung bằng khách mới là hành vi chủ sở hữu đã chấp thuận.


## CHỐT P0-3: SHA mã nguồn `7c66954b18d59d258a7728ea0e5bf65d3bd42b92` (2026-12-07)

Mã sản phẩm thay đổi so với `5d73e39` (HakDb.cs, records.js, main.js, storage.js) nên EXE đã được dựng lại và kiểm lại; kết luận về EXE ở các mục trước **không còn áp dụng** cho SHA này.

**Nguyên nhân gốc đã xác định bằng log CI (không suy đoán):**

| Hiện tượng | Nguyên nhân | Xử lý |
|---|---|---|
| `POST /db/tx` 400 "guard cần key." (và 500 trước đó) | App gửi `guard` với `meta.id` không xác định (log: "hồ sơ undefined") khi bổ sung số liệu cho mục lục lưu trữ; nhiều khả năng do bản ghi lưu trữ thiếu `id` trong kho thử dùng chung với bộ KCS đối kháng — **nguồn bản ghi chưa được chứng minh**. Máy chủ trước đây ném 500 (KeyNotFound), nay trả 400; app đã bỏ qua và tiếp tục (cảnh báo console) | HakDb.cs trả 400 cho thiếu table/op/key/row; ca hồi quy trong KCS |
| `importFile` timeout trong e2e BKLS | Harness chờ biển số trong chữ hiển thị, nhưng trang chỉ hiện "N xe · X tấn" | Chờ trạng thái thật (tổng xe/khối lượng) |
| BKLS hak lẫn phiếu dh sau đăng nhập lại (quản trị chính) | Đợt cân không gắn công ty; nạp lại mọi đợt đọc được | Đợt gắn `cid`, chỉ nạp đợt của công ty đang làm việc; kỳ vọng test giữ nguyên (60,00 tấn, không xe dh) |
| "Chuyển tài khoản qua giao diện" chập chờn | (1) harness gọi `HAK` khi trang đang tải lại; (2) thăm dò `/db/status` 4 giây bị hủy trên runner chậm (log: `GET /db/status net::ERR_ABORTED`, khoảng trống 9 giây) rồi app chạy không SQLite | Harness chịu trạng thái chuyển tiếp; sản phẩm thử lại thăm dò khi quá thời gian + test hồi quy |

**Bằng chứng trên đúng SHA `7c66954` (accept-windows, job 146451916107, kết quả success; smoke và test Node 18/20/22 cùng success):**

| Hạng mục | Kết quả |
|---|---|
| KCS đối kháng trên EXE thật | 499 ca, 0 FAIL |
| Đa công ty | 231 kiểm tra đạt |
| BKLS Word/PDF trên EXE thật (phiên native, 2 công ty) | Đạt toàn bộ (mẫu hiện hành + mẫu tải lên, quyền `templates.manage`, thay mẫu, hak không lẫn dh, PDF 1 trang đọc lại bằng pdfjs) |
| Chuyển tài khoản A→B→A, hak→dh→hak, đăng xuất khi đang ghi | Đạt; đăng nhập 1,3–2,3 s, đổi công ty 0,5 s, đăng xuất 0,9 s, đăng xuất khi đang ghi 0,9 s (không treo); phiên cũ 401; không còn mã phiên trong localStorage/sessionStorage; 20/20 khóa ghi dở đủ nội dung |
| Chuyển tài khoản qua giao diện từ 2.27.1 (nâng cấp) | Đạt |
| Build Windows Setup | Run 47767931286, Job 146457333454, Artifact 16037735147 (`HAK_QuanLyXuatHang_Setup`) |
| Nâng cấp từ production 2.27.1 (fixture, không phải production thật) | Run 47767988417, Job 146457517132, Artifact 16037216294 (`upgrade-evidence`) |
| Kiểm chứng artifact (SHA-256 EXE ↔ SHA256SUMS ↔ BUILD_INFO) | `verify-build-artifact.yml` chạy khi đẩy lên nhánh PR #95; kết quả ghi trên PR #95 |

Phiên bản vẫn 2.27.1 theo thiết kế (không tăng version, không merge/tag/ký/publish).

**Đối chiếu chuẩn:** Group Master V3.3 (B1 một kho, lọc theo công ty — ngoại lệ đã phê duyệt), License V1.1 (HAK4, giữ Product ID/App ID/khóa công khai, Recovery/HAKR1/HAKRA1 tắt): xem `HAK_CONFORMANCE_REPORT.md`, `HAK_CONFORMANCE_MATRIX.md` (XH-06 thêm bằng chứng `tools/e2e-native-bkls.cjs`, vẫn PARTIAL vì còn đối chiếu đơn vị/mẫu các chứng từ khác), `LICENSE_PROTOCOL_COMPATIBILITY.md`. Không có mã nào được chuyển sang PASS trong đợt này.

**Rủi ro ghi nhận trung thực:** quản trị chính đọc mọi công ty theo chính sách đã chốt (HAKDocs.cs, phạm vi phiên); cách ly công ty bằng dấu `cid` là lọc phía giao diện cho bộ làm việc, còn cách ly quyền do máy chủ thực thi (tài khoản bị giới hạn công ty). Đợt cũ chưa có `cid` vẫn hiện ở mọi công ty của quản trị chính.

**Bộ bằng chứng cho KCS độc lập:** log job 146451916107 (các dòng "Tổng: 499 ca, 0 FAIL", "Đa công ty: 231 kiểm tra đạt", "Xuất BKLS Word/PDF … đạt toàn bộ", "Chuyển tài khoản qua giao diện: A→B→A … đạt", dòng "Thời gian:"), mã nguồn các tệp `tools/e2e-native-bkls.cjs`, `tools/e2e-native-account-switch.cjs`, `tools/e2e-native-kcs-adversarial.cjs`, `tests/db-sqlite.test.cjs` (ca thăm dò quá thời gian), và artifact Setup nêu trên.

**NOT_RUN — cần điều kiện bên ngoài (không tự tạo bằng chứng):**

1. SmartScreen và cài đặt/đăng nhập trên Windows 10 QA thật (CI chỉ là Windows 11 runner).
2. Nâng cấp từ production 2.27.1 **đã kích hoạt** lên EXE cuối (cần bản sao production được cấp phép trên máy QA cô lập; fixture không thay thế).
3. Kiểm kê chủ sở hữu trên bản sao production được phép (`ownership-inventory.cjs`, chỉ số đếm tổng hợp, không đưa dữ liệu lên GitHub).

**Cập nhật theo commit `de02b19` và đợt đối chiếu tiếp theo:** xem `docs/DOI_CHIEU_BANG_CHUNG_P0-3.md` (đối chiếu 499/231 ca, nhóm kiểm thử↔mã nguồn↔run, bốn lỗi↔hồi quy, bản ghi thiếu `cid`, XH-13/14/15, bàn giao KCS). PR CI 47769365181, push CI 47769359418, verify 47769359522: success.
