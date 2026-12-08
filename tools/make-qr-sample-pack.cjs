/* Gói mẫu A4 để KCS in và quét bằng điện thoại (dữ liệu GIẢ, không chứng từ thật).
   Dùng đúng mã sản phẩm app/js/bkls.js (Chromium nạp bằng Playwright) để xuất Word; LibreOffice đổi sang PDF; pdftoppm dựng ảnh 300 dpi
   rồi giải mã QR bằng bộ giải mã độc lập (tests/helpers) để lập bảng "kỳ vọng" cho từng trang. Không thay thế quét giấy bằng điện thoại.
   Cách chạy: node tools/make-qr-sample-pack.cjs <thư mục đầu ra> */
const { chromium } = require('playwright');
const fs = require('node:fs'),
  path = require('node:path'),
  cp = require('node:child_process'),
  crypto = require('node:crypto');
const { scanGray } = require('../tests/helpers/qr-raster.cjs');
const APP = path.join(__dirname, '../app/');
const out = path.resolve(process.argv[2] || 'mau-a4-qr');
fs.mkdirSync(out, { recursive: true });

const trips = (n) =>
  Array.from({ length: n }, (_, i) => ({
    ngayCanDate: new Date(Date.UTC(2026, 2, 2 + i)),
    bienSoRaw: '51C-1000' + i,
    tenTaiXe: 'Tài xế ' + (i + 1),
    klHangKg: 20000 + i * 500,
  }));
const CASES = [
  {
    id: 'M1',
    ten: 'Bản tổng — dùng cấu hình (công ty A)',
    scope: 'total',
    n: 3,
    so: 'BKLS-2026-0101',
    g: {
      tenChu: 'CÔNG TY TNHH LÂM SẢN MẪU A',
      mstChu: '0300000001',
      diaChiChu: 'Số 12, đường Trần Phú, phường 3, thành phố Đông Hà, tỉnh Quảng Trị',
      product: 'Gỗ keo',
      nguonGoc: 'Rừng trồng',
      maHs: '',
    },
  },
  {
    id: 'M2',
    ten: 'Bản từng xe — dùng cấu hình (công ty A)',
    scope: 'trip',
    n: 3,
    so: 'BKLS-2026-0101',
    g: {
      tenChu: 'CÔNG TY TNHH LÂM SẢN MẪU A',
      mstChu: '0300000001',
      diaChiChu: 'Số 12, đường Trần Phú, phường 3, thành phố Đông Hà, tỉnh Quảng Trị',
      product: 'Gỗ keo',
      nguonGoc: 'Rừng trồng',
      maHs: '',
    },
  },
  {
    id: 'M3',
    ten: 'Bản tổng — dùng dữ liệu trên mẫu (cấu hình trống)',
    scope: 'total',
    n: 3,
    so: 'BKLS-2026-0102',
    g: { product: 'Gỗ keo', nguonGoc: 'Rừng trồng', maHs: '' },
  },
  {
    id: 'M4',
    ten: 'Bản từng xe — dùng dữ liệu trên mẫu (cấu hình trống)',
    scope: 'trip',
    n: 3,
    so: 'BKLS-2026-0102',
    g: { product: 'Gỗ keo', nguonGoc: 'Rừng trồng', maHs: '' },
  },
  {
    id: 'M5',
    ten: 'Bản tổng — công ty B (khác tên/địa chỉ, dấu tiếng Việt đủ loại)',
    scope: 'total',
    n: 2,
    so: 'BKLS-2026-0201',
    g: {
      tenChu: 'DOANH NGHIỆP TƯ NHÂN ĐỖ QUYÊN & CON',
      mstChu: '0300000002',
      diaChiChu: 'Thôn Nghĩa Hòa, xã Hương Thủy, huyện Phú Vang, thành phố Huế',
      product: 'Gỗ bạch đàn',
      nguonGoc: 'Rừng trồng',
      maHs: '',
    },
  },
];
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const expectText = (so, f) => 'Số BKLS: ' + so + '\nTên chủ lâm sản: ' + f.tenChu + '\nĐịa chỉ chủ lâm sản: ' + f.diaChiChu;

(async () => {
  const b = await chromium.launch();
  const page = await b.newPage();
  await page.setContent('<html><body></body></html>');
  for (const f of ['libs/jszip.min.js', 'js/util.js', 'js/bkls-assets.js', 'js/qr.js', 'js/bkls.js'])
    await page.addScriptTag({ path: APP + f });
  const rows = [];
  for (const c of CASES) {
    const r = await page
      .evaluate(
        async ({ c }) => {
          const bin = atob(HAK.BklsAssets.template),
            u = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          const lot = {
            soBkls: c.so,
            heSoBdmt: 1,
            ngayLap: '2026-03-02',
            ngayLapTheoXe: true,
            benMuaTen: 'Công ty mua mẫu',
            benMuaMst: '0300000009',
            benMuaDiaChi: 'Hà Nội',
            trips: c.trips,
          };
          const ctx = { g: c.g, snapshot: await HAK.Bkls.readSnapshot(u.buffer) };
          const blob =
            c.scope === 'total' ? await HAK.Bkls.docxTotal(u.buffer, ctx, lot) : await HAK.Bkls.docxPerVehicle(u.buffer, ctx, lot);
          const a = new Uint8Array(await blob.arrayBuffer());
          let s = '';
          for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.subarray(i, i + 8192));
          return { b64: btoa(s), snap: { tenChuLamSan: ctx.snapshot.tenChuLamSan, diaChiChuLamSan: ctx.snapshot.diaChiChuLamSan } };
        },
        { c: Object.assign({}, c, { trips: trips(c.n).map((t) => Object.assign({}, t, { ngayCanDate: t.ngayCanDate.toISOString() })) }) }
      )
      .catch(async (e) => {
        throw e;
      });
    fs.writeFileSync(path.join(out, c.id + '.docx'), Buffer.from(r.b64, 'base64'));
    c.snap = r.snap;
  }
  await b.close();
  cp.spawnSync('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', out, ...CASES.map((c) => path.join(out, c.id + '.docx'))], {
    timeout: 300000,
  });
  const strip = (l, re) =>
    String(l || '')
      .replace(re, '')
      .replace(/\s+/g, ' ')
      .trim();
  for (const c of CASES) {
    const pdf = path.join(out, c.id + '.pdf');
    const pr = path.join(out, '_' + c.id);
    cp.spawnSync('pdftoppm', ['-gray', '-r', '300', pdf, pr]);
    cp.spawnSync('pdftoppm', ['-png', '-r', '100', pdf, path.join(out, c.id + '_xem')]);
    const files = fs
      .readdirSync(out)
      .filter((x) => x.startsWith('_' + c.id + '-') && x.endsWith('.pgm'))
      .sort();
    const f = {
      tenChu: c.g.tenChu || strip(c.snap.tenChuLamSan, /^Tên chủ lâm sản\(4\):\s*/),
      diaChiChu: c.g.diaChiChu || strip(c.snap.diaChiChuLamSan, /^Địa chỉ\(6\):\s*/),
    };
    files.forEach((x, i) => {
      const buf = fs.readFileSync(path.join(out, x));
      let off = 0;
      const tok = [];
      while (tok.length < 4) {
        while (buf[off] <= 32) off++;
        let s = '';
        while (buf[off] > 32) s += String.fromCharCode(buf[off++]);
        tok.push(s);
      }
      off++;
      const so = c.scope === 'total' ? c.so : c.so + '-' + String(i + 1).padStart(4, '0');
      let got = '';
      try {
        got = scanGray({ width: +tok[1], height: +tok[2], data: buf.subarray(off) }).text;
      } catch (e) {
        got = 'LỖI: ' + e.message.split('\n')[0];
      }
      rows.push({
        mau: c.id,
        ten: c.ten,
        trang: i + 1,
        tongTrang: files.length,
        kyVong: expectText(so, f),
        mayGiaiMa: got,
        khop: got === expectText(so, f),
      });
    });
    files.forEach((x) => fs.unlinkSync(path.join(out, x)));
  }
  const lines = [
    '# Gói mẫu A4 để quét QR bằng điện thoại — dữ liệu GIẢ',
    '',
    'Sinh bởi `tools/make-qr-sample-pack.cjs` từ mã sản phẩm hiện hành. Máy giải mã (độc lập) ở bước sinh; cột “Điện thoại” để KCS điền khi quét bản giấy.',
    '',
    '| Mẫu | Trang | Nội dung QR kỳ vọng | Máy giải mã khớp | Điện thoại đọc được (KCS) | Đủ dấu tiếng Việt (KCS) | Vùng trắng không cắt (KCS) | Đúng công ty/xe (KCS) |',
    '|---|---|---|---|---|---|---|---|',
  ];
  for (const r of rows)
    lines.push(
      '| ' +
        r.mau +
        ' — ' +
        r.ten +
        ' | ' +
        r.trang +
        '/' +
        r.tongTrang +
        ' | ' +
        r.kyVong.replace(/\n/g, ' ⏎ ') +
        ' | ' +
        (r.khop ? 'KHỚP' : 'KHÔNG KHỚP') +
        ' | ☐ | ☐ | ☐ | ☐ |'
    );
  lines.push('', '## Tệp (SHA-256)', '', '| Tệp | SHA-256 |', '|---|---|');
  for (const x of fs
    .readdirSync(out)
    .filter((n) => /\.(docx|pdf)$/.test(n))
    .sort())
    lines.push('| ' + x + ' | `' + sha(fs.readFileSync(path.join(out, x))) + '` |');
  lines.push(
    '',
    'Hướng dẫn in: mở PDF, in khổ A4, tỷ lệ 100% (“Actual size”), không chọn “Fit to page”. Ghi kết quả từng ô; KCS ký ở biên bản riêng.'
  );
  fs.writeFileSync(path.join(out, 'BANG_DOI_CHIEU_QUET.md'), lines.join('\n') + '\n');
  fs.writeFileSync(path.join(out, 'ket_qua_may_giai_ma.json'), JSON.stringify(rows, null, 1));
  console.log(rows.map((r) => r.mau + ' t' + r.trang + '/' + r.tongTrang + ' ' + (r.khop ? 'KHỚP' : 'KHÔNG KHỚP')).join('\n'));
  if (rows.some((r) => !r.khop)) process.exit(1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
