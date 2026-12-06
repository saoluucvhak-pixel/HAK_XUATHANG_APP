/*
 * tasks.js — HAK.Tasks: sổ tác vụ nền và "drain" an toàn trước khi đổi công ty / đăng xuất (chuẩn V3.3 mục 12 và 18.3, TC-16 / TC-17 / TC-43).
 * - track(tên, hàm | promise): đăng ký tác vụ đang chạy (sao lưu, nhập, đồng bộ, OCR / xuất tệp...). Khi đang drain, tác vụ MỚI bị từ chối (TASK_BUSY).
 * - registerDirty(kiểm tra): biểu mẫu chưa lưu; ngoài ra tự theo dõi các hộp thoại (modal) đang mở có ô nhập đã sửa.
 * - drain({hành động}): hỏi Lưu / Bỏ / Hủy với biểu mẫu chưa lưu; chờ tác vụ đang chạy kết thúc, quá hạn thì hiện danh sách tác vụ chặn
 *   và cho chọn Tiếp tục đợi / Hủy — KHÔNG ép thoát, không báo thành công khi chưa xong. Trả 'ok' hoặc 'cancelled'.
 * Giới hạn: chỉ bọc lời gọi từ bên ngoài các hàm công khai đã liệt kê (xem WRAP); không ngắt tác vụ đang commit.
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const running = new Map();
  const dirtyChecks = new Set();
  const dirtyModals = new Set();
  let seq = 0,
    draining = false;

  const busyError = () => {
    const e = new Error('Đang đổi công ty / đăng xuất nên chưa nhận việc mới. Hãy thử lại sau.');
    e.code = 'TASK_BUSY';
    return e;
  };
  /** Đăng ký tác vụ; trả promise của chính tác vụ. fn có thể là hàm (gọi ngay) hoặc promise đã chạy. */
  function track(name, fn) {
    if (draining) return Promise.reject(busyError());
    const id = ++seq;
    running.set(id, { name, since: Date.now() });
    let p;
    try {
      p = typeof fn === 'function' ? fn() : fn;
    } catch (e) {
      running.delete(id);
      throw e;
    }
    if (!p || typeof p.then !== 'function') {
      running.delete(id);
      return p;
    }
    return p.then(
      (v) => (running.delete(id), v),
      (e) => {
        running.delete(id);
        throw e;
      }
    );
  }
  const list = () => [...running.values()].map((t) => ({ name: t.name, seconds: Math.round((Date.now() - t.since) / 1000) }));
  const registerDirty = (fn) => (dirtyChecks.add(fn), () => dirtyChecks.delete(fn));

  /* Tự theo dõi hộp thoại có ô nhập đã sửa (chỉ trong trình duyệt). */
  if (typeof document !== 'undefined' && document.addEventListener) {
    const modalOf = (el) => (el && el.closest ? el.closest('.modal.show, .modal[aria-modal="true"]') : null);
    const mark = (e) => {
      const m = modalOf(e.target);
      if (m && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !e.target.readOnly) dirtyModals.add(m);
    };
    document.addEventListener('input', mark, true);
    document.addEventListener('change', mark, true);
    document.addEventListener('hidden.bs.modal', (e) => dirtyModals.delete(e.target), true);
  }
  function collectDirty() {
    const out = [];
    dirtyChecks.forEach((fn) => {
      try {
        const r = fn();
        if (r) out.push(typeof r === 'object' ? r : { label: String(r) });
      } catch (e) {
        /* bỏ qua kiểm tra lỗi */
      }
    });
    dirtyModals.forEach((m) => {
      if (!m.isConnected || !m.classList.contains('show')) return dirtyModals.delete(m);
      const title = (m.querySelector('.modal-title') || {}).textContent || 'biểu mẫu đang mở';
      out.push({
        label: title.trim(),
        save: () => {
          const f = m.querySelector('form');
          if (!f) return false;
          if (f.requestSubmit) f.requestSubmit();
          else f.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
          return new Promise((res) => setTimeout(() => res(!m.classList.contains('show')), 1500)); // Lưu thành công khi hộp thoại đã đóng
        },
        discard: () => dirtyModals.delete(m),
      });
    });
    return out;
  }

  /** Hộp thoại mặc định (trình duyệt): trả về lựa chọn của người dùng. */
  function dialog(html, buttons) {
    return new Promise((resolve) => {
      const box = document.createElement('div');
      box.className = 'auth-gate';
      box.id = 'hakTaskDlg';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.innerHTML =
        '<div class="auth-card"><div class="p-3">' +
        html +
        '<div class="d-grid gap-2 mt-3">' +
        buttons
          .map(
            (b) => '<button type="button" class="btn ' + (b.cls || 'btn-outline-secondary') + '" data-v="' + b.v + '">' + b.t + '</button>'
          )
          .join('') +
        '</div></div></div>';
      document.body.appendChild(box);
      const done = (v) => {
        document.removeEventListener('keydown', onKey, true);
        box.remove();
        resolve(v);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') done(buttons[buttons.length - 1].v);
      };
      document.addEventListener('keydown', onKey, true);
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (b) done(b.dataset.v);
      });
      const first = box.querySelector('button');
      if (first) first.focus();
    });
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const defaultAsk = async (state) => {
    if (state.kind === 'dirty')
      return dialog(
        '<h5>Còn biểu mẫu chưa lưu</h5><p class="small">' +
          state.items.map((i) => esc(i.label)).join('; ') +
          '</p><p class="small">Bạn muốn làm gì trước khi ' +
          esc(state.action) +
          '?</p>',
        [
          { v: 'save', t: 'Lưu rồi tiếp tục', cls: 'btn-primary' },
          { v: 'discard', t: 'Bỏ thay đổi và tiếp tục', cls: 'btn-outline-danger' },
          { v: 'cancel', t: 'Hủy (ở lại)' },
        ]
      );
    return dialog(
      '<h5>Còn việc đang chạy</h5><p class="small">' +
        state.tasks.map((t) => esc(t.name) + ' (' + t.seconds + ' giây)').join('<br>') +
        '</p><p class="small">Chờ các việc này xong trước khi ' +
        esc(state.action) +
        ', hoặc hủy để ở lại.</p>',
      [
        { v: 'wait', t: 'Tiếp tục đợi', cls: 'btn-primary' },
        { v: 'cancel', t: 'Hủy ' + esc(state.action) },
      ]
    );
  };
  /**
   * Chuẩn bị đóng ngữ cảnh làm việc. opts: { action, timeoutMs (mặc định 15000), pollMs, ask(state) → 'save'|'discard'|'cancel'|'wait' }.
   * Trả 'ok' (đã drain; từ lúc này không nhận việc mới cho tới endDrain) hoặc 'cancelled'.
   */
  async function drain(opts = {}) {
    if (draining) return 'cancelled';
    const action = opts.action || 'đổi công ty';
    const ask = opts.ask || defaultAsk;
    const timeoutMs = opts.timeoutMs == null ? api.timeoutMs : opts.timeoutMs;
    const pollMs = opts.pollMs || 100;
    draining = true;
    let completed = false;
    try {
      const dirty = collectDirty();
      let discard = false;
      if (dirty.length) {
        const choice = await ask({ kind: 'dirty', items: dirty, action });
        if (choice === 'save') {
          for (const d of dirty) {
            if (!d.save || !(await d.save())) return 'cancelled';
          }
        } else if (choice === 'discard') discard = true;
        else return 'cancelled';
      }
      let started = Date.now();
      while (running.size) {
        if (Date.now() - started > timeoutMs) {
          const choice = await ask({ kind: 'tasks', tasks: list(), action });
          if (choice !== 'wait') return 'cancelled';
          started = Date.now();
        }
        await new Promise((r) => setTimeout(r, pollMs));
      }
      if (discard) dirty.forEach((d) => d.discard && d.discard());
      completed = true;
      return 'ok';
    } catch (e) {
      console.error('Không thể kết thúc phiên làm việc:', e);
      if (HAK.UI?.toast) HAK.UI.toast('Chưa thể ' + action + '. Kiểm tra tác vụ hoặc biểu mẫu đang mở rồi thử lại.', 'error');
      return 'cancelled';
    } finally {
      if (!completed) draining = false;
    }
  }
  const endDrain = () => {
    draining = false;
  };

  /* Bọc lời gọi công khai của các tác vụ dài (promise-returning). */
  const WRAP = {
    Backup: ['saveAll', 'saveMonth', 'restoreFile', 'packApply', 'undoRestore'],
    GSync: ['push', 'pushSheets'],
    Archive: ['save', 'importFile', 'importItems', 'regenerate'],
    Batches: ['save', 'saveMeta', 'remove', 'importAll'],
    Catalog: ['importWorkbook'],
    Customs: ['importFiles'],
    YearClose: ['closeYear', 'resumeClose'],
    Excel: ['readFile', 'readBuffer'],
    Bkls: ['generate', 'buildPdf'],
    DocxWorker: ['render'],
    Exporter: ['download'],
  };
  const wrapped = [];
  function install() {
    Object.keys(WRAP).forEach((mod) => {
      const obj = HAK[mod];
      if (!obj) return;
      WRAP[mod].forEach((name) => {
        const fn = obj[name];
        if (typeof fn !== 'function' || fn.__tasked) return;
        const g = function (...args) {
          if (draining) {
            const e = busyError();
            return fn.constructor && fn.constructor.name === 'AsyncFunction'
              ? Promise.reject(e)
              : (() => {
                  throw e;
                })();
          }
          return track(mod + '.' + name, () => fn.apply(this, args));
        };
        g.__tasked = true;
        g.__gated = fn.__gated;
        g.__pgated = fn.__pgated;
        try {
          obj[name] = g;
          wrapped.push(mod + '.' + name);
        } catch (e) {
          /* thuộc tính chỉ đọc */
        }
      });
    });
    return wrapped.slice();
  }
  install();
  const api = (HAK.Tasks = {
    timeoutMs: 15000, // quá hạn này mà còn tác vụ đang chạy thì hỏi người dùng (đợi tiếp / hủy)
    track,
    list,
    registerDirty,
    drain,
    endDrain,
    install,
    wrapped: () => wrapped.slice(),
    get draining() {
      return draining;
    },
    pending: () => running.size,
    _reset: () => {
      running.clear();
      dirtyChecks.clear();
      dirtyModals.clear();
      draining = false;
    },
  });
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
