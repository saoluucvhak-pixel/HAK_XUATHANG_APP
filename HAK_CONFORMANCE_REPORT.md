# HAK CONFORMANCE REPORT — HAK_XUATHANG_APP (V3.3 / License V1.1 / Dev V1.0)

Trạng thái tổng: **PARTIAL** (G0 đạt một phần, G1 một phần, G2–G5 chưa đạt/BLOCKED). Không phải chứng nhận, không phải release-ready.
Repo: saoluucvhak-pixel/hak_xuathang_app · base `main` @ `3c58a63` (v2.27.1) · nhánh `claude/epic-volta-sw0cz3` · PR: chưa tạo (chưa được cấp quyền) · Product ID `com.hakgroup.xuathang`.
Môi trường kiểm thử: Linux, Node 22.23.5, Chromium/Playwright. **Không có Windows, không có bộ cài production liền trước.**

## Checkpoint #94 — 02/12/2026

Trạng thái PARTIAL. Nguồn main `98edcdb`, candidate kế thừa `09e7006`, tiêu chuẩn ghim `e595820`. Xem `HAK_PROGRESS.md` cho kiểm thử, bằng chứng SHA và phần còn lại. Các nhận định kiến trúc lịch sử bên dưới phản ánh mốc cũ. Quyết định hiện hành B1 giữ một kho dùng chung và yêu cầu cưỡng chế quyền theo từng công ty tại native.

Đã tải và đối chiếu checksum bộ cài nguồn v2.27.1. Bằng chứng này xác nhận tệp đầu vào thử nâng cấp. Nghiệm thu nâng cấp bản v2.28.0, A→B→C→A theo principal native, recovery O04 và quyền phát hành vẫn chưa được xác nhận.

## 1. Kết luận kiến trúc (chặn lớn nhất)

Chuẩn V3.3 mô tả **mỗi hồ sơ công ty cô lập** (registry `companies.json`, dataDir/backupDir/auth/audit/clock riêng, Launcher, một tiến trình một hồ sơ, journal giao dịch, databaseId, tombstone). App này (v2.27.x) là **một kho dữ liệu dùng chung**: nhiều công ty nằm cùng `hak.db`/IndexedDB và chỉ được **lọc theo phạm vi công ty** (`hak.license.v1.licenses[MST]`, công tắc "Xem tất cả công ty"), một tài khoản quản trị cho cả máy. Chuyển sang mô hình cô lập là **đổi kiến trúc + migration dữ liệu thật** và đụng nghiệp vụ hiện hành (báo cáo gộp nhiều công ty). Không tự quyết trong phiên này: ghi **BLOCKED B1**, chờ quyết định chủ dự án. Phần độc lập an toàn đã làm (mục 3).

## 2. Ma trận yêu cầu (TC-01–TC-72). **Bản đầy đủ từng mã (cả LC-01–LC-48) nằm ở `HAK_CONFORMANCE_MATRIX.md`** (sinh từ JSON, kiểm máy bằng `tests/conformance-matrix.test.cjs`); bảng nhóm dưới đây là bản tóm lược lịch sử. PASS chỉ khi đã chạy

| Nhóm | Trạng thái | Bằng chứng / lý do |
|---|---|---|
| TC-29 hồi quy nghiệp vụ, TC-72 (một phần) | **PASS (phạm vi test tự động trên Linux)** | `npm test` 750/750; `npm run smoke`; e2e `license-reset`, `license-multi`, `license-company`, `login-modes`, `roundtrip`, `roundtrip-cross`, `persist-keys` (+SQLite), `month-backup` đều đạt trên SHA làm việc. Chưa chạy full CI trên GitHub, chưa có so sánh trước/sau trên dữ liệu thật |
| TC-05, TC-71 (clock) | **PARTIAL** | Mốc đồng hồ lớn nhất, lùi >5 phút = bất thường (`tests/license-clock.test.cjs`, 5 test). Chưa có: chặn nghiệp vụ khi bất thường (xem quyết định D1), clock toàn app tách khỏi `hak.license.v1`, recovery khi mất mốc, kiểm trong phiên |
| TC-39 (lockout bền) | **PARTIAL** | Khóa thử sai bền, tăng dần ≤15 phút, loại khỏi sao lưu/khôi phục (`tests/auth-lockout.test.cjs`, 4 test + e2e license-reset). Chưa có: lockout theo tài khoản/hồ sơ, hỏng file lockout → fail closed có recovery |
| TC-02, TC-03, TC-06 (một phần), TC-11/12 (một phần), TC-40/41 (một phần), TC-49/51/52 (một phần) | **PARTIAL (đã có từ trước, không đổi)** | Khóa trường theo giấy phép, `normTax` 10/10-3/13 số, chặn restore/nhập gói khác công ty, khôi phục mật khẩu bằng HAKA4+.haksetup đúng yêu cầu/hết hạn/dùng một lần. Chưa đối chiếu từng tiêu chí chuẩn, chưa có test phủ định đủ, MaHS 10 số chưa kiểm ở mọi điểm ghi |
| TC-01, 04, 15, 16, 17, 18, 20–26, 35, 36, 38, 42, 43, 45, 57–68 | **NOT_STARTED / FAIL do kiến trúc (B1)** | Cần registry/context/dataDir/journal/Launcher/task registry/databaseId. Hiện không có, không giả lập |
| TC-07, 14, 46, 58–60 (gia hạn/migration giao dịch) | **NOT_STARTED** | Gia hạn hiện nạp trực tiếp, chưa journal/pending riêng/diff trường khóa/crash injection |
| TC-09, 10, 31, 32, 44, 61, 67 (quyền, IPC) | **NOT_STARTED (B4)** | Chưa có Install Admin, 3 vai trò admin/entry/view, `can()`/`authorizeOperation`, danh mục endpoint HAKDocs ↔ quyền |
| TC-33, 50, 53–56 (recovery đủ phạm vi) | **BLOCKED (B3)** | V4 không xác thực mục đích/phạm vi; recovery hiện dùng HAKA4+.haksetup cùng cặp yêu cầu. Không tự phát minh protocol; cần đặc tả mở rộng được phê duyệt |
| TC-08, 27, 28, 30, 64, 66, 70 (bộ cài) | **BLOCKED (B2)** | Cần Windows sạch + bộ cài production liền trước + NSIS `-WX`; chưa chạy |
| TC-13, 19, 34, 37, 47, 48, 52, 69 | **NOT_STARTED** | Phụ thuộc journal/restore staging/hợp lệ hóa gói/CI đúng SHA |
| TC-65 (A→B→C→A qua tiến trình mới) | **N/A hiện tại, FAIL theo chuẩn** | Một tiến trình, một kho |
| LC-01–LC-48 | **N/A cho repo này** | Đây là phía issuer (CapPhep); repo chỉ chứa bản sao `tools/HAK-CapPhep-MoiApp.html` (không sửa). Phía app: golden fixture V4 qua `tools/license-issuer-sim.cjs` + e2e license-* (PASS các luồng đã nêu). LC-39 E2E với công cụ chính thức: chưa chạy |

Không có test nào ở bảng được đánh PASS mà chưa chạy. Mọi ô PARTIAL nêu rõ phần còn thiếu.

## 3. Thay đổi đã thực hiện (v2.27.1 → nhánh làm việc, chưa tăng phiên bản)

1. `app/js/auth.js`: khóa thử sai **bền** (`hak.auth.lockout.v1`): 5 lần sai → khóa 30 s, nhân đôi mỗi vòng tới 15 phút; xóa khi xác thực/đặt lại thành công; không ghi được trạng thái khóa → từ chối (fail closed); trần 15 phút để đồng hồ lùi không khóa vô hạn. Trước đây chỉ là biến trong bộ nhớ (tải lại trang là hết).
2. `app/js/backup.js`: khóa lockout loại khỏi sao lưu, bản chụp trước khôi phục, xóa-khi-khôi phục; gói nhận vào không đặt lại được lockout/giấy phép của máy.
3. `app/js/license.js`: `clockCheck()` mốc đồng hồ đã xác minh trong trạng thái giấy phép của máy; cảnh báo hết hạn tính theo mốc và báo khi đồng hồ lùi. Hành vi "hết hạn chỉ cảnh báo" **giữ nguyên**.
4. Test mới: `tests/auth-lockout.test.cjs`, `tests/license-clock.test.cjs`; `tools/e2e-license-reset.cjs` xóa lockout khi mô phỏng "đã chờ hết khóa" (trước đó test dựa vào việc tải lại trang làm bộ đếm về 0 — chính là điểm yếu đã sửa).
5. Tài liệu: `HAK_IMPLEMENTATION_MANIFEST.json`, báo cáo này, `HAK_PROGRESS.md`.

Không đổi HAK4/HAKA4/.haksetup, khóa ghim, Product ID, schema DB, bộ cài.

## 4. Quyết định cần chủ dự án

- **D1 — ĐÃ QUYẾT (chặn ghi, vẫn xem/xuất/sao lưu) và ĐÃ TRIỂN KHAI** ở `license-gate.js` (mục 6).
- **B1 — ĐÃ QUYẾT: giữ một kho, lọc theo công ty** (ngoại lệ có ghi nhận so với V3.3 §02/§05/§06: không registry/dataDir riêng/Launcher/một tiến trình một hồ sơ; TC-01, 15–26, 35–38, 57–68 giữ trạng thái N/A-theo-quyết-định, không phải PASS). Bù bằng guard trong kiến trúc hiện tại (mục 6).
- **B3** Giao thức recovery có xác thực mục đích — **đề xuất HAKR1 đã được phê duyệt 7/7 (2026-12-01)**: `docs/DE_XUAT_GIAO_THUC_KHOI_PHUC_HAKR1.md` (không đổi V4, không phải HAK5). Pha 0b xong: bản tham chiếu `tools/hakr1-ref.cjs`, vector vàng `tests/fixtures/hakr1-vectors.json`, `tests/hakr1-ref.test.cjs` (11 test), `LICENSE_PROTOCOL_COMPATIBILITY.md`. Pha 1–3 xong (đợt 7, mục 11): TC-49–56 chuyển từ BLOCKED sang kiểm được bằng khóa thử; cờ capability TẮT mặc định.
- **B4 — ĐÃ QUYẾT và ĐÃ TRIỂN KHAI một phần** (mục 7).
- Mật khẩu tài khoản: tối thiểu 8 ký tự cho mật khẩu MỚI (đợt 6; mật khẩu cũ vẫn đăng nhập được). scrypt không có trong WebCrypto của trình duyệt nên giữ PBKDF2 210.000 vòng — ngoại lệ ghi nhận, cần thư viện wasm được duyệt nếu muốn đổi. Nâng cấp tương thích ngược được (rehash khi đăng nhập) — làm được sau khi được đồng ý đổi chính sách mật khẩu.

## 5. Rủi ro còn mở

Lockout/clock là mốc **cục bộ trên máy**, người có quyền OS/trình duyệt xóa được (đúng giới hạn offline đã nêu trong chuẩn). Lockout dùng chung một bộ đếm cho mọi màn đăng nhập/khôi phục trên máy. Chưa chạy full CI trên GitHub cho SHA cuối; chưa có E2E ≥3 công ty đúng nghĩa chuẩn (e2e-license-multi chỉ là nhiều giấy phép trên một kho).

## 6. Cập nhật đợt 2 (quyết định B1, D1)

**D1 — hết hạn chặn ghi.** `app/js/license-gate.js` bọc các hàm ghi công khai (Archive, Batches, Issued, Catalog, Customs, Yearbook, YearClose, GSync, Backup.restore/pack/undo, Vehicles) và có kiểm tra ở điểm ghi nội bộ (`catalog.js persist`, `gsync.js push/pushSheets`, `backup.js restoreFile/packApply/undoRestore`). Phạm vi theo công ty đang làm việc; hạn tính theo mốc đồng hồ; không chặn xem/in/xuất/sao lưu/gia hạn/khôi phục mật khẩu. Test: `tests/license-gate.test.cjs` (6), `tools/e2e-license-expiry.cjs` (IndexedDB và SQLite). TC-04, TC-47 (một phần): **PARTIAL** — lớp chặn ở ứng dụng, chưa ở HAKDocs; chưa đóng giao dịch đang chạy giữa phiên (TC-47) và chưa phủ mọi đường ghi (cấu hình công ty, một số store nội bộ của Yearbook/Archive gọi trực tiếp).

**B1 — một kho.** Không đổi dữ liệu. Phần còn làm được trong kiến trúc này: kiểm MST ở mọi điểm ghi, audit từ chối, test cô lập A/B/C trên cùng kho.

## 7. Cập nhật đợt 3 (B4: vai trò, Quản trị bản cài)

**Đã làm:** `permissions.js` (ma trận mục 08, mặc định từ chối, `lastAdminProblem`), `permission-gate.js` + điểm kiểm tra nội bộ (catalog persist, gsync push, backup restore/pack/undo/saveAll), `auth.js` (`role/can/authorize`, `manageUsers` với step-up và Quản trị chính bất khả xâm phạm, `stepUp`, `setInstallAdmin`, màn "Tài khoản và vai trò", màn Quản trị bản cài), lược đồ `hak.auth.v1` nhiều tài khoản + `install` + `archivedUsers` (`util.js`), step-up ở thêm/nạp lại giấy phép (`license.js`). Test: `permissions` (5), `auth-schema-roles` (4), `e2e-roles` (IndexedDB + SQLite). Đổi kỳ vọng có chủ đích ở `e2e-login-modes`: về chế độ một người nay giữ tài khoản cũ ở `archivedUsers` (chuẩn yêu cầu giữ); bất biến "không còn tài khoản hoạt động" vẫn kiểm.

| TC | Trạng thái | Ghi chú |
|---|---|---|
| TC-09 | PARTIAL | Default-deny ở lớp ứng dụng (e2e-roles). Chưa có ở HAKDocs (HTTP localhost) — người gọi thẳng API vẫn qua được; cần danh mục endpoint + token theo vai trò |
| TC-10 | **PASS (lớp ứng dụng)** | `lastAdminProblem` + Quản trị chính bất khả xâm phạm + schema từ chối nạp thiếu Quản trị (`tests/permissions`, `auth-schema-roles`) |
| TC-31 | PARTIAL | Launcher chưa có (B1); thao tác giấy phép cần step-up + vai trò |
| TC-32 | PARTIAL | Step-up cho users.manage/company.add/license.update/auth.mode (mật khẩu); đổi mode chưa step-up OS cho chế độ một người (BLOCKED: xác thực OS) |
| TC-44, TC-67 | PARTIAL | Quản trị bản cài tách mật khẩu, không đọc dữ liệu qua nó; chưa có "gỡ/đăng ký lại hồ sơ" (B1) |
| TC-33, 50–56 | BLOCKED (B3) | Quên mật khẩu Quản trị bản cài không khôi phục được bằng CapPhep |
| TC-55 | PARTIAL | Đổi vai trò/vô hiệu/đặt lại → `stamp` đổi → phiên cũ mất quyền (e2e). Tài khoản khác không đổi |

**Chưa làm / giới hạn:** step-up chưa gắn cho đổi thư mục/restore/đóng năm (đã có kiểm tra vai trò Quản trị, chưa hỏi lại mật khẩu); mật khẩu vẫn PBKDF2 210.000 vòng, tối thiểu 8 ký tự cho mật khẩu mới (scrypt chưa có trong trình duyệt); lockout dùng chung một bộ đếm cho cả máy (chưa theo tài khoản); `entry` vẫn đổi được cấu hình công ty không khóa (Config chưa gắn quyền); quyền chỉ ở lớp ứng dụng.

## 8. Cập nhật đợt 4 (journal nạp / gia hạn giấy phép, kiểm Mã HS)

**Journal giao dịch giấy phép** (`license.js`: `commitGrant`, `journalBegin`, `journalRollback`, `recoverJournal`). Journal nằm trong trạng thái giấy phép của máy (cùng một khóa) nên commit giấy phép và xóa journal là **một lần ghi**: còn journal = chưa commit. Trước khi đổi cấu hình công ty, ghi journal bền kèm ảnh chụp danh sách công ty và bản sao công ty cũ. Lỗi hoặc crash trước commit → khôi phục ảnh chụp, giữ giấy phép cũ và yêu cầu đang chờ (thử lại được). Journal hỏng / quá 1 MB / sai phiên bản → chặn mở với `RECOVERY_REQUIRED`, giữ bằng chứng, không đụng dữ liệu. Hai giao dịch đồng thời: một chạy, một `TASK_BUSY`. Còn journal thì không mở giao dịch mới. Khôi phục idempotent. Test: `tests/license-journal.test.cjs` (9, fault injection từng pha: ghi journal, lưu cấu hình, ghi commit, crash giữa chừng, crash sau commit, journal hỏng, đồng thời, "Cài mới").

**Mã HS** (Xuất hàng, đúng 10 chữ số, chuỗi, giữ số 0 đầu): giấy phép **mới** thiếu hoặc sai Mã HS bị từ chối trước khi mở journal / đụng dữ liệu (`LOCKED_FIELD_WRITE`); nhập / khôi phục cấu hình có Mã HS công ty sai bị từ chối trước khi ghi (`util.js`); giấy phép cũ đã lưu có Mã HS sai không bị sao chép / khóa vào công ty; form Cài đặt công ty đã kiểm sẵn. Test: `tests/license-mahs.test.cjs` (6), `e2e-license-company` (thiếu / sai Mã HS). Đã sửa fixture e2e-license-multi / company (thêm `MaHS` cho công ty thử) và kỳ vọng khóa trường (thêm `maHs`) vì giấy phép mới nay bắt buộc có Mã HS; bất biến cũ (chỉ khóa trường có giá trị trong giấy phép) vẫn kiểm.

| TC | Trạng thái | Ghi chú |
|---|---|---|
| TC-07, TC-14, TC-46 | **PARTIAL → đạt phần nạp / gia hạn** (unit fault injection) | Lỗi / hủy giữ license và công ty cũ. Chưa có crash injection ở mức tiến trình thật / Windows, chưa journal cho metadata DB (chưa có databaseId, B1) |
| TC-58 | PARTIAL | Pha license + cấu hình có journal; registry / settings riêng chưa có (B1) |
| TC-59 | PARTIAL | Không có "migration license legacy" riêng; di trú `active → licenses` chưa qua journal |
| TC-60 | **PASS (unit)** | Hai submit đồng thời: chỉ một giao dịch (`TASK_BUSY`); chưa kiểm hủy giữa xác minh bằng UI |
| TC-68 | PARTIAL | Journal hỏng / quá giới hạn fail closed; chưa có allowlist đường dẫn (không có file journal) |
| TC-40, TC-41 | PARTIAL | Mã HS: kiểm ở nạp giấy phép + nhập / khôi phục cấu hình + form; chưa kiểm ở lớp HAKDocs |

**Chưa làm:** hợp nhất `announce` (nhật ký `LICENSE_COMPANY_*` và toast được ghi **trước** commit; nếu rollback thì có nhật ký `LICENSE_TX_ROLLED_BACK` kèm theo, chưa gộp); Mã HS từng BKLS (nhập tay theo chứng từ) không bị chặn để không đổi nghiệp vụ; Mã HS ở tờ khai / chứng từ không có nguồn từ công ty.

## 9. Cập nhật đợt 5 (hoàn thiện đợt 3–4)

- **Khóa đăng nhập theo từng tài khoản** (`auth.js`): nhóm khóa `u:<tên đăng nhập>` / `install` / `*`, lược đồ `{v:2,b:{…}}` (đọc được dạng phẳng cũ), tối đa 100 nhóm, khóa tài khoản này không khóa tài khoản khác. Test: `tests/auth-lockout.test.cjs` (7). TC-39 nâng từ PARTIAL lên đạt phần lockout bền theo tài khoản; còn thiếu: hỏng dữ liệu lockout → recovery có hướng dẫn riêng (hiện coi như chưa có khóa, không khóa nhầm).
- **Xác nhận lại mật khẩu chạy ngầm** (`requireStepUp`, hộp `#authStepUp`): khôi phục / nhập gói / hoàn tác khôi phục (`data.restore`) và đổi thư mục (`config.paths`) ở chế độ tài khoản; xác nhận đúng thì 5 phút không hỏi lại; hủy → `OPERATION_CANCELLED`. Chế độ một người chưa có thông tin xác thực để hỏi (BLOCKED: xác thực OS). TC-32 PARTIAL → phủ thêm restore / config.paths. Đã cập nhật e2e chạy chế độ tài khoản (`tools/e2e-stepup.cjs`; roundtrip, month-backup, persist-keys, import-hostile, login-modes, roles).
- **Chênh lệch trường khóa khi nạp lại giấy phép** (`previewCompanyChanges`): nạp lại cùng MST (chế độ "renew") hiển thị các trường sẽ đổi (cũ → mới) và phải tích xác nhận trước khi ghi (chuẩn V3.3 mục 07). Chế độ cài / cập nhật lúc khởi động chưa hỏi (chưa có người dùng đăng nhập).
- **Hết hạn giữa phiên** (`license-gate.js tick`, kiểm mỗi 60 giây): báo một lần, ghi `LICENSE_EXPIRED_IN_SESSION`, các hàm ghi bị chặn từ lúc đó; việc đang lưu dở tự hoàn tất. TC-47 PARTIAL → đạt ở lớp ứng dụng; chưa ép đóng giao dịch dài (OCR / import) và chưa ở HAKDocs.
- **Còn lại, cần quyết định hoặc môi trường:** chính sách mật khẩu (tối thiểu 8 ký tự; scrypt không có trong WebCrypto của trình duyệt nên cần thư viện wasm được duyệt, nếu không thì giữ PBKDF2 và ghi ngoại lệ); lớp tin cậy ở HAKDocs (C#, cần build Windows); crash thật / bộ cài trên Windows; recovery CapPhep (B3).

## 10. Cập nhật đợt 6 (hoàn thiện)

- **Mật khẩu mới tối thiểu 8 ký tự** (`pwProblem`); mật khẩu đang dùng không bị buộc đổi. TC mục 08: đạt phần độ dài; KDF giữ PBKDF2 (ngoại lệ, xem mục 4).
- **Khóa đăng nhập hỏng → đóng an toàn** (TC-39): dữ liệu khóa không đọc được / sai cấu trúc không còn bị coi là "chưa có khóa"; ghi bản lành và tạm khóa mọi tài khoản 15 phút rồi tự lành (`tests/auth-lockout.test.cjs`, 9).
- **Cấu hình Google Sheet chỉ Quản trị** (`config.paths`); Nhập liệu / Chỉ xem bị từ chối và ghi `PERMISSION_DENIED`.
- **Nhật ký giấy phép chỉ phát sau commit**: giao dịch bị hoàn tác không còn để lại dòng `LICENSE_COMPANY_*` sai sự thật; lỗi nhật ký sau commit không làm hỏng giao dịch (`tests/license-journal.test.cjs`, 10).
- **Tài liệu:** `DATABASE_MIGRATION.md` (chỉ mục di trú / giao dịch / rollback), `HAK_PROGRESS.md` cập nhật checkpoint 3.
- **Đã chạy thêm:** `npm run quality`, `npm run release`, 55/55 lệnh e2e của workflow CI (trước đó chưa chạy hai lệnh đầu).

## 11. Cập nhật đợt 7 (HAKR1 pha 1–3: issuer, verifier trong app, E2E)

- **App** (`recovery.js`, `auth.js`, `util.js`, `license.js ensureMachine`): yêu cầu `HAKR1` theo phạm vi (công ty: chọn MST có giấy phép + Quản trị đích; bản cài), pending riêng mỗi phạm vi (thay yêu cầu cũ), xác minh 8 bước, xác minh lại ngay trước ghi, **một lần ghi có kiểm tra phiên bản** gồm: mật khẩu mới + `gid` vào sổ tiêu thụ + bỏ pending + đổi `stamp` (thu hồi phiên cũ); xóa khóa đăng nhập của tài khoản đích; nhật ký `RECOVERY_REQUESTED` / `RECOVERY_REJECTED` / `AUTH_RESET`; khóa thử sai riêng cho nhóm `rec`. Chế độ một người: không có khôi phục. Cờ `HAK_RECOVERY_V1` mặc định tắt.
- **Issuer** (`tools/HAK-CapPhep-MoiApp.html`): mục khôi phục tách biệt, V4 không đổi (`e2e-license-html` vẫn đạt).
- **Test:** `tests/recovery-parity.test.cjs` (3: bản trong app ≡ bản tham chiếu trên 26 ca), `tools/e2e-recovery.cjs` (IndexedDB + SQLite), `tools/e2e-recovery-html.cjs`.

| TC / LC | Trạng thái | Bằng chứng |
|---|---|---|
| TC-49 (admin công ty reset, mật khẩu cũ không cần) | **PASS (khóa thử)** | e2e-recovery bước 1: dữ liệu, vai trò, tài khoản, giấy phép nguyên vẹn; đăng nhập lại bằng mật khẩu mới, cũ bị từ chối |
| TC-50 (quản trị bản cài, không cấp quyền nghiệp vụ) | **PASS (khóa thử)** | e2e-recovery bước 4: chỉ đổi mật khẩu bản cài; không đụng users / giấy phép |
| TC-51 (sai product / máy / yêu cầu / tài khoản / phạm vi) | **PASS (khóa thử)** | recovery-parity + e2e-recovery bước 3 |
| TC-52 (hết hạn, giả mạo, phát lại) | **PASS (khóa thử)** | e2e-recovery bước 1–2, recovery-parity |
| TC-53 (hủy / crash khi đặt mật khẩu) | **PARTIAL** | Hủy / mật khẩu yếu trước commit giữ nguyên, phản hồi dùng lại được (e2e); crash giữa ghi dựa vào CAS một lần ghi, chưa chạy crash tiến trình thật |
| TC-54 (reset khi lockout / hết hạn license) | **PARTIAL** | Khôi phục không phụ thuộc giấy phép còn hạn; D1 vẫn chặn ghi nghiệp vụ; chưa có test riêng "hết hạn + khôi phục" |
| TC-55 (thu hồi phiên đích, giữ tài khoản khác) | **PASS (một phần)** | `stamp` đổi; tài khoản khác không đổi (e2e kiểm số lượng / vai trò) |
| TC-56 / LC-39 (E2E với công cụ cấp phép chính thức) | **PASS (khóa thử)** | `e2e-recovery-html`: CHÍNH HTML cấp, app xác minh bằng khóa công khai của HTML |
| LC-18/19/20/21/23/43/44/45/47/48 | **PASS (khóa thử)** | recovery-parity, e2e-recovery(-html): phạm vi, chéo hai chiều, replay, đồng thời, V4 không đổi, đồng hồ bất thường |
| LC-22 (crash / hủy reset) | PARTIAL | như TC-53 |

**Còn lại:** bật cờ cho bản phát hành (pha 4) cần khóa ghim thật và quyết định phát hành; các sản phẩm khác (repo khác) tự triển khai; crash tiến trình thật / Windows; HAKDocs.

## 12. Cập nhật đợt 8 (ma trận đầy đủ TC/LC, crash injection, TC-54)

- **`HAK_CONFORMANCE_MATRIX.md` / `.json`**: đủ 72 TC + 48 LC, mỗi mã có trạng thái, bằng chứng (tệp có thật, kiểm máy) và ghi chú. Hiện: PASS 47 · PARTIAL 48 · IMPLEMENTED 6 · DEFERRED 9 · NOT_STARTED 9 · N/A 1 (tổng 120). Không có mã nào PASS mà không có test chạy được.
- **Crash injection trên trình duyệt thật** (`tools/e2e-license-crash.cjs`): giao dịch giấy phép "chết" giữa chừng (journal đã ghi, cấu hình công ty đã đổi bền, hoàn tác không chạy) → mở lại app tự phục hồi, ghi `LICENSE_TX_ROLLED_BACK`; journal hỏng → chặn mở, giữ dữ liệu. TC-14, TC-68 nâng lên PASS.
- **TC-54** (`e2e-recovery.cjs`): tài khoản bị khóa thử sai + giấy phép hết hạn: khôi phục bằng HAKR1 vẫn được, khóa của tài khoản được xóa, nhưng ghi nghiệp vụ vẫn bị chặn. TC-54, LC-23 PASS.
- **Quét gói phát hành, NSIS `-WX`, nâng cấp từ bản production liền trước** đã chạy trên runner Windows (run 46595313070): TC-27, TC-70 PASS; TC-66 PARTIAL (dữ liệu ngoài thư mục cài đã kiểm; license/tài khoản trong kho trình duyệt chưa kiểm được bằng script).

### Phần KHÔNG thể hoàn tất trong phạm vi hiện tại (cần quyết định hoặc công việc lớn)
1. **Cô lập hồ sơ công ty (B1):** TC-01, 20, 22, 23, 35, 36, 65 — DEFERRED theo quyết định "một kho". Muốn đạt phải tái kiến trúc + di trú dữ liệu thật.
2. **Kiểm quyền / giấy phép ở HAKDocs (C#):** TC-09, 61 PARTIAL. HAKDocs đã bắt buộc token, Origin, phiên và phạm vi công ty, nhưng vai trò và hết hạn chỉ do ứng dụng kiểm; HAKDocs không có xác thực riêng nên không thể "tin" vai trò do trang web gửi. Cần chuyển xác thực xuống lớp native.
3. **License Center đầy đủ (LC-06–09, 25, 27, 31, 32, 41; P1/P2):** công cụ cấp phép chưa được giao nâng cấp ngoài mục khôi phục.
4. **Chức năng ứng dụng chưa làm:** hộp Lưu/Bỏ/Hủy khi đổi công ty và task registry (TC-16, 17, 43), kiểm path traversal/junction/UNC (TC-21), chặn schema mới hơn (TC-42), xác thực hệ điều hành cho chế độ một người (TC-32).
5. **Môi trường / quyết định phát hành:** TC-30, 66 (license/tài khoản trong trình duyệt qua nâng cấp bộ cài), pha 4 HAKR1 (bật cờ, khóa ghim thật), phát hành bản cài mới (số phiên bản).
