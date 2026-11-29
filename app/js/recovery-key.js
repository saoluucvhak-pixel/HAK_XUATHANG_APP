// Khóa công khai Ed25519 của HAK để xác minh mã khôi phục mật khẩu (HAKA4.…) và file .haksetup.
// Lấy từ công cụ "Quản trị giấy phép HAK": bấm "Tải khóa công khai để đóng bộ cài" → HAK-PublicKey.jwk, rồi dán nội dung JWK vào đây, ví dụ:
//   window.HAK_RECOVERY_PUB = { kty: 'OKP', crv: 'Ed25519', x: '…' };
// Đây là khóa CÔNG KHAI; khóa riêng chỉ nằm trong công cụ cấp phép của HAK, không đưa vào repo.
window.HAK_RECOVERY_PUB = null;
