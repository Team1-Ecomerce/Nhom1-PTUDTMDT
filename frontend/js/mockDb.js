(function () {
  const STORAGE_KEY = 'epack.marketplace.v1.users';
  const DESIGNS_STORAGE_KEY = 'epack.marketplace.v1.saved_designs';
  const LEGACY_DESIGNS_STORAGE_KEY = 'epack.marketplace.v1.designs';
  const VOUCHER_STATE_KEY = 'epack.marketplace.v1.voucherState';
  const PAYMENT_STATE_KEY = 'epack.marketplace.v1.payments';
  const SESSION_KEY = 'epack.marketplace.v1.authSession';
  const RETURN_KEY = 'epack.marketplace.v1.authReturnTo';
  const MAX_USERS = 8;
  const seedUsers = [
    { id: 'member-customer-1', username: 'brand.demo@epack.vn', fullName: 'Cà Phê Mộc', email: 'brand.demo@epack.vn', phone: '0901234567', password: 'Epack@2026', role: 'Customer', createdAt: '2026-12-01T09:00:00.000Z' },
    { id: 'member-supplier-1', username: 'xuongin.saigon@epack.vn', fullName: 'Xưởng In Tân Bình', email: 'xuongin.saigon@epack.vn', phone: '0907654321', password: 'Supplier@2026', role: 'Supplier', businessInfo: { workshopId: 'member-supplier-1', strengths: 'Hộp giấy, Túi giấy', monthlyCapacity: 50000, machines: 'Máy in Offset, Máy in Kỹ thuật số', isVerified: true, shortDescription: '', portfolioFileUrl: '', portfolioFileName: '', portfolioUpdatedAt: '' }, createdAt: '2026-12-02T09:00:00.000Z' },
    { id: 'member-customer-2', username: 'linh@example.vn', fullName: 'Linh Nguyễn', email: 'linh@example.vn', phone: '0912345678', password: '123456', role: 'Customer', createdAt: '2026-12-03T09:00:00.000Z' },
    { id: 'member-supplier-2', username: 'xuong.dongnai@example.vn', fullName: 'Bao Bì Đồng Nai', email: 'xuong.dongnai@example.vn', phone: '0987654321', password: '123456', role: 'Supplier', businessInfo: { workshopId: 'member-supplier-2', strengths: 'Hộp quà, Bao bì thực phẩm', monthlyCapacity: 30000, machines: 'Máy in Offset', isVerified: true, shortDescription: '', portfolioFileUrl: '', portfolioFileName: '', portfolioUpdatedAt: '' }, createdAt: '2026-12-04T09:00:00.000Z' }
  ];

  function readUsers() {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      writeUsers(seedUsers);
      return seedUsers.map(user => ({ ...user, businessInfo: user.businessInfo ? { ...user.businessInfo } : undefined }));
    }
    const users = JSON.parse(raw);
    if (!Array.isArray(users) || users.length > MAX_USERS || users.some(user => !user.id || !['Customer', 'Supplier'].includes(user.role))) {
      throw new Error('Dữ liệu thành viên trong Mock DB không hợp lệ.');
    }
    return users;
  }

  function writeUsers(users) {
    if (!Array.isArray(users) || users.length > MAX_USERS) throw new Error('Không thể lưu thêm tài khoản vào Mock DB.');
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(users));
    window.dispatchEvent(new CustomEvent('epack:users-change', { detail: { users } }));
  }

  function readVoucherState() {
    const raw = window.localStorage.getItem(VOUCHER_STATE_KEY);
    if (raw === null) return {};
    const state = JSON.parse(raw);
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      throw new Error('Dữ liệu lượt dùng voucher trong Mock DB không hợp lệ.');
    }
    return state;
  }

  function getVoucherUsage(code, userId) {
    const campaignState = readVoucherState()[String(code).toUpperCase()];
    return Number(campaignState?.usages?.[String(userId)] || 0);
  }

  function getVoucherRemaining(code, initialQuantity) {
    const campaignState = readVoucherState()[String(code).toUpperCase()];
    return campaignState && campaignState.remainingQuantity !== undefined
      ? Number(campaignState.remainingQuantity)
      : Number(initialQuantity);
  }

  function consumeVoucherUsage(code, userId, initialQuantity, maxPerUser) {
    const normalizedCode = String(code).toUpperCase();
    const normalizedUserId = String(userId);
    const state = readVoucherState();
    const campaignState = state[normalizedCode] || {
      remainingQuantity: Number(initialQuantity),
      usages: {}
    };
    if (campaignState.remainingQuantity === undefined) campaignState.remainingQuantity = Number(initialQuantity);
    if (!campaignState.usages) campaignState.usages = {};
    const usageCount = Number(campaignState.usages[normalizedUserId] || 0);
    if (campaignState.remainingQuantity <= 0) throw new Error('Voucher đã hết lượt phát hành.');
    if (usageCount >= Number(maxPerUser)) throw new Error('Bạn đã sử dụng hết số lượt của voucher này.');
    campaignState.remainingQuantity -= 1;
    campaignState.usages[normalizedUserId] = usageCount + 1;
    state[normalizedCode] = campaignState;
    window.localStorage.setItem(VOUCHER_STATE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent('epack:voucher-usage-change', { detail: { code: normalizedCode, userId: normalizedUserId } }));
    return campaignState.remainingQuantity;
  }

  function readPayments() {
    const raw = window.localStorage.getItem(PAYMENT_STATE_KEY);
    if (raw === null) return [];
    const payments = JSON.parse(raw);
    if (!Array.isArray(payments) || payments.some(payment =>
      !payment || typeof payment.transactionRef !== 'string' || !Number.isFinite(Number(payment.amount))
    )) {
      throw new Error('Dữ liệu thanh toán trong Mock DB không hợp lệ.');
    }
    return payments;
  }

  function writePayments(payments) {
    if (!Array.isArray(payments)) throw new Error('Danh sách thanh toán không hợp lệ.');
    window.localStorage.setItem(PAYMENT_STATE_KEY, JSON.stringify(payments));
    window.dispatchEvent(new CustomEvent('epack:payments-change', { detail: { payments } }));
  }

  function getSavedDesigns() {
    const raw = window.localStorage.getItem(DESIGNS_STORAGE_KEY)
      ?? window.localStorage.getItem(LEGACY_DESIGNS_STORAGE_KEY);
    if (raw === null) return [];
    const designs = JSON.parse(raw);
    if (!Array.isArray(designs)) throw new Error('Dữ liệu thiết kế đã lưu trong Mock DB không hợp lệ.');
    const userId = getSession()?.id || 'guest';
    return designs.filter(design => design.userId === userId);
  }

  function saveSavedDesign(design) {
    if (!design || typeof design !== 'object' || !String(design.productId || '').trim()) {
      throw new Error('Thông tin thiết kế cần lưu không hợp lệ.');
    }
    const withoutBlobUrls = value => typeof value === 'string' && value.startsWith('blob:') ? '' : value;
    const config = { ...(design.config || {}) };
    ['logoUrl', 'artworkFileUrl'].forEach(key => { config[key] = withoutBlobUrls(config[key]); });
    const { logoThumbnailUrl = '', artworkThumbnailUrl = '', ...designFields } = design;
    const previewImageUrl = String(artworkThumbnailUrl || config.artworkThumbnailUrl
      || logoThumbnailUrl || config.logoThumbnailUrl || '');
    delete config.logoThumbnailUrl;
    delete config.artworkThumbnailUrl;
    const saved = {
      id: String(design.id || `design-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
      ...designFields,
      userId: getSession()?.id || 'guest',
      logoThumbnailUrl: String(logoThumbnailUrl || ''),
      artworkThumbnailUrl: String(artworkThumbnailUrl || ''),
      artworkFileUrl: withoutBlobUrls(design.artworkFileUrl || config.artworkFileUrl || ''),
      previewImageUrl,
      config,
      createdAt: design.createdAt || new Date().toISOString().slice(0, 10)
    };
    const designs = [saved, ...getSavedDesigns()].slice(0, 30);
    window.localStorage.setItem(DESIGNS_STORAGE_KEY, JSON.stringify(designs));
    window.dispatchEvent(new CustomEvent('epack:store-change', { detail: { key: 'designs', value: designs } }));
    return saved;
  }

  function getWorkshopProfile(workshopId) {
    const user = getUsers().find(item => item.role === 'Supplier'
      && String(item.businessInfo?.workshopId || item.id) === String(workshopId));
    if (!user) throw new Error('Không tìm thấy hồ sơ xưởng.');
    return { ...(user.businessInfo || {}), workshopId: String(workshopId), userId: user.id };
  }

  function saveWorkshopProfile(workshopId, profile) {
    const session = getSession();
    window.EPackAuthRules.requireRole(session, ['Supplier']);
    if (String(session.businessInfo?.workshopId || session.id) !== String(workshopId)) {
      throw new Error('Bạn không có quyền cập nhật hồ sơ của xưởng khác.');
    }
    const users = getUsers();
    const index = users.findIndex(user => user.id === session.id && user.role === 'Supplier');
    if (index < 0) throw new Error('Không tìm thấy tài khoản xưởng đang đăng nhập.');
    const fields = ['strengths', 'monthlyCapacity', 'machines', 'notes', 'shortDescription',
      'portfolioFileUrl', 'portfolioFileName', 'portfolioUpdatedAt'];
    const businessInfo = { ...users[index].businessInfo, workshopId: String(workshopId) };
    fields.forEach(key => {
      if (key === 'monthlyCapacity') businessInfo[key] = Math.max(0, Number(profile[key]) || 0);
      else if (profile[key] !== undefined) businessInfo[key] = String(profile[key] || '').trim();
    });
    users[index] = { ...users[index], businessInfo };
    writeUsers(users);
    return { ...businessInfo, userId: session.id };
  }

  function createPayment(payment) {
    if (!payment || !String(payment.orderId || '').trim()
      || !String(payment.transactionRef || '').trim()
      || !Number.isFinite(Number(payment.amount)) || Number(payment.amount) <= 0) {
      throw new Error('Thông tin giao dịch thanh toán không hợp lệ.');
    }
    const payments = readPayments();
    if (payments.some(item => item.orderId === String(payment.orderId) && item.status === 'pending')) {
      throw new Error('Đơn hàng đang có một giao dịch thanh toán cần xử lý.');
    }
    if (payments.some(item => item.transactionRef === payment.transactionRef)) {
      throw new Error('Mã giao dịch thanh toán đã tồn tại.');
    }
    const created = {
      id: `payment-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      paymentCode: `PAY-${Date.now()}`,
      orderId: String(payment.orderId),
      orderCode: String(payment.orderCode || payment.orderId),
      method: payment.provider,
      paymentType: payment.paymentType,
      amount: Number(payment.amount),
      status: 'pending',
      transactionRef: String(payment.transactionRef),
      vnpayTxnRef: payment.provider === 'VNPAY' ? String(payment.vnpayTxnRef || payment.transactionRef) : '',
      paidAt: null,
      createdAt: new Date().toISOString()
    };
    payments.unshift(created);
    writePayments(payments);
    return { ...created };
  }

  function getPaymentByRef(transactionRef) {
    const reference = String(transactionRef || '');
    const payment = readPayments().find(item =>
      item.transactionRef === reference || item.vnpayTxnRef === reference
    );
    return payment ? { ...payment } : null;
  }

  function hasPendingPaymentForOrder(orderId) {
    return readPayments().some(payment => payment.orderId === String(orderId) && payment.status === 'pending');
  }

  function updatePaymentStatus(transactionRef, status, paidAt = null) {
    if (!['paid', 'failed'].includes(status)) throw new Error('Trạng thái thanh toán không hợp lệ.');
    const payments = readPayments();
    const payment = payments.find(item =>
      item.transactionRef === String(transactionRef) || item.vnpayTxnRef === String(transactionRef)
    );
    if (!payment) throw new Error('Không tìm thấy giao dịch thanh toán.');
    if (payment.status !== 'pending') throw new Error('Giao dịch này đã được xử lý.');
    payment.status = status;
    payment.paidAt = status === 'paid' ? (paidAt || new Date().toISOString()) : null;
    writePayments(payments);
    return { ...payment };
  }

  function getUsers() {
    try {
      return readUsers();
    } catch (error) {
      console.error('E-PACK: Không thể đọc Mock DB tài khoản.', error);
      throw error;
    }
  }

  function createUser(input) {
    const users = getUsers();
    window.EPackAuthRules.validateRegistration(input, users);
    const user = {
      id: `member-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      username: String(input.email).trim(),
      fullName: String(input.fullName).trim(),
      email: String(input.email).trim(),
      phone: String(input.phone).trim(),
      password: String(input.password),
      role: input.role,
      ...(input.role === 'Supplier' ? {
        businessInfo: {
          strengths: String(input.businessInfo.strengths).trim(),
          shortDescription: '',
          portfolioFileUrl: '',
          portfolioUpdatedAt: ''
        }
      } : {}),
      createdAt: new Date().toISOString()
    };
    writeUsers([...users, user]);
    return user;
  }

  function updateUser(id, changes) {
    const users = getUsers();
    const index = users.findIndex(user => user.id === id);
    if (index < 0) throw new Error('Không tìm thấy thành viên cần cập nhật.');
    const updated = { ...users[index], ...changes };
    if (updated.role !== 'Supplier') delete updated.businessInfo;
    users[index] = updated;
    writeUsers(users);
    return updated;
  }

  function deleteUser(id) {
    const users = getUsers();
    const remaining = users.filter(user => user.id !== id);
    if (remaining.length === users.length) throw new Error('Không tìm thấy thành viên cần xóa.');
    writeUsers(remaining);
    if (getSession()?.id === id) clearSession();
  }

  function saveSession(user) {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ id: user.id, role: user.role }));
    window.dispatchEvent(new CustomEvent('epack:auth-change'));
  }

  function getSession() {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    if (session.id === 'admin' && session.role === 'Admin') {
      return { id: 'admin', username: 'admin', fullName: 'Quản trị viên E-PACK', email: 'admin', role: 'Admin' };
    }
    const user = getUsers().find(item => item.id === session.id && item.role === session.role);
    if (!user) {
      clearSession();
      return null;
    }
    return user;
  }

  function clearSession() {
    window.localStorage.removeItem(SESSION_KEY);
    window.dispatchEvent(new CustomEvent('epack:auth-change'));
  }

  function setReturnTo(value) {
    if (value) window.sessionStorage.setItem(RETURN_KEY, value);
  }

  function consumeReturnTo() {
    const value = window.sessionStorage.getItem(RETURN_KEY);
    window.sessionStorage.removeItem(RETURN_KEY);
    return value;
  }

  window.EPackMockDb = {
    MAX_USERS, getUsers, createUser, updateUser, deleteUser, saveSession, getSession, clearSession, setReturnTo, consumeReturnTo,
    getVoucherUsage, getVoucherRemaining, consumeVoucherUsage,
    createPayment, getPaymentByRef, hasPendingPaymentForOrder, updatePaymentStatus, getSavedDesigns, saveSavedDesign,
    getWorkshopProfile, saveWorkshopProfile
  };
})();
