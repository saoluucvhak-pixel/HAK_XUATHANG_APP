// Trợ giúp cho e2e chạy ở chế độ TÀI KHOẢN: khôi phục là thao tác nhạy cảm nên app hỏi lại mật khẩu (step-up, hộp #authStepUp).
// Gọi trước mỗi lần khôi phục; trong 5 phút sau lần xác nhận đúng app không hỏi lại. Không dùng ở chế độ một người (không có hộp).
async function stepUp(page, password = 'matkhau123') {
  await page.evaluate(() => {
    window.__su = HAK.Auth.requireStepUp('data.restore').then(
      () => 'ok',
      (e) => e.code || e.message
    );
  });
  if (await page.locator('#authStepUp').count()) {
    await page.fill('#auStepPw', password);
    await page.locator('#authStepUp button[type=submit]').click();
  }
  const r = await page.evaluate(() => window.__su);
  if (r !== 'ok') throw new Error('Xác nhận lại mật khẩu (step-up) thất bại: ' + r);
}
module.exports = { stepUp };
