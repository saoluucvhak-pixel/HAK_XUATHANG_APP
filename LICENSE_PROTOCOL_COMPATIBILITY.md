# LICENSE_PROTOCOL_COMPATIBILITY — HAK_XUATHANG_APP

Ma trận tương thích giao thức cấp phép (License V1.1 mục 16). Không chứa khóa hay giấy phép thật.

## Giao thức đang dùng và giữ nguyên (V4)
| Thành phần | Giá trị |
|---|---|
| Yêu cầu | `HAK4.` + base64url JSON `{product, machine(16B), nonce(16B), key(X25519 32B)}`, ≤ 1024 ký tự |
| Mã cấp phép | `HAKA4.` + chữ ký Ed25519 trên `hak-unlock-v4\n` + yêu cầu |
| Tệp thiết lập | `.haksetup` định dạng `haksetup-ed25519-v4`, ≤ 32 KB, chữ ký trên `hak-setup-v4\n` + thân |
| Mã hóa thông tin công ty | X25519 tạm → HKDF-SHA256 (info `hak-company-v4`) → AES-256-GCM, AAD = yêu cầu |
| Khóa tin cậy | Ed25519 ghim trong `app/js/recovery-key.js` |
| Product ID (app này) | `com.hakgroup.xuathang` |
| Trường giấy phép luôn khóa | TenCty, DiaChi, MST, SDT, MaHS (10 chữ số) ; NhaMay tùy chọn |
Kiểm chứng: `tests/auth-license.test.cjs`, `tools/e2e-license-*.cjs`, `tools/license-issuer-sim.cjs`.

## Giao thức khôi phục mở rộng HAKR1 / HAKRA1 (đã duyệt 7/7, 2026-12-01)
Đặc tả: `docs/DE_XUAT_GIAO_THUC_KHOI_PHUC_HAKR1.md`. Bản tham chiếu và vector vàng bằng khóa thử: `tools/hakr1-ref.cjs`, `tools/hakr1-make-vectors.cjs`, `tests/fixtures/hakr1-vectors.json`, `tests/hakr1-ref.test.cjs`.

| Thuộc tính | HAKR1 |
|---|---|
| Tiền tố | yêu cầu `HAKR1.`, phản hồi `HAKRA1.` (V4 từ chối sạch, không nhầm với `HAK4.`/`HAKA4.`) |
| Miền chữ ký | `hak-recovery-v1\n` (khác `hak-unlock-v4`, `hak-setup-v4`) |
| Khóa | cùng khóa Ed25519 ghim; `kid` = SHA-256 rút gọn 16 byte (b64u) |
| Mục đích / phạm vi | `purpose=recovery`; `scope=company` (kèm MST) hoặc `install` (không MST) |
| Tài khoản đích | `acct` = mã nội bộ |
| Hạn | `exp - iat` ≤ 900 giây (15 phút); lệch đồng hồ cho phép 120 giây |
| Một lần dùng | `gid` ghi vào sổ tiêu thụ cùng commit mật khẩu |
| Chế độ một người | không áp dụng khôi phục |

## Ma trận capability theo sản phẩm
| Sản phẩm | Product ID | activation | renew | recovery_company | recovery_install | Trạng thái HAKR1 |
|---|---|---|---|---|---|---|
| Xuất hàng (repo này) | com.hakgroup.xuathang | V4 có | V4 có | **có, sau cờ TẮT** | **có, sau cờ TẮT** | verifier + màn khôi phục trong app, issuer HTML có mục cấp; E2E bằng khóa thử đạt; chưa bật cho bản phát hành |
| Kho dăm keo | com.hakgroup.khodamkeo | — | — | — | — | chưa khảo sát (repo khác, không sửa) |
| Lương Offline | com.hakgroup.luong | — | — | — | — | chưa khảo sát |
| Vận chuyển nội bộ | com.hakgroup.vcnb | — | — | — | — | chưa khảo sát |
| Vận chuyển HHH | com.hakgroup.vchhh | — | — | — | — | chưa khảo sát |
| Hồ sơ FSC | com.hakgroup.fsc | — | — | — | — | chưa khảo sát |
| Báo cáo ngày | com.hakgroup.baocaongay | — | — | — | — | chưa khảo sát |
Quy tắc: capability chưa có → công cụ cấp phép ghi `BLOCKED` cho sản phẩm đó, không ký phản hồi giả.

## Tương thích và rollback
- Issuer mới + app cũ: app cũ không phân tích được `HAKRA1.` → không có tác dụng (kiểm bằng `tests/hakr1-ref.test.cjs`, mục LC-47).
- App mới + issuer cũ: không có `HAKRA1.` nào được phát hành → hành vi V4 như cũ.
- Hoàn tác: tắt cờ capability (app) và tab Khôi phục (issuer); V4 và dữ liệu không đổi.
- Golden V4 phải đạt ở mọi pha: LC-01, LC-47.
