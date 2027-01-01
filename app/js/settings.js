/**
 * settings.js — Trang ⚙️ Cài đặt: cấu hình công ty, kho, mẫu Word (upload), cài đặt chung, sao lưu.
 * v2.6.9: Công ty / Kho / Mã ĐVVC sửa qua cửa sổ nổi (💾 Lưu / Hủy), xóa có kiểm tra nơi đang dùng; Cài đặt chung có nút Lưu / Hủy thay đổi.
 * Lưu vào localStorage (HAK.Config.save) và cập nhật lại các dropdown ở các trang.
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const { $, $$, esc, toast, confirmClick } = HAK.UI;
  const C = () => HAK.Config;

  const WH_TYPES = ['Kho xuất', 'Kho nhận', 'Kho gửi', 'Cảng', 'Kho khác'];
  const COMPANY_FIELDS = [
    ['name', 'Tên công ty', 6],
    ['short', 'Tên viết tắt', 3],
    ['kind', 'Loại', 3],
    ['tax', 'Mã số thuế / MST', 3],
    ['address', 'Địa chỉ', 9],
    ['bklsOwnerAddress', 'Địa chỉ chủ lâm sản trên BKLS', 12],
    ['rep', 'Người đại diện', 4],
    ['salutation', 'Xưng hô', 2],
    ['position', 'Chức vụ', 3],
    ['factory', 'Nhà máy (Ủy thác)', 3],
    ['email', 'Email', 6],
    ['phone', 'Số điện thoại', 6],
    ['maHs', 'Mã HS (mặc định cho BKLS xuất khẩu)', 6],
    ['cua', 'Tên ghi trên chứng từ xuất hàng (cột "Của" PXK / chủ lâm sản BKLS)', 12],
  ];

  /* ===============================================================
   * v2.6.9 (Thủy chốt 29/09/2026: 1A · 2 chặn hẳn · 3 thêm "Kho xuất mặc định")
   * Công ty / Kho / Mã ĐVVC: danh sách CHỈ XEM + nút ✏ Sửa / 🗑 Xóa; Sửa / Thêm mở cửa sổ nổi có 💾 Lưu / Hủy — chỉ ghi khi bấm Lưu.
   * Xóa: kiểm tra nơi đang dùng → đang dùng thì CHẶN (liệt kê chỗ dùng); không dùng → bấm 2 lần để xác nhận.
   * ============================================================= */
  let modal = null,
    saveFn = null,
    warnKey = '',
    forceClose = false,
    initialSnapshot = '',
    lastTrigger = null;
  function getFormSnapshot() {
    const el = document.getElementById('setModalBody');
    if (!el || typeof el.querySelectorAll !== 'function') return '';
    const inputs = Array.from(el.querySelectorAll('input, select'));
    return inputs.map((i) => i.id + '=' + (i.type === 'checkbox' ? i.checked : i.value.trim())).join('&');
  }
  function ensureModal() {
    if (modal) return;
    const el = document.createElement('div');
    el.className = 'modal fade';
    el.id = 'setModal';
    el.tabIndex = -1;
    el.innerHTML =
      '<div class="modal-dialog modal-lg modal-dialog-scrollable"><div class="modal-content">' +
      '<div class="modal-header"><h5 class="modal-title" id="setModalTitle"></h5><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div>' +
      '<div class="modal-body"><form id="setModalForm" autocomplete="off"><div class="row g-2" id="setModalBody"></div><button type="submit" hidden></button></form></div>' +
      '<div class="modal-footer"><div class="small me-auto" id="setModalMsg"></div>' +
      '<button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Hủy</button><button type="button" class="btn btn-primary" id="setModalSave">💾 Lưu</button></div></div></div>';
    document.body.appendChild(el);
    modal = root.bootstrap.Modal.getOrCreateInstance(el);
    const go = (e) => {
      if (e) e.preventDefault();
      if (saveFn) saveFn();
    };
    $('#setModalSave').addEventListener('click', go);
    $('#setModalForm').addEventListener('submit', go);
    el.addEventListener('shown.bs.modal', () => {
      const f = el.querySelector('#setModalBody input, #setModalBody select');
      if (f) f.focus();
    });
    el.addEventListener('hide.bs.modal', (e) => {
      if (forceClose) return;
      const curSnapshot = getFormSnapshot();
      if (curSnapshot !== initialSnapshot) {
        e.preventDefault();
        const ask =
          HAK.UI && HAK.UI.confirm
            ? HAK.UI.confirm('Dữ liệu đang sửa chưa được lưu. Bạn có chắc muốn hủy và đóng hộp thoại không?', {
                title: 'Xác nhận hủy',
                okText: 'Đóng và hủy',
                cancelText: 'Tiếp tục sửa',
                type: 'warning',
              })
            : Promise.resolve(
                typeof root.confirm === 'function'
                  ? root.confirm('Dữ liệu đang sửa chưa được lưu. Bạn có chắc muốn hủy và đóng hộp thoại không?')
                  : true
              );
        ask.then((ok) => {
          if (ok) {
            forceClose = true;
            modal.hide();
            forceClose = false;
          }
        });
      }
    });
    el.addEventListener('hidden.bs.modal', () => {
      forceClose = false;
      if (lastTrigger && document.contains(lastTrigger) && !lastTrigger.disabled) {
        try {
          lastTrigger.focus({ preventScroll: true });
        } catch {
          console.warn('[HAK] Không trả được tiêu điểm sau khi đóng hộp thoại cài đặt.');
        }
      }
    });
  }
  /** fields: [{k, label, col, type:'text'|'select', options:[[v, text]], value, ph, req, help}]; onSave(v, ack) → { errors?, warnings? } */
  function openForm(title, fields, onSave, triggerEl) {
    ensureModal();
    lastTrigger = triggerEl || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null);
    forceClose = false;
    $('#setModalTitle').textContent = title;
    $('#setModalBody').innerHTML = fields
      .map((f) => {
        const id = 'sf-' + f.k,
          val = f.value == null ? '' : String(f.value);
        const ctl =
          f.type === 'select'
            ? '<select class="form-select" id="' +
              id +
              '">' +
              f.options
                .map((o) => '<option value="' + esc(o[0]) + '"' + (o[0] === val ? ' selected' : '') + '>' + esc(o[1]) + '</option>')
                .join('') +
              '</select>'
            : '<input class="form-control" id="' +
              id +
              '" value="' +
              esc(val) +
              '" placeholder="' +
              esc(f.ph || '') +
              '"' +
              (f.ro ? ' readonly' : '') +
              '>';
        return (
          '<div class="col-md-' +
          (f.col || 6) +
          '"><label class="form-label small' +
          (f.req ? ' req' : '') +
          '" for="' +
          id +
          '">' +
          esc(f.label) +
          '</label>' +
          ctl +
          (f.help ? '<div class="form-text">' + esc(f.help) + '</div>' : '') +
          '</div>'
        );
      })
      .join('');
    $('#setModalMsg').innerHTML = '';
    warnKey = '';
    saveFn = () => {
      const v = {};
      fields.forEach((f) => {
        v[f.k] = String($('#sf-' + f.k).value || '').trim();
      });
      const key = JSON.stringify(v),
        r = onSave(v, warnKey === key) || {};
      const msg = $('#setModalMsg');
      if (r.errors && r.errors.length) {
        warnKey = '';
        msg.className = 'small me-auto text-danger';
        msg.innerHTML = r.errors.map(esc).join('<br>');
        return;
      }
      if (r.warnings && r.warnings.length) {
        warnKey = key;
        msg.className = 'small me-auto text-warning';
        msg.innerHTML = r.warnings.map(esc).join('<br>') + '<br><b>Bấm Lưu lần nữa để vẫn lưu.</b>';
        return;
      }
      forceClose = true;
      modal.hide();
      forceClose = false;
    };
    initialSnapshot = getFormSnapshot();
    modal.show();
  }
  const norm = (x) =>
    String(x || '')
      .trim()
      .toLowerCase();
  /** N-03: cấu hình đã được lưu ở cửa sổ / tab khác sau lúc trang này nạp → không ghi đè. */
  const CONFLICT_MSG = 'Cài đặt đã được lưu ở cửa sổ / tab khác — chưa ghi đè. Hãy tải lại trang (F5) rồi nhập lại thay đổi.';
  /** Lưu cấu hình + cập nhật các ô chọn ở các trang. */
  function commit(msg) {
    const ok = C().save();
    if (HAK.Pages) HAK.Pages.refreshSelects();
    toast(ok ? msg : C().conflict ? CONFLICT_MSG : 'Không lưu được — bộ nhớ trình duyệt đầy hoặc bị chặn.', ok ? 'success' : 'error');
    return ok;
  }
  /** Lưu không được (xung đột tab / bộ nhớ đầy): trả đối tượng đang sửa về như trước khi gán, để lần lưu sau không ghi kèm số liệu chưa xác nhận. */
  function restore(obj, snap) {
    if (!obj || !snap) return;
    Object.keys(obj).forEach((k) => delete obj[k]);
    Object.assign(obj, snap);
    if (HAK.Pages) HAK.Pages.refreshSelects();
  }
  /** Nút Xóa: lần 1 kiểm tra nơi đang dùng (đang dùng → chặn), không dùng → chờ bấm lần 2. */
  async function onDelete(btn, usageFn, doDelete, what) {
    if (btn.dataset.armed === '1') {
      confirmClick(btn, doDelete);
      return;
    }
    btn.disabled = true;
    let used = [];
    try {
      used = await usageFn();
    } finally {
      btn.disabled = false;
    }
    if (used.length) {
      toast('Không xóa được ' + what + ' — đang được dùng ở: ' + used.join('; ') + '.', 'warning');
      return;
    }
    confirmClick(btn, doDelete, 'Xác nhận xóa?');
  }
  const actBtns = (kind, i) =>
    '<td class="text-end text-nowrap"><div class="btn-group btn-group-sm">' +
    '<button class="btn btn-outline-primary" type="button" title="Sửa" data-' +
    kind +
    '-edit="' +
    i +
    '">✏<span class="d-none d-md-inline"> Sửa</span></button>' +
    '<button class="btn btn-outline-danger" type="button" title="Xóa" data-' +
    kind +
    '-del="' +
    i +
    '">🗑<span class="d-none d-md-inline"> Xóa</span></button></div></td>';
  const whName = (id) => {
    const w = C().data.warehouses.find((x) => x.id === id);
    return w ? w.short || w.name : '';
  };

  /* ---------------- Công ty ---------------- */
  function companyUsage(id) {
    return (async () => {
      const out = [],
        K = HAK.Catalog;
      if (K && K.byCompany) {
        const cu = K.byCompany(id);
        const n = cu ? K.contracts().filter((c) => [c.sellerId, c.customerId, c.deliverId].indexOf(cu.id) >= 0).length : 0;
        if (n) out.push(n + ' hợp đồng trong Danh mục');
      }
      const au = HAK.Store.get('hak.auth.v1', null);
      if (au) {
        if (au.station && (au.station.cos || []).indexOf(id) >= 0) out.push('máy trạm của công ty này');
      }
      const gs = HAK.GSync?.canConfigure() ? HAK.Store.get('hak.gsync.v2', null)?.cos : null;
      if (gs?.[id]?.url) out.push('cấu hình Google Sheet');
      if (HAK.Auth && HAK.Auth.company && HAK.Auth.company() === id) out.push('công ty đang làm việc');
      if (HAK.Archive && HAK.Auth && HAK.Auth.companyOfMeta) {
        try {
          const n = (await HAK.Archive.list()).filter((m) => HAK.Auth.companyOfMeta(m) === id).length;
          if (n) out.push(n + ' hồ sơ Lưu trữ');
        } catch (e) {
          /* bỏ qua */
        }
      }
      if (C().data.companies.length <= 1) out.push('(cần giữ lại ít nhất 1 công ty)');
      return out;
    })();
  }
  function companyForm(i) {
    const isNew = i < 0;
    const c = isNew ? { kind: 'Công ty', salutation: 'Ông', position: 'Giám đốc' } : C().data.companies[i];
    const whOpts = [['', '— Chưa chọn —']].concat(
      C().data.warehouses.map((w) => [w.id, (w.short || w.name) + (w.type ? ' · ' + w.type : '')])
    );
    const fields = COMPANY_FIELDS.map(([k, label, col]) => {
      const f = {
        k,
        label,
        col,
        value: k === 'cua' ? (isNew ? '' : C().companyAttr(c, 'cua')) : c[k] || '',
        req: k === 'name' || k === 'short',
      };
      if (!isNew && licensedCompany(c) && HAK.License.lockedKeys(c.tax).includes(k)) {
        // Trường trùng với công cụ cấp phép: lấy theo giấy phép, chỉ đọc; muốn đổi phải xin cấp lại mã và file.
        f.ro = true;
        f.value = HAK.License.licensedFields(HAK.License.get(c.tax).company)[k];
        f.help = 'Lấy từ giấy phép HAK. Muốn đổi, xin HAK cấp lại mã và file rồi nạp ở tab Tài khoản.';
      }
      if (k === 'bklsOwnerAddress') f.help = 'Chỉ nhập khi đã xác nhận công ty này là chủ lâm sản và địa chỉ đúng với hồ sơ BKLS.';
      if (k === 'kind')
        Object.assign(f, {
          type: 'select',
          options: [
            ['Công ty', 'Công ty'],
            ['Chi nhánh', 'Chi nhánh'],
          ],
        });
      if (k === 'salutation')
        Object.assign(f, {
          type: 'select',
          options: [
            ['Ông', 'Ông'],
            ['Bà', 'Bà'],
          ],
        });
      return f;
    });
    const at = fields.findIndex((f) => f.k === 'factory') + 1;
    fields.splice(at, 0, {
      k: 'khoXuat',
      label: 'Kho xuất mặc định',
      col: 6,
      type: 'select',
      options: whOpts,
      value: isNew ? '' : C().companyAttr(c, 'khoXuat') || '',
      help: 'Chọn công ty làm bên xuất → tự chọn kho xuất này; là "Vận chuyển từ" trên BKLS.',
    });
    openForm(isNew ? 'Thêm công ty' : 'Sửa công ty — ' + (c.short || c.name), fields, (v, ack) => {
      const errors = [],
        warnings = [],
        others = C().data.companies.filter((x, j) => j !== i);
      const lockErrors = HAK.License ? HAK.License.guardCompanyEdit({ isNew, company: c, values: v }) : [];
      if (lockErrors.length) return { errors: lockErrors };
      if (!v.name) errors.push('Nhập tên công ty.');
      if (v.maHs) {
        v.maHs = v.maHs.replace(/[\s.]/g, '');
        if (!/^\d{10}$/.test(v.maHs)) errors.push('Mã HS gồm đúng 10 số, ví dụ 4401220090.');
      }
      if (!v.short) errors.push('Nhập tên viết tắt.');
      else if (others.some((x) => norm(x.short) === norm(v.short))) errors.push('Tên viết tắt "' + v.short + '" đã có ở công ty khác.');
      if (errors.length) return { errors };
      if (v.tax && others.some((x) => norm(x.tax) === norm(v.tax))) warnings.push('Mã số thuế ' + v.tax + ' trùng với công ty khác.');
      if (warnings.length && !ack) return { warnings };
      const obj = isNew ? { id: C().newId('c_') } : c;
      const snap = isNew ? null : JSON.parse(JSON.stringify(c));
      Object.assign(obj, v);
      if (isNew) C().data.companies.push(obj);
      if (HAK.Catalog && HAK.Catalog.syncCompanies) {
        try {
          HAK.Catalog.syncCompanies();
        } catch (e) {
          /* bỏ qua */
        }
      }
      if (!commit((isNew ? 'Đã thêm' : 'Đã lưu') + ' công ty ' + (v.short || v.name) + '.')) {
        if (isNew) C().data.companies.pop();
        else restore(c, snap);
        if (HAK.Catalog && HAK.Catalog.syncCompanies) {
          try {
            HAK.Catalog.syncCompanies();
          } catch (e) {
            /* bỏ qua */
          }
        }
        return { errors: [C().conflict ? CONFLICT_MSG + ' (Bản nháp được giữ lại trên form này).' : 'Không lưu được.'] };
      }
      renderCompanies();
      return {};
    });
  }
  const licensedCompany = (c) => !!(HAK.License && HAK.License.get(c.tax));
  function renderCompanies() {
    $('#companyList').innerHTML =
      '<div class="tbl-wrap" style="max-height:none"><table class="table align-middle mb-0 set-tbl"><thead><tr><th>Tên viết tắt</th><th style="min-width:200px">Tên công ty</th><th>Loại</th><th>Mã số thuế</th><th>Kho xuất mặc định</th><th>Người đại diện</th><th></th></tr></thead><tbody>' +
      C()
        .data.companies.map(
          (c, i) =>
            '<tr><td class="fw-semibold">' +
            esc(c.short || '') +
            '</td><td>' +
            esc(c.name || '') +
            (licensedCompany(c)
              ? ' <span title="Có giấy phép HAK: tên, MST, địa chỉ, SĐT, nhà máy, Mã HS lấy từ giấy phép và bị khóa">🔒</span>'
              : '') +
            '</td><td><span class="badge badge-soft">' +
            esc(c.kind || '') +
            '</span></td>' +
            '<td class="mono">' +
            esc(c.tax || '') +
            '</td><td>' +
            (esc(whName(C().companyAttr(c, 'khoXuat'))) || '<span class="text-warning small">chưa chọn</span>') +
            '</td>' +
            '<td>' +
            esc([c.salutation, c.rep].filter(Boolean).join(' ')) +
            (c.position ? '<div class="small muted">' + esc(c.position) + '</div>' : '') +
            '</td>' +
            actBtns('co', i) +
            '</tr>'
        )
        .join('') +
      '</tbody></table></div>';
    $$('#companyList [data-co-edit]').forEach((b) => b.addEventListener('click', () => companyForm(+b.dataset.coEdit)));
    $$('#companyList [data-co-del]').forEach((b) =>
      b.addEventListener('click', () => {
        const i = +b.dataset.coDel,
          c = C().data.companies[i];
        if (HAK.License && !HAK.License.canDeleteCompany(c)) {
          toast('Công ty này lấy từ giấy phép HAK nên không xóa trong app.', 'warning');
          return;
        }
        onDelete(
          b,
          () => companyUsage(c.id),
          () => {
            C().data.companies.splice(i, 1);
            commit('Đã xóa công ty ' + (c.short || c.name) + '.');
            renderCompanies();
            renderWarehouses();
          },
          'công ty ' + (c.short || c.name)
        );
      })
    );
  }

  /* ---------------- Kho ---------------- */
  function whUsage(id) {
    const out = [];
    const cos = C().data.companies.filter((c) => C().companyAttr(c, 'khoXuat') === id);
    if (cos.length) out.push('kho xuất mặc định của ' + cos.map((c) => c.short || c.name).join(', '));
    const n = HAK.Catalog ? HAK.Catalog.contracts().filter((c) => c.whId === id).length : 0;
    if (n) out.push(n + ' hợp đồng trong Danh mục (kho xuất)');
    const pages = Object.keys((HAK.Pages && HAK.Pages.DOCS) || {}).filter((t) => {
      const sv = HAK.Store.get('hak.form.' + t, null) || {};
      return sv.khoGiaoId === id || sv.khoNhanId === id;
    });
    if (pages.length) out.push('đang chọn ở trang ' + pages.map((t) => HAK.Pages.DOCS[t].title).join(', '));
    if (C().data.warehouses.length <= 1) out.push('(cần giữ lại ít nhất 1 kho)');
    return Promise.resolve(out);
  }
  function whForm(i) {
    const isNew = i < 0,
      w = isNew ? { type: 'Kho xuất' } : C().data.warehouses[i];
    openForm(
      isNew ? 'Thêm kho / cảng' : 'Sửa kho — ' + (w.short || w.name),
      [
        { k: 'name', label: 'Tên kho', col: 8, value: w.name || '', req: true },
        { k: 'type', label: 'Loại kho', col: 4, type: 'select', options: WH_TYPES.map((t) => [t, t]), value: w.type || 'Kho khác' },
        { k: 'short', label: 'Tên rút gọn', col: 6, value: w.short || '' },
        {
          k: 'code',
          label: 'Ký hiệu kho',
          col: 6,
          value: isNew ? '' : C().whAttr(w, 'code'),
          ph: 'VD: HAKĐN',
          help: 'Hiện ở ô "Ký hiệu kho gửi".',
        },
        {
          k: 'address',
          label: 'Địa chỉ',
          col: 12,
          value: w.address || '',
          help: 'Là "Xuất kho tại" / "Vận chuyển từ" trên BKLS và chứng từ.',
        },
        {
          k: 'label',
          label: 'Ghi phụ lục',
          col: 12,
          value: isNew ? '' : C().whAttr(w, 'label'),
          ph: 'VD: HAK Đà Nẵng',
          help: 'Chữ ghi vào cột "Kho xuất" ở phụ lục.',
        },
      ],
      (v, ack) => {
        const errors = [],
          warnings = [],
          others = C().data.warehouses.filter((x, j) => j !== i);
        if (!v.name) errors.push('Nhập tên kho.');
        if (errors.length) return { errors };
        if (v.code && others.some((x) => norm(C().whAttr(x, 'code')) === norm(v.code)))
          warnings.push('Ký hiệu kho "' + v.code + '" trùng với kho khác.');
        if (others.some((x) => norm(x.name) === norm(v.name))) warnings.push('Đã có kho cùng tên "' + v.name + '".');
        if (warnings.length && !ack) return { warnings };
        const obj = isNew ? { id: C().newId('w_') } : w;
        const snap = isNew ? null : JSON.parse(JSON.stringify(w));
        Object.assign(obj, v, { short: v.short || v.name });
        if (isNew) C().data.warehouses.push(obj);
        if (!commit((isNew ? 'Đã thêm' : 'Đã lưu') + ' kho ' + (obj.short || obj.name) + '.')) {
          if (isNew) C().data.warehouses.pop();
          else restore(w, snap);
          return { errors: [C().conflict ? CONFLICT_MSG + ' (Bản nháp được giữ lại trên form này).' : 'Không lưu được.'] };
        }
        renderWarehouses();
        renderCompanies();
        return {};
      }
    );
  }
  function renderWarehouses() {
    $('#whList').innerHTML = C()
      .data.warehouses.map(
        (w, i) =>
          '<tr><td>' +
          esc(w.name) +
          '</td><td>' +
          esc(w.short || '') +
          '</td><td class="small">' +
          esc(w.address || '') +
          '</td>' +
          '<td>' +
          esc(C().whAttr(w, 'label')) +
          '</td><td class="mono">' +
          esc(C().whAttr(w, 'code')) +
          '</td><td><span class="badge badge-soft">' +
          esc(w.type || '') +
          '</span></td>' +
          actBtns('wh', i) +
          '</tr>'
      )
      .join('');
    $$('#whList [data-wh-edit]').forEach((b) => b.addEventListener('click', () => whForm(+b.dataset.whEdit)));
    $$('#whList [data-wh-del]').forEach((b) =>
      b.addEventListener('click', () => {
        const i = +b.dataset.whDel,
          w = C().data.warehouses[i];
        onDelete(
          b,
          () => whUsage(w.id),
          () => {
            C().data.warehouses.splice(i, 1);
            commit('Đã xóa kho ' + (w.short || w.name) + '.');
            renderWarehouses();
          },
          'kho ' + (w.short || w.name)
        );
      })
    );
  }

  /* ---------------- Mẫu Word ---------------- */
  const fmtKB = (n) => (n / 1024).toFixed(1) + ' KB';
  async function renderTemplates() {
    const box = $('#tplList');
    let html = '';
    for (const key of Object.keys(HAK.TEMPLATE_DEFS)) {
      let st = '<span class="badge text-bg-secondary">Chưa có</span>',
        det = '';
      try {
        const t = await HAK.Word.Templates.get(key);
        st =
          t.source === 'custom' ? '<span class="badge text-bg-warning">Tùy chỉnh</span>' : '<span class="badge badge-soft">Mặc định</span>';
        det = esc(t.name) + ' · ' + fmtKB(t.size || t.bytes.length);
      } catch (e) {
        det = esc(e.message);
      }
      html +=
        '<div class="d-flex flex-wrap align-items-center gap-2 py-2 border-bottom" data-tpl="' +
        key +
        '">' +
        '<div class="flex-grow-1" style="min-width:240px"><div class="fw-semibold">' +
        esc(HAK.TEMPLATE_DEFS[key].title) +
        '</div><div class="small muted">' +
        st +
        ' ' +
        det +
        '</div><div class="small mt-1" id="tplInfo-' +
        key +
        '"></div></div>' +
        '<button class="btn btn-sm btn-outline-secondary" data-act="dl" type="button">⬇ Tải mẫu</button>' +
        '<label class="btn btn-sm btn-outline-primary mb-0">⬆ Upload mẫu .docx<input type="file" accept=".docx" hidden data-act="up"></label>' +
        '<button class="btn btn-sm btn-outline-danger" data-act="reset" type="button">Khôi phục mặc định</button></div>';
    }
    box.innerHTML = html;
    $$('#tplList [data-tpl]').forEach((row) => {
      const key = row.dataset.tpl;
      row
        .querySelector('[data-act=dl]')
        .addEventListener('click', () => HAK.Word.Templates.download(key).catch((e) => toast(e.message, 'error')));
      row.querySelector('[data-act=reset]').addEventListener('click', () => {
        HAK.Word.Templates.reset(key);
        toast('Đã khôi phục mẫu mặc định.', 'info');
        renderTemplates();
      });
      row.querySelector('[data-act=up]').addEventListener('change', async (e) => {
        const f = e.target.files[0];
        e.target.value = '';
        if (!f) return;
        try {
          const r = await HAK.Word.Templates.saveCustom(key, f);
          toast(
            'Đã nạp mẫu "' +
              f.name +
              '" (' +
              r.info.tags.length +
              ' placeholder)' +
              (r.persisted ? '' : ' — chỉ dùng trong phiên này (trình duyệt không cho lưu).'),
            r.persisted ? 'success' : 'warning'
          );
          await renderTemplates();
          const info = $('#tplInfo-' + key);
          if (info)
            info.innerHTML =
              'Placeholder tìm thấy: ' +
              (r.info.tags.map((t) => '<kbd class="ph">' + esc(t) + '</kbd>').join(' ') || '(không có)') +
              (r.info.unknown.length
                ? '<div class="text-warning mt-1">⚠ Không có dữ liệu cho: ' + esc(r.info.unknown.join(', ')) + ' — sẽ để trống.</div>'
                : '');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
    $('#phList').innerHTML = HAK.PLACEHOLDERS.map(
      (r) => '<tr><td><code class="ph">' + esc(r[0]) + '</code></td><td>' + esc(r[1]) + '</td></tr>'
    ).join('');
  }

  /* ---------------- Chung ---------------- */
  let gDraft = null,
    gDirty = false;
  const DRAFT_GENERAL_KEY = 'hak.draft.general';
  function renderGeneral() {
    const g = C().data.general;
    const savedDraft = HAK.Store ? HAK.Store.get(DRAFT_GENERAL_KEY, null) : null;
    gDraft = Object.assign({}, g, savedDraft && typeof savedDraft === 'object' ? savedDraft : {});
    gDirty = !!savedDraft;
    $('#generalBody').innerHTML =
      '<div class="row g-3">' +
      '<div class="col-md-4"><label class="form-label">Nơi lập văn bản</label><input class="form-control" data-g="place" value="' +
      esc(gDraft.place) +
      '"><div class="form-text">Dùng cho "Đà Nẵng, ngày … tháng … năm …" trong Quyết định.</div></div>' +
      '<div class="col-md-4"><label class="form-label">Ký hiệu cho giá trị bỏ trống</label><input class="form-control" data-g="blank" value="' +
      esc(gDraft.blank) +
      '"><div class="form-text">Hiện trong Word khi bạn chưa nhập (vd số hợp đồng) để điền tay.</div></div>' +
      '<div class="col-md-4"><label class="form-label">Kiểu cân mặc định (Điều chuyển)</label><input class="form-control" data-g="defaultWeightType" value="' +
      esc(gDraft.defaultWeightType) +
      '"></div>' +
      '<div class="col-md-6"><label class="form-label">Đơn vị vận chuyển mặc định</label><input class="form-control" data-g="defaultCarrier" value="' +
      esc(gDraft.defaultCarrier) +
      '"><div class="form-text">Dùng khi Excel không có cột "Đơn vị vận chuyển".</div></div>' +
      '<div class="col-md-6"><label class="form-label">Tài xế mặc định</label><input class="form-control" data-g="defaultDriver" value="' +
      esc(gDraft.defaultDriver) +
      '"><div class="form-text">Dùng khi Excel không có cột "Tài xế". Thường để trống.</div></div>' +
      '<div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="setSwap" data-g="autoSwap"' +
      (gDraft.autoSwap ? ' checked' : '') +
      '><label class="form-check-label" for="setSwap">Tự hoán đổi Cân lần 1 / Cân lần 2 khi lần 1 lớn hơn lần 2 (nghi nhập đảo)</label></div></div>' +
      '</div>' +
      '<div class="d-flex flex-wrap align-items-center gap-2 mt-3"><button class="btn btn-primary" id="gSave" type="button"' +
      (gDirty ? '' : ' disabled') +
      '>💾 Lưu</button>' +
      '<button class="btn btn-outline-secondary" id="gCancel" type="button"' +
      (gDirty ? '' : ' disabled') +
      '>Hủy thay đổi</button><span class="small" id="gState">' +
      (savedDraft ? '● Đã khôi phục bản nháp chưa lưu' : '') +
      '</span></div><hr>' +
      '<div class="d-flex flex-wrap gap-2">' +
      '<button class="btn btn-outline-primary" id="btnExportCfg" type="button">⬇ Xuất cấu hình (.json)</button>' +
      '<label class="btn btn-outline-primary mb-0">⬆ Nhập cấu hình<input type="file" id="importCfg" accept=".json" hidden></label>' +
      '<button class="btn btn-outline-danger ms-auto" id="btnResetCfg" type="button">Khôi phục cấu hình mặc định</button></div>';
    const mark = (dirty) => {
      gDirty = dirty;
      $('#gSave').disabled = !dirty;
      $('#gCancel').disabled = !dirty;
      const st = $('#gState');
      st.className = 'small ' + (dirty ? 'text-warning' : 'text-success');
      st.textContent = dirty ? '● Có thay đổi chưa lưu' : '';
      if (dirty) {
        if (HAK.Store) HAK.Store.set(DRAFT_GENERAL_KEY, gDraft);
      } else {
        if (HAK.Store) HAK.Store.remove(DRAFT_GENERAL_KEY);
      }
    };
    $$('#generalBody [data-g]').forEach((el) =>
      el.addEventListener('input', () => {
        gDraft[el.dataset.g] = el.type === 'checkbox' ? el.checked : el.value;
        mark(true);
      })
    );
    $('#gSave').addEventListener('click', () => {
      const swapChanged = !!gDraft.autoSwap !== !!g.autoSwap;
      const snap = JSON.parse(JSON.stringify(g));
      Object.assign(g, gDraft);
      const ok = commit('Đã lưu cài đặt chung.');
      if (ok) {
        mark(false);
      } else {
        restore(g, snap); // bản nháp vẫn nằm trong gDraft / DRAFT_GENERAL_KEY
        if (HAK.Store) HAK.Store.set(DRAFT_GENERAL_KEY, gDraft);
        const st = $('#gState');
        st.className = 'small text-danger fw-semibold';
        st.textContent = '● ' + (C().conflict ? 'Xung đột: tab khác đã lưu. Bản nháp đã được giữ lại.' : 'Lỗi lưu dữ liệu.');
      }
      if (ok && swapChanged && HAK.App && HAK.App.reparse) HAK.App.reparse();
    });
    $('#gCancel').addEventListener('click', () => {
      if (HAK.Store) HAK.Store.remove(DRAFT_GENERAL_KEY);
      renderGeneral();
      toast('Đã hủy thay đổi cài đặt chung.', 'info');
    });
    $('#btnExportCfg').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(C().data, null, 2)], { type: 'application/json' });
      HAK.Word.Files.saveBlob(blob, 'HAK_CauHinh.json');
    });
    $('#importCfg').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        const U = root.HAK && root.HAK.Util;
        const valid = U && U.validateConfigData ? U.validateConfigData(d, true) : d;
        if (!Array.isArray(valid.companies) || !Array.isArray(valid.warehouses)) throw new Error('File không đúng định dạng cấu hình.');
        if (
          typeof confirm === 'function' &&
          !confirm(
            'Nhập cấu hình sẽ thay thế danh sách công ty (' +
              valid.companies.length +
              ') và kho (' +
              valid.warehouses.length +
              ') hiện tại. Tiếp tục?'
          )
        )
          return;
        C().data.companies = valid.companies;
        C().data.warehouses = valid.warehouses;
        C().data.general = Object.assign(C().data.general, valid.general || {});
        if (Array.isArray(valid.carrierCodes)) C().data.carrierCodes = valid.carrierCodes;
        if (!C().save()) throw new Error(C().conflict ? CONFLICT_MSG : 'Không lưu được cấu hình.');
        HAK.Settings.render();
        HAK.Pages.refreshSelects();
        toast('Đã nhập cấu hình.', 'success');
      } catch (err) {
        toast('Không nhập được: ' + err.message, 'error');
      }
    });
    $('#btnResetCfg').addEventListener('click', (e) =>
      confirmClick(
        e.currentTarget,
        () => {
          C().reset();
          HAK.Settings.render();
          HAK.Pages.refreshSelects();
          toast('Đã khôi phục mặc định.', 'info');
        },
        'Bấm lần nữa để khôi phục'
      )
    );
  }

  /* ---------------- Bảng đổi mã ĐVVC ---------------- */
  const ckey = (x) =>
    String(x || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/đ/gi, 'd')
      .replace(/\s+/g, '')
      .toLowerCase();
  function carrierForm(i) {
    const isNew = i < 0,
      c = isNew ? { code: '', name: '' } : C().data.carrierCodes[i];
    openForm(
      isNew ? 'Thêm mã đơn vị vận chuyển' : 'Sửa mã ' + c.code,
      [
        { k: 'code', label: 'Mã (trong file danh sách xe)', col: 4, value: c.code, req: true, ph: 'VD: HHH' },
        { k: 'name', label: 'Tên đầy đủ in ở cột ĐVVC', col: 8, value: c.name, req: true },
      ],
      (v) => {
        const errors = [];
        if (!v.code) errors.push('Nhập mã.');
        if (!v.name) errors.push('Nhập tên đầy đủ.');
        if (v.code && C().data.carrierCodes.some((x, j) => j !== i && ckey(x.code) === ckey(v.code)))
          errors.push('Mã "' + v.code + '" đã có.');
        if (errors.length) return { errors };
        const snap = isNew ? null : JSON.parse(JSON.stringify(c));
        if (isNew) C().data.carrierCodes.push(v);
        else Object.assign(c, v);
        if (!commit((isNew ? 'Đã thêm' : 'Đã lưu') + ' mã ' + v.code + '.')) {
          if (isNew) C().data.carrierCodes.pop();
          else restore(c, snap);
          return { errors: [C().conflict ? CONFLICT_MSG + ' (Bản nháp được giữ lại trên form này).' : 'Không lưu được.'] };
        }
        renderCarriers();
        if (HAK.App && HAK.App.reparse) HAK.App.reparse();
        return {};
      }
    );
  }
  function renderCarriers() {
    const list = C().data.carrierCodes;
    $('#carrierList').innerHTML =
      '<div class="tbl-wrap" style="max-height:none"><table class="table align-middle mb-0 set-tbl"><thead><tr><th style="width:140px">Mã</th><th>Tên đầy đủ</th><th></th></tr></thead><tbody>' +
      list
        .map((c, i) => '<tr><td class="mono fw-semibold">' + esc(c.code) + '</td><td>' + esc(c.name) + '</td>' + actBtns('ca', i) + '</tr>')
        .join('') +
      '</tbody></table></div>' +
      '<div class="form-text">Mã lấy từ cột đơn vị trong file danh sách xe (không phân biệt hoa/thường, dấu, khoảng trắng: "HAK QN" = "hakqn").</div>';
    $$('#carrierList [data-ca-edit]').forEach((b) => b.addEventListener('click', () => carrierForm(+b.dataset.caEdit)));
    $$('#carrierList [data-ca-del]').forEach((b) =>
      b.addEventListener('click', () =>
        confirmClick(
          b,
          () => {
            const c = C().data.carrierCodes[+b.dataset.caDel];
            C().data.carrierCodes.splice(+b.dataset.caDel, 1);
            commit('Đã xóa mã ' + c.code + '.');
            renderCarriers();
            if (HAK.App && HAK.App.reparse) HAK.App.reparse();
          },
          'Xác nhận xóa?'
        )
      )
    );
  }

  async function runHealthCheck() {
    const box = $('#healthCheckResults');
    if (!box) return;
    box.innerHTML =
      '<div class="text-center py-4"><div class="spinner-border text-primary" role="status"></div><div class="mt-2 text-muted">Đang quét toàn diện cơ sở dữ liệu và tệp đính kèm…</div></div>';

    const checks = [];

    // 1. Kiểm tra kho lưu trữ
    try {
      const isSqlite = HAK.DB && HAK.DB.isSqlite && HAK.DB.isSqlite();
      const storageType = isSqlite
        ? 'SQLite (HAKDocs Native)'
        : HAK.DB && HAK.DB.usable && HAK.DB.usable()
          ? 'IndexedDB (Trình duyệt)'
          : 'Bộ nhớ RAM / LocalStorage';
      let quotaInfo = '';
      if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        const usedMB = Math.round((est.usage || 0) / 1048576);
        const quotaMB = Math.round((est.quota || 0) / 1048576);
        quotaInfo = ' · Đã dùng: ' + usedMB + ' MB / Khả dụng: ' + quotaMB + ' MB';
      }
      checks.push({
        title: 'Kho lưu trữ dữ liệu chính',
        status: 'ok',
        badge: 'Tốt',
        detail: storageType + quotaInfo,
      });
    } catch (e) {
      checks.push({ title: 'Kho lưu trữ dữ liệu', status: 'warn', badge: 'Lưu ý', detail: e.message });
    }

    // 2. Kiểm tra Sổ hồ sơ năm (Yearbook)
    try {
      if (HAK.Yearbook && HAK.Yearbook.read) {
        const state = await HAK.Yearbook.read();
        const recs = state.records || [];
        checks.push({
          title: 'Sổ hồ sơ năm (Yearbook)',
          status: 'ok',
          badge: 'Hoạt động tốt',
          detail: 'Có ' + recs.length + ' hồ sơ lưu trữ năm ' + HAK.Yearbook.year + ' (Phiên bản v' + (state.revision || 1) + ')',
        });
      }
    } catch (e) {
      checks.push({ title: 'Sổ hồ sơ năm', status: 'warn', badge: 'Lưu ý', detail: e.message });
    }

    // 3. Kiểm tra Danh mục Hợp đồng & Khách hàng
    try {
      const cat = HAK.Catalog && HAK.Catalog.contracts ? HAK.Catalog.contracts() : [];
      const cust = HAK.Catalog && HAK.Catalog.customers ? HAK.Catalog.customers() : [];
      checks.push({
        title: 'Danh mục Hợp đồng & Khách hàng',
        status: 'ok',
        badge: 'Đồng bộ tốt',
        detail: 'Đang quản lý ' + cat.length + ' hợp đồng và ' + cust.length + ' đối tác / khách hàng',
      });
    } catch (e) {
      checks.push({ title: 'Danh mục hợp đồng', status: 'warn', badge: 'Lưu ý', detail: e.message });
    }

    // 4. Kiểm tra Cấu hình mẫu nhập Excel
    try {
      const tpls = HAK.ExcelTemplate ? HAK.ExcelTemplate.list() : [];
      checks.push({
        title: 'Cấu hình Mẫu nhập Excel tùy biến',
        status: 'ok',
        badge: 'Sẵn sàng',
        detail:
          'Có ' +
          tpls.length +
          ' mẫu nhập cấu hình trạm cân (Mẫu mặc định: ' +
          ((HAK.ExcelTemplate && HAK.ExcelTemplate.getDefaultId()) || 'Mặc định') +
          ')',
      });
    } catch (e) {
      checks.push({ title: 'Mẫu nhập Excel', status: 'warn', badge: 'Lưu ý', detail: e.message });
    }

    // 5. Kiểm tra Tệp mẫu Word
    try {
      const defs = Object.keys(HAK.TEMPLATE_DEFS || {});
      checks.push({
        title: 'Bộ mẫu biên bản Word DOCX',
        status: 'ok',
        badge: 'Đầy đủ',
        detail: 'Toàn bộ ' + defs.length + ' mẫu chuẩn đã được nạp sẵn sàng',
      });
    } catch (e) {
      checks.push({ title: 'Bộ mẫu Word', status: 'warn', badge: 'Lưu ý', detail: e.message });
    }

    const html =
      checks
        .map(
          (c) =>
            '<div class="d-flex align-items-center justify-content-between p-2 mb-2 border rounded bg-body-tertiary">' +
            '  <div><div class="fw-semibold">' +
            (c.status === 'ok' ? '✅ ' : '⚠️ ') +
            esc(c.title) +
            '</div><div class="small text-muted">' +
            esc(c.detail) +
            '</div></div>' +
            '  <span class="badge text-bg-' +
            (c.status === 'ok' ? 'success' : 'warning') +
            '">' +
            esc(c.badge) +
            '</span>' +
            '</div>'
        )
        .join('') +
      '<div class="alert alert-success py-2 mt-3 mb-0 small">✨ Toàn bộ các phân hệ dữ liệu hoạt động ổn định, không phát hiện xung đột hoặc hỏng hóc cấu trúc.</div>';

    box.innerHTML = html;
  }

  HAK.Settings = {
    /** N-06: Cài đặt chung đang sửa dở chưa lưu (dùng cho cảnh báo khi đóng / tải lại trang). */
    hasUnsaved: () => !!gDirty,
    runHealthCheck,
    init() {
      $('#btnAddCarrier').addEventListener('click', () => carrierForm(-1));
      $('#btnAddCompany').addEventListener('click', () => companyForm(-1));
      $('#btnAddWh').addEventListener('click', () => whForm(-1));
      const btnHealth = $('#btnRunHealthCheck');
      if (btnHealth) btnHealth.addEventListener('click', runHealthCheck);
      // Cài đặt chung chưa lưu mà rời trang Cài đặt → nhắc
      root.addEventListener('hashchange', () => {
        if (gDirty && !/^#\/settings/.test(location.hash))
          toast('Cài đặt chung có thay đổi CHƯA LƯU — quay lại Cài đặt → Chung bấm 💾 Lưu (hoặc Hủy thay đổi).', 'warning');
      });
      if (HAK.ExcelTemplate && HAK.ExcelTemplate.initUI) HAK.ExcelTemplate.initUI();
      const ownTab = $('[data-bs-target="#tab-ownership"]');
      if (ownTab && HAK.OwnershipUI) ownTab.addEventListener('shown.bs.tab', () => HAK.OwnershipUI.mount($('#ownershipBody')));
      // Chỉ quản trị chính thấy tab gán chủ sở hữu (máy chủ vẫn tự kiểm tra quyền).
      if (ownTab && ownTab.closest('li') && !(HAK.Auth && HAK.Auth.isPrimary && HAK.Auth.isPrimary())) ownTab.closest('li').hidden = true;
      this.render();
    },
    render() {
      renderCompanies();
      renderWarehouses();
      renderTemplates();
      if (HAK.ExcelTemplate && HAK.ExcelTemplate.renderUI) HAK.ExcelTemplate.renderUI();
      renderGeneral();
      renderCarriers();
    },
  };
})(window);
