# HAK_PROGRESS — HAK_XUATHANG_APP

**Mục tiêu:** nâng cấp theo HAK Group V3.3 / License V1.1 / Development V1.0. **Trạng thái: PARTIAL (checkpoint 3, 2026-12-01).**

- Repo `saoluucvhak-pixel/HAK_XUATHANG_APP`. PR đã gộp vào `main`: #75, #76, #77, #78, #79 (CI xanh trên đúng SHA trước khi gộp). `main` tại thời điểm viết: `270de76` + đợt 6 (xem `git log`).
- Quyền: commit/push nhánh `claude/epic-volta-sw0cz3`; PR và merge theo từng yêu cầu của chủ dự án ("CI xanh thì gộp"). KHÔNG: release, tag, ký, production.

## Checkpoint M2–M6 và Manifest V2 — 06/12/2026 (PR #95)
- M2: reset/activate/deactivate cần quản trị chính + nhập lại mật khẩu (HAKDocs tự xác minh); khóa `hak.auth.*`, `hak.config.*`, `hak.license*`, `hak.scope.*` chỉ quản trị ghi. M3: HAKDocs tự đồng bộ kho tài khoản khi quản trị lưu hồ sơ tài khoản (phiên của tài khoản đổi quyền chết ngay). M4: danh sách công ty khi ghi danh chỉ lấy từ phạm vi máy trạm hoặc cấu hình trong CSDL, bỏ danh sách do trình duyệt gửi. M5: kiểm Host (chống DNS rebinding), nhật ký bảo mật `security.log` (không ghi bí mật). M6: `/db/native/query|tx` dùng cùng cổng giấy phép.
- Backup Manifest V2 vào luồng thật: ghi manifest khi sao lưu thư mục (khi có giấy phép đã xác minh), kiểm sản phẩm/MST/schema/checksum/databaseId trước khi chuẩn bị khôi phục; selftest `--selftest-backup-manifest-restore`.
- CI: `accept-windows` xanh trên `a1fc1ec` (M2/M5/M6), `583df16` (M3/M4), `14b560b` (Manifest V2). Nâng cấp từ production 2.27.1: dispatch trên `0a04024` (xem kết quả bên dưới khi có).
- Hồ sơ Data Ownership: `HAK_DATA_OWNERSHIP_MATRIX.md`/`.json`. Còn các bảng OWNER_UNKNOWN (contracts, customs_*, batches, attachments, record_versions) và SHARED_REFERENCE chưa duyệt (bkls_templates) — cần quyết định của chủ sở hữu; đường `/db/native/*` đã từ chối chúng, giao diện hiện vẫn dùng đường cũ theo ngoại lệ B1.
- Chưa làm: TTL token HAKDocs mỗi lần khởi động, CSP, Origin `null` (ứng dụng chạy từ file://, trình duyệt gửi Origin null; không thể từ chối mà không đổi kiến trúc), audit_log `actor` từ phiên native, retention parity có test riêng.

## Checkpoint bảo mật native H1–H3 — 06/12/2026 (PR #95)
- Sửa H1 (bảng con hồ sơ), H2 (khóa kv), H3 (che băm mật khẩu) và M1 (quản trị phụ không đổi quản trị chính qua đồng bộ). Báo cáo: `docs/BAO_CAO_BAO_MAT_V2.28.0.md`.
- Bằng chứng: `tools/e2e-native-security.cjs` chạy với `HAKDocs.exe` thật; `fc6134e` accept-windows/smoke/test 18-20-22 đều xanh (lần chạy đầu `c9b1070` đỏ vì che băm làm hỏng màn đăng nhập, đã sửa).
- KCS độc lập: 13 dòng PASS hạ xuống PARTIAL (ma trận). Còn M2–M6, nhật ký native cho thao tác bị từ chối, Backup Manifest V2/trusted registry, kiểm thử bộ cài/nâng cấp từ 2.27.1.

## Checkpoint đăng nhập native — 06/12/2026 (PR #95, PARTIAL)

- SHA mã: `f819da1f63d17b0d2a06344daab3d5dccaaf71d0` trên nhánh `claude/intelligent-brahmagupta-utz19c` (đã gộp `main` `98edcdb`). Các commit sau chỉ đổi tài liệu. Bộ cài #146 (SHA `33af03f`) chỉ là QA mang số 2.27.1, không phải bản nghiệm thu 2.28.0.
- Phiên native vào luồng thật: sau khi màn hình đăng nhập chấp nhận, app xin phiên native (`app/js/native-session.js`); HAKDocs nhận mã phiên trên `/db/*`, phạm vi công ty và quyền do kho DPAPI quyết định. Đọc theo các công ty được cấp, ghi chỉ ở công ty đang làm việc; quản trị chính (Install Admin native) có phạm vi mọi công ty và là tài khoản duy nhất sao lưu toàn bộ.
- Chặn dữ liệu nghiệp vụ trước đăng nhập: khi đã có kho native, `/db/session` chỉ mở phiên khởi động đọc/ghi một danh sách khóa kv tối thiểu (không ghi `hak.auth.v1`); mọi bảng nghiệp vụ, sao lưu, xóa đều 403 cho đến khi đăng nhập native. Mọi phiên đã đăng nhập lưu được tùy chọn giao diện; ghi `hak.auth.v1` chỉ quản trị native.
- Chuyển tài khoản: lần đăng nhập đầu của một quản trị chứng minh mật khẩu thì HAKDocs tạo kho native từ danh sách tài khoản hiện có (giữ nguyên bản băm, vai trò, vô hiệu hóa; không tự nâng quyền; từ chối nếu có tài khoản chưa chuyển được, dữ liệu giữ nguyên). Chạy lần hai trả 409, không tạo trùng; tệp tạm sót lại không cản lần chuyển sau. Tài khoản thêm/đổi trong app được `sync` vào kho (chỉ quản trị; thu hồi các phiên khác; từ chối nếu làm mất quản trị).
- Bằng chứng Windows (HAKDocs.exe thật, DPAPI thật, dữ liệu giả): `tools/e2e-native-login.cjs` (giao diện Edge: sai mật khẩu, mở lại, đổi hak→dh→hak, đăng xuất thu hồi phiên, đăng nhập lại), `tools/e2e-native-flows.cjs` (ghi/đọc/sao lưu theo công ty, người chỉ xem không ghi), `tools/e2e-native-enroll.cjs` + `tools/e2e-native-enroll-ui.cjs` (chuyển tài khoản, hai lần, sau khi mở lại), cùng bài HTTP trong `quality.yml`. Phục hồi SQLite có cutover/kiểm tra sau chuyển/rollback/khởi động lại sau gián đoạn: `--selftest-sqlite-restore-cutover`.
- Chưa làm / chưa nghiệm thu: thao tác trực tiếp của người trên Windows cách ly (hộp thoại cài đặt, đăng nhập bằng tay, nâng cấp bộ cài từ 2.27.1 thật); giấy phép chưa kiểm chữ ký ở lớp native (công ty trong kho native lấy từ danh sách máy trạm/cấu hình, giấy phép chỉ thu hẹp ở lớp ứng dụng); đổi mật khẩu của người không phải quản trị khi đã có kho native bị chặn ghi `hak.auth.v1` (cần luồng riêng); tài khoản có tên đăng nhập không hợp lệ làm việc chuyển bị từ chối (vẫn chạy đường cũ); khôi phục/Excel/xuất báo cáo qua phiên native chưa có e2e riêng (các e2e hiện có dùng phiên cũ); Install Admin (bản ghi `install`) chưa phản chiếu ở native; HAKR1 production vẫn tắt.

## Checkpoint tích hợp #94 — 02/12/2026

- Main nguồn `98edcdb`. Candidate `hak/v2.28.0-integration-candidate` kế thừa #91–#93 qua tiến lịch sử đến `858fc5a`, sau đó fast-forward đến owner guard `09e7006`. [CI #93](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/46658381199) và [CI owner guard](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/46771399139) đều đạt, bao gồm smoke và Windows, trên hai SHA nguồn đó.
- Sửa drain cạnh tranh, giữ biểu mẫu khi hủy thao tác đang chờ và chặn phiên nhập Excel áp dụng kết quả khi đã bắt đầu chuyển ngữ cảnh. Thêm unit và fault injection trên trình duyệt.
- Tải bộ cài GitHub Release v2.27.1, 2.551.897 byte, SHA-256 `069fd7bb5dd32b1b65d1c73598ceddb0da9ec5f6bd788c1064d93556db4a5c98` khớp digest công bố. Workflow Windows yêu cầu xác minh tệp nguồn trước kiểm thử nâng cấp và cho QA chỉ định tag nguồn.
- Ma trận có 195 tiêu chí từ các checklist TC/LC/XH/RC, giữ nguyên expected của XH/RC. Chưa tìm được danh sách định danh và expected gốc cho 8 OWN trong commit tài liệu `e595820`. Không bổ sung mã thay cho nguồn chuẩn.
- HAKDocs vẫn dùng phiên legacy ở endpoint thực. Native authentication, ownership trên mọi endpoint, restore/cutover, và recovery production chưa nghiệm thu. B1 giữ một kho dùng chung theo quyết định đã xác nhận.
- Số phiên bản chương trình giữ nguyên cho QA. Đề nghị v2.28.0 chưa được dùng để tạo tag, ký, công bố hay gộp main. Các dòng bên dưới là lịch sử trước checkpoint này.

## Điều kiện còn mở — checkpoint tiếp theo

- Nhắc hết hạn 30/15/7/3/1 ngày và đúng thời điểm hết hạn. Cảnh báo theo công ty đang làm việc, chỉ báo một lần mỗi mốc trong phiên, đọc lại trạng thái khi gia hạn.
- Step-up của lớp ứng dụng phải khớp tài khoản, công ty và bản ghi xác thực trước/sau khi chờ. Khôi phục kiểm tra lại ngữ cảnh, quyền và hạn giấy phép sau bước đọc/xác minh và trước khi nhập dữ liệu.
- Manifest SQLite V2 trong native có thêm phiên bản app nhúng khi biên dịch, nguồn, phạm vi và danh sách file. Self-test kiểm tra thiếu danh sách và checksum sai. Đây là bằng chứng cho phần preflight với binding tổng hợp; endpoint backup/restore thực và cutover có journal chưa hoàn tất.
- Bản production nguồn vẫn là HAK_XUATHANG_APP v2.27.1; artifact QA trước tại [Windows run 46826342562](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/46826342562) dùng đúng bộ cài nguồn. [CI checkpoint e042cda](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/46826343579) đã đạt, bằng chứng cho mã mới phải lấy từ run mới.
- Tách riêng việc chưa nghiệm thu: xác thực Windows theo SID có bootstrap, Install Admin tại native, quy trình restore có journal cắt chuyển, O04 wire/trust/cutover production, upgrade lên số phiên bản chính thức, kiểm tra độc lập và quyền phát hành.

## Bằng chứng nghiệm thu cho mã 8cdf219

- SHA kiểm thử `8cdf2196ed3443d527edfa846bd3be95e64cd684`. Hồi quy local 827/827. E2E local đạt các luồng hết hạn/gia hạn, HAKR1 dùng khóa thử, chuyển công ty và khôi phục SQLite. [CI GitHub](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/46874191730).
- Cài mới và nâng cấp QA từ bộ cài production v2.27.1 đã xác minh SHA-256, giữ dữ liệu và tệp người dùng. Windows QA giữ cùng số phiên bản v2.27.1. EXE QA 2.598.297 byte, SHA-256 `57a475d1798df38ab302060dd906e5c7c535c1eb77f4d8e1214940071f3f83c3`. [Windows QA và bộ cài](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/actions/runs/46874190162/artifacts/15600640129).
- Gate phát hành còn mở. Install Admin native cần đăng ký và xác thực lại qua Windows theo SID. Recovery còn tích hợp O04 HAKR1/HAKRA1 và trust/cutover production. Manifest V2 còn thiếu ở đầu vào backup/restore thực và các bước staging, journal, rollback, khôi phục khi crash. Chưa kiểm giấy phép production và chưa có KCS độc lập.

## Manifest V2 cho bản xuất của ứng dụng

- Sao lưu toàn bộ, theo tháng và tự động tạo bản ZIP/JSON V2. Metadata ghi sản phẩm, thời điểm, phiên bản và phạm vi. Company ID và MST lấy từ cấu hình có trong payload. Bản theo tháng chỉ mang các mục dữ liệu liên quan đến tháng đó.
- Kiểm tra metadata, kích thước UTF-8 và SHA-256 từng phần ở bước xem trước và trước khi ghi khôi phục. Sao lưu tự động xác minh lại bản vừa ghi trước khi xoay vòng. Bản V1 vẫn được đọc, bản cũ thiếu manifest có cảnh báo ở hộp thoại.
- Bản ZIP/JSON vẫn chuyển được giữa máy. Các trường metadata và checksum phục vụ kiểm tra nhất quán của tệp. Xác thực nguồn, binding databaseId và swap có journal cho snapshot SQLite native tiếp tục để mở.

## Xoay vòng bản sao SQLite trên Windows

- Bản SQLite tạo qua luồng ghi vào thư mục sao lưu có xác nhận quản lý kèm theo, bảo vệ bằng Windows DPAPI CurrentUser. Xoay vòng xác minh đường dẫn, databaseId, kích thước, SHA-256 và tính toàn vẹn trước khi xóa. Các bản cũ thiếu xác nhận, khác nguồn, bị đổi tên hoặc hỏng được giữ lại.
- Xác nhận quản lý dùng cho retention. Xác minh owner và quyền restore, Manifest V2 native trong endpoint, và journal phục hồi vẫn để mở.

## Nhật ký hoàn tác cài đặt và danh mục

- Ghi mục dự định thay đổi vào bản chụp hoàn tác trước khi ghi cài đặt hoặc danh mục. Hoàn tác theo các mục trong nhật ký, giữ dữ liệu ngoài lần khôi phục và các mục đã được người dùng sửa lại. Với bản chụp cũ, chỉ khôi phục các giá trị có trong bản chụp.
- SQLite kiểm tra phiên bản trước khi xóa mục do khôi phục tạo. Chặn hai thao tác khôi phục hoặc hoàn tác đồng thời trong cùng cửa sổ. Kiểm lại công ty, tài khoản và giấy phép giữa các bước nhập.
- Phạm vi hoàn tác là cài đặt và danh mục. Journal cắt chuyển toàn bộ tệp SQLite native vẫn cần nghiệm thu riêng.

## Chốt nghiệm thu theo issue #94

- Main run 46659591208 lỗi khi tải lại thẳng từ test: bộ lọc SQLite vừa lưu chưa xong. Test company-scope của candidate chờ ghi trước khi tải lại và xác nhận đúng công ty. Ca riêng ghi chậm vẫn đi qua luồng reload thật của ứng dụng.
- License multi run 46874191730 chờ cảnh báo khi chưa vào đúng công ty. Ca sửa tại 4b9c069 chạy đạt trong CI 46877429430; full CI 46879249791 cũng đạt tại 202e976. Hai kết quả này là lịch sử; CI của mã mới cần chứng cứ theo SHA mới.
- Install Admin có đăng ký và xác thực lại qua Windows CredUI/LogonUser, ràng buộc SID lưu DPAPI. Luồng CLI chưa được nối với phân quyền các endpoint nghiệp vụ. Node reference chỉ xoay vòng SQLite có bằng chứng HMAC của bản cài và cùng databaseId.
- Google Sheets kiểm lại ngữ cảnh và quyền ghi trước từng yêu cầu, dừng ghi log vào phiên cũ. Bộ cài QA lưu BUILD_INFO và SHA256SUMS sau nghiệm thu, gồm SHA candidate và bản nâng cấp nguồn.
- Ma trận ghi PARTIAL cho các ca XH đã có bằng chứng một phần. Chưa thấy ID và expected gốc của 8 tiêu chí OWN trong hồ sơ e595820. Chưa nâng phiên bản, ký, gộp main hoặc phát hành.

## Kiểm tra phục hồi SQLite bằng Install Admin

- `HAKDocs.exe --preflight-sqlite-restore "<đường dẫn đầy đủ>"` yêu cầu xác thực lại SID đã đăng ký qua Windows, rồi kiểm tra chỉ đọc. Chọn bản SQLite do luồng sao lưu vào thư mục của HAKDocs tạo và có xác nhận DPAPI. Đóng ứng dụng trước khi kiểm để DB đích không còn WAL/journal đang hoạt động.
- Kiểm file định danh của đích khớp databaseId trong DB, nguồn khớp cùng databaseId, đường dẫn và checksum trong xác nhận, schema và integrity. Từ chối bản legacy thiếu xác nhận, bản đổi đường dẫn, bản có journal, sai databaseId hoặc đường dẫn trỏ tới chính DB đích.
- Bước này cung cấp kết quả kiểm tra trước phục hồi, không cấp quyền HTTP và không thay thế DB. Binding owner, Manifest V2 native ở endpoint, khóa xuyên tiến trình, staging và rollback khi cutover vẫn mở.

## Xác minh lại bản SQLite đã chuẩn bị

- `HAKDocs.exe --verify-prepared-sqlite-restore <mã thao tác>` xác thực lại SID, mở journal DPAPI và kiểm lại snapshot cùng đích dưới khóa chuẩn bị. Từ chối thư mục staging dang dở, journal sai, bản chép hoặc đích đã đổi hash/kích thước, sai databaseId/schema hay còn journal SQLite.
- Self-test kiểm snapshot đã đổi, journal hỏng, mã staging dang dở và đích thay đổi trước khi xác minh lại. Cơ sở dữ liệu thật không bị thay thế. Cutover, kiểm owner, rollback và nghiệm thu nghiệp vụ production vẫn mở.

## Baseline (trước khi sửa, SHA 3c58a63, Node 22.23.5, Linux)
`npm run check` OK · `format:check` OK · `lint` OK · `npm test` **741/741** · smoke OK · e2e license-reset OK. Không có lỗi sẵn có phát hiện. Chưa chạy: `quality`, `release`, toàn bộ `e2e:*` còn lại, CI GitHub, mọi thứ cần Windows.

## Đã làm (chi tiết ở `HAK_CONFORMANCE_REPORT.md` mục 3, 6–10)
Khóa đăng nhập sai bền theo tài khoản (hỏng → khóa 15 phút) · mốc đồng hồ · hết hạn chặn ghi (kể cả giữa phiên) · 3 vai trò + Quản trị bản cài + step-up (kể cả chạy ngầm) · journal nạp / gia hạn giấy phép · Mã HS 10 số · diff trường khóa khi nạp lại · mật khẩu mới tối thiểu 8 ký tự · cấu hình Google Sheet chỉ Quản trị.
Kiểm thử cục bộ: `npm test` 787/787 · check/lint/format · `npm run quality` (gate không lỗi) · `npm run release` · smoke · 55/55 lệnh e2e của workflow CI. CI GitHub (test 18/20/22, smoke, accept-windows) xanh trên SHA của từng PR trước khi gộp.

## Quyết định đã nhận
B1: giữ một kho, lọc theo công ty. D1: chặn ghi khi hết hạn (đã triển khai, đợt 2).

B4: làm Install Admin + 3 vai trò (đã triển khai lớp ứng dụng, đợt 3).

## Blocker
B2 không có Windows/bộ cài liền trước · B3 recovery cần protocol có mục đích đã ký (kể cả quên mật khẩu Quản trị bản cài). Chi tiết và quyết định cần chủ dự án: báo cáo mục 4.

## Ma trận đầy đủ
`HAK_CONFORMANCE_MATRIX.md` (72 TC + 48 LC, kiểm máy): PASS 47 · PARTIAL 48 · IMPLEMENTED 6 · DEFERRED 9 · NOT_STARTED 9 · N/A 1.

## Còn lại (không làm được trong môi trường này hoặc cần quyết định)
1. Lớp tin cậy HAKDocs (C#): kiểm tra vai trò / giấy phép hết hạn / token theo vai trò (TC-09, TC-61) — cần build và test trên Windows.
2. Bộ cài: Windows sạch, nâng cấp từ bản production liền trước, NSIS `-WX` (G3, TC-08/27/28/30/64/66/70).
3. B3: khôi phục mật khẩu bằng CapPhep — HAKR1 đã duyệt 7/7 và triển khai pha 0b–3 (issuer HTML, verifier trong app, E2E bằng khóa thử), cờ `HAK_RECOVERY_V1` TẮT mặc định. Còn pha 4: bật theo bản phát hành (cần khóa ghim thật + quyết định phát hành); các sản phẩm khác làm ở repo riêng.
4. Mật khẩu: scrypt không có trong WebCrypto của trình duyệt — cần thư viện wasm được duyệt, hoặc ghi nhận ngoại lệ (giữ PBKDF2 210.000 vòng).
5. Một kho / một tiến trình (B1 đã chọn): TC-01, 15–26, 35–38, 57–68 giữ trạng thái ngoại lệ có ghi nhận.
6. Crash thật ở mức tiến trình / Windows cho journal; journal toàn DB; đóng giao dịch dài (OCR / import) khi giấy phép hết hạn giữa phiên.

## Việc dở dang đã sắp xếp (tạm dừng theo yêu cầu, 2026-12-01)
- **PR #82** (ma trận đầy đủ, crash injection, TC-54) mở; sau khi tiếp tục: kiểm CI đúng SHA hiện tại rồi gộp (chủ dự án đã cho phép "gộp khi CI xanh").
- **Đã làm và nghiệm thu cục bộ:** sổ tác vụ + drain khi đổi công ty / đăng xuất (`app/js/tasks.js`, `tests/tasks.test.cjs`, `tools/e2e-switch-guard.cjs`); TC-17, TC-43 PASS, TC-16 PARTIAL.
- **Đã viết, CHƯA nghiệm thu, nằm riêng ở `docs/wip/`:** nâng cấp công cụ cấp phép HTML (LC-06–09, 25–27, 31) — xem `docs/wip/README.md`. Không nằm trong mã chạy.
- **Chưa làm:** nâng số phiên bản và dựng / đăng bộ cài mới (cần chủ dự án chốt số phiên bản); kiểm tra vai trò ở HAKDocs; xác thực OS cho chế độ một người; license / tài khoản trong trình duyệt qua nâng cấp bộ cài.
