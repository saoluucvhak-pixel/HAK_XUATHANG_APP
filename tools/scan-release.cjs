'use strict';
/*
 * scan-release.cjs — quét gói phát hành (thư mục app đã đóng gói) trước khi dựng / phát hành bộ cài (chuẩn V3.3 G3, TC-70).
 * Thoát mã 1 nếu thấy: khóa riêng, tệp khóa / công cụ đặt lại, khóa thử, cờ bypass, hoặc cờ khôi phục HAKR1 bị bật mặc định.
 * Dùng: node tools/scan-release.cjs <thư mục>   (mặc định dist/app)
 */
const fs = require('node:fs');
const path = require('node:path');

const FORBIDDEN_FILES = [
  [/\.hakkey$/i, 'tệp khóa cấp phép (.hakkey)'],
  [/(^|[\\/])MoKhoa_1Lan/i, 'công cụ mở khóa một lần'],
  [/(^|[\\/])XoaSach_DuLieu/i, 'công cụ xóa sạch dữ liệu'],
  [/(^|[\\/])\.hakquality\.json$/i, 'cấu hình công cụ phát triển'],
  [/hakr1-vectors|hakr1-ref|e2e-/i, 'vector / bản tham chiếu / e2e kiểm thử'],
  [/(^|[\\/])\.env(\.|$)/i, 'tệp môi trường'],
];
const TEXT_EXT = /\.(js|cjs|mjs|html|json|css|md|txt|nsi|ps1)$/i;
const FORBIDDEN_CONTENT = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'khóa riêng PEM'],
  [/"kty"\s*:\s*"OKP"[^}]*"d"\s*:\s*"[A-Za-z0-9_-]{40,}"/, 'khóa riêng JWK (Ed25519 / X25519)'],
  [/HAKR1-TEST-ONLY|HAKR1-OTHER-TEST/, 'khóa thử HAKR1'],
  [/HAK_LICENSE_(QA|BYPASS|SKIP)[A-Z_]*\s*[=:]/, 'cờ bypass giấy phép'],
  [
    /(?:\bHAK_RECOVERY_V1\b|\[\s*['"]HAK_RECOVERY_V1['"]\s*\])\s*=(?!=|>)\s*\(*\s*true\b/,
    'cờ khôi phục HAKR1 đang bật mặc định (phải TẮT trong gói phát hành, trừ khi chủ dự án quyết định bật)',
  ],
];
const ALLOW_RECOVERY_ON = process.env.HAK_ALLOW_RECOVERY_ON === '1';
const withoutComments = (text) =>
  text.replace(/<!--[^]*?-->|\/\*[^]*?\*\/|\/\/[^\r\n]*|"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'|`(?:\\[^]|[^`\\])*`/g, (token) =>
    token.startsWith('/') || token.startsWith('<!--') ? ' ' : token
  );

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile()) out.push(p);
  }
  return out;
}
function scan(root) {
  const problems = [];
  for (const file of walk(root)) {
    const rel = path.relative(root, file);
    for (const [re, why] of FORBIDDEN_FILES) if (re.test(rel)) problems.push(rel + ': ' + why);
    if (!TEXT_EXT.test(file)) continue;
    let size = 0;
    try {
      size = fs.statSync(file).size;
    } catch (e) {
      continue;
    }
    if (size > 8 * 1024 * 1024) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const [re, why] of FORBIDDEN_CONTENT) {
      const recoveryFlag = re.source.includes('HAK_RECOVERY_V1');
      if (recoveryFlag && ALLOW_RECOVERY_ON) continue;
      if (re.test(recoveryFlag ? withoutComments(text) : text)) problems.push(rel + ': ' + why);
    }
  }
  return problems;
}
if (require.main === module) {
  const root = path.resolve(process.argv[2] || path.join(__dirname, '../dist/app'));
  if (!fs.existsSync(root)) {
    console.error('Không có thư mục để quét: ' + root);
    process.exit(2);
  }
  const problems = scan(root);
  if (problems.length) {
    console.error('QUÉT GÓI PHÁT HÀNH: ' + problems.length + ' vấn đề');
    problems.forEach((p) => console.error('  ✗ ' + p));
    process.exit(1);
  }
  console.log(
    'Quét gói phát hành đạt: ' +
      walk(root).length +
      ' tệp, không có khóa riêng / công cụ đặt lại / khóa thử / cờ bypass; cờ khôi phục HAKR1 tắt.'
  );
}
module.exports = { scan };
