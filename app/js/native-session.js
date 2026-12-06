/* Phiên đăng nhập native (HAKDocs.exe): sau khi tài khoản qua màn hình đăng nhập, app xin một phiên native bằng đúng thông tin vừa nhập.
   Từ đó mọi yêu cầu /db/* mang phiên này và phạm vi công ty/quyền do HAKDocs quyết định (kho DPAPI), không do trình duyệt khai.
   Trạng thái: 'active' = đang dùng phiên native; 'legacy' = bản cài/tài khoản chưa có trong kho native (giữ hành vi cũ, nói rõ ra giao diện/nhật ký);
   'off' = không ở chế độ SQLite. Không bao giờ lưu mật khẩu; chỉ lưu mã phiên trong sessionStorage của cửa sổ. */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const KEY = 'hak.native.v1';
  const N = { state: 'off', company: null, companies: [], account: null, needsReload: false };
  const pending = { username: null, password: null }; // chỉ trong RAM, xóa ngay sau khi dùng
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
      N.needsReload = !!S().bootstrapOnly;
      await closeLegacy();
      return adopt(j);
    } catch (e) {
      N.state = 'legacy';
      N.reason = e && (e.code || e.status) ? String(e.code || e.status) : 'unknown';
      write(null);
      return N.state;
    }
  }
  const companyIds = () => ((HAK.Config && HAK.Config.data && HAK.Config.data.companies) || []).map((c) => c.id).filter(Boolean);
  /** Ghi tạm thông tin vừa được màn hình đăng nhập chấp nhận (RAM); establish() dùng rồi xóa. */
  function remember(username, password) {
    pending.username = username;
    pending.password = password;
  }
  /** Sau khi chọn công ty: đăng nhập native bằng thông tin đã nhớ (và chuyển tài khoản vào kho native lần đầu nếu là quản trị), rồi chuyển phiên sang công ty co. */
  async function signIn() {
    const { username, password } = pending;
    pending.username = pending.password = null;
    if (username && usable()) {
      let st = await login(username, password);
      if (st !== 'active' && N.reason === 'native-auth-unavailable' && !S().bootstrapOnly && root.HAK_NATIVE_ENROLL !== false) {
        // Chưa có kho native: quản trị đăng nhập đầu tiên chứng minh mật khẩu để HAKDocs tạo kho từ danh sách tài khoản hiện có.
        try {
          await S().call('/db/native/enroll', { username, password, companies: companyIds() }, { noSession: true });
          st = await login(username, password);
        } catch (e) {
          N.reason = e && (e.code || e.status) ? String(e.code || e.status) : 'unknown';
        }
      }
    }
    return N.state;
  }
  async function establish(co) {
    await signIn();
    return activate(co);
  }
  /** Sau khi quản trị đổi danh sách tài khoản: HAKDocs dựng lại kho native, cấp lại phiên cho người gọi và thu hồi các phiên khác. */
  async function syncAccounts() {
    if (N.state !== 'active') return N.state;
    try {
      adopt(await S().call('/db/native/sync', {}));
    } catch (e) {
      N.syncError = e && (e.code || e.status) ? String(e.code || e.status) : 'unknown';
    }
    return N.state;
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
  /** Đã có kho tài khoản native (phiên khởi động đang bị giới hạn): đăng nhập phải do HAKDocs xác minh. */
  const enrolled = () => !!(usable() && S().bootstrapOnly === true);
  /** Người đang đăng nhập tự đổi mật khẩu của chính mình: HAKDocs xác minh mật khẩu hiện tại, ghi kho DPAPI, thu hồi mọi phiên của tài khoản. */
  async function changePassword(current, next) {
    if (N.state !== 'active') throw Object.assign(new Error('Chưa đăng nhập native.'), { code: 'no-native-session' });
    await S().call('/db/native/password', { current: String(current || ''), next: String(next || '') });
    N.state = 'off';
    N.company = null;
    write(null);
    S().session = null;
    return true;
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
  HAK.NativeSession = Object.assign(N, {
    login,
    resume,
    activate,
    logout,
    remember,
    signIn,
    establish,
    syncAccounts,
    enrolled,
    changePassword,
  });
})(typeof window !== 'undefined' ? window : globalThis);
