/*
 * permissions.js — Ma trận quyền (chuẩn HAK V3.3 mục 08, quyết định B4). Mô-đun thuần, không đọc DOM / kho dữ liệu.
 * Vai trò hồ sơ: admin | entry | view; 'single' = chế độ một người sử dụng (tin cậy người dùng máy). Mặc định TỪ CHỐI:
 * vai trò lạ hoặc quyền lạ → false. Quyền cần xác thực lại (step-up) được đánh dấu trong STEP_UP.
 * Đây là lớp kiểm tra của ứng dụng (HAK.Auth.can / authorize); không thay thế kiểm tra ở lớp tin cậy (HAKDocs) — xem báo cáo đối chiếu.
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const ROLES = ['admin', 'entry', 'view'];
  /** Quyền → các vai trò được phép (theo bảng mục 08). */
  const MATRIX = {
    'report.read': ['admin', 'entry', 'view', 'single'], // xem / in / xuất báo cáo
    'biz.write': ['admin', 'entry', 'single'], // nhập / sửa / xóa nghiệp vụ, đồng bộ
    'backup.run': ['admin', 'entry', 'single'], // sao lưu ngay vào đích đã cấu hình
    'config.paths': ['admin', 'single'], // đổi thư mục lưu / sao lưu, cấu hình tích hợp
    'data.restore': ['admin', 'single'], // khôi phục, nhập dữ liệu cũ hàng loạt
    'period.close': ['admin', 'single'], // chốt / mở kỳ, đóng năm
    'license.update': ['admin', 'single'], // nạp / cập nhật giấy phép của công ty
    'templates.manage': ['admin', 'single'], // tải lên / thay thế / xóa mẫu BKLS dùng chung (mẫu là tài liệu tham chiếu chung)
    'users.manage': ['admin'], // quản lý tài khoản, vai trò (chế độ single không có tài khoản)
    'auth.mode': ['admin', 'single'], // đổi chế độ một người ↔ tài khoản
    'company.add': ['admin', 'single'], // thêm giấy phép công ty (cộng thêm kiểm tra Quản trị bản cài)
  };
  /** Quyền bắt buộc xác thực lại bằng mật khẩu (step-up) trước khi thực hiện. */
  const STEP_UP = new Set(['config.paths', 'data.restore', 'license.update', 'users.manage', 'auth.mode', 'company.add']);
  const can = (role, perm) => Object.prototype.hasOwnProperty.call(MATRIX, perm) && (MATRIX[perm] || []).includes(role);
  const needsStepUp = (perm) => STEP_UP.has(perm);
  const isRole = (r) => ROLES.includes(r);
  /** Tài khoản cũ một người chưa khai vai trò = Quản trị; vai trò đã khai nhưng lạ → null (không có quyền nào). */
  const roleOf = (u) => (!u ? null : u.role === undefined ? 'admin' : isRole(u.role) ? u.role : null);
  /**
   * Danh sách tài khoản sau thay đổi phải còn ít nhất một Quản trị đang hoạt động; ngược lại trả mã LAST_ADMIN_PROTECTED.
   * Kiểm tra mọi đường (hạ quyền, vô hiệu, xóa) bằng cùng một hàm này, trên danh sách KẾT QUẢ.
   */
  function lastAdminProblem(usersAfter) {
    return (usersAfter || []).some((u) => u && roleOf(u) === 'admin' && !u.disabled) ? null : 'LAST_ADMIN_PROTECTED';
  }
  HAK.Permissions = { ROLES, MATRIX, STEP_UP, can, needsStepUp, isRole, roleOf, lastAdminProblem };
  if (typeof module === 'object' && module.exports) module.exports = HAK.Permissions;
})(typeof window !== 'undefined' ? window : globalThis);
