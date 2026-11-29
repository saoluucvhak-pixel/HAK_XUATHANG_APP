// Khóa công khai Ed25519 của HAK để xác minh mã khôi phục mật khẩu (HAKA4.…) và file .haksetup.
// Lấy từ công cụ "Quản trị giấy phép HAK": nút "Tải khóa công khai để đóng bộ cài" → HAK-PublicKey.jwk.
// Đây là khóa CÔNG KHAI; khóa riêng (HAK-KhoaChung.hakkey) chỉ HAK giữ, không đưa vào repo.
window.HAK_RECOVERY_PUB = { kty: 'OKP', crv: 'Ed25519', x: 'aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E' };
