/* BKLS Mẫu số 01 Thông tư 65/2026/TT-BNNMT: chạy song song mẫu cũ, mục 4.4 dăm gỗ, khối lượng kg đúng số cân. */
const test = require('node:test'),
  assert = require('node:assert/strict'),
  vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const JSZip = require('../app/libs/jszip.min.js');
const load = () => {
  const ctx = {
    console,
    JSZip,
    Blob,
    setTimeout,
    TextEncoder,
    Uint8Array,
    HAK: { DB: { getAll: async () => [{ id: 'tai-len', name: 'Mẫu riêng' }] } },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ['util', 'bkls', 'bkls-form65', 'bkls-templates'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/js', f + '.js'), 'utf8'), ctx);
  return ctx.HAK;
};
const HAK = load();
const g = {
  tenChu: 'Công ty TNHH A & B',
  mstChu: '0000000000',
  diaChiChu: 'Xã X',
  dienThoaiChu: '0900000000',
  email: 'a@vidu.vn',
  xuatKhoTai: 'Kho dăm 1',
  noiDen: 'Cảng C',
  nguonGoc: 'Gỗ keo rừng trồng',
  contractNo: '01/2027/HĐ',
  product: 'Dăm gỗ keo xuất khẩu',
  maHs: '4401220090',
};
const trip = (kg, plate, day) => ({ klHangKg: kg, bienSoRaw: plate, ngayCanDate: HAK.Bkls.parseDMY(day), tenTaiXe: '', donViVc: '' });
const lot = (o) => ({
  soBkls: '001/2027/BKLS',
  heSoBdmt: 0.468,
  ngayLapTheoXe: true,
  listTrips: true,
  benMuaTen: 'Công ty TNHH M',
  benMuaMst: '1111111111',
  benMuaDiaChi: 'Phường Z',
  trips: [trip(25345, '43C-00001', '16/01/2027'), trip(26020, '43C-00002', '17/01/2027')],
  ...o,
});
const textOf = async (raw) => {
  const xml = await (await JSZip.loadAsync(raw)).file('word/document.xml').async('string');
  return xml
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&');
};
const ALL = { totalDocx: true, totalPdf: true, tripDocx: true, tripPdf: true };

test('Danh sách mẫu: giữ nguyên mẫu cũ, thêm mẫu Thông tư 65/2026', async () => {
  const list = await HAK.BklsTemplates.list();
  assert.deepEqual(
    Array.from(list, (x) => x.id),
    ['legacy', 'form01', 'form65', 'tai-len']
  );
});

test('Bản tổng và từng xe: đúng số, kg đúng số cân, không RMT/BDMT, không mã QR', async () => {
  const tpl = (await HAK.BklsTemplates.list()).find((x) => x.id === 'form65');
  const out = await HAK.Bkls.generate({ template: tpl, g }, lot({ phieuXuatKho: 'PXK000101 đến PXK000102' }), ALL, 'BKLS');
  assert.deepEqual(
    Array.from(out, (o) => [o.key, o.name, o.needsPrint]),
    [
      ['totalDocx', 'BKLS_tong.docx', false],
      ['totalPdf', 'BKLS_tong.docx', true],
      ['tripDocx', 'BKLS_xe_0001.docx', false],
      ['tripPdf', 'BKLS_xe_0001.docx', true],
      ['tripDocx', 'BKLS_xe_0002.docx', false],
      ['tripPdf', 'BKLS_xe_0002.docx', true],
    ]
  );
  const raw = await out[0].blob.arrayBuffer(),
    total = await textOf(raw),
    one = await textOf(await out[2].blob.arrayBuffer());
  assert.match(total, /Số\(1\): 001\/2027\/BKLS\n/);
  assert.match(total, /\n51\.365\n/);
  assert.match(total, /Theo danh sách tại mục 5/);
  assert.match(total, /02 ngày, từ ngày 16 tháng 01 năm 2027 đến ngày 17 tháng 01 năm 2027/);
  assert.match(total, /Phiếu xuất kho kiêm vận chuyển nội bộ số PXK000101 đến PXK000102; Bảng kê lâm sản chi tiết từng xe:/);
  assert.match(total, /\+ BKLS số: 001\/2027\/BKLS-0002, KL: 26\.020 kg, số xe: 43C-00002/);
  assert.match(one, /Số\(1\): 001\/2027\/BKLS-0001\n/);
  assert.match(one, /\n25\.345\nkg\n/);
  assert.match(one, /phương tiện: 43C-00001/);
  assert.doesNotMatch(one, /43C-00002|\+ BKLS/);
  for (const t of [total, one]) {
    assert.match(t, /Công ty TNHH A & B/);
    assert.match(t, /Địa chỉ nơi lưu giữ lâm sản: Kho dăm 1/);
    assert.match(t, /4\.4\. Ván lạng, ván bóc; dăm gỗ/);
    assert.match(t, /Dăm gỗ keo lai xuất khẩu\nGỗ keo lai\nAcacia mangium × Acacia auriculiformis\n/);
    assert.match(t, /XÁC NHẬN CỦA CƠ QUAN CÓ THẨM QUYỀN\(20\)\nVào sổ số: …\/…/);
    assert.doesNotMatch(t, /RMT|BDMT|Mã HS|0900000000|undefined|null|NaN/);
  }
  assert.equal((await JSZip.loadAsync(raw)).file(/media\//).length, 0);
});

test('Tên khoa học: ô nhập được ưu tiên; loài khác không tự gán tên keo lai', () => {
  const sci = (o) => HAK.BklsForm65.scientificName({ ...g, ...o });
  assert.equal(sci({ tenKhoaHoc: ' Acacia  mangium ' }), 'Acacia mangium');
  assert.equal(sci({ product: '' }), HAK.BklsForm65.TEN_KHOA_HOC);
  assert.equal(sci({ product: 'Dăm gỗ bạch đàn' }), '');
  assert.equal(sci({ product: 'Dăm gỗ keo lá tràm' }), '');
  const ten = (product) => HAK.BklsForm65.values({ g: { ...g, product } }, lot(), null, 'x').tenHang;
  assert.equal(ten('Dăm gỗ keo lai PEFC'), 'Dăm gỗ keo lai PEFC');
  assert.equal(ten(''), 'Dăm gỗ keo lai');
  assert.equal(ten('Dăm gỗ bạch đàn'), 'Dăm gỗ bạch đàn');
});

test('Thiếu dữ liệu thì để dấu chấm; danh sách xe dài thì không tự ghi tổng số tờ', async () => {
  const empty = await textOf(
    await HAK.BklsForm65.render({ g: {} }, { soBkls: '', listTrips: false, trips: [{ klHangKg: 1000.5 }] }, null, '')
  );
  assert.match(empty, /Tên chủ lâm sản\(4\): …/);
  assert.match(empty, /\n1\.000,5\n/);
  assert.match(empty, /… ngày, từ ngày … tháng/);
  assert.doesNotMatch(empty, /undefined|null|NaN/);
  const many = lot({ trips: Array.from({ length: 30 }, (_, i) => trip(20000, '43C-' + i, '16/01/2027')) });
  assert.equal(HAK.BklsForm65.values({ g }, many, null, 'x', true).tongTo, '');
  assert.equal(HAK.BklsForm65.values({ g }, many, many.trips[0], 'x').tongTo, '02');
  await HAK.BklsForm65.blank();
});

test('Chỉ in bản tổng: hồ sơ kèm theo là phiếu xuất kho, không kê BKLS chi tiết', async () => {
  const tpl = (await HAK.BklsTemplates.list()).find((x) => x.id === 'form65');
  const [o] = await HAK.Bkls.generate({ template: tpl, g }, lot(), { totalDocx: true }, 'BKLS');
  const t = await textOf(await o.blob.arrayBuffer());
  assert.match(t, /5\. Hồ sơ kèm theo \(nếu có\): Phiếu xuất kho kiêm vận chuyển nội bộ\.\n/);
  assert.match(t, /phương tiện: Theo phiếu xuất kho kèm theo\n/);
  assert.doesNotMatch(t, /\+ BKLS|chi tiết từng xe|Hợp đồng số/);
});

test('Số phiếu xuất kho: đúng công ty, đúng đợt, đủ cả đợt; lọc một phần thì không ghi số', () => {
  const rec = (o) => ({ kind: 'pxk', cid: 'a', type: 'xuatkhau', batch: 'd1', at: 1, pxkFrom: 101, pxkTo: 103, ...o });
  const journal = [
    rec({}),
    rec({ at: 2, pxkFrom: 201, pxkTo: 203 }),
    rec({ batch: 'd2', pxkFrom: 301, pxkTo: 301 }),
    rec({ cid: 'b', at: 9 }),
  ];
  const so = (parts, o) => HAK.BklsForm65.pxkNumbers(journal, { cid: 'a', type: 'xuatkhau', parts, ...o });
  assert.equal(so([{ batch: 'd1', trips: 3 }]), 'PXK000201 đến PXK000203');
  assert.equal(
    so([
      { batch: 'd1', trips: 3 },
      { batch: 'd2', trips: 1 },
    ]),
    'PXK000201 đến PXK000203; PXK000301'
  );
  assert.equal(so([{ batch: 'd1', trips: 2 }]), '');
  assert.equal(so([{ batch: 'd3', trips: 3 }]), '');
  assert.equal(so([{ batch: 'd1', trips: 3 }], { type: 'uythac' }), '');
  assert.equal(so([]), '');
});
