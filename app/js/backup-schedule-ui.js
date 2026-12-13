/**
 * backup-schedule-ui.js — giao diện lịch TỰ SAO LƯU SQLite (khối ④ ở Cài đặt → Sao lưu) và dải nhắc sao lưu ở mọi trang.
 * Tách khỏi backup.js ở v2.28.2; logic lịch thuần vẫn ở backup-schedule.js. Nạp SAU backup-schedule.js và TRƯỚC backup.js.
 * backup.js gọi HAK.BackupScheduleUI.create(ctx) một lần để lấy các hàm dựng HTML / gắn nút; backupNag là hàm thuần để kiểm thử.
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  /* v2.16.2 — Dải nhắc sao lưu ở mọi trang: có dữ liệu mà > 7 ngày (hoặc chưa lần nào) chưa sao lưu toàn bộ */
  const BK_OLD_DAYS = 7,
    SNOOZE_KEY = 'hak.backup.snooze';
  /** Thuần: có nên nhắc không? last = mốc sao lưu gần nhất (ms, 0 = chưa), snooze = mốc đã bấm "để sau". */
  function backupNag(hasData, last, now, snooze) {
    if (!hasData || (snooze && now - snooze < 864e5)) return null;
    if (!last) return { days: null, text: 'Chưa sao lưu toàn bộ lần nào' };
    const days = Math.floor((now - last) / 864e5);
    return days > BK_OLD_DAYS ? { days, text: 'Đã ' + days + ' ngày chưa sao lưu toàn bộ' } : null;
  }

  /**
   * ctx (từ backup.js): esc, toast, fmtDT, sqlAvailable, sqlCfg, sqlSet, sqlDir, sqlRunNow, render, lastKey (khóa mốc sao lưu toàn bộ gần nhất).
   * Trả: sqlAutoHtml (khối ④), bindSqlFolders (nút khối ④, ⑤), bkBanner (vẽ / gỡ dải nhắc), installBanner (gắn nút "để sau" + hẹn giờ vẽ lại).
   */
  function create(ctx) {
    const { esc, toast, fmtDT, sqlAvailable, sqlCfg, sqlSet, sqlDir, sqlRunNow, render } = ctx;
    const $ = (s) => document.querySelector(s);
    /** ④ Dòng tự sao lưu SQLite (cùng mẫu với dòng JSON). */
    function sqlAutoHtml() {
      const okT = (v, t) => '<span class="' + (v ? 'text-success' : 'text-warning') + '">' + t + '</span>';
      if (!sqlAvailable())
        return '<hr><div class="fw-semibold mb-1">🗄 Tự sao lưu SQLite <span class="badge text-bg-secondary ms-1">Chỉ trên Windows</span></div><div class="small muted">Chỉ có ở bản Windows đang lưu dữ liệu bằng SQLite.</div>';
      const c = sqlCfg(),
        L = c.last;
      const lastOk = L && (L.ok ? L.at : L.okAt);
      const lastTxt = !lastOk
        ? okT(false, 'Chưa có')
        : okT(true, '✓ ' + esc(fmtDT(lastOk))) + (L && L.ok && L.name ? ' — <span class="mono">' + esc(L.name) + '</span>' : '');
      const errTxt =
        L && L.ok === false
          ? '<span class="text-danger text-break" style="overflow-wrap:anywhere;word-break:break-word;">✗ ' +
            esc(fmtDT(L.at)) +
            ': ' +
            esc(L.error || '') +
            '</span>'
          : okT(true, 'Không có');
      return (
        '<hr><div class="fw-semibold mb-1">🗄 Tự sao lưu SQLite <span class="muted small fw-normal">— ' +
        (c.freq === 'week' ? 'mỗi tuần' : 'mỗi ngày') +
        ' 1 bản .db, giữ ' +
        c.keep +
        ' bản mới nhất</span></div>' +
        '<ul class="sum-list mb-2">' +
        '<li><span>Thư mục</span><b>' +
        esc(sqlDir(c) || '—') +
        '</b></li>' +
        '<li><span>Trạng thái</span><b>' +
        (c.on ? okT(true, 'Đang bật') : okT(false, 'Đang tắt')) +
        '</b></li>' +
        '<li><span>Lần sao lưu thành công gần nhất</span><b>' +
        lastTxt +
        '</b></li>' +
        '<li><span>Lỗi gần nhất</span><b>' +
        errTxt +
        '</b></li></ul>' +
        '<div class="d-flex flex-wrap align-items-center gap-2">' +
        '<div class="form-check form-switch mb-0"><input class="form-check-input" type="checkbox" role="switch" id="sqOn"' +
        (c.on ? ' checked' : '') +
        '><label class="form-check-label" for="sqOn">Tự sao lưu</label></div>' +
        '<label class="small d-flex align-items-center gap-1 mb-0">Chạy <select class="form-select form-select-sm w-auto" id="sqFreq"><option value="day"' +
        (c.freq === 'day' ? ' selected' : '') +
        '>mỗi ngày</option><option value="week"' +
        (c.freq === 'week' ? ' selected' : '') +
        '>mỗi tuần</option></select></label>' +
        '<label class="small d-flex align-items-center gap-1 mb-0">Giữ <input class="form-control form-control-sm" style="width:5rem" type="number" min="1" max="365" id="sqKeep" value="' +
        c.keep +
        '" aria-label="Số bản giữ"> bản</label>' +
        '<button class="btn btn-primary" id="sqRun" type="button">▶ Chạy ngay</button>' +
        '</div>' +
        '<div class="form-text mt-2">Chạy ở lần mở app đầu tiên trong ' +
        (c.freq === 'week' ? 'tuần (cách ≥ 7 ngày)' : 'ngày') +
        '. Bản được kiểm tra toàn vẹn ngay sau khi ghi; lỗi quyền / đĩa đầy được báo ở đây.</div>'
      );
    }
    /** Gắn nút cho thư mục SQLite + dòng tự sao lưu SQLite (khối ④, ⑤). */
    function bindSqlFolders() {
      const save = $('#sqDirSave');
      if (save) {
        const saveDir = (v) => {
          const t = String(v || '').trim();
          if (t && !/^([A-Za-z]:[\\/]|\\\\|\/)/.test(t)) {
            toast('Thư mục không hợp lệ: nhập đường dẫn đầy đủ (ví dụ D:\\SaoLuu\\HAK).', 'error');
            return;
          }
          sqlSet(Object.assign(sqlCfg(), { dir: t }));
          toast(t ? 'Đã lưu thư mục sao lưu SQLite.' : 'Đã dùng thư mục mặc định.', 'success');
          render();
        };
        save.addEventListener('click', () => saveDir($('#sqDir').value));
        $('#sqDirDefault').addEventListener('click', () => saveDir(''));
      }
      const on = $('#sqOn');
      if (on) {
        on.addEventListener('change', (e) => {
          sqlSet(Object.assign(sqlCfg(), { on: e.target.checked }));
          render();
        });
        $('#sqFreq').addEventListener('change', (e) => {
          sqlSet(Object.assign(sqlCfg(), { freq: e.target.value }));
          render();
        });
        $('#sqKeep').addEventListener('change', (e) => {
          sqlSet(Object.assign(sqlCfg(), { keep: +e.target.value }));
          render();
        });
        $('#sqRun').addEventListener('click', async (e) => {
          const b = e.currentTarget;
          b.disabled = true;
          HAK.UI.Loading.show('Đang sao lưu SQLite…');
          try {
            const r = await sqlRunNow();
            toast(
              'Đã sao lưu SQLite: ' +
                String(r.path).split(/[\\/]/).pop() +
                (r.removed && r.removed.length ? ' (xóa ' + r.removed.length + ' bản cũ)' : '') +
                '.',
              'success'
            );
          } catch (err) {
            toast('Không sao lưu SQLite được: ' + (err.message || err), 'error');
          }
          HAK.UI.Loading.hide();
          render();
        });
      }
    }
    async function bkBanner() {
      let el = document.getElementById('bkNag');
      let has = !!(HAK.Issued && HAK.Issued.list && HAK.Issued.list.length);
      try {
        if (!has && HAK.Archive) has = (await HAK.Archive.list()).length > 0;
      } catch (e) {
        /* bỏ qua */
      }
      try {
        if (!has && HAK.Catalog && HAK.Catalog.core) has = (HAK.Catalog.core.get().contracts || []).length > 0;
      } catch (e) {
        /* bỏ qua */
      }
      const n = backupNag(has, HAK.Store.get(ctx.lastKey, 0), Date.now(), HAK.Store.get(SNOOZE_KEY, 0));
      if (!n) {
        if (el) el.remove();
        return;
      }
      if (!el) {
        const top = document.querySelector('.content > .topbar');
        if (!top) return;
        el = document.createElement('div');
        el.id = 'bkNag';
        el.className = 'alert alert-warning d-flex align-items-center gap-2 flex-wrap py-2 px-3 mb-0 rounded-0 small';
        el.setAttribute('role', 'alert');
        top.insertAdjacentElement('afterend', el);
      }
      el.innerHTML =
        '<span>💾 <b>' +
        n.text +
        '</b> — nếu trình duyệt bị xóa hoặc hỏng, file sao lưu là đường lấy lại dữ liệu.</span>' +
        '<span class="ms-auto d-flex gap-2"><a class="btn btn-sm btn-warning" href="#/settings" data-bknag="go">Sao lưu ngay</a><button class="btn btn-sm btn-outline-secondary" type="button" data-bknag="later">Để sau 1 ngày</button></span>';
    }
    /** Gắn nút "Để sau 1 ngày" và vẽ lại dải nhắc: sau 3 giây, mỗi 10 phút, mỗi lần đổi trang. */
    function installBanner() {
      document.addEventListener('click', (e) => {
        const b = e.target.closest('[data-bknag]');
        if (!b) return;
        if (b.dataset.bknag === 'later') {
          HAK.Store.set(SNOOZE_KEY, Date.now());
          bkBanner();
        }
      });
      setTimeout(bkBanner, 3000);
      setInterval(bkBanner, 10 * 60e3);
      root.addEventListener('hashchange', () => setTimeout(bkBanner, 300));
    }
    return { sqlAutoHtml, bindSqlFolders, bkBanner, installBanner };
  }

  HAK.BackupScheduleUI = { BK_OLD_DAYS, SNOOZE_KEY, backupNag, create };
  if (typeof module === 'object' && module.exports) module.exports = HAK.BackupScheduleUI;
})(typeof window !== 'undefined' ? window : globalThis);
