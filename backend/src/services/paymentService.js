const crypto = require('node:crypto');
const { validateVoucher } = require('./voucherService');
const { loadOrder, getOwnedOrder, httpError } = require('./orderService');

function hmac(algorithm, secret, value) {
  return crypto.createHmac(algorithm, secret).update(value).digest('hex');
}

function safeCompareHex(expected, actual) {
  if (typeof expected !== 'string' || typeof actual !== 'string'
    || !/^[a-f\d]+$/i.test(actual) || expected.length !== actual.length
    || expected.length % 2 !== 0) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(actual, 'hex'));
}

function vnpayCanonical(payload) {
  const parameters = new URLSearchParams();
  Object.keys(payload)
    .filter(key => key.startsWith('vnp_') && !['vnp_SecureHash', 'vnp_SecureHashType'].includes(key))
    .sort()
    .forEach(key => parameters.append(key, String(payload[key])));
  return parameters.toString();
}

function formatVnpayDate(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(date).reduce((result, part) => ({ ...result, [part.type]: part.value }), {});
}

function signCallback(provider, payload, secret) {
  if (provider !== 'VNPAY') throw new Error('Unsupported payment provider.');
  return hmac('sha512', secret, vnpayCanonical(payload));
}

function validVnpayConfig(config) {
  return Boolean(String(config.VNPAY_TMN_CODE || '').trim()
    && String(config.VNPAY_HASH_SECRET || '').trim());
}

function getVnpayEndpoint(config) {
  let endpoint;
  try {
    endpoint = new URL(config.VNPAY_URL || 'https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html');
  } catch {
    throw httpError('VNPAY_URL không hợp lệ.', 503);
  }
  if (endpoint.protocol !== 'https:' || !['sandbox.vnpaytest.vn', 'sandbox.vnpayment.vn'].includes(endpoint.hostname.toLowerCase())
    || endpoint.pathname !== '/paymentv2/vpcpay.html') {
    throw httpError('VNPAY_URL phải trỏ tới endpoint thanh toán sandbox VNPay hợp lệ.', 503);
  }
  return endpoint;
}

function createPaymentService({ db, config = process.env, sandboxSecret }) {
  const simulatorSecret = sandboxSecret || crypto.randomBytes(32).toString('hex');

  function isSimulated() {
    return !validVnpayConfig(config);
  }

  function getPaymentByReference(reference) {
    return db.prepare('SELECT * FROM payments WHERE transaction_ref = ? OR vnpay_txn_ref = ?')
      .get(String(reference), String(reference));
  }

  function createPendingPayment(user, input = {}) {
    const provider = String(input.provider || 'VNPAY').toUpperCase();
    const paymentType = String(input.paymentType || '').toLowerCase();
    if (provider !== 'VNPAY') throw httpError('Hiện chỉ hỗ trợ thanh toán VNPay sandbox.');
    if (!['deposit', 'full'].includes(paymentType)) throw httpError('paymentType phải là deposit hoặc full.');
    if ((config.VNPAY_TMN_CODE || config.VNPAY_HASH_SECRET) && !validVnpayConfig(config)) {
      throw httpError('Cấu hình VNPay chưa đầy đủ; cần cả VNPAY_TMN_CODE và VNPAY_HASH_SECRET.', 503);
    }
    if (validVnpayConfig(config) && !/^[A-Za-z0-9]{8}$/.test(String(config.VNPAY_TMN_CODE))) {
      throw httpError('VNPAY_TMN_CODE phải gồm đúng 8 ký tự chữ hoặc số.', 503);
    }
    if (validVnpayConfig(config)) getVnpayEndpoint(config);

    const owned = getOwnedOrder(db, user, input.orderId);
    if (user.role !== 'Customer' || owned.user_id !== user.id) {
      throw httpError('Chỉ chủ đơn hàng mới có thể tạo thanh toán.', 403);
    }
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(owned.id);
    if (['paid', 'refunded'].includes(order.payment_status)) throw httpError('Đơn hàng đã được thanh toán đầy đủ.', 409);
    if (order.status === 'cancelled' || order.status === 'completed') throw httpError('Đơn hàng không còn cho phép thanh toán.', 409);
    if (order.rfq_id) {
      const accepted = db.prepare(`
        SELECT 1 FROM rfq_requests r JOIN rfq_quotes q ON q.rfq_id = r.id
        WHERE r.id = ? AND r.status = 'accepted' AND q.id = ? AND q.is_selected = 1
      `).get(order.rfq_id, order.rfq_quote_id);
      if (!accepted) throw httpError('RFQ cần được chốt xưởng trước khi thanh toán.', 409);
    }
    if (db.prepare("SELECT 1 FROM payments WHERE order_id = ? AND status = 'pending'").get(order.id)) {
      throw httpError('Đơn hàng đang có một giao dịch thanh toán cần xử lý.', 409);
    }
    const total = Number(order.total_amount);
    const amount = paymentType === 'deposit'
      ? Number(order.deposit_amount)
      : order.payment_status === 'deposit_paid'
        ? total - Number(order.deposit_amount)
        : total;
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > total || amount > 9_999_999_999) {
      throw httpError('Số tiền thanh toán không hợp lệ.');
    }
    const transactionRef = `EP${Date.now()}${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    const paymentCode = `PAY-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    const insertPayment = db.transaction(() => {
      const currentOrder = db.prepare('SELECT status, payment_status FROM orders WHERE id = ?').get(order.id);
      if (!currentOrder || ['paid', 'refunded'].includes(currentOrder.payment_status)
        || ['cancelled', 'completed'].includes(currentOrder.status)) {
        throw httpError('Đơn hàng không còn cho phép thanh toán.', 409);
      }
      if (db.prepare("SELECT 1 FROM payments WHERE order_id = ? AND status = 'pending'").get(order.id)) {
        throw httpError('Đơn hàng đang có một giao dịch thanh toán cần xử lý.', 409);
      }
      const result = db.prepare(`
        INSERT INTO payments (order_id, payment_code, method, payment_type, amount, status, transaction_ref, vnpay_txn_ref)
        VALUES (?, ?, 'vnpay', ?, ?, 'pending', ?, ?)
      `).run(
        order.id, paymentCode, paymentType === 'deposit' ? 'deposit' : 'full',
        amount, transactionRef, transactionRef
      );
      return Number(result.lastInsertRowid);
    });
    const paymentId = insertPayment.immediate();
    const simulated = isSimulated(provider);
    return {
      paymentId,
      orderId: order.order_code,
      orderDbId: order.id,
      provider,
      paymentType,
      amount,
      transactionRef,
      simulated
    };
  }

  function createVnpayUrl(payment, ipAddress = '127.0.0.1') {
    const now = new Date();
    const createParts = formatVnpayDate(now);
    const expireParts = formatVnpayDate(new Date(now.getTime() + 15 * 60 * 1000));
    const createDate = `${createParts.year}${createParts.month}${createParts.day}${createParts.hour}${createParts.minute}${createParts.second}`;
    const expireDate = `${expireParts.year}${expireParts.month}${expireParts.day}${expireParts.hour}${expireParts.minute}${expireParts.second}`;
    let returnUrl;
    try {
      returnUrl = new URL(
        config.VNPAY_RETURN_URL || config.PAYMENT_RETURN_URL || 'http://127.0.0.1:5500/buyer-dashboard.html'
      );
    } catch {
      throw httpError('VNPAY_RETURN_URL không hợp lệ.', 503);
    }
    const isLocalHttp = returnUrl.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(returnUrl.hostname);
    if (returnUrl.protocol !== 'https:' && !isLocalHttp) {
      throw httpError('VNPAY_RETURN_URL phải dùng HTTPS, trừ khi chạy local.', 503);
    }
    returnUrl.hash = '';
    const parameters = {
      vnp_Amount: String(payment.amount * 100),
      vnp_Command: 'pay',
      vnp_CreateDate: createDate,
      vnp_CurrCode: 'VND',
      vnp_ExpireDate: expireDate,
      vnp_IpAddr: String(ipAddress).replace(/^::ffff:/, '').slice(0, 45),
      vnp_Locale: 'vn',
      vnp_OrderInfo: `Thanh toan don hang ${String(payment.orderId).replace(/[^A-Za-z0-9 ]/g, '')}`,
      vnp_OrderType: 'other',
      vnp_ReturnUrl: returnUrl.toString(),
      vnp_TmnCode: config.VNPAY_TMN_CODE,
      vnp_TxnRef: payment.transactionRef,
      vnp_Version: '2.1.0'
    };
    const signature = hmac('sha512', config.VNPAY_HASH_SECRET, vnpayCanonical(parameters));
    const url = getVnpayEndpoint(config);
    for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
    url.searchParams.set('vnp_SecureHash', signature);
    return url.toString();
  }

  async function createGatewayRequest(user, input, ipAddress) {
    const payment = createPendingPayment(user, input);
    if (payment.simulated) {
      return {
        paymentUrl: `http://localhost:${config.PORT || 5000}/api/payments/sandbox?transactionRef=${encodeURIComponent(payment.transactionRef)}`,
        transactionRef: payment.transactionRef,
        amount: payment.amount,
        provider: payment.provider,
        isSandboxSimulated: true
      };
    }
    try {
      const paymentUrl = createVnpayUrl(payment, ipAddress);
      return {
        paymentUrl,
        transactionRef: payment.transactionRef,
        amount: payment.amount,
        provider: payment.provider,
        isSandboxSimulated: false
      };
    } catch (error) {
      db.prepare("UPDATE payments SET status = 'failed' WHERE id = ? AND status = 'pending'").run(payment.paymentId);
      throw error;
    }
  }

  function resumePendingGatewayRequest(user, input = {}, ipAddress) {
    const reference = String(input.transactionRef || '').trim();
    if (!reference) throw httpError('transactionRef không hợp lệ.');
    const payment = db.prepare(`
      SELECT p.*, o.order_code, o.user_id, o.payment_status AS order_payment_status,
        o.status AS order_status
      FROM payments p
      JOIN orders o ON o.id = p.order_id
      WHERE p.transaction_ref = ?
    `).get(reference);
    if (!payment) throw httpError('Không tìm thấy giao dịch cần tiếp tục.', 404);
    if (user.role !== 'Customer' || payment.user_id !== user.id) {
      throw httpError('Bạn không có quyền tiếp tục giao dịch này.', 403);
    }
    if (payment.method.toUpperCase() !== 'VNPAY') {
      throw httpError('Giao dịch này không thuộc VNPay.', 409);
    }
    if (payment.status !== 'pending') {
      throw httpError('Giao dịch này không còn ở trạng thái chờ thanh toán.', 409);
    }
    if (['paid', 'refunded'].includes(payment.order_payment_status)
      || ['cancelled', 'completed'].includes(payment.order_status)) {
      throw httpError('Đơn hàng không còn cho phép thanh toán.', 409);
    }
    const pending = {
      orderId: payment.order_code,
      transactionRef: payment.transaction_ref,
      amount: Number(payment.amount),
      provider: 'VNPAY',
      paymentType: payment.payment_type,
      simulated: isSimulated()
    };
    if (pending.simulated) {
      return {
        paymentUrl: `http://localhost:${config.PORT || 5000}/api/payments/sandbox?transactionRef=${encodeURIComponent(pending.transactionRef)}`,
        transactionRef: pending.transactionRef,
        amount: pending.amount,
        provider: pending.provider,
        isSandboxSimulated: true
      };
    }
    return {
      paymentUrl: createVnpayUrl(pending, ipAddress),
      transactionRef: pending.transactionRef,
      amount: pending.amount,
      provider: pending.provider,
      isSandboxSimulated: false
    };
  }

  function verifySignature(provider, payload) {
    if (provider !== 'VNPAY') return false;
    if (!validVnpayConfig(config)) {
      return safeCompareHex(signCallback(provider, payload, simulatorSecret), payload.vnp_SecureHash);
    }
    return safeCompareHex(signCallback(provider, payload, config.VNPAY_HASH_SECRET), payload.vnp_SecureHash);
  }

  function consumeVoucher(order, payment) {
    if (!order.voucher_id) return;
    const existing = db.prepare('SELECT 1 FROM voucher_usages WHERE order_id = ?').get(order.id);
    if (existing) return;
    const voucherRow = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(order.voucher_id);
    if (!voucherRow) throw httpError('Voucher của đơn hàng không còn tồn tại.', 409);
    const lineCount = db.prepare('SELECT COUNT(*) AS count FROM order_items WHERE order_id = ?').get(order.id).count;
    const validation = validateVoucher(db, {
      code: voucherRow.code,
      userId: order.user_id,
      orderContext: {
        total: Number(order.subtotal),
        orderValue: Number(order.subtotal),
        productLines: lineCount
      }
    });
    if (!validation.valid) throw httpError(`Không thể xác nhận voucher khi thanh toán: ${validation.message}`, 409);
    if (voucherRow.remaining_quantity !== null) {
      const changed = db.prepare(`
        UPDATE vouchers SET remaining_quantity = remaining_quantity - 1
        WHERE id = ? AND is_active = 1 AND remaining_quantity > 0
      `).run(voucherRow.id);
      if (changed.changes !== 1) throw httpError('Voucher vừa hết lượt sử dụng; giao dịch cần được đối soát.', 409);
    }
    db.prepare(`
      INSERT INTO voucher_usages (voucher_id, user_id, order_id) VALUES (?, ?, ?)
    `).run(voucherRow.id, order.user_id, order.id);
  }

  function processCallback(provider, payload = {}) {
    if (provider !== 'VNPAY') throw httpError('Cổng thanh toán không được hỗ trợ.');
    const reference = String(payload.vnp_TxnRef || payload.transactionRef || '');
    if (!reference) throw httpError('Callback không có transactionRef.');
    if (!verifySignature(provider, payload)) throw httpError('Chữ ký callback không hợp lệ.', 401);
    if (validVnpayConfig(config) && String(payload.vnp_TmnCode || '') !== String(config.VNPAY_TMN_CODE)) {
      throw httpError('Mã merchant trong callback không khớp cấu hình VNPay.', 401);
    }
    const payment = getPaymentByReference(reference);
    if (!payment || payment.method.toUpperCase() !== provider) throw httpError('Không tìm thấy giao dịch tương ứng.', 404);
    const rawAmount = payload.vnp_Amount === undefined
      ? Number.NaN
      : Number(payload.vnp_Amount) / 100;
    if (!Number.isSafeInteger(rawAmount) || rawAmount !== Number(payment.amount)) {
      throw httpError('Số tiền callback không khớp giao dịch.', 409);
    }
    if (payment.status === 'success') {
      return {
        isValid: true,
        isSuccess: true,
        idempotent: true,
        transactionRef: reference,
        order: loadOrder(db, payment.order_id)
      };
    }
    if (payment.status !== 'pending') {
      return {
        isValid: true,
        isSuccess: false,
        idempotent: true,
        transactionRef: reference,
        order: loadOrder(db, payment.order_id)
      };
    }
    const isSuccess = String(payload.vnp_ResponseCode || '') === '00'
      && String(payload.vnp_TransactionStatus || '') === '00';
    const settlePayment = db.transaction(() => {
      const current = db.prepare('SELECT * FROM payments WHERE id = ?').get(payment.id);
      if (current.status === 'success') return true;
      if (current.status !== 'pending') return false;
      if (!isSuccess) {
        db.prepare("UPDATE payments SET status = 'failed' WHERE id = ? AND status = 'pending'").run(payment.id);
        return false;
      }
      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(payment.order_id);
      if (order.status === 'cancelled') {
        db.prepare("UPDATE payments SET status = 'failed' WHERE id = ? AND status = 'pending'").run(payment.id);
        return false;
      }
      consumeVoucher(order, payment);
      const paymentChanged = db.prepare(`
        UPDATE payments SET status = 'success', paid_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'pending'
      `).run(payment.id);
      if (paymentChanged.changes !== 1) throw httpError('Giao dịch đã được xử lý đồng thời.', 409);
      const paymentStatus = payment.payment_type === 'deposit' && order.payment_status !== 'deposit_paid'
        ? 'deposit_paid'
        : 'paid';
      db.prepare(`
        UPDATE orders SET payment_status = ?, status = 'confirmed', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(paymentStatus, order.id);
      return true;
    });
    const success = settlePayment.immediate();
    const order = loadOrder(db, payment.order_id);
    return {
      isValid: true,
      isSuccess: success,
      idempotent: false,
      transactionRef: reference,
      paymentStatus: order.paymentStatus,
      order
    };
  }

  function createSandboxCallback(payment, success) {
    const amount = String(payment.amount);
    const payload = {
      vnp_Amount: String(Number(amount) * 100),
      vnp_BankCode: 'SIMULATED',
      vnp_OrderInfo: `Thanh toan don hang ${payment.order_code}`,
      vnp_ResponseCode: success ? '00' : '24',
      vnp_TmnCode: 'EPACK_SIMULATED',
      vnp_TransactionNo: payment.transaction_ref,
      vnp_TransactionStatus: success ? '00' : '24',
      vnp_TxnRef: payment.transaction_ref
    };
    return { ...payload, vnp_SecureHash: signCallback('VNPAY', payload, simulatorSecret) };
  }

  function confirmSandbox(user, input = {}) {
    const reference = String(input.transactionRef || '');
    const success = input.success === true;
    const payment = getPaymentByReference(reference);
    if (!payment) throw httpError('Không tìm thấy giao dịch sandbox.', 404);
    if (payment.method !== 'vnpay' || !isSimulated()) {
      throw httpError('Chỉ giao dịch VNPay demo mới có thể xác nhận mô phỏng.', 403);
    }
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(payment.order_id);
    if (user.role !== 'Customer' || order.user_id !== user.id) throw httpError('Bạn không có quyền xác nhận giao dịch này.', 403);
    return processCallback(payment.method.toUpperCase(), createSandboxCallback({
      ...payment,
      order_code: db.prepare('SELECT order_code FROM orders WHERE id = ?').get(order.id).order_code
    }, success));
  }

  return {
    createGatewayRequest,
    resumePendingGatewayRequest,
    processCallback,
    confirmSandbox,
    verifySignature,
    isSimulated
  };
}

module.exports = {
  createPaymentService,
  vnpayCanonical,
  signCallback,
  safeCompareHex
};
