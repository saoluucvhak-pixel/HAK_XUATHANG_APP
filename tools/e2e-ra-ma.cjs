/* E2E: các lỗi tìm thấy khi rà toàn bộ mã — bỏ phiếu cân qua chuyển hình thức / mở lại app, phạm vi đang xem nhiều đợt, xe trả về trùng số,
 * nguồn gốc BKLS theo hợp đồng, tổng thuế còn nợ trong Excel, nút xóa ở Lưu trữ, kiểm tra sức khỏe. Chạy: node tools/e2e-ra-ma.cjs */
const { chromium } = require('playwright');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const XLSX = require('../app/libs/xlsx.full.min.js');
const APP = 'file://' + path.resolve(__dirname, '../app/index.html');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-rama-'));
const failures = [];
const check = (c, m, got) => {
  console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || got === undefined ? '' : ' — nhận: ' + JSON.stringify(got)));
  if (!c) failures.push(m);
};
const H = ['Số phiếu', 'Biển số', 'Ngày giờ cân', 'Trọng lượng xe + hàng', 'Trọng lượng xe', 'Trọng lượng hàng'];
const R = (t, plate, dt, net) => [t, plate, dt, net + 10000, 10000, net];
const book = (name, rows) => {
  const wb = XLSX.utils.book_new(),
    f = path.join(dir, name);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([H, ...rows]), 'Can');
  fs.writeFileSync(f, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  return f;
};
const A = book('can1.xlsx', [
  R('1001', '43C-11111', '03/02/2026 07:00', 20000),
  R('1002', '51C-44444', '03/02/2026 07:45', 25000),
  R('2001', '43C-22222', '03/02/2026 08:45', 30000),
]);
const B = book('can2.xlsx', [R('3001', '43C-33333', '04/02/2026 07:00', 10000)]);
const C = book('can3.xlsx', [
  R('PX-01/5001', '43C-11111', '03/02/2026 07:00', 20000),
  R('PX-02/5001', '51C-44444', '03/02/2026 07:45', 25000),
  R('PX-03/6001', '43C-22222', '03/02/2026 08:45', 30000),
]);
(async () => {
  const exe = process.env.HAK_CHROMIUM || undefined;
  const browser = await chromium.launch(exe ? { executablePath: exe, args: ['--no-sandbox'] } : {});
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  let p = await ctx.newPage();
  const errs = [];
  const open = async () => {
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('dialog', (d) => d.accept());
    await p.goto(APP);
    await p.waitForFunction(() => !document.querySelector('#authGate') || document.querySelector('#auSingle, #auCos button'));
    if (await p.locator('#auSingle').isVisible()) await p.click('#auSingle');
    await p.waitForFunction(() => !document.querySelector('#authGate') || document.querySelector('#auCos button'));
    const co = p.locator('#auCos button').first();
    if (await co.isVisible()) await co.click();
    await p.locator('#authGate').waitFor({ state: 'hidden' });
    await p.waitForTimeout(900);
  };
  const go = async (h) => {
    await p.evaluate((x) => (location.hash = '#/' + x), h);
    await p.waitForTimeout(700);
  };
  const load = async (t, f) => {
    await go('file');
    await p.click('[data-ft="' + t + '"]');
    await p.setInputFiles('#fileInput', f);
    await p.waitForTimeout(1500);
  };
  const scope = (t) =>
    p.evaluate((type) => {
      const q = HAK.Pages._collect(type),
        rows = HAK.Generator.filterRows(
          HAK.App.slots[type].batches.flatMap((b) => b.ds.rows),
          q.filter
        );
      return { n: rows.length, kg: rows.reduce((a, r) => a + r.net, 0), log: q.filter.omitLog || [], returned: q.returned || [] };
    }, t);
  const toast = () => p.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.innerText).pop() || '');
  await open();

  console.log('1) Bỏ phiếu rồi chuyển hình thức');
  await load('xuatkhogui', A);
  await go('xuatkhogui');
  await p.evaluate(() => {
    const f = document.querySelector('[id^="f-xuatkhogui-ship"]');
    f.value = 'TAU A';
    f.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#btnOmit-xuatkhogui').click();
  });
  await p.waitForTimeout(600);
  await p.fill('#omitReason', 'cân thử');
  await p.locator('#omitBody input[data-key]').first().check();
  await p.click('#omitModal .modal-footer .btn-primary');
  await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector('[data-conv="xuatkhau"]').click());
  await p.waitForTimeout(1500);
  const t1 = await toast(),
    s1 = await scope('xuatkhau');
  check(/Đã chuyển 2 xe/.test(t1) && s1.n === 2 && s1.kg === 55000, 'trang đích đúng 2 xe 55 tấn như thông báo', { t1, s1 });
  check(s1.log.length === 1 && s1.log[0].reason === 'cân thử', 'trang đích giữ lý do bỏ', s1.log);

  console.log('2) Mở lại app: phiếu đã bỏ còn nguyên lý do');
  await go('xuatkhogui');
  await p.evaluate(() => document.querySelector('[id^="f-xuatkhogui-ship"]').dispatchEvent(new Event('change', { bubbles: true })));
  await p.waitForTimeout(600);
  await p.close();
  p = await ctx.newPage();
  await open();
  await go('xuatkhogui');
  const s2 = await scope('xuatkhogui');
  check(
    s2.n === 2 && s2.log.length === 1 && s2.log[0].reason === 'cân thử' && s2.log[0].kg === 20000,
    'khôi phục đủ thông tin phiếu bỏ',
    s2
  );
  await p.evaluate(() => document.querySelector('#btnOmit-xuatkhogui').click());
  await p.waitForTimeout(600);
  check((await p.locator('#omitBody tr').count()) === 3, 'hộp Bỏ phiếu cân mở được');
  await p.click('#omitModal .modal-footer .btn-primary');
  await p.waitForTimeout(500);
  const old = await p.evaluate(() => {
    HAK.Store.set('hak.draftFilter.xuatban', { omit: ['1001|43C11111|1770102000000'] });
    return true;
  });
  check(old, 'nháp kiểu cũ (chỉ có khóa) được đặt');
  await load('xuatban', A);
  await go('xuatban');
  const s2b = await scope('xuatban');
  check(s2b.n === 2 && s2b.log[0].ticket === '1001', 'nháp của bản cũ vẫn đọc được', s2b);

  console.log('3) Dùng phạm vi đang xem khi có nhiều đợt');
  await load('uythac', A);
  await load('uythac', B);
  await p.click('#btnUseScope');
  await p.waitForTimeout(900);
  const t3 = await toast(),
    s3 = await scope('uythac');
  check(/1 phiếu · 10,00 tấn/.test(t3) && s3.n === 1 && s3.kg === 10000, 'trang lập chứng từ đúng số đã báo', { t3, s3 });
  check(/can2\.xlsx/.test(await p.locator('#convNote-uythac').innerText()), 'trang ghi rõ đang lấy đợt nào');

  console.log('4) Dán số phiếu xe trả về khớp nhiều phiếu');
  await load('xuatkhogui', C);
  await go('xuatkhogui');
  await p.evaluate(() => {
    HAK.Pages._st('xuatkhogui').omit.clear();
    HAK.Pages._st('xuatkhogui').returned.clear();
    document.querySelector('#btnReturn-xuatkhogui').click();
  });
  await p.waitForTimeout(600);
  await p.fill('#retPaste', 'PX-01/5001, PX-03');
  await p.click('#retApply');
  const u = (await scope('xuatkhogui')).returned.length;
  check(u === 2, 'số khớp đúng một phiếu: đánh dấu ngay', u);
  await p.click('#retClear');
  await p.fill('#retPaste', '6001, 5001');
  await p.click('#retApply');
  const r0 = (await scope('xuatkhogui')).returned,
    amb = await p.locator('#retAmb input[data-key]').count();
  check(amb >= 2 && !r0.includes('can3.xlsx#2') && !r0.includes('can3.xlsx#3'), 'số khớp nhiều phiếu: chưa đánh dấu, hỏi lại', { r0, amb });
  await p.locator('#retAmb input[data-key="can3.xlsx#2"]').check();
  await p.click('#retAmbOk');
  const r1 = (await scope('xuatkhogui')).returned;
  check(r1.includes('can3.xlsx#2') && !r1.includes('can3.xlsx#3'), 'chỉ đánh dấu xe đã xác nhận', r1);
  await p.click('#returnModal .modal-footer .btn-primary');

  console.log('5) Hợp đồng không ghi nguồn gốc: giữ câu trên trang; tổng thuế còn nợ không bù trừ');
  await p.evaluate(async () => {
    const M = HAK.ContractModel,
      CM = HAK.CustomsModel,
      d = HAK.Catalog.core.get();
    d.customs = d.customs || [];
    [
      ['HD-NO', 100e6, 0],
      ['HD-THUA', 0, 100e6],
    ].forEach(([no, tax, paid], i) => {
      const c = M.parent({ type: 'xuatkhau', no, date: '2026-05-20', contractQty: 2000, details: [] });
      const a = M.child(c.id, { ship: 'TAU ' + no, bdmt: 1000, mt: 2000 });
      c.details.push(a);
      d.contracts.push(c);
      const k = CM.newDecl({ no: '30862970900' + i, contractId: c.id, detailId: a.id, status: 'cleared', openDate: '2026-06-01' });
      k.taxVnd = tax;
      if (paid) k.payments = [{ id: 'p1', amount: paid, date: '2026-06-02', kind: 'tax' }];
      d.customs.push(k);
    });
    await HAK.Catalog.persist();
  });
  await go('xuatkhau');
  const src = await p.evaluate(() => {
    const before = HAK.Pages._collect('xuatkhau').bklsNguonGoc,
      s = document.querySelector('[id^="f-xuatkhau-contractId"]'),
      o = [...s.options].find((x) => /HD-NO/.test(x.text));
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    const q = HAK.Pages._collect('xuatkhau');
    return { before, after: q.bklsNguonGoc, no: q.contractNo, def: HAK.PagesDocs.NGUON_GOC_DEF };
  });
  check(src.no === 'HD-NO' && src.before === src.def && src.after === src.def, 'nguồn gốc lâm sản không đổi khi chọn hợp đồng', src);
  await go('customs');
  const tax = await p.evaluate(async () => {
    await HAK.UI.needLib('exceljs');
    const o = HAK.Report.buildSheet,
      out = {};
    HAK.Report.buildSheet = function (wb, name, t, sub, cols, rows) {
      if (name === 'Tờ khai') {
        const i = cols.findIndex((c) => c.h === 'Còn phải nộp (đ)');
        out.v = rows.map((r) => r[i]);
      }
      return o.apply(this, arguments);
    };
    await Promise.race([HAK.CustomsExport.exportReport(), new Promise((r) => setTimeout(r, 4000))]);
    return out.v;
  });
  check(tax && tax.reduce((a, b) => a + b, 0) === 100e6, 'Excel tờ khai: còn phải nộp 100 triệu', tax);

  console.log('6) Lưu trữ: không có quyền / hết hạn thì nút xóa bị chặn');
  await p.evaluate(async () => {
    const cid = HAK.Auth.company(),
      data = 'raw:' + JSON.stringify({ v: 1, type: 'guikho', params: {}, rows: [{ net: 1000, plate: '43C', ticket: '1' }], custom: {} });
    await HAK.Archive.importItems(
      [1, 2, 3].map((i) => ({
        meta: {
          id: 't' + i,
          type: 'guikho',
          title: 'Hồ sơ ' + i,
          cid,
          giao: '',
          sv: 2,
          createdAt: 1,
          updatedAt: Date.now(),
          trips: 1,
          kg: 1000,
          modes: [],
          summary: {},
        },
        data,
      }))
    );
  });
  await go('archive');
  await p.evaluate(() => HAK.Archive.render());
  const count = () => p.evaluate(async () => (await HAK.Archive.list()).length);
  const twice = async (sel) => {
    const b = p.locator(sel).first();
    await p.waitForTimeout(300);
    await b.click();
    await b.click();
    await p.waitForTimeout(600);
  };
  const n0 = await count();
  for (const kind of ['Chỉ xem', 'Hết hạn giấy phép']) {
    await p.evaluate((k) => {
      if (k === 'Chỉ xem') {
        window.__auth = HAK.Auth.authorize;
        HAK.Auth.authorize = (perm) => {
          if (!HAK.Permissions.can('view', perm)) throw Object.assign(new Error('Không có quyền'), { code: 'PERMISSION_DENIED' });
        };
      } else {
        const co = HAK.Config.data.companies.find((c) => c.id === HAK.Auth.company()),
          t = HAK.License.normTax(co.tax),
          n = Math.floor(Date.now() / 1000);
        HAK.Store.set('hak.license.v1', {
          machine: 'm',
          licenses: {
            [t]: { tax: t, name: co.name, company: { MST: t, TenCty: co.name }, issuedAt: n - 9999, expiresAt: n - 86400, at: 1 },
          },
        });
      }
    }, kind);
    await twice('#archBody button[data-act="del"]');
    await twice('#archClear');
    const n = await count();
    check(n === n0, kind + ': không xóa được', n);
    await p.evaluate(() => {
      if (window.__auth) HAK.Auth.authorize = window.__auth;
      HAK.Store.remove('hak.license.v1');
    });
  }
  await twice('#archBody button[data-act="del"]');
  check((await count()) === n0 - 1, 'có quyền: thùng rác xóa 1 hồ sơ');
  await twice('#archClear');
  check((await count()) === 0, 'có quyền: xóa tất cả');

  console.log('7) Kiểm tra sức khỏe');
  const src7 = await p.evaluate(() => (HAK.ExcelTemplate && HAK.ExcelTemplate.getDefaultId()) || 'Mặc định');
  check(
    typeof src7 === 'string' && !/ExcelTemplate\.defaultId\(/.test(fs.readFileSync(path.join(__dirname, '../app/js/settings.js'), 'utf8')),
    'đọc được mẫu nhập mặc định'
  );
  check(errs.length === 0, 'không có lỗi script', errs);
  await browser.close();
  if (failures.length) {
    console.error('\n✗ Lỗi: ' + failures.length);
    process.exit(1);
  }
  console.log('\n✓ Đạt toàn bộ');
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
