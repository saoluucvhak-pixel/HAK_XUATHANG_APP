const { test } = require('node:test'),
  assert = require('node:assert/strict');
function fakeIdb(state) {
  // state.stores dùng chung giữa các lần "mở lại ứng dụng"; state.fail = 'abort' → giao dịch ghi kế tiếp hỏng
  const stores = state.stores;
  const db = {
    createObjectStore(n) {
      stores[n] = stores[n] || new Map();
    },
    transaction(names, mode) {
      const tx = { ops: [], aborted: false };
      tx.objectStore = (n) => ({
        get(k) {
          const rq = {};
          queueMicrotask(() => {
            rq.result = stores[n].get(k);
            rq.onsuccess && rq.onsuccess();
          });
          return rq;
        },
        getAll() {
          const rq = {};
          queueMicrotask(() => {
            rq.result = Array.from(stores[n].values());
            rq.onsuccess && rq.onsuccess();
          });
          return rq;
        },
        put(v, k) {
          tx.ops.push(() => stores[n].set(k !== undefined ? k : v.id, v));
        },
        delete(k) {
          tx.ops.push(() => stores[n].delete(k));
        },
      });
      tx.abort = () => {
        tx.aborted = true;
        setTimeout(() => tx.onabort && tx.onabort());
      };
      if (mode === 'readwrite')
        setTimeout(() => {
          if (tx.aborted) return;
          if (state.fail) {
            const f = state.fail;
            state.fail = null;
            tx.error = new Error(f);
            tx.onabort && tx.onabort();
            return;
          } // hỏng khi commit: KHÔNG áp dụng thao tác nào
          tx.ops.forEach((f) => f());
          tx.oncomplete && tx.oncomplete();
        }, 3);
      return tx;
    },
  };
  return {
    open() {
      const rq = {};
      setTimeout(() => {
        ['kv', 'batches', 'batchdata', 'issued', 'handles', 'attachments', 'bklsTemplates'].forEach((n) => {
          stores[n] = stores[n] || new Map();
        });
        rq.result = db;
        rq.onupgradeneeded && rq.onupgradeneeded({ oldVersion: 4 });
        rq.onsuccess && rq.onsuccess();
      });
      return rq;
    },
  };
}
const toasts = [];
function app(state) {
  // mỗi lần gọi = "mở lại ứng dụng" trên cùng kho IndexedDB
  global.window = global;
  global.HAK = { UI: { toast: (m, t) => toasts.push([t, m]) } };
  global.indexedDB = fakeIdb(state);
  global.navigator = global.navigator || {};
  for (const f of ['db.js', 'records.js']) {
    delete require.cache[require.resolve('../app/js/' + f)];
    require('../app/js/' + f);
  }
  return HAK;
}
const bytes = (n) => new Uint8Array(n).fill(7).buffer;
const batch = (name, extra) => Object.assign({ fileName: name, size: 10, sheet: 'S1', mapping: {}, headerRow: 1 }, extra);
const fresh = () => ({ stores: {}, fail: null });
const metaOf = (st, id) => st.stores.batches.get(id);

test('đợt mới được đóng dấu công ty đang làm việc của phiên native', async () => {
  const st = fresh(),
    H = app(st);
  H.NativeSession = { company: 'hak' };
  assert.equal(await H.Batches.save('uythac', batch('a.xlsx'), bytes(10)), true);
  assert.equal(metaOf(st, 'uythac|a.xlsx').cid, 'hak');
});
test('không có phiên native: cid = null (không gán công ty)', async () => {
  const st = fresh(),
    H = app(st);
  assert.equal(await H.Batches.save('uythac', batch('b.xlsx'), bytes(10)), true);
  assert.equal(metaOf(st, 'uythac|b.xlsx').cid, null);
});
test('đợt cũ chưa có cid KHÔNG bị tự gán sang công ty đang làm việc khi cập nhật thông số', async () => {
  const st = fresh(),
    H = app(st);
  await H.DB.getAll('batches'); // mở kho trước khi nạp dữ liệu mẫu
  st.stores.batches.set('uythac|old.xlsx', {
    id: 'uythac|old.xlsx',
    type: 'uythac',
    fileName: 'old.xlsx',
    size: 1,
    sheet: 'S1',
    addedAt: 1,
    rev: 1,
  });
  st.stores.batchdata.set('uythac|old.xlsx', bytes(4));
  H.NativeSession = { company: 'hak' };
  const [it] = await H.Batches.loadAll();
  assert.equal(it.meta.cid, undefined);
  const b = Object.assign(batch('old.xlsx'), { addedAt: 1, saved: true, rev: 1, cid: it.meta.cid || null });
  assert.equal(await H.Batches.saveMeta('uythac', b), true);
  assert.equal(metaOf(st, 'uythac|old.xlsx').cid, null);
});
test('đợt của công ty khác giữ nguyên dấu công ty khi công ty khác cập nhật thông số', async () => {
  const st = fresh(),
    H = app(st);
  await H.DB.getAll('batches'); // mở kho trước khi nạp dữ liệu mẫu
  st.stores.batches.set('uythac|dh.xlsx', {
    id: 'uythac|dh.xlsx',
    type: 'uythac',
    fileName: 'dh.xlsx',
    size: 1,
    sheet: 'S1',
    addedAt: 1,
    rev: 1,
    cid: 'dh',
  });
  st.stores.batchdata.set('uythac|dh.xlsx', bytes(4));
  H.NativeSession = { company: 'hak' };
  const b = Object.assign(batch('dh.xlsx'), { addedAt: 1, saved: true, rev: 1, cid: 'dh' });
  assert.equal(await H.Batches.saveMeta('uythac', b), true);
  assert.equal(metaOf(st, 'uythac|dh.xlsx').cid, 'dh');
});
