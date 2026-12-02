'use strict';
/* Sổ tác vụ nền và drain khi đổi công ty / đăng xuất (TC-16 / TC-17 / TC-43): không ép thoát, không nhận việc mới khi đang drain, Lưu / Bỏ / Hủy. */
const test = require('node:test');
const assert = require('node:assert');
global.window = global;
global.HAK = {};
const T = require('../app/js/tasks.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const deferred = () => {
  let res;
  const p = new Promise((r) => (res = r));
  return { p, res };
};
test.beforeEach(() => T._reset());

test('track đăng ký và gỡ tác vụ kể cả khi lỗi; giá trị không phải promise đi qua nguyên vẹn', async () => {
  const d = deferred();
  const p = T.track('Sao lưu', () => d.p);
  assert.deepEqual(
    T.list().map((t) => t.name),
    ['Sao lưu']
  );
  d.res(5);
  assert.equal(await p, 5);
  assert.equal(T.pending(), 0);
  await assert.rejects(T.track('Lỗi', () => Promise.reject(new Error('x'))));
  assert.equal(T.pending(), 0);
  assert.equal(
    T.track('Đồng bộ', () => 7),
    7
  );
  assert.throws(() =>
    T.track('Ném', () => {
      throw new Error('y');
    })
  );
  assert.equal(T.pending(), 0);
});
test('drain khi rảnh: ok; từ đó chặn việc mới (TASK_BUSY) tới khi endDrain', async () => {
  assert.equal(await T.drain({ action: 'đổi công ty' }), 'ok');
  assert.equal(T.draining, true);
  await assert.rejects(
    T.track('Mới', () => Promise.resolve()),
    (e) => e.code === 'TASK_BUSY'
  );
  T.endDrain();
  assert.equal(await T.track('Mới', () => Promise.resolve(1)), 1);
});
test('drain chờ tác vụ đang chạy xong rồi mới ok (không bỏ rơi việc đang commit)', async () => {
  const d = deferred();
  T.track('Nhập Excel', () => d.p);
  const r = T.drain({ pollMs: 5, timeoutMs: 5000 });
  await sleep(30);
  assert.equal(T.pending(), 1, 'tác vụ vẫn còn, drain chưa trả');
  d.res();
  assert.equal(await r, 'ok');
});
test('quá hạn: hỏi người dùng; Hủy → cancelled, tác vụ KHÔNG bị ngắt, nhận việc lại; Đợi tiếp → ok khi xong', async () => {
  const d = deferred();
  T.track('OCR', () => d.p);
  let seen;
  const r1 = await T.drain({ pollMs: 5, timeoutMs: 20, ask: async (s) => ((seen = s), 'cancel') });
  assert.equal(r1, 'cancelled');
  assert.equal(seen.kind, 'tasks');
  assert.equal(seen.tasks[0].name, 'OCR');
  assert.equal(T.pending(), 1, 'không ép dừng');
  assert.equal(T.draining, false, 'hủy → làm việc bình thường');
  let asked = 0;
  const r2 = T.drain({ pollMs: 5, timeoutMs: 20, ask: async () => (++asked, 'wait') });
  await sleep(80);
  d.res();
  assert.equal(await r2, 'ok');
  assert.ok(asked >= 1);
});
test('biểu mẫu chưa lưu: Hủy ở lại; Bỏ tiếp tục và gọi discard; Lưu thành công tiếp tục, Lưu thất bại ở lại (không mất dữ liệu)', async () => {
  let discarded = 0,
    saved = 0,
    saveOk = true;
  T.registerDirty(() => ({ label: 'Hợp đồng HD-1', save: async () => (++saved, saveOk), discard: () => ++discarded }));
  assert.equal(await T.drain({ ask: async () => 'cancel' }), 'cancelled');
  assert.equal(T.draining, false);
  assert.equal(await T.drain({ ask: async () => 'discard' }), 'ok');
  assert.equal(discarded, 1);
  T.endDrain();
  assert.equal(await T.drain({ ask: async () => 'save' }), 'ok');
  assert.equal(saved, 1);
  T.endDrain();
  saveOk = false;
  assert.equal(await T.drain({ ask: async () => 'save' }), 'cancelled', 'lưu không xong → ở lại');
  assert.equal(T.draining, false);
});
test('bọc hàm công khai: theo dõi tác vụ; khi đang drain trả TASK_BUSY (async: Promise bị từ chối)', async () => {
  const d = deferred();
  HAK.Backup = { saveAll: async () => d.p, saveMonth: () => 'sync' };
  T.install();
  const p = HAK.Backup.saveAll();
  assert.equal(T.pending(), 1);
  d.res('xong');
  assert.equal(await p, 'xong');
  assert.equal(T.pending(), 0);
  assert.equal(HAK.Backup.saveMonth(), 'sync', 'hàm đồng bộ đi qua nguyên vẹn');
  await T.drain();
  await assert.rejects(HAK.Backup.saveAll(), (e) => e.code === 'TASK_BUSY');
  T.endDrain();
});

test('hai yêu cầu đổi ngữ cảnh không thể cùng nắm quyền drain', async () => {
  const task = deferred();
  T.track('Đọc Excel', () => task.p);
  const first = T.drain({ pollMs: 5 });
  assert.equal(await T.drain(), 'cancelled');
  assert.equal(T.draining, true);
  task.res();
  assert.equal(await first, 'ok');
});

test('chỉ bỏ biểu mẫu sau khi drain thành công; lỗi hộp thoại không khóa app', async () => {
  const task = deferred();
  let discarded = 0;
  T.registerDirty(() => ({ label: 'Hồ sơ chưa lưu', discard: () => ++discarded }));
  T.track('Xuất Word', () => task.p);
  assert.equal(await T.drain({ pollMs: 1, timeoutMs: 0, ask: (state) => (state.kind === 'dirty' ? 'discard' : 'cancel') }), 'cancelled');
  assert.equal(discarded, 0);
  task.res();
  assert.equal(
    await T.drain({
      ask: async () => {
        throw Error('dialog');
      },
    }),
    'cancelled'
  );
  assert.equal(T.draining, false);
  assert.equal(await T.drain({ ask: async () => 'discard' }), 'ok');
  assert.equal(discarded, 1);
});
