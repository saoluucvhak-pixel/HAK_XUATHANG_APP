# Biên bản bàn giao — nội dung còn lại và prompt cho Agent kế nhiệm

Ngày: 2026-12-08 · Repo `saoluucvhak-pixel/HAK_XUATHANG_APP` · Issue #94 · PR tích hợp #95 · Nhánh làm việc `claude/zealous-noether-cgyke9`, đẩy giống hệt sang đầu PR `claude/intelligent-brahmagupta-utz19c`. HEAD lúc bàn giao `84bc881` (mã sản phẩm = `99631cb`).
Ràng buộc giữ nguyên: Group Master V3.3, License Master V1.1, Development Master V1.0; không merge/tag/ký Authenticode/publish; không đổi phiên bản, Product ID, App ID, khóa; HAK V4 và Recovery production OFF; không đưa mã giấy phép, HAK4/HAKA4, dữ liệu/chứng từ thật lên GitHub; không PASS khi thiếu bằng chứng; không tự ký thay KCS.

## A. Đã xong (có bằng chứng)
| Hạng mục | Bằng chứng |
|---|---|
| EXE được ghim | `HAK_QuanLyXuatHang_Setup_v2.27.1.exe` (phiên bản thực 2.27.1), nguồn `99631cb`, setup run 47986192984 / job 147207128173 / artifact 16135221491, SHA-256 `394bcff0d5b80f25afcddaa48c08046d6a76b65b84df28fc6e5a8ee5ea30d364`, `NotSigned`; verify run 48001004515 (SHA = SHA256SUMS = BUILD_INFO, commit khớp, attestation khớp) |
| QR trên BKLS sinh từ dữ liệu thật (Số BKLS, Tên chủ lâm sản, Địa chỉ chủ lâm sản; cấu hình trống ⇒ lấy dòng đang in trên mẫu) | `app/js/qr.js`, `app/js/bkls.js`; test `tests/qr.test.cjs`, `tests/bkls-qr-export.test.cjs`; CI push 47986194166 (5/5, accept-windows 147207125646) giải mã QR từ Word và PDF khớp văn bản |
| Nâng cấp từ production 2.27.1 trên ĐÚNG EXE đã ghim | workflow `upgrade-production.yml` có input `candidate_run_id`/`candidate_sha256`; run 48002529976 / job 147260870957 thành công (giữ giấy phép, tài khoản, dữ liệu, phiên) — môi trường runner CI, không phải Windows 10 QA |
| Gói mẫu A4 để KCS quét giấy | `docs/mau-a4-qr/` (5 mẫu Word+PDF, ảnh xem, `BANG_DOI_CHIEU_QUET.md`, SHA-256 từng tệp), sinh bằng `tools/make-qr-sample-pack.cjs`; máy giải mã khớp 9/9 trang. Dữ liệu GIẢ |
| Phiếu xác nhận ánh xạ QR cho kế toán/pháp chế | `docs/XAC_NHAN_ANH_XA_QR.md` (7 dòng, để trống ký) |
| Hồ sơ KCS mục 1 (một EXE), mục 4 (QR) | `docs/GOI_BAN_GIAO_KCS_V2.28.0.md`, `docs/DOI_CHIEU_BANG_CHUNG_P0-3.md` mục 19–20 |
| Kịch bản Authenticode (không ký) | `tools/win11-kit/Verify-Release.ps1`, `Collect-SanitizedLogs.ps1` |

## B. Đang dở lúc dừng (kiểm tra trước tiên)
1. (ĐÃ XANH) Workflow mới `verify-pinned-exe.yml` (tải artifact 16135221491, kiểm SHA/commit, cài im lặng, chạy nhóm e2e native + chuyển công ty A→B→C + KCS đối kháng + giấy phép trên **HAKDocs.exe đã cài**). Lượt đầu 48002625677 lỗi do tên thư mục dữ liệu giả sai quy ước (`hak-native-fx-`), đã sửa ở `6c16c38`; lượt chạy lại **48002990083 / job 147262362781: SUCCESS** (nhóm e2e native, chuyển công ty A→B→C, KCS đối kháng, giấy phép — trên HAKDocs.exe đã cài từ đúng EXE ghim). Việc còn lại: ghi run/job này vào `GOI_BAN_GIAO_KCS_V2.28.0.md` mục 5.
2. CI HAK quality cho `6c16c38`/HEAD: push 48002989977, 48002987356, pull_request 48002998324 đang chạy. Các lượt cũ trùng đã bị hủy có chủ ý (chỉ đổi tài liệu/workflow).
3. Mục 5, 8, 9 của `GOI_BAN_GIAO_KCS_V2.28.0.md` chưa viết (xem mục C).

## C. Việc còn lại theo chỉ đạo
| # | Việc | Trạng thái | Cần gì / ai |
|---|---|---|---|
| 1 | Bản dựng cuối mang đúng **2.28.0** (`publish=false`), SHA mới, lặp lại mọi cổng trên đúng EXE tải từ artifact (verify, `verify-pinned-exe`, nâng cấp pinned) | CHƯA LÀM — chờ phê duyệt rõ mốc 2.28.0; không đổi tên tệp 2.27.1 để coi là 2.28.0 | Chủ repo duyệt đổi version |
| 2 | KCS quét giấy bằng điện thoại gói `docs/mau-a4-qr/` (in A4, 100%) và điền `BANG_DOI_CHIEU_QUET.md` | NOT_RUN | KCS |
| 3 | Kế toán/pháp chế điền `docs/XAC_NHAN_ANH_XA_QR.md`; nếu khác ánh xạ hiện tại: Agent sửa một lượt, kiểm lại Word/PDF/giấy trên bản cuối. Không mặc định địa chỉ công ty bên xuất = địa chỉ chủ lâm sản | CHỜ XÁC NHẬN | Kế toán/pháp chế |
| 4 | Windows 10 QA cách ly (desktop, tài khoản thường, snapshot, SmartScreen mặc định): cài 2.27.1 chính thức đã kích hoạt cho công ty thử; nâng cấp tương tác trên đúng EXE ghim; mở lại, đăng nhập, đổi công ty; xuất BKLS qua hộp thoại Lưu; so giấy phép/định danh cài đặt, số phiếu, tổng khối lượng, mẫu in, phạm vi công ty; cài lùi; nâng cấp silent trên snapshot riêng; kiểm kê chỉ đọc (số đếm, SHA, log đã lọc bằng `Collect-SanitizedLogs.ps1`) | **BLOCKED_ENV** — phiên này không có máy nào gắn (`list_computer_folders` rỗng) | Máy Windows 10 QA + hồ sơ/giấy phép QA hợp lệ; khi phiên sẵn sàng chỉ nhờ anh Khôi đúng một việc: cấp HAKA4/.haksetup cho mã HAK4 của máy QA qua kênh riêng |
| 5 | Báo cáo một lần tại **Issue #94**: bảng định danh EXE, run/job/artifact, bảng Expected/Actual, kết quả quét giấy + xác nhận ánh xạ QR, Windows 10/rollback, mục còn chặn + người xử lý, quyết định còn thiếu. Tách rõ CI / QA / EXE cuối; không ghi “đạt” khi chỉ có CI xanh | CHƯA ĐĂNG (đã đăng báo cáo vòng trước ở PR #95: issuecomment-7505296710, 7508047530) | Agent kế nhiệm |
| 6 | KCS độc lập đối chiếu ma trận V3.3, mẫu in, Windows, đúng SHA; ký biên bản | NOT_RUN | KCS (Agent không ký thay) |
| 7 | Ký Authenticode đúng EXE đã chốt: SHA trước/sau ký, publisher, timestamp; kiểm lại cài/nâng cấp/SmartScreen trên EXE đã ký; quyết định phát hành | CHƯA PHÊ DUYỆT — không thực hiện | Người có thẩm quyền ký; chủ repo duyệt phát hành |
| 8 | Gốc rễ lỗi chập chờn `ERR_NO_BUFFER_SPACE` ở `e2e-month-backup` (đã có chẩn đoán `[tcp]` + chờ TIME_WAIT; lượt sau xanh nhưng chưa cô lập nguyên nhân) | PARTIAL | Agent kế nhiệm nếu tái diễn |
| 9 | Đĩa đầy chỉ mô phỏng; tệp bị khóa là thật — không ghi chung mức bằng chứng | Giữ ghi chú trong hồ sơ mục 15 | — |

## D. Quyết định còn thiếu (gom một chỗ)
(1) Duyệt mốc phiên bản 2.28.0 để dựng bản cuối; (2) kế toán/pháp chế điền phiếu ánh xạ QR; (3) cấp máy Windows 10 QA + HAKA4 cho máy đó; (4) KCS có thẩm quyền nhận gói; (5) duyệt ký Authenticode và phát hành (sau khi có bản cuối).

## E. Lưu ý vận hành cho Agent kế nhiệm
- `gh` porcelain/GraphQL không dùng được: dùng `gh api` REST. Workflow mới chưa có trên nhánh mặc định không dispatch được bằng API ⇒ thêm trigger `push` theo đường dẫn tệp (đã làm ở `verify-pinned-exe.yml`); đẩy tệp workflow vào nhánh đầu PR sẽ tự chạy bản mặc định ghim.
- Đẩy cùng commit lên cả hai nhánh. Hàng đợi runner có thể dồn: hủy các lượt trùng đã bị thay thế (`POST .../actions/runs/<id>/cancel`).
- Công cụ chờ dài dùng Monitor (until-loop), không sleep nối tiếp.
- Cổng kiểm: `npm test` (879), `npm run lint`, `npm run format:check`; thay đổi `app/js` ⇒ phải dựng lại và ghim SHA mới, không chuyển PASS giữa hai EXE.
- Kiểm QR cục bộ: `node tools/make-qr-sample-pack.cjs <thư mục>` (cần Chromium Playwright, LibreOffice, pdftoppm). Bộ giải mã độc lập ở `tests/helpers/qr-decode.cjs`, `qr-raster.cjs`. Chưa có bằng chứng quét bằng điện thoại thật.

## F. Prompt giao cho Agent kế nhiệm (sao chép nguyên văn)
```
Bạn tiếp quản chốt nghiệm thu bộ cài Xuất hàng HAK_XUATHANG_APP (Issue #94, PR #95, repo saoluucvhak-pixel/HAK_XUATHANG_APP). Làm việc trên nhánh claude/zealous-noether-cgyke9 và đẩy giống hệt sang claude/intelligent-brahmagupta-utz19c. Đọc trước: docs/BIEN_BAN_BAN_GIAO_PROMPT_CON_LAI.md, docs/GOI_BAN_GIAO_KCS_V2.28.0.md, docs/DOI_CHIEU_BANG_CHUNG_P0-3.md (mục 14–20).
Ràng buộc: không merge/tag/ký Authenticode/publish; không đổi phiên bản, Product ID, App ID, khóa; HAK V4 và Recovery production OFF; không đưa mã giấy phép, HAK4/HAKA4, dữ liệu/chứng từ thật lên GitHub; không PASS khi thiếu bằng chứng; không chuyển PASS giữa hai EXE; không tự ký thay KCS; trả lời ngắn bằng tiếng Việt, dùng they/them khi chưa rõ đại từ.
Việc theo thứ tự: (1) ghi run 48002990083 / job 147262362781 (verify-pinned-exe, đã xanh) vào mục 5 và đọc CI của HEAD (sửa nguyên nhân thật nếu đỏ) của gói KCS. (2) Viết mục 5, 8, 9 của gói KCS (cổng trên đúng EXE ghim 394bcff0…30d364; kế hoạch bản 2.28.0; gói mẫu A4). (3) Khi chủ repo duyệt mốc 2.28.0: chỉnh số phiên bản đúng một lượt, dựng build-setup publish=false, ghim SHA mới, chạy verify-build-artifact, verify-pinned-exe và upgrade-production với candidate_run_id/candidate_sha256 trên ĐÚNG EXE đó, rồi cập nhật hồ sơ. (4) Nhận phiếu ánh xạ QR (docs/XAC_NHAN_ANH_XA_QR.md); nếu khác hiện trạng, sửa một lượt và kiểm lại Word/PDF/ảnh 300 dpi/bản giấy. (5) Khi có Windows 10 QA cách ly và HAKA4 cho máy đó: chạy trình tự docs/GOI_BAN_GIAO_KCS_V2.28.0.md mục 5 (nâng cấp tương tác và silent, Save dialog, đổi công ty, cài lùi, kiểm kê chỉ đọc, SmartScreen mặc định); thiếu máy thì giữ BLOCKED_ENV. (6) Đăng MỘT báo cáo tại Issue #94: bảng định danh EXE, run/job/artifact, Expected/Actual, kết quả quét giấy và xác nhận ánh xạ, Windows 10/rollback, mục còn chặn + người xử lý, quyết định còn thiếu; tách CI / QA / EXE cuối. Chỉ xin duyệt cho: mốc 2.28.0, ánh xạ QR, máy QA/HAKA4, chữ ký KCS, ký Authenticode, quyết định phát hành.
```
