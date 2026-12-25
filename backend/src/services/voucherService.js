function mapVoucher(row) {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    discountType: row.discount_type,
    discountValue: Number(row.discount_value),
    maxDiscount: row.max_discount === null ? null : Number(row.max_discount),
    minOrderValue: Number(row.min_order_value),
    minProductLines: row.min_product_lines,
    validDays: row.valid_days,
    totalQuantity: row.total_quantity,
    remainingQuantity: row.remaining_quantity,
    maxPerUser: row.max_per_user,
    allowStackWithFactoryPromo: Boolean(row.allow_stack_with_factory_promo),
    newCustomerOnly: Boolean(row.new_customer_only),
    reorderOnly: Boolean(row.reorder_only),
    referralSuccess: Boolean(row.referral_success),
    startsAt: row.starts_at,
    isActive: Boolean(row.is_active)
  };
}

function isWithinValidity(voucher, now = Date.now()) {
  const startsAt = Date.parse(voucher.startsAt);
  return Number.isFinite(startsAt)
    && now >= startsAt
    && now < startsAt + voucher.validDays * 86400000;
}

function getActiveVouchers(db, { limit, random = false, now = Date.now() } = {}) {
  let vouchers = db.prepare(`
    SELECT * FROM vouchers WHERE is_active = 1 AND remaining_quantity > 0
    ORDER BY id
  `).all().map(mapVoucher).filter(voucher => isWithinValidity(voucher, now));
  if (random) {
    for (let index = vouchers.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [vouchers[index], vouchers[swapIndex]] = [vouchers[swapIndex], vouchers[index]];
    }
  }
  return Number.isInteger(limit) ? vouchers.slice(0, limit) : vouchers;
}

function validateVoucher(db, { code, orderContext = {}, userId = null, now = Date.now() }) {
  const normalizedCode = String(code || '').trim().toUpperCase();
  const amount = Number(orderContext.total ?? orderContext.amount);
  const total = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const invalid = message => ({ valid: false, discount: 0, total, message });
  const row = db.prepare('SELECT * FROM vouchers WHERE upper(code) = ?').get(normalizedCode);
  if (!row) return invalid('Không tìm thấy mã voucher này.');
  const voucher = mapVoucher(row);
  if (!voucher.isActive) return invalid('Chương trình voucher hiện không hoạt động.');
  if (!isWithinValidity(voucher, now)) return invalid('Voucher đã hết hạn hoặc chưa đến thời gian áp dụng.');
  if (!(voucher.remainingQuantity > 0)) return invalid('Voucher đã hết lượt phát hành.');
  if (userId !== null) {
    const usage = db.prepare(`
      SELECT COUNT(*) AS count FROM voucher_usages WHERE voucher_id = ? AND user_id = ?
    `).get(voucher.id, userId).count;
    if (usage >= voucher.maxPerUser) return invalid('Bạn đã sử dụng hết số lượt của voucher này.');
  } else if (voucher.maxPerUser <= 0) {
    return invalid('Voucher không còn lượt sử dụng cho tài khoản này.');
  }

  const appliedCodes = [
    ...(Array.isArray(orderContext.appliedVoucherCodes) ? orderContext.appliedVoucherCodes : []),
    orderContext.appliedVoucherCode,
    orderContext.voucherCode
  ].filter(Boolean).map(value => String(value).trim().toUpperCase());
  if (appliedCodes.some(appliedCode => appliedCode !== normalizedCode)) {
    return invalid('Mỗi đơn hàng chỉ được áp dụng một mã voucher E-PACK.');
  }
  if ((orderContext.factoryPromoApplied || orderContext.factoryPromoCode)
      && !voucher.allowStackWithFactoryPromo) {
    return invalid('Voucher này không áp dụng đồng thời với ưu đãi riêng của xưởng.');
  }
  const orderValue = Number(orderContext.orderValue ?? total);
  if (!Number.isFinite(orderValue) || orderValue < voucher.minOrderValue) {
    return invalid(`Đơn hàng cần đạt tối thiểu ${voucher.minOrderValue.toLocaleString('vi-VN')}đ.`);
  }
  const productLines = Number(orderContext.productLines);
  if (!Number.isSafeInteger(productLines) || productLines < voucher.minProductLines) {
    return invalid(`Voucher yêu cầu tối thiểu ${voucher.minProductLines} dòng sản phẩm bao bì.`);
  }
  if (voucher.newCustomerOnly) {
    if (userId === null) return invalid('Voucher chỉ dành cho khách hàng mới đã đăng nhập.');
    const previousOrders = db.prepare(`
      SELECT COUNT(*) AS count FROM orders
      WHERE user_id = ? AND lower(payment_status) IN ('paid', 'deposit_paid', 'deposited')
    `).get(userId).count;
    if (previousOrders > 0) return invalid('Voucher chỉ dành cho khách hàng mới.');
  }
  if (voucher.reorderOnly) {
    const previousOrders = userId === null ? 0 : db.prepare(
      'SELECT COUNT(*) AS count FROM orders WHERE user_id = ?'
    ).get(userId).count;
    if (previousOrders === 0) return invalid('Voucher chỉ áp dụng khi bạn đặt lại đơn hàng cũ.');
  }
  if (voucher.referralSuccess) {
    return invalid('Chưa thể xác minh điều kiện giới thiệu thành công cho voucher này.');
  }

  let discount = voucher.discountType === 'percent'
    ? Math.round(total * voucher.discountValue / 100)
    : Math.min(total, voucher.discountValue);
  if (voucher.maxDiscount !== null) discount = Math.min(discount, voucher.maxDiscount);
  discount = Math.max(0, Math.min(total, discount));
  return {
    valid: true,
    discount,
    total: Math.max(0, total - discount),
    message: voucher.description,
    voucher
  };
}

module.exports = { getActiveVouchers, validateVoucher, mapVoucher, isWithinValidity };
