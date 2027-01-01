/** Cấu hình trường và giá trị mặc định của từng loại chứng từ. */
(function (root) {
  'use strict';
  const HAK = (root.HAK = root.HAK || {});
  /* ===============================================================
   * Bảng kê lâm sản (BKLS) — dùng chung cho các loại biên bản có xuất BKLS (xem BKLS_TYPES bên dưới).
   * autoBuyer: true → "Bên mua/nhận" có thể để trống, generateBkls() sẽ tự lấy theo công ty "Bên nhận" (nhanId) đã chọn.
   * hasReturned: true → loại này có "Chọn xe trả về" (extra:'returned') → hiện thêm ô "Nơi nhận hàng trả về" và
   *   generateBkls() sẽ tự tách riêng: BKLS chính (không tính xe trả về) + BKLS TRẢ VỀ (chiều ngược lại, số = Số BKLS + "-TV").
   * ============================================================= */
  /* v2.7.1 (Thủy 30/09/2026): nguồn gốc lâm sản mặc định mới. Form đã lưu còn đúng câu mặc định cũ → tự đổi sang câu mới (saved());
   * câu người dùng tự sửa thì giữ nguyên. Giữ đồng bộ với HAK.Bkls.DEFAULT_NGUON_GOC (bkls.js). */
  const NGUON_GOC_DEF = 'Dăm gỗ keo sản xuất từ nguyên liệu gỗ keo rừng trồng mua từ cá nhân và hộ gia đình';
  const NGUON_GOC_OLD =
    'Dăm gỗ keo sản xuất mua nguyên liệu gỗ keo rừng từ hộ gia đình và dăm gỗ keo mua từ Chi nhánh Công ty TNHH Hoàng Anh Khôi.';
  /* v2.7.6 (Thủy chọn phương án A): ô "Mã HS" ở tab BKLS thay chữ cố định "B11 3" trong mẫu BKLS. Mặc định theo hình thức:
   * Xuất khẩu / Ủy thác xuất khẩu = 4401220090 (v2.7.7 Thủy: đúng mã 10 số trên tờ khai, bản v2.7.6 ghi thiếu "00" → 4401.22.90);
   * hàng nội địa để trống (mục chỉ áp dụng XNK). Hồ sơ cũ trong Lưu trữ chưa có ô này → lấy mặc định của hình thức. In nguyên văn ô nhập, không tự định dạng. */
  const MA_HS_DEF = { xuatkhau: '4401220090', uythac: '4401220090', xuatkhogui: '4401220090' };
  const MA_HS_OLD = '4401.22.90'; // mặc định sai của v2.7.6 → form đã lưu còn đúng giá trị này thì tự đổi (saved())
  /* Mã HS của công ty đang làm việc (theo giấy phép HAK hoặc nhập tay ở Cài đặt → Công ty) làm mặc định; chưa có thì dùng mặc định cố định ở trên. Hàng nội địa vẫn để trống. */
  const companyHs = () => {
    try {
      const co = HAK.Config.company(HAK.Auth && HAK.Auth.company && HAK.Auth.company());
      return co && co.maHs ? String(co.maHs).trim() : '';
    } catch (e) {
      return '';
    }
  };
  const hsDefOf = (type) => (MA_HS_DEF[type] ? companyHs() || MA_HS_DEF[type] : '');
  const maHsOf = (type, p) => {
    const v = p.bklsMaHs !== undefined ? String(p.bklsMaHs || '').trim() : hsDefOf(type);
    return v === MA_HS_OLD && MA_HS_DEF[type] ? MA_HS_DEF[type] : v; // hồ sơ lập bằng v2.7.6 (mặc định sai) → tạo lại BKLS ra mã đúng
  };
  function bklsGroup(autoBuyer, hasReturned, maHsDef) {
    const fields = [
      { id: 'bklsSoBkls', label: 'Số BKLS', type: 'text', ph: 'VD: 010/2026/BKLS', col: 4, help: true }, // help: gợi ý số kế tiếp (bklsHint)
      { id: 'bklsHeSo', label: 'Hệ số RMT → BDMT', type: 'text', def: '0,468', col: 3, num: 'dec' }, // ô 'dec': đọc "0,47" / "0.47" đúng
      { id: 'bklsNgayLap', label: 'Ngày lập bảng kê', type: 'date', col: 3 },
      { id: 'bklsNgayLapXe', label: 'Bản từng xe: lấy ngày cân của từng xe', type: 'check', def: true, col: 2 },
      {
        id: 'bklsBenMuaTen',
        label: 'Tên bên mua / nhận chuyển giao',
        type: 'text',
        ph: autoBuyer ? 'Để trống = tự lấy theo "Bên nhận/Bên mua" đã chọn ở trên' : 'Bắt buộc nhập tay',
        col: 8,
      },
      { id: 'bklsBenMuaMst', label: 'Số GCN / MSDN / MST bên mua', type: 'text', col: 4 },
      { id: 'bklsBenMuaDc', label: 'Địa chỉ bên mua', type: 'text', col: 12 },
      { id: 'bklsBenMuaDt', label: 'Số điện thoại bên mua (không bắt buộc)', type: 'text', col: 6 },
      { id: 'bklsBenMuaEmail', label: 'Email bên mua (không bắt buộc)', type: 'text', col: 6 },
      { id: 'bklsNguonGoc', label: 'Nguồn gốc lâm sản (mục 7)', type: 'text', def: NGUON_GOC_DEF, col: 9 },
      {
        id: 'bklsMaHs',
        label: 'Mã HS (xuất / nhập khẩu)',
        type: 'text',
        get def() {
          return (typeof maHsDef === 'function' ? maHsDef() : maHsDef) || '';
        },
        get ph() {
          return (typeof maHsDef === 'function' ? maHsDef() : maHsDef) ? '' : 'Hàng nội địa: để trống';
        },
        col: 3,
      },
    ];
    fields.push({
      id: 'bklsTenKhoaHoc',
      label: 'Tên khoa học của gỗ (mẫu Thông tư 65/2026)',
      type: 'text',
      ph: 'Để trống = keo lai: Acacia mangium × Acacia auriculiformis',
      col: 12,
    });
    if (hasReturned)
      fields.push({
        id: 'bklsTvNoiDen',
        label: 'BKLS TRẢ VỀ — Nơi nhận hàng trả về',
        type: 'text',
        ph: 'Để trống = tự lấy ngược lại nơi xuất kho ban đầu. Có xe trả về → tự tách riêng 1 bộ BKLS (số = Số BKLS + "-TV"), chủ lâm sản và bên mua/nhận đều là bên xuất (nhận lại hàng của chính mình).',
        col: 12,
      });
    fields.push(
      // v2.7.1 (Thủy chốt phương án A): bản tổng liệt kê từng BKLS con theo ngày ở mục 5 "Hồ sơ kèm theo" → bản tổng nhiều tờ
      {
        id: 'bklsListTrips',
        label: 'Bản tổng: liệt kê BKLS từng xe theo ngày ở mục 5 "Hồ sơ kèm theo" (bỏ tick = bản tổng gọn 1 trang)',
        type: 'check',
        def: true,
        col: 12,
      }
    );
    return { title: 'Bảng kê lâm sản (BKLS)', zone: 'bkls', fields };
  }
  /** Các loại biên bản có lập kèm BKLS (phải khớp HAK.CHUNGTU[*].bkls trong config.js) + có tự gợi ý "Bên mua" từ nhanId hay không. */
  const BKLS_TYPES = { xuatkhau: false, uythac: false, xuatkhogui: false, xuatban: true, traodoi: true };
  /** Các loại có "Chọn xe trả về" (extra:'returned') → BKLS tách riêng phần trả về. */
  const BKLS_HAS_RETURNED = { xuatkhau: true, uythac: true, xuatkhogui: true, xuatban: false, traodoi: false };
  /** v2.6.7 (Thủy chốt 28/09/2026): Xuất hàng kho gửi CHỈ lập biên bản — BKLS lập ở hình thức đích (Xuất khẩu / Ủy thác / Xuất bán) khi hàng chuyển chủ sở hữu.
   *  BKLS_TYPES vẫn giữ xuatkhogui để hồ sơ cũ trong Lưu trữ tạo lại được BKLS đã lập. */
  const PAGE_NO_BKLS = ['xuatkhogui'];
  const pageBkls = (type) => BKLS_TYPES[type] !== undefined && PAGE_NO_BKLS.indexOf(type) < 0;
  /** v2.6.7 — Chuyển hình thức: trang nguồn → các trang đích (xem convertTo). */
  const CONV_FROM = { xuatkhogui: ['xuatkhau', 'uythac', 'xuatban'] };

  /** v2.5 Phase 2 — ô "Chọn hợp đồng" (📇 Danh mục) cho các trang có hợp đồng theo tàu; key trang = key hình thức trong HAK.Catalog.TYPES. */
  const contractGroup = () => ({
    title: 'Hợp đồng (từ Danh mục)',
    zone: 'party',
    fields: [
      { id: 'contractId', label: 'Chọn dòng chi tiết hợp đồng — tàu, hàng hóa / TKHQ, số liệu thực hiện', type: 'contract', col: 12 },
    ],
  });

  /* ===============================================================
   * Khai báo form từng loại biên bản
   *   type: company | warehouse | text | date | check | select
   *   col : độ rộng cột Bootstrap (md)
   * ============================================================= */
  const DOCS = {
    guikho: {
      icon: '📄',
      title: 'Trung chuyển gửi kho',
      desc: 'Biên bản giao nhận hàng gửi kho + phụ lục bảng kê từng phiếu cân (STT, phiếu, giờ cân, biển số, cân 1/2, KL, ĐVVC).',
      groups: [
        {
          title: 'Các bên',
          zone: 'party',
          fields: [
            { id: 'giaoId', label: 'Bên giao (chủ hàng)', type: 'company', def: 'qn', col: 6 },
            { id: 'nhanId', label: 'Bên nhận (kho tiếp nhận)', type: 'company', def: 'hak', col: 6 },
          ],
        },
        {
          title: 'Kho gửi / kho nhận',
          zone: 'kho',
          fields: [
            { id: 'khoGiaoId', label: 'Kho gửi (xuất kho tại — bàn cân xuất)', type: 'warehouse', def: 'w_qc', col: 6 },
            { id: 'khoNhanId', label: 'Kho nhận (nhập kho tại)', type: 'warehouse', def: 'w_n_hak', col: 6 },
          ],
        },
        {
          title: 'Thông tin biên bản',
          zone: 'doc',
          fields: [
            {
              id: 'variant',
              label: 'Mẫu biên bản',
              type: 'select',
              def: 'dot',
              col: 12,
              options: [
                ['dot', 'Giao nhận theo đợt — phụ lục bảng kê từng phiếu cân'],
                ['thang', 'Xác nhận theo tháng — phụ lục tổng hợp theo biển số'],
              ],
            },
            { id: 'period', label: 'Đợt tháng (MM/YYYY)', type: 'text', ph: 'Tự động theo dữ liệu', col: 4 },
            { id: 'docDate', label: 'Ngày lập', type: 'date', col: 4, today: true },
            {
              id: 'evidence',
              label: 'Căn cứ chứng từ (mẫu theo tháng)',
              type: 'text',
              def: 'Phiếu xuất kho kiêm vận chuyển nội bộ (PXK) — trạng thái Đã phát hành',
              col: 12,
            },
            { id: 'showDetail', label: 'Kèm phụ lục 2: chi tiết từng phiếu cân (mẫu theo tháng)', type: 'check', col: 12 },
          ],
        },
      ],
      // Trung chuyển gửi kho: không lập BKLS (giống HAK.CHUNGTU.guikho.bkls = false)
    },
    xuatkhogui: {
      icon: '📦',
      title: 'Xuất hàng kho gửi',
      desc: 'Bảng xác nhận hàng gửi kho xuất khẩu theo từng tàu: khối lượng xuống cảng, trừ xe trả về, thực gửi/nhận + phụ lục phiếu cân.',
      groups: [
        {
          title: 'Tàu',
          zone: 'party',
          fields: [
            { id: 'ship', label: 'Tên tàu / chuyến', type: 'text', req: true, ph: 'VD: JR SOPHIA V.2501', col: 12 },
            { id: 'whLabel', label: 'Ghi vào cột "Kho xuất" ở phụ lục', type: 'whopt', attr: 'label', def: 'HAK Đà Nẵng', col: 6 },
            { id: 'khoGuiCode', label: 'Ký hiệu kho gửi', type: 'whopt', attr: 'code', def: 'HAKĐN', col: 6 },
          ],
        },
        {
          title: 'Các bên',
          zone: 'party',
          fields: [
            { id: 'giaoId', label: 'Bên gửi (chủ hàng)', type: 'company', def: 'qn', col: 6 },
            { id: 'nhanId', label: 'Bên nhận — đại diện kho gửi', type: 'company', def: 'hak', col: 6 },
          ],
        },
        {
          title: 'Kho',
          zone: 'kho',
          fields: [
            { id: 'khoGiaoId', label: 'Kho xuất (kho gửi)', type: 'warehouse', def: 'w_qc', col: 6 },
            { id: 'khoNhanId', label: 'Kho gởi đến', type: 'warehouse', def: 'w_dn', col: 6 },
          ],
        },
        {
          title: 'Thông tin biên bản',
          zone: 'doc',
          fields: [
            { id: 'period', label: 'Đợt tháng (MM/YYYY)', type: 'text', ph: 'Tự động', col: 4 },
            { id: 'docDate', label: 'Ngày lập', type: 'date', col: 4, today: true },
          ],
        },
        // v2.6.7: không lập BKLS ở trang này (xem PAGE_NO_BKLS)
      ],
      extra: 'returned',
    },
    xuatkhau: {
      icon: '📤',
      title: 'Xuất khẩu',
      desc: 'Bảng tổng hợp hàng xuất khẩu qua cân theo từng tàu (công ty tự xuất khẩu): tổng hợp theo ngày, xe trả về, thực xuất + phụ lục phiếu cân.',
      groups: [
        contractGroup(),
        {
          title: 'Tàu',
          zone: 'party',
          fields: [{ id: 'ship', label: 'Tên tàu / chuyến', type: 'text', req: true, ph: 'VD: JR SOPHIA V.2501', col: 12 }],
        },
        {
          title: 'Đơn vị xuất khẩu',
          zone: 'party',
          fields: [{ id: 'giaoId', label: 'Đơn vị xuất khẩu (chủ hàng)', type: 'company', def: 'hak', col: 12 }],
        },
        {
          title: 'Kho xuất / cảng',
          zone: 'kho',
          fields: [
            { id: 'khoGiaoId', label: 'Kho xuất (bàn cân)', type: 'warehouse', def: 'w_dn', col: 6 },
            { id: 'khoNhanId', label: 'Cảng / nơi nạp hàng lên tàu', type: 'warehouse', def: 'w_ts', col: 6 },
          ],
        },
        {
          title: 'Thông tin bảng tổng hợp',
          zone: 'doc',
          fields: [
            { id: 'period', label: 'Đợt tháng (MM/YYYY)', type: 'text', ph: 'Tự động', col: 4 },
            { id: 'docDate', label: 'Ngày lập', type: 'date', col: 4, today: true },
          ],
        },
        bklsGroup(BKLS_TYPES.xuatkhau, BKLS_HAS_RETURNED.xuatkhau, () => hsDefOf('xuatkhau')),
      ],
      extra: 'returned',
    },
    uythac: {
      icon: '🚢',
      title: 'Ủy thác xuất khẩu',
      desc: 'Biên bản giao nhận hàng hóa ủy thác xuất khẩu theo từng tàu + phụ lục toàn bộ phiếu cân + danh sách xe trả về.',
      groups: [
        contractGroup(),
        {
          title: 'Tàu',
          zone: 'party',
          fields: [
            { id: 'ship', label: 'Tên tàu / chuyến', type: 'text', req: true, ph: 'VD: HJ TIANHE V.2610', col: 6 },
            {
              id: 'wh',
              label: 'Kho xuất (điền cột "Kho xuất" ở phụ lục)',
              type: 'whopt',
              attr: 'label',
              ph: 'VD: Kho Thành phẩm Đại Hiệp',
              col: 6,
            },
          ],
        },
        {
          title: 'Các bên',
          zone: 'party',
          fields: [
            { id: 'giaoId', label: 'Bên ủy thác (chủ hàng)', type: 'company', def: 'dh', col: 6 },
            { id: 'nhanId', label: 'Bên nhận ủy thác (đứng tên xuất khẩu)', type: 'company', def: 'hak', col: 6 },
          ],
        },
        // v2.6.8: BKLS "Vận chuyển từ … đến …" lấy từ 2 ô này (trước đây trang Ủy thác không có → BKLS ghi cứng "Công ty TNHH Hoàng Anh Khôi" / "Cảng Tiên Sa")
        {
          title: 'Kho xuất / cảng',
          zone: 'kho',
          fields: [
            { id: 'khoGiaoId', label: 'Kho xuất (bàn cân) — "Vận chuyển từ" trên BKLS', type: 'warehouse', def: 'w_dh', col: 6 },
            { id: 'khoNhanId', label: 'Cảng / nơi nạp hàng — "Vận chuyển đến" trên BKLS', type: 'warehouse', def: 'w_ts', col: 6 },
          ],
        },
        {
          title: 'Hợp đồng ủy thác',
          zone: 'party',
          fields: [
            { id: 'contractNo', label: 'Số hợp đồng', type: 'text', ph: 'UTXK/ĐN-ĐH/0626', col: 5 },
            { id: 'contractDate', label: 'Ngày ký', type: 'date', col: 3 },
            { id: 'contractQty', label: 'KL tạm tính (BDMT)', type: 'text', ph: '6.500', col: 4, num: 'num' },
          ],
        },
        {
          title: 'Chứng thư giám định',
          zone: 'party',
          fields: [
            { id: 'certNo', label: 'Số chứng thư', type: 'text', ph: '26E04GPT00232-07', col: 6 },
            { id: 'certDate', label: 'Ngày chứng thư', type: 'date', col: 6 },
            { id: 'certWet', label: 'KL giám định — tấn tươi', type: 'text', ph: '13.010,81', col: 4, num: 'num' },
            { id: 'certDry', label: 'KL giám định — tấn khô', type: 'text', ph: 'Để trống = tự tính', col: 4, num: 'num' },
            { id: 'moisture', label: 'Độ ẩm (%)', type: 'text', ph: '49,9818', col: 4, num: 'dec' },
            {
              id: 'certReason',
              label: 'Lý do điều chỉnh số liệu chứng thư (chỉ khi KHÁC Danh mục)',
              type: 'text',
              ph: 'Vd: theo chứng thư bổ sung số …',
              col: 12,
            },
          ],
        },
        {
          title: 'Thông tin biên bản',
          zone: 'doc',
          fields: [
            { id: 'returnWh', label: 'Kho nhận xe trả về', type: 'text', def: 'Kho Hoàng Anh Khôi Đà Nẵng', col: 6 },
            { id: 'period', label: 'Đợt tháng (MM/YYYY)', type: 'text', ph: 'Tự động', col: 3 },
            { id: 'docDate', label: 'Ngày lập', type: 'date', col: 3, today: true },
          ],
        },
        bklsGroup(BKLS_TYPES.uythac, BKLS_HAS_RETURNED.uythac, () => hsDefOf('uythac')),
      ],
      extra: 'returned',
    },
    dieuchuyen: {
      icon: '🔄',
      title: 'Điều chuyển nội bộ',
      desc: 'Sinh đồng thời Quyết định điều chuyển và Biên bản giao nhận (Công ty ⇄ Chi nhánh).',
      groups: [
        {
          title: 'Chiều điều chuyển',
          zone: 'party',
          fields: [
            {
              id: 'direction',
              label: 'Chiều',
              type: 'select',
              def: 'cn2ct',
              col: 6,
              options: [
                ['cn2ct', 'Chi nhánh → Công ty (Kho Quế Sơn → Kho Đà Nẵng)'],
                ['ct2cn', 'Công ty → Chi nhánh'],
              ],
            },
            { id: 'issuerId', label: 'Đơn vị ban hành Quyết định', type: 'company', def: 'hak', col: 6 },
            { id: 'khoGiaoId', label: 'Kho đi', type: 'warehouse', def: 'w_qs', col: 6 },
            { id: 'khoNhanId', label: 'Kho đến (nhập kho tại)', type: 'warehouse', def: 'w_n_hak', col: 6 },
          ],
        },
        {
          title: 'Quyết định',
          zone: 'party',
          fields: [
            { id: 'qdNo', label: 'Số Quyết định', type: 'text', ph: '01/2026/ĐCXK', col: 4 },
            { id: 'qdDate', label: 'Ngày ký Quyết định', type: 'date', col: 4, today: true },
            { id: 'period', label: 'Đợt tháng (MM/YYYY)', type: 'text', ph: 'Tự động', col: 4 },
            { id: 'weightType', label: 'Kiểu cân ghi trong biên bản', type: 'text', def: 'Trung Chuyển', col: 6 },
            { id: 'zip', label: 'Đóng gói 2 file thành 1 tệp ZIP', type: 'check', col: 6 },
          ],
        },
      ],
      hidden: ['giaoId', 'nhanId'], // 2 bên tự suy ra từ chiều điều chuyển
      zoneLabels: { party: 'Quyết định & chiều' }, // v2.7.0 Thủy chốt: Chiều điều chuyển để tab 2, chung với Quyết định
    },
    traodoi: {
      icon: '🤝',
      title: 'Trao đổi hàng hóa',
      desc: 'Bảng chi tiết cân hàng — lô hàng trao đổi (STT, phiếu, xe, tài xế, khối lượng, đơn vị vận chuyển).',
      groups: [
        contractGroup(),
        {
          title: 'Các bên',
          zone: 'party',
          fields: [
            { id: 'giaoId', label: 'Đơn vị giao', type: 'company', def: 'qn', col: 6 },
            { id: 'nhanId', label: 'Đơn vị nhận', type: 'company', def: 'hak', col: 6 },
          ],
        },
        {
          title: 'Bàn cân / nơi giao hàng',
          zone: 'kho',
          fields: [
            { id: 'khoGiaoId', label: 'Bàn cân xuất', type: 'warehouse', def: 'w_qc', col: 6 },
            { id: 'khoNhanId', label: 'Nơi giao hàng', type: 'warehouse', def: 'w_ts', col: 6 },
          ],
        },
        {
          title: 'Hợp đồng & trình bày',
          zone: 'doc',
          fields: [
            { id: 'contractNo', label: 'Hợp đồng trao đổi số', type: 'text', ph: '01.26/HĐTĐ-HAK-QC', col: 6 },
            { id: 'period', label: 'Tháng (MM/YYYY)', type: 'text', ph: 'Tự động', col: 3 },
            { id: 'docDate', label: 'Ngày lập', type: 'date', col: 3, today: true },
            { id: 'defaultCarrier', label: 'Đơn vị vận chuyển mặc định (khi Excel không có cột này)', type: 'text', col: 8 },
            { id: 'renumber', label: 'Đánh số lại phiếu theo mẫu n/MMYYYY/TĐ', type: 'check', def: true, col: 4 },
          ],
        },
        bklsGroup(BKLS_TYPES.traodoi, BKLS_HAS_RETURNED.traodoi),
      ],
    },
    xuatban: {
      icon: '💰',
      title: 'Xuất bán',
      desc: 'Biên bản giao nhận hàng hóa — lô hàng xuất bán (bảng chi tiết cân hàng, hợp đồng mua bán, đơn giá / thành tiền bằng số và bằng chữ).',
      groups: [
        contractGroup(),
        {
          title: 'Các bên',
          zone: 'party',
          fields: [
            { id: 'giaoId', label: 'Bên bán', type: 'company', def: 'hak', col: 6 },
            { id: 'nhanId', label: 'Bên mua', type: 'company', def: 'dh', col: 6 },
          ],
        },
        {
          title: 'Bàn cân / nơi giao hàng',
          zone: 'kho',
          fields: [
            { id: 'khoGiaoId', label: 'Bàn cân xuất', type: 'warehouse', def: 'w_dn', col: 6 },
            { id: 'khoNhanId', label: 'Nơi giao hàng', type: 'warehouse', def: 'w_ts', col: 6 },
          ],
        },
        {
          title: 'Hợp đồng mua bán & giá',
          zone: 'doc',
          fields: [
            { id: 'contractNo', label: 'Hợp đồng mua bán số', type: 'text', ph: '01.26/HĐMB-HAK-ĐH', col: 6 },
            { id: 'period', label: 'Tháng (MM/YYYY)', type: 'text', ph: 'Tự động', col: 3 },
            { id: 'docDate', label: 'Ngày lập', type: 'date', col: 3, today: true },
            {
              id: 'unitPrice',
              label: 'Đơn giá (đồng/tấn)',
              type: 'text',
              ph: 'VD: 1.250.000 — để trống = không in giá',
              col: 6,
              num: 'num',
            },
            { id: 'priceNote', label: 'Ghi chú giá', type: 'text', ph: 'VD: chưa bao gồm thuế GTGT', col: 6 },
            { id: 'defaultCarrier', label: 'Đơn vị vận chuyển mặc định (khi Excel không có cột này)', type: 'text', col: 12 },
          ],
        },
        bklsGroup(BKLS_TYPES.xuatban, BKLS_HAS_RETURNED.xuatban),
      ],
      zoneLabels: { doc: 'Giá & biên bản' },
    },
  };

  HAK.PagesDocs = { DOCS, NGUON_GOC_DEF, NGUON_GOC_OLD, MA_HS_OLD, MA_HS_DEF, maHsOf, BKLS_TYPES, BKLS_HAS_RETURNED, pageBkls, CONV_FROM };
})(window);
