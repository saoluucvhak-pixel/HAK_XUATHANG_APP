/** Đăng nhập tùy chọn và công ty làm việc của ứng dụng offline. */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  const KEY = 'hak.auth.v1',
    SKEY = 'hak.session',
    ITER = 2000;
  const $ = (s) => document.querySelector(s);
  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /* ---------------- SHA-256 (thuần JS — chạy như nhau trên mọi máy, kể cả khi mở từ file://) ---------------- */
  const K256 = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be,
    0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa,
    0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85,
    0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
    0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
    0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  function sha256hex(str) {
    const bytes = unescape(encodeURIComponent(str)),
      n = bytes.length;
    const words = new Array(((n + 9 + 63) >> 6) << 4).fill(0);
    for (let i = 0; i < n; i++) words[i >> 2] |= bytes.charCodeAt(i) << (24 - (i & 3) * 8);
    words[n >> 2] |= 0x80 << (24 - (n & 3) * 8);
    words[words.length - 1] = n * 8;
    let h0 = 0x6a09e667,
      h1 = 0xbb67ae85,
      h2 = 0x3c6ef372,
      h3 = 0xa54ff53a,
      h4 = 0x510e527f,
      h5 = 0x9b05688c,
      h6 = 0x1f83d9ab,
      h7 = 0x5be0cd19;
    const w = new Array(64),
      ror = (x, r) => (x >>> r) | (x << (32 - r));
    for (let j = 0; j < words.length; j += 16) {
      for (let i = 0; i < 64; i++) {
        if (i < 16) w[i] = words[j + i] | 0;
        else {
          const a = w[i - 15],
            b = w[i - 2];
          w[i] = (w[i - 16] + (ror(a, 7) ^ ror(a, 18) ^ (a >>> 3)) + w[i - 7] + (ror(b, 17) ^ ror(b, 19) ^ (b >>> 10))) | 0;
        }
      }
      let a = h0,
        b = h1,
        c = h2,
        d = h3,
        e = h4,
        f = h5,
        g = h6,
        h = h7;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0;
        const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g;
        g = f;
        f = e;
        e = (d + t1) | 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0;
      h1 = (h1 + b) | 0;
      h2 = (h2 + c) | 0;
      h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0;
      h5 = (h5 + f) | 0;
      h6 = (h6 + g) | 0;
      h7 = (h7 + h) | 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }
  function hashPw(pw, salt) {
    let h = sha256hex(salt + ':' + pw);
    for (let i = 0; i < ITER; i++) h = sha256hex(h + salt);
    return h;
  }
  function rand(n, abc) {
    abc = abc || 'abcdefghijkmnpqrstuvwxyz23456789';
    const a = new Uint8Array(n);
    (root.crypto || root.msCrypto).getRandomValues(a);
    return Array.from(a, (b) => abc[b % abc.length]).join('');
  }
  const newRecoveryCode = () => rand(12, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789').replace(/(.{4})(?=.)/g, '$1-');
  const normCode = (s) =>
    String(s || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  const normUser = (s) =>
    String(s || '')
      .trim()
      .toLowerCase();

  const LASTCO = 'hak.auth.lastco',
    SCOPE = 'hak.scope.v1';
  const rawData = () => HAK.Store.get(KEY, undefined);
  const data = () => rawData() || { users: [] };
  const station = () => {
    const st = data().station;
    return st && Array.isArray(st.cos) && st.cos.length ? st.cos.slice() : null;
  };
  const companies = () => (HAK.Config && HAK.Config.data && HAK.Config.data.companies) || [];
  const nativeCompanies = () => {
    const n = HAK.NativeSession;
    return n && n.state === 'active' && Array.isArray(n.companies) && n.companies.length ? n.companies : null;
  };
  function allowedCos() {
    const st = station();
    const licensed = HAK.License && HAK.License.companyIds ? HAK.License.companyIds() : []; // giấy phép HAK: chỉ làm các công ty có giấy phép
    return companies()
      .map((c) => c.id)
      .filter((id) => (!st || st.includes(id)) && (!licensed.length || licensed.includes(id)))
      .filter((id) => !nativeCompanies() || nativeCompanies().includes(id)); // phiên native: chỉ các công ty được cấp trong kho native
  }
  let cur = null,
    curCo = '',
    loggedIn = false;
  const sessGet = () => {
    try {
      return JSON.parse(root.sessionStorage.getItem(SKEY) || 'null');
    } catch (e) {
      return null;
    }
  };
  const sessSet = (value) => {
    try {
      if (value) root.sessionStorage.setItem(SKEY, JSON.stringify(value));
      else root.sessionStorage.removeItem(SKEY);
    } catch (e) {
      /* Storage can be blocked. */
    }
  };
  const reload = () => (HAK.reloadAfterWrites ? HAK.reloadAfterWrites() : location.reload());

  async function save(expected, next, beforeWrite) {
    if (HAK.Store.flush) await HAK.Store.flush();
    beforeWrite?.();
    if (HAK.DB && HAK.DB.usable()) {
      const sqlite = HAK.Storage && HAK.Storage.mode === 'sqlite';
      await HAK.DB.kvCas(
        KEY,
        (current) =>
          JSON.stringify(current) === JSON.stringify(expected) || (!sqlite && current === undefined)
            ? null
            : 'Cài đặt đăng nhập đã thay đổi ở cửa sổ khác. Hãy tải lại ứng dụng.',
        next
      );
      HAK.Store.set(KEY, next, { dbCommitted: true });
    } else {
      if (JSON.stringify(rawData()) !== JSON.stringify(expected)) throw new Error('Cài đặt đăng nhập đã thay đổi. Hãy tải lại ứng dụng.');
      if (HAK.Store.set(KEY, next) === false) throw new Error('Không lưu được cấu hình đăng nhập.');
    }
    await HAK.NativeSession?.syncAccounts?.(); // kho tài khoản native theo kịp thay đổi tài khoản (chỉ quản trị đồng bộ được)
  }

  /** Dữ liệu đăng nhập mới. Chế độ tài khoản giữ các tài khoản khác (thay đúng tài khoản `account` tại chỗ); về một người thì
   * tài khoản cũ chuyển sang archivedUsers (không đăng nhập được). Quản trị bản cài (`install`) luôn được giữ. */
  function modeData(previous, mode, account, rec) {
    const prev = previous.v === 2 && previous.mode === 'account' && Array.isArray(previous.users) ? previous.users : [];
    const known = account && prev.some((u) => u.id === account.id);
    const id = known && previous.profileId ? previous.profileId : account ? account.id : previous.profileId || 'u' + newStamp();
    const users = !account ? [] : known ? prev.map((u) => (u.id === account.id ? account : u)) : [account];
    const next = { v: 2, mode, profileId: id, users };
    if (rec) next.rec = rec;
    const kept = [...(previous.archivedUsers || []), ...(mode === 'single' && !account ? prev : [])];
    if (kept.length) next.archivedUsers = kept.slice(-50);
    if (previous.install) next.install = previous.install;
    if (previous.station) next.station = previous.station;
    return next;
  }

  // Older administrator credentials may be verified once to migrate the machine. Former staff accounts never grant access.
  const legacyLogin = (d) => d.v !== 2 && Array.isArray(d.users) && d.users.some((u) => u.role === 'admin');
  const loginUser = (d, name, recovery = false) =>
    (d.users || []).find((u) => u.username === name && (d.v === 2 || u.role === 'admin') && (recovery || !u.disabled));
  const newStamp = () => rand(24);
  function migratedAccount(u) {
    const { id, username, name, salt, hash, alg, iter } = u;
    return { id, username, name, salt, hash, alg, iter, stamp: newStamp() };
  }

  /* v2.16.2: băm mới = PBKDF2-SHA-256 (WebCrypto, 210.000 vòng) → { alg:'p2', iter, salt, hash }. Bản ghi cũ (SHA-256 × 2.000 vòng, không có alg) vẫn đăng nhập được
   * và được băm lại sang PBKDF2 ngay lần đăng nhập đúng kế tiếp. Trình duyệt không có WebCrypto → rơi về băm cũ (vẫn dùng được). */
  const PW_ITER = 210000,
    subtleHas = () => !!(root.crypto && root.crypto.subtle && root.TextEncoder);
  async function pbkdf2hex(secret, salt, iter) {
    const enc = new TextEncoder(),
      key = await root.crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
    const bits = await root.crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: iter },
      key,
      256
    );
    return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  async function hashRec(secret) {
    const salt = rand(16);
    return subtleHas()
      ? { alg: 'p2', iter: PW_ITER, salt, hash: await pbkdf2hex(secret, salt, PW_ITER) }
      : { salt, hash: hashPw(secret, salt) };
  }
  async function verifyRec(rec, secret) {
    if (!rec || !rec.salt || !rec.hash) return false;
    if (rec.alg === 'p2') return subtleHas() && (await pbkdf2hex(secret, rec.salt, rec.iter || PW_ITER)) === rec.hash;
    return hashPw(secret, rec.salt) === rec.hash;
  }
  const isLegacy = (rec) => !!(rec && rec.salt && rec.alg !== 'p2');
  async function setPassword(u, pw) {
    delete u.alg;
    delete u.iter;
    Object.assign(u, await hashRec(pw));
  }
  const checkPw = (u, pw) => verifyRec(u, pw);
  function pwProblem(pw) {
    return String(pw || '').length < 8 ? 'Mật khẩu tối thiểu 8 ký tự.' : '';
  }
  async function setRecovery(d) {
    const code = newRecoveryCode();
    d.rec = await hashRec(normCode(code));
    return code;
  }

  const b64Bytes = (s) => {
    const bin = atob(
      String(s).replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '') + '==='.slice((String(s).replace(/\s+/g, '').length + 3) % 4)
    );
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  };
  async function importPub(b64) {
    const raw = b64Bytes(b64);
    if (raw.length !== 65 || raw[0] !== 4)
      throw new Error('Khóa công khai không đúng (cần 65 byte, dạng base64 lấy từ công cụ khôi phục).');
    return root.crypto.subtle.importKey('raw', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  }
  /** Kiểm tra mã phản hồi — trả '' nếu hợp lệ, ngược lại là lý do. */
  async function checkReset(pubB64, chal, user, code) {
    let b;
    try {
      b = b64Bytes(String(code || '').trim());
    } catch (e) {
      return 'Mã phản hồi không đúng định dạng.';
    }
    if (b.length !== 68) return 'Mã phản hồi không đúng định dạng (thiếu / thừa ký tự).';
    const exp = ((b[0] << 24) >>> 0) + (b[1] << 16) + (b[2] << 8) + b[3],
      now = Date.now() / 1000;
    if (exp < now) return 'Mã phản hồi đã hết hạn — xin mã mới.';
    if (exp > now + 2 * 86400) return 'Mã phản hồi không hợp lệ (hạn dùng bất thường — kiểm tra đồng hồ máy).';
    const key = await importPub(pubB64);
    const ok = await root.crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      b.slice(4),
      new TextEncoder().encode('HAK-RESET|1|' + chal + '|' + user + '|' + exp)
    );
    return ok ? '' : 'Mã phản hồi không khớp mã yêu cầu / tên đăng nhập của máy này.';
  }

  /* ---------------- v2.7.3 MẬT KHẨU CHỦ CỦA NHÓM (Thủy chốt phương án A, 07/10/2026) ----------------
   * 1 câu mật khẩu dài cho cả nhóm, đi kèm Gói cấu hình như khóa nhóm → quên mật khẩu Quản trị ở bất kỳ máy nào: tự đặt lại ngay trong app
   * (không cần file .key / công cụ exe). Máy chỉ lưu d.master = { salt, iter, hash: PBKDF2-SHA256(câu đã chuẩn hóa), fp, at } — không lưu câu gốc.
   * Chuẩn hóa: NFC, gộp khoảng trắng, bỏ khoảng trắng 2 đầu (PHÂN BIỆT hoa / thường). Sai 5 lần → khóa 30 giây (như đăng nhập). */
  const MP_ITER = 310000;
  const normMaster = (s) =>
    String(s || '')
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .trim();
  const toB64 = (u8) => btoa(String.fromCharCode.apply(null, Array.from(u8)));
  async function masterHash(pass, saltB64, iter) {
    const key = await root.crypto.subtle.importKey('raw', new TextEncoder().encode(normMaster(pass)), 'PBKDF2', false, ['deriveBits']);
    const bits = await root.crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: b64Bytes(saltB64), iterations: iter || MP_ITER },
      key,
      256
    );
    return toB64(new Uint8Array(bits));
  }
  async function checkMaster(m, pass) {
    return !!(m && m.salt && m.hash) && (await masterHash(pass, m.salt, m.iter)) === m.hash;
  }
  /* ---------------- Màn hình chặn (đăng nhập / tạo quản trị / khôi phục) ---------------- */
  let gate = null,
    resolveGate = null;
  function showGate(html) {
    if (!gate) {
      gate = document.createElement('div');
      gate.id = 'authGate';
      gate.className = 'auth-gate';
      document.body.appendChild(gate);
    }
    document.body.classList.add('auth-locked');
    gate.innerHTML =
      '<div class="auth-card card"><div class="card-body p-4">' +
      '<div class="d-flex align-items-center gap-3 mb-3"><div class="sb-logo">HAK</div><div><div class="fw-bold">QUẢN LÝ XUẤT HÀNG</div><div class="small muted">HAK Group · chạy offline trên máy này</div></div></div>' +
      html +
      '</div></div>';
    const f = gate.querySelector('input');
    if (f) f.focus();
  }
  function hideGate() {
    if (gate) {
      gate.remove();
      gate = null;
    }
    document.body.classList.remove('auth-locked');
  }
  const err = (t) => {
    const e = gate && gate.querySelector('.auth-err');
    if (e) e.textContent = t || '';
  };
  const field = (id, label, type, extra) =>
    '<div class="mb-2"><label class="form-label" for="' +
    id +
    '">' +
    label +
    '</label><input class="form-control" id="' +
    id +
    '" type="' +
    (type || 'text') +
    '" autocomplete="off"' +
    (extra || '') +
    '></div>';

  function formHandler(form, action) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const button = form.querySelector('button[type=submit]');
      if (button.disabled) return;
      const controls = [...gate.querySelectorAll('button, input[type=file]')].filter((control) => !control.disabled);
      controls.forEach((control) => {
        control.disabled = true;
      });
      err('');
      try {
        await action();
      } catch (e2) {
        err(e2.message || 'Không lưu được cấu hình đăng nhập. Hãy thử lại.');
      } finally {
        controls.forEach((control) => {
          control.disabled = false;
        });
      }
    });
  }

  /* Khóa thử sai BỀN (TC-39 / chuẩn V3.3 mục 08): đếm sai và mốc mở khóa lưu ở khóa cục bộ của máy, nên tải lại trang, đổi công ty
   * hay mở lại app không làm mất. Khóa tăng dần 30 giây → 60 → … tối đa 15 phút sau mỗi 5 lần sai; đăng nhập/đặt lại đúng thì xóa.
   * Khóa này thuộc máy (không đưa vào sao lưu, khôi phục không xóa được). Đồng hồ lùi không kéo dài khóa quá mức tối đa. */
  const LOCKOUT_KEY = 'hak.auth.lockout.v1',
    LOCK_BASE_MS = 30000,
    LOCK_MAX_MS = 15 * 60000;
  /* Mỗi "nhóm khóa" (bucket) có bộ đếm riêng: 'u:<tên đăng nhập>' cho từng tài khoản (kể cả tên không tồn tại, để không lộ tên nào có thật),
   * 'install' cho Quản trị bản cài, '*' cho thao tác không gắn tài khoản (khôi phục bằng giấy phép). Khóa tài khoản này không khóa tài khoản khác.
   * Lược đồ { v: 2, b: { [nhóm]: { fails, rounds, until } } }; dạng cũ phẳng { fails, rounds, until } đọc như nhóm '*'. Tối đa 100 nhóm. */
  const MAX_BUCKETS = 100;
  /** Dữ liệu khóa hỏng (không đọc được hoặc sai cấu trúc) KHÔNG được coi là "chưa có khóa": đóng an toàn, tạm khóa 15 phút rồi tự lành. */
  const plain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  function lockCorrupt() {
    const s = HAK.Store && HAK.Store.get(LOCKOUT_KEY, null);
    if (s === null || s === undefined) {
      try {
        const raw = root.localStorage && root.localStorage.getItem(LOCKOUT_KEY);
        if (raw !== null && raw !== undefined) JSON.parse(raw);
      } catch (e) {
        return true; // có dữ liệu nhưng không đọc được
      }
      return false;
    }
    if (!plain(s)) return true;
    if (s.v === 2) return !plain(s.b) || Object.values(s.b).some((x) => !plain(x));
    return false; // dạng phẳng cũ hoặc rỗng
  }
  const readAll = () => {
    const s = (HAK.Store && HAK.Store.get(LOCKOUT_KEY, null)) || {};
    return s && s.v === 2 && plain(s.b) ? s.b : s && (s.fails || s.until || s.rounds) ? { '*': s } : {};
  };
  const num = (x) => (Number.isFinite(+x) ? +x : 0);
  const readLock = (who = '*') => {
    const s = readAll()[who] || {};
    return { fails: Math.max(0, num(s.fails)), rounds: Math.max(0, num(s.rounds)), until: num(s.until) };
  };
  const writeLock = (s, who = '*') => {
    const b = { ...readAll(), [who]: s };
    if (!s.fails && !s.rounds && !s.until) delete b[who];
    const keys = Object.keys(b);
    if (keys.length > MAX_BUCKETS) {
      keys.sort((x, y) => num(b[x].until) - num(b[y].until)); // bỏ nhóm cũ / ít nguy cơ nhất trước
      keys.slice(0, keys.length - MAX_BUCKETS).forEach((k) => delete b[k]);
    }
    if (HAK.Store.set(LOCKOUT_KEY, { v: 2, b }) === false)
      throw new Error('Không lưu được trạng thái khóa đăng nhập; từ chối thử tiếp để an toàn.');
  };
  function checkAttempts(who = '*') {
    if (lockCorrupt()) {
      // Ghi bản lành tạm khóa 15 phút (không im lặng xóa khóa); ghi không được thì vẫn từ chối.
      try {
        HAK.Store.set(LOCKOUT_KEY, { v: 2, b: { '!heal': { fails: 0, rounds: 1, until: Date.now() + LOCK_MAX_MS } } }); // áp cho MỌI tài khoản
      } catch (e) {
        /* vẫn từ chối bên dưới */
      }
      throw new Error('Dữ liệu khóa đăng nhập bị hỏng nên tạm khóa 15 phút. Sau đó thử lại; dữ liệu và tài khoản không bị ảnh hưởng.');
    }
    const left = Math.min(Math.max(readLock(who).until, readLock('!heal').until) - Date.now(), LOCK_MAX_MS);
    if (left > 0) throw new Error('Sai nhiều lần. Thử lại sau ' + Math.ceil(left / 1000) + ' giây.');
  }
  function rejected(message, who = '*') {
    const s = readLock(who);
    s.fails += 1;
    if (s.fails >= 5) {
      s.until = Date.now() + Math.min(LOCK_BASE_MS * 2 ** s.rounds, LOCK_MAX_MS);
      s.rounds += 1;
      s.fails = 0;
    }
    writeLock(s, who);
    throw new Error(message);
  }
  function clearAttempts(who = '*') {
    const s = readLock(who);
    if (s.fails || s.rounds || s.until) writeLock({ fails: 0, rounds: 0, until: 0 }, who);
  }
  const lockOf = (name) => 'u:' + normUser(name);
  function newPassword(form) {
    const pw = form.querySelector('#auPw').value;
    const problem = pwProblem(pw);
    if (problem) throw new Error(problem);
    if (pw !== form.querySelector('#auPw2').value) throw new Error('Hai lần nhập mật khẩu không khớp.');
    return pw;
  }
  function accountForm() {
    return (
      '<form id="authForm">' +
      field('auName', 'Họ tên') +
      field('auUser', 'Tên đăng nhập') +
      field('auPw', 'Mật khẩu (ít nhất 8 ký tự)', 'password') +
      field('auPw2', 'Nhập lại mật khẩu', 'password') +
      '<div class="auth-err text-danger small mb-2" role="status"></div><button class="btn btn-primary w-100" type="submit">Tạo tài khoản</button></form>'
    );
  }

  function screenSetup(firstRun) {
    showGate(
      '<h5 class="mb-2">' +
        (firstRun ? 'Chọn chế độ sử dụng' : 'Bật đăng nhập bằng tài khoản') +
        '</h5>' +
        (firstRun
          ? '<button class="btn btn-outline-primary w-100 mb-3" type="button" id="auSingle">Bỏ qua · Một người sử dụng</button><h6>Sử dụng tài khoản đăng nhập</h6>'
          : '') +
        accountForm() +
        (firstRun && HAK.Backup && HAK.Backup.packRead
          ? '<div class="mt-3"><label class="small link-primary">Nhập gói cấu hình<input type="file" id="auPack" accept=".json,application/json" hidden></label></div>'
          : '') +
        (!firstRun ? '<button class="btn btn-outline-secondary w-100 mt-2" type="button" id="auCancel">Hủy</button>' : '')
    );
    const form = $('#authForm');
    const single = $('#auSingle');
    const picker = $('#auPack');
    if (picker)
      picker.addEventListener('change', async (e) => {
        if (!e.target.files[0]) return;
        try {
          const file = e.target.files[0];
          screenPack(await HAK.Backup.packRead(file), file.name);
        } catch (x) {
          err(x.message);
        }
      });
    const close = $('#auCancel');
    if (close) close.addEventListener('click', hideGate);
    const expected = rawData();
    if (single)
      single.addEventListener('click', async () => {
        single.disabled = true;
        form.querySelector('button').disabled = true;
        if (picker) picker.disabled = true;
        try {
          const next = modeData(expected || {}, 'single');
          await save(expected, next);
          enterSingle(next);
        } catch (e) {
          err(e.message);
          single.disabled = false;
          form.querySelector('button').disabled = false;
          if (picker) picker.disabled = false;
        }
      });
    formHandler(form, async () => {
      const name = $('#auName').value.trim(),
        username = normUser($('#auUser').value);
      if (!name || name.length > 80) throw new Error('Nhập họ tên từ 1 đến 80 ký tự.');
      if (!/^[a-z0-9._-]{2,32}$/.test(username)) throw new Error('Tên đăng nhập 2–32 ký tự, gồm chữ không dấu, số hoặc dấu . _ -.');
      const password = newPassword(form);
      HAK.NativeSession?.remember?.(username, password);
      const account = { id: (expected && expected.profileId) || 'u' + newStamp(), username, name, stamp: newStamp() };
      await setPassword(account, password);
      const next = modeData(expected || {}, 'account', account);
      const code = await setRecovery(next);
      await save(expected, next);
      screenRecovery(code, () => {
        if (firstRun) login(account);
        else {
          cur = account;
          loggedIn = true;
          enter(curCo);
          renderAccount();
        }
      });
    });
  }

  /** v2.6.4: xem trước + áp dụng gói cấu hình ngay ở lần cài đầu (chưa có Quản trị). */
  function screenPack(j, name) {
    showGate(
      '<h5 class="mb-1">📦 Gói cấu hình cài đặt</h5><div class="small muted mb-2">' +
        esc(name) +
        '</div>' +
        HAK.Backup.packSummaryHtml(j) +
        '<div class="small muted mb-3">Sau khi áp dụng, app tải lại để bạn tiếp tục chọn chế độ sử dụng.</div>' +
        '<button class="btn btn-primary w-100" type="button" id="auPkApply">Áp dụng gói</button><div class="auth-err text-danger small mt-2" role="status"></div><div class="text-center mt-3"><a href="#" class="small" id="auBack">← Quay lại</a></div>'
    );
    $('#auBack').addEventListener('click', (e) => {
      e.preventDefault();
      screenSetup(true);
    });
    $('#auPkApply').addEventListener('click', async (e) => {
      const button = e.currentTarget;
      button.disabled = true;
      try {
        HAK.UI.toast(HAK.Backup.packMsg(await HAK.Backup.packApply(j)), 'success');
        await reload();
      } catch (x) {
        err(x.message);
      } finally {
        button.disabled = false;
      }
    });
  }
  function screenRecovery(code, next) {
    showGate(
      '<h5 class="mb-1">🔑 Mã khôi phục</h5><div class="small mb-3">Cất mã này để đặt lại mật khẩu khi cần. Mã chỉ hiển thị ở bước này.</div>' +
        '<div class="auth-code mono text-center mb-3">' +
        esc(code) +
        '</div>' +
        '<div class="d-flex gap-2 mb-3"><button class="btn btn-outline-primary flex-fill" type="button" id="auCopy">📋 Sao chép</button><button class="btn btn-outline-primary flex-fill" type="button" id="auSave">⬇ Tải file .txt</button></div>' +
        '<div class="form-check mb-3"><input class="form-check-input" type="checkbox" id="auKept"><label class="form-check-label" for="auKept">Tôi đã cất mã khôi phục</label></div>' +
        '<button class="btn btn-primary w-100" type="button" id="auNext" disabled>Tiếp tục</button>'
    );
    const txt =
      'HAK - QUAN LY XUAT HANG\r\nMa khoi phuc tai khoan: ' + code + '\r\nTao luc: ' + new Date().toLocaleString('vi-VN') + '\r\n';
    $('#auCopy').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code);
        HAK.UI.toast('Đã sao chép mã khôi phục.', 'success');
      } catch (e) {
        HAK.UI.toast('Không sao chép được — hãy tải file .txt.', 'warning');
      }
    });
    $('#auSave').addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' }));
      a.download = 'HAK_MaKhoiPhuc.txt';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    $('#auKept').addEventListener('change', (e) => {
      $('#auNext').disabled = !e.target.checked;
    });
    $('#auNext').addEventListener('click', next);
  }

  function screenLogin() {
    const d = data();
    showGate(
      '<h5 class="mb-3">Đăng nhập</h5>' +
        (legacyLogin(d) ? '<p class="small muted">Đăng nhập bằng tài khoản Quản trị cũ để chuyển sang chế độ một tài khoản.</p>' : '') +
        '<form id="authForm">' +
        field('auUser', 'Tên đăng nhập') +
        field('auPw', 'Mật khẩu', 'password') +
        '<div class="auth-err text-danger small mb-2" role="status"></div><button class="btn btn-primary w-100" type="submit">Đăng nhập</button></form>' +
        '<button class="btn btn-link w-100 mt-2" type="button" id="auForgot">Quên mật khẩu?</button>'
    );
    formHandler($('#authForm'), async () => {
      const who = lockOf($('#auUser').value);
      checkAttempts(who);
      const old = rawData();
      const account = loginUser(old || {}, normUser($('#auUser').value));
      const password = $('#auPw').value;
      if (HAK.NativeSession?.enrolled?.()) {
        // Đã có kho native: HAKDocs là nơi xác minh mật khẩu; bản ghi tài khoản của app chỉ cho biết hồ sơ hiển thị.
        const native = await HAK.NativeSession.login(normUser($('#auUser').value), password);
        if (native !== 'active' || !account) {
          $('#auPw').value = '';
          rejected('Sai tên đăng nhập hoặc mật khẩu.', who);
        }
        clearAttempts(who);
        return login(account);
      }
      if (!(await checkPw(account, password))) {
        $('#auPw').value = '';
        rejected('Sai tên đăng nhập hoặc mật khẩu.', who);
      }
      clearAttempts(who);
      HAK.NativeSession?.remember?.(normUser($('#auUser').value), password);
      if (!legacyLogin(old)) return login(account);
      const next = migratedAccount(account);
      if (isLegacy(next) && subtleHas()) await setPassword(next, password);
      const state = modeData(old, 'account', next);
      const code = await setRecovery(state);
      await save(old, state);
      screenRecovery(code, () => login(next));
    });
    $('#auForgot').addEventListener('click', () => screenForgot('code'));
  }

  function screenForgot(method) {
    const old = rawData();
    const legacy = legacyLogin(old);
    const master = legacy && old.master;
    const group = legacy && old.groupPub;
    // A challenge is bound to this recovery screen and expires with it.
    const challenge = method === 'group' ? rand(12, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') : '';
    const label = method === 'master' ? 'Mật khẩu chủ của nhóm' : method === 'group' ? 'Mã phản hồi' : 'Mã khôi phục';
    showGate(
      '<h5 class="mb-3">Đặt lại mật khẩu</h5>' +
        (challenge
          ? '<p class="small">Gửi mã yêu cầu và tên Quản trị cho người giữ công cụ khôi phục cũ.</p><div class="auth-code mono text-center mb-2">' +
            esc(challenge) +
            '</div>'
          : '') +
        '<form id="authForm">' +
        field('auUser', 'Tên đăng nhập') +
        field('auCode', label, method === 'master' ? 'password' : 'text') +
        field('auPw', 'Mật khẩu mới (ít nhất 8 ký tự)', 'password') +
        field('auPw2', 'Nhập lại mật khẩu mới', 'password') +
        '<div class="auth-err text-danger small mb-2" role="status"></div><button class="btn btn-primary w-100" type="submit">Đặt lại mật khẩu</button></form>' +
        (method !== 'code' ? '<button class="btn btn-link" id="auCodeMode" type="button">Dùng mã khôi phục</button>' : '') +
        (master && method !== 'master' ? '<button class="btn btn-link" id="auMaster" type="button">Dùng mật khẩu chủ cũ</button>' : '') +
        (group && method !== 'group' ? '<button class="btn btn-link" id="auTool" type="button">Dùng công cụ khôi phục cũ</button>' : '') +
        (old && old.v === 2 && old.mode === 'account'
          ? '<button class="btn btn-link" id="auLicense" type="button">Khôi phục bằng giấy phép HAK</button>'
          : '') +
        (recoveryAvailable() ? '<button class="btn btn-link" id="auRec1" type="button">Khôi phục bằng CapPhep (mã HAKRA1)</button>' : '') +
        '<button class="btn btn-link w-100" id="auBack" type="button">Quay lại đăng nhập</button>'
    );
    const license = $('#auLicense');
    if (license) license.addEventListener('click', screenLicense);
    const rec1 = $('#auRec1');
    if (rec1) rec1.addEventListener('click', () => screenRec1('company'));
    const options = { auCodeMode: 'code', auMaster: 'master', auTool: 'group' };
    for (const [id, option] of Object.entries(options)) {
      const button = $('#' + id);
      if (button) button.addEventListener('click', () => screenForgot(option));
    }
    $('#auBack').addEventListener('click', screenLogin);
    formHandler($('#authForm'), async () => {
      const user = normUser($('#auUser').value),
        who = lockOf(user);
      checkAttempts(who);
      const account = loginUser(old, user, true);
      const secret = $('#auCode').value,
        password = newPassword($('#authForm'));
      let valid = false;
      if (account) {
        if (method === 'master') valid = await checkMaster(master, secret);
        else if (method === 'group') valid = !(await checkReset(group.key, challenge, user, secret));
        else valid = await verifyRec(old.rec, normCode(secret));
      }
      if (!valid) rejected('Tên đăng nhập hoặc thông tin khôi phục không đúng.', who);
      const next = migratedAccount(account);
      await setPassword(next, password);
      const state = modeData(old, 'account', next);
      const recovery = await setRecovery(state);
      await save(old, state);
      clearAttempts(who);
      screenRecovery(recovery, () => login(next));
    });
  }

  /** Khôi phục bằng giấy phép HAK: tạo yêu cầu HAK4…, nhận mã HAKA4… và file .haksetup, xác minh rồi cho đặt mật khẩu mới (tài khoản, dữ liệu, mã khôi phục giữ nguyên). */
  async function screenLicense() {
    const L = HAK.AuthLicense;
    let state = rawData();
    const pub = root.HAK_RECOVERY_PUB;
    const backButton = '<button class="btn btn-link w-100" id="auBack" type="button">Quay lại đăng nhập</button>';
    const stop = (message) => {
      showGate('<h5 class="mb-3">Khôi phục bằng giấy phép HAK</h5><p role="alert">' + esc(message) + '</p>' + backButton);
      $('#auBack').addEventListener('click', screenLogin);
    };
    if (!L || !pub)
      return stop('Bản cài này chưa có khóa công khai của HAK nên chưa dùng được cách này. Hãy dùng mã khôi phục, hoặc liên hệ HAK.');
    let request;
    try {
      // Yêu cầu đang chờ còn hợp lệ (đúng máy, đúng khóa riêng, trong hạn, chưa hoàn thành) được giữ khi mở lại màn hình; chỉ tạo mới khi không còn hợp lệ.
      request = await HAK.License.beginRequest();
    } catch (e) {
      return stop(e.message);
    }
    showGate(
      '<h5 class="mb-2">Khôi phục bằng giấy phép HAK</h5>' +
        '<p class="small">Gửi mã yêu cầu dưới đây cho HAK. Nhận lại mã cấp phép (HAKA4…) và file .haksetup, nhập cả hai để đặt mật khẩu mới. Tài khoản và dữ liệu được giữ nguyên.</p>' +
        '<textarea class="form-control mono mb-1" id="auReq" rows="4" readonly aria-label="Mã yêu cầu HAK4">' +
        esc(request) +
        '</textarea>' +
        '<div class="mb-2"><button class="btn btn-sm btn-outline-secondary" id="auCopy" type="button">📋 Sao chép mã yêu cầu</button> <span class="small muted" id="auCopyMsg" role="status"></span></div>' +
        '<form id="authForm">' +
        field('auCode', 'Mã cấp phép của HAK (HAKA4…)') +
        '<div class="mb-2"><label class="form-label" for="auSetup">File .haksetup do HAK cấp</label><input class="form-control" id="auSetup" type="file" accept=".haksetup,.json,application/json"></div>' +
        field('auPw', 'Mật khẩu mới (ít nhất 8 ký tự)', 'password') +
        field('auPw2', 'Nhập lại mật khẩu mới', 'password') +
        '<div class="auth-err text-danger small mb-2" role="status"></div><button class="btn btn-primary w-100" type="submit">Đặt lại mật khẩu</button></form>' +
        backButton
    );
    $('#auBack').addEventListener('click', screenLogin);
    $('#auCopy').addEventListener('click', () => HAK.License.copyText($('#auReq'), $('#auCopyMsg')));
    formHandler($('#authForm'), async () => {
      checkAttempts();
      const password = newPassword($('#authForm'));
      const account = state.users[0];
      const file = $('#auSetup').files[0];
      if (file && file.size > 32768) rejected('File .haksetup quá lớn.');
      const grant = await HAK.License.openGrant({ code: $('#auCode').value, setup: file ? await file.text() : null });
      if (grant.reason) rejected(grant.reason);
      // Đối chiếu mã số thuế của giấy phép với công ty / dữ liệu lưu trên máy trước khi cho đặt lại mật khẩu.
      const taxReason = HAK.License.recoveryTaxReason(grant.grant.company);
      if (taxReason) rejected(taxReason);
      if (!account) rejected('Không tìm thấy tài khoản để đặt lại mật khẩu.');
      const next = migratedAccount(account);
      await setPassword(next, password);
      await save(state, modeData(state, 'account', next, state.rec));
      await HAK.License.consume(); // yêu cầu đã dùng bị bỏ nên cặp mã và file này không dùng lại được
      clearAttempts();
      if (HAK.Audit && HAK.Audit.log)
        await HAK.Audit.log({
          action: 'AUTH_RESET_BY_LICENSE',
          entity: 'auth',
          id: account.id,
          actor: account.username,
          after: 'mst=' + grant.grant.company.MST + '; request=' + request,
        });
      login(next);
    });
  }

  function paintIdentity() {
    const box = $('#topUser'),
      co = companies().find((c) => c.id === curCo);
    document.body.dataset.company = curCo;
    if (!box) return;
    box.innerHTML =
      (co
        ? '<button class="btn btn-sm btn-primary text-truncate" style="max-width:220px" id="btnCompany" type="button" title="Công ty làm việc: ' +
          esc(co.name) +
          '">🏢 ' +
          esc(co.short || co.name) +
          (allowedCos().length > 1 ? ' ▾' : '') +
          '</button>'
        : '') +
      (loggedIn
        ? '<span class="badge badge-soft rounded-pill text-truncate d-none d-sm-inline" style="max-width:180px">👤 ' +
          esc(cur.name) +
          '</span><button class="btn btn-sm btn-outline-secondary" id="btnLogout" type="button" aria-label="Đăng xuất">🔒<span class="d-none d-md-inline"> Đăng xuất</span></button>'
        : '');
    const button = $('#btnCompany');
    if (button && allowedCos().length > 1) button.addEventListener('click', () => screenCompany(true));
    if (loggedIn) $('#btnLogout').addEventListener('click', () => guardedLeave('đăng xuất', logout));
  }

  function rememberCompany(co) {
    sessSet({ uid: cur.id, stamp: cur.stamp, co });
    const last = HAK.Store.get(LASTCO, {}) || {};
    if (last[cur.id] !== co) HAK.Store.set(LASTCO, { ...last, [cur.id]: co }, { optional: true }); // tùy chọn cá nhân: lỗi ghi không được chặn việc vào app
  }
  // Nạp lại sau đăng nhập đầu: nếu ghi tùy chọn "công ty gần nhất" lỗi tạm thời thì ghi lại và thử lại; cuối cùng vẫn nạp lại
  // (đây chỉ là tùy chọn cá nhân; không để cổng đăng nhập kẹt vô thời hạn khi flush thất bại).
  async function reloadResilient(co) {
    for (let i = 0; i < 3; i++) {
      if ((await reload()) !== false) return; // reloadAfterWrites không ném lỗi: trả false khi chưa nạp lại được
      await new Promise((ok) => setTimeout(ok, 300 * (i + 1)));
      const last = HAK.Store.get(LASTCO, {}) || {};
      HAK.Store.set(LASTCO, { ...last, [cur.id]: co }, { optional: true });
    }
    location.reload();
  }
  async function enter(co) {
    curCo = co;
    rememberCompany(co);
    try {
      await HAK.NativeSession?.establish?.(co);
    } catch (e) {
      // Công ty không được cấp trong kho native: không vào app bằng phiên cũ.
      return logout();
    }
    if (HAK.NativeSession?.needsReload) {
      // Đăng nhập native lần đầu trong cửa sổ này: nạp lại để toàn bộ dữ liệu được đọc bằng phiên native, không bằng phiên khởi động.
      HAK.NativeSession.needsReload = false;
      reloadResilient(co);
      return new Promise(() => {});
    }
    hideGate();
    paintIdentity();
    HAK.License?.watchExpiry?.();
    if (resolveGate) {
      const done = resolveGate;
      resolveGate = null;
      done(cur);
    }
  }

  async function login(account) {
    cur = account;
    loggedIn = true;
    await HAK.NativeSession?.signIn?.(); // chọn công ty theo danh sách công ty của phiên native
    const allowed = allowedCos();
    if (allowed.length > 1) screenCompany(false);
    else enter(allowed[0] || '');
  }

  function enterSingle(d) {
    cur = { id: d.profileId, name: 'Một người sử dụng' };
    loggedIn = false;
    const allowed = allowedCos(),
      session = sessGet(),
      last = (HAK.Store.get(LASTCO, {}) || {})[cur.id];
    const preferred = session && session.uid === cur.id ? session.co : last;
    enter(allowed.includes(preferred) ? preferred : allowed[0] || '');
  }

  /** Màn chọn công ty làm việc. switching = đang trong app bấm "đổi công ty" (có nút Hủy, chọn xong tải lại app). */
  function screenCompany(switching) {
    const allowed = allowedCos(),
      last = (HAK.Store.get(LASTCO, {}) || {})[cur.id];
    const pre = switching ? curCo : allowed.indexOf(last) >= 0 ? last : allowed[0];
    const cos = companies().filter((c) => allowed.indexOf(c.id) >= 0);
    showGate(
      '<h5 class="mb-1">Chọn công ty làm việc</h5><div class="small muted mb-3">Công ty chọn ở đây là <b>bên xuất</b> (ô "Của" / chủ lâm sản) mặc định ở mọi trang; Danh mục, Lưu trữ, Báo cáo mặc định lọc theo công ty này.</div>' +
        '<div class="d-grid gap-2" id="auCos">' +
        cos
          .map(
            (c) =>
              '<button type="button" class="btn text-start auth-co' +
              (c.id === pre ? ' active' : '') +
              '" data-co="' +
              esc(c.id) +
              '">' +
              '<div class="fw-semibold">' +
              esc(c.short ? c.short + ' — ' + c.name : c.name) +
              (c.id === last && !switching ? ' <span class="badge badge-soft ms-1">lần trước</span>' : '') +
              (switching && c.id === curCo ? ' <span class="badge badge-soft ms-1">đang làm</span>' : '') +
              '</div>' +
              '<div class="small muted">' +
              esc([c.tax ? 'MST ' + c.tax : '', c.address].filter(Boolean).join(' · ')) +
              '</div></button>'
          )
          .join('') +
        '</div>' +
        (switching
          ? '<div class="small muted mt-3">Đổi công ty sẽ tải lại app — dữ liệu đã nạp (đợt Excel, form, danh mục…) vẫn giữ.</div><button class="btn btn-outline-secondary w-100 mt-2" type="button" id="auCancel">Hủy</button>'
          : '')
    );
    const act = gate.querySelector('.auth-co.active');
    if (act) act.focus();
    gate.querySelector('#auCos').addEventListener('click', (e) => {
      const b = e.target.closest('[data-co]');
      if (!b) return;
      if (!switching) return enter(b.dataset.co);
      if (b.dataset.co === curCo) {
        hideGate();
        return;
      }
      guardedLeave('đổi công ty', () => {
        rememberCompany(b.dataset.co);
        reload();
      });
    });
    if (switching) gate.querySelector('#auCancel').addEventListener('click', hideGate);
  }

  /** Trước khi đổi công ty / đăng xuất: drain tác vụ nền, hỏi Lưu / Bỏ / Hủy với biểu mẫu chưa lưu (TC-16/17/43). Không ép thoát. */
  async function guardedLeave(action, proceed) {
    if (HAK.Tasks && HAK.Tasks.drain) {
      const r = await HAK.Tasks.drain({ action });
      if (r !== 'ok') return false;
    }
    try {
      await proceed();
    } catch (e) {
      if (HAK.Tasks && HAK.Tasks.endDrain) HAK.Tasks.endDrain(); // đóng không xong: quay lại làm việc bình thường
      if (HAK.UI && HAK.UI.toast) HAK.UI.toast(e.message || 'Không thực hiện được.', 'error');
      return false;
    }
    return true;
  }
  async function logout() {
    Object.keys(stepAt).forEach((k) => delete stepAt[k]);
    // Ghi nốt dữ liệu đang chờ KHI PHIÊN CÒN HỢP LỆ (tối đa vài giây). Sau khi thu hồi phiên, các lần ghi còn dở sẽ bị 401 mãi mãi
    // và reloadAfterWrites chờ chúng → màn hình "Đang đăng xuất…" treo, không bao giờ về trang đăng nhập (lỗi đã gặp ở bước 6 e2e BKLS).
    try {
      await auditSettled(5000); // nhật ký từ chối quyền ghi bằng chính phiên này: phải xong TRƯỚC khi thu hồi phiên, kẻo bị 401 và mất sự kiện
      if (HAK.Store && HAK.Store.flush) await HAK.Store.flush(8000);
    } catch (e) {
      /* không chờ thêm: vẫn đăng xuất */
    }
    sessSet(null);
    await HAK.NativeSession?.logout?.();
    cur = null;
    loggedIn = false;
    showGate('<p class="mb-0">Đang đăng xuất…</p>');
    location.reload(); // phiên đã bị thu hồi: không còn gì có thể ghi, không chờ ghi nữa
  }

  async function applyInstallerChoice(expected) {
    const seed = root.HAK_INSTALL_LOGIN;
    if (!seed) return;
    if ((!expected || (expected.v !== 2 && !legacyLogin(expected))) && seed.state) {
      HAK.Util.validateBackupKey(KEY, seed.state);
      await save(expected, { ...seed.state, ...(expected && expected.station ? { station: expected.station } : {}) });
    }
    // SQLite and browser persistence have both finished before the native helper discards the bootstrap verifier.
    if (HAK.Storage && root.HAK_DOCS_TOKEN)
      await HAK.Storage.call('/install-login/consumed', { id: seed.id }, { timeout: 3000 }).catch(() => {});
  }

  async function require() {
    try {
      await applyInstallerChoice(rawData());
    } catch (e) {
      showGate(
        '<h5>Chưa lưu được chế độ sử dụng</h5><p role="alert">' +
          esc(e.message) +
          '</p>' +
          '<button class="btn btn-primary" type="button" id="auRetry">Thử lại</button>'
      );
      $('#auRetry').addEventListener('click', reload);
      return new Promise(() => {});
    }
    const d = data();
    if (d.v === 2) {
      try {
        HAK.Util.validateBackupKey(KEY, d);
      } catch (e) {
        showGate('<h5>Không đọc được cấu hình đăng nhập</h5><p role="alert">' + esc(e.message) + '</p>');
        return new Promise(() => {});
      }
    }
    if (d.v === 2 && d.mode === 'single') return enterSingle(d);
    const session = sessGet(),
      account = d.v === 2 && d.mode === 'account' && session ? d.users.find((u) => u.id === session.uid && !u.disabled) : null;
    if (account && session && session.uid === account.id && session.stamp === account.stamp) {
      const nativeResume = await HAK.NativeSession?.resume?.(); // trước allowedCos(): danh sách công ty theo phiên native
      const allowed = allowedCos();
      // Đã có kho native: không có phiên native hợp lệ thì phải đăng nhập lại (không quay về phiên khởi động).
      const nativeOk = nativeResume === 'ok' || (nativeResume === 'none' && !HAK.Storage?.bootstrapOnly);
      if ((allowed.includes(session.co) || !allowed.length) && nativeOk) {
        cur = account;
        loggedIn = true;
        return enter(allowed.includes(session.co) ? session.co : '');
      }
    }
    return new Promise((resolve) => {
      resolveGate = resolve;
      if (account && session && session.uid === account.id && session.stamp === account.stamp) login(account);
      else if ((d.v === 2 && d.mode === 'account') || legacyLogin(d)) screenLogin();
      else screenSetup(true);
    });
  }

  /* ---------------- Vai trò, quyền và quản lý tài khoản (B4, chuẩn V3.3 mục 08) ---------------- */
  const P = () => HAK.Permissions;
  /** Vai trò của phiên hiện tại: 'admin' | 'entry' | 'view' (chế độ tài khoản), 'single' (một người), null (chưa đăng nhập / phiên hết hiệu lực).
   * Đọc lại kho mỗi lần để vai trò đổi / vô hiệu ở nơi khác có hiệu lực ngay (con dấu stamp đổi → phiên cũ mất quyền). */
  function role() {
    const d = rawData();
    if (!(d && d.v === 2 && d.mode === 'account')) return 'single';
    if (!loggedIn || !cur) return null;
    const u = (d.users || []).find((x) => x.id === cur.id && !x.disabled && x.stamp === cur.stamp);
    return u ? P().roleOf(u) : null;
  }
  const can = (perm) => !!P() && P().can(role(), perm);
  /** Quản trị chính: chế độ một người (toàn quyền), hoặc tài khoản đầu tiên (profileId) đang là Quản trị. Máy chủ vẫn kiểm tra lại. */
  function isPrimary() {
    const d = rawData();
    if (!(d && d.v === 2 && d.mode === 'account')) return role() === 'single';
    return role() === 'admin' && !!cur && cur.id === d.profileId;
  }
  /**
   * Nhật ký các lần bị từ chối quyền trong phiên làm việc này (chỉ số thứ tự + quyền + đã ghi được hay chưa; không chứa dữ liệu nghiệp vụ).
   * Mỗi lần từ chối ghi ĐÚNG MỘT dòng nhật ký, gắn `seq=N` để đối chiếu từng lần với từng bản ghi (phân biệt ghi muộn với mất sự kiện).
   */
  const denials = [];
  const denialPending = new Set();
  let denySeq = 0;
  /** Chờ mọi lần ghi nhật ký từ chối đang chạy xong (thành công hoặc thất bại); tối đa maxMs. Không ném lỗi. */
  async function auditSettled(maxMs = 8000) {
    let timer;
    try {
      await Promise.race([
        (async () => {
          while (denialPending.size) await Promise.allSettled(Array.from(denialPending));
        })(),
        new Promise((ok) => (timer = setTimeout(ok, maxMs))),
      ]);
    } finally {
      clearTimeout(timer);
    }
    return denialPending.size === 0;
  }
  /** Ném lỗi PERMISSION_DENIED (và ghi nhật ký) nếu phiên hiện tại không có quyền `perm`. */
  function authorize(perm) {
    if (can(perm)) return true;
    const e = new Error('Tài khoản không có quyền thực hiện thao tác này.');
    e.code = 'PERMISSION_DENIED';
    if (HAK.Audit && HAK.Audit.log) {
      const rec = { seq: ++denySeq, perm, logged: undefined };
      denials.push(rec);
      const pr = Promise.resolve(
        HAK.Audit.log({
          action: 'PERMISSION_DENIED',
          entity: 'auth',
          id: cur ? cur.id : null,
          actor: cur ? cur.username || cur.name : null,
          after: 'perm=' + perm + '; role=' + role() + '; seq=' + rec.seq,
        })
      )
        .then((ok) => {
          rec.logged = ok === true;
        })
        .catch(() => {
          rec.logged = false;
        })
        .finally(() => denialPending.delete(pr));
      denialPending.add(pr);
    }
    throw e;
  }
  /* ---------------- Quản trị bản cài và xác thực lại (step-up) ---------------- */
  const installRec = () => {
    const d = rawData();
    return d && d.v === 2 && d.install ? d.install : null;
  };
  /**
   * Thao tác cần xác thực lại: { kind: 'install' | 'admin' | null, label }. Thêm giấy phép công ty (company.add) dùng Quản trị bản cài nếu
   * đã thiết lập, nếu chưa thì mật khẩu của tài khoản Quản trị; cập nhật giấy phép (license.update) và các quyền khác dùng mật khẩu
   * tài khoản. Chế độ một người chưa có Quản trị bản cài: không có thông tin xác thực để hỏi (xác thực qua hệ điều hành chưa hỗ trợ).
   */
  function stepUpInfo(perm) {
    if (!(P() && P().needsStepUp(perm))) return { kind: null };
    if (perm === 'company.add' && installRec()) return { kind: 'install', label: 'Mật khẩu Quản trị bản cài' };
    const d = rawData();
    if (d && d.v === 2 && d.mode === 'account' && loggedIn) return { kind: 'admin', label: 'Mật khẩu tài khoản của bạn' };
    return { kind: null };
  }
  const stepContext = () => JSON.stringify([cur?.id || null, curCo, role()]);
  function assertStepContext(expected, perm) {
    if (stepContext() !== expected) {
      const e = new Error('Tài khoản hoặc công ty đã thay đổi. Hãy xác nhận lại thao tác.');
      e.code = 'OPERATION_CANCELLED';
      throw e;
    }
    authorize(perm);
  }
  const stepCredential = (kind) => {
    const d = rawData();
    return kind === 'install' ? installRec() : (d?.users || []).find((u) => u.id === cur?.id && !u.disabled);
  };
  const stepVerifier = (rec) => JSON.stringify([rec?.id, rec?.hash, rec?.salt, rec?.kdf, rec?.iter]);
  /** Kiểm tra quyền rồi xác thực lại bằng mật khẩu phù hợp (có khóa thử sai bền). Ném lỗi nếu sai. */
  async function stepUp(perm, password) {
    authorize(perm);
    const info = stepUpInfo(perm);
    if (!info.kind) return true;
    const context = stepContext();
    const who = info.kind === 'install' ? 'install' : lockOf(cur.username);
    checkAttempts(who);
    const rec = stepCredential(info.kind);
    const ok = rec && (await checkPw(rec, password || ''));
    assertStepContext(context, perm);
    if (stepVerifier(rec) !== stepVerifier(stepCredential(info.kind))) {
      const e = new Error('Thông tin xác thực đã thay đổi. Hãy xác nhận lại thao tác.');
      e.code = 'OPERATION_CANCELLED';
      throw e;
    }
    if (!ok) rejected('Mật khẩu xác nhận không đúng.', who);
    clearAttempts(who);
    return true;
  }
  /* Hộp nhập mật khẩu xác nhận (step-up) cho thao tác nhạy cảm đang chạy ngầm (khôi phục, đổi thư mục…). Trả chuỗi hoặc null nếu hủy. */
  function promptPassword(label) {
    return new Promise((resolve) => {
      const box = document.createElement('div');
      box.className = 'auth-gate';
      box.id = 'authStepUp';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.innerHTML =
        '<div class="auth-card"><h5 class="mb-2">Xác nhận thao tác</h5><form>' +
        field('auStepPw', label, 'password') +
        '<div class="auth-err text-danger small mb-2" role="status"></div>' +
        '<button class="btn btn-primary w-100" type="submit">Xác nhận</button>' +
        '<button class="btn btn-outline-secondary w-100 mt-2" type="button" id="auStepCancel">Hủy</button></form></div>';
      document.body.appendChild(box);
      const input = box.querySelector('input');
      const done = (v) => {
        box.remove();
        resolve(v);
      };
      box.querySelector('#auStepCancel').addEventListener('click', () => done(null));
      box.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        done(input.value);
      });
      if (input) input.focus();
    });
  }
  const STEP_WINDOW = 5 * 60000; // sau khi xác nhận đúng, cùng loại thao tác không hỏi lại trong 5 phút (chỉ trong phiên này)
  const stepAt = {};
  /** Kiểm tra quyền, rồi (chế độ tài khoản) hỏi lại mật khẩu nếu quyền yêu cầu step-up và chưa xác nhận trong 5 phút. */
  async function requireStepUp(perm) {
    authorize(perm);
    const info = stepUpInfo(perm);
    if (!info.kind) return true;
    const context = stepContext();
    const verifier = stepVerifier(stepCredential(info.kind));
    const cached = stepAt[perm];
    const now = Date.now();
    if (cached && cached.context === context && cached.verifier === verifier && now >= cached.at && now - cached.at < STEP_WINDOW)
      return true;
    const pw = await promptPassword(info.label);
    if (pw === null) {
      const e = new Error('Đã hủy xác nhận.');
      e.code = 'OPERATION_CANCELLED';
      throw e;
    }
    assertStepContext(context, perm);
    await stepUp(perm, pw);
    assertStepContext(context, perm);
    stepAt[perm] = { at: Date.now(), context, verifier: stepVerifier(stepCredential(info.kind)) };
    return true;
  }
  /** Thiết lập / đổi mật khẩu Quản trị bản cài (tách khỏi tài khoản nghiệp vụ). Cần Quản trị đăng nhập + mật khẩu của họ; nếu đã có thì
   * cần mật khẩu bản cài hiện tại. Quên mật khẩu bản cài: CHƯA có khôi phục bằng CapPhep (cần giao thức recovery được phê duyệt). */
  async function setInstallAdmin(adminPassword, newPassword, currentInstallPassword) {
    await stepUp('users.manage', adminPassword);
    const expected = rawData();
    if (expected.install) {
      checkAttempts('install');
      if (!(await checkPw(expected.install, currentInstallPassword || '')))
        rejected('Mật khẩu Quản trị bản cài hiện tại không đúng.', 'install');
      clearAttempts('install');
    }
    const problem = pwProblem(newPassword);
    if (problem) throw new Error(problem);
    const rec = { stamp: newStamp() };
    await setPassword(rec, newPassword);
    await save(expected, { ...expected, install: rec });
    await audit('INSTALL_ADMIN_SET', cur, expected.install ? 'changed' : 'created');
    return true;
  }

  const ROLE_LABEL = { admin: 'Quản trị', entry: 'Nhập liệu', view: 'Chỉ xem' };
  const userList = () => {
    const d = rawData();
    return d && d.v === 2 && d.mode === 'account' ? d.users || [] : [];
  };
  const audit = (action, user, after) =>
    HAK.Audit && HAK.Audit.log
      ? HAK.Audit.log({ action, entity: 'auth', id: user && user.id, actor: cur && (cur.username || cur.name), after }).catch(() => {})
      : null;
  /**
   * Thay đổi danh sách tài khoản (thêm / đổi vai trò / vô hiệu / đặt lại mật khẩu / xóa). Quản trị xác thực lại bằng mật khẩu của mình
   * (step-up, có khóa thử sai). Quản trị chính (tài khoản đầu = profileId) không bị xóa / hạ quyền / vô hiệu; luôn còn ≥ 1 Quản trị
   * đang hoạt động (LAST_ADMIN_PROTECTED) — kiểm tra trên danh sách KẾT QUẢ, trong cùng lần ghi có kiểm tra phiên bản (CAS).
   * op: { type:'add'|'role'|'disable'|'enable'|'reset'|'remove', id?, username?, name?, role?, password? }.
   */
  async function manageUsers(stepPassword, op) {
    authorize('users.manage');
    const who = lockOf(cur.username);
    checkAttempts(who);
    const expected = rawData();
    const self = (expected.users || []).find((u) => u.id === cur.id);
    if (!(self && (await checkPw(self, stepPassword)))) rejected('Mật khẩu xác nhận không đúng.', who);
    clearAttempts(who);
    const users = expected.users.map((u) => ({ ...u }));
    const target = op.id ? users.find((u) => u.id === op.id) : null;
    if (op.type !== 'add' && !target) throw new Error('Không tìm thấy tài khoản.');
    const primary = target && target.id === expected.profileId;
    let detail = op.type;
    if (op.type === 'add') {
      const username = normUser(op.username),
        name = String(op.name || '').trim();
      if (!name || name.length > 80) throw new Error('Nhập họ tên từ 1 đến 80 ký tự.');
      if (!/^[a-z0-9._-]{2,32}$/.test(username)) throw new Error('Tên đăng nhập 2–32 ký tự, gồm chữ không dấu, số hoặc dấu . _ -.');
      if (users.some((u) => u.username.trim().toLowerCase() === username)) throw new Error('Tên đăng nhập đã có.');
      if (!P().isRole(op.role)) throw new Error('Vai trò không hợp lệ.');
      if (users.length >= 50) throw new Error('Tối đa 50 tài khoản.');
      const problem = pwProblem(op.password);
      if (problem) throw new Error(problem);
      const u = { id: 'u' + newStamp(), username, name, role: op.role, stamp: newStamp() };
      await setPassword(u, op.password);
      users.push(u);
      detail = 'add ' + username + ' role=' + op.role;
    } else if (op.type === 'role') {
      if (!P().isRole(op.role)) throw new Error('Vai trò không hợp lệ.');
      if (primary && op.role !== 'admin') throw new Error('Quản trị chính luôn là Quản trị.');
      target.role = op.role;
      target.stamp = newStamp();
      detail = 'role ' + target.username + '=' + op.role;
    } else if (op.type === 'disable' || op.type === 'enable') {
      if (primary && op.type === 'disable') throw new Error('Không vô hiệu hóa được Quản trị chính.');
      target.disabled = op.type === 'disable';
      target.stamp = newStamp();
      detail = op.type + ' ' + target.username;
    } else if (op.type === 'reset') {
      const problem = pwProblem(op.password);
      if (problem) throw new Error(problem);
      await setPassword(target, op.password);
      target.stamp = newStamp();
      detail = 'reset ' + target.username;
    } else if (op.type === 'remove') {
      if (primary) throw new Error('Không xóa được Quản trị chính.');
      if (target.id === cur.id) throw new Error('Không tự xóa tài khoản đang đăng nhập.');
      users.splice(users.indexOf(target), 1);
      detail = 'remove ' + target.username;
    } else throw new Error('Thao tác không hợp lệ.');
    if (P().lastAdminProblem(users)) {
      const e = new Error('Phải còn ít nhất một Quản trị đang hoạt động.');
      e.code = 'LAST_ADMIN_PROTECTED';
      throw e;
    }
    await save(expected, { ...expected, users });
    await audit('USER_' + op.type.toUpperCase(), target || users[users.length - 1], detail);
    return users;
  }

  /* ---------------- Khôi phục mật khẩu quản trị bằng CapPhep: HAKR1 / HAKRA1 (đã duyệt 7/7; mặc định TẮT sau cờ capability) ---------------- */
  const R1 = () => HAK.Recovery;
  const recState = () => {
    const d = rawData();
    return (d && d.recovery) || { pending: {}, consumed: [] };
  };
  const pinnedPub = () => {
    const x = root.HAK_RECOVERY_PUB && root.HAK_RECOVERY_PUB.x;
    return x ? R1().unb64u(x, 32) : null;
  };
  /** Chế độ một người không có khôi phục (quyết định mục 6); cần cờ capability và khóa ghim. */
  const recoveryAvailable = () => {
    const d = rawData();
    return !!(R1() && R1().enabled() && d && d.v === 2 && d.mode === 'account' && root.HAK_RECOVERY_PUB && HAK.License && HAK.AuthLicense);
  };
  const recAdmins = () => userList().filter((u) => P().roleOf(u) === 'admin' && !u.disabled);
  const nowVerified = () =>
    HAK.License && HAK.License.clockCheck ? HAK.License.clockCheck() : { now: Math.floor(Date.now() / 1000), anomaly: false };
  /** Tạo yêu cầu HAKR1 cho phạm vi 'company' (cần mst + acct = id Quản trị) hoặc 'install'. Thay yêu cầu chờ cũ của phạm vi đó. */
  async function recoveryRequest(scope, opt = {}) {
    if (!recoveryAvailable()) throw new Error('Khôi phục bằng CapPhep chưa được bật.');
    const expected = rawData();
    let acct, mst;
    if (scope === 'company') {
      const target = (expected.users || []).find((u) => u.id === opt.acct && P().roleOf(u) === 'admin' && !u.disabled);
      if (!target) throw new Error('Chọn một tài khoản Quản trị đang hoạt động.');
      mst = HAK.License.normTax(opt.mst);
      if (!HAK.License.get(mst)) throw new Error('Mã số thuế phải thuộc một công ty đã có giấy phép trên máy.');
      acct = target.id;
    } else if (scope === 'install') {
      if (!expected.install) throw new Error('Chưa thiết lập Quản trị bản cài.');
      acct = 'i' + expected.install.stamp;
    } else throw new Error('Phạm vi không hợp lệ.');
    const machine = await HAK.License.ensureMachine();
    const wire = R1().makeRequest({
      scope,
      product: HAK.AuthLicense.PRODUCT,
      machine,
      rid: R1().randomB64u(16),
      nonce: R1().randomB64u(16),
      mst,
      acct,
      ts: nowVerified().now,
    });
    const cur = recState();
    const next = {
      ...expected,
      recovery: {
        pending: {
          ...cur.pending,
          [scope]: { rid: R1().parseRequest(wire).body.rid, wire, at: Date.now(), state: 'pending', acct, ...(mst ? { mst } : {}) },
        },
        consumed: cur.consumed,
      },
    };
    await save(expected, next);
    await audit('RECOVERY_REQUESTED', null, 'scope=' + scope + (mst ? '; mst=' + mst : ''));
    return wire;
  }
  /** Xác minh phản hồi theo mục 6 của đặc tả; sai thì đếm vào khóa 'rec' và ghi RECOVERY_REJECTED. Trả { grant, pending }. */
  async function recoveryVerify(scope, grantWire) {
    if (!recoveryAvailable()) throw new Error('Khôi phục bằng CapPhep chưa được bật.');
    checkAttempts('rec');
    const st = recState();
    const p = st.pending[scope];
    const clk = nowVerified();
    try {
      const r = await R1().verifyGrant(String(grantWire || '').trim(), {
        pinnedPub: pinnedPub(),
        product: HAK.AuthLicense.PRODUCT,
        machine: await HAK.License.ensureMachine(),
        pending: p ? { scope, wire: p.wire, state: p.state } : null,
        screenScope: scope,
        mst: p && p.mst,
        acct: p && p.acct,
        now: clk.now,
        clockAnomaly: clk.anomaly,
        consumed: new Set(st.consumed),
      });
      return { grant: r.grant, pending: p };
    } catch (e) {
      if (e && e.code && String(e.code).startsWith('RECOVERY_')) {
        await audit('RECOVERY_REJECTED', null, 'scope=' + scope + '; code=' + e.code);
        rejected(R1().message(e), 'rec');
      }
      throw e;
    }
  }
  /** Xác minh lại rồi đặt mật khẩu mới: ghi mật khẩu + tiêu thụ gid + bỏ pending + đổi stamp trong MỘT lần ghi có kiểm tra phiên bản. */
  async function recoveryCommit(scope, grantWire, newPw) {
    const problem = pwProblem(newPw);
    if (problem) throw new Error(problem);
    const expected = rawData();
    const { grant, pending } = await recoveryVerify(scope, grantWire);
    const cur = expected?.recovery;
    const original = cur?.pending?.[scope];
    if (original?.state !== 'pending' || original.wire !== pending.wire)
      throw new Error(R1().message({ code: 'RECOVERY_REQUEST_MISMATCH' }));
    const rec = { pending: { ...cur.pending }, consumed: [...cur.consumed, grant.gid].slice(-50) };
    delete rec.pending[scope];
    let next, lockWho;
    if (scope === 'company') {
      const target = (expected.users || []).find((u) => u.id === pending.acct && P().roleOf(u) === 'admin' && !u.disabled);
      if (!target) throw new Error('Tài khoản đích không còn hợp lệ. Hãy tạo yêu cầu mới.');
      const updated = { ...target, stamp: newStamp() };
      await setPassword(updated, newPw);
      next = { ...expected, users: expected.users.map((u) => (u.id === target.id ? updated : u)), recovery: rec };
      lockWho = lockOf(target.username);
    } else {
      if (!expected.install || pending.acct !== 'i' + expected.install.stamp)
        throw new Error('Tài khoản đích không còn hợp lệ. Hãy tạo yêu cầu mới.');
      const updated = { stamp: newStamp() };
      await setPassword(updated, newPw);
      next = { ...expected, install: updated, recovery: rec };
      lockWho = 'install';
    }
    await save(expected, next, () => {
      const clock = nowVerified();
      if (clock.anomaly) throw new Error(R1().message({ code: 'RECOVERY_CLOCK_ANOMALY' }));
      if (clock.now > grant.exp) throw new Error(R1().message({ code: 'RECOVERY_EXPIRED' }));
    }); // commit duy nhất, sau khi kiểm lại hạn qua bước băm và ghi đang chờ
    clearAttempts(lockWho);
    clearAttempts('rec');
    await audit('AUTH_RESET', null, 'scope=' + scope + '; via=HAKR1');
    return true;
  }
  function screenRec1(scope) {
    scope = scope || 'company';
    const st = recState(),
      p = st.pending[scope] && st.pending[scope].state === 'pending' ? st.pending[scope] : null;
    const lic = HAK.License.list(),
      admins = recAdmins();
    const body = p
      ? '<p class="small">Gửi mã yêu cầu cho người cấp phép HAK, nhận lại mã phản hồi (hiệu lực 15 phút) rồi nhập bên dưới.</p>' +
        '<textarea class="form-control mono mb-1" id="auR1Req" rows="4" readonly aria-label="Mã yêu cầu khôi phục">' +
        esc(p.wire) +
        '</textarea>' +
        '<div class="d-flex gap-2 mb-2"><button class="btn btn-outline-primary btn-sm" type="button" id="auR1Copy">📋 Sao chép</button><button class="btn btn-outline-secondary btn-sm" type="button" id="auR1New">Tạo yêu cầu mới</button></div>' +
        '<form id="authForm">' +
        field('auCode', 'Mã phản hồi (HAKRA1…)') +
        field('auPw', 'Mật khẩu mới (ít nhất 8 ký tự)', 'password') +
        field('auPw2', 'Nhập lại mật khẩu mới', 'password') +
        '<div class="auth-err text-danger small mb-2" role="status"></div><button class="btn btn-primary w-100" type="submit">Đặt mật khẩu mới</button></form>'
      : '<form id="authForm">' +
        (scope === 'company'
          ? '<div class="mb-2"><label class="form-label" for="auR1Mst">Công ty (mã số thuế)</label><select class="form-select" id="auR1Mst">' +
            lic.map((l) => '<option value="' + esc(l.tax) + '">' + esc(l.name) + ' — ' + esc(l.tax) + '</option>').join('') +
            '</select></div><div class="mb-2"><label class="form-label" for="auR1Acct">Tài khoản Quản trị cần khôi phục</label><select class="form-select" id="auR1Acct">' +
            admins.map((u) => '<option value="' + esc(u.id) + '">' + esc(u.name) + ' (' + esc(u.username) + ')</option>').join('') +
            '</select></div>'
          : '<p class="small">Khôi phục mật khẩu Quản trị bản cài (không mở dữ liệu công ty).</p>') +
        '<div class="auth-err text-danger small mb-2" role="status"></div><button class="btn btn-primary w-100" type="submit">Tạo mã yêu cầu</button></form>';
    showGate(
      '<h5 class="mb-2">Khôi phục bằng CapPhep</h5><div class="btn-group w-100 mb-2" role="group"><button class="btn btn-sm ' +
        (scope === 'company' ? 'btn-primary' : 'btn-outline-primary') +
        '" type="button" id="auR1Company">Quản trị công ty</button><button class="btn btn-sm ' +
        (scope === 'install' ? 'btn-primary' : 'btn-outline-primary') +
        '" type="button" id="auR1Install">Quản trị bản cài</button></div>' +
        body +
        '<button class="btn btn-link w-100" id="auBack" type="button">Quay lại đăng nhập</button>'
    );
    $('#auR1Company').addEventListener('click', () => screenRec1('company'));
    $('#auR1Install').addEventListener('click', () => screenRec1('install'));
    $('#auBack').addEventListener('click', screenLogin);
    const form = $('#authForm');
    if (p) {
      $('#auR1Copy').addEventListener('click', () => HAK.License.copyText($('#auR1Req'), { textContent: '' }));
      $('#auR1New').addEventListener('click', async () => {
        try {
          await recoveryRequest(scope, { mst: p.mst, acct: p.acct });
          screenRec1(scope);
        } catch (e) {
          err(e.message);
        }
      });
      formHandler(form, async () => {
        const pw = newPassword(form);
        await recoveryCommit(scope, $('#auCode').value, pw);
        screenLogin();
        HAK.UI.toast('Đã đặt mật khẩu mới. Hãy đăng nhập.', 'success');
      });
    } else
      formHandler(form, async () => {
        await recoveryRequest(scope, { mst: $('#auR1Mst') && $('#auR1Mst').value, acct: $('#auR1Acct') && $('#auR1Acct').value });
        screenRec1(scope);
      });
  }

  function screenUsers(message) {
    const d = rawData(),
      users = userList();
    const opt = (v, cur0) => '<option value="' + v + '"' + (v === cur0 ? ' selected' : '') + '>' + ROLE_LABEL[v] + '</option>';
    showGate(
      '<h5 class="mb-2">Tài khoản và vai trò</h5>' +
        (message ? '<div class="alert alert-success py-1 small" role="status">' + esc(message) + '</div>' : '') +
        '<div class="table-responsive mb-2"><table class="table table-sm align-middle mb-1"><thead><tr><th>Tài khoản</th><th>Vai trò</th><th></th></tr></thead><tbody>' +
        users
          .map((u) => {
            const primary = u.id === d.profileId;
            return (
              '<tr><td>' +
              esc(u.name) +
              ' <span class="muted small">(' +
              esc(u.username) +
              ')</span>' +
              (primary ? ' <span class="badge text-bg-secondary">chính</span>' : '') +
              (u.disabled ? ' <span class="badge text-bg-warning">vô hiệu</span>' : '') +
              '</td><td><select class="form-select form-select-sm" data-role="' +
              esc(u.id) +
              '" aria-label="Vai trò của ' +
              esc(u.username) +
              '"' +
              (primary ? ' disabled' : '') +
              '>' +
              ['admin', 'entry', 'view'].map((r) => opt(r, P().roleOf(u))).join('') +
              '</select></td><td class="text-nowrap">' +
              (primary
                ? ''
                : '<button class="btn btn-sm btn-outline-secondary" type="button" data-act="' +
                  (u.disabled ? 'enable' : 'disable') +
                  '" data-id="' +
                  esc(u.id) +
                  '">' +
                  (u.disabled ? 'Bật' : 'Vô hiệu') +
                  '</button> <button class="btn btn-sm btn-outline-danger" type="button" data-act="remove" data-id="' +
                  esc(u.id) +
                  '">Xóa</button> ') +
              '<button class="btn btn-sm btn-outline-primary" type="button" data-act="reset" data-id="' +
              esc(u.id) +
              '">Đặt lại mật khẩu</button></td></tr>'
            );
          })
          .join('') +
        '</tbody></table></div>' +
        '<form id="authForm"><h6 class="mt-2">Thêm tài khoản</h6>' +
        field('auName', 'Họ tên') +
        field('auUser', 'Tên đăng nhập') +
        '<div class="mb-2"><label class="form-label" for="auRole">Vai trò</label><select class="form-select" id="auRole">' +
        ['entry', 'view', 'admin'].map((r) => opt(r, 'entry')).join('') +
        '</select></div>' +
        field('auPw', 'Mật khẩu (ít nhất 8 ký tự)', 'password') +
        '<hr>' +
        field('auStep', 'Mật khẩu của bạn (xác nhận mọi thay đổi)', 'password') +
        '<div class="auth-err text-danger small mb-2" role="status"></div><button class="btn btn-primary w-100" type="submit">Thêm tài khoản</button></form>' +
        '<button class="btn btn-outline-secondary w-100 mt-2" type="button" id="auCancel">Đóng</button>'
    );
    $('#auCancel').addEventListener('click', hideGate);
    const run = async (op, ok) => {
      try {
        err('');
        await manageUsers($('#auStep').value, op);
        screenUsers(ok);
      } catch (e) {
        err(e.message);
      }
    };
    gate
      .querySelectorAll('[data-role]')
      .forEach((sel) =>
        sel.addEventListener('change', () => run({ type: 'role', id: sel.dataset.role, role: sel.value }, 'Đã đổi vai trò.'))
      );
    gate.querySelectorAll('[data-act]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const type = btn.dataset.act;
        if (type === 'reset') {
          const pw = root.prompt('Mật khẩu mới cho tài khoản này (ít nhất 8 ký tự):');
          if (pw) run({ type, id: btn.dataset.id, password: pw }, 'Đã đặt lại mật khẩu.');
        } else if (type !== 'remove' || root.confirm('Xóa tài khoản này?')) run({ type, id: btn.dataset.id }, 'Đã cập nhật tài khoản.');
      })
    );
    formHandler($('#authForm'), async () => {
      await manageUsers($('#auStep').value, {
        type: 'add',
        name: $('#auName').value,
        username: $('#auUser').value,
        role: $('#auRole').value,
        password: $('#auPw').value,
      });
      screenUsers('Đã thêm tài khoản.');
    });
  }

  function screenInstall() {
    const has = !!installRec();
    showGate(
      '<h5 class="mb-2">' +
        (has ? 'Đổi mật khẩu Quản trị bản cài' : 'Thiết lập Quản trị bản cài') +
        '</h5><p class="small">Quản trị bản cài là mật khẩu riêng để thêm giấy phép công ty. Không dùng được để xem dữ liệu công ty. <strong>Nếu quên, hiện chưa khôi phục được bằng CapPhep</strong> (cần giao thức khôi phục được phê duyệt): hãy cất mật khẩu cẩn thận.</p><form id="authForm">' +
        field('auStep', 'Mật khẩu tài khoản của bạn', 'password') +
        (has ? field('auCurrent', 'Mật khẩu Quản trị bản cài hiện tại', 'password') : '') +
        field('auPw', 'Mật khẩu Quản trị bản cài mới (ít nhất 8 ký tự)', 'password') +
        field('auPw2', 'Nhập lại mật khẩu mới', 'password') +
        '<div class="auth-err text-danger small mb-2" role="status"></div><button class="btn btn-primary w-100" type="submit">Lưu</button></form>' +
        (has && recoveryAvailable()
          ? '<button class="btn btn-link w-100" type="button" id="auInstRec">Quên mật khẩu Quản trị bản cài (CapPhep)</button>'
          : '') +
        '<button class="btn btn-outline-secondary w-100 mt-2" type="button" id="auCancel">Hủy</button>'
    );
    $('#auCancel').addEventListener('click', hideGate);
    if ($('#auInstRec')) $('#auInstRec').addEventListener('click', () => screenRec1('install'));
    formHandler($('#authForm'), async () => {
      const pw = newPassword($('#authForm'));
      await setInstallAdmin($('#auStep').value, pw, has ? $('#auCurrent').value : undefined);
      hideGate();
      renderAccount();
      HAK.UI.toast('Đã lưu mật khẩu Quản trị bản cài.', 'success');
    });
  }

  function renderAccount() {
    const box = $('#authAccount');
    if (!box || !cur) return;
    const keepAuth = $('#bkKeepAuth');
    if (keepAuth) {
      keepAuth.disabled = loggedIn;
      if (loggedIn) keepAuth.checked = true;
    }
    box.innerHTML =
      '<div class="card"><div class="card-header">Chế độ sử dụng</div><div class="card-body">' +
      (loggedIn
        ? '<p>Sử dụng tài khoản đăng nhập · <strong>' +
          esc(cur.username) +
          '</strong> · ' +
          esc(ROLE_LABEL[role()] || '—') +
          '</p>' +
          '<div class="d-flex flex-wrap gap-2"><button class="btn btn-outline-primary" type="button" id="acPassword">Đổi mật khẩu</button>' +
          (can('users.manage')
            ? '<button class="btn btn-outline-primary" type="button" id="acUsers">Tài khoản và vai trò</button>' +
              '<button class="btn btn-outline-primary" type="button" id="acInstall">' +
              (installRec() ? 'Đổi mật khẩu Quản trị bản cài' : 'Thiết lập Quản trị bản cài') +
              '</button>'
            : '') +
          (can('auth.mode')
            ? '<button class="btn btn-outline-secondary" type="button" id="acDisable">Chuyển sang một người sử dụng</button>'
            : '') +
          '</div>'
        : '<p>Một người sử dụng · Mở ứng dụng trực tiếp.</p><button class="btn btn-primary" type="button" id="acEnable">Sử dụng tài khoản đăng nhập</button>') +
      '</div></div>';
    if (loggedIn) {
      $('#acPassword').addEventListener('click', () => screenAccountChange(false));
      if ($('#acUsers')) $('#acUsers').addEventListener('click', screenUsers);
      if ($('#acInstall')) $('#acInstall').addEventListener('click', screenInstall);
      if ($('#acDisable')) $('#acDisable').addEventListener('click', () => screenAccountChange(true));
    } else $('#acEnable').addEventListener('click', () => screenSetup(false));
  }

  function screenAccountChange(disable) {
    showGate(
      '<h5 class="mb-3">' +
        (disable ? 'Chuyển sang một người sử dụng' : 'Đổi mật khẩu') +
        '</h5><form id="authForm">' +
        field('auUser', 'Tên đăng nhập hiện tại') +
        field('auCurrent', 'Mật khẩu hiện tại', 'password') +
        (disable ? '' : field('auPw', 'Mật khẩu mới (ít nhất 8 ký tự)', 'password') + field('auPw2', 'Nhập lại mật khẩu mới', 'password')) +
        '<div class="auth-err text-danger small mb-2" role="status"></div><button class="btn btn-primary w-100" type="submit">Xác nhận</button></form>' +
        '<button class="btn btn-outline-secondary w-100 mt-2" type="button" id="auCancel">Hủy</button>'
    );
    const form = $('#authForm'),
      close = $('#auCancel'),
      expected = rawData();
    close.addEventListener('click', hideGate);
    formHandler(form, async () => {
      const who = lockOf($('#auUser').value);
      checkAttempts(who);
      const account = loginUser(expected, normUser($('#auUser').value));
      if (!disable && HAK.NativeSession?.state === 'active') {
        // Đã đăng nhập native: HAKDocs xác minh mật khẩu hiện tại, ghi kho DPAPI và thu hồi mọi phiên của tài khoản này; app không tự sửa bản băm.
        if (!(account && account.id === cur.id)) rejected('Sai tên đăng nhập hoặc mật khẩu.', who);
        const fresh = newPassword(form);
        try {
          await HAK.NativeSession.changePassword($('#auCurrent').value, fresh);
        } catch (e) {
          if (e.status === 401) rejected('Sai tên đăng nhập hoặc mật khẩu.', who);
          throw e;
        }
        clearAttempts(who);
        Object.keys(stepAt).forEach((k) => delete stepAt[k]);
        sessSet(null);
        cur = null;
        loggedIn = false;
        showGate('<p class="mb-0">Đã đổi mật khẩu. Hãy đăng nhập lại bằng mật khẩu mới.</p>');
        reload();
        return;
      }
      if (!(account && account.id === cur.id && (await checkPw(account, $('#auCurrent').value))))
        rejected('Sai tên đăng nhập hoặc mật khẩu.', who);
      clearAttempts(who);
      if (disable) {
        authorize('auth.mode');
        const next = modeData(expected, 'single');
        await save(expected, next);
        sessSet(null);
        enterSingle(next);
      } else {
        const next = { ...account, stamp: newStamp() };
        await setPassword(next, newPassword(form));
        await save(expected, modeData(expected, 'account', next, expected.rec));
        cur = next;
        enter(curCo);
      }
      renderAccount();
      HAK.UI.toast(disable ? 'Đã chuyển sang một người sử dụng.' : 'Đã đổi mật khẩu.', 'success');
    });
  }

  /* ---------------- Phạm vi dữ liệu theo công ty (Danh mục / Lưu trữ / Báo cáo) ---------------- */
  const scopeAll = (key) => !!(HAK.Store.get(SCOPE, {}) || {})[key];
  /** Danh sách id công ty để lọc, hoặc null = không lọc. Mặc định: chỉ công ty đang làm; bật "Xem tất cả" → mọi công ty của máy. */
  function scopeIds(key) {
    if (!cur) return null;
    if (!curCo) return station() ? [] : null;
    if (!scopeAll(key)) return [curCo];
    return station() ? allowedCos() : null; // máy trạm: "tất cả" = các công ty của máy
  }
  /** Công tắc "Xem tất cả công ty" (HTML) — thay đổi phát sự kiện 'hak:scope' {key}. */
  function scopeSwitch(key) {
    if (!cur || !curCo) return '';
    const co = companies().find((c) => c.id === curCo),
      id = 'scope-' + key;
    return (
      '<div class="form-check form-switch mb-0 text-nowrap" title="Tắt = chỉ dữ liệu liên quan ' +
      esc(co ? co.name : '') +
      '"><input class="form-check-input" type="checkbox" id="' +
      id +
      '" data-scope="' +
      esc(key) +
      '"' +
      (scopeAll(key) ? ' checked' : '') +
      '>' +
      '<label class="form-check-label small" for="' +
      id +
      '">Xem tất cả công ty</label></div>'
    );
  }
  document.addEventListener('change', (e) => {
    const el = e.target.closest && e.target.closest('[data-scope]');
    if (!el) return;
    const s = HAK.Store.get(SCOPE, {}) || {};
    s[el.dataset.scope] = el.checked;
    HAK.Store.set(SCOPE, s);
    root.dispatchEvent(new CustomEvent('hak:scope', { detail: { key: el.dataset.scope } }));
  });
  /** Công ty (id) của 1 hồ sơ Lưu trữ: meta.cid (từ v2.6.2), hồ sơ cũ → dò theo tên rút gọn bên giao (meta.giao). */
  function companyOfMeta(m) {
    if (m.cid) return m.cid;
    const g = String(m.giao || '')
      .trim()
      .toLowerCase();
    if (!g) return '';
    const c = companies().find(
      (x) =>
        String(x.short || '')
          .trim()
          .toLowerCase() === g ||
        String(x.name || '')
          .trim()
          .toLowerCase() === g
    );
    return c ? c.id : '';
  }

  function packOut(ids) {
    return { station: ids ? { cos: ids.slice() } : null };
  }
  async function packIn(p) {
    const expected = rawData();
    const cos = packStation(p);
    // Máy chưa có cấu hình đăng nhập và gói không giới hạn công ty: không ghi bản ghi rỗng.
    if (!expected && !cos) return null;
    const next = { ...data() };
    if (cos) next.station = { cos, at: Date.now() };
    else delete next.station;
    await save(expected, next);
    return cos;
  }
  function packStation(p) {
    const ids = p && p.station && p.station.cos;
    return Array.isArray(ids) && ids.length ? ids.slice() : null;
  }

  HAK.Auth = {
    require,
    init() {
      renderAccount();
      root.addEventListener('storage', (e) => {
        if (e.key !== KEY || e.newValue === e.oldValue || !cur) return;
        const state = data();
        if (state.mode === 'account' && (!loggedIn || (state.users.find((u) => u.id === cur.id) || {}).stamp !== cur.stamp)) {
          showGate('<p class="mb-0">Chế độ đăng nhập đã thay đổi. Đang tải lại…</p>');
          reload();
        } else if (state.mode === 'single' && loggedIn) reload();
      });
    },
    logout,
    auditSettled,
    denials: () => denials.map((d) => ({ seq: d.seq, perm: d.perm, logged: d.logged })),
    current: () => cur,
    usesAccount: () => loggedIn,
    isAdmin: () => !!cur,
    role,
    can,
    isPrimary,
    authorize,
    guardedLeave,
    recoveryAvailable,
    recoveryRequest,
    recoveryVerify,
    recoveryCommit,
    screenRecovery1: screenRec1,
    stepUp,
    promptPassword,
    requireStepUp,
    stepUpInfo,
    setInstallAdmin,
    installConfigured: () => !!installRec(),
    manageUsers,
    ROLE_LABEL,
    who: () => (loggedIn && cur ? cur.name + ' (' + cur.username + ')' : ''),
    company: () => curCo,
    allowedCompanies: allowedCos,
    scopeIds,
    scopeSwitch,
    companyOfMeta,
    packOut,
    packIn,
    packStation,
    stationCos: station,
    _checkReset: checkReset,
    _sha256: sha256hex,
    _hash: hashPw,
    _hashRec: hashRec,
    _checkAttempts: checkAttempts,
    _rejected: rejected,
    _clearAttempts: clearAttempts,
    LOCKOUT_KEY,
    _verifyRec: verifyRec,
    _isLegacy: isLegacy,
  };
})(window);
