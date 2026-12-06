/**
 * ownership-ui.js — HAK.OwnershipUI: Cài đặt → "Chủ sở hữu dữ liệu". Liệt kê đợt Excel và tệp đính kèm chưa xác định / mâu thuẫn chủ sở hữu
 * (máy chủ HAKDocs /db/ownership) và cho Quản trị chính gán công ty, kèm căn cứ xác minh và mật khẩu xác nhận. Không bao giờ tự gán công ty đang mở.
 * Phần logic thuần (lọc dòng, kiểm lý do, dựng body, ánh xạ lỗi) tách riêng để kiểm thử.
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const MIN_REASON = 8;
  const STATE_LABEL = { unknown: 'Chưa xác định', conflict: 'Mâu thuẫn' };
  const KIND_LABEL = { batches: 'Đợt', attachments: 'Tệp' };

  const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));

  /** Báo cáo thô → danh sách dòng hiển thị; bỏ qua dòng không có mã hoặc trạng thái đã xác định; chịu trường lạ/thiếu. */
  function rowsFrom(report) {
    const out = [];
    const r = report && typeof report === 'object' ? report : {};
    const add = (entity, list) =>
      (Array.isArray(list) ? list : []).forEach((x) => {
        if (!x || typeof x !== 'object') return;
        const id = str(x.id);
        if (!id) return;
        const state = x.state === 'conflict' ? 'conflict' : x.state === 'unknown' ? 'unknown' : null;
        if (!state) return;
        const label =
          entity === 'batches'
            ? str(x.filename) || id
            : id +
              (Number.isFinite(Number(x.size)) && x.size != null ? ' · ' + Math.round(Number(x.size) / 1024) + ' KB' : '') +
              (x.mime ? ' · ' + str(x.mime) : '');
        out.push({
          entity,
          id,
          state,
          label,
          type: str(x.type),
          candidates: Array.isArray(x.candidates) ? x.candidates.map(str).filter(Boolean) : [],
        });
      });
    add('batches', r.batches);
    add('attachments', r.attachments);
    return out;
  }
  /** Lọc theo loại ('all' | 'batches' | 'attachments') và trạng thái ('all' | 'unknown' | 'conflict'). */
  function filterRows(rows, kind, state) {
    return (rows || []).filter((x) => (!kind || kind === 'all' || x.entity === kind) && (!state || state === 'all' || x.state === state));
  }
  const reasonOk = (reason) => str(reason).trim().length >= MIN_REASON;
  /** Công ty hợp lệ = có trong danh sách cấu hình. */
  const companyOk = (id, companies) => !!id && (companies || []).some((c) => c && c.id === id);
  /** Dựng body /db/ownership assign; trả { error } nếu thiếu / sai. Không điền sẵn công ty. */
  function buildAssign(row, company, reason, password, companies) {
    if (!row || !row.id || (row.entity !== 'batches' && row.entity !== 'attachments')) return { error: 'Dòng dữ liệu không hợp lệ.' };
    if (!companyOk(company, companies)) return { error: 'Hãy chọn một công ty hợp lệ.' };
    if (!reasonOk(reason)) return { error: 'Căn cứ xác minh bắt buộc (ít nhất ' + MIN_REASON + ' ký tự).' };
    return { body: { action: 'assign', entity: row.entity, id: row.id, company, reason: str(reason).trim(), password: str(password) } };
  }
  /** Lỗi HTTP → thông báo tiếng Việt. */
  function errorMessage(e) {
    const st = e && Number(e.status);
    if (st === 400) return 'Yêu cầu không hợp lệ: thiếu căn cứ xác minh hoặc dữ liệu / công ty không đúng.';
    if (st === 401) return 'Mật khẩu xác nhận không đúng.';
    if (st === 403) return 'Không đủ quyền: chỉ Quản trị chính mới được gán chủ sở hữu dữ liệu.';
    if (st === 404) return 'Không tìm thấy dữ liệu này (có thể đã được xử lý). Hãy tải lại danh sách.';
    if (e && e.code === 'OPERATION_CANCELLED') return 'Đã hủy xác nhận.';
    if (e && e.code === 'unreachable') return 'Không kết nối được máy chủ dữ liệu.';
    return 'Không gán được: ' + ((e && e.message) || 'lỗi không xác định') + '.';
  }
  /** Nội dung hộp xác nhận. */
  function confirmText(row, company) {
    const name = (company && (company.short || company.name)) || (company && company.id) || '';
    return (
      'Gán chủ sở hữu?\n\n' +
      KIND_LABEL[row.entity] +
      ': ' +
      row.label +
      '\nGán cho công ty: ' +
      name +
      '\n\nThao tác được ghi nhật ký và KHÔNG thể tự hoàn tác trong giao diện. Chỉ tiếp tục khi đã xác minh đúng công ty sở hữu.'
    );
  }

  /* ---------------- giao diện ---------------- */
  const doc = root.document;
  const el = (tag, text, cls, attrs) => {
    const n = doc.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
    return n;
  };
  const companiesList = () => {
    const d = HAK.Config && HAK.Config.data;
    return d && Array.isArray(d.companies) ? d.companies.filter((c) => c && c.id) : [];
  };
  const companyName = (id) => {
    const c = companiesList().find((x) => x.id === id);
    return c ? c.short || c.name || id : id;
  };
  const canView = () => !!(HAK.Auth && HAK.Auth.isPrimary && HAK.Auth.isPrimary());

  async function stepPassword() {
    const N = HAK.NativeSession;
    if (!N || N.state !== 'active' || !HAK.Auth || !HAK.Auth.promptPassword) return '';
    const pw = await HAK.Auth.promptPassword('Mật khẩu tài khoản hiện tại (xác nhận gán chủ sở hữu)');
    if (pw === null) throw Object.assign(new Error('Đã hủy xác nhận.'), { code: 'OPERATION_CANCELLED' });
    return pw;
  }

  let seq = 0;
  async function mount(box) {
    if (!doc || !box) return;
    const my = ++seq;
    box.textContent = '';
    if (!canView()) {
      box.append(el('p', 'Cần quyền quản trị chính để xem và gán chủ sở hữu dữ liệu.', 'text-muted mb-0', { role: 'status' }));
      return;
    }
    const out = el('div', null, 'small mb-2', { 'aria-live': 'polite' });
    const holder = el('div');
    const head = el('div', null, 'd-flex gap-2 align-items-center mb-2 flex-wrap');
    const reload = el('button', '🔄 Tải lại', 'btn btn-sm btn-outline-secondary', { type: 'button' });
    const fKind = el('select', null, 'form-select form-select-sm w-auto', { 'aria-label': 'Lọc theo loại' });
    [
      ['all', 'Tất cả loại'],
      ['batches', 'Đợt'],
      ['attachments', 'Tệp'],
    ].forEach((o) => fKind.append(el('option', o[1], null, { value: o[0] })));
    const fState = el('select', null, 'form-select form-select-sm w-auto', { 'aria-label': 'Lọc theo trạng thái' });
    [
      ['all', 'Mọi trạng thái'],
      ['unknown', 'Chưa xác định'],
      ['conflict', 'Mâu thuẫn'],
    ].forEach((o) => fState.append(el('option', o[1], null, { value: o[0] })));
    head.append(reload, fKind, fState);
    box.append(
      el(
        'p',
        'Đợt Excel và tệp đính kèm chưa rõ thuộc công ty nào, hoặc có dấu hiệu thuộc nhiều công ty. Gán chủ sở hữu chỉ khi đã xác minh; ứng dụng không tự chọn công ty.',
        'muted small mb-2'
      ),
      head,
      out,
      holder
    );
    let report = null;
    let failed = false;
    const draw = () => {
      holder.textContent = '';
      if (failed || !report || report.enforced !== true) {
        holder.append(el('div', 'Ràng buộc chủ sở hữu chưa áp dụng.', 'alert alert-secondary py-2 small mb-0', { role: 'status' }));
        return;
      }
      const rows = filterRows(rowsFrom(report), fKind.value, fState.value);
      if (!rows.length) {
        holder.append(el('p', 'Không có dữ liệu nào cần xác định chủ sở hữu.', 'text-muted mb-0'));
        return;
      }
      const cos = companiesList();
      const wrap = el('div', null, 'tbl-wrap', { style: 'max-height:none' });
      const tbl = el('table', null, 'table align-middle mb-0 set-tbl');
      const thead = el('thead');
      const hr = el('tr');
      ['Loại', 'Mã / tên', 'Trạng thái', 'Gợi ý', 'Công ty chủ sở hữu', 'Căn cứ xác minh', ''].forEach((t) => hr.append(el('th', t)));
      thead.append(hr);
      const tb = el('tbody');
      rows.forEach((row) => {
        const tr = el('tr');
        tr.append(
          el('td', KIND_LABEL[row.entity]),
          el('td', row.label + (row.type ? ' (' + row.type + ')' : '')),
          el('td', STATE_LABEL[row.state])
        );
        tr.append(el('td', row.candidates.length ? row.candidates.map(companyName).join(', ') : '—'));
        const sel = el('select', null, 'form-select form-select-sm', { 'aria-label': 'Công ty chủ sở hữu' });
        sel.append(el('option', '— Chọn công ty —', null, { value: '' }));
        cos.forEach((c) => sel.append(el('option', c.short || c.name || c.id, null, { value: c.id })));
        const why = el('input', null, 'form-control form-control-sm', {
          type: 'text',
          placeholder: 'Căn cứ xác minh (bắt buộc)',
          'aria-label': 'Căn cứ xác minh',
          autocomplete: 'off',
        });
        const btn = el('button', 'Gán chủ sở hữu', 'btn btn-sm btn-primary', { type: 'button' });
        const c1 = el('td');
        c1.append(sel);
        const c2 = el('td');
        c2.append(why);
        const c3 = el('td');
        c3.append(btn);
        tr.append(c1, c2, c3);
        btn.addEventListener('click', async () => {
          const built = buildAssign(row, sel.value, why.value, '', cos);
          if (built.error) {
            out.className = 'small mb-2 text-danger';
            out.textContent = built.error;
            return;
          }
          const company = cos.find((c) => c.id === sel.value);
          if (!root.confirm(confirmText(row, company))) return;
          btn.disabled = true;
          try {
            built.body.password = await stepPassword();
            await HAK.Storage.call('/db/ownership', built.body);
            out.className = 'small mb-2 text-success';
            out.textContent = 'Đã gán ' + KIND_LABEL[row.entity].toLowerCase() + ' cho ' + companyName(sel.value) + '.';
            await load(true);
          } catch (e) {
            out.className = 'small mb-2 text-danger';
            out.textContent = errorMessage(e);
            btn.disabled = false;
          }
        });
        tb.append(tr);
      });
      tbl.append(thead, tb);
      wrap.append(tbl);
      holder.append(wrap);
      if (report.journal) holder.append(el('p', 'Nhật ký: ' + report.journal, 'muted small mt-2 mb-0'));
    };
    async function load(keepMsg) {
      if (!keepMsg) out.textContent = '';
      try {
        report = await HAK.Storage.call('/db/ownership', { action: 'report' });
        failed = false;
      } catch (_) {
        report = null;
        failed = true;
      }
      if (my === seq) draw();
    }
    reload.addEventListener('click', () => load(false));
    fKind.addEventListener('change', draw);
    fState.addEventListener('change', draw);
    holder.append(el('p', 'Đang tải…', 'text-muted mb-0'));
    await load(false);
  }

  HAK.OwnershipUI = { mount, rowsFrom, filterRows, reasonOk, companyOk, buildAssign, errorMessage, confirmText, MIN_REASON };
  if (typeof module === 'object' && module.exports) module.exports = HAK.OwnershipUI;
})(typeof window !== 'undefined' ? window : globalThis);
