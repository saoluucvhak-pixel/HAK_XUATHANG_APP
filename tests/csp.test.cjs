'use strict';
/* M5: app/index.html có chính sách nội dung chặt: không eval, không plugin, không đổi <base>, không nguồn script từ xa. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8');
const csp = (html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1];
const dir = (name) =>
  (
    (csp || '')
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith(name + ' ')) || ''
  )
    .split(/\s+/)
    .slice(1);

test('có CSP và chặn các nguồn nguy hiểm', () => {
  assert.ok(csp, 'thiếu thẻ Content-Security-Policy');
  assert.ok(!/unsafe-eval/.test(csp), 'không được cho eval');
  assert.deepEqual(dir('object-src'), ["'none'"]);
  assert.deepEqual(dir('base-uri'), ["'none'"]);
  assert.deepEqual(dir('script-src'), ["'self'", 'blob:']);
  assert.ok(!dir('default-src').includes('*'));
});
test('connect-src chỉ có HAKDocs cục bộ và các dịch vụ app thật sự dùng', () => {
  const allowed = new Set([
    "'self'",
    'blob:',
    'data:',
    'http://127.0.0.1:31879',
    'https://script.google.com',
    'https://script.googleusercontent.com',
    'https://api.github.com',
    'https://github.com',
  ]);
  for (const x of dir('connect-src')) assert.ok(allowed.has(x), 'connect-src ngoài danh sách: ' + x);
});
test('mọi script ngoài của trang nằm trong app (không CDN)', () => {
  for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g)) assert.ok(!/^(https?:)?\/\//.test(m[1]), 'script từ xa: ' + m[1]);
});
test('trang khởi động không dùng script hoặc trình xử lý sự kiện nội tuyến', () => {
  for (const [, attributes, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    assert.match(attributes, /\bsrc="[^"]+"/);
    assert.equal(body.trim(), '');
  }
  assert.doesNotMatch(html, /<[a-z][^>]*\son[a-z]+\s*=/i);
});
