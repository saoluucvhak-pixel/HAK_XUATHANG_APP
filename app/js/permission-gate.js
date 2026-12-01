/*
 * permission-gate.js — Quyền theo vai trò (admin / entry / view / single) cho các hàm nghiệp vụ công khai (B4, chuẩn V3.3 mục 08).
 * Bọc ngoài license-gate: kiểm tra QUYỀN trước (PERMISSION_DENIED + nhật ký), rồi mới tới giấy phép. Mặc định từ chối khi không có
 * lớp xác thực. Bổ sung cho điểm kiểm tra nội bộ đã đặt ở catalog.js persist, gsync.js push, backup.js restore / pack / undo / saveAll.
 * Giới hạn: lớp ứng dụng ở trình duyệt, chưa phải lớp tin cậy ở HAKDocs; không thay thế bảo vệ hệ điều hành.
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const TARGETS = {
    'biz.write': {
      Archive: ['save', 'remove', 'setContract', 'setCompany'],
      Batches: ['save', 'saveMeta', 'remove'],
      Issued: ['add', 'update', 'remove'],
      Catalog: ['save', 'persist', 'upsertProduct', 'upsertCustomer', 'removeCustomer', 'upsertContract', 'removeContract'],
      Customs: ['importFiles'],
      GSync: ['push', 'pushSheets'],
      Vehicles: ['loadFile', 'clear'],
    },
    'data.restore': {
      Archive: ['importFile', 'importItems', 'regenerate', 'closeVerified'],
      Batches: ['importAll'],
      Issued: ['importAll'],
      Catalog: ['importWorkbook'],
      Backup: ['restoreFile', 'packApply', 'undoRestore'],
    },
    'period.close': { YearClose: ['closeYear', 'finalize', 'resumeClose'], Yearbook: ['release'] },
    'config.paths': { Backup: ['setSavedDir', 'pickDefaultDir', 'sqlSet'] },
    'backup.run': { Backup: ['saveAll', 'saveMonth'] },
  };
  const wrapped = [];
  function allow(perm) {
    if (!HAK.Auth || !HAK.Auth.authorize) {
      const e = new Error('Chưa có lớp xác thực: từ chối.');
      e.code = 'PERMISSION_DENIED';
      throw e;
    }
    HAK.Auth.authorize(perm);
  }
  function install() {
    Object.keys(TARGETS).forEach((perm) =>
      Object.keys(TARGETS[perm]).forEach((mod) => {
        const obj = HAK[mod];
        if (!obj) return;
        TARGETS[perm][mod].forEach((name) => {
          const fn = obj[name];
          if (typeof fn !== 'function' || fn.__pgated) return;
          const isAsync = fn.constructor && fn.constructor.name === 'AsyncFunction';
          const stepUp = isAsync && HAK.Permissions && HAK.Permissions.needsStepUp(perm);
          const g = function (...args) {
            if (stepUp && HAK.Auth && HAK.Auth.requireStepUp) {
              // Hàm async + quyền cần xác nhận lại: hỏi mật khẩu (chế độ tài khoản) trước khi chạy.
              return HAK.Auth.requireStepUp(perm).then(() => fn.apply(this, args));
            }
            try {
              allow(perm);
            } catch (e) {
              if (isAsync) return Promise.reject(e);
              throw e;
            }
            return fn.apply(this, args);
          };
          g.__pgated = true;
          g.__gated = fn.__gated;
          g.__orig = fn;
          try {
            obj[name] = g;
            wrapped.push(perm + ':' + mod + '.' + name);
          } catch (e) {
            /* thuộc tính chỉ đọc */
          }
        });
      })
    );
    return wrapped.slice();
  }
  install();
  HAK.PermissionGate = { TARGETS, install, wrapped: () => wrapped.slice(), allow };
  if (typeof module === 'object' && module.exports) module.exports = HAK.PermissionGate;
})(typeof window !== 'undefined' ? window : globalThis);
