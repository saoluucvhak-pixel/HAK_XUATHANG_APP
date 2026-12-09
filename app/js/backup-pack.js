/** Gói cấu hình để cài đặt ứng dụng trên máy hoặc công ty khác. */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  HAK.BackupPack = function ({ $, toast, esc, saveBackupBlob, APP, fmtDT }) {
    /* ---------------- v2.6.4 D2 — Gói cấu hình cài đặt (cài cho nhiều công ty / nhiều máy) ----------------
     * GỒM: Cài đặt (công ty, kho, cài đặt chung, bảng mã ĐVVC), mẫu Word đã tải lên, Danh mục (khách hàng, hợp đồng),
     *      cấu hình Google Sheet từng công ty (URL và mã bí mật), phạm vi công ty của máy trạm.
     * KHÔNG GỒM: thông tin đăng nhập (thiết lập riêng trên từng máy), hồ sơ Lưu trữ, đợt Excel, nhật ký chứng từ, danh sách xe, trạng thái đồng bộ.
     * Nhập: Cài đặt + mẫu Word có trong gói → thay; Danh mục → gộp theo id (ô trống trong gói không xóa dữ liệu máy này);
     *       Google Sheet thay URL và mã theo từng công ty. */
    const PACK = 'hak-bienban-pack',
      CAT_KEY = 'hak.catalog.v1',
      GS_KEY = 'hak.gsync.v2',
      CFG_KEY = 'hak.config.v1';
    /** ids = danh sách công ty của gói (v2.6.5 D4 — gói cho máy trạm); null = gói đầy đủ (máy chính). */
    function packBuild(ids) {
      const st = HAK.Auth && HAK.Auth.stationCos ? HAK.Auth.stationCos() : null;
      if (st) ids = (ids || st).filter((id) => st.indexOf(id) >= 0); // máy trạm chỉ xuất được gói trong phạm vi của mình
      if (ids && !ids.length) throw new Error('Chọn ít nhất 1 công ty cho gói.');
      const inIds = (id) => !ids || ids.indexOf(id) >= 0;
      const tpl = {};
      HAK.Store.keys().forEach((k) => {
        if (k.indexOf('hak.tpl.') === 0) {
          const v = HAK.Store.get(k, null);
          if (v) tpl[k] = v;
        }
      });
      const gsyncAllowed = HAK.GSync?.canConfigure() === true;
      const gs = {},
        cos = gsyncAllowed ? HAK.Store.get(GS_KEY, null)?.cos || {} : {};
      Object.keys(cos).forEach((cid) => {
        if (inIds(cid) && cos[cid] && cos[cid].url) gs[cid] = { url: cos[cid].url, token: cos[cid].token || '' };
      });
      let catalog = HAK.Store.get(CAT_KEY, null);
      if (ids && catalog && Array.isArray(catalog.contracts) && HAK.Catalog && HAK.Catalog.relatedTo) {
        catalog = Object.assign({}, catalog, { contracts: catalog.contracts.filter((c) => HAK.Catalog.relatedTo(c, ids)) }); // chỉ HĐ liên quan công ty của gói (+ HĐ chưa gán)
      }
      if (catalog)
        catalog = Object.assign({}, catalog, {
          contracts: (catalog.contracts || []).map((c) => {
            const copy = Object.assign({}, c);
            delete copy.contractFiles;
            delete copy.certificateFiles;
            if (Array.isArray(copy.details))
              copy.details = copy.details.map((d) => {
                const child = Object.assign({}, d);
                delete child.certificateFiles;
                delete child.sourcePdfId;
                return child;
              });
            return copy;
          }),
        });
      return {
        app: PACK,
        v: 1,
        exportedAt: new Date().toISOString(),
        by: HAK.Auth ? HAK.Auth.who() : '',
        config: HAK.Config ? HAK.Config.data : HAK.Store.get(CFG_KEY, null),
        tpl,
        catalog,
        ...(gsyncAllowed ? { gsync: gs } : { gsyncOmitted: true }),
        auth: HAK.Auth ? HAK.Auth.packOut(ids) : { station: null },
      };
    }
    const asciiName = (s) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .replace(/[^A-Za-z0-9]+/g, '');
    async function packExport(ids) {
      const j = packBuild(ids),
        d = new Date(),
        p2 = (n) => String(n).padStart(2, '0');
      const st = j.auth && j.auth.station ? j.auth.station.cos : null;
      const tag = st
        ? '_' +
          st
            .map((id) => {
              const c = (j.config.companies || []).find((x) => x.id === id);
              return asciiName(c ? c.short || c.name : id);
            })
            .join('-')
        : '';
      const name = 'HAK_GoiCaiDat' + tag + '_' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '.json';
      await saveBackupBlob(new Blob([JSON.stringify(j)], { type: 'application/json' }), name);
      return { name, j };
    }
    async function packRead(file) {
      let j = null;
      try {
        j = JSON.parse(await file.text());
      } catch (e) {
        /* báo lỗi bên dưới */
      }
      if (!j || j.app !== PACK || !j.config || !Array.isArray(j.config.companies)) {
        throw new Error(
          j && j.app === APP
            ? 'Đây là file Sao lưu toàn bộ — hãy dùng nút "Khôi phục toàn bộ".'
            : 'Đây không phải file gói cấu hình cài đặt của app.'
        );
      }
      return j;
    }
    /** Tóm tắt gói (HTML) — dùng ở thẻ Cài đặt và ở màn chọn chế độ sử dụng. */
    function packSummaryHtml(j) {
      const cat = j.catalog || {},
        station = HAK.Auth ? HAK.Auth.packStation(j.auth) : null;
      const names = (j.config.companies || []).map((c) => c.short || c.name);
      const coN = (id) => {
        const c = (j.config.companies || []).find((x) => x.id === id);
        return c ? c.short || c.name : id;
      };
      const kind = station
        ? '<b class="text-primary">Máy trạm — chỉ làm: ' + esc(station.map(coN).join(', ')) + '</b>'
        : '<b>Máy chính — mọi công ty</b>' +
          (HAK.Auth && HAK.Auth.stationCos() ? ' <span class="text-warning">(máy này đang là máy trạm → sẽ bỏ giới hạn)</span>' : '');
      const gsN = Object.keys(j.gsync || {}).length,
        tplN = Object.keys(j.tpl || {}).length;
      const licenseWarn = HAK.License ? HAK.License.restoreGuard((j.config || {}).companies, 'Gói cấu hình') : '';
      return (
        (licenseWarn ? '<div class="alert alert-danger small" role="alert">' + esc(licenseWarn) + '</div>' : '') +
        '<ul class="sum-list mb-2">' +
        '<li><span>Loại gói</span>' +
        kind +
        '</li>' +
        '<li><span>Tạo lúc</span><b>' +
        (j.exportedAt ? fmtDT(j.exportedAt) : '—') +
        (j.by ? ' · ' + esc(j.by) : '') +
        '</b></li>' +
        '<li><span>Công ty (' +
        names.length +
        ')</span><b>' +
        esc(names.join(', ')) +
        '</b></li>' +
        '<li><span>Kho · mã ĐVVC</span><b>' +
        (j.config.warehouses || []).length +
        ' kho · ' +
        (j.config.carrierCodes || []).length +
        ' mã</b></li>' +
        '<li><span>Mẫu Word đã tải lên</span><b>' +
        tplN +
        '</b></li>' +
        '<li><span>Danh mục</span><b>' +
        (cat.customers || []).length +
        ' khách hàng · ' +
        (cat.contracts || []).length +
        ' hợp đồng</b></li>' +
        '<li><span>Google Sheet đã cấu hình</span><b>' +
        gsN +
        ' công ty</b></li></ul>' +
        (j.gsyncOmitted || (gsN && !HAK.GSync?.canConfigure())
          ? '<p class="text-warning small">Không áp dụng cấu hình Google Sheet. Chỉ quản trị bản cài được xuất hoặc nhập mục này.</p>'
          : '')
      );
    }
    async function packApply(j) {
      if (HAK.LicenseGate) HAK.LicenseGate.assertWritable(); // giấy phép hết hạn: chặn ghi (D1)
      if (HAK.Auth && HAK.Auth.requireStepUp) await HAK.Auth.requireStepUp('data.restore'); // quyền theo vai trò + xác nhận lại mật khẩu (B4)
      const why = HAK.License ? HAK.License.restoreGuard((j.config || {}).companies, 'Gói cấu hình') : '';
      if (why) throw new Error(why);
      const r = { tpl: 0, cat: 0, gs: 0 };
      const mergedCatalog = j.catalog && HAK.ContractModel ? HAK.ContractModel.mergeCatalog(HAK.Store.get(CAT_KEY, null), j.catalog) : null;
      r.station = HAK.Auth ? await HAK.Auth.packIn(j.auth) : null;
      HAK.Store.set(CFG_KEY, j.config);
      if (HAK.Config && typeof HAK.Config.load === 'function') HAK.Config.load(); // N-03: nạp lại để số phiên bản (rev) khớp bản vừa ghi
      Object.keys(j.tpl || {}).forEach((k) => {
        if (k.indexOf('hak.tpl.') === 0 && j.tpl[k]) {
          HAK.Store.set(k, j.tpl[k]);
          r.tpl++;
        }
      });
      if (j.catalog && Array.isArray(j.catalog.customers) && Array.isArray(j.catalog.contracts)) {
        if (mergedCatalog) {
          HAK.Store.set(CAT_KEY, mergedCatalog);
          r.cat = (j.catalog.customers || []).length + (j.catalog.contracts || []).length;
          const rp = (HAK.ContractModel.mergeCatalog && HAK.ContractModel.mergeCatalog.report) || {};
          r.keptNewer = (rp.kept || []).length;
          r.conflicts = (rp.conflicts || []).length;
          r.dupPayments = ((rp.customs || {}).duplicatePayments || []).length;
          r.maybePayments = ((rp.customs || {}).maybe || []).length;
        } else throw new Error('Thiếu mô hình dữ liệu hợp đồng.');
      }
      const gsIn = j.gsync || {};
      if (!HAK.GSync?.canConfigure()) {
        r.gsSkipped = j.gsyncOmitted || Object.keys(gsIn).length > 0;
        return r;
      }
      const gs = HAK.Store.get(GS_KEY, null) || { cos: {} };
      if (!gs.cos) gs.cos = {};
      const stIn = j.auth && j.auth.station && Array.isArray(j.auth.station.cos) ? j.auth.station.cos : null;
      if (stIn)
        Object.keys(gs.cos).forEach((cid) => {
          if (stIn.indexOf(cid) < 0) delete gs.cos[cid];
        }); // máy trạm: xóa Sheet công ty khác (nếu có từ gói cũ)
      Object.keys(gsIn).forEach((cid) => {
        if (gsIn[cid] && gsIn[cid].url) {
          gs.cos[cid] = Object.assign({}, gs.cos[cid], { url: gsIn[cid].url, token: gsIn[cid].token || '' });
          r.gs++;
        }
      });
      if (r.gs || (stIn && !j.gsyncOmitted)) {
        gs.migV1 = true;
        HAK.Store.set(GS_KEY, gs);
      }
      return r;
    }
    const packMsg = (r) =>
      'Đã nhập gói cấu hình: ' +
      r.tpl +
      ' mẫu Word, ' +
      r.cat +
      ' mục danh mục, ' +
      r.gs +
      ' Google Sheet' +
      (r.gsSkipped ? ' · đã bỏ qua cấu hình Google Sheet vì cần quyền quản trị bản cài' : '') +
      (r.station ? ' — máy trạm (' + r.station.length + ' công ty)' : '') +
      (r.keptNewer ? ' · giữ nguyên ' + r.keptNewer + ' hợp đồng trên máy này vì mới hơn bản trong gói' : '') +
      (r.conflicts ? ' · ⚠ ' + r.conflicts + ' mục cùng phiên bản nhưng khác nội dung — đã giữ bản trên máy này, cần đối chiếu' : '') +
      (r.dupPayments ? ' · bỏ ' + r.dupPayments + ' khoản nộp thuế trùng giấy nộp tiền đã có (không cộng đôi)' : '') +
      (r.maybePayments ? ' · ⚠ ' + r.maybePayments + ' khoản nộp nghi trùng (thiếu số giấy) — đã giữ cả hai, cần đối soát' : '') +
      '. Trang sẽ tải lại…';
    /** Ô chọn công ty của gói. Tick đủ mọi công ty (máy chính) = gói đầy đủ; tick 1 phần = gói máy trạm. */
    function pkCosHtml() {
      const st = HAK.Auth && HAK.Auth.stationCos ? HAK.Auth.stationCos() : null;
      const cos = ((HAK.Config && HAK.Config.data.companies) || []).filter((c) => !st || st.indexOf(c.id) >= 0);
      return (
        '<div class="mb-2"><div class="form-label mb-1">Gói cho công ty</div><div class="d-flex flex-wrap gap-3" id="pkCos">' +
        cos
          .map(
            (c) =>
              '<div class="form-check"><input class="form-check-input" type="checkbox" checked data-pkco="' +
              esc(c.id) +
              '" id="pkCo-' +
              esc(c.id) +
              '"><label class="form-check-label" for="pkCo-' +
              esc(c.id) +
              '">' +
              esc(c.short || c.name) +
              '</label></div>'
          )
          .join('') +
        '</div><div class="form-text" id="pkKind"></div></div>'
      );
    }
    /** null = gói đầy đủ (mọi công ty, chỉ ở máy chính). */
    function pkIds() {
      const all = Array.from(document.querySelectorAll('#pkCos [data-pkco]')),
        on = all.filter((x) => x.checked).map((x) => x.dataset.pkco);
      const st = HAK.Auth && HAK.Auth.stationCos ? HAK.Auth.stationCos() : null;
      return !st && on.length === all.length ? null : on;
    }
    function pkKind() {
      const k = $('#pkKind');
      if (!k) return;
      const ids = pkIds();
      k.innerHTML =
        ids === null
          ? 'Tick <b>đủ mọi công ty</b> = gói <b>máy chính</b> (mọi Google Sheet và hợp đồng).'
          : !ids.length
            ? '<span class="text-danger">Chọn ít nhất 1 công ty.</span>'
            : 'Gói <b>máy trạm</b>: chỉ chọn được công ty đã tick. Gói mang Google Sheet và hợp đồng liên quan các công ty này.';
      $('#pkOut').disabled = !!ids && !ids.length;
    }
    function renderPack() {
      const box = $('#packBody');
      if (!box) return;
      box.innerHTML =
        '<p class="small mb-2">Dùng khi <b>cài app cho máy / công ty khác</b>: xuất 1 file từ máy đã cài đặt xong, sang máy mới bấm nhập — không phải nhập lại công ty, kho, mẫu Word, danh mục và Google Sheet. <a href="#/help" data-help="help-install">📘 Xem hướng dẫn</a></p>' +
        pkCosHtml() +
        '<div class="d-flex flex-wrap gap-2"><button class="btn btn-primary" id="pkOut" type="button">📦 Xuất gói cấu hình (.json)</button>' +
        '<label class="btn btn-outline-primary mb-0">📥 Nhập gói cấu hình<input type="file" id="pkIn" accept=".json,application/json" hidden></label></div>' +
        '<div id="pkPreview"></div>' +
        '<div class="form-text mt-2">Gói <b>không</b> chứa thông tin đăng nhập (mỗi máy tự thiết lập), hồ sơ Lưu trữ, đợt Excel, nhật ký chứng từ, danh sách xe. ' +
        '<span class="text-warning">⚠ File có thể chứa mã bí mật Google Sheet — chỉ gửi cho người cài máy, không đăng công khai.</span></div>';
      $('#pkCos').addEventListener('change', pkKind);
      pkKind();
      $('#pkOut').addEventListener('click', async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        try {
          const r = await packExport(pkIds());
          toast('Đã xuất ' + r.name + ' (' + r.j.config.companies.length + ' công ty).', 'success');
        } catch (err) {
          if (!(err && err.name === 'AbortError')) {
            console.error(err);
            toast('Không xuất được: ' + (err.message || err), 'error');
          }
        }
        b.disabled = false;
        pkKind();
      });
      $('#pkIn').addEventListener('change', async (e) => {
        const f = e.target.files[0];
        e.target.value = '';
        if (!f) return;
        const pv = $('#pkPreview');
        try {
          const j = await packRead(f);
          pv.innerHTML =
            '<div class="border rounded p-3 mt-3"><div class="fw-semibold mb-2">Gói ' +
            esc(f.name) +
            '</div>' +
            packSummaryHtml(j) +
            '<div class="small muted mb-2">Cài đặt công ty / kho / mã ĐVVC và mẫu Word trong gói sẽ <b>thay</b> bản trên máy này; danh mục được <b>gộp</b>. Nên Sao lưu toàn bộ trước.</div>' +
            '<div class="d-flex gap-2"><button class="btn btn-primary" id="pkApply" type="button">Áp dụng &amp; tải lại</button><button class="btn btn-outline-secondary" id="pkCancel" type="button">Hủy</button></div></div>';
          $('#pkCancel').addEventListener('click', () => {
            pv.innerHTML = '';
          });
          $('#pkApply').addEventListener('click', async (event) => {
            const button = event.currentTarget;
            button.disabled = true;
            try {
              const result = await packApply(j);
              toast(packMsg(result), result.gsSkipped ? 'warning' : 'success');
              HAK.reloadAfterWrites ? await HAK.reloadAfterWrites(1500) : root.location.reload();
            } catch (error) {
              toast(error.message, 'error');
            } finally {
              button.disabled = false;
            }
          });
        } catch (err) {
          pv.innerHTML = '';
          toast(err.message || String(err), 'error');
        }
      });
    }

    return { packBuild, packExport, packRead, packSummaryHtml, packApply, packMsg, renderPack };
  };
})(window);
