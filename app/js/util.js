/**
 * util.js — hàm tiện ích và lớp lược đồ + ép kiểu dùng chung khi nhập dữ liệu.
 * Nạp TRƯỚC các module khác (xem index.html).
 * Trong Node (kiểm thử) các module nạp qua require('./util.js') khi HAK.Util chưa có.
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  /** Có phải số hữu hạn (không tính null / '' / undefined)? */
  const hasNum = (v) => v !== null && v !== undefined && v !== '' && isFinite(+v);
  /** 'yyyy-mm-dd…' → 'dd/mm/yyyy' ('' nếu không phải ngày ISO). */
  const vnDate = (iso) => (iso && /^\d{4}-\d\d-\d\d/.test(iso) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');
  /** Date/timestamp → YYYY-MM-DD theo ngày địa phương, không đổi sang ngày UTC. */
  function localDateISO(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  const SAFE_ID_RE = /^[A-Za-z0-9_.:|-]{1,128}$/;
  const isPlainObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const asNum = (v, def) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : def === undefined ? 0 : def;
  };
  const asOptNum = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const asId = (v) => {
    const s = String(v == null ? '' : v).trim();
    return SAFE_ID_RE.test(s) ? s : '';
  };
  // Loại bỏ ký tự điều khiển XML 1.0 không hợp lệ (giữ \t \n \r)
  const XML_CTRL_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;
  const stripXmlCtrl = (s) => String(s == null ? '' : s).replace(XML_CTRL_RE, '');

  function cleanArchiveMeta(m) {
    if (!isPlainObj(m)) return null;
    const id = asId(m.id);
    const type = asId(m.type);
    const updatedAt = Number(m.updatedAt);
    if (!id || !type || !Number.isFinite(updatedAt) || updatedAt <= 0) return null;
    const out = Object.assign({}, m, {
      id,
      type,
      updatedAt,
      trips: asNum(m.trips, 0),
      kg: asNum(m.kg, 0),
      size: asNum(m.size, 0),
      retTrips: asNum(m.retTrips, 0),
      retKg: asNum(m.retKg, 0),
      nonPosTrips: asNum(m.nonPosTrips, 0),
      nonPosKg: asNum(m.nonPosKg, 0),
      modes: Array.isArray(m.modes) ? m.modes.map(asId).filter(Boolean) : [],
    });
    if (m.contract !== undefined && m.contract !== null && m.contract !== '') {
      const c = asId(m.contract);
      out.contract = c || '';
    }
    if (m.version !== undefined) out.version = asNum(m.version, 1);
    return out;
  }

  function cleanIssuedRec(r) {
    if (!isPlainObj(r)) return null;
    const id = asId(r.id);
    if (!id) return null;
    const out = Object.assign({}, r, {
      id,
      at: asNum(r.at, Date.now()),
      trips: asNum(r.trips, 0),
      kg: asNum(r.kg, 0),
    });
    if (r.kind === 'pxk' || r.pxkFrom !== undefined || r.pxkTo !== undefined) {
      out.pxkFrom = Math.max(0, Math.trunc(asNum(r.pxkFrom, 0)));
      out.pxkTo = Math.max(0, Math.trunc(asNum(r.pxkTo, 0)));
    }
    return out;
  }

  function cleanBatchMeta(m) {
    if (!isPlainObj(m)) return null;
    const id = asId(m.id);
    if (!id) return null;
    const out = Object.assign({}, m, {
      id,
      rev: asNum(m.rev, 0),
      count: asNum(m.count, 0),
      trips: asNum(m.trips, 0),
      kg: asNum(m.kg, 0),
      totalKg: asNum(m.totalKg, 0),
    });
    if (isPlainObj(m.veh)) {
      out.veh = Object.assign({}, m.veh, { count: Math.max(0, Math.trunc(asNum(m.veh.count, 0))) });
    }
    return out;
  }

  function cleanAuthStore(raw) {
    if (isPlainObj(raw) && raw.v === 2) {
      const invalid = () => {
        throw new Error('Cấu hình chế độ đăng nhập không hợp lệ.');
      };
      const validId = (value) => typeof value === 'string' && !!value && asId(value) === value;
      const validVerifier = (record) =>
        isPlainObj(record) &&
        typeof record.salt === 'string' &&
        !!record.salt &&
        typeof record.hash === 'string' &&
        /^[0-9a-f]{64}$/.test(record.hash) &&
        (record.alg === undefined || (record.alg === 'p2' && Number.isInteger(record.iter) && record.iter > 0 && record.iter <= 1000000));
      if (!validId(raw.profileId) || !Array.isArray(raw.users)) invalid();
      if (raw.machine !== undefined && !(typeof raw.machine === 'string' && /^[A-Za-z0-9_-]{22}$/.test(raw.machine))) invalid();
      if (
        raw.reset !== undefined &&
        !(
          isPlainObj(raw.reset) &&
          typeof raw.reset.wire === 'string' &&
          /^HAK4\.[A-Za-z0-9_-]+$/.test(raw.reset.wire) &&
          raw.reset.wire.length <= 1024 &&
          Number.isFinite(raw.reset.at)
        )
      )
        invalid();
      // Khôi phục HAKR1: yêu cầu đang chờ theo phạm vi + sổ gid đã tiêu thụ (cùng bản ghi với mật khẩu để ghi nguyên tử).
      if (raw.recovery !== undefined) {
        const r = raw.recovery;
        const okPending = (x) =>
          isPlainObj(x) &&
          typeof x.rid === 'string' &&
          typeof x.wire === 'string' &&
          x.wire.startsWith('HAKR1.') &&
          x.wire.length <= 1024 &&
          Number.isFinite(x.at) &&
          (x.state === 'pending' || x.state === 'consumed') &&
          typeof x.acct === 'string' &&
          (x.mst === undefined || typeof x.mst === 'string');
        if (
          !isPlainObj(r) ||
          !isPlainObj(r.pending) ||
          Object.keys(r.pending).some((k) => (k !== 'company' && k !== 'install') || !okPending(r.pending[k])) ||
          !Array.isArray(r.consumed) ||
          r.consumed.length > 50 ||
          r.consumed.some((g) => typeof g !== 'string' || !g || g.length > 64)
        )
          invalid();
      }
      // Quản trị bản cài (B4): thông tin xác thực riêng, tùy chọn, cùng dạng với mật khẩu tài khoản.
      if (raw.install !== undefined && !(validVerifier(raw.install) && validId(raw.install.stamp))) invalid();
      if (raw.mode === 'single' && raw.users.length === 0 && raw.rec === undefined) {
        // Chuyển từ chế độ tài khoản về một người: tài khoản cũ được giữ ở trạng thái không hoạt động (không dùng đăng nhập được).
        if (
          raw.archivedUsers !== undefined &&
          !(Array.isArray(raw.archivedUsers) && raw.archivedUsers.length <= 50 && raw.archivedUsers.every(isPlainObj))
        )
          invalid();
        return raw;
      }
      const ROLES = ['admin', 'entry', 'view'];
      const validUser = (u) =>
        validVerifier(u) &&
        validId(u.id) &&
        validId(u.stamp) &&
        typeof u.name === 'string' &&
        !!u.name.trim() &&
        typeof u.username === 'string' &&
        !!u.username.trim() &&
        (u.role === undefined || ROLES.includes(u.role)) &&
        (u.disabled === undefined || typeof u.disabled === 'boolean');
      if (
        raw.mode !== 'account' ||
        raw.users.length < 1 ||
        raw.users.length > 50 ||
        !raw.users.every(validUser) ||
        raw.users[0].id !== raw.profileId ||
        new Set(raw.users.map((u) => u.id)).size !== raw.users.length ||
        new Set(raw.users.map((u) => u.username.trim().toLowerCase())).size !== raw.users.length ||
        !raw.users.some((u) => (u.role === undefined || u.role === 'admin') && !u.disabled) || // LAST_ADMIN_PROTECTED
        (raw.rec !== undefined && !validVerifier(raw.rec))
      )
        invalid();
      return raw;
    }
    // Máy mới nhập gói cấu hình trước khi chọn chế độ sử dụng: chỉ có phạm vi máy trạm, chưa có tài khoản.
    if (
      isPlainObj(raw) &&
      raw.v === undefined &&
      Array.isArray(raw.users) &&
      !raw.users.length &&
      Object.keys(raw).every((k) => k === 'users' || k === 'station') &&
      isPlainObj(raw.station) &&
      Array.isArray(raw.station.cos) &&
      raw.station.cos.length &&
      raw.station.cos.every((id) => typeof id === 'string' && asId(id) === id)
    )
      return raw;
    if (!isPlainObj(raw) || !Array.isArray(raw.users) || !raw.users.length) {
      throw new Error('Dữ liệu tài khoản không hợp lệ (thiếu danh sách tài khoản).');
    }
    const users = raw.users.map((u, i) => {
      if (!isPlainObj(u)) throw new Error('Tài khoản thứ ' + (i + 1) + ' không hợp lệ.');
      const id = asId(u.id);
      if (!id) throw new Error('Mã tài khoản không hợp lệ.');
      const username = String(u.username || '').trim();
      if (!username) throw new Error('Tên đăng nhập không hợp lệ.');
      if (u.role !== 'admin' && u.role !== 'staff') throw new Error('Vai trò tài khoản không hợp lệ.');
      if (typeof u.hash !== 'string' || typeof u.salt !== 'string' || !u.hash || !u.salt) {
        throw new Error('Thông tin xác thực tài khoản bị thiếu hoặc hỏng.');
      }
      const companies = Array.isArray(u.companies) ? u.companies.map(asId).filter(Boolean) : [];
      return Object.assign({}, u, { id, username, companies, disabled: !!u.disabled });
    });
    if (!users.some((u) => u.role === 'admin' && !u.disabled)) {
      throw new Error('Dữ liệu tài khoản phải có ít nhất một tài khoản Quản trị đang hoạt động.');
    }
    return Object.assign({}, raw, { users });
  }

  function validateConfigData(d, strict) {
    if (!isPlainObj(d)) throw new Error('File không đúng định dạng cấu hình.');
    if (strict && (!Array.isArray(d.companies) || !Array.isArray(d.warehouses))) {
      throw new Error('File không đúng định dạng cấu hình (thiếu danh sách công ty/kho).');
    }
    const out = Object.assign({}, d);
    if (d.companies !== undefined) {
      if (!Array.isArray(d.companies) || !d.companies.length) throw new Error('Cấu hình phải có ít nhất 1 công ty.');
      out.companies = d.companies.map((c, i) => {
        if (!isPlainObj(c) || !asId(c.id) || typeof c.name !== 'string' || !c.name.trim()) {
          throw new Error('Công ty thứ ' + (i + 1) + ' không hợp lệ (thiếu mã hoặc tên).');
        }
        // Mã HS công ty: để trống hoặc đúng 10 chữ số (chuỗi, giữ số 0 đầu); sai thì từ chối trước khi ghi.
        if (c.maHs !== undefined && c.maHs !== null && c.maHs !== '') {
          if (typeof c.maHs !== 'string' || !/^\d{10}$/.test(c.maHs.replace(/[\s.]/g, '')))
            throw new Error('Công ty thứ ' + (i + 1) + ': Mã HS phải gồm đúng 10 chữ số.');
        }
        return Object.assign({}, c, { id: asId(c.id), name: c.name.trim() });
      });
    }
    if (d.warehouses !== undefined) {
      if (!Array.isArray(d.warehouses)) throw new Error('Danh sách kho không hợp lệ.');
      out.warehouses = d.warehouses.map((w, i) => {
        if (!isPlainObj(w) || !asId(w.id) || typeof w.name !== 'string' || !w.name.trim()) {
          throw new Error('Kho thứ ' + (i + 1) + ' không hợp lệ (thiếu mã hoặc tên).');
        }
        return Object.assign({}, w, { id: asId(w.id), name: w.name.trim() });
      });
    }
    if (d.general !== undefined && !isPlainObj(d.general)) {
      throw new Error('Mục cấu hình chung không hợp lệ.');
    }
    if (d.carrierCodes !== undefined && (!Array.isArray(d.carrierCodes) || d.carrierCodes.some((x) => !isPlainObj(x)))) {
      throw new Error('Bảng mã đơn vị vận chuyển không hợp lệ.');
    }
    return out;
  }

  function validateGsyncConfig(v) {
    if (!isPlainObj(v)) throw new Error('Cấu hình Google Sheet không hợp lệ.');
    if (v.cos !== undefined) {
      if (!isPlainObj(v.cos)) throw new Error('Cấu hình Google Sheet theo công ty không hợp lệ.');
      for (const cid of Object.keys(v.cos)) {
        const entry = v.cos[cid];
        if (!isPlainObj(entry)) throw new Error('Cấu hình Google Sheet cho "' + cid + '" không hợp lệ.');
        if (entry.url) {
          const u = String(entry.url).trim();
          if (!/^https:\/\/[A-Za-z0-9.-]+/.test(u)) {
            throw new Error('URL Google Sheet không hợp lệ (chỉ chấp nhận https://).');
          }
        }
      }
    }
    return v;
  }

  const ALLOWED_BACKUP_KEYS = new Set([
    'hak.config.v1',
    'hak.catalog.v1',
    'hak.auth.v1',
    'hak.auth.lastco',
    'hak.gsync.v2',
    'hak.workingYear',
    'hak.design.theme',
    'hak.yearbook.v1',
    'hak.sf.presets',
    'hak.report.manual',
    'hak.excel.templates.v1',
  ]);
  function isAllowedBackupKey(k) {
    if (typeof k !== 'string' || k === '__proto__' || k === 'constructor' || k === 'prototype') return false;
    if (ALLOWED_BACKUP_KEYS.has(k)) return true;
    if (k.startsWith('hak.sf.presets@') || k.startsWith('hak.tpl.')) return true;
    return false;
  }

  function validateExcelTemplates(data) {
    const fail = () => {
      throw new Error('Cấu hình mẫu nhập Excel trong sao lưu không hợp lệ.');
    };
    if (!isPlainObj(data) || !Array.isArray(data.templates)) fail();
    const ids = new Set();
    for (const template of data.templates) {
      if (
        !isPlainObj(template) ||
        typeof template.id !== 'string' ||
        asId(template.id) !== template.id ||
        !template.id ||
        ids.has(template.id) ||
        typeof template.name !== 'string' ||
        !template.name.trim() ||
        typeof template.sheet !== 'string' ||
        !Number.isInteger(template.headerRow) ||
        template.headerRow < 1 ||
        !['kg', 'tan'].includes(template.fallbackUnit) ||
        !isPlainObj(template.headerNames) ||
        !isPlainObj(template.columns) ||
        Object.entries(template.headerNames).some(([key, name]) => !asId(key) || typeof name !== 'string') ||
        Object.entries(template.columns).some(([key, column]) => !asId(key) || !Number.isInteger(column) || column < 0)
      )
        fail();
      ids.add(template.id);
    }
    if (data.defaultId !== null && !ids.has(data.defaultId)) fail();
  }

  function validateBackupKey(k, v) {
    if (!isAllowedBackupKey(k)) return false;
    if (k === 'hak.config.v1') validateConfigData(v);
    else if (k === 'hak.auth.v1') cleanAuthStore(v);
    else if (k === 'hak.gsync.v2') validateGsyncConfig(v);
    else if (k === 'hak.excel.templates.v1') validateExcelTemplates(v);
    else if (k === 'hak.auth.lastco') {
      if (v !== '' && v !== '*' && v !== null) {
        if (isPlainObj(v)) {
          for (const uk of Object.keys(v)) {
            if (!asId(uk) || (v[uk] !== '' && v[uk] !== '*' && !asId(v[uk]))) {
              throw new Error('Công ty đang chọn không hợp lệ.');
            }
          }
        } else if (!asId(v)) {
          throw new Error('Công ty đang chọn không hợp lệ.');
        }
      }
    } else if (k === 'hak.workingYear') {
      if (v !== null && v !== '' && (!Number.isInteger(Number(v)) || Number(v) < 2000 || Number(v) > 2100)) {
        throw new Error('Năm làm việc trong sao lưu không hợp lệ.');
      }
    } else if (k === 'hak.design.theme') {
      if (v !== null && typeof v !== 'string' && !isPlainObj(v)) throw new Error('Cấu hình giao diện không hợp lệ.');
    } else if (k === 'hak.report.manual') {
      if (v !== null && !isPlainObj(v)) throw new Error('Danh sách hồ sơ bỏ tick ở Báo cáo không hợp lệ.');
    } else if (k === 'hak.sf.presets' || k.startsWith('hak.sf.presets@')) {
      if (v !== null && !isPlainObj(v)) throw new Error('Bộ lọc đã lưu không hợp lệ.');
    }
    return true;
  }

  /** Tên mục ZIP an toàn: không thư mục cha ("..") , không đường dẫn tuyệt đối/ổ đĩa/UNC, không "\\" hay ký tự điều khiển. Dùng khi phải CHỌN mục theo mẫu tên (không theo tên cố định). */
  function isSafeZipEntryName(name) {
    if (typeof name !== 'string' || !name || name.length > 255) return false;
    if (/[\u0000-\u001f\\]/.test(name) || name.startsWith('/') || /^[A-Za-z]:/.test(name)) return false;
    return !name.split('/').some((seg) => seg === '..');
  }

  function checkZipLimits(zip, opts) {
    opts = opts || {};
    const maxFile = opts.maxFile || 150 * 1024 * 1024;
    const maxTotal = opts.maxTotal || 250 * 1024 * 1024;
    const files = (zip && zip.files) || {};
    let total = 0;
    for (const name of Object.keys(files)) {
      const f = files[name];
      if (!f || f.dir) continue;
      const uSize = f._data && typeof f._data.uncompressedSize === 'number' ? f._data.uncompressedSize : 0;
      if (uSize > maxFile) {
        throw new Error('File bên trong gói nén quá lớn (' + Math.round(uSize / 1048576) + ' MB, vượt giới hạn cho phép).');
      }
      total += Math.max(0, uSize);
      if (total > maxTotal) {
        throw new Error('Tổng dung lượng giải nén vượt giới hạn cho phép (' + Math.round(maxTotal / 1048576) + ' MB).');
      }
    }
    return total;
  }

  /* ---------------------------------------------------------------
   * U-10 & U-13..U-15: Tra cứu tối ưu O(1) và Helper dùng chung
   * ------------------------------------------------------------- */
  function createLookupMap(list, keyFn) {
    const m = new Map();
    if (!Array.isArray(list)) return m;
    const fn = typeof keyFn === 'function' ? keyFn : (x) => (x ? x[keyFn] : undefined);
    for (let i = 0; i < list.length; i++) {
      const k = fn(list[i], i);
      if (k !== undefined && k !== null && k !== '') m.set(k, list[i]);
    }
    return m;
  }

  function indexBy(list, keyProp) {
    const res = Object.create(null);
    if (!Array.isArray(list)) return res;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const k = it ? it[keyProp] : undefined;
      if (k !== undefined && k !== null && k !== '') res[k] = it;
    }
    return res;
  }

  function groupBy(list, keyFn) {
    const m = new Map();
    if (!Array.isArray(list)) return m;
    const fn = typeof keyFn === 'function' ? keyFn : (x) => (x ? x[keyFn] : undefined);
    for (let i = 0; i < list.length; i++) {
      const k = fn(list[i], i);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(list[i]);
    }
    return m;
  }

  function deepClone(obj) {
    if (obj === null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(deepClone);
    const res = {};
    for (const k of Object.keys(obj)) {
      res[k] = deepClone(obj[k]);
    }
    return res;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function compareVersions(v1, v2) {
    const p1 = String(v1 || '')
      .split('.')
      .map((x) => parseInt(x, 10) || 0);
    const p2 = String(v2 || '')
      .split('.')
      .map((x) => parseInt(x, 10) || 0);
    const len = Math.max(p1.length, p2.length);
    for (let i = 0; i < len; i++) {
      const a = p1[i] || 0,
        b = p2[i] || 0;
      if (a > b) return 1;
      if (a < b) return -1;
    }
    return 0;
  }

  function formatNumber(num, decimals = 0, decPoint = ',', thousandsSep = '.') {
    if (!hasNum(num)) return '';
    const n = Number(num);
    const parts = n.toFixed(decimals).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, thousandsSep);
    return decimals > 0 && parts[1] ? parts.join(decPoint) : parts[0];
  }

  HAK.Util = {
    hasNum,
    vnDate,
    localDateISO,
    asNum,
    asOptNum,
    asId,
    stripXmlCtrl,
    cleanArchiveMeta,
    cleanIssuedRec,
    cleanBatchMeta,
    cleanAuthStore,
    validateConfigData,
    validateGsyncConfig,
    isAllowedBackupKey,
    validateBackupKey,
    checkZipLimits,
    isSafeZipEntryName,
    createLookupMap,
    indexBy,
    groupBy,
    deepClone,
    escapeHtml,
    compareVersions,
    formatNumber,
  };
  if (typeof module === 'object' && module.exports) module.exports = HAK.Util;
})(typeof window !== 'undefined' ? window : globalThis);
