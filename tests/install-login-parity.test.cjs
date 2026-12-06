'use strict';
// Hộp thoại cài đặt (C#) phải dùng cùng ngưỡng mật khẩu với app (auth.js pwProblem).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const cs = fs.readFileSync(path.join(root, 'installer/native/InstallLogin.cs'), 'utf8');
const js = fs.readFileSync(path.join(root, 'app/js/auth.js'), 'utf8');

test('ngưỡng độ dài mật khẩu của bộ cài khớp với app', () => {
  const appMin = Number((/pwProblem[\s\S]{0,300}?length\s*<\s*(\d+)/.exec(js) || [])[1]);
  const csMin = Number((/password\.Text\.Length\s*<\s*(\d+)/.exec(cs) || [])[1]);
  assert.ok(appMin >= 8, 'không đọc được ngưỡng của app');
  assert.strictEqual(csMin, appMin);
  assert.ok(cs.includes('ít nhất ' + appMin + ' ký tự'));
});
