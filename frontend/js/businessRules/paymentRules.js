(function () {
  const DEFAULT_CONFIG = {
    BACKEND_TYPE: 'mock',
    API_BASE_URL: 'http://localhost:5000/api',
    PAYMENT_CONFIG: {
      DEFAULT_PROVIDER: 'MOMO',
      RETURN_URL: `${window.location.origin}/frontend/buyer-dashboard.html?tab=orders`
    },
    FEATURE_FLAGS: { USE_REAL_PAYMENT_API: false }
  };
  let configPromise;

  async function getConfig() {
    if (!configPromise) {
      configPromise = (async () => {
        const configUrl = new URL('js/config.js', document.baseURI);
        const response = await fetch(configUrl, { method: 'HEAD', cache: 'no-store' });
        if (response.status === 404) return DEFAULT_CONFIG;
        if (!response.ok && response.status !== 405) throw new Error(`Không thể đọc js/config.js (HTTP ${response.status}).`);
        const module = await import(configUrl.href);
        const config = module.APP_CONFIG || {};
        return {
          ...DEFAULT_CONFIG,
          ...config,
          PAYMENT_CONFIG: { ...DEFAULT_CONFIG.PAYMENT_CONFIG, ...(config.PAYMENT_CONFIG || {}) },
          FEATURE_FLAGS: { ...DEFAULT_CONFIG.FEATURE_FLAGS, ...(config.FEATURE_FLAGS || {}) }
        };
      })().catch(error => {
        console.info('E-PACK: js/config.js chưa khả dụng; dùng thanh toán sandbox.', error);
        return DEFAULT_CONFIG;
      });
    }
    return configPromise;
  }

  async function getDefaultProvider() {
    const config = await getConfig();
    return ['MOMO', 'VNPAY'].includes(config.PAYMENT_CONFIG?.DEFAULT_PROVIDER)
      ? config.PAYMENT_CONFIG.DEFAULT_PROVIDER
      : 'MOMO';
  }

  function makeTransactionRef(provider) {
    return `EP-${provider}-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  }

  async function createPaymentRequest(order, provider, paymentType) {
    if (!order || !String(order.id || '').trim()) throw new Error('Không tìm thấy đơn hàng cần thanh toán.');
    if (!['MOMO', 'VNPAY'].includes(provider)) throw new Error('Cổng thanh toán không được hỗ trợ.');
    if (!['deposit', 'full'].includes(paymentType)) throw new Error('Loại thanh toán không hợp lệ.');

    const storedOrder = window.EPackApiService?.getOrderById(order.id)
      || window.EPackStore?.getOrderById(order.id);
    if (!storedOrder) throw new Error('Đơn hàng không tồn tại hoặc bạn không có quyền thanh toán.');
    order = storedOrder;
    const status = String(order.status || '').trim().toUpperCase();
    if (['PENDING', 'QUOTED', 'CHỜ BÁO GIÁ', 'AWAITING_QUOTE'].includes(status)) {
      throw new Error('Chỉ có thể thanh toán đơn mẫu cố định hoặc RFQ đã chốt xưởng.');
    }
    if (['deposited', 'paid'].includes(String(order.paymentStatus || '').toLowerCase())) {
      throw new Error('Đơn hàng này đã được thanh toán.');
    }
    if (order.sourceType === 'rfq') {
      if (status !== 'ACCEPTED' || String(order.rfqStatus || '').toUpperCase() !== 'ACCEPTED'
        || !String(order.workshopId || '').trim() || !String(order.bidId || '').trim()) {
        throw new Error('RFQ cần được khách hàng chốt xưởng trước khi thanh toán.');
      }
    } else if (order.sourceType === 'catalog') {
      if (order.fixedPrice !== true || status !== 'AWAITINGPAYMENT') {
        throw new Error('Chỉ đơn mua mẫu có giá cố định và đang chờ thanh toán mới được tạo giao dịch.');
      }
    } else {
      throw new Error('Đơn hàng chưa có nguồn mua hợp lệ để thanh toán.');
    }

    const total = Number(order.totalAmount ?? order.total);
    if (!Number.isFinite(total) || total <= 0) throw new Error('Tổng giá trị đơn hàng phải lớn hơn 0.');
    const amount = paymentType === 'deposit'
      ? Math.round(Number(order.depositAmount) > 0 ? Number(order.depositAmount) : total * 0.5)
      : total;
    if (!Number.isFinite(amount) || amount <= 0 || amount > total) throw new Error('Số tiền thanh toán không hợp lệ.');

    const config = await getConfig();
    if (!isRealPaymentEnabled(config) && window.EPackMockDb?.hasPendingPaymentForOrder?.(order.id)) {
      throw new Error('Đơn hàng đang có một giao dịch thanh toán cần xử lý.');
    }
    const transactionRef = makeTransactionRef(provider);
    return {
      orderId: String(order.id),
      orderCode: String(order.orderCode || order.id),
      provider,
      paymentType,
      amount,
      transactionRef,
      ...(provider === 'VNPAY' ? { vnpayTxnRef: transactionRef } : {}),
      returnUrl: config.PAYMENT_CONFIG.RETURN_URL
    };
  }

  async function requestPaymentApi(apiBaseUrl, path, payload) {
    if (!apiBaseUrl) throw new Error('API_BASE_URL chưa được cấu hình.');
    const response = await fetch(`${apiBaseUrl.replace(/\/+$/, '')}/payments/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!response.ok) throw new Error(`Payment API trả về HTTP ${response.status}.`);
    return response.json();
  }

  function isRealPaymentEnabled(config) {
    return ['aspnet', 'node', 'python'].includes(config.BACKEND_TYPE)
      && config.FEATURE_FLAGS?.USE_REAL_PAYMENT_API === true;
  }

  async function initiatePaymentGateway(paymentRequest) {
    if (!paymentRequest || !paymentRequest.transactionRef) throw new Error('Yêu cầu thanh toán không hợp lệ.');
    const config = await getConfig();
    if (isRealPaymentEnabled(config)) {
      const result = await requestPaymentApi(config.API_BASE_URL, 'create', {
        orderId: paymentRequest.orderId,
        orderCode: paymentRequest.orderCode,
        provider: paymentRequest.provider,
        paymentType: paymentRequest.paymentType,
        amount: paymentRequest.amount,
        transactionRef: paymentRequest.transactionRef,
        returnUrl: paymentRequest.returnUrl
      });
      if (typeof result.payUrl !== 'string' || !result.payUrl.trim()) {
        throw new Error('Backend chưa trả về đường dẫn thanh toán hợp lệ.');
      }
      const payUrl = new URL(result.payUrl, window.location.href);
      const localHttp = payUrl.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(payUrl.hostname);
      if (payUrl.protocol !== 'https:' && !localHttp) throw new Error('Đường dẫn thanh toán không an toàn.');
      window.location.assign(payUrl.href);
      return { mode: 'redirect', payUrl: payUrl.href };
    }

    if (!window.EPackPaymentModal?.open) throw new Error('Giao diện thanh toán sandbox chưa sẵn sàng.');
    window.EPackMockDb.createPayment(paymentRequest);
    return window.EPackPaymentModal.open(paymentRequest);
  }

  async function verifyPaymentSignatureAndResult(callbackPayload) {
    const reference = String(callbackPayload?.transactionRef || callbackPayload?.vnp_TxnRef || '');
    if (!reference) throw new Error('Phản hồi không có mã giao dịch.');
    const config = await getConfig();
    if (isRealPaymentEnabled(config)) {
      // The server must validate MoMo HMAC-SHA256 or VNPay HMAC-SHA512 with its private SecretKey.
      const verification = await requestPaymentApi(config.API_BASE_URL, 'verify', callbackPayload);
      if (verification.isValid !== true) throw new Error('Backend không xác thực được chữ ký giao dịch.');
      return { isValid: true, isSuccess: verification.isSuccess === true, payment: null, isReal: true };
    }

    const payment = window.EPackMockDb.getPaymentByRef(reference);
    if (!payment || payment.status !== 'pending') {
      throw new Error('Mã giao dịch không tồn tại hoặc đã được xử lý.');
    }
    const order = window.EPackApiService?.getOrderById(payment.orderId)
      || window.EPackStore?.getOrderById(payment.orderId);
    if (!order) throw new Error('Không tìm thấy đơn hàng liên kết với giao dịch.');
    const orderTotal = Number(order.totalAmount ?? order.total);
    const expectedAmount = payment.paymentType === 'deposit'
      ? Math.round(Number(order.depositAmount) > 0 ? Number(order.depositAmount) : orderTotal * 0.5)
      : orderTotal;
    if (!Number.isFinite(orderTotal) || Number(payment.amount) !== expectedAmount) {
      throw new Error('Số tiền giao dịch không khớp với đơn hàng.');
    }
    const amount = Number(callbackPayload.amount ?? callbackPayload.vnp_Amount);
    if (!Number.isFinite(amount) || amount !== Number(payment.amount)) {
      throw new Error('Số tiền phản hồi không khớp với giao dịch.');
    }
    const isSuccess = payment.method === 'VNPAY'
      ? String(callbackPayload.vnp_ResponseCode || '') === '00'
      : Number(callbackPayload.resultCode) === 0;
    return { isValid: true, isSuccess, payment };
  }

  async function syncOrderPaymentStatus(transactionRef, isSuccess) {
    const payment = window.EPackMockDb.getPaymentByRef(transactionRef);
    if (!payment || payment.status !== 'pending') throw new Error('Không thể đồng bộ giao dịch đã xử lý hoặc không tồn tại.');

    const apiOrder = window.EPackApiService?.getOrderById(payment.orderId);
    const storeOrder = window.EPackStore?.getOrderById(payment.orderId);
    if (!apiOrder && !storeOrder) throw new Error('Không tìm thấy đơn hàng liên kết với giao dịch.');

    if (isSuccess) {
      const order = apiOrder || storeOrder;
      if (order.voucherCode && order.voucherUsageApplied !== true) {
        window.EPackBusinessRules.voucher.consumeVoucherUsage(order.voucherCode, order.userId);
      }
    }
    const updatedPayment = window.EPackMockDb.updatePaymentStatus(
      transactionRef,
      isSuccess ? 'paid' : 'failed',
      isSuccess ? new Date().toISOString() : null
    );
    if (!isSuccess) return { payment: updatedPayment, order: apiOrder || storeOrder };

    const paymentStatus = payment.paymentType === 'deposit' ? 'deposited' : 'paid';
    const updateOrder = apiOrder
      ? window.EPackApiService.updateOrderPaymentStatus
      : window.EPackStore.updateOrderPaymentStatus;
    const orderUpdated = updateOrder.call(
      apiOrder ? window.EPackApiService : window.EPackStore,
      payment.orderId,
      paymentStatus,
      true,
      payment.amount,
      Boolean((apiOrder || storeOrder).voucherCode)
    );
    if (!orderUpdated) throw new Error('Thanh toán đã ghi nhận nhưng không thể cập nhật trạng thái đơn hàng.');
    return {
      payment: updatedPayment,
      order: apiOrder
        ? window.EPackApiService.getOrderById(payment.orderId)
        : window.EPackStore.getOrderById(payment.orderId),
      paymentStatus,
      orderStatus: 'FILE_REVIEW'
    };
  }

  async function handlePaymentCallback(callbackPayload) {
    const result = await verifyPaymentSignatureAndResult(callbackPayload);
    const reference = String(callbackPayload.transactionRef || callbackPayload.vnp_TxnRef);
    if (result.isReal) {
      return {
        isSuccess: result.isSuccess,
        message: result.isSuccess
          ? 'Backend đã xác nhận giao dịch thanh toán.'
          : 'Giao dịch thất bại hoặc đã bị hủy. Bạn có thể thử thanh toán lại.'
      };
    }
    const synced = await syncOrderPaymentStatus(reference, result.isSuccess);
    return {
      ...synced,
      isSuccess: result.isSuccess,
      message: result.isSuccess
        ? 'Thanh toán đã được xác nhận. Đơn hàng đang chờ duyệt file in.'
        : 'Giao dịch thất bại hoặc đã bị hủy. Bạn có thể thử thanh toán lại.'
    };
  }

  window.EPackPaymentRules = {
    getDefaultProvider,
    createPaymentRequest,
    initiatePaymentGateway,
    handlePaymentCallback,
    verifyPaymentSignatureAndResult,
    syncOrderPaymentStatus
  };
})();
