/**
 * bkls-form65.js — Bảng kê lâm sản theo Mẫu số 01, Phụ lục II Thông tư 65/2026/TT-BNNMT (hiệu lực từ 15/01/2027).
 * Dùng song song với các mẫu cũ. Hàng là dăm gỗ nên chỉ thể hiện mục 4.4 (Ghi chú của mẫu: không phải thể hiện mục không có lâm sản kê khai).
 * Không in mã QR: ghi chú (3) của mẫu quy định không thể hiện khi Hệ thống truy xuất nguồn gốc lâm sản chưa áp dụng chính thức.
 * Khối lượng ghi bằng kg (mục 4.4 chỉ nhận m3/kg/ster).
 */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const DOTS = '………………';
  const TEN_KHOA_HOC = 'Acacia mangium × Acacia auriculiformis'; // keo lai
  const MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  /* Số tờ chỉ tự điền khi chắc chắn vừa 2 tờ; danh sách xe hoặc nguồn gốc dài thì để trống điền tay. */
  const MAX_LIST_2TO = 4,
    MAX_ORIGIN_2TO = 200;

  const clean = (v) =>
    String(v == null ? '' : v)
      .replace(/\s+/g, ' ')
      .trim();
  const orDots = (v) => clean(v) || DOTS;
  const isDate = (d) => d instanceof Date && !isNaN(d);
  const p2 = (n) => String(n).padStart(2, '0');
  const dateText = (d) => (isDate(d) ? 'ngày ' + p2(d.getDate()) + ' tháng ' + p2(d.getMonth() + 1) + ' năm ' + d.getFullYear() : '');
  function kgText(n) {
    const [i, f] = (Math.round((n || 0) * 100) / 100).toFixed(2).split('.');
    const le = f.replace(/0+$/, '');
    return i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (le ? ',' + le : '');
  }
  /** Hàng xuất là dăm gỗ keo lai: "Dăm gỗ keo" cũng hiểu là keo lai, trừ khi ghi rõ loài keo khác. */
  const isKeoLai = (s) => /(^|[^\p{L}])keo([^\p{L}]|$)/iu.test(s) && !/keo\s+(lá|tai|lưỡi)/iu.test(s);
  function productName(product) {
    const s = clean(product).normalize('NFC');
    if (!s) return 'Dăm gỗ keo lai';
    return isKeoLai(s) && !/keo\s+lai/iu.test(s) ? s.replace(/(^|[^\p{L}])(keo)(?=[^\p{L}]|$)/iu, '$1$2 lai') : s;
  }
  /** Tên khoa học in trên mẫu: ô nhập của trang; để trống thì keo lai lấy tên sẵn, loài khác để dấu chấm. */
  const scientificName = (g) => clean(g.tenKhoaHoc) || (isKeoLai(productName(g.product)) ? TEN_KHOA_HOC : '');

  const PHIEU_XUAT_KHO = 'Phiếu xuất kho kiêm vận chuyển nội bộ';
  /**
   * Số phiếu xuất kho kiêm vận chuyển nội bộ của phạm vi đang lập, lấy từ nhật ký chứng từ: 'PXK000101 đến PXK000120; …'.
   * parts = [{ batch, trips }]. Chỉ ghi số khi mọi đợt đều có phiếu và đủ cả đợt; lọc một phần đợt thì trả '' để không ghi thừa số.
   */
  function pxkNumbers(journal, o) {
    const pad = (n) => 'PXK' + String(n).padStart(6, '0'),
      found = (o.parts || []).map((x) =>
        (journal || [])
          .filter((r) => r.kind === 'pxk' && r.cid === o.cid && r.type === o.type && r.batch === x.batch)
          .reduce((best, r) => (!best || r.at > best.at ? r : best), null)
      );
    if (!found.length || found.some((r, i) => !r || r.pxkTo - r.pxkFrom + 1 !== o.parts[i].trips)) return '';
    return found.map((r) => pad(r.pxkFrom) + (r.pxkTo > r.pxkFrom ? ' đến ' + pad(r.pxkTo) : '')).join('; ');
  }

  /** trip = null → bản tổng. so = số BKLS in trên bản này. withTrips = lập cùng lúc cả bản từng xe → bản tổng kê BKLS chi tiết ở mục 5. */
  function values(ctx, lot, trip, so, withTrips) {
    const g = ctx.g,
      B = HAK.Bkls,
      trips = trip ? [trip] : lot.trips,
      dates = trips.map((t) => t.ngayCanDate).filter(isDate),
      first = dates.length ? new Date(Math.min.apply(null, dates)) : null,
      last = dates.length ? new Date(Math.max.apply(null, dates)) : null,
      entered = B.parseIsoDate(lot.ngayLap),
      list = !trip && withTrips && lot.listTrips && trips.length ? trips : [],
      kho = clean(g.xuatKhoTai) || clean(g.diaChiChu),
      signed = trip && lot.ngayLapTheoXe !== false ? first || entered : entered || last,
      plates = Array.from(new Set(trips.map((t) => clean(t.bienSoRaw)).filter(Boolean)));
    const tenHang = productName(g.product);
    return {
      so: clean(so),
      tenChu: clean(g.tenChu),
      mstChu: clean(g.mstChu),
      diaChiChu: clean(g.diaChiChu),
      noiLuuGiu: kho,
      tenMua: clean(lot.benMuaTen),
      mstMua: clean(lot.benMuaMst),
      diaChiMua: clean(lot.benMuaDiaChi),
      bienSo: plates.length === 1 ? plates[0] : list.length ? 'Theo danh sách tại mục 5' : trip ? '' : 'Theo phiếu xuất kho kèm theo',
      soNgay: first ? Math.round((last - first) / 86400000) + 1 : 0,
      tuNgay: dateText(first),
      denNgay: dateText(last),
      tu: kho.replace(/\.+$/, ''),
      den: clean(g.noiDen),
      tenHang,
      tenGo: isKeoLai(tenHang) ? 'Gỗ keo lai' : '',
      tenKhoaHoc: scientificName(g),
      kg: kgText(trips.reduce((s, t) => s + (t.klHangKg || 0), 0)),
      nguonGoc: clean(g.nguonGoc),
      hoSo: trip
        ? 'Hợp đồng số ' + (clean(g.contractNo) || '……………………')
        : PHIEU_XUAT_KHO + (lot.phieuXuatKho ? ' số ' + clean(lot.phieuXuatKho) : ''),
      dsXe: list.map(
        (t, i) => '+ BKLS số: ' + B.tripNo(lot.soBkls, i) + ', KL: ' + kgText(t.klHangKg) + ' kg, số xe: ' + (clean(t.bienSoRaw) || '………')
      ),
      ngayLap: dateText(signed),
      tongTo: list.length <= MAX_LIST_2TO && clean(g.nguonGoc).length <= MAX_ORIGIN_2TO ? '02' : '',
    };
  }

  /* ---------------- dựng Word ---------------- */
  const esc = (s) => HAK.Bkls.escapeXmlText(s);
  /** Chữ thường + "^(4)" = chỉ số trên. o: b đậm, i nghiêng, s cỡ chữ (nửa điểm). */
  function runs(text, o) {
    o = o || {};
    return String(text)
      .split(/(\^\(\d+\))/)
      .filter(Boolean)
      .map((part) => {
        const sup = /^\^\(\d+\)$/.test(part);
        return (
          '<w:r><w:rPr>' +
          (o.b && !sup ? '<w:b/>' : '') +
          (o.i ? '<w:i/>' : '') +
          '<w:sz w:val="' +
          (o.s || 26) +
          '"/><w:szCs w:val="' +
          (o.s || 26) +
          '"/>' +
          (sup ? '<w:vertAlign w:val="superscript"/>' : '') +
          '</w:rPr><w:t xml:space="preserve">' +
          esc(sup ? part.slice(1) : part) +
          '</w:t></w:r>'
        );
      })
      .join('');
  }
  /** o: al căn lề, ind thụt dòng đầu, sp khoảng sau, keep giữ với đoạn sau, line kẻ dưới [trái, phải]. */
  function para(content, o) {
    o = o || {};
    return (
      '<w:p><w:pPr>' +
      (o.keep ? '<w:keepNext/>' : '') +
      (o.line ? '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="000000"/></w:pBdr>' : '') +
      '<w:spacing w:before="0" w:after="' +
      (o.sp === undefined ? 80 : o.sp) +
      '" w:line="240" w:lineRule="auto"/>' +
      (o.line ? '<w:ind w:left="' + o.line + '" w:right="' + o.line + '"/>' : o.ind === 0 ? '' : '<w:ind w:firstLine="567"/>') +
      '<w:jc w:val="' +
      (o.al || 'both') +
      '"/></w:pPr>' +
      content +
      '</w:p>'
    );
  }
  const center = (text, o) => para(runs(text, o), Object.assign({ al: 'center', ind: 0, sp: 0 }, o));
  const head = (text) => para(runs(text, { b: true }), { keep: true });
  const item = (text) => para(runs(text));
  function cell(width, content, o) {
    o = o || {};
    return (
      '<w:tc><w:tcPr><w:tcW w:w="' +
      width +
      '" w:type="dxa"/>' +
      (o.span ? '<w:gridSpan w:val="' + o.span + '"/>' : '') +
      (o.merge ? '<w:vMerge' + (o.merge === 'start' ? ' w:val="restart"' : '') + '/>' : '') +
      '<w:vAlign w:val="' +
      (o.va || 'center') +
      '"/></w:tcPr>' +
      content +
      '</w:tc>'
    );
  }
  function table(widths, rows, border) {
    const b = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
      .map((n) => '<w:' + n + ' w:val="' + (border ? 'single" w:sz="4" w:space="0" w:color="000000' : 'nil') + '"/>')
      .join('');
    return (
      '<w:tbl><w:tblPr><w:tblW w:w="' +
      widths.reduce((a, x) => a + x, 0) +
      '" w:type="dxa"/><w:tblBorders>' +
      b +
      '</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' +
      widths.map((w) => '<w:gridCol w:w="' + w + '"/>').join('') +
      '</w:tblGrid>' +
      rows.map((r) => '<w:tr><w:trPr><w:cantSplit/></w:trPr>' + r + '</w:tr>').join('') +
      '</w:tbl>'
    );
  }
  const sect = (landscape) =>
    '<w:sectPr><w:type w:val="nextPage"/>' +
    (landscape ? '<w:pgSz w:w="16840" w:h="11907" w:orient="landscape" w:code="9"/>' : '<w:pgSz w:w="11907" w:h="16840" w:code="9"/>') +
    '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="' +
    (landscape ? 1134 : 1701) +
    '" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>';

  function woodTable(v) {
    const W = [624, 2200, 2400, 2500, 1500, 1600, 2700, 1048],
      S = { s: 22 },
      B = { s: 22, b: true },
      c = (i, text, o, extra) => cell(W[i], center(text, o), extra);
    return table(
      W,
      [
        c(0, 'TT', B, { merge: 'start' }) +
          c(1, 'Tên', B, { merge: 'start' }) +
          cell(W[2] + W[3], center('Tên gỗ', B), { span: 2 }) +
          cell(W[4] + W[5], center('Khối lượng và đơn vị tính', B), { span: 2 }) +
          c(6, 'Nguồn gốc^(11)', B, { merge: 'start' }) +
          c(7, 'Ghi chú', B, { merge: 'start' }),
        c(0, '', B, { merge: 'next' }) +
          c(1, '', B, { merge: 'next' }) +
          c(2, 'Tên tiếng Việt hoặc tên thương mại hoặc tên tiếng Anh', B) +
          c(3, 'Tên khoa học^(9)', B) +
          c(4, 'Khối lượng', B) +
          cell(W[5], center('Đơn vị tính', B) + center('(m³/kg/ster)', S)) +
          c(6, '', B, { merge: 'next' }) +
          c(7, '', B, { merge: 'next' }),
        W.map((w, i) => c(i, String(i + 1), { s: 16, i: true })).join(''),
        c(0, '1', S) +
          c(1, v.tenHang, S) +
          c(2, v.tenGo || '………', S) +
          c(3, v.tenKhoaHoc || '………', { s: 22, i: true }) +
          c(4, v.kg, S) +
          c(5, 'kg', S) +
          c(6, v.nguonGoc || '………', S) +
          c(7, '', S),
        cell(W[0] + W[1], center('Tổng^(16):', B), { span: 2 }) +
          c(2, '', S) +
          c(3, '', S) +
          c(4, v.kg, B) +
          c(5, 'kg', B) +
          c(6, '', S) +
          c(7, '', S),
      ],
      true
    );
  }

  function documentXml(v) {
    const header = table(
      [3515, 5557],
      [
        cell(
          3515,
          center(v.tenChu ? v.tenChu.toUpperCase() : DOTS, { b: true, s: 24 }) +
            para('', { line: 900, al: 'center', sp: 100 }) +
            center('Số^(1): ' + (v.so || '……/……/BKLS')),
          { va: 'top' }
        ) +
          cell(
            5557,
            center('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { b: true, s: 23 }) +
              center('Độc lập - Tự do - Hạnh phúc', { b: true }) +
              para('', { line: 1300, al: 'center', sp: 100 }) +
              center('Tờ số^(2): ' + (v.tongTo ? '01' : '………') + '   Tổng số tờ: ' + (v.tongTo || '………'), { i: true }),
            { va: 'top' }
          ),
      ]
    );
    const ngay = v.soNgay
      ? p2(v.soNgay) + ' ngày, từ ' + v.tuNgay + ' đến ' + v.denNgay + '.'
      : '… ngày, từ ngày … tháng … năm … đến ngày … tháng … năm …';
    const sign = table(
      [7286, 7286],
      [
        cell(
          7286,
          center('…, ngày … tháng … năm …', { i: true }) +
            center('XÁC NHẬN CỦA CƠ QUAN CÓ THẨM QUYỀN^(20)', { b: true }) +
            center('Vào sổ số: …/…', { s: 22 }) +
            center('(Người có thẩm quyền ký, ghi rõ họ tên, đóng dấu)', { s: 22 }),
          { va: 'top' }
        ) +
          cell(
            7286,
            center('…, ' + (v.ngayLap || 'ngày … tháng … năm …'), { i: true }) +
              center('TỔ CHỨC/CÁ NHÂN LẬP BẢNG KÊ', { b: true }) +
              center('(Ký, ghi rõ họ tên, đóng dấu đối với tổ chức)', { s: 22 }),
            { va: 'top' }
          ),
      ]
    );
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      para(runs('Mẫu số 01. Bảng kê lâm sản', { b: true }), { ind: 0, sp: 160 }) +
      header +
      center('BẢNG KÊ LÂM SẢN', { b: true, s: 28, sp: 0 }).replace('w:before="0" w:after="0"', 'w:before="360" w:after="280"') +
      head('1. Thông tin chủ lâm sản:') +
      item('- Tên chủ lâm sản^(4): ' + orDots(v.tenChu)) +
      item('- Số GCNĐKĐT/MSDN/MST/ĐKHĐ/ĐDCN/HC^(5): ' + orDots(v.mstChu)) +
      item('- Địa chỉ^(6): ' + orDots(v.diaChiChu)) +
      item('- Địa chỉ nơi lưu giữ lâm sản: ' + orDots(v.noiLuuGiu)) +
      head('2. Thông tin tổ chức, cá nhân mua/nhận chuyển giao quyền sở hữu:') +
      item('- Tên tổ chức, cá nhân^(4): ' + orDots(v.tenMua)) +
      item('- Số GCNĐKĐT/MSDN/MST/ĐKHĐ/ĐDCN/HC^(5): ' + orDots(v.mstMua)) +
      item('- Địa chỉ^(6): ' + orDots(v.diaChiMua)) +
      head('3. Thông tin vận chuyển (nếu có):') +
      item('Biển kiểm soát/ số hiệu phương tiện: ' + orDots(v.bienSo)) +
      item('Số ngày vận chuyển dự kiến: ' + ngay) +
      item('Vận chuyển từ: ' + orDots(v.tu) + ' đến: ' + orDots(v.den)) +
      item(
        'Trường hợp Bảng kê lâm sản được tiếp tục sử dụng để vận chuyển theo quy định tại điểm h khoản 1 Điều 5 Thông tư này: Vận chuyển từ: ………… đến: …………'
      ) +
      '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>' +
      sect(false) +
      '</w:pPr></w:p>' +
      head('4. Thông tin về lâm sản:') +
      head(
        '4.4. Ván lạng, ván bóc; dăm gỗ, bột gỗ và sợi gỗ; phụ phẩm của gỗ sau khai thác, chế biến (như: cành, gốc, rễ, mùn cưa, vỏ cây, đầu mẩu, bìa bắp):'
      ) +
      woodTable(v) +
      para(
        runs('5. Hồ sơ kèm theo (nếu có): ', { b: true }) +
          runs((v.hoSo || '……………………') + (v.dsXe.length ? '; Bảng kê lâm sản chi tiết từng xe:' : '.'))
      ).replace('w:before="0"', 'w:before="200"') +
      v.dsXe.map((x) => para(runs(x, { s: 24 }), { sp: 20 })).join('') +
      para(
        runs(
          'Chúng tôi/Tôi cam kết những nội dung kê khai trong bảng kê này là đúng sự thật và chịu trách nhiệm trước pháp luật về sự trung thực của thông tin./.'
        ),
        { sp: 200, keep: true }
      ) +
      sign +
      '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>' +
      sect(true) +
      '</w:body></w:document>'
    );
  }

  async function build(v) {
    const zip = new JSZip(),
      NS = 'http://schemas.openxmlformats.org/',
      XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    zip.file(
      '[Content_Types].xml',
      XML +
        '<Types xmlns="' +
        NS +
        'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="' +
        MIME +
        '.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'
    );
    zip.file(
      '_rels/.rels',
      XML +
        '<Relationships xmlns="' +
        NS +
        'package/2006/relationships"><Relationship Id="rId1" Type="' +
        NS +
        'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
    );
    zip.file(
      'word/_rels/document.xml.rels',
      XML +
        '<Relationships xmlns="' +
        NS +
        'package/2006/relationships"><Relationship Id="rId1" Type="' +
        NS +
        'officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'
    );
    zip.file(
      'word/styles.xml',
      XML +
        '<w:styles xmlns:w="' +
        NS +
        'wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="26"/><w:szCs w:val="26"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>'
    );
    zip.file('word/document.xml', documentXml(v));
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }
  /** Mẫu trắng cho nút "Tải mẫu". */
  const blank = () => build({ kg: '………', tenHang: '………', dsXe: [], soNgay: 0 });
  const render = (ctx, lot, trip, so, withTrips) => build(values(ctx, lot, trip, so, withTrips));

  HAK.BklsForm65 = { values, pxkNumbers, documentXml, render, blank, scientificName, TEN_KHOA_HOC };
})(window);
