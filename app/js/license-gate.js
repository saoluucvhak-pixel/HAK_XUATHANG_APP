/*
 * license-gate.js — Giấy phép hết hạn: chặn GHI nghiệp vụ, vẫn xem / in / xuất báo cáo / sao lưu / gia hạn / khôi phục mật khẩu
 * (chuẩn HAK V3.3 mục 07.1; quyết định chủ dự án D1).
 *
 * Phạm vi: công ty đang làm việc (HAK.Auth.company()). Công ty chưa có giấy phép (bản chạy trực tiếp / thử nghiệm) không bị chặn.
 * Hạn tính theo đồng hồ đã xác minh (HAK.License.clockCheck): lùi đồng hồ không kéo dài hạn. Giấy phép công ty khác không ảnh hưởng.
 * Cách làm: bọc các hàm GHI nghiệp vụ công khai của từng module (Kho lưu trữ, Đợt Excel, Nhật ký chứng từ, Danh mục, Tờ khai, Sổ năm,
 * Đóng năm, Đồng bộ Google Sheet, Khôi phục sao lưu, Danh sách xe). Hàm async trả Promise bị từ chối, hàm đồng bộ ném lỗi; lỗi có
 * code = 'LICENSE_EXPIRED'. KHÔNG bọc: đọc, xuất, sao lưu, giấy phép, đăng nhập, cấu hình công ty (đồng bộ theo giấy phép khi gia hạn).
 * Giới hạn: đây là lớp chặn ở trình duyệt/ứng dụng; HAKDocs (máy chủ cục bộ) chưa biết giấy phép, người có toàn quyền hệ điều hành
 * vẫn ghi được vào tệp dữ liệu (đúng giới hạn offline đã nêu trong chuẩn). Không thay quyền gia hạn bằng cách này.
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const CODE = 'LICENSE_EXPIRED';
  let lastToast = 0;

  /** { expired, tax, name, expiresAt } của công ty đang làm việc; expired=false nếu không có giấy phép áp dụng. */
  function status() {
    const L = HAK.License;
    if (!L || !L.list) return { expired: false };
    const list = L.list();
    if (!list.length) return { expired: false };
    const now = L.clockCheck ? L.clockCheck().now : Date.now() / 1000;
    const id = HAK.Auth && HAK.Auth.company ? HAK.Auth.company() : '';
    const co = id && HAK.Config && HAK.Config.data ? (HAK.Config.data.companies || []).find((c) => c.id === id) : null;
    const lic = co ? L.get(co.tax) : null;
    if (lic) return { expired: lic.expiresAt <= now, tax: lic.tax, name: lic.name, expiresAt: lic.expiresAt };
    // Không xác định được công ty làm việc (chưa đăng nhập / chưa chọn): chỉ chặn khi MỌI giấy phép trên máy đều hết hạn.
    const all = list.every((l) => l.expiresAt <= now);
    return all
      ? { expired: true, tax: list[0].tax, name: list[0].name, expiresAt: Math.max(...list.map((l) => l.expiresAt)) }
      : { expired: false };
  }
  function failure() {
    const s = status();
    if (!s.expired) return null;
    const e = new Error(
      'Giấy phép HAK của ' +
        (s.name || 'công ty') +
        ' (MST ' +
        s.tax +
        ') đã hết hạn ngày ' +
        new Date(s.expiresAt * 1000).toLocaleDateString('vi-VN') +
        '. Vẫn xem, in, xuất báo cáo và sao lưu được; không nhập / sửa / xóa / đồng bộ. Nạp giấy phép mới ở Cài đặt → Tài khoản → Giấy phép HAK.'
    );
    e.code = CODE;
    if (HAK.UI && HAK.UI.toast && Date.now() - lastToast > 30000) {
      lastToast = Date.now();
      HAK.UI.toast(e.message, 'error');
    }
    return e;
  }
  /** Ném lỗi LICENSE_EXPIRED nếu công ty đang làm việc hết hạn (cho mã mới cần tự kiểm tra). */
  function assertWritable() {
    const e = failure();
    if (e) throw e;
  }

  const TARGETS = {
    Archive: ['save', 'remove', 'setContract', 'setCompany', 'closeVerified', 'importFile', 'importItems', 'regenerate'],
    Batches: ['save', 'saveMeta', 'remove', 'importAll'],
    Issued: ['add', 'update', 'remove', 'importAll'],
    Catalog: ['save', 'persist', 'upsertProduct', 'upsertCustomer', 'removeCustomer', 'upsertContract', 'removeContract', 'importWorkbook'],
    Customs: ['importFiles'],
    Yearbook: ['release'],
    YearClose: ['closeYear', 'finalize', 'resumeClose'],
    GSync: ['push', 'pushSheets'],
    Backup: ['restoreFile', 'packApply', 'undoRestore'],
    Vehicles: ['loadFile', 'clear'],
  };
  const wrapped = [];
  function install() {
    Object.keys(TARGETS).forEach((mod) => {
      const obj = HAK[mod];
      if (!obj) return;
      TARGETS[mod].forEach((name) => {
        const fn = obj[name];
        if (typeof fn !== 'function' || fn.__gated) return;
        const isAsync = fn.constructor && fn.constructor.name === 'AsyncFunction';
        const g = function (...args) {
          const e = failure();
          if (e) {
            if (isAsync) return Promise.reject(e);
            throw e;
          }
          return fn.apply(this, args);
        };
        g.__gated = true;
        g.__orig = fn;
        try {
          obj[name] = g;
          wrapped.push(mod + '.' + name);
        } catch (e) {
          /* thuộc tính chỉ đọc: bỏ qua, test sẽ báo thiếu */
        }
      });
    });
    return wrapped.slice();
  }
  /**
   * Giấy phép hết hạn GIỮA PHIÊN (TC-47): kiểm định kỳ; khi chuyển sang hết hạn thì báo một lần và ghi nhật ký. Từ lúc đó các hàm ghi bị chặn
   * (mọi lần gọi sau đều kiểm tra lại); giao dịch đang chạy được để hoàn tất tại điểm an toàn của chính nó, không bị ngắt giữa chừng.
   */
  let seenExpired = false;
  function tick() {
    const s = status();
    if (s.expired && !seenExpired) {
      seenExpired = true;
      if (HAK.UI && HAK.UI.toast)
        HAK.UI.toast(
          'Giấy phép HAK của ' +
            (s.name || 'công ty') +
            ' vừa hết hạn. Từ giờ chỉ xem, in, xuất báo cáo và sao lưu; việc đang lưu dở được hoàn tất. Hãy nạp giấy phép mới.',
          'error'
        );
      if (HAK.Audit && HAK.Audit.log)
        HAK.Audit.log({ action: 'LICENSE_EXPIRED_IN_SESSION', entity: 'license', id: s.tax || null, actor: 'Giấy phép HAK' }).catch(
          () => {}
        );
    } else if (!s.expired) seenExpired = false; // nạp giấy phép mới / đổi công ty: báo lại được lần sau
    return s.expired;
  }
  if (typeof root.setInterval === 'function' && typeof root.document !== 'undefined') root.setInterval(tick, 60000);
  install();
  HAK.LicenseGate = {
    tick,
    status,
    assertWritable,
    install,
    TARGETS,
    wrapped: () => wrapped.slice(),
    CODE,
  };
  if (typeof module === 'object' && module.exports) module.exports = HAK.LicenseGate;
})(typeof window !== 'undefined' ? window : globalThis);
