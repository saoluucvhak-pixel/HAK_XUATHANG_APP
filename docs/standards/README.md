# HAK_XUATHANG_APP — Bộ bàn giao hợp nhất V3.3 (02/12/2026)

Đọc đầu tiên [Prompt hợp nhất](HAK_AGENT_MASTER_PROMPT_CONSOLIDATED.md), [Execution Master](11_ACCEPTANCE_EXECUTION/HAK_EXECUTION_MASTER_V3.3_CONSOLIDATED.md), [O04](11_ACCEPTANCE_EXECUTION/HAK_O04_RECOVERY_IMPLEMENTATION_DIRECTIVE.md). Issue [#94](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/issues/94). Master gốc, Recovery DRAFT, RC1 giữ để truy vết. Phụ lục 02_XUATHANG, checkpoint lịch sử phải refresh. Không checkout nhánh tài liệu thay code. Giữ B1/D1/B4, C# HAKDocs/HTML Chromium/SQLite-IndexedDB, không ép Electron. Xác minh 20 bảng và 12 bảng owner chưa rõ theo checkpoint; 8 OWN tiêu chí bổ sung. Giữ PBKDF2 210000 và HAK V4.

---
## README lịch sử

# Bàn giao nghiệm thu HAK_XUATHANG_APP — Issue #94

Nguồn chung: 6 file Master, 4 file Recovery DRAFT và HTML RC1 sao nguyên bản từ FSC commit 203ea17ff50e43312d45e9d649f4e8a1c0915dd8, Git blob SHA trùng. 4 file phụ lục XH lấy từ bản tài liệu đã cung cấp, kiểm đọc lại nội dung. Các checkpoint trong phụ lục là lịch sử, không phải HEAD hiện tại. Không dùng phụ lục FSC cho XH.

Đọc đầy đủ 01_MASTER, 02_XUATHANG, 04_RECOVERY_DRAFT, 10_LICENSE_CENTER và [Issue #94](https://github.com/saoluucvhak-pixel/HAK_XUATHANG_APP/issues/94). Inventory evidence/SOURCE_TREE_SNAPSHOTS.json là cây Git tracked paths kèm blob SHA tại main và PR #91–93, không phải rà soát từng file, không phải bằng chứng test. Refresh inventory ở HEAD nghiệm thu, phân loại source/generated/vendor/binary. Không dùng nhánh tài liệu này thay thế nhánh code.

## Hồ sơ bắt buộc
Duy trì HAK_PROGRESS.md, HAK_IMPLEMENTATION_MANIFEST.json, HAK_CONFORMANCE_REPORT.md, HAK_ACCEPTANCE_MATRIX.md hoặc HAK_CONFORMANCE_MATRIX.json/MD tương đương; migration/rollback, security, nghiệp vụ, Windows installer, hướng dẫn và CHANGELOG (NHAT_KY_PHIEN_BAN.md nếu tương đương). Không tạo hồ sơ trùng chức năng. Hoàn thiện inventory toàn cây, rà soát code, đối chiếu từng PR (base/head/merge SHA, diff, dependency, CI), ma trận tiêu chuẩn và bằng chứng, tương thích RC1, gap list, báo cáo nghiệm thu và điều kiện phát hành.

## Gate nghiệm thu
- G0: baseline, phạm vi/quyền, inventory, mapping TC72/LC48/XH15 và RC60 dự thảo, cập nhật checkpoint cũ. 195 lượt đối chiếu, không phải 195 PASS.
- G1: native trusted session/authorization/owner binding, lockout bền, context, license/clock, DB/backup/restore/migration, negative test, fault injection, dependency audit. Không tin renderer; không gán owner từ MST đối tác.
- G2: E2E app thật đa công ty A→B→C→A theo ngoại lệ B1 đã duyệt, role, switch, expiry, renew, backup/restore, dữ liệu, chứng từ, kỳ chốt, mẫu in. RC1 ↔ verifier XH bằng test key: kích hoạt, gia hạn, sai product/máy/MST/key/signature, hết hạn; không thay khóa thật. Kiểm vault cũ, sổ phát hành, xử lý lỗi. Recovery production BLOCKED.
- G3: Windows sạch, production liền trước (v2.27.1 tại checkpoint) → candidate, cài mới/cài lại/upgrade/rollback, bảo toàn dữ liệu/giấy phép, QA/production separation và scan artifact, không auto publish trái quyền.
- G4: full CI đúng HEAD, không P0/P1 áp dụng chưa đạt, tài liệu và rollback đầy đủ. PASS có SHA, lệnh, fixture, môi trường, expected/actual, log/run/job/artifact; N/A giải trình, DEFERRED cần phê duyệt và không bỏ P0/P1. CI xanh không thay thế nghiệm thu. B1 không được coi là đạt cô lập vật lý V3.3.
- G5: Staff triển khai, KCS kiểm độc lập, CEO phê duyệt đúng SHA; chỉ merge khi G0–G4 đạt và có quyền, kiểm lại main sau merge. Release/tag/sign/publish có quyền riêng.

## Ràng buộc ưu tiên
Giữ B1/D1/B4 theo quyết định hiện hữu, kiến trúc hybrid HTML/JS + HAKDocs C# + SQLite/IndexedDB/NSIS, Product ID/public key/HAK V4/công thức XH/phiên bản. Không bật HAKR1 production, đặc tả chính thức chưa có. Không đưa khóa thật, mật khẩu, vault, dữ liệu thật, token lên repo. Không tự tăng version, không merge/tag/release khi chưa đủ điều kiện và phê duyệt. Cập nhật các PR Staff/KCS hiện hữu, không mở PR thay họ. Khi thiếu chứng cứ ghi PARTIAL/BLOCKED/NOT_RUN, không xác nhận DONE. Nhánh này chỉ bàn giao tài liệu, không phải bản ứng dụng release-ready.

## Revision chung 02/12/2026 — chống tắc nghẽn
Áp dụng 01_MASTER đã cập nhật và mục 8 Execution Master. O01/O02/O04/O06 chỉ chặn đúng phần phụ thuộc; chủ động xử lý phần độc lập, Windows CI, QA khóa thử, fault injection, kiểm thử và cập nhật bằng chứng đúng SHA. Không tự thêm gate hoặc yêu cầu duyệt từng việc kỹ thuật đã được giao quyền. Authenticode chỉ bắt buộc theo policy áp dụng. Không coi tự rà soát là KCS độc lập, QA là production, hay fault injection là mất điện vật lý. Giữ nguyên quyền merge/release và phê duyệt wire/trust/production. Hoàn thiện draft đến mức có thể, không treo toàn dự án. Nguồn chung: https://github.com/saoluucvhak-pixel/HAK_APP_FSC/tree/cdeefe804464283d5982b0a02530e4d671cd50f2 .
