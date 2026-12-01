# Đề xuất giao thức khôi phục mật khẩu quản trị — HAKR1 (bản đề xuất, CHỜ PHÊ DUYỆT)

Trạng thái: **ĐÃ PHÊ DUYỆT 7/7 (2026-12-01); pha 0b–3 đã triển khai, cờ capability TẮT mặc định; pha 4 (bật theo bản phát hành) chờ quyết định phát hành (xem mục 14).** Phê duyệt đã nhận: mục 1 của bảng quyết định (mục 9) — *đồng ý thêm giao thức HAKR1, V4 không đổi* (chủ dự án, 2026-12-01). Mục 2 (dùng lại khóa ghim hiện tại, không thêm gốc tin cậy) và mục 3 (hạn phản hồi **15 phút**) đã được chủ dự án phê duyệt ngày 2026-12-01. Mục 4 (Quản trị bản cài **không** bắt buộc hai người phê duyệt) đã được duyệt ngày 2026-12-01. Mục 5 (tài khoản đích là mã nội bộ, không lộ tên đăng nhập) đã được duyệt ngày 2026-12-01. Mục 6 (chế độ một người không có khôi phục) và mục 7 (sau khôi phục chỉ đặt mật khẩu mới; hết hạn vẫn chặn ghi) đã được duyệt ngày 2026-12-01. **Cả 7 mục đã được phê duyệt.** Theo chuẩn V3.3 mục 08.1/18.3 và License V1.1 mục 08/16, chưa được sửa wire, chính sách tin cậy hay verifier cho tới khi chủ dự án phê duyệt riêng. Tài liệu này không đổi HAK4 / HAKA4 / `.haksetup`, không đổi Ed25519 / X25519 / AES-GCM, Product ID hay khóa công khai ghim, và **không phải HAK5**.

Mục tiêu: giải bài toán B3 — quên mật khẩu **Quản trị công ty** và **Quản trị bản cài**, bằng một phản hồi khôi phục có **mục đích, phạm vi, tài khoản đích, thời hạn và một-lần-dùng** được người cấp phép **ký**, thay cho việc dùng lại cặp HAKA4 + `.haksetup` kích hoạt (hiện tại, vi phạm LC-43).

## 1. Hiện trạng và khoảng trống

| Hạng mục | V4 hiện hành | Khoảng trống |
|---|---|---|
| Yêu cầu | `HAK4.` + base64url JSON `{product, machine, nonce, key}` | Không có mục đích / phạm vi / tài khoản |
| Phản hồi | `HAKA4.` (chữ ký trên `hak-unlock-v4\n` + yêu cầu) + `.haksetup` | Không ký mục đích; cùng cặp dùng cho kích hoạt và hiện đang dùng cho khôi phục |
| Phạm vi | Một yêu cầu chờ chung | Không phân biệt admin công ty / admin bản cài |
| Thời hạn | Hạn nằm trong `.haksetup` (hạn giấy phép) | Không có hạn riêng 15 phút |
| Dùng một lần | Yêu cầu chờ bị bỏ sau khi dùng | Không có sổ tiêu thụ gắn với commit mật khẩu |

## 2. Nguyên tắc thiết kế

1. **Không đụng V4.** Mọi thứ mới dùng tiền tố, miền chữ ký và khóa lưu trữ **riêng**. Issuer và app cũ gặp mã mới thì từ chối sạch, không có đường kích hoạt nhầm (chống hạ cấp).
2. **Tách miền chữ ký** (domain separation): chữ ký khôi phục không thể là chữ ký kích hoạt và ngược lại.
3. **Không thêm gốc tin cậy.** Dùng lại khóa công khai Ed25519 đã ghim, kèm `keyId` để sau này xoay khóa; khóa riêng khôi phục tách biệt là **tùy chọn cần phê duyệt riêng** (mục 9).
4. **Không bí mật qua đường mã.** Không gửi mật khẩu cũ/mới, không gửi dữ liệu nghiệp vụ; phản hồi chỉ là quyền ký, không mã hóa.
5. **Fail closed:** thiếu capability, đồng hồ bất thường, ký sai, sai phạm vi → từ chối, không có mật khẩu chung hay đường bỏ qua.

## 3. Mã hóa (canonical encoding)

- Văn bản JSON **chuẩn hóa**: khóa sắp xếp tăng dần theo byte UTF-8, không khoảng trắng thừa, chỉ số nguyên (không số thực), chuỗi UTF-8 NFC, không trường trùng. Ký trên **đúng byte** đã chuẩn hóa; người nhận không dựng lại JSON để kiểm.
- Base64url không đệm (`=`). Giới hạn: yêu cầu ≤ 1024 ký tự; phản hồi ≤ 2048 ký tự.
- Mọi trường nhận dạng là chuỗi base64url độ dài cố định hoặc chuỗi mã hóa theo mục 4–5; số 0 đầu của MST được giữ (chuỗi, không phải số).

## 4. Yêu cầu khôi phục: `HAKR1.`

`HAKR1.` + base64url(JSON chuẩn hóa):

| Trường | Ý nghĩa |
|---|---|
| `v` | `1` |
| `purpose` | `"recovery"` (hằng) |
| `scope` | `"company"` (Quản trị hồ sơ công ty) hoặc `"install"` (Quản trị bản cài) |
| `product` | Product ID, ví dụ `com.hakgroup.xuathang` |
| `machine` | 16 byte, cùng nguồn với HAK4 hiện hành (binding máy / bản cài) |
| `rid` | requestId 16 byte ngẫu nhiên |
| `nonce` | 16 byte ngẫu nhiên |
| `mst` | MST chuẩn hóa `10` hoặc `10-3` — **bắt buộc** khi `scope=company`, **vắng** khi `install` |
| `acct` | Mã tài khoản đích (id nội bộ không phải tên đăng nhập; app tự phân giải lại khi nhận) |
| `ts` | Thời điểm tạo (giây UTC) |

Tiền tố `HAKR1.` khác `HAK4.`: issuer / verifier V4 không phân tích được → từ chối rõ ràng (không bao giờ hiểu nhầm thành kích hoạt). Yêu cầu **không chứa** khóa X25519 vì không có dữ liệu mật trả về.

App lưu **pending riêng theo phạm vi** (`recovery.pending`: `scope, rid, sha256(wire), createdAt, state`). Mỗi phạm vi chỉ có **một** yêu cầu chờ; tạo yêu cầu mới thay thế yêu cầu cũ (phản hồi cũ không còn khớp `rid`).

## 5. Phản hồi khôi phục: `HAKRA1.`

`HAKRA1.` + base64url(`body`) + `.` + base64url(`sig`), với:

`body` (JSON chuẩn hóa):

| Trường | Ý nghĩa |
|---|---|
| `v` | `1` |
| `purpose` | `"recovery"` |
| `scope`, `product`, `machine`, `mst`, `acct` | **Sao nguyên** từ yêu cầu (ràng buộc cứng) |
| `reqHash` | `SHA-256` của đúng chuỗi `HAKR1.…` đã nhận (liên kết với yêu cầu) |
| `gid` | grantId 16 byte ngẫu nhiên (khóa chống phát lại) |
| `iat`, `exp` | Giây UTC; `exp - iat` ≤ **900** (15 phút, đã được duyệt; không có mức tối đa cao hơn) |
| `kid` | Vân tay khóa ký (SHA-256 rút gọn của khóa công khai) |

`sig` = Ed25519( `"hak-recovery-v1\n"` ‖ `body_bytes` ). Miền `hak-recovery-v1` **khác** `hak-unlock-v4`, `hak-setup-v4` ⇒ không thể dùng chéo.

## 6. Xác minh tại lớp tin cậy của app (theo thứ tự, mọi bước phải đạt)

1. Phân tích chặt: tiền tố, độ dài, base64url, JSON chuẩn hóa đúng byte, không trường lạ.
2. `kid` khớp khóa ghim; kiểm `sig` bằng khóa ghim (không nhận khóa tự khai trong gói).
3. `purpose="recovery"`, `product` khớp app, `machine` khớp binding hiện tại.
4. `reqHash` = hash của pending **đang hiệu lực của đúng phạm vi** (và pending chưa `consumed`).
5. `scope` khớp pending **và** khớp màn hình đang xử lý (company ≠ install, kiểm hai chiều: LC-44).
6. `scope=company`: `mst` = MST của hồ sơ đang mở; `acct` = tài khoản Quản trị đích. `scope=install`: không có `mst`, `acct` = Quản trị bản cài.
7. Thời gian: `iat ≤ now_verified + 120 s` và `now_verified ≤ exp`, với `now_verified` = max(đồng hồ máy, mốc đã xác minh). Đồng hồ bất thường (lùi quá 5 phút so với mốc) → **từ chối**, không bỏ qua; lối thoát duy nhất là tạo yêu cầu mới sau khi chỉnh đồng hồ.
8. `gid` chưa có trong sổ tiêu thụ.

Đạt → **chỉ** mở màn "Đặt mật khẩu mới" cho đúng tài khoản đích. Không cấp phiên, không mở nghiệp vụ, không đổi vai trò, tài khoản khác, MST, giấy phép, dữ liệu hay hạn.

## 7. Tiêu thụ một lần và phục hồi sự cố (journal)

- Sổ tiêu thụ (`consumed`: 50 `gid` gần nhất + `rid`) nằm **trong cùng bản ghi** với mật khẩu của phạm vi đó (`hak.auth.v1`) ⇒ ghi hash mật khẩu mới, đánh dấu `gid`, xóa khóa đăng nhập của tài khoản đích, đổi `stamp` (thu hồi phiên cũ) và bỏ pending là **một lần ghi có kiểm tra phiên bản (CAS)**.
- Trước khi mở màn đặt mật khẩu: ghi `state=VERIFIED` (chưa tiêu thụ, vẫn hết hạn theo `exp`). **Hủy / crash trước commit** → mật khẩu cũ nguyên vẹn, phản hồi dùng lại được tới `exp`. **Crash sau commit** → `gid` đã tiêu thụ, phát lại bị từ chối (LC-45, TC-53).
- Hai yêu cầu cùng lúc: chỉ pending mới nhất có hiệu lực; phản hồi cũ sai `reqHash`.
- Ghi nhật ký (không chứa mật khẩu / mã đầy đủ): `AUTH_RESET` (thành công), `RECOVERY_REJECTED` (kèm mã lỗi), `RECOVERY_REQUESTED`.

## 8. Quy trình phía người cấp phép (HAK-CapPhep)

1. Xác minh người yêu cầu **qua kênh độc lập** (danh sách kiểm: họ tên, chức vụ, MST, người được ủy quyền, số điện thoại gọi lại).
2. Đăng nhập lại vault (`hak-ed25519-issuer-v1`, tái xác thực), giới hạn thử.
3. Dán `HAKR1.…`: công cụ hiển thị `scope`, `mst`, `acct`, vân tay máy, `product` để người cấp **xác nhận bằng mắt**; sai định dạng hoặc sản phẩm ngoài danh mục → không ký.
4. Ký `HAKRA1.…` với TTL 15 phút; ghi sổ phát hành loại `RECOVERY` (có `rid`, `gid`, `mst`, `scope`, người cấp, lý do — không lưu mã đầy đủ); phát hiện `rid` trùng ⇒ xuất lại **cùng** gói, không tạo `gid` mới.
5. Không có chế độ "mật khẩu vạn năng", không dùng MST làm bằng chứng.

## 9. Quyết định cần chủ dự án phê duyệt

| # | Quyết định | Đề xuất mặc định |
|---|---|---|
| 1 | Thêm giao thức `HAKR1/HAKRA1` (không đổi V4) | **ĐÃ PHÊ DUYỆT** (2026-12-01) |
| 2 | Khóa ký khôi phục | **ĐÃ PHÊ DUYỆT** (2026-12-01): dùng lại khóa ghim hiện tại, không thêm gốc tin cậy; `kid` để xoay khóa sau này. (Khóa riêng tách biệt không áp dụng) |
| 3 | TTL | **ĐÃ PHÊ DUYỆT** (2026-12-01): **15 phút**. Verifier từ chối phản hồi có `exp - iat` > 900 giây; mức tối đa 60 phút **không** được duyệt |
| 4 | Quản trị bản cài cần phê duyệt hai người | **ĐÃ PHÊ DUYỆT** (2026-12-01): **không bắt buộc**; quy trình một người cấp, một lần xác minh qua kênh độc lập như Quản trị công ty |
| 5 | Định danh tài khoản đích | **ĐÃ PHÊ DUYỆT** (2026-12-01): `acct` là id nội bộ, không lộ tên đăng nhập |
| 6 | Chế độ "một người" (không tài khoản) | **ĐÃ PHÊ DUYỆT** (2026-12-01): không áp dụng khôi phục; xác thực hệ điều hành chưa hỗ trợ |
| 7 | Phạm vi quyền sau khôi phục | **ĐÃ PHÊ DUYỆT** (2026-12-01): chỉ đặt mật khẩu mới; giấy phép hết hạn vẫn bị chặn ghi (D1), không gộp với gia hạn |

## 10. Tương thích, triển khai, hoàn tác

- **Capability** theo từng sản phẩm / phiên bản trong manifest tương thích: `activation`, `renew`, `recovery_company`, `recovery_install`. App chưa hỗ trợ → công cụ cấp phép chỉ ghi `BLOCKED` cho sản phẩm đó, không ký phản hồi giả.
- **Golden V4:** HAK4 / HAKA4 / `.haksetup` hiện hành phải **vẫn đạt nguyên vẹn** với issuer mới và app cũ (LC-01, LC-47).
- **Triển khai theo pha:** (0) phê duyệt; (1) issuer thêm tab Khôi phục, mặc định tắt, V4 không đổi; (2) app thêm verifier sau cờ capability, kiểm với **khóa thử** trong CI; (3) E2E CapPhep ↔ app (LC-18–24, LC-39, LC-43–45, TC-49–56); (4) bật theo từng bản phát hành, từng sản phẩm.
- **Hoàn tác:** tắt cờ capability ở app và tab Khôi phục ở issuer; các mã `HAKR1/HAKRA1` trở thành không hợp lệ; V4 không bị ảnh hưởng, dữ liệu không đổi.

## 11. Mô hình đe dọa tóm tắt

| Đe dọa | Biện pháp |
|---|---|
| Dùng HAKA4 kích hoạt để reset | Tiền tố và miền chữ ký khác; verifier không nhận (LC-43) |
| Phản hồi công ty dùng cho bản cài và ngược lại | `scope` được ký + khớp pending + khớp màn hình (LC-44) |
| Phát lại / hai yêu cầu cùng lúc | `reqHash` + `gid` + sổ tiêu thụ ghi cùng commit mật khẩu (LC-45) |
| Giả mạo hoặc sửa phản hồi | Ed25519 trên byte chuẩn hóa; khóa ghim; `kid` |
| Chuyển sang máy / công ty khác | `machine`, `mst`, `acct`, `product` được ký và kiểm lại |
| Hạ cấp về V4 | Tiền tố riêng; V4 không hiểu `HAKR1/HAKRA1`; app không chấp nhận HAKA4 cho khôi phục |
| Chỉnh đồng hồ để kéo dài TTL | Dùng thời gian đã xác minh (max với mốc); bất thường → từ chối (LC-48, TC-71) |
| Khôi phục snapshot cũ của kho xác thực | Chỉ mở lại được cửa sổ ≤ TTL; ghi nhận giới hạn (offline không chống được snapshot toàn máy) |
| Lộ khóa ký của issuer | Cùng mức rủi ro với kích hoạt hiện hành; kế hoạch xoay khóa cần phê duyệt riêng (License V1.1 mục 10) |

## 12. Kế hoạch kiểm thử (khóa thử, không dùng khóa thật)

Bộ vector vàng (golden) sinh bằng khóa thử: yêu cầu hợp lệ / phản hồi hợp lệ cho từng phạm vi; vector phủ định: sai chữ ký, sai miền, sai `product` / `machine` / `mst` / `acct` / `scope`, `reqHash` lệch, hết hạn, `iat` tương lai, đồng hồ lùi, `gid` đã tiêu thụ, mã quá dài, JSON không chuẩn hóa, trường lạ, hạ cấp (HAKA4 đưa vào khôi phục), chéo phạm vi hai chiều, crash trước / sau commit, hai yêu cầu đồng thời, hủy giữa chừng. Ánh xạ: LC-18–24, 39, 43–45, 47, 48; TC-49–56, 71.

## 13. Đề xuất bước tiếp theo (sau khi phê duyệt)

1. ~~Chủ dự án chốt mục 9~~ — đã duyệt 7/7.
2. Soạn `LICENSE_PROTOCOL_COMPATIBILITY.md` (ma trận capability từng sản phẩm) và bộ vector vàng bằng khóa thử.
3. Triển khai issuer (tab Khôi phục) và verifier trong app theo pha mục 10, mỗi pha có test và rollback.

## 14. Tiến độ triển khai theo pha

| Pha | Nội dung | Trạng thái |
|---|---|---|
| 0 | Phê duyệt đề xuất (7/7) | **Xong** (2026-12-01) |
| 0b | Tài liệu tương thích `LICENSE_PROTOCOL_COMPATIBILITY.md`; bản tham chiếu `tools/hakr1-ref.cjs`; vector vàng + phủ định bằng khóa thử (`tests/fixtures/hakr1-vectors.json`, `tests/hakr1-ref.test.cjs`, 11 test) | **Xong** (2026-12-01) |
| 1 | Issuer: mục "Khôi phục mật khẩu quản trị (HAKR1)" trong `tools/HAK-CapPhep-MoiApp.html` (xác minh kênh độc lập bắt buộc tích, lý do bắt buộc, nhập lại mật khẩu vault mỗi lần, TTL 15 phút, sổ RECOVERY không lưu mã, cấp trùng xuất lại cùng gói; V4 không đổi) | **Xong** (2026-12-01) |
| 2 | App: `app/js/recovery.js` (verifier, bản trong app trùng bản tham chiếu), `auth.js` (yêu cầu / xác minh / commit một lần ghi, sổ tiêu thụ, màn khôi phục), lược đồ `hak.auth.v1.recovery`; cờ `window.HAK_RECOVERY_V1` mặc định TẮT | **Xong** (2026-12-01) |
| 3 | E2E bằng khóa thử: `tools/e2e-recovery.cjs` (app + bản mô phỏng người cấp), `tools/e2e-recovery-html.cjs` (CHÍNH công cụ HTML cấp, app xác minh) | **Xong** (2026-12-01) |
| 4 | Bật theo từng bản phát hành, từng sản phẩm: đặt `HAK_RECOVERY_V1 = true` trong bản phát hành (khóa ghim phải là khóa thật của HAK); các sản phẩm khác (repo khác) làm riêng | Chờ quyết định phát hành |
