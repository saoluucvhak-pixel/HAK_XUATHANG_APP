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
  const U = { nghìn: 1e3, triệu: 1e6, tỷ: 1e9 };
  let total = 0,
    buf = [];
  for (const t of tokens) {
    if (t in U) {
      total += group(buf) * U[t];
      buf = [];
    } else buf.push(t);
  }
  return total + group(buf);
}
function parseWords(s) {
  const parts = s.toLowerCase().split(' phẩy ');
  const ng = parts[0].trim() === 'không' ? 0 : wordsToInt(parts[0].trim().split(/\s+/));
  let le = 0;
  if (parts[1]) {
    const tk = parts[1].trim().split(/\s+/);
    le = tk[0] === 'không' ? wordsToInt(tk.slice(1)) : wordsToInt(tk);
    if (tk[0] === 'không') assert.ok(le > 0 && le < 10, 'sau "không" chỉ được một chữ số: ' + s);
    else assert.ok(le >= 10, 'phần thập phân 1 chữ số phải có "không" đứng trước: ' + s);
  }
  return { ng, le };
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

const FORBIDDEN = [
  [/\bAI\b|Claude|ChatGPT|trí tuệ nhân tạo/i, 'nhắc tới AI'],
  [/ghi chú kỹ thuật|technical note/i, 'ghi chú kỹ thuật'],
  [/phiên bản|version|\bv\d+\.\d+\.\d+/i, 'số phiên bản phần mềm'],
  [/kiểm thử|đang thử nghiệm|\bQA\b|TODO|FIXME|lorem ipsum/i, 'trạng thái kiểm thử/nháp'],
  [/HAK_QuanLyXuatHang|hakdocs|candidate|artifact/i, 'tên kỹ thuật của phần mềm'],
];
async function textsOf(buf) {
  const zip = await JSZip.loadAsync(buf);
  const out = [];
  for (const name of Object.keys(zip.files).filter((n) =>
    /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/.test(n)
  )) {
    const xml = await zip.file(name).async('string');
    out.push([name, (xml.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join('')]);
    if (/comments/.test(name) && /<w:comment[ >]/.test(xml)) out.push([name + ' (có bình luận)', 'COMMENT']);
  }
  return out;
}
async function scan(label, buf) {
  const texts = await textsOf(buf);
  assert.ok(texts.length >= 1, label + ': không đọc được nội dung');
  for (const [name, text] of texts) {
    assert.ok(!/ \(có bình luận\)$/.test(name), label + ' có bình luận Word (không được có trong chứng từ in ký)');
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
  chars += await scan('BKLS template', Buffer.from(ctx.HAK.BklsAssets.template, 'base64'));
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
