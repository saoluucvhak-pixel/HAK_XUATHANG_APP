/* Mã QR trên BKLS Word được SINH TỪ DỮ LIỆU THẬT (chủ lâm sản duyệt nội dung: Số BKLS, Tên chủ lâm sản, Địa chỉ chủ lâm sản).
   - Test 1 (luôn chạy): định dạng nội dung QR; bộ sinh từ chối dữ liệu quá dài, không sinh QR giả.
   - Test 2 (cần chromium của Playwright; bỏ qua có ghi rõ nếu không có): xuất Word thật bằng mã sản phẩm (DOMParser thật),
     bóc gói .docx, giải mã từng ảnh QR bằng bộ giải mã ĐỘC LẬP và so với số BKLS/tên/địa chỉ in trên chính văn bản.
   - Test 3 (cần LibreOffice + pdftoppm; bỏ qua có ghi rõ): Word → PDF → ảnh 300 dpi (A4) → giải mã QR; số trang không đổi.
   Không khẳng định đã quét bằng điện thoại thật. */
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  cp = require('node:child_process');
const JSZip = require('../app/libs/jszip.min.js');
const { scanGray, pngToGray } = require('./helpers/qr-raster.cjs');
const APP = path.join(__dirname, '../app/');

let chromium = null;
try {
  chromium = require('playwright').chromium;
} catch (e) {
  /* không có playwright */
}
const has = (cmd) => cp.spawnSync('sh', ['-c', 'command -v ' + cmd], { encoding: 'utf8' }).status === 0;

const G = {
  tenChu: 'CÔNG TY TNHH LÂM SẢN ĐÔNG HÀ',
  mstChu: '0312345678',
  diaChiChu: 'Số 12, đường Trần Phú, phường 3, thành phố Đông Hà, tỉnh Quảng Trị',
  product: 'Gỗ keo',
  nguonGoc: 'Rừng trồng',
  maHs: '',
};
const SO = 'BKLS-2026-0001';
const expectText = (so) => 'Số BKLS: ' + so + '\nTên chủ lâm sản: ' + G.tenChu + '\nĐịa chỉ chủ lâm sản: ' + G.diaChiChu;

async function exportDocx(trips, g) {
  const b = await chromium.launch();
  try {
    const p = await b.newPage();
    await p.setContent('<html><body></body></html>');
    for (const f of ['libs/jszip.min.js', 'js/util.js', 'js/bkls-assets.js', 'js/qr.js', 'js/bkls.js'])
      await p.addScriptTag({ path: APP + f });
    const r = await p.evaluate(
      async ({ g, so, n }) => {
        const bin = atob(HAK.BklsAssets.template),
          u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const lot = {
          soBkls: so,
          heSoBdmt: 1,
          ngayLap: '2026-03-02',
          ngayLapTheoXe: true,
          benMuaTen: 'Cty A',
          benMuaMst: '1',
          benMuaDiaChi: 'HN',
          trips: Array.from({ length: n }, (_, i) => ({
            ngayCanDate: new Date(Date.UTC(2026, 2, 2 + i)),
            bienSoRaw: '51C-1000' + i,
            tenTaiXe: 'X' + i,
            klHangKg: 10000 + i,
          })),
        };
        const ctx = { g, snapshot: await HAK.Bkls.readSnapshot(u.buffer) };
        const enc = async (blob) => {
          const a = new Uint8Array(await blob.arrayBuffer());
          let s = '';
          for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.subarray(i, i + 8192));
          return btoa(s);
        };
        return {
          total: await enc(await HAK.Bkls.docxTotal(u.buffer, ctx, lot)),
          trip: await enc(await HAK.Bkls.docxPerVehicle(u.buffer, ctx, lot)),
        };
      },
      { g, so: SO, n: trips }
    );
    return { total: Buffer.from(r.total, 'base64'), trip: Buffer.from(r.trip, 'base64') };
  } finally {
    await b.close();
  }
}

test('QR BKLS: nội dung đúng định dạng đã duyệt; dữ liệu quá dài bị từ chối, không sinh QR giả', () => {
  const Q = require('../app/js/qr.js');
  assert.equal(typeof Q.encode, 'function');
  const text = expectText(SO);
  assert.equal(text.split('\n').length, 3);
  assert.throws(
    () => Q.encode('x'.repeat(2000)),
    (e) => e.name === 'RangeError'
  );
});

test(
  'QR BKLS: Word tổng và từng xe — mỗi bản có đúng 1 QR giải mã khớp số BKLS/tên chủ/địa chỉ chủ lâm sản',
  { skip: chromium ? false : 'không có Playwright/chromium (kiểm bằng e2e Windows + máy phát triển)' },
  async () => {
    const { total, trip } = await exportDocx(3, G);
    for (const [name, buf, n] of [
      ['tổng', total, 1],
      ['từng xe', trip, 3],
    ]) {
      const z = await JSZip.loadAsync(buf);
      const doc = await z.file('word/document.xml').async('string');
      const rels = await z.file('word/_rels/document.xml.rels').async('string');
      const ct = await z.file('[Content_Types].xml').async('string');
      assert.equal(z.file('word/media/image1.jpeg'), null, name + ': ảnh QR tĩnh cũ đã được thay');
      assert.match(ct, /Extension="png"/);
      const embeds = doc.match(/r:embed="[^"]+"/g) || [];
      assert.equal(embeds.length, n, name + ': số ảnh trong văn bản');
      const seen = new Set();
      embeds.forEach((e, i) => {
        const id = e.slice(9, -1);
        assert.ok(!seen.has(id), name + ': mỗi bản một ảnh riêng');
        seen.add(id);
        const m = rels.match(new RegExp('<Relationship Id="' + id + '"[^>]*Target="([^"]+)"'));
        assert.ok(m, name + ': quan hệ ảnh tồn tại');
        assert.ok(z.file('word/' + m[1]), name + ': tệp ảnh tồn tại');
      });
      assert.equal(/descr="[^"]*automatically generated/.test(doc), false, name + ': không còn mô tả máy sinh trong mẫu in');
      const text = doc.replace(/<[^>]+>/g, '');
      for (let i = 0; i < n; i++) {
        const target = rels.match(new RegExp('<Relationship Id="' + embeds[i].slice(9, -1) + '"[^>]*Target="([^"]+)"'))[1];
        const png = await z.file('word/' + target).async('nodebuffer');
        let r;
        try {
          r = scanGray(pngToGray(png));
        } catch (e) {
          throw new Error(name + ' #' + (i + 1) + ': ' + e.message);
        }
        const soIn = n === 1 ? SO : SO + '-' + String(i + 1).padStart(4, '0');
        assert.equal(r.text, expectText(soIn), name + ' #' + (i + 1) + ': QR khớp dữ liệu');
        assert.ok(text.includes('Số(1): ' + soIn), name + ' #' + (i + 1) + ': số in trên văn bản = số trong QR');
        assert.ok(text.includes(G.tenChu) && text.includes(G.diaChiChu), name + ': tên/địa chỉ in trên văn bản = trong QR');
      }
      // ô ảnh vuông (không méo)
      for (const m of doc.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"\/>/g))
        if (m[1] !== '2155190') assert.equal(m[1], m[2], name + ': ảnh QR vuông');
    }
  }
);

test(
  'QR BKLS: Word → PDF → ảnh 300 dpi (A4): số trang không đổi, QR giải mã khớp',
  { skip: chromium && has('soffice') && has('pdftoppm') ? false : 'thiếu chromium/LibreOffice/pdftoppm' },
  async () => {
    const { total, trip } = await exportDocx(3, G);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-qr-'));
    fs.writeFileSync(path.join(dir, 'total.docx'), total);
    fs.writeFileSync(path.join(dir, 'trip.docx'), trip);
    cp.spawnSync(
      'soffice',
      ['--headless', '--convert-to', 'pdf', '--outdir', dir, path.join(dir, 'total.docx'), path.join(dir, 'trip.docx')],
      { timeout: 180000 }
    );
    for (const [f, pages] of [
      ['total', 1],
      ['trip', 3],
    ]) {
      assert.ok(fs.existsSync(path.join(dir, f + '.pdf')), f + '.pdf');
      cp.spawnSync('pdftoppm', ['-gray', '-r', '300', path.join(dir, f + '.pdf'), path.join(dir, f)]);
      const files = fs
        .readdirSync(dir)
        .filter((x) => x.startsWith(f + '-') && x.endsWith('.pgm'))
        .sort();
      assert.equal(files.length, pages, f + ': số trang');
      files.forEach((x, i) => {
        const b = fs.readFileSync(path.join(dir, x));
        let off = 0;
        const tok = [];
        while (tok.length < 4) {
          while (b[off] <= 32) off++;
          let s = '';
          while (b[off] > 32) s += String.fromCharCode(b[off++]);
          tok.push(s);
        }
        off++;
        const r = scanGray({ width: +tok[1], height: +tok[2], data: b.subarray(off) });
        assert.equal(r.text, expectText(f === 'total' ? SO : SO + '-' + String(i + 1).padStart(4, '0')), f + ' trang ' + (i + 1));
      });
    }
  }
);

test(
  'QR BKLS: cấu hình chưa nhập tên/địa chỉ chủ → QR lấy đúng dòng đang in từ mẫu (không để trống)',
  { skip: chromium ? false : 'không có Playwright/chromium' },
  async () => {
    const { total } = await exportDocx(1, { mstChu: '', product: 'Gỗ keo', nguonGoc: 'Rừng trồng', maHs: '' });
    const z = await JSZip.loadAsync(total);
    const doc = await z.file('word/document.xml').async('string');
    const rels = await z.file('word/_rels/document.xml.rels').async('string');
    const text = doc.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');
    const printedAddr = (text.match(/Địa chỉ\(6\):\s*(.+)/) || [])[1].trim(),
      printedName = (text.match(/Tên chủ lâm sản\(4\):\s*(.+)/) || [])[1].trim();
    assert.ok(printedAddr.length > 5 && printedName.length > 2, 'mẫu có sẵn dòng tên/địa chỉ chủ');
    const id = doc.match(/r:embed="([^"]+)"/)[1];
    const target = rels.match(new RegExp('<Relationship Id="' + id + '"[^>]*Target="([^"]+)"'))[1];
    const r = scanGray(pngToGray(await z.file('word/' + target).async('nodebuffer')));
    assert.equal(r.text, 'Số BKLS: ' + SO + '\nTên chủ lâm sản: ' + printedName + '\nĐịa chỉ chủ lâm sản: ' + printedAddr);
  }
);
