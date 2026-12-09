'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scan } = require('../tools/scan-release.cjs');

const mk = (files) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-scan-'));
  for (const [name, text] of Object.entries(files)) {
    const f = path.join(d, name);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
  return d;
};
test('gói sạch: không có vấn đề', () => {
  assert.deepEqual(
    scan(
      mk({
        'index.html': '<html></html>',
        'js/a.js': 'window.HAK_RECOVERY_V1 === true; // chỉ so sánh\n/* đặt window.HAK_RECOVERY_V1 = true để bật */',
      })
    ),
    []
  );
});
test('phát hiện khóa riêng, tệp khóa, công cụ đặt lại, khóa thử, vector, bypass', () => {
  const d = mk({
    'a.pem.js': '-----BEGIN PRIVATE KEY-----\nabc',
    'k.hakkey': 'x',
    'MoKhoa_1Lan_1.html': '<html>',
    'js/t.js': "const s='HAKR1-TEST-ONLY-KEY'",
    'tests/fixtures/hakr1-vectors.json': '{}',
    'js/b.js': "HAK_LICENSE_QA = '1'",
    'js/jwk.json': '{"kty":"OKP","crv":"Ed25519","x":"' + 'A'.repeat(43) + '","d":"' + 'B'.repeat(43) + '"}',
  });
  const p = scan(d).join('\n');
  for (const w of ['khóa riêng PEM', '.hakkey', 'mở khóa một lần', 'khóa thử HAKR1', 'vector', 'bypass', 'khóa riêng JWK'])
    assert.match(p, new RegExp(w), w);
});
test('cờ khôi phục HAKR1 bật mặc định trong mã phát hành bị chặn', () => {
  const problems = scan(
    mk({
      'js/install-mode.js': 'window.HAK_RECOVERY_V1 = true;\n',
      'js/inline.js': 'init(); globalThis.HAK_RECOVERY_V1 /* cờ */ = (true);',
      'index.html': '<script>window["HAK_RECOVERY_V1"] = true;</script>',
    })
  );
  assert.strictEqual(problems.length, 3);
  for (const problem of problems) assert.match(problem, /cờ khôi phục HAKR1/);
});
test('gói thật dist/app (sau npm run release) sạch', () => {
  const root = path.join(__dirname, '../dist/app');
  if (!fs.existsSync(root)) return; // chỉ kiểm khi đã dựng gói
  assert.deepEqual(scan(root), []);
});
