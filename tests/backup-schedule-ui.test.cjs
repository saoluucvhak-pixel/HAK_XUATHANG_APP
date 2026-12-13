/* Giao diện lịch tự sao lưu SQLite + dải nhắc sao lưu đã tách sang backup-schedule-ui.js (v2.28.2): thứ tự nạp, hàm thuần, HTML khối ④, backup.js chỉ còn lớp nối. */
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
global.window = global;
global.HAK = global.HAK || {};
const UI = require('../app/js/backup-schedule-ui.js');
const Sched = require('../app/js/backup-schedule.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const DAY = 864e5;

test('index.html nạp backup-schedule.js → backup-schedule-ui.js → backup.js theo đúng thứ tự', () => {
  const html = read('app/index.html');
  const pos = (f) => html.indexOf('<script src="js/' + f + '"></script>');
  assert.ok(pos('backup-schedule.js') > 0);
  assert.ok(pos('backup-schedule.js') < pos('backup-schedule-ui.js'));
  assert.ok(pos('backup-schedule-ui.js') < pos('backup.js'));
  assert.equal(html.split('js/backup-schedule-ui.js').length, 2, 'chỉ nạp một lần');
});

test('dải nhắc: không có dữ liệu / đang "để sau" → không nhắc; chưa sao lưu lần nào hoặc quá 7 ngày → nhắc', () => {
  const now = Date.UTC(2026, 11, 13, 3);
  assert.equal(UI.backupNag(false, 0, now, 0), null);
  assert.equal(UI.backupNag(true, 0, now, now - DAY / 2), null, 'bấm "để sau" chưa đủ 1 ngày');
  assert.deepEqual(UI.backupNag(true, 0, now, 0), { days: null, text: 'Chưa sao lưu toàn bộ lần nào' });
  assert.equal(UI.backupNag(true, now - 7 * DAY, now, 0), null, 'đúng 7 ngày chưa nhắc');
  assert.deepEqual(UI.backupNag(true, now - 8 * DAY, now, 0), { days: 8, text: 'Đã 8 ngày chưa sao lưu toàn bộ' });
  assert.deepEqual(UI.backupNag(true, now - 8 * DAY, now, now - DAY - 1), { days: 8, text: 'Đã 8 ngày chưa sao lưu toàn bộ' });
  assert.equal(UI.SNOOZE_KEY, 'hak.backup.snooze');
  assert.equal(UI.BK_OLD_DAYS, 7);
});

const ctxOf = (over) =>
  Object.assign(
    {
      esc: (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
      toast: () => {},
      fmtDT: () => '13/12/2026 09:00',
      sqlAvailable: () => true,
      sqlCfg: () => Sched.normalize(null),
      sqlSet: () => {},
      sqlDir: (c) => (c && c.dir) || 'D:\\HAK\\backups',
      sqlRunNow: async () => ({ path: 'D:\\HAK\\backups\\a.db', removed: [] }),
      render: () => {},
      lastKey: 'hak.backup.last',
    },
    over || {}
  );

test('khối ④: bản không dùng SQLite chỉ báo "Chỉ trên Windows", không có nút', () => {
  const html = UI.create(ctxOf({ sqlAvailable: () => false })).sqlAutoHtml();
  assert.match(html, /Chỉ trên Windows/);
  assert.ok(!html.includes('id="sqRun"'));
});

test('khối ④: hiện tần suất, số bản giữ, thư mục, lỗi gần nhất (đã thoát HTML, xuống dòng an toàn) và đủ nút', () => {
  const cfg = Sched.record({ freq: 'week', keep: 12 }, { ok: false, error: '<b>đĩa đầy</b>' }, Date.UTC(2026, 11, 13));
  const html = UI.create(ctxOf({ sqlCfg: () => Sched.normalize(cfg) })).sqlAutoHtml();
  assert.match(html, /mỗi tuần 1 bản \.db, giữ 12 bản mới nhất/);
  assert.ok(html.includes('D:\\HAK\\backups'));
  assert.ok(html.includes('&lt;b&gt;đĩa đầy&lt;/b&gt;'));
  assert.ok(!html.includes('<b>đĩa đầy</b>'));
  assert.ok(html.includes('style="overflow-wrap:anywhere;word-break:break-word;"'));
  for (const id of ['sqOn', 'sqFreq', 'sqKeep', 'sqRun']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.match(html, /<option value="week" selected>/);
});

test('backup.js chỉ còn lớp nối: không định nghĩa lại khối ④ / dải nhắc, vẫn xuất backupNag và bkBanner', () => {
  const src = read('app/js/backup.js');
  for (const def of [
    'function sqlAutoHtml(',
    'function bindSqlFolders(',
    'function bkBanner(',
    'function backupNag(',
    "'hak.backup.snooze'",
  ])
    assert.ok(!src.includes(def), def);
  assert.match(src, /HAK\.BackupScheduleUI\.create\(/);
  assert.match(src, /sched\(\)\.installBanner\(\)/);
  const ui = read('app/js/backup-schedule-ui.js');
  for (const def of ['function sqlAutoHtml(', 'function bindSqlFolders(', 'async function bkBanner(', 'function installBanner('])
    assert.ok(ui.includes(def), def);
});

test('HAK.Backup.backupNag vẫn dùng được (chuyển tiếp sang backup-schedule-ui.js)', () => {
  global.HAK.Store = global.HAK.Store || { get: (k, d) => d, set: () => {} };
  global.HAK.DB = global.HAK.DB || { status: async () => ({}), get: async () => null, put: async () => {}, del: async () => {} };
  global.HAK.UI = global.HAK.UI || { toast() {}, esc: String };
  global.crypto = global.crypto || require('node:crypto').webcrypto;
  global.document = global.document || {
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    addEventListener() {},
  };
  require('../app/js/backup-pack.js');
  delete require.cache[require.resolve('../app/js/backup.js')];
  require('../app/js/backup.js');
  const now = Date.UTC(2026, 11, 13);
  assert.deepEqual(global.HAK.Backup.backupNag(true, 0, now, 0), UI.backupNag(true, 0, now, 0));
  assert.equal(typeof global.HAK.Backup.bkBanner, 'function');
});
