/*
 * license.js — Giấy phép HAK gắn với công ty của máy này.
 *
 * - Một giấy phép = một công ty (một mã số thuế). Thông tin công ty (tên, MST, địa chỉ, SĐT) lấy từ file .haksetup do công cụ
 *   "Quản trị giấy phép HAK" cấp; đổi thông tin phải xin cấp lại mã HAKA4 và file .haksetup.
 * - Bộ cài ghi chế độ vào js/install-mode.js: "new" (cài mới: công ty trong app = công ty trong giấy phép) hoặc
 *   "update" (cập nhật: đối chiếu MST giấy phép với dữ liệu công ty lưu trên máy).
 * - Mỗi lần mở app: MST giấy phép phải có trong dữ liệu công ty trên máy, nếu lệch thì chặn mở app, nêu rõ lý do, đề nghị cấp phép lại.
 * - Giấy phép hết hạn: cảnh báo trước hạn; sau hạn chặn GHI nghiệp vụ của công ty đó (license-gate.js), vẫn xem / xuất / sao lưu / gia hạn.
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
  /**
   * Trạng thái giấy phép: { machine, pending, required, seedId, installMode, licenses: { [MST]: {tax, name, company, issuedAt, expiresAt, at, lastChange} } }.
   * Dạng cũ (một giấy phép ở `active`, `lastChange` chung) được di trú sang `licenses` mỗi lần đọc và được ghi lại khi lưu lần kế tiếp.
   */
  const state = () => {
    const s = (HAK.Store && HAK.Store.get(KEY, null)) || {};
    if (!s.active) return s;
    const { active, lastChange, ...rest } = s;
    const licenses = { ...(rest.licenses || {}) };
    if (!licenses[active.tax]) licenses[active.tax] = lastChange ? { ...active, lastChange } : active;
    return { ...rest, licenses };
  };
  const licenseList = () => Object.values(state().licenses || {});
  const getLicense = (tax) => (state().licenses || {})[normTax(tax)] || null;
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
  /** Mã HS của công ty: chuỗi ĐÚNG 10 chữ số (giữ số 0 đầu; không nhận kiểu số). Trả { value } hoặc { error }. Bỏ khoảng trắng và dấu chấm. */
  const MAHS_RE = /^\d{10}$/;
  function checkMaHs(raw) {
    if (raw === undefined || raw === null || raw === '') return { value: '' };
    if (typeof raw !== 'string') return { error: 'Mã HS phải là chuỗi 10 chữ số (không phải kiểu số, để không mất số 0 đầu).' };
    const v = raw.replace(/[\s.]/g, '');
    return MAHS_RE.test(v) ? { value: v } : { error: 'Mã HS phải gồm đúng 10 chữ số (ví dụ 4401220090).' };
  }
  const licensedFields = (p) => {
    const out = {};
    for (const [from, to] of FIELD_MAP) {
      const raw = String(p[from] == null ? '' : p[from]).trim();
      let v = to === 'tax' ? normTax(raw) : raw;
      // Mã HS sai định dạng (giấy phép cũ đã lưu): không sao chép vào công ty và không khóa; giấy phép mới sai định dạng bị từ chối khi nạp.
      if (to === 'maHs') v = typeof p[from] === 'string' ? checkMaHs(p[from]).value || '' : '';
      if (v) out[to] = v;
    }
    return out;
  };
  /** Giấy phép MỚI của ứng dụng Xuất hàng bắt buộc có Mã HS đúng 10 chữ số (chuẩn V3.3 mục 07). Trả thông báo lỗi hoặc ''. */
  function grantCompanyProblem(company) {
    const c = checkMaHs(company && company.MaHS);
    if (c.error) return 'Giấy phép không hợp lệ: ' + c.error + ' Nhờ HAK cấp lại bằng công cụ cấp phép bản mới.';
    if (!c.value) return 'Giấy phép thiếu Mã HS (bắt buộc, đúng 10 chữ số). Nhờ HAK cấp lại bằng công cụ cấp phép bản mới.';
    return '';
  }
  /** Danh sách trường của công ty (theo MST) đang bị khóa theo giấy phép của công ty đó ([] nếu công ty chưa có giấy phép). */
  const lockedKeys = (tax) => {
    const l = tax ? getLicense(tax) : null;
    return l ? Object.keys(licensedFields(l.company)) : [];
  };
  /** Xem trước (không ghi) các trường công ty sẽ đổi nếu nạp giấy phép này vào công ty đã có: [{ key, label, old, next }]. */
  function previewCompanyChanges(profile, adopt) {
    const tax = normTax(profile && profile.MST);
    const list = companies();
    let idx = list.findIndex((c) => normTax(c.tax) === tax);
    if (idx < 0 && Number.isInteger(adopt) && list[adopt] && !normTax(list[adopt].tax)) idx = adopt;
    if (idx < 0) return [];
    const out = [];
    for (const [k, v] of Object.entries(licensedFields(profile))) {
      const old = list[idx][k] || '';
      if (old !== v) out.push({ key: k, label: FIELD_LABELS[k] || k, old, next: v });
    }
    return out;
  }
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
    // mode: 'new' (thay cả danh sách công ty), 'add' (thêm công ty mới, giữ các công ty khác), 'update' (chỉ cập nhật công ty đã có)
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
    } else if (mode === 'new' || mode === 'add') {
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
  /**
   * Yêu cầu HAK4 đang chờ còn dùng lại được: có đủ khóa riêng, khớp mã máy của máy này, khóa công khai trong yêu cầu khớp khóa riêng đã giữ,
   * còn trong hạn chờ (PENDING_MS) và chưa bị tiêu thụ (consume xóa `pending`). Trả mã yêu cầu hoặc null. Mở lại hộp thoại không được tự tạo yêu cầu mới.
   */
  function reusablePending(st, now) {
    const p = st && st.pending;
    if (!p || typeof p.wire !== 'string' || !p.x || !p.d || !st.machine || !Number.isFinite(p.at)) return null;
    try {
      const r = A().parseRequest(p.wire);
      if (r.product !== A().PRODUCT || r.machine !== st.machine || r.key !== p.x) return null;
    } catch (e) {
      return null;
    }
    const age = now - p.at;
    return age >= 0 && age <= A().PENDING_MS ? p.wire : null;
  }
  /** Lấy yêu cầu HAK4 đang chờ nếu còn hợp lệ; nếu không có / hết hạn / sai máy thì tạo yêu cầu mới (thay yêu cầu cũ) và giữ khóa riêng để giải mã thông tin công ty. */
  async function beginRequest() {
    const L = A();
    const st = state();
    const keep = reusablePending(st, Date.now());
    if (keep) return keep;
    const machine = st.machine || L.newMachine();
    const kp = await L.newKeyPair();
    const wire = L.createRequest(machine, kp.x);
    await put({ ...st, machine, pending: { wire, at: Date.now(), x: kp.x, d: kp.d } });
    return wire;
  }
  /** Mã máy dùng chung cho HAK4 và HAKR1 (cùng binding máy). Tạo và lưu nếu chưa có. */
  async function ensureMachine() {
    const st = state();
    if (st.machine) return st.machine;
    const machine = A().newMachine();
    await put({ ...st, machine });
    return machine;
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
  async function consume(extra, opts) {
    const st = { ...state(), ...(extra || {}) };
    delete st.pending;
    if (opts && opts.commit) delete st.journal; // commit giao dịch: ghi giấy phép mới và xóa journal trong CÙNG một lần ghi
    await put(st);
  }
  /** Đối chiếu khi khôi phục mật khẩu: MST giấy phép phải thuộc một trong các công ty đã kích hoạt (hoặc có trong dữ liệu máy nếu chưa kích hoạt). */
  function recoveryTaxReason(company) {
    const tax = normTax(company.MST);
    const lic = licenseList();
    if (lic.length)
      return lic.some((l) => l.tax === tax)
        ? ''
        : 'Mã số thuế trong giấy phép (' +
            tax +
            ') không thuộc các công ty đã kích hoạt trên máy (' +
            lic.map((l) => l.tax).join(', ') +
            '). Nhờ HAK cấp phép lại cho đúng công ty.';
    return storedTaxes().includes(tax) ? '' : mismatchReason(tax, company.TenCty);
  }

  /**
   * Trả lý do (chuỗi) nếu ghi danh sách công ty `list` (của bản sao lưu / gói cấu hình) vào máy này làm app bị chặn ở lần mở sau;
   * trả '' nếu được phép. Máy chưa có giấy phép, hoặc danh sách trống thì không chặn.
   */
  function restoreGuard(list, what) {
    const lic = licenseList();
    if (!lic.length || !Array.isArray(list) || !list.length) return '';
    const missing = lic.filter((l) => !list.some((c) => normTax(c && c.tax) === l.tax));
    if (!missing.length) return '';
    const names = list.map((c) => ((c && (c.short || c.name)) || '?') + ' (MST ' + (normTax(c && c.tax) || 'chưa có') + ')').join('; ');
    return (
      (what || 'Dữ liệu') +
      ' này thiếu công ty đã có giấy phép trên máy: ' +
      missing.map((l) => l.name + ' (MST ' + l.tax + ')').join('; ') +
      ' — dữ liệu nhận vào gồm: ' +
      names +
      '. Nếu ghi đè cấu hình công ty, công ty thiếu sẽ bị chặn ở lần mở sau. Dùng bản có đủ các công ty đã cấp phép, hoặc cài lại bằng "Cài mới" với giấy phép của công ty kia.'
    );
  }

  /* ---------------- Kiểm tra khi mở app ---------------- */
  /** Kiểm từng giấy phép: công ty có MST trong dữ liệu thì được dùng (và thông tin đưa về theo giấy phép); lệch thì chỉ công ty đó bị chặn. */
  function enforce(st) {
    const bad = [];
    let good = 0;
    for (const l of Object.values(st.licenses || {})) {
      if (!storedTaxes().includes(l.tax)) {
        bad.push({ tax: l.tax, name: l.name, reason: mismatchReason(l.tax, l.name) });
        continue;
      }
      try {
        const r = applyCompany(l.company, 'update'); // thông tin công ty luôn theo giấy phép, sửa tay trong app sẽ được đưa về lại
        announce(
          'LICENSE_COMPANY_RESTORED',
          companies().find((c) => normTax(c.tax) === l.tax),
          r.changes
        );
        good++;
      } catch (e) {
        return { ok: false, bad, reason: e.message, conflict: !!(HAK.Config && HAK.Config.conflict) };
      }
    }
    return { ok: good > 0, bad, reason: bad.map((b) => b.reason).join(' ') };
  }
  const required = () => !!(root.HAK_INSTALL_MODE || state().required || licenseList().length);
  /** Id các công ty có giấy phép (và có trong dữ liệu máy). Rỗng nếu máy chưa có giấy phép. */
  const companyIds = () => {
    const taxes = licenseList().map((l) => l.tax);
    return companies()
      .filter((c) => taxes.includes(normTax(c.tax)))
      .map((c) => c.id);
  };
  /** Tương thích: id công ty đầu tiên có giấy phép. */
  const companyId = () => companyIds()[0] || null;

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

  /** Màn hình nạp giấy phép. opts: { mode: 'new'|'update'|'renew'|'add', tax (renew: MST công ty cần nạp lại), banner, onCancel }. Trả Promise, xong khi kích hoạt thành công. */
  /* ---------------- Giao dịch nạp / gia hạn giấy phép có journal (TC-07/14/46/58-60, chuẩn V3.3 mục 18.2) ----------------
   * journal nằm TRONG trạng thái giấy phép của máy (cùng một khóa với danh sách giấy phép) nên ghi / xóa journal và commit giấy phép là
   * MỘT lần ghi: còn journal = chưa commit. Trước khi sửa cấu hình công ty, ghi journal bền kèm ảnh chụp danh sách công ty (và bản sao công
   * ty cũ). Lỗi hoặc crash trước commit → khôi phục ảnh chụp, giữ giấy phép cũ và yêu cầu đang chờ. Khôi phục idempotent; journal hỏng /
   * quá lớn → từ chối mở (RECOVERY_REQUIRED), không đoán, giữ nguyên bằng chứng. Không rollback mốc đồng hồ (nằm ngoài journal). */
  const JOURNAL_MAX = 1000000;
  let txBusy = false;
  const journalBad = (j) =>
    !j ||
    typeof j !== 'object' ||
    j.v !== 1 ||
    typeof j.id !== 'string' ||
    typeof j.prevCompanies !== 'string' ||
    j.prevCompanies.length > JOURNAL_MAX ||
    (j.prevPrevConfig !== null && (typeof j.prevPrevConfig !== 'string' || j.prevPrevConfig.length > JOURNAL_MAX));
  async function journalBegin(mode, tax) {
    const st = state();
    if (st.journal) {
      const e = new Error('Có giao dịch giấy phép chưa hoàn tất. Mở lại app để phục hồi trước khi thử lại.');
      e.code = 'RECOVERY_REQUIRED';
      throw e;
    }
    const prevCompanies = JSON.stringify(companies());
    if (prevCompanies.length > JOURNAL_MAX) throw new Error('Danh sách công ty quá lớn để lập giao dịch an toàn.');
    const prev = HAK.Store.get(PREV_CONFIG_KEY, null);
    const j = {
      v: 1,
      id: 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      op: 'LICENSE_' + String(mode).toUpperCase(),
      tax,
      phase: 'PREPARED',
      at: Date.now(),
      prevCompanies,
      prevPrevConfig: prev ? JSON.stringify(prev) : null,
    };
    await put({ ...st, journal: j }); // bền trước mọi thay đổi; không ghi được thì không thực hiện
    return j.id;
  }
  /** Khôi phục ảnh chụp công ty trong journal rồi xóa journal. Trả { ok, rolled, reason? }. Idempotent. */
  async function journalRollback() {
    const st = state();
    const j = st.journal;
    if (!j) return { ok: true, rolled: false };
    let prev;
    try {
      if (journalBad(j)) throw new Error('journal');
      prev = JSON.parse(j.prevCompanies);
      if (!Array.isArray(prev) || !prev.every((c) => c && typeof c === 'object')) throw new Error('journal');
    } catch (e) {
      return {
        ok: false,
        rolled: false,
        code: 'RECOVERY_REQUIRED',
        reason:
          'Giao dịch giấy phép dở dang nhưng nhật ký giao dịch không đọc được. App giữ nguyên dữ liệu; cần khôi phục thủ công từ bản sao lưu.',
      };
    }
    const cfg = HAK.Config;
    cfg.data.companies = prev;
    if (!cfg.save())
      return {
        ok: false,
        rolled: false,
        code: 'DATA_LOCKED',
        reason: 'Không khôi phục được danh sách công ty (cấu hình đang được cửa sổ khác thay đổi). Tải lại rồi thử lại.',
      };
    HAK.Store.set(PREV_CONFIG_KEY, j.prevPrevConfig ? JSON.parse(j.prevPrevConfig) : null);
    try {
      if (HAK.Catalog && HAK.Catalog.syncCompanies) HAK.Catalog.syncCompanies();
    } catch (e) {
      /* bỏ qua */
    }
    const rest = { ...state() };
    delete rest.journal;
    await put(rest);
    if (HAK.Audit && HAK.Audit.log)
      HAK.Audit.log({
        action: 'LICENSE_TX_ROLLED_BACK',
        entity: 'license',
        id: j.tax || null,
        actor: 'Giấy phép HAK',
        after: j.op + ' ' + j.id,
      }).catch(() => {});
    return { ok: true, rolled: true };
  }
  /** Thực hiện nạp giấy phép đã xác minh: journal → đổi cấu hình công ty → commit (ghi giấy phép + xóa journal). Lỗi → khôi phục. */
  async function commitGrant({ mode, grant, adopt, have, tax }) {
    if (txBusy) {
      const e = new Error('Đang xử lý một giao dịch giấy phép khác.');
      e.code = 'TASK_BUSY';
      throw e;
    }
    const problem = grantCompanyProblem(grant.company); // kiểm trước khi mở journal / đụng dữ liệu
    if (problem) {
      const e = new Error(problem);
      e.code = 'LOCKED_FIELD_WRITE';
      throw e;
    }
    txBusy = true;
    try {
      await journalBegin(mode, tax);
      try {
        // Nhật ký / thông báo chỉ phát SAU commit: giao dịch bị hoàn tác thì không có dòng "đã đổi theo giấy phép" sai sự thật.
        const pending = [];
        const note = (kind, comp, changes) => {
          pending.push([kind, comp, changes]);
          return changes.length ? changesText(changes) : '';
        };
        const oldCompanies = describeStored();
        const applied = applyCompany(grant.company, mode === 'new' || mode === 'add' ? mode : 'update', { adopt });
        const applyKind =
          mode === 'new' ? 'LICENSE_COMPANY_REPLACED' : mode === 'add' ? 'LICENSE_COMPANY_ADDED' : 'LICENSE_COMPANY_UPDATED';
        const company = companies().find((c) => normTax(c.tax) === tax);
        const noticeText =
          mode === 'add'
            ? note(applyKind, company, [
                { label: 'Giấy phép công ty', old: '', next: grant.company.TenCty + ' (MST ' + tax + ')' },
                ...applied.changes,
              ])
            : mode === 'new' && !oldCompanies.includes(tax)
              ? note(applyKind, company, [{ label: 'Công ty', old: oldCompanies, next: grant.company.TenCty + ' (MST ' + tax + ')' }])
              : note(applyKind, company, applied.changes);
        const prevChange = (have[tax] || {}).lastChange;
        await consume(
          {
            required: true,
            licenses: {
              ...(mode === 'new' ? {} : have),
              [tax]: {
                tax,
                name: grant.company.TenCty,
                company: grant.company,
                issuedAt: grant.issuedAt,
                expiresAt: grant.expiresAt,
                at: Date.now(),
                ...(noticeText ? { lastChange: { at: Date.now(), text: noticeText } } : prevChange ? { lastChange: prevChange } : {}),
              },
            },
          },
          { commit: true }
        );
        pending.forEach((x) => {
          try {
            announce(...x);
          } catch (e) {
            /* đã commit: lỗi thông báo / nhật ký không được làm hỏng giao dịch */
          }
        });
      } catch (x) {
        const rb = await journalRollback();
        if (!rb.ok) throw new Error(x.message + ' ' + rb.reason);
        throw x;
      }
    } finally {
      txBusy = false;
    }
    warnExpiry();
  }
  /** Khởi động: phục hồi giao dịch dang dở (chưa commit → quay về ảnh chụp). { ok, rolled, reason? } */
  const recoverJournal = () => journalRollback();

  /** Ô xác thực lại (B4): thêm giấy phép công ty cần mật khẩu Quản trị bản cài (nếu có) hoặc mật khẩu tài khoản; nạp lại cần mật khẩu tài khoản. */
  const stepPerm = (mode) => (mode === 'add' ? 'company.add' : mode === 'renew' ? 'license.update' : null);
  function stepField(mode) {
    const perm = stepPerm(mode),
      info = perm && HAK.Auth && HAK.Auth.stepUpInfo ? HAK.Auth.stepUpInfo(perm) : { kind: null };
    return info.kind
      ? '<div class="mb-2"><label class="form-label" for="liStep">' +
          esc(info.label) +
          '</label><input class="form-control" id="liStep" type="password" autocomplete="off"></div>'
      : '';
  }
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
              ? 'Nạp giấy phép mới cho đúng công ty này (cùng mã số thuế' + (opts.tax ? ' ' + opts.tax : '') + ') để cập nhật thông tin.'
              : mode === 'add'
                ? 'Thêm giấy phép cho một công ty khác trên máy này: các công ty đã có giấy phép được giữ nguyên.'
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
            stepField(mode) +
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
            const perm = stepPerm(mode);
            if (perm && HAK.Auth && HAK.Auth.stepUp) {
              const stepEl = document.getElementById('liStep');
              await HAK.Auth.stepUp(perm, stepEl ? stepEl.value : '');
            }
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
            const have = st.licenses || {};
            if (mode === 'renew' && (!have[tax] || (opts.tax && opts.tax !== tax)))
              throw new Error(
                'Mã số thuế trong giấy phép mới (' +
                  tax +
                  ') khác công ty cần nạp lại (' +
                  (opts.tax || Object.keys(have).join(', ') || '—') +
                  '). Công ty khác thì dùng "Thêm giấy phép công ty"; đổi hẳn công ty thì cài lại bằng "Cài mới".'
              );
            if (mode === 'add') {
              if (have[tax])
                throw new Error(
                  'Công ty MST ' + tax + ' đã có giấy phép trên máy. Muốn cập nhật hãy dùng "Nạp giấy phép mới" của công ty đó.'
                );
              if (!storedTaxes().includes(tax))
                confirm(
                  'Công ty "' +
                    r.grant.company.TenCty +
                    '" (MST ' +
                    tax +
                    ') chưa có trong dữ liệu máy: sẽ thêm công ty mới theo giấy phép, các công ty khác giữ nguyên.'
                );
            }
            if (mode === 'new' && !storedTaxes().includes(tax) && (await hasOldData()))
              confirm(replaceWarning(tax, r.grant.company.TenCty));
            if (mode === 'renew') {
              // Hiển thị chênh lệch các trường bị khóa trước khi ghi (chuẩn V3.3 mục 07): phải tích xác nhận mới tiếp tục.
              const diff = previewCompanyChanges(r.grant.company, adopt);
              if (diff.length) confirm('Nạp giấy phép này sẽ đổi thông tin công ty — ' + changesText(diff) + '.');
            }
            await commitGrant({ mode, grant: r.grant, adopt, have, tax });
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

  /**
   * Mốc đồng hồ đã xác minh (LC-36, TC-05/71): lưu trong trạng thái giấy phép của MÁY (không vào sao lưu, khôi phục không hạ được) giá trị
   * thời gian lớn nhất từng thấy. Đồng hồ lùi quá 5 phút so với mốc thì coi là bất thường: hạn giấy phép tính theo mốc (không tính theo
   * đồng hồ lùi để kéo dài hạn) và báo cho người dùng. Chỉ ghi khi mốc tăng ≥ 1 giờ để tránh ghi liên tục. Không chống được người có toàn
   * quyền hệ điều hành sửa cả trạng thái trên máy offline. Trả { now (giây), mark, anomaly }.
   */
  const CLOCK_TOLERANCE = 300,
    CLOCK_STEP = 3600;
  function clockCheck(wallMs) {
    const wall = Math.floor((wallMs == null ? Date.now() : wallMs) / 1000);
    const st = state();
    const mark = Number.isFinite(st.clockMark) && st.clockMark > 0 ? st.clockMark : 0;
    const anomaly = mark > 0 && wall < mark - CLOCK_TOLERANCE;
    const now = Math.max(wall, mark);
    if (now >= mark + CLOCK_STEP || (!mark && wall > 0)) {
      try {
        if (HAK.Store && HAK.Store.set(KEY, { ...st, clockMark: now }) !== false && HAK.Store.flush) HAK.Store.flush();
      } catch (e) {
        /* Không ghi được mốc: giữ hành vi cũ, không chặn app. */
      }
    }
    return { now, mark, anomaly };
  }
  const EXPIRY_MILESTONES = [1, 3, 7, 15, 30];
  const expirySeen = new Map();
  let expiryTimer;
  function expiryNotice(expiresAt, now) {
    if (!Number.isFinite(expiresAt) || !Number.isFinite(now)) return null;
    const days = Math.max(0, Math.ceil((expiresAt - now) / 86400));
    const milestone = days === 0 ? 0 : EXPIRY_MILESTONES.find((d) => days <= d);
    return milestone === undefined ? null : { days, milestone };
  }
  function warnExpiry(wallMs) {
    if (!HAK.UI?.toast || !HAK.Auth?.company) return;
    const id = HAK.Auth.company();
    const allowed = HAK.Auth.allowedCompanies?.() || [];
    const selected = companies().filter((c) => (id === '*' ? allowed.includes(c.id) : c.id === id));
    if (!selected.length) return;
    const { now } = clockCheck(wallMs);
    for (const company of selected) {
      const l = getLicense(company.tax);
      const notice = l && expiryNotice(l.expiresAt, now);
      if (!notice) continue;
      const key = JSON.stringify([l.expiresAt, l.issuedAt, notice.milestone]);
      const storeKey = 'hak.expiry.notice.' + l.tax;
      let seen = expirySeen.get(l.tax);
      try {
        seen = root.sessionStorage?.getItem(storeKey) || seen;
      } catch (e) {
        /* Dùng bộ nhớ phiên khi trình duyệt chặn sessionStorage. */
      }
      if (seen === key) continue;
      expirySeen.set(l.tax, key);
      try {
        root.sessionStorage?.setItem(storeKey, key);
      } catch (e) {
        /* Đã ghi nhận trong bộ nhớ phiên. */
      }
      const who = 'Giấy phép HAK của ' + l.name + ' (MST ' + l.tax + ')';
      HAK.UI.toast(
        notice.days === 0
          ? who + ' đã hết hạn từ ' + fmtDate(l.expiresAt) + '. Chỉ xem, in, xuất báo cáo và sao lưu theo quyền.'
          : who + ' còn ' + notice.days + ' ngày, hết hạn ngày ' + fmtDate(l.expiresAt) + '. Hãy liên hệ HAK để gia hạn.',
        'warning'
      );
    }
  }
  function watchExpiry() {
    warnExpiry();
    if (expiryTimer || typeof document === 'undefined') return;
    expiryTimer = root.setInterval(() => warnExpiry(), 60000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) warnExpiry();
    });
  }
  function warnClock() {
    const clk = clockCheck();
    if (!clk.anomaly || !HAK.UI?.toast) return;
    root.setTimeout(
      () =>
        HAK.UI.toast(
          'Đồng hồ máy đang lùi so với lần dùng trước (' +
            fmtDate(clk.mark) +
            '). Hạn giấy phép được tính theo mốc thời gian đã ghi nhận; hãy chỉnh lại đồng hồ.',
          'warning'
        ),
      1500
    );
  }
  /** Công ty có giấy phép lệch MST bị chặn (không có trong phạm vi làm việc); các công ty còn lại vẫn dùng được. */
  function warnBlocked(bad) {
    if (!bad.length || !HAK.UI || !HAK.UI.toast) return;
    root.setTimeout(
      () =>
        HAK.UI.toast(
          'Công ty bị chặn do giấy phép không khớp dữ liệu máy: ' +
            bad.map((b) => b.name + ' (MST ' + b.tax + ')').join('; ') +
            '. Nhờ HAK cấp phép lại hoặc cài lại cho đúng công ty.',
          'error'
        ),
      2200
    );
  }

  /** Cổng giấy phép chạy trước đăng nhập. Không bật thì trả ngay; bật mà chưa hợp lệ thì chặn cho đến khi nạp đúng giấy phép. */
  async function require() {
    // Phục hồi giao dịch giấy phép dở dang (crash / đóng app giữa chừng) TRƯỚC mọi kiểm tra; không phục hồi được thì chặn, giữ bằng chứng.
    if (state().journal && HAK.Config && HAK.Config.data) {
      const rec = await recoverJournal();
      if (!rec.ok) {
        show('<h5 class="mb-2">Cần khôi phục dữ liệu</h5><p role="alert">' + esc(rec.reason) + '</p>');
        return new Promise(() => {});
      }
    }
    if (!required()) return;
    let st = state();
    const seed = root.HAK_INSTALL_MODE;
    if (seed && seed.id !== st.seedId) {
      // Bộ cài vừa chạy: "cài mới" bỏ giấy phép cũ để nạp giấy phép của công ty mới; "cập nhật" giữ giấy phép đang có.
      st = { ...st, required: true, seedId: seed.id, installMode: seed.mode === 'new' ? 'new' : 'update' };
      if (st.installMode === 'new') delete st.licenses;
      await put(st);
    }
    if (Object.keys(st.licenses || {}).length) {
      const r = enforce(st);
      if (r.ok) {
        warnBlocked(r.bad);
        return warnClock();
      }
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
    if (!licenseList().length) return [];
    if (isNew)
      return [
        'Thông tin công ty lấy từ giấy phép HAK: không thêm công ty trong app. Cần công ty khác thì dùng "Thêm giấy phép công ty" ở tab Tài khoản.',
      ];
    const l = company ? getLicense(company.tax) : null;
    if (l && values) Object.assign(values, licensedFields(l.company));
    return [];
  }
  const canDeleteCompany = (company) => !(company && getLicense(company.tax));

  function renderCard(selector) {
    const box = document.querySelector(selector);
    if (!box) return;
    const lic = licenseList();
    if (!lic.length) {
      box.innerHTML = '';
      return;
    }
    const stored = storedTaxes();
    const rows = lic
      .map((a) => {
        const exp = a.expiresAt <= Date.now() / 1000;
        return (
          '<div class="border rounded p-2 mb-2"><p class="mb-1"><strong>' +
          esc(a.name) +
          '</strong>' +
          (stored.includes(a.tax) ? '' : ' <span class="text-danger small">(bị chặn: MST không có trong dữ liệu máy)</span>') +
          '</p><p class="mb-2 small muted">MST ' +
          esc(a.tax) +
          ' · cấp ' +
          esc(fmtDate(a.issuedAt)) +
          ' · hạn ' +
          esc(fmtDate(a.expiresAt)) +
          (exp ? ' <span class="text-danger">(đã hết hạn)</span>' : '') +
          '</p>' +
          (a.lastChange
            ? '<div class="alert alert-info small" role="status"><b>Lần cập nhật theo giấy phép gần nhất (' +
              esc(new Date(a.lastChange.at).toLocaleString('vi-VN')) +
              '):</b> ' +
              esc(a.lastChange.text) +
              '</div>'
            : '') +
          '<button class="btn btn-sm btn-outline-primary li-renew" type="button" data-tax="' +
          esc(a.tax) +
          '">Nạp giấy phép mới</button></div>'
        );
      })
      .join('');
    box.innerHTML =
      '<div class="card"><div class="card-header">Giấy phép HAK</div><div class="card-body">' +
      rows +
      '<p class="small muted">Thông tin công ty (tên, MST, địa chỉ, SĐT, nhà máy, Mã HS) lấy từ giấy phép. Muốn đổi, xin HAK cấp lại mã và file rồi nạp tại đây. Mỗi công ty một giấy phép riêng.</p>' +
      '<button class="btn btn-outline-secondary" type="button" id="liAdd">Thêm giấy phép công ty</button></div></div>';
    const done = (ok) => ok && renderCard(selector);
    box
      .querySelectorAll('.li-renew')
      .forEach((b) =>
        b.addEventListener('click', () => screenActivate({ mode: 'renew', tax: b.dataset.tax, onCancel: () => {} }).then(done))
      );
    document.getElementById('liAdd').addEventListener('click', () => screenActivate({ mode: 'add', onCancel: () => {} }).then(done));
  }

  HAK.License = {
    KEY,
    copyText,
    restoreGuard,
    normTax,
    require,
    companyId,
    companyIds,
    list: licenseList,
    get: getLicense,
    state,
    clockCheck,
    expiryNotice,
    warnExpiry,
    watchExpiry,
    ensureMachine,
    commitGrant,
    previewCompanyChanges,
    checkMaHs,
    grantCompanyProblem,
    recoverJournal,
    beginRequest,
    reusablePending,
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
