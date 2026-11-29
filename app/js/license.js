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
  const PREV_CONFIG_KEY = 'hak.config.v1.prev'; // bản sao danh sách công ty trước khi "Cài mới" thay theo giấy phép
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
  const FIELD_LABELS = {
    name: 'Tên công ty',
    tax: 'Mã số thuế',
    address: 'Địa chỉ',
    phone: 'Số điện thoại',
    factory: 'Nhà máy',
    maHs: 'Mã HS',
  };
  const changesText = (changes) => changes.map((c) => c.label + ': ' + (c.old || '(trống)') + ' → ' + (c.next || '(trống)')).join('; ');
  /**
   * Ghi thông tin công ty từ giấy phép vào cấu hình. mode 'new': chỉ còn công ty của giấy phép (cấu hình công ty cũ được giữ một bản sao
   * ở khóa hak.config.v1.prev, không xóa). opts.adopt: chỉ số công ty CHƯA có MST được gán MST của giấy phép (sau khi người dùng xác nhận).
   * Trả { changed, changes } — changes là các trường của công ty đã có bị đổi (cũ → mới) để báo cho người dùng và ghi nhật ký.
   */
  function applyCompany(profile, mode, opts) {
    const cfg = HAK.Config;
    const tax = normTax(profile.MST);
    const list = cfg.data.companies;
    let idx = list.findIndex((c) => normTax(c.tax) === tax);
    if (idx < 0 && opts && Number.isInteger(opts.adopt) && list[opts.adopt] && !normTax(list[opts.adopt].tax)) idx = opts.adopt;
    const before = JSON.stringify(list);
    const fields = licensedFields(profile);
    let company;
    const changes = [];
    if (idx >= 0) {
      company = list[idx];
      for (const [k, v] of Object.entries(fields)) {
        if ((company[k] || '') !== v) changes.push({ key: k, label: FIELD_LABELS[k] || k, old: company[k] || '', next: v });
      }
      Object.assign(company, fields);
    } else if (mode === 'new') {
      company = newCompany(profile);
      list.push(company);
    } else {
      throw new Error('Mã số thuế ' + tax + ' không có trong dữ liệu công ty trên máy.');
    }
    if (mode === 'new') {
      if (list.length && before !== JSON.stringify([company])) {
        HAK.Store.set(PREV_CONFIG_KEY, { at: Date.now(), tax, companies: JSON.parse(before) }); // bản sao công ty cũ, không xóa
      }
      cfg.data.companies = [company];
    }
    if (JSON.stringify(cfg.data.companies) === before) return { changed: false, changes: [] };
    if (!cfg.save()) throw new Error('Không lưu được thông tin công ty (có cửa sổ khác vừa thay đổi cấu hình). Hãy tải lại rồi thử lại.');
    try {
      if (HAK.Catalog && HAK.Catalog.syncCompanies) HAK.Catalog.syncCompanies();
    } catch (e) {
      /* bỏ qua */
    }
    return { changed: true, changes };
  }
  /** Báo cho người dùng và ghi nhật ký khi thông tin công ty đã có bị đổi theo giấy phép (cùng MST, tên / địa chỉ / SĐT… thay đổi). */
  function announce(kind, company, changes) {
    if (!changes.length) return '';
    const text = changesText(changes);
    if (HAK.Audit && HAK.Audit.log)
      HAK.Audit.log({ action: kind, entity: 'company', id: company ? company.id : null, actor: 'Giấy phép HAK', after: text });
    root.setTimeout(() => {
      if (HAK.UI && HAK.UI.toast) HAK.UI.toast('Thông tin công ty đã đổi theo giấy phép HAK — ' + text, 'warning');
    }, 2500);
    return text;
  }
  /** Công ty hiện lưu trên máy (dữ liệu cũ), dạng "Tên viết tắt (MST …)". */
  const describeStored = () =>
    companies()
      .map((c) => (c.short || c.name || '?') + ' (MST ' + (normTax(c.tax) || 'chưa có') + ')')
      .join('; ') || 'chưa có';
  /** Cảnh báo khi MST giấy phép khác công ty cũ trong dữ liệu: nêu rõ MST và tên của giấy phép, và các công ty đang lưu trên máy. */
  const mismatchReason = (tax, name) =>
    'CẢNH BÁO: mã số thuế trong giấy phép (' +
    tax +
    (name ? ' — ' + name : '') +
    ') KHÁC công ty cũ trong dữ liệu, không khớp dữ liệu công ty lưu trên máy (' +
    describeStored() +
    '). Nếu đây là máy mới của công ty này, hãy cài lại bằng lựa chọn "Cài mới"; nếu không, nhờ HAK cấp phép lại cho đúng công ty.';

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
    return storedTaxes().includes(tax) ? '' : mismatchReason(tax, company.TenCty);
  }

  /**
   * Trả lý do (chuỗi) nếu ghi danh sách công ty `list` (của bản sao lưu / gói cấu hình) vào máy này làm app bị chặn ở lần mở sau;
   * trả '' nếu được phép. Máy chưa có giấy phép, hoặc danh sách trống thì không chặn.
   */
  function restoreGuard(list, what) {
    const st = state();
    if (!st.active || !Array.isArray(list) || !list.length) return '';
    if (list.some((c) => normTax(c && c.tax) === st.active.tax)) return '';
    const names = list.map((c) => ((c && (c.short || c.name)) || '?') + ' (MST ' + (normTax(c && c.tax) || 'chưa có') + ')').join('; ');
    return (
      (what || 'Dữ liệu') +
      ' này thuộc công ty khác: ' +
      names +
      '. Máy này có giấy phép của ' +
      st.active.name +
      ' (MST ' +
      st.active.tax +
      '), nên không ghi đè cấu hình công ty — nếu làm vậy app sẽ bị chặn ở lần mở sau. Dùng bản của đúng công ty, hoặc cài lại bằng "Cài mới" với giấy phép của công ty kia.'
    );
  }

  /* ---------------- Kiểm tra khi mở app ---------------- */
  function enforce(st) {
    const tax = st.active.tax;
    if (!storedTaxes().includes(tax)) return { ok: false, reason: mismatchReason(tax, st.active.name) };
    try {
      const r = applyCompany(st.active.company, 'update'); // thông tin công ty luôn theo giấy phép, sửa tay trong app sẽ được đưa về lại
      announce(
        'LICENSE_COMPANY_RESTORED',
        companies().find((c) => normTax(c.tax) === tax),
        r.changes
      );
    } catch (e) {
      return { ok: false, reason: e.message, conflict: !!(HAK.Config && HAK.Config.conflict) };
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
  /** Sao chép nội dung ô văn bản; không có quyền clipboard thì chọn sẵn để bấm Ctrl+C. */
  async function copyText(box, msg) {
    try {
      await root.navigator.clipboard.writeText(box.value);
      msg.textContent = 'Đã sao chép.';
    } catch (e) {
      box.focus();
      box.select();
      msg.textContent = 'Bấm Ctrl+C để sao chép.';
    }
  }
  function show(html) {
    if (!gate) {
      gate = document.createElement('div');
      gate.id = 'licGate';
      gate.className = 'auth-gate';
      document.body.appendChild(gate);
    }
    document.body.classList.add('auth-locked');
    gate.innerHTML =
      '<div class="auth-card card" role="dialog" aria-modal="true" aria-label="Giấy phép HAK"><div class="card-body p-4">' +
      '<div class="d-flex align-items-center gap-3 mb-3"><div class="sb-logo">HAK</div><div><div class="fw-bold">GIẤY PHÉP HAK</div><div class="small muted">Quản lý xuất hàng · thông tin công ty lấy từ giấy phép</div></div></div>' +
      html +
      '</div></div>';
  }
  function hide() {
    if (gate) gate.remove();
    gate = null;
    document.body.classList.remove('auth-locked');
  }
  /** Máy đã có dữ liệu cũ: cấu hình công ty đã lưu hoặc đã có hồ sơ trong Lưu trữ. */
  async function hasOldData() {
    if (HAK.Store.get('hak.config.v1', null) !== null) return true;
    try {
      return !!(HAK.Archive && HAK.Archive.list && (await HAK.Archive.list()).length);
    } catch (e) {
      return false;
    }
  }
  const replaceWarning = (tax, name) =>
    'CẢNH BÁO: mã số thuế trong giấy phép (' +
    tax +
    (name ? ' — ' + name : '') +
    ') KHÁC công ty cũ trong dữ liệu trên máy: ' +
    describeStored() +
    '. Dữ liệu hiện tại thuộc công ty cũ; cài mới cho công ty trong giấy phép sẽ tách dữ liệu cũ (không xóa: hồ sơ cũ vẫn còn nhưng không hiện, cấu hình công ty cũ được giữ một bản sao). Tiếp tục?';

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
            '<textarea class="form-control mono mb-1" id="liReq" rows="4" readonly aria-label="Mã yêu cầu HAK4">' +
            esc(request) +
            '</textarea>' +
            '<div class="mb-2"><button class="btn btn-sm btn-outline-secondary" id="liCopy" type="button">📋 Sao chép mã yêu cầu</button> <span class="small muted" id="liCopyMsg" role="status"></span></div>' +
            '<form id="liForm">' +
            '<div class="mb-2"><label class="form-label" for="liCode">Mã cấp phép của HAK (HAKA4…)</label><input class="form-control" id="liCode" autocomplete="off"></div>' +
            '<div class="mb-2"><label class="form-label" for="liSetup">File .haksetup do HAK cấp</label><input class="form-control" id="liSetup" type="file" accept=".haksetup,.json,application/json"></div>' +
            '<div class="form-check mb-2" id="liConfirmBox" hidden><input class="form-check-input" type="checkbox" id="liConfirm"><label class="form-check-label small" for="liConfirm" id="liConfirmText"></label></div>' +
            '<div class="text-danger small mb-2" id="liErr" role="status"></div>' +
            '<button class="btn btn-primary w-100" type="submit">Kích hoạt</button></form>' +
            (opts.onCancel ? '<button class="btn btn-link w-100" id="liCancel" type="button">Hủy</button>' : '')
        );
        const err = (t) => {
          document.getElementById('liErr').textContent = t || '';
        };
        document
          .getElementById('liCopy')
          .addEventListener('click', () => copyText(document.getElementById('liReq'), document.getElementById('liCopyMsg')));
        document.getElementById('liCode').focus();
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
            let adopt = null;
            const confirm = (text) => {
              document.getElementById('liConfirmBox').hidden = false;
              document.getElementById('liConfirmText').textContent = text + ' Tôi đã đọc và đồng ý.';
              if (!document.getElementById('liConfirm').checked) throw new Error(text + ' Tích xác nhận bên dưới để tiếp tục.');
            };
            if (mode === 'update' && !storedTaxes().includes(tax)) {
              // Dữ liệu cũ chưa có mã số thuế nào: không tự nhận âm thầm; chỉ nhận cho đúng một công ty (duy nhất, hoặc trùng tên) và phải xác nhận.
              const noTax = companies()
                .map((c, i) => ({ c, i }))
                .filter((x) => !normTax(x.c.tax));
              if (!storedTaxes().length && noTax.length) {
                const want = r.grant.company.TenCty.trim().toLowerCase();
                const named = noTax.filter((x) =>
                  [x.c.name, x.c.short, x.c.cua].some(
                    (n) =>
                      String(n || '')
                        .trim()
                        .toLowerCase() === want
                  )
                );
                const pick = noTax.length === 1 ? noTax[0] : named.length === 1 ? named[0] : null;
                if (!pick)
                  throw new Error(
                    'Dữ liệu cũ chưa có mã số thuế (' +
                      describeStored() +
                      '), không biết công ty nào ứng với giấy phép (' +
                      tax +
                      ' — ' +
                      r.grant.company.TenCty +
                      '). Hãy nhập mã số thuế cho công ty trong Cài đặt rồi nạp lại, hoặc cài lại bằng "Cài mới".'
                  );
                confirm(
                  'Dữ liệu cũ chưa có mã số thuế: công ty "' +
                    (pick.c.short || pick.c.name) +
                    '" sẽ được gán mã số thuế ' +
                    tax +
                    ' và thông tin theo giấy phép "' +
                    r.grant.company.TenCty +
                    '". Hãy chắc đây đúng là công ty của máy này.'
                );
                adopt = pick.i;
              } else throw new Error(mismatchReason(tax, r.grant.company.TenCty));
            }
            if (mode === 'renew' && (!st.active || st.active.tax !== tax))
              throw new Error(
                'Mã số thuế trong giấy phép mới (' +
                  tax +
                  ') khác công ty đang dùng (' +
                  (st.active ? st.active.tax : '—') +
                  '). Muốn đổi công ty hãy cài lại bằng "Cài mới".'
              );
            if (mode === 'new' && !storedTaxes().includes(tax) && (await hasOldData()))
              confirm(replaceWarning(tax, r.grant.company.TenCty));
            const oldCompanies = describeStored();
            const applied = applyCompany(r.grant.company, mode === 'new' ? 'new' : 'update', { adopt });
            const applyKind = mode === 'new' ? 'LICENSE_COMPANY_REPLACED' : 'LICENSE_COMPANY_UPDATED';
            const company = companies().find((c) => normTax(c.tax) === tax);
            const noticeText =
              mode === 'new' && !oldCompanies.includes(tax)
                ? announce(applyKind, company, [
                    { label: 'Công ty', old: oldCompanies, next: r.grant.company.TenCty + ' (MST ' + tax + ')' },
                  ])
                : announce(applyKind, company, applied.changes);
            await consume({
              required: true,
              ...(noticeText ? { lastChange: { at: Date.now(), text: noticeText } } : {}),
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
      if (r.conflict) {
        // Hai cửa sổ cùng sửa cấu hình: không phải lỗi giấy phép, chỉ cần tải lại.
        show(
          '<h5 class="mb-2">Cần tải lại</h5><p role="alert">Cấu hình công ty vừa được thay đổi ở cửa sổ HAK khác. Đóng các cửa sổ HAK khác rồi tải lại trang. Giấy phép và dữ liệu không bị ảnh hưởng.</p><button class="btn btn-primary w-100" id="liReload" type="button">Tải lại</button>'
        );
        document.getElementById('liReload').addEventListener('click', () => root.location.reload());
        return new Promise(() => {});
      }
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
      '</p><p class="small muted">Thông tin công ty (tên, MST, địa chỉ, SĐT, nhà máy, Mã HS) lấy từ giấy phép. Muốn đổi, xin HAK cấp lại mã và file rồi nạp tại đây.</p>' +
      (st.lastChange
        ? '<div class="alert alert-info small" role="status"><b>Lần cập nhật theo giấy phép gần nhất (' +
          esc(new Date(st.lastChange.at).toLocaleString('vi-VN')) +
          '):</b> ' +
          esc(st.lastChange.text) +
          '</div>'
        : '') +
      '<button class="btn btn-outline-primary" type="button" id="liRenew">Nạp giấy phép mới</button></div></div>';
    document.getElementById('liRenew').addEventListener('click', () => {
      screenActivate({ mode: 'renew', onCancel: () => {} }).then((ok) => {
        if (ok) renderCard(selector);
      });
    });
  }

  HAK.License = {
    KEY,
    copyText,
    restoreGuard,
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
