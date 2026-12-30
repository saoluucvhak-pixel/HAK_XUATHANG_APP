/* Hệ số RMT → BDMT trên BKLS: đọc số kiểu Việt ("0,47") như ô 'dec'; gõ sai thì báo lỗi, không âm thầm dùng mặc định 0,468. */
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  vm = require('node:vm');

function boot() {
  const toasts = [],
    lots = [];
  const HAK = {
    App: { slots: {} },
    Config: {
      data: { general: {} },
      company: (id) => ({ id, name: 'Công ty A', bklsOwnerAddress: 'Đà Nẵng', tax: '0400000000', phone: '1', email: 'a@b' }),
      companyAttr: (c) => c.name,
      warehouse: () => null,
    },
    BklsTemplates: { choose: async () => ({ template: { id: 'form01' }, want: { totalDocx: true } }) },
    Bkls: {
      TRIP_SPLIT_OVER: 1e9,
      PDF_BATCH: 150,
      parseDMY: () => null,
      generate: async (c, lot) => {
        lots.push(lot.heSoBdmt);
        return [{ name: 'BKLS_T_tong.docx', blob: {}, needsPrint: false }];
      },
    },
    Word: { Files: { saveBlob: async () => true } },
  };
  const window = { HAK };
  const sandbox = { window, console, Set, Map, Date, JSON, Math, Promise, Number, String, isFinite };
  vm.createContext(sandbox);
  for (const file of ['excel.js', 'numfmt.js', 'pages-bkls.js'])
    vm.runInContext(fs.readFileSync(require.resolve('../app/js/' + file), 'utf8'), sandbox);
  const heSoField = { id: 'bklsHeSo', type: 'text', def: '0,468', num: 'dec' };
  const P = HAK.PagesBkls({
    HAK,
    $: () => null,
    esc: String,
    toast: (m, t) => toasts.push([t, m]),
    Loading: { show() {}, set() {}, hide() {} },
    G: () => ({ filterRows: (rows) => rows, retKey: (r) => r.idx, slug: (s) => s }),
    fmtInt: String,
    NGUON_GOC_DEF: '',
    maHsOf: () => '',
    BKLS_TYPES: {},
    BKLS_HAS_RETURNED: {},
    DOCS: { t: { title: 'T' } },
    ST: { t: {} },
    getDs: () => null,
    fid: (t, id) => id,
    SAVED: '',
    collect: () => ({}),
    confirmScope: async () => true,
    archive: async () => false,
    printInBatches: async () => {},
    fieldDef: (t, id) => (id === 'bklsHeSo' ? heSoField : null),
    setField: () => {},
  });
  return { P, toasts, lots };
}
const params = (heSo) => ({ giaoId: 'hak', bklsSoBkls: '001/2026/BKLS', bklsHeSo: heSo, filter: {} });
const src = (heSo) => ({ ds: { rows: [{ idx: 1, net: 100000, plate: '43C-111.11', dateStr: '01/12/2026' }] }, params: params(heSo) });

test('heSoOf đọc số kiểu Việt và kiểu dấu chấm; chữ / rỗng → null', () => {
  const { P } = boot();
  assert.equal(P.heSoOf('0,47'), 0.47);
  assert.equal(P.heSoOf('0.468'), 0.468);
  assert.equal(P.heSoOf('1,02'), 1.02);
  assert.equal(P.heSoOf(' 0,5 '), 0.5);
  assert.equal(P.heSoOf(''), null);
  for (const bad of ['abc', '0,4x', '0,4,7', '1.234,5', '-0,5']) assert.equal(P.heSoOf(bad), null, bad);
});

test('bklsMissing: "0,47" hợp lệ; để trống = thiếu (dùng mặc định); gõ sai / ≤ 0 = không hợp lệ', () => {
  const { P } = boot();
  const heSo = (v) => P.bklsMissing('t', params(v), false).m.find((x) => x.id === 'bklsHeSo');
  assert.equal(heSo('0,47'), undefined);
  assert.equal(heSo('1,02'), undefined);
  const blank = heSo('');
  assert.ok(blank && !blank.invalid);
  for (const bad of ['abc', '0', '0,0', '-0,5', '0,4x', '0,4,7']) {
    const x = heSo(bad);
    assert.ok(x && x.invalid, bad);
  }
});

test('Tạo BKLS với "0,47" → hệ số 0,47 (không phải 0,468 mặc định)', async () => {
  const { P, lots, toasts } = boot();
  await P.generateBkls('t', src('0,47'));
  assert.deepEqual(lots, [0.47]);
  assert.equal(
    toasts.some((t) => /mặc định/.test(t[1])),
    false
  );
});

test('Tạo BKLS với hệ số gõ sai → báo lỗi và dừng, không âm thầm dùng mặc định', async () => {
  const { P, lots, toasts } = boot();
  await P.generateBkls('t', src('0,4x'));
  assert.deepEqual(lots, []);
  assert.ok(toasts.some((t) => t[0] === 'error' && /không hợp lệ/.test(t[1])));
});

test('Tạo BKLS với hệ số để trống → vẫn dùng mặc định 0,468 và có cảnh báo (giữ hành vi cũ)', async () => {
  const { P, lots, toasts } = boot();
  await P.generateBkls('t', src(''));
  assert.deepEqual(lots, [0.468]);
  assert.ok(toasts.some((t) => /mặc định 0,468/.test(t[1])));
});
