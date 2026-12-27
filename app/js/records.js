/**
 * records.js — dữ liệu nghiệp vụ lưu bền trong IndexedDB (HAK.DB):
 *   HAK.Batches : các ĐỢT Excel đã nhập ở mục Nhập liệu (thông số + file gốc) → mở lại app vẫn còn, đọc lại bằng đúng bộ đọc hiện hành.
 *   HAK.Issued  : nhật ký chứng từ đã lập (PXKKVCNB / BKLS) → cảnh báo trùng số, gợi ý số kế tiếp, tra cứu về sau.
 * Lỗi lưu được báo theo từng luồng; nhật ký BKLS ghi trong một giao dịch riêng.
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const DB = () => HAK.DB;
  const warn = (m) => {
    if (HAK.UI) HAK.UI.toast(m, 'warning');
  };

  /** Năm hiện tại theo giờ Việt Nam (Asia/Ho_Chi_Minh), không theo UTC: 31/12 lúc 18:00 UTC đã là 01/01 năm sau ở Việt Nam. */
  const vnYear = (now) => {
    const d = now instanceof Date ? now : new Date();
    try {
      return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric' }).format(d));
    } catch (e) {
      return d.getFullYear();
    }
  };

  /* ======================= Các đợt Excel ======================= */
  const bid = (type, fileName) => type + '|' + fileName;
  /** Công ty đang làm việc của phiên native (null khi không dùng phiên native). */
  const workingCompany = () => (HAK.NativeSession && HAK.NativeSession.company) || null;
  const metaOf = (type, b, rev) => ({
    id: bid(type, b.fileName),
    // Công ty sở hữu đợt: đợt mới đóng dấu công ty đang làm việc; đợt đã nạp giữ nguyên dấu (null = đợt cũ chưa có dấu).
    cid: 'cid' in b ? b.cid : workingCompany(),
    type,
    fileName: b.fileName,
    size: b.size,
    sheet: b.sheet,
    mapping: b.mapping || {},
    headerRow: b.headerRow || null,
    addedAt: b.addedAt || Date.now(),
    updatedAt: Date.now(),
    conv: b.conv || null,
    from: b.from || null,
    veh: b.veh || null,
    templateId: b.templateId || null,
    templateName: b.templateName || null,
    fallbackUnit: b.fallbackUnit || null,
    headerNames: b.headerNames || null,
    rev,
  }); // conv = đã chuyển sang hình thức; from = chép từ hình thức; veh = danh sách xe riêng của đợt; rev = phiên bản (phát hiện sửa đồng thời ở 2 cửa sổ)
  const Batches = {
    /** Lưu (hoặc thay) 1 đợt: thông số + file gốc. bytes = ArrayBuffer của file. */
    async save(type, b, bytes) {
      // v2.19.0: file gốc + thông số ghi trong MỘT giao dịch IndexedDB (có kiểm tra phiên bản rev) → hoặc cả hai, hoặc không gì; chỉ đánh dấu "đã lưu" khi giao dịch HOÀN TẤT.
      try {
        if (!b.addedAt) b.addedAt = Date.now();
        const id = bid(type, b.fileName),
          expected = b.rev || 0,
          meta = metaOf(type, b, expected + 1);
        await DB().guarded(
          ['batches', 'batchdata'],
          'batches',
          id,
          (cur) => ((cur ? cur.rev || 0 : 0) !== expected ? 'Đợt "' + b.fileName + '" đã được lưu / thay ở cửa sổ khác.' : null),
          (tx) => {
            tx.objectStore('batchdata').put(bytes, id);
            tx.objectStore('batches').put(meta);
          }
        );
        b.saved = true;
        b.rev = meta.rev;
        b.saveError = '';
        b.pendingBytes = null;
        return true;
      } catch (e) {
        b.saved = false;
        b.saveError = e && e.conflict ? e.message + ' Tải lại trang rồi nạp lại file.' : (e && e.message) || String(e);
        b.pendingBytes = bytes;
        console.warn('Không lưu được đợt:', e);
        warn('Không lưu được đợt "' + b.fileName + '" vào bộ nhớ trình duyệt — đợt chỉ tồn tại đến khi đóng trang.');
        return false;
      }
    },
    /** Cập nhật thông số (sheet / ánh xạ cột) của đợt đã lưu. */
    async saveMeta(type, b) {
      if (!b.saved && !b.addedAt) return true;
      try {
        const id = bid(type, b.fileName),
          expected = b.rev || 0,
          meta = metaOf(type, b, expected + 1);
        await DB().guarded(
          ['batches'],
          'batches',
          id,
          (cur) => ((cur ? cur.rev || 0 : 0) !== expected ? 'Đợt "' + b.fileName + '" đã đổi ở cửa sổ khác.' : null),
          (tx) => {
            tx.objectStore('batches').put(meta);
          }
        );
        b.rev = meta.rev;
        return true;
      } catch (e) {
        console.warn('Không cập nhật được thông số đợt:', e);
        warn('Không cập nhật được thông số đợt "' + b.fileName + '": ' + ((e && e.message) || e));
        return false;
      }
    },
    /** Thử lưu lại đợt chưa lưu được (giữ file gốc trong RAM tới khi lưu xong). */
    async retry(type, b) {
      return b && b.pendingBytes ? this.save(type, b, b.pendingBytes) : this.saveMeta(type, b);
    },
    /** v2.6.7: file gốc (ArrayBuffer) của 1 đợt đã lưu — dùng khi chép đợt sang hình thức khác. */
    async bytes(type, fileName) {
      return DB().get('batchdata', bid(type, fileName));
    },
    /** Xóa file gốc + thông số trong MỘT giao dịch. rev = phiên bản đang giữ (null = không kiểm tra). Trả { ok, error, conflict }. */
    async remove(type, fileName, rev) {
      const id = bid(type, fileName);
      try {
        await DB().guarded(
          ['batches', 'batchdata'],
          'batches',
          id,
          (cur) =>
            rev != null && cur && (cur.rev || 0) !== rev
              ? 'Đợt "' + fileName + '" đã đổi ở cửa sổ khác — tải lại trang trước khi xóa.'
              : null,
          (tx) => {
            tx.objectStore('batches').delete(id);
            tx.objectStore('batchdata').delete(id);
          }
        );
        return { ok: true };
      } catch (e) {
        console.warn('Không xóa được đợt đã lưu:', e);
        return { ok: false, error: (e && e.message) || String(e), conflict: !!(e && e.conflict) };
      }
    },
    /** Toàn bộ đợt đã lưu, cũ → mới: [{ meta, bytes }]. */
    async loadAll({ requireFiles = false } = {}) {
      const metas = (await DB().getAll('batches')).sort((a, b) => a.addedAt - b.addedAt);
      const out = [];
      for (const m of metas) {
        const bytes = await DB().get('batchdata', m.id);
        if (bytes) out.push({ meta: m, bytes });
        else if (requireFiles) throw Error('Thiếu tệp Excel gốc của đợt ' + m.id + '. Chưa tạo bản sao lưu.');
      }
      return out;
    },
    /** Dùng cho sao lưu toàn bộ. */
    async exportAll() {
      const list = await this.loadAll({ requireFiles: true });
      return list.map((x) => ({ meta: x.meta, b64: bufToB64(x.bytes) }));
    },
    /** opts.keepNewer: không đè đợt đang có trên máy nếu phiên bản (rev) máy này >= bản sao (nhập bổ sung theo phiên bản; nhập lặp không đổi gì). */
    async importAll(items, opts) {
      let n = 0;
      const U = (root.HAK && root.HAK.Util) || (typeof require === 'function' ? require('./util.js') : null);
      for (const it of items || []) {
        if (!it || !it.meta || typeof it.b64 !== 'string') continue;
        const meta = U && U.cleanBatchMeta ? U.cleanBatchMeta(it.meta) : it.meta;
        if (!meta || !meta.id) continue;
        if (opts && opts.keepNewer) {
          const cur = await DB().get('batches', meta.id);
          if (cur && (cur.rev || 0) >= (meta.rev || 0)) continue;
        }
        await DB().guarded(
          ['batches', 'batchdata'],
          'batches',
          meta.id,
          () => null,
          (tx) => {
            tx.objectStore('batchdata').put(b64ToBuf(it.b64), meta.id);
            tx.objectStore('batches').put(meta);
          }
        );
        n++;
      }
      return n;
    },
  };
  function bufToB64(buf) {
    const u = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function b64ToBuf(b64) {
    const s = atob(b64),
      u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u.buffer;
  }

  /* ======================= Nhật ký chứng từ ======================= */
  /**
   * rec = { id, at, kind:'pxk'|'bkls', type, cid, cua, batch, from, to, trips, kg,
   *         pxkFrom, pxkTo (kind pxk) | soBkls, benMua, outputs (kind bkls), canCuLenh }
   */
  const normalizeBklsNo = (no) =>
    String(no ?? '')
      .replace(/\s+/g, '')
      .toUpperCase();
  const bklsJournalKey = 'hak.issued.bklsRevision';
  const Issued = {
    list: [], // mới → cũ
    loaded: false,
    async load() {
      try {
        this.list = (await DB().getAll('issued')).sort((a, b) => b.at - a.at);
      } catch (e) {
        console.warn('Không đọc được nhật ký chứng từ:', e);
        this.list = [];
      }
      this.loaded = true;
      return this.list;
    },
    async add(rec) {
      rec.id = rec.id || 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      rec.at = rec.at || Date.now();
      if (!rec.by && root.HAK && root.HAK.Auth && root.HAK.Auth.who) rec.by = root.HAK.Auth.who(); // v2.6.1: người lập
      this.list.unshift(rec);
      try {
        await DB().put('issued', rec);
      } catch (e) {
        console.warn('Không ghi được nhật ký chứng từ:', e);
        warn('Không ghi được nhật ký chứng từ vừa lập.');
      }
      return rec;
    },
    async saveBkls(drafts) {
      if (!drafts.length) return;
      const db = DB();
      const revision = (await db.get('kv', bklsJournalKey))?.val;
      // Đọc lại dữ liệu đã lưu để tìm cả các bản lập trước ở cửa sổ khác.
      const current = (await db.getAll('issued')).sort((a, b) => b.at - a.at);
      const replaced = new Set();
      const at = Date.now();
      const issueId = 'L' + at.toString(36) + Math.random().toString(36).slice(2, 10);
      const by = HAK.Auth && HAK.Auth.who ? HAK.Auth.who() : undefined;
      const next = drafts.map((draft, i) => {
        const no = normalizeBklsNo(draft.soBkls);
        const matches = current.filter(
          (r) =>
            r.kind === 'bkls' && r.cid === draft.cid && r.type === draft.type && r.batch === draft.batch && normalizeBklsNo(r.soBkls) === no
        );
        matches.forEach((r) => replaced.add(r.id));
        return { ...draft, id: matches[0]?.id || 'i' + issueId + '-' + i, kind: 'bkls', issueId, at, by };
      });
      const keptIds = new Set(next.map((r) => r.id));
      await db.guarded(
        ['issued', 'kv'],
        'kv',
        bklsJournalKey,
        (currentRevision) => (currentRevision?.val === revision ? null : 'Nhật ký BKLS vừa thay đổi ở cửa sổ khác. Vui lòng thử lại.'),
        (tx) => {
          const journal = tx.objectStore('issued');
          for (const id of replaced) if (!keptIds.has(id)) journal.delete(id);
          for (const rec of next) journal.put(rec);
          tx.objectStore('kv').put({ key: bklsJournalKey, val: issueId, ts: at });
        }
      );
      this.list = next.concat(this.list.filter((rec) => !replaced.has(rec.id) && !keptIds.has(rec.id)));
    },
    async update(rec) {
      try {
        await DB().put('issued', rec);
      } catch (e) {
        console.warn('Không cập nhật được nhật ký:', e);
      }
      return rec;
    },
    async remove(id) {
      this.list = this.list.filter((r) => r.id !== id);
      try {
        await DB().del('issued', id);
      } catch (e) {
        console.warn('Không xóa được nhật ký:', e);
      }
    },
    async importAll(items) {
      let n = 0;
      const U = (root.HAK && root.HAK.Util) || (typeof require === 'function' ? require('./util.js') : null);
      for (const r of items || []) {
        const clean = U && U.cleanIssuedRec ? U.cleanIssuedRec(r) : r;
        if (clean && clean.id && !this.list.some((x) => x.id === clean.id)) {
          await DB().put('issued', clean);
          n++;
        }
      }
      await this.load();
      return n;
    },

    /** Lần lập PXK gần nhất (theo số lớn nhất) của 1 công ty. */
    lastPxk(cid) {
      let best = null;
      this.list.forEach((r) => {
        if (r.kind === 'pxk' && r.cid === cid && (!best || r.pxkTo > best.pxkTo)) best = r;
      });
      return best;
    },
    /** Số BKLS gần nhất (theo thời gian lập) của 1 công ty. */
    lastBkls(cid) {
      return this.list.find((r) => r.kind === 'bkls' && r.cid === cid) || null;
    },
    /**
     * "010/2026/BKLS" → "011/2026/BKLS" (giữ độ rộng số, chỉ tăng số đầu tiên).
     * Sang năm mới (năm trong số cũ khác năm hiện tại theo giờ Việt Nam) thì đánh lại từ đầu: "099/2026/BKLS" → "001/2027/BKLS".
     * now: thời điểm tính năm (mặc định là bây giờ) — truyền ngày cố định để kiểm thử.
     */
    nextBklsNo(so, now) {
      const m = String(so || '').match(/^(\D*)(\d+)(.*)$/);
      if (!m) return '';
      const y = m[3].match(/^(\D+)(\d{4})(?!\d)/),
        cur = vnYear(now);
      if (y && Number(y[2]) !== cur) return m[1] + '1'.padStart(m[2].length, '0') + y[1] + cur + m[3].slice(y[0].length);
      return m[1] + String(Number(m[2]) + 1).padStart(m[2].length, '0') + m[3];
    },
    vnYear,

    /** Chứng từ đã lập thuộc phạm vi công ty đang xem (quy tắc 36). Bản ghi cũ chưa có cid vẫn hiện (không giấu dữ liệu). */
    scoped(key) {
      const scope = HAK.Auth && HAK.Auth.scopeIds ? HAK.Auth.scopeIds(key || 'archive') : null;
      return scope ? this.list.filter((r) => !r.cid || scope.indexOf(r.cid) >= 0) : this.list;
    },
    /** Xung đột khi lập PXK: dải số chồng lên lần trước (cùng công ty) / cùng đợt đã lập PXK rồi. */
    checkPxk(o) {
      const out = [];
      this.list.forEach((r) => {
        if (r.kind !== 'pxk') return;
        if (r.cid === o.cid && o.from <= r.pxkTo && o.to >= r.pxkFrom) out.push({ rec: r, why: 'overlap' });
        else if (r.type === o.type && r.batch === o.batch && r.cid === o.cid) out.push({ rec: r, why: 'again' });
      });
      return out;
    },
    /** Xung đột khi lập BKLS: số BKLS đã dùng cho đợt khác (cùng công ty). */
    checkBkls(o) {
      const out = [];
      const want = normalizeBklsNo(o.so);
      if (!want) return out;
      this.list.forEach((r) => {
        if (
          r.kind === 'bkls' &&
          r.cid === o.cid &&
          normalizeBklsNo(r.soBkls) === want &&
          !(r.type === o.type && (r.batch === o.batch || (o.batches || []).includes(r.batch)))
        )
          out.push({ rec: r, why: 'sameNo' });
      });
      return out;
    },
    /**
     * Số BKLS (cùng công ty) dùng cho nhiều LẦN LẬP khác nhau. Một lần lập BKLS gộp nhiều đợt ghi nhiều dòng
     * cùng issueId → chỉ là một lần, không báo trùng. Dòng cũ chưa có issueId: mỗi dòng là một lần.
     * @returns {Array<Array<object>>} mỗi phần tử là các dòng của một số BKLS bị dùng lại
     */
    bklsDupGroups(list) {
      const bk = new Map();
      for (const r of list || this.list) {
        const no = r.kind === 'bkls' && normalizeBklsNo(r.soBkls);
        if (!no) continue;
        const k = r.cid + '|' + no;
        (bk.get(k) || bk.set(k, []).get(k)).push(r);
      }
      return [...bk.values()].filter((l) => new Set(l.map((r) => r.issueId || r.id)).size > 1);
    },
  };

  HAK.Batches = Batches;
  HAK.Issued = Issued;
})(window);
