# Prompt bàn giao — hoàn thành HAK_XUATHANG_APP V2.28.0 (agent kế tiếp)

## Bối cảnh
- Repo `saoluucvhak-pixel/HAK_XUATHANG_APP`, nhánh ứng viên **`claude/intelligent-brahmagupta-utz19c`** (PR #95, Issue #94). Chỉ làm trên nhánh này; không force-push, không tạo PR/nhánh tích hợp mới.
- Kiến trúc giữ nguyên: HAKDocs.exe (C#, 127.0.0.1:31879, SQLite qua `installer/native/HakDb.cs`) + giao diện HTML (file://). **B1** = một kho dùng chung, lọc theo công ty. `hak.catalog.v1` giữ dùng chung (quyết định của chủ sở hữu).
- Không có compiler C# cục bộ: build/test C# chạy bằng GitHub Actions Windows (`accept-windows`). Cách đọc CI: `gh api repos/saoluucvhak-pixel/HAK_XUATHANG_APP/commits/<sha>/check-runs`; log job: `gh api repos/.../actions/jobs/<id>/logs`. Chỉ dùng `gh api` REST (GraphQL bị chặn). Quy trình: sửa → commit → push → đọc CI → sửa; không dừng khi đỏ.
- Commit kết thúc bằng 2 dòng: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` và `Claude-Session: https://claude.ai/code/session_01MEWSEb3WVPFZaZKhFRa5ME`.
- Trả lời chủ sở hữu bằng tiếng Việt, ngắn: đã làm / chưa kiểm chứng / cần quyết định. Đại từ trung tính (they/them) khi chưa biết.

## Giới hạn cứng (không làm khi chưa được chủ sở hữu duyệt)
Không đổi version, Product ID, App ID, public key, HAK V4; không bật HAKR1/HAKRA1 production; không merge main, tag, ký, phát hành; không đưa khóa riêng/mật khẩu/mã giấy phép thật vào repo; không bỏ/tắt test; không `npm audit fix --force`; không tự tạo nhóm tiêu chí OWN-* (không có trong tiêu chuẩn chính thức); không mở rộng phạm vi hoặc thêm thủ tục nghiệm thu mới.
Câu hỏi cũ chưa được trả lời: có giữ yêu cầu HAK4 đang chờ khi mở lại hộp thoại giấy phép (v2.27.2) hay không — **không làm khi chưa được xác nhận**.

## Chỉ đạo mới nhất của chủ sở hữu (tóm tắt)
1. Quyền trên đường truy cập thật của giao diện (`/db/query`, `/db/tx`) không được thấp hơn native.
2. `batches`, `batch_files`, `attachments`: owner từ quan hệ nghiệp vụ có căn cứ; `bkls_templates`: mẫu dùng chung; không gán owner cho dữ liệu chưa xác định; không xóa, không cho truy cập trái phép.
3. Không chờ backup production: dùng fixture đại diện; ghi rõ "chưa kiểm kê production".
4. Nhập Excel, PDF, mẫu BKLS và nghiệp vụ hiện hành phải còn chạy; kiểm thử hồi quy.
5. Sau khi sửa xong: CI + `upgrade-production` trên SHA cuối; lập BUILD_INFO, SHA256SUMS, CHANGELOG, KCS theo quy trình hiện hành. **Trình chủ sở hữu một lần**, chỉ kèm tồn đọng thật sự cần quyết định.

## Trạng thái kỹ thuật (đến commit `ffcad5a`; CI của commit này chưa được xác nhận khi viết)
Đã xanh trên `f23c50e`: `accept-windows`, `smoke`, `test` (Node 18/20/22). `upgrade-production` xanh ở `0a04024` (nâng cấp từ 2.27.1, checksum đạt) — **cần chạy lại trên SHA cuối** (workflow_dispatch `upgrade-production.yml` với secret gói giấy phép; POST `actions/workflows/upgrade-production.yml/dispatches`).

Đã làm (đã đẩy):
- H1–H3, M1–M6, Manifest V2, xoay token mỗi lần khởi chạy, CSP, gắn actor/công ty audit từ phiên native (chi tiết ở `HAK_PROGRESS.md`, `docs/BAO_CAO_BAO_MAT_V2.28.0.md`, `docs/BAN_GIAO_NGHIEM_THU_V2.28.0.md`).
- Data Ownership:
  - `archive_data/tickets`: kế thừa từ `archive_records` (cả đường cũ và nghiêm ngặt).
  - `record_versions`: từ chối mặc định.
  - Hợp đồng và chuỗi con (details, addenda, customs_*): owner = `exporter_id` → `customers.company_id` (khách hàng nội bộ); không rõ/mâu thuẫn bị từ chối. **Chỉ thực thi trên đường nghiêm ngặt `/db/native/*`** (`HakDb.cs`: `ContractOwnerExpr`, `AssertOwnedOp`, selftest `ContractChainOwnershipSelfTest`). Trên đường cũ KHÔNG lọc/chặn vì bảng quan hệ là phần chiếu của khối `hak.catalog.v1` dùng chung và `catalogOps` (db-sqlite.js) đọc/ghi toàn bảng — lọc sẽ làm hỏng lưu Danh mục.
  - `batches/batch_files/attachments` trên `/db/query` + `/db/tx` (+ đọc ở đường nghiêm ngặt): owner lưu trong `meta` (khóa `own|<bảng>|<id>|<công ty>`), hiệu lực khi `active_backend=sqlite` và có journal `own.journal.v1`. `OwnershipBackfill` (idempotent, sao lưu `pre-ownership-*.db` trước, journal) xác định: batches ← `issued` tham chiếu (type+fileName; 1 công ty = xác định, nhiều = conflict cách ly, không có = unknown cách ly); attachments ← mã tệp trong mảng `*Files` của hợp đồng/tờ khai có owner xác minh (nhiều công ty = đồng sở hữu). Bản ghi mới được đóng dấu công ty đang làm việc từ phiên đã xác thực. `OwnEnsure` chạy backfill lười trước truy cập có phạm vi; `OwnershipRollback` bỏ dấu + journal và đặt `own.disabled.v1` (không tự bật lại). Route `/db/ownership` (`report`, `assign`): chỉ tài khoản toàn quyền, có step-up mật khẩu, ghi audit — dùng để giải quyết unknown/conflict.
  - `bkls_templates`: SHARED_REFERENCE (giữ nguyên hành vi).
  - Selftest `HAKDocs.exe --selftest-ownership-migration` (đã thêm vào `quality.yml`), e2e `tools/e2e-native-security.cjs` mục "Ownership".
- Công cụ: `tools/ownership-inventory.cjs` (kiểm kê chỉ đọc catalog), `tests/ownership-inventory.test.cjs`.

## Việc đang dở / cần làm tiếp (theo thứ tự)
1. **Xác nhận CI xanh trên `ffcad5a`** (hoặc SHA mới nhất). Lần chạy gần nhất đỏ ở `tools/e2e-native-security.cjs`: HAK admin vẫn thấy đợt của DH (`công ty HAK không được thấy đợt của DH`). Nguyên nhân nghi: backfill ném ngoại lệ (doc JSON hỏng trong `issued`) nên không có journal → không áp dụng; đã sửa bằng parse chịu lỗi + `OwnEnsure`. Nếu vẫn đỏ: lỗi `OwnEnsure`/`OwnershipBackfill` được ghi ra stderr của HAKDocs (`ownership backfill: ...`) — thêm đường ghi vào `security.log` hoặc trả `enforced` + lỗi trong `/db/ownership report` để chẩn đoán, và cân nhắc fail-closed (từ chối truy cập có phạm vi nếu không dựng được journal) thay vì fail-open hiện tại. DB e2e đã ở trạng thái active (`/db/activate` trả "đã kích hoạt").
2. Kiểm thử hồi quy phần bị ảnh hưởng: nhập Excel (đợt), PDF đính kèm, mẫu BKLS, sao lưu/khôi phục (owner nằm trong `meta` nên đi theo bản sao lưu), di trú từ trình duyệt (`app/js/migrate.js`: ghi dữ liệu TRƯỚC khi kích hoạt nên chưa đóng dấu; backfill chạy khi kích hoạt). Kiểm: đợt chưa phát hành chứng từ sẽ thành UNKNOWN (cách ly) sau kích hoạt — cân nhắc/ghi nhận trong báo cáo; `/db/ownership assign` là đường xử lý. Tìm xem UI nào cần phản hồi thân thiện khi 403 "chưa xác định chủ sở hữu".
3. Giao diện/ đường cũ cho nhóm hợp đồng: giữ nguyên (chia sẻ danh mục). Ghi rõ trong ma trận (`HAK_DATA_OWNERSHIP_MATRIX.md`, `HAK_DATA_OWNERSHIP_MANIFEST.json` — manifest đã cập nhật cho batches/attachments/bkls_templates; đồng bộ lại bảng `.md` từ manifest).
4. Kiểm kê production: chưa có bản sao lưu; khi chủ sở hữu cung cấp, chạy `tools/ownership-inventory.cjs` trong môi trường cách ly chỉ đọc, không tải dữ liệu lên GitHub. Ghi "chưa kiểm chứng trên dữ liệu thật" cho tới lúc đó.
5. Hồ sơ nghiệm thu theo quy trình hiện hành, chỉ cho nội dung còn hiệu lực: `HAK_CONFORMANCE_MATRIX.*` (không PASS khi thiếu bằng chứng hành vi + SHA + liên kết CI), `HAK_PROGRESS.md`, `docs/BAN_GIAO_NGHIEM_THU_V2.28.0.md` (mục "Cập nhật nghiệm thu" cần viết lại theo SHA cuối), `docs/BAO_CAO_BO_CAI_VA_NANG_CAP_V2.28.0.md`, BUILD_INFO, SHA256SUMS, CHANGELOG (không đổi số version), KCS độc lập trên hành vi thật của SHA cuối.
6. Chạy lại CI đầy đủ + `upgrade-production` trên SHA cuối; ghi SHA, liên kết run, kết quả.
7. Tồn đọng thật sự (chỉ báo chủ sở hữu khi xong kỹ thuật): (a) số lượng UNKNOWN/CONFLICT thật chờ kiểm kê production; (b) kiểm thủ công hộp thoại bộ cài trên Windows (CI không làm được); (c) câu hỏi HAK4 pending (v2.27.2) nêu trên; (d) bất kỳ chính sách nào không suy ra được từ dữ liệu.

## Tài liệu/ nơi tìm
`HAK_PROGRESS.md` (nhật ký checkpoint), `HAK_CONFORMANCE_MATRIX.json/.md`, `HAK_DATA_OWNERSHIP_MATRIX.md`, `HAK_DATA_OWNERSHIP_MANIFEST.json`, `docs/KE_HOACH_DATA_OWNERSHIP.md` (phát hiện về khối catalog dùng chung — phần "tách theo công ty" đã bị chủ sở hữu loại bỏ), `installer/native/HakDb.cs` (owner logic), `installer/native/HAKDocs.cs` (route, selftest), `tools/e2e-native-*.cjs`, `.github/workflows/quality.yml`, `.github/workflows/upgrade-production.yml`. Tiêu chuẩn pinned: nhánh `origin/handoff/v33-consolidated-20261202`, thư mục `docs/standards/`. Transcript phiên trước: `/root/.claude/projects/-home-user-HAK-XUATHANG-APP/e2461c6a-01ea-5b5d-b40c-5a811f7a66c5.jsonl` (có thể không còn ở môi trường mới).
