/*
 * license.js — Giấy phép HAK gắn với công ty của máy này.
 *
 * - Một giấy phép = một công ty (một mã số thuế). Thông tin công ty (tên, MST, địa chỉ, SĐT) lấy từ file .haksetup do công cụ
 *   "Quản trị giấy phép HAK" cấp; đổi thông tin phải xin cấp lại mã HAKA4 và file .haksetup.
 * - Bộ cài ghi chế độ vào js/install-mode.js: "new" (cài mới: công ty trong app = công ty trong giấy phép) hoặc
 *   "update" (cập nhật: đối chiếu MST giấy phép với dữ liệu công ty lưu trên máy).
 * - Mỗi lần mở app: MST giấy phép phải có trong dữ liệu công ty trên máy, nếu lệch thì chặn mở app, nêu rõ lý do, đề nghị cấp phép lại.
 * - Giấy phép hết hạn: chỉ cảnh báo, không khóa app.
 * - Chỉ bật khi có bộ cài (install-mode.js) hoặc máy đã kích hoạt; bản chạy trực tiếp / thử nghiệm không bị chặn.
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const KEY = 'hak.license.v1';
  const A = () => HAK.AuthLicense;

  /** MST chuẩn: 10 số, hoặc 10 số-3 số chi nhánh. 13 số liền (0401447476001) đổi thành 0401447476-001 để khớp công cụ cấp phép. */
  const normTax = (s) => {
    const t = String(s || '')
      .replace(/[\s.]/g, '')
      .toUpperCase();
    const m = /^(\d{10})-?(\d{3})$/.exec(t);
    return m ? m[1] + '-' + m[2] : t;
  };
  const fmtDate = (sec) => new Date(sec * 1000).toLocaleDateString('vi-VN');
  const state = () => (HAK.Store && HAK.Store.get(KEY, null)) || {};
  async function put(next) {
    if (HAK.Store.set(KEY, next) === false) throw new Error('Không lưu được trạng thái giấy phép trên máy này.');
    if (HAK.Store.flush) await HAK.Store.flush();
    return next;
  }
  const companies = () => (HAK.Config && HAK.Config.data && HAK.Config.data.companies) || [];
  const storedTaxes = () =>
    companies()
      .map((c) => normTax(c.tax))
      .filter(Boolean);

  /* ---------------- Thông tin công ty ---------------- */
  const shortName = (name) => name.replace(/^(chi nhánh\s+)?công ty\s+(tnhh|cổ phần|cp|trách nhiệm hữu hạn)?\s*/i, '').trim() || name;
  /**
   * Đối chiếu trường giữa công cụ cấp phép (HTML) và công ty trong app. Trường TRÙNG thì lấy theo giấy phép và bị khóa trong app
   * (sửa phải xin HAK cấp lại mã và file). Mã HS làm mặc định cho BKLS xuất khẩu. Trường của app không có trong HTML (viết tắt, loại, người đại diện, chức vụ, email,
   * tên trên chứng từ, kho xuất…) sửa tay, lưu tay như bình thường. Trường HTML để trống thì không ghi đè và không khóa.
   * Trường chỉ có ở HTML (địa chỉ thu mua, link Google Sheets…) không có chỗ tương ứng trong app XUATHANG nên bỏ qua.
   */
  const FIELD_MAP = [
    ['TenCty', 'name'],
    ['MST', 'tax'],
    ['DiaChi', 'address'],
    ['SDT', 'phone'],
    ['NhaMay', 'factory'],
    ['MaHS', 'maHs'],
  ];
  const licensedFields = (p) => {
    const out = {};
    for (const [from, to] of FIELD_MAP) {
      const raw = String(p[from] == null ? '' : p[from]).trim();
      const v = to === 'tax' ? normTax(raw) : to === 'maHs' ? raw.replace(/[\s.]/g, '') : raw;
      if (v) out[to] = v;
    }
    return out;
  };
  /** Danh sách trường của công ty trong app đang bị khóa theo giấy phép đang dùng ([] nếu chưa kích hoạt). */
  const lockedKeys = () => {
    const st = state();
    return st.active ? Object.keys(licensedFields(st.active.company)) : [];
  };
  function newCompany(p) {
    const f = licensedFields(p);
    return {
      id: 'c' + f.tax.replace(/\D/g, ''),
      kind: f.tax.includes('-') ? 'Chi nhánh' : 'Công ty',
      cua: f.name.toUpperCase(),
      khoXuat: '',
      short: shortName(f.name),
      rep: '',
      salutation: 'Ông',
      position: 'Giám đốc',
      factory: '',
      email: '',
      address: '',
      phone: '',
      maHs: '',
      ...f,
    };
  }
  /** Ghi thông tin công ty từ giấy phép vào cấu hình. mode 'new': chỉ còn công ty của giấy phép. Trả true nếu có thay đổi. */
  function applyCompany(profile, mode) {
    const cfg = HAK.Config;
    const tax = normTax(profile.MST);
    const list = cfg.data.companies;
    const idx = list.findIndex((c) => normTax(c.tax) === tax);
    const before = JSON.stringify(list);
    let company;
    if (idx >= 0) {
      company = Object.assign(list[idx], licensedFields(profile));
    } else if (mode === 'new') {
      company = newCompany(profile);
      list.push(company);
    } else {
      throw new Error('Mã số thuế ' + tax + ' không có trong dữ liệu công ty trên máy.');
    }
    if (mode === 'new') cfg.data.companies = [company];
    if (JSON.stringify(cfg.data.companies) === before) return false;
    if (!cfg.save()) throw new Error('Không lưu được thông tin công ty (có cửa sổ khác vừa thay đổi cấu hình). Hãy tải lại rồi thử lại.');
    try {
      if (HAK.Catalog && HAK.Catalog.syncCompanies) HAK.Catalog.syncCompanies();
    } catch (e) {
      /* bỏ qua */
    }
    return true;
  }
  const mismatchReason = (tax) => {
    const have = storedTaxes();
    return (
      'Mã số thuế trong giấy phép (' +
      tax +
      ') không khớp dữ liệu công ty lưu trên máy (' +
      (have.length ? have.join(', ') : 'chưa có') +
      '). Nếu đây là máy mới của công ty này, hãy cài lại bằng lựa chọn "Cài mới"; nếu không, nhờ HAK cấp phép lại cho đúng công ty.'
    );
  };

  /* ---------------- Yêu cầu và giấy phép ---------------- */
  /** Tạo yêu cầu HAK4 mới (thay yêu cầu đang chờ) và giữ khóa riêng để giải mã thông tin công ty. */
  async function beginRequest() {
    const L = A();
    const st = state();
    const machine = st.machine || L.newMachine();
    const kp = await L.newKeyPair();
    const wire = L.createRequest(machine, kp.x);
    await put({ ...st, machine, pending: { wire, at: Date.now(), x: kp.x, d: kp.d } });
    return wire;
  }
  async function openGrant(o) {
    const st = state();
    const p = st.pending;
    if (!p) return { reason: 'Chưa có yêu cầu đang chờ — hãy tạo yêu cầu mới.' };
    return A().openGrant({
      pub: root.HAK_RECOVERY_PUB,
      wire: p.wire,
      machine: st.machine,
      at: p.at,
      code: o.code,
      setup: o.setup,
      priv: { x: p.x, d: p.d },
    });
  }
  async function consume(extra) {
    const st = { ...state(), ...(extra || {}) };
    delete st.pending;
    await put(st);
  }
  /** Đối chiếu khi khôi phục mật khẩu: MST giấy phép phải trùng công ty đã kích hoạt (hoặc có trong dữ liệu máy nếu chưa kích hoạt). */
  function recoveryTaxReason(company) {
    const tax = normTax(company.MST);
    const st = state();
    if (st.active)
      return st.active.tax === tax
        ? ''
        : 'Mã số thuế trong giấy phép (' +
            tax +
            ') không khớp công ty đã kích hoạt trên máy (' +
            st.active.tax +
            '). Nhờ HAK cấp phép lại cho đúng công ty.';
    return storedTaxes().includes(tax) ? '' : mismatchReason(tax);
  }

  /* ---------------- Kiểm tra khi mở app ---------------- */
  function enforce(st) {
    const tax = st.active.tax;
    if (!storedTaxes().includes(tax)) return { ok: false, reason: mismatchReason(tax) };
    try {
      applyCompany(st.active.company, 'update'); // thông tin công ty luôn theo giấy phép, sửa tay trong app sẽ được đưa về lại
    } catch (e) {
      return { ok: false, reason: e.message };
    }
    return { ok: true };
  }
  const required = () => !!(root.HAK_INSTALL_MODE || state().required || state().active);
  const companyId = () => {
    const st = state();
    if (!st.active) return null;
    const c = companies().find((x) => normTax(x.tax) === st.active.tax);
    return c ? c.id : null;
  };

  /* ---------------- Màn hình ---------------- */
  let gate = null;
  const esc = (s) => (HAK.UI && HAK.UI.esc ? HAK.UI.esc(s) : String(s).replace(/[&<>"']/g, (ch) => '&#' + ch.charCodeAt(0) + ';'));
  function show(html) {
    if (!gate) {
      gate = document.createElement('div');
      gate.id = 'licGate';
      gate.className = 'auth-gate';
      document.body.appendChild(gate);
    }
    document.body.classList.add('auth-locked');
    gate.innerHTML =
      '<div class="auth-card card"><div class="card-body p-4">' +
      '<div class="d-flex align-items-center gap-3 mb-3"><div class="sb-logo">HAK</div><div><div class="fw-bold">GIẤY PHÉP HAK</div><div class="small muted">Quản lý xuất hàng · thông tin công ty lấy từ giấy phép</div></div></div>' +
      html +
      '</div></div>';
  }
  function hide() {
    if (gate) gate.remove();
    gate = null;
    document.body.classList.remove('auth-locked');
  }
  const confirmNeeded = (tax, mode) => mode === 'new' && HAK.Store.get('hak.config.v1', null) !== null && !storedTaxes().includes(tax);

  /** Màn hình nạp giấy phép. opts: { mode: 'new'|'update'|'renew', banner, onCancel }. Trả Promise, xong khi kích hoạt thành công. */
  function screenActivate(opts) {
    return new Promise((resolve) => {
      (async () => {
        const mode = opts.mode;
        let request = '';
        try {
          request = await beginRequest();
        } catch (e) {
          opts.banner = e.message;
        }
        const note =
          mode === 'new'
            ? 'Cài mới: thông tin công ty trong app sẽ lấy đúng theo giấy phép.'
            : mode === 'renew'
              ? 'Nạp giấy phép mới cho đúng công ty đang dùng (cùng mã số thuế) để cập nhật thông tin.'
              : 'Cập nhật: mã số thuế trong giấy phép phải khớp dữ liệu công ty đang lưu trên máy.';
        show(
          '<h5 class="mb-2">Kích hoạt giấy phép</h5>' +
            (opts.banner ? '<div class="alert alert-warning small" role="alert">' + esc(opts.banner) + '</div>' : '') +
            '<p class="small">' +
            esc(note) +
            ' Gửi mã yêu cầu dưới đây cho HAK, rồi nhập mã cấp phép (HAKA4…) và chọn file .haksetup HAK trả lại.</p>' +
            '<textarea class="form-control mono mb-2" id="liReq" rows="4" readonly>' +
            esc(request) +
            '</textarea>' +
            '<form id="liForm">' +
            '<div class="mb-2"><label class="form-label" for="liCode">Mã cấp phép của HAK (HAKA4…)</label><input class="form-control" id="liCode" autocomplete="off"></div>' +
            '<div class="mb-2"><label class="form-label" for="liSetup">File .haksetup do HAK cấp</label><input class="form-control" id="liSetup" type="file" accept=".haksetup,.json,application/json"></div>' +
            '<div class="form-check mb-2" id="liConfirmBox" hidden><input class="form-check-input" type="checkbox" id="liConfirm"><label class="form-check-label small" for="liConfirm">Máy này đã có dữ liệu của công ty khác. Tôi đồng ý thay thông tin công ty theo giấy phép mới (hồ sơ cũ không bị xóa nhưng không hiện).</label></div>' +
            '<div class="text-danger small mb-2" id="liErr" role="status"></div>' +
            '<button class="btn btn-primary w-100" type="submit">Kích hoạt</button></form>' +
            (opts.onCancel ? '<button class="btn btn-link w-100" id="liCancel" type="button">Hủy</button>' : '')
        );
        const err = (t) => {
          document.getElementById('liErr').textContent = t || '';
        };
        const cancel = document.getElementById('liCancel');
        if (cancel)
          cancel.addEventListener('click', () => {
            hide();
            opts.onCancel();
            resolve(false);
          });
        document.getElementById('liForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const button = e.currentTarget.querySelector('button[type=submit]');
          button.disabled = true;
          err('');
          try {
            const file = document.getElementById('liSetup').files[0];
            if (file && file.size > 32768) throw new Error('File .haksetup quá lớn.');
            const r = await openGrant({ code: document.getElementById('liCode').value, setup: file ? await file.text() : null });
            if (r.reason) throw new Error(r.reason);
            const tax = normTax(r.grant.company.MST);
            const st = state();
            if (mode === 'update' && !storedTaxes().includes(tax)) throw new Error(mismatchReason(tax));
            if (mode === 'renew' && (!st.active || st.active.tax !== tax))
              throw new Error(
                'Mã số thuế trong giấy phép mới (' +
                  tax +
                  ') khác công ty đang dùng (' +
                  (st.active ? st.active.tax : '—') +
                  '). Muốn đổi công ty hãy cài lại bằng "Cài mới".'
              );
            if (confirmNeeded(tax, mode)) {
              document.getElementById('liConfirmBox').hidden = false;
              if (!document.getElementById('liConfirm').checked) throw new Error('Tích xác nhận thay thông tin công ty để tiếp tục.');
            }
            applyCompany(r.grant.company, mode === 'new' ? 'new' : 'update');
            await consume({
              required: true,
              active: {
                tax,
                name: r.grant.company.TenCty,
                company: r.grant.company,
                issuedAt: r.grant.issuedAt,
                expiresAt: r.grant.expiresAt,
                at: Date.now(),
              },
            });
            hide();
            resolve(true);
          } catch (x) {
            err(x.message);
          } finally {
            button.disabled = false;
          }
        });
      })();
    });
  }

  function warnExpiry(st) {
    const left = st.active.expiresAt - Date.now() / 1000;
    if (left > 14 * 86400 || !HAK.UI || !HAK.UI.toast) return;
    root.setTimeout(
      () =>
        HAK.UI.toast(
          left <= 0
            ? 'Giấy phép HAK đã hết hạn từ ' + fmtDate(st.active.expiresAt) + '. App vẫn dùng được; hãy xin HAK cấp lại.'
            : 'Giấy phép HAK sẽ hết hạn ngày ' + fmtDate(st.active.expiresAt) + '. Hãy xin HAK cấp lại.',
          'warning'
        ),
      2000
    );
  }

  /** Cổng giấy phép chạy trước đăng nhập. Không bật thì trả ngay; bật mà chưa hợp lệ thì chặn cho đến khi nạp đúng giấy phép. */
  async function require() {
    if (!required()) return;
    let st = state();
    const seed = root.HAK_INSTALL_MODE;
    if (seed && seed.id !== st.seedId) {
      // Bộ cài vừa chạy: "cài mới" bỏ giấy phép cũ để nạp giấy phép của công ty mới; "cập nhật" giữ giấy phép đang có.
      st = { ...st, required: true, seedId: seed.id, installMode: seed.mode === 'new' ? 'new' : 'update' };
      if (st.installMode === 'new') delete st.active;
      await put(st);
    }
    if (st.active) {
      const r = enforce(st);
      if (r.ok) return warnExpiry(st);
      await screenActivate({ mode: 'update', banner: r.reason });
      return;
    }
    await screenActivate({ mode: st.installMode || 'update' });
  }

  /* ---------------- Cài đặt công ty ---------------- */
  /** Công ty theo giấy phép không được thêm, xóa, đổi tên / MST / địa chỉ / SĐT trong app. Trả danh sách lỗi (rỗng nếu được phép). */
  function guardCompanyEdit({ isNew, company, values }) {
    const st = state();
    if (!st.active) return [];
    if (isNew) return ['Thông tin công ty lấy từ giấy phép HAK: không thêm công ty trong app. Cần công ty khác thì xin giấy phép riêng.'];
    if (company && normTax(company.tax) === st.active.tax && values) Object.assign(values, licensedFields(st.active.company));
    return [];
  }
  const canDeleteCompany = (company) => !(state().active && company && normTax(company.tax) === state().active.tax);

  function renderCard(selector) {
    const box = document.querySelector(selector);
    if (!box) return;
    const st = state();
    if (!st.active) {
      box.innerHTML = '';
      return;
    }
    const a = st.active;
    const exp = a.expiresAt <= Date.now() / 1000;
    box.innerHTML =
      '<div class="card"><div class="card-header">Giấy phép HAK</div><div class="card-body"><p class="mb-1"><strong>' +
      esc(a.name) +
      '</strong></p><p class="mb-2 small muted">MST ' +
      esc(a.tax) +
      ' · cấp ' +
      esc(fmtDate(a.issuedAt)) +
      ' · hạn ' +
      esc(fmtDate(a.expiresAt)) +
      (exp ? ' <span class="text-danger">(đã hết hạn)</span>' : '') +
      '</p><p class="small muted">Thông tin công ty (tên, MST, địa chỉ, SĐT) lấy từ giấy phép. Muốn đổi, xin HAK cấp lại mã và file rồi nạp tại đây.</p>' +
      '<button class="btn btn-outline-primary" type="button" id="liRenew">Nạp giấy phép mới</button></div></div>';
    document.getElementById('liRenew').addEventListener('click', () => {
      screenActivate({ mode: 'renew', onCancel: () => {} }).then((ok) => {
        if (ok) renderCard(selector);
      });
    });
  }

  HAK.License = {
    KEY,
    normTax,
    require,
    companyId,
    state,
    beginRequest,
    openGrant,
    consume,
    recoveryTaxReason,
    applyCompany,
    enforce,
    guardCompanyEdit,
    canDeleteCompany,
    lockedKeys,
    FIELD_MAP,
    licensedFields,
    renderCard,
    storedTaxes,
    mismatchReason,
    required,
  };
  if (typeof module === 'object' && module.exports) module.exports = HAK.License;
})(typeof window !== 'undefined' ? window : globalThis);
