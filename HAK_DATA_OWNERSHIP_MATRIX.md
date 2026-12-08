# HAK_DATA_OWNERSHIP_MATRIX — HAK_XUATHANG_APP (PR #95)

Theo `HAK_DATA_OWNERSHIP_STANDARD V1.0`. Kiến trúc B1: một kho dùng chung; **không dùng binding cấp kho để cấp quyền mọi dòng**. Phạm vi: bảng SQLite. Chưa kiểm kê: file, cache, draft, báo cáo, dữ liệu dẫn xuất, toàn bộ entrypoint.

| Đối tượng | Phân loại | Khóa owner / chuỗi | Thực thi hiện tại | Test | Trạng thái | Khoảng trống |
|---|---|---|---|---|---|---|
| meta | SYSTEM_INTERNAL | — | Không có route cho renderer (Tb() từ chối 'meta') | — | ENFORCED | HakDb.Tb |
| kv | SYSTEM_INTERNAL (theo khóa) | — | hak.auth.*, hak.config.*, hak.license*, hak.scope.*: chỉ quản trị ghi; hak.auth.v1 che băm với phiên không phải quản trị; xóa/ghi theo where bị từ chối; tùy chọn cá nhân mở cho mọi tài khoản. Khóa nghiệp vụ còn lại chưa có owner theo công ty | tools/e2e-native-security.cjs (H2, H3, M2) | PARTIAL | Khóa nghiệp vụ kv chưa phân loại owner từng khóa |
| customers | OWNER_DIRECT | company_id | company_id xác minh theo phạm vi phiên native | tools/e2e-native-flows.cjs, tests/e2e-native-license | ENFORCED |  |
| archive_records | OWNER_DIRECT | company_id | như trên | tools/e2e-native-flows.cjs, e2e-native-license, e2e-native-security | ENFORCED |  |
| issued | OWNER_DIRECT | company_id | như trên | tools/e2e-native-flows.cjs | ENFORCED |  |
| audit_log | OWNER_DIRECT | company_id | như trên; append không nhận seq; không xóa toàn bảng. actor/company_id do client khai (L7) | tools/e2e-native-flows.cjs | PARTIAL | actor chưa lấy từ phiên native |
| archive_data | OWNER_INHERITED | archive_records.id (record_id) | lọc đọc, kiểm put/del/clear theo company_id của hồ sơ cha (H1) | tools/e2e-native-security.cjs (H1) | ENFORCED |  |
| archive_tickets | OWNER_INHERITED | archive_records.id (record_id) | như archive_data | tools/e2e-native-security.cjs (H1 đọc); put/del dùng cùng ChildScope | ENFORCED | chưa có ca ghi riêng cho archive_tickets |
| contracts | OWNER_UNKNOWN | exporter_id/principal_id/buyer_id (không được suy owner từ MST đối tác) | /db/query và /db/tx KHÔNG lọc theo công ty (ngoại lệ B1 'một kho'); /db/native/query|tx từ chối (Table has no verified owner mapping) | — | GAP | Cần quyết định chủ sở hữu: phê duyệt SHARED_REFERENCE theo B1, hoặc cung cấp quy tắc owner được xác minh |
| contract_details | OWNER_UNKNOWN (kế thừa contracts) | contract_id → contracts | như contracts | — | GAP | như contracts |
| contract_addenda | OWNER_UNKNOWN (kế thừa contracts) | contract_id → contracts | như contracts | — | GAP | như contracts |
| customs_decls | OWNER_UNKNOWN (kế thừa contracts) | contract_id → contracts | như contracts | — | GAP | như contracts |
| customs_supplements | OWNER_UNKNOWN (kế thừa contracts) | decl_id → customs_decls | như contracts | — | GAP | như contracts |
| customs_payments | OWNER_UNKNOWN (kế thừa contracts) | decl_id → customs_decls | như contracts | — | GAP | như contracts |
| batches | OWNER_UNKNOWN | — | như contracts | — | GAP | cần xác minh owner lô nhập |
| batch_files | OWNER_UNKNOWN (kế thừa batches) | batch_id → batches | như contracts | — | GAP | như batches |
| attachments | OWNER_UNKNOWN | — | như contracts | — | GAP | cần xác minh owner tệp đính kèm |
| bkls_templates | SHARED_REFERENCE (đã phê duyệt) | — | mẫu dùng chung; xem/chọn: mọi vai trò; tải lên/thay/xóa: quyền templates.manage (kiểm ở HAKDocs) | tools/e2e-native-kcs-adversarial.cjs; tests/permissions.test.cjs | ENFORCED | — |
| record_versions | OWNER_UNKNOWN (từ chối mặc định) | record_id (không có FK) | Giao diện không dùng ở thời điểm chạy; /db/query và /db/tx từ chối mọi phiên giới hạn công ty (kể cả quản trị công ty và quản trị chính) | tools/e2e-native-security.cjs (Ownership) | ENFORCED | Cần xác minh loại bản ghi trước khi thiết lập quan hệ với bản ghi gốc |
| quarantine | SYSTEM_INTERNAL | — | phiên thường không đọc; chỉ ghi dòng dẫn xuất source=catalog cùng lần lưu Danh mục; không xóa toàn bảng | tools/e2e-native-kcs-adversarial.cjs | ENFORCED | — |

**11 đối tượng ở trạng thái GAP (OWNER_UNKNOWN / SHARED_REFERENCE chưa duyệt).** Theo tiêu chuẩn, OWNER_UNKNOWN mặc định từ chối kể cả admin công ty. Đường `/db/native/query|tx` đã từ chối các bảng này; đường `/db/query|tx` mà giao diện hiện dùng vẫn cho phép theo ngoại lệ B1. Chuyển giao diện sang đường nghiêm ngặt, hoặc phê duyệt phân loại SHARED_REFERENCE/xác minh owner, là quyết định của chủ sở hữu (vượt thẩm quyền kỹ thuật).
