/* Phiên đăng nhập native (HAKDocs.exe): sau khi tài khoản qua màn hình đăng nhập, app xin một phiên native bằng đúng thông tin vừa nhập.
   Từ đó mọi yêu cầu /db/* mang phiên này và phạm vi công ty/quyền do HAKDocs quyết định (kho DPAPI), không do trình duyệt khai.
   Trạng thái: 'active' = đang dùng phiên native; 'legacy' = bản cài/tài khoản chưa có trong kho native (giữ hành vi cũ, nói rõ ra giao diện/nhật ký);
   'off' = không ở chế độ SQLite. Không bao giờ lưu mật khẩu; chỉ lưu mã phiên trong sessionStorage của cửa sổ. */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const KEY = 'hak.native.v1';
  const N = { state: 'off', company: null, companies: [], account: null };
  const S = () => HAK.Storage;
  const usable = () => !!(S() && S().isSqlite && S().isSqlite() && S().call);
  const read = () => {
    try {
      const v = JSON.parse(root.sessionStorage.getItem(KEY) || 'null');
      return v && typeof v.session === 'string' && /^native\.[0-9a-f]{64}$/.test(v.session) ? v : null;
    } catch (e) {
      return null;
    }
  };
  const write = (v) => {
    try {
      if (v) root.sessionStorage.setItem(KEY, JSON.stringify({ session: v }));
      else root.sessionStorage.removeItem(KEY);
    } catch (e) {
      /* sessionStorage bị chặn: phiên chỉ sống trong lần tải này */
    }
  };
  function adopt(j) {
    S().session = j.session;
    write(j.session);
    N.state = 'active';
    N.company = j.company || null;
    N.companies = j.companies || [];
    N.account = j.account || null;
    return N.state;
  }
  async function closeLegacy() {
    // Đóng phiên khởi động cũ (phạm vi null) trước khi chuyển sang phiên native.
    if (S().session && !/^native\./.test(S().session))
      await S()
        .call('/db/session/close', {})
        .catch(() => {});
  }

  /** Đăng nhập native bằng thông tin vừa được màn hình đăng nhập chấp nhận. Không ném lỗi: không có kho native thì giữ đường cũ. */
  async function login(username, password) {
    if (!usable()) return (N.state = 'off');
    try {
      const j = await S().call(
        '/db/native/login',
        { username: String(username || ''), password: String(password || '') },
        { noSession: true }
      );
      await closeLegacy();
      return adopt(j);
    } catch (e) {
      N.state = 'legacy';
      N.reason = e && (e.code || e.status) ? String(e.code || e.status) : 'unknown';
      write(null);
      return N.state;
    }
  }
  /** Khôi phục phiên native sau khi tải lại trang (đổi công ty / mở lại). 'none' = chưa từng có; 'ok' = còn hiệu lực; 'invalid' = đã bị thu hồi. */
  async function resume() {
    if (!usable()) return 'none';
    const saved = read();
    if (!saved) return 'none';
    const keep = S().session;
    S().session = saved.session;
    try {
      const j = await S().call('/db/native/session');
      adopt({ session: saved.session, company: j.company, companies: j.companies, account: j.account });
      return 'ok';
    } catch (e) {
      S().session = keep;
      N.state = 'legacy';
      write(null);
      return 'invalid';
    }
  }
  /** Chuyển phiên sang công ty co (cấp mã mới, mã cũ chết). Ném lỗi nếu công ty không được phép. */
  async function activate(co) {
    if (N.state !== 'active' || !co || co === N.company) return N.state;
    const j = await S().call('/db/native/switch', { company: co });
    return adopt(j);
  }
  async function logout() {
    const had = N.state === 'active' || read();
    N.state = 'off';
    N.company = null;
    write(null);
    if (had && usable() && S().session && /^native\./.test(S().session)) {
      try {
        await S().call('/db/native/logout', {});
      } catch (e) {
        /* HAKDocs không trả lời: mã phiên đã bị bỏ khỏi cửa sổ; hết hạn sau 8 giờ */
      }
      S().session = null;
    }
  }
  HAK.NativeSession = Object.assign(N, { login, resume, activate, logout });
})(typeof window !== 'undefined' ? window : globalThis);
