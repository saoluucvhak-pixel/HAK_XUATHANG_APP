// P0-02 (XH-13/14/15 nội dung chứng từ): số bằng chữ khớp số bằng số, làm tròn/tổng, và mẫu in ký không chứa ghi chú kỹ thuật/AI/phiên bản phần mềm.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const JSZip = require('../app/libs/jszip.min.js');

const ctx = { console, Math, Date, String, Number, Object, Array, Set, Map, JSON, RegExp, Promise, Uint8Array, ArrayBuffer, atob };
ctx.window = ctx;
ctx.self = ctx;
vm.createContext(ctx);
for (const f of ['util', 'bkls', 'bkls-assets', 'bkls-form01'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/js/' + f + '.js'), 'utf8'), ctx);
const B = ctx.HAK.Bkls;

// Bộ đọc ngược độc lập (không dùng mã sản phẩm): chuyển chữ tiếng Việt về số.
const D = { không: 0, một: 1, hai: 2, ba: 3, bốn: 4, năm: 5, sáu: 6, bảy: 7, tám: 8, chín: 9 };
function group(tokens) {
  let v = 0,
    cur = 0;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t in D) cur = D[t];
    else if (t === 'trăm') {
      v += cur * 100;
      cur = 0;
    } else if (t === 'mười') {
      v += 10;
      cur = 0;
    } else if (t === 'mươi') {
      v += cur * 10;
      cur = 0;
    } else if (t === 'mốt') cur = 1;
    else if (t === 'lăm') cur = 5;
    else if (t === 'lẻ') cur = 0;
    else throw new Error('từ lạ: ' + t);
  }
  return v + cur;
}
function wordsToInt(tokens) {
  const U = { nghìn: 1e3, triệu: 1e6, tỷ: 1e9, 'nghìn tỷ': 1e12, 'triệu tỷ': 1e15 };
  const merged = [];
  for (let i = 0; i < tokens.length; i++) {
    if ((tokens[i] === 'nghìn' || tokens[i] === 'triệu') && tokens[i + 1] === 'tỷ') (merged.push(tokens[i] + ' tỷ'), i++);
    else merged.push(tokens[i]);
  }
  let total = 0,
    buf = [];
  for (const t of merged) {
    if (t in U) {
      total += group(buf) * U[t];
      buf = [];
    } else buf.push(t);
  }
  return total + group(buf);
}
function parseWords(s) {
  let sign = 1;
  s = s.toLowerCase();
  if (s.startsWith('âm ')) {
    sign = -1;
    s = s.slice(3);
  }
  const parts = s.split(' phẩy ');
  const ng = parts[0].trim() === 'không' ? 0 : wordsToInt(parts[0].trim().split(/\s+/));
  let le = 0;
  if (parts[1]) {
    const tk = parts[1].trim().split(/\s+/);
    le = tk[0] === 'không' ? wordsToInt(tk.slice(1)) : wordsToInt(tk);
    if (tk[0] === 'không') assert.ok(le > 0 && le < 10, 'sau "không" chỉ được một chữ số: ' + s);
    else assert.ok(le >= 10, 'phần thập phân 1 chữ số phải có "không" đứng trước: ' + s);
  }
  return { ng, le, sign };
}

test('số bằng chữ khớp số bằng số: mọi phần thập phân 0–99 × nhiều phần nguyên (kể cả 12,05 ≠ 12,5)', () => {
  const ngs = [0, 1, 5, 10, 11, 15, 21, 25, 99, 100, 101, 110, 115, 121, 999, 1000, 1001, 1010, 12345, 60000, 1000000, 2500001];
  let n = 0;
  for (const ng of ngs)
    for (let le = 0; le < 100; le++) {
      const x = Number((ng + le / 100).toFixed(2)),
        digits = B.formatSoVN(x),
        m = digits.match(/^([\d.]+),(\d\d)$/);
      const w = parseWords(B.soThanhChu(x));
      assert.equal(w.ng, Number(m[1].replace(/\./g, '')), 'phần nguyên ' + digits + ' → ' + B.soThanhChu(x));
      assert.equal(w.le, Number(m[2]), 'phần thập phân ' + digits + ' → ' + B.soThanhChu(x));
      n++;
    }
  assert.equal(n, ngs.length * 100);
});

test('làm tròn: chữ và số cùng đọc một giá trị đã làm tròn 2 chữ số, kể cả điểm sát .005 và nhảy sang số nguyên kế tiếp', () => {
  for (const [x, digits] of [
    [19.995, '20,00'],
    [0.004, '0,00'],
    [1234.565, '1.234,57'],
    [8.345, '8,35'],
    [99.999, '100,00'],
  ]) {
    assert.equal(B.formatSoVN(x), digits);
    const m = digits.match(/^([\d.]+),(\d\d)$/),
      w = parseWords(B.soThanhChu(x));
    assert.deepEqual([w.ng, w.le], [Number(m[1].replace(/\./g, '')), Number(m[2])]);
  }
  assert.equal(B.soThanhChu(12.05), 'Mười hai phẩy không năm');
  assert.equal(B.soThanhChu(0.01), 'Không phẩy không một');
});

test('tổng 250 xe cộng dồn từng xe (làm tròn 2 chữ số từng dòng) khớp tổng bằng chữ, không lệch do dấu phẩy động', () => {
  let sum = 0,
    cents = 0;
  for (let i = 0; i < 250; i++) {
    const w = 20 + ((i * 37) % 1000) / 1000; // 20,000 … 20,999 tấn mỗi xe
    sum += Math.round(w * 100) / 100;
    cents += Math.round(w * 100);
  }
  const total = Math.round(sum * 100) / 100;
  assert.equal(Math.round(total * 100), cents, 'tổng làm tròn từng dòng khớp tổng số nguyên phần trăm');
  const w = parseWords(B.soThanhChu(total)),
    m = B.formatSoVN(total).match(/^([\d.]+),(\d\d)$/);
  assert.deepEqual([w.ng, w.le], [Number(m[1].replace(/\./g, '')), Number(m[2])]);
});

test('số âm, số trên một tỷ và trên một nghìn tỷ: chữ khớp số, dấu âm được đọc', () => {
  for (const ng of [
    999999999, 1000000000, 1000000001, 1500000000, 123456789012, 999999999999, 1000000000000, 1234567890123, 999999999999999,
  ]) {
    for (const le of [0, 5, 10, 99]) {
      for (const neg of [false, true]) {
        const x = (neg ? -1 : 1) * Number((ng + le / 100).toFixed(2));
        if (!Number.isSafeInteger(ng * 100 + le)) continue;
        const digits = B.formatSoVN(x),
          m = digits.match(/^(-?)([\d.]+),(\d\d)$/),
          w = parseWords(B.soThanhChu(x));
        assert.equal(w.ng, Number(m[2].replace(/\./g, '')), digits + ' → ' + B.soThanhChu(x));
        assert.equal(w.le, Number(m[3]), digits + ' → ' + B.soThanhChu(x));
        assert.equal(w.sign === -1, m[1] === '-', 'dấu âm chữ = dấu âm số: ' + digits);
      }
    }
  }
  assert.equal(B.soThanhChu(-12.05), 'Âm mười hai phẩy không năm');
  // số âm làm tròn về 0: cả số lẫn chữ đều không có dấu âm
  assert.equal(B.formatSoVN(-0.004), '0,00');
  assert.equal(B.soThanhChu(-0.004), 'Không');
  assert.equal(B.formatSoVN(-0.005), '-0,01');
  assert.equal(B.soThanhChu(-0.005), 'Âm không phẩy không một');
  // quá lớn: báo lỗi chứ không đọc sai âm thầm
  for (const big of [1e18, 1e21, Infinity, NaN])
    assert.throws(
      () => B.soThanhChu(big),
      (e) => e && e.name === 'RangeError'
    );
  assert.equal(B.soThanhChu(999999999999999), B.soThanhChu(999999999999999));
  assert.match(B.soThanhChu(1000000000000000), /^Một triệu tỷ$/);
  assert.equal(B.soThanhChu(1000000000), 'Một tỷ');
  assert.equal(B.soThanhChu(1000000000000), 'Một nghìn tỷ');
});

const FORBIDDEN = [
  [/\bAI\b|Claude|ChatGPT|trí tuệ nhân tạo/i, 'nhắc tới AI'],
  [/ghi chú kỹ thuật|technical note/i, 'ghi chú kỹ thuật'],
  [/phiên bản|version|\bv\d+\.\d+\.\d+/i, 'số phiên bản phần mềm'],
  [/kiểm thử|đang thử nghiệm|\bQA\b|TODO|FIXME|lorem ipsum/i, 'trạng thái kiểm thử/nháp'],
  [/HAK_QuanLyXuatHang|hakdocs|candidate|artifact/i, 'tên kỹ thuật của phần mềm'],
];
// Quét MỌI phần XML của gói (nội dung chính, đầu/chân trang, chú thích, trường lệnh w:instrText, nội dung đã xóa w:delText, docProps, customXml, tên liên kết trong .rels),
// cấm đối tượng nhúng/macro, và ghim mã băm của ảnh nhúng (ảnh không đọc được bằng máy ở đây → KCS xem trực quan; đổi ảnh sẽ làm test đỏ để buộc duyệt lại).
const KNOWN_MEDIA = {
  'word/media/image1.jpeg|BKLS': '1156bdf29c0b39fe0718b5899b1e868a5af7ce2610419031d613e2b52e5fe3c4',
  'word/media/image1.jpeg|Mẫu 01': 'f34e9588227028d77966dbeeaae52fc0b04885e36f4aa4ac0d94b8515aaf7143',
  'word/media/hak-current-qr.jpeg|Mẫu 01': '1156bdf29c0b39fe0718b5899b1e868a5af7ce2610419031d613e2b52e5fe3c4',
};
const crypto = require('node:crypto');
const decodeXml = (t) =>
  t
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
async function textsOf(buf, label) {
  const zip = await JSZip.loadAsync(buf);
  const out = [];
  const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
  for (const name of names) {
    if (/^word\/embeddings\/|vbaProject|activeX|\.bin$|\.ole$|^word\/vbaData/i.test(name))
      out.push([name + ' (đối tượng nhúng/macro)', 'EMBED']);
    if (/^word\/media\//.test(name)) {
      const hash = crypto
        .createHash('sha256')
        .update(await zip.file(name).async('nodebuffer'))
        .digest('hex');
      if (KNOWN_MEDIA[name + '|' + label] !== hash) out.push([name + ' (ảnh nhúng chưa được duyệt trực quan)', 'MEDIA ' + hash]);
      continue;
    }
    if (!/\.(xml|rels)$/.test(name)) {
      out.push([name + ' (tệp nhị phân lạ)', 'BINARY']);
      continue;
    }
    if (name === '[Content_Types].xml') continue;
    const xml = await zip.file(name).async('string');
    if (/^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/.test(name)) {
      const runs = (xml.match(/<w:(t|instrText|delText)[ >][^<]*<\/w:(t|instrText|delText)>/g) || []).map((t) =>
        decodeXml(t.replace(/<[^>]+>/g, ''))
      );
      const attrs = (xml.match(/(?:descr|title|w:instr|w:name|w:tag|w:alias)="[^"]*"/g) || []).map((a) =>
        decodeXml(a.replace(/^[^=]+="|"$/g, ''))
      );
      out.push([name, runs.join('') + ' ' + attrs.join(' ')]);
      if (/comments/.test(name) && /<w:comment[ >]/.test(xml)) out.push([name + ' (có bình luận)', 'COMMENT']);
    } else if (/^(docProps|customXml)\//.test(name) || /\.rels$/.test(name) || /^word\/(glossary|stylesWithEffects)/.test(name)) {
      // tên liên kết/đích của quan hệ, thuộc tính tài liệu: lấy cả văn bản phần tử lẫn giá trị Target để bắt tên kỹ thuật
      const text = decodeXml(xml.replace(/<[^>]+>/g, ' ')) + ' ' + (xml.match(/Target="[^"]*"/g) || []).join(' ');
      out.push([name, text]);
    }
  }
  return out;
}
async function scan(label, buf) {
  const texts = await textsOf(buf, label);
  assert.ok(texts.length >= 1, label + ': không đọc được nội dung');
  for (const [name, text] of texts) {
    assert.ok(
      !/ \((có bình luận|đối tượng nhúng\/macro|ảnh nhúng chưa được duyệt trực quan|tệp nhị phân lạ)\)$/.test(name),
      label + ': ' + name + ' ' + text
    );
    for (const [re, what] of FORBIDDEN)
      assert.ok(!re.test(text), label + ' / ' + name + ' chứa ' + what + ': ' + (text.match(re) || [''])[0]);
  }
  return texts.reduce((a, t) => a + t[1].length, 0);
}

test('mẫu chứng từ in ký đóng gói (9 mẫu Word + BKLS + Mẫu 01) không chứa ghi chú kỹ thuật, AI, trạng thái kiểm thử hay số phiên bản', async () => {
  const dir = path.join(__dirname, '../app/templates');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.docx'));
  assert.equal(files.length, 9);
  let chars = 0;
  for (const f of files) chars += await scan(f, fs.readFileSync(path.join(dir, f)));
  chars += await scan('BKLS', Buffer.from(ctx.HAK.BklsAssets.template, 'base64'));
  chars += await scan('Mẫu 01', Buffer.from(ctx.HAK.BklsForm01, 'base64'));
  assert.ok(chars > 1000, 'phải đọc được nội dung thật');
});

test('máy quét mẫu thật sự bắt được vi phạm (kiểm chứng ngược)', async () => {
  const zip = new JSZip();
  zip.file(
    'word/document.xml',
    '<w:document><w:body><w:p><w:r><w:t>Ghi chú kỹ thuật: bản v2.28.0 do AI soạn</w:t></w:r></w:p></w:body></w:document>'
  );
  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  await assert.rejects(scan('mẫu giả', buf), /chứa/);
});

test('máy quét bắt cả trường lệnh, nội dung đã xóa, thuộc tính tài liệu, tên liên kết, đối tượng nhúng và ảnh lạ', async () => {
  const base = (docXml, extra) => {
    const zip = new JSZip();
    zip.file('word/document.xml', '<w:document><w:body>' + docXml + '</w:body></w:document>');
    for (const [k, v] of Object.entries(extra || {})) zip.file(k, v);
    return zip.generateAsync({ type: 'nodebuffer' });
  };
  const cases = [
    ['instrText', base('<w:p><w:r><w:instrText xml:space="preserve"> HYPERLINK "https://x/HAK_QuanLyXuatHang" </w:instrText></w:r></w:p>')],
    ['delText', base('<w:p><w:del><w:r><w:delText>ghi chú kỹ thuật cũ</w:delText></w:r></w:del></w:p>')],
    [
      'docProps',
      base('<w:p><w:r><w:t>ok</w:t></w:r></w:p>', {
        'docProps/core.xml': '<cp:coreProperties><dc:description>Soạn bởi AI v2.28.0</dc:description></cp:coreProperties>',
      }),
    ],
    [
      'rels',
      base('<w:p><w:r><w:t>ok</w:t></w:r></w:p>', {
        'word/_rels/document.xml.rels': '<Relationships><Relationship Target="file:///C:/hakdocs/candidate.docx"/></Relationships>',
      }),
    ],
    ['embed', base('<w:p><w:r><w:t>ok</w:t></w:r></w:p>', { 'word/embeddings/oleObject1.bin': 'x' })],
    ['attr', base('<w:p><w:r><w:drawing><wp:docPr descr="ghi chú kỹ thuật: ảnh minh họa"/></w:drawing></w:r></w:p>')],
    ['binary', base('<w:p><w:r><w:t>ok</w:t></w:r></w:p>', { 'docProps/thumbnail.jpeg': 'x' })],
    ['media', base('<w:p><w:r><w:t>ok</w:t></w:r></w:p>', { 'word/media/image9.png': 'png' })],
  ];
  const why = {
    instrText: /tên kỹ thuật/,
    delText: /ghi chú kỹ thuật/,
    docProps: /nhắc tới AI/,
    rels: /tên kỹ thuật/,
    embed: /đối tượng nhúng\/macro/,
    media: /ảnh nhúng chưa được duyệt/,
    attr: /ghi chú kỹ thuật/,
    binary: /tệp nhị phân lạ/,
  };
  for (const [name, p] of cases) await assert.rejects(scan('mẫu giả ' + name, await p), why[name], 'phải bắt đúng lý do: ' + name);
  await scan('mẫu sạch', await base('<w:p><w:r><w:t>Bảng kê lâm sản</w:t></w:r></w:p>'));
});
