/* Áp dụng giao diện sáng/tối ngay khi tải để tránh nháy màn hình */
(function () {
  try {
    var design = JSON.parse(localStorage.getItem('hak.design.theme') || '"luxe"');
    document.documentElement.setAttribute('data-hak-theme', ['luxe', 'classic', 'neutral', 'champagne'].includes(design) ? design : 'luxe');
    var t = JSON.parse(localStorage.getItem('hak.theme') || 'null');
    if (!t) t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.setAttribute('data-bs-theme', t);
  } catch (e) {
    /* mặc định sáng */
  }
})();
