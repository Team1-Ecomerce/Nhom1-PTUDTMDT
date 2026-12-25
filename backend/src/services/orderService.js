const crypto = require('node:crypto');
const { calculatePrice, WHITE_LABEL_FEE } = require('./pricingService');
const { validateVoucher } = require('./voucherService');
const { getRfqRow, mapRfq, httpError } = require('./rfqService');
const { parseJson } = require('./matchingService');

function makeOrderCode() {
  const date = new Date();
  const yyyymmdd = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  return `EP-${yyyymmdd}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function validateSavedDesign(db, userId, variantId, savedDesignId) {
  if (!savedDesignId) return null;
  const id = Number(savedDesignId);
  const design = Number.isSafeInteger(id)
    ? db.prepare('SELECT id, variant_id, config_json, artwork_file_url FROM saved_designs WHERE id = ? AND user_id = ?')
      .get(id, userId)
    : null;
  if (!design || design.variant_id !== variantId) {
    throw httpError('Thiết kế không tồn tại hoặc không thuộc tài khoản của bạn.', 403);
  }
  return design;
}

function calculateVoucher(db, userId, code, subtotal, itemCount, factoryPromoCode) {
  if (!code) return { voucherId: null, discountAmount: 0 };
  const result = validateVoucher(db, {
    code,
    userId,
    orderContext: {
      total: subtotal,
      orderValue: subtotal,
      productLines: itemCount,
      factoryPromoCode: factoryPromoCode || ''
    }
  });
  if (!result.valid) throw httpError(result.message, 422);
  return { voucherId: result.voucher.id, discountAmount: result.discount };
}

function mapStatus(row) {
  if (row.status === 'cancelled') return 'Cancelled';
  if (row.status === 'completed') return 'COMPLETED';
  if (row.status === 'shipping') return 'SHIPPING';
  if (row.status === 'in_production') return 'IN_PRODUCTION';
  if (row.status === 'confirmed') {
    return ['deposit_paid', 'paid'].includes(row.payment_status) ? 'FILE_REVIEW' : 'Accepted';
  }
  if (row.status === 'pending') {
    return row.rfq_id ? 'Accepted' : 'AwaitingPayment';
  }
  return row.status;
}

function loadOrder(db, orderId) {
  const row = db.prepare(`
    SELECT o.*, r.rfq_code, r.status AS rfq_status, u.full_name AS buyer_name,
      w.workshop_name, v.id AS variant_id, v.name AS product_name, v.material AS variant_material,
      c.slug AS category_slug, d.id AS design_id, d.design_name, d.config_json AS design_config,
      d.artwork_file_url, d.preview_image_url, d.preflight_status,
      oi.quantity AS item_quantity, oi.unit_price AS item_unit_price, oi.line_total AS item_line_total
    FROM orders o
    JOIN users u ON u.id = o.user_id
    LEFT JOIN print_workshops w ON w.id = o.workshop_id
    LEFT JOIN rfq_requests r ON r.id = o.rfq_id
    LEFT JOIN order_items oi ON oi.order_id = o.id
    LEFT JOIN product_variants v ON v.id = oi.variant_id
    LEFT JOIN categories c ON c.id = v.category_id
    LEFT JOIN saved_designs d ON d.id = oi.saved_design_id
    WHERE o.id = ?
    ORDER BY oi.id LIMIT 1
  `).get(Number(orderId));
  if (!row) return null;
  const config = parseJson(row.design_config, {});
  const specs = row.rfq_id ? parseJson(db.prepare('SELECT specs_json FROM rfq_requests WHERE id = ?').get(row.rfq_id)?.specs_json, {}) : {};
  const subtotal = Number(row.subtotal);
  const discountAmount = Number(row.discount_amount);
  const shippingFee = Number(row.shipping_fee);
  const totalAmount = Number(row.total_amount);
  const quantity = Number(row.item_quantity || 0);
  const unitPrice = Number(row.item_unit_price || 0);
  const whiteLabelFee = config.hideEpackMark === true || specs.hideEpackMark === true
    ? WHITE_LABEL_FEE
    : Math.max(0, subtotal - Number(row.item_line_total || 0));
  return {
    id: row.order_code,
    dbId: row.id,
    orderCode: row.order_code,
    sourceType: row.rfq_id ? 'rfq' : 'catalog',
    fixedPrice: row.rfq_id ? false : true,
    userId: String(row.user_id),
    buyerName: row.buyer_name,
    workshopId: row.workshop_id === null ? '' : String(row.workshop_id),
    supplierId: row.workshop_id === null ? '' : String(row.workshop_id),
    supplierName: row.workshop_name || '',
    rfqId: row.rfq_code || '',
    rfqStatus: row.rfq_status === 'accepted' ? 'Accepted' : row.rfq_status || '',
    bidId: row.rfq_quote_id === null ? '' : String(row.rfq_quote_id),
    savedDesignId: row.design_id === null ? '' : String(row.design_id),
    designName: row.design_name || '',
    productId: row.variant_id === null ? '' : String(row.variant_id),
    variantId: row.variant_id,
    productName: row.product_name || 'Đơn sản xuất bao bì',
    productCategory: row.category_slug || '',
    dimensions: specs.dimensions || config.dimensions || {},
    material: specs.material || config.material || row.variant_material || '',
    finish: specs.finish || config.finish || '',
    quantity,
    logoUrl: config.logoUrl || '',
    logoFileName: config.logoFileName || '',
    logoThumbnailUrl: config.logoThumbnailUrl || '',
    artworkFileUrl: row.artwork_file_url || '',
    artworkFileName: config.artworkFileName || '',
    artworkThumbnailUrl: config.artworkThumbnailUrl || row.preview_image_url || '',
    logoPlacement: config.logoPlacement || specs.logoPlacement || 'FRONT',
    hideEpackMark: config.hideEpackMark === true || specs.hideEpackMark === true,
    removeEpackLogo: config.hideEpackMark === true || specs.hideEpackMark === true,
    logoRemovalFee: whiteLabelFee,
    unitPrice,
    subtotal,
    discountAmount,
    shippingFee,
    totalAmount,
    total: totalAmount,
    depositAmount: Number(row.deposit_amount),
    paymentStatus: row.payment_status === 'deposit_paid' ? 'deposited' : row.payment_status,
    status: mapStatus(row),
    preflightStatus: row.preflight_status || 'pending',
    voucherId: row.voucher_id,
    voucherCode: row.voucher_id
      ? db.prepare('SELECT code FROM vouchers WHERE id = ?').get(row.voucher_id)?.code || ''
      : '',
    notes: row.notes || '',
    createdAt: row.created_at,
    items: [{
      productId: row.variant_id === null ? '' : String(row.variant_id),
      variantId: row.variant_id,
      savedDesignId: row.design_id === null ? '' : String(row.design_id),
      quantity,
      unitPrice,
      lineTotal: Number(row.item_line_total || 0)
    }]
  };
}

function createCatalogOrder(db, userId, input = {}) {
  const items = input.items;
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    throw httpError('Đơn hàng cần có từ 1 đến 50 dòng sản phẩm.');
  }
  const createOrder = db.transaction(() => {
    const shippingFee = 0;
    const lines = items.map(item => {
      const variantId = Number(item.variantId);
      if (!Number.isSafeInteger(variantId) || variantId <= 0) throw httpError('variantId không hợp lệ.');
      const design = validateSavedDesign(db, userId, variantId, item.savedDesignId);
      const config = item.config && typeof item.config === 'object' ? item.config : item;
      const price = calculatePrice(db, {
        variantId,
        quantity: item.quantity,
        dimensions: config.dimensions,
        material: config.material,
        finish: config.finish,
        hideEpackMark: config.hideEpackMark === true || config.removeEpackLogo === true
      });
      return {
        variantId,
        quantity: price.quantity,
        unitPrice: price.unitPrice,
        lineTotal: price.subtotal,
        whiteLabelFee: price.whiteLabelFee,
        design
      };
    });
    const subtotal = lines.reduce((sum, line) => sum + line.lineTotal + line.whiteLabelFee, 0);
    const { voucherId, discountAmount } = calculateVoucher(
      db, userId, input.voucherCode, subtotal, lines.length, input.factoryPromoCode
    );
    const totalAmount = subtotal - discountAmount + shippingFee;
    const depositAmount = Math.round(totalAmount * 0.5);
    if (totalAmount <= 0) throw httpError('Tổng thanh toán phải lớn hơn 0.');
    let shippingAddressId = null;
    if (input.shippingAddressId !== undefined && input.shippingAddressId !== null && input.shippingAddressId !== '') {
      shippingAddressId = Number(input.shippingAddressId);
      if (!Number.isSafeInteger(shippingAddressId)
        || !db.prepare('SELECT 1 FROM user_addresses WHERE id = ? AND user_id = ?').get(shippingAddressId, userId)) {
        throw httpError('Địa chỉ giao hàng không hợp lệ hoặc không thuộc tài khoản.', 403);
      }
    }
    const orderCode = makeOrderCode();
    const result = db.prepare(`
      INSERT INTO orders
        (order_code, user_id, shipping_address_id, voucher_id, subtotal, discount_amount,
         shipping_fee, total_amount, deposit_amount, status, payment_status, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'unpaid', ?)
    `).run(
      orderCode, userId, shippingAddressId, voucherId, subtotal, discountAmount, shippingFee,
      totalAmount, depositAmount, String(input.notes || '').trim().slice(0, 2000) || null
    );
    const orderId = Number(result.lastInsertRowid);
    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, variant_id, saved_design_id, quantity, unit_price, line_total)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const line of lines) {
      insertItem.run(orderId, line.variantId, line.design?.id || null, line.quantity, line.unitPrice, line.lineTotal);
    }
    return orderId;
  });
  return loadOrder(db, createOrder.immediate());
}

function acceptQuote(db, userId, rfqIdentifier, quoteIdentifier, input = {}) {
  const createOrder = db.transaction(() => {
    const rfq = getRfqRow(db, rfqIdentifier);
    if (!rfq) throw httpError('Không tìm thấy yêu cầu báo giá.', 404);
    if (rfq.user_id !== userId) throw httpError('Bạn không có quyền chốt yêu cầu báo giá này.', 403);
    if (!['open', 'quoted'].includes(rfq.status)) throw httpError('Yêu cầu này không còn ở trạng thái chờ chốt.', 409);
    const quote = db.prepare(`
      SELECT q.*, w.workshop_name FROM rfq_quotes q
      JOIN print_workshops w ON w.id = q.workshop_id
      WHERE q.rfq_id = ? AND (CAST(q.id AS TEXT) = ? OR CAST(q.workshop_id AS TEXT) = ?)
    `).get(rfq.id, String(quoteIdentifier), String(quoteIdentifier));
    if (!quote) throw httpError('Không tìm thấy báo giá thuộc yêu cầu này.', 404);
    const specs = parseJson(rfq.specs_json, {});
    const design = rfq.saved_design_id
      ? db.prepare('SELECT config_json FROM saved_designs WHERE id = ? AND user_id = ?').get(rfq.saved_design_id, userId)
      : null;
    const config = parseJson(design?.config_json, {});
    const quantity = Number(rfq.quantity);
    const unitPrice = Number(quote.unit_price);
    const lineTotal = quantity * unitPrice;
    const whiteLabelFee = config.hideEpackMark === true || specs.hideEpackMark === true ? WHITE_LABEL_FEE : 0;
    const subtotal = lineTotal + whiteLabelFee;
    const shippingFee = 0;
    const { voucherId, discountAmount } = calculateVoucher(
      db, userId, input.voucherCode, subtotal, 1, input.factoryPromoCode
    );
    const totalAmount = subtotal - discountAmount + shippingFee;
    const depositAmount = Math.round(totalAmount * 0.5);
    const orderCode = makeOrderCode();
    const result = db.prepare(`
      INSERT INTO orders
        (order_code, user_id, workshop_id, rfq_id, rfq_quote_id, voucher_id, subtotal,
         discount_amount, shipping_fee, total_amount, deposit_amount, status, payment_status, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'unpaid', ?)
    `).run(
      orderCode, userId, quote.workshop_id, rfq.id, quote.id, voucherId, subtotal,
      discountAmount, shippingFee, totalAmount, depositAmount,
      String(input.notes || `Đơn được tạo từ ${rfq.rfq_code}.`).trim().slice(0, 2000)
    );
    const orderId = Number(result.lastInsertRowid);
    db.prepare(`
      INSERT INTO order_items (order_id, variant_id, saved_design_id, quantity, unit_price, line_total)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(orderId, rfq.variant_id, rfq.saved_design_id, quantity, unitPrice, lineTotal);
    db.prepare('UPDATE rfq_quotes SET is_selected = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE rfq_id = ?')
      .run(quote.id, rfq.id);
    db.prepare("UPDATE rfq_requests SET status = 'accepted', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
      .run(rfq.id);
    return orderId;
  });
  return loadOrder(db, createOrder.immediate());
}

function listOrders(db, user) {
  let rows;
  if (user.role === 'Customer') {
    rows = db.prepare('SELECT id FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC').all(user.id);
  } else if (user.role === 'Supplier') {
    const workshop = db.prepare('SELECT id FROM print_workshops WHERE user_id = ?').get(user.id);
    rows = workshop
      ? db.prepare('SELECT id FROM orders WHERE workshop_id = ? ORDER BY created_at DESC, id DESC').all(workshop.id)
      : [];
  } else {
    rows = db.prepare('SELECT id FROM orders ORDER BY created_at DESC, id DESC').all();
  }
  const pendingPayment = user.role === 'Customer'
    ? db.prepare(`
      SELECT transaction_ref, payment_type, amount, created_at
      FROM payments
      WHERE order_id = ? AND status = 'pending'
      ORDER BY id DESC LIMIT 1
    `)
    : null;
  const orders = rows.map(row => {
    const order = loadOrder(db, row.id);
    if (pendingPayment) {
      const payment = pendingPayment.get(row.id);
      order.pendingPayment = payment
        ? {
          transactionRef: payment.transaction_ref,
          paymentType: payment.payment_type,
          amount: Number(payment.amount),
          createdAt: payment.created_at,
          status: 'pending'
        }
        : null;
    }
    return order;
  });
  const summary = user.role === 'Admin' ? db.prepare(`
    SELECT COUNT(*) AS orderCount, COALESCE(SUM(total_amount), 0) AS totalRevenue,
      SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) AS fileReviewCount,
      SUM(CASE WHEN status = 'in_production' THEN 1 ELSE 0 END) AS productionCount
    FROM orders
  `).get() : undefined;
  return { orders, ...(summary ? { summary } : {}) };
}

function cancelOrder(db, user, identifier) {
  if (user.role !== 'Customer') throw httpError('Chỉ khách hàng mới có thể hủy đơn hàng.', 403);
  const owned = getOwnedOrder(db, user, identifier);
  const cancel = db.transaction(() => {
    const order = db.prepare('SELECT status, payment_status FROM orders WHERE id = ?').get(owned.id);
    if (!order) throw httpError('Không tìm thấy đơn hàng.', 404);
    if (order.status !== 'pending' || order.payment_status !== 'unpaid') {
      throw httpError('Chỉ có thể hủy đơn hàng chưa thanh toán và chưa xử lý.', 409);
    }
    if (db.prepare("SELECT 1 FROM payments WHERE order_id = ? AND status = 'success'").get(owned.id)) {
      throw httpError('Đơn hàng đã có thanh toán thành công nên không thể hủy trực tiếp.', 409);
    }
    if (db.prepare("SELECT 1 FROM payments WHERE order_id = ? AND status = 'pending'").get(owned.id)) {
      throw httpError('Đơn hàng đang có giao dịch thanh toán cần xử lý. Hãy hủy giao dịch tại VNPay trước khi hủy đơn.', 409);
    }
    const changed = db.prepare(`
      UPDATE orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'pending' AND payment_status = 'unpaid'
    `).run(owned.id);
    if (changed.changes !== 1) throw httpError('Trạng thái đơn hàng vừa thay đổi; vui lòng tải lại.', 409);
    return loadOrder(db, owned.id);
  });
  return cancel.immediate();
}

function getOwnedOrder(db, user, identifier) {
  const row = db.prepare('SELECT id, user_id, workshop_id FROM orders WHERE order_code = ? OR CAST(id AS TEXT) = ?')
    .get(String(identifier), String(identifier));
  if (!row) throw httpError('Không tìm thấy đơn hàng.', 404);
  if (user.role === 'Customer' && row.user_id !== user.id) throw httpError('Bạn không có quyền truy cập đơn hàng này.', 403);
  if (user.role === 'Supplier') {
    const workshop = db.prepare('SELECT id FROM print_workshops WHERE user_id = ?').get(user.id);
    if (!workshop || row.workshop_id !== workshop.id) throw httpError('Đơn hàng không thuộc xưởng của bạn.', 403);
  }
  return row;
}

function updatePreflight(db, user, identifier, input = {}) {
  const row = getOwnedOrder(db, user, identifier);
  if (!['Supplier', 'Admin'].includes(user.role)) throw httpError('Chỉ Supplier hoặc Admin mới được kiểm duyệt file.', 403);
  const order = loadOrder(db, row.id);
  if (order.status !== 'FILE_REVIEW') throw httpError('Chỉ đơn đang chờ duyệt file mới được kiểm tra.', 409);
  const result = String(input.result || input.status || '').toUpperCase();
  if (!['PASSED', 'ERROR_RGB', 'ERROR_BLEED'].includes(result)) throw httpError('Kết quả preflight không hợp lệ.');
  const updated = db.transaction(() => {
    const items = db.prepare('SELECT saved_design_id FROM order_items WHERE order_id = ? AND saved_design_id IS NOT NULL')
      .all(row.id);
    for (const item of items) {
      db.prepare(`
        UPDATE saved_designs SET preflight_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
      `).run(result === 'PASSED' ? 'passed' : 'failed', item.saved_design_id);
    }
    if (result === 'PASSED') {
      db.prepare("UPDATE orders SET status = 'in_production', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .run(row.id);
    }
    return loadOrder(db, row.id);
  })();
  return { ...updated, preflightResult: result, preflightNotes: String(input.notes || '').trim().slice(0, 1000) };
}

function updateOrderStatus(db, user, identifier, input = {}) {
  if (user.role !== 'Supplier') throw httpError('Chỉ Supplier mới được cập nhật tiến độ đơn hàng.', 403);
  const row = getOwnedOrder(db, user, identifier);
  const next = String(input.status || '').toUpperCase();
  const transitions = { IN_PRODUCTION: 'in_production', SHIPPING: 'shipping', COMPLETED: 'completed' };
  const current = loadOrder(db, row.id).status;
  const allowed = { IN_PRODUCTION: 'SHIPPING', SHIPPING: 'COMPLETED' };
  if (allowed[current] !== next) throw httpError('Chỉ có thể cập nhật tiến độ theo thứ tự sản xuất, giao hàng, hoàn thành.', 409);
  db.prepare('UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(transitions[next], row.id);
  return loadOrder(db, row.id);
}

module.exports = {
  makeOrderCode,
  createCatalogOrder,
  acceptQuote,
  listOrders,
  cancelOrder,
  getOwnedOrder,
  updatePreflight,
  updateOrderStatus,
  loadOrder,
  calculateVoucher,
  httpError
};
