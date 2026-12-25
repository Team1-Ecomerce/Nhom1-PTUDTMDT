const crypto = require('node:crypto');
const { WHITE_LABEL_FEE } = require('./pricingService');
const { getMatchingWorkshops, parseJson } = require('./matchingService');

function httpError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function validateStoredAssetUrl(value, label) {
  const assetUrl = String(value || '').trim();
  if (!assetUrl) return '';
  let pathname;
  try {
    const url = new URL(assetUrl, 'http://localhost');
    if (!['http:', 'https:'].includes(url.protocol)
      || (url.origin !== 'http://localhost' && url.origin !== 'http://127.0.0.1'
        && url.origin !== 'http://127.0.0.1:5000' && url.origin !== 'http://localhost:5000')
      || !url.pathname.startsWith('/uploads/')
      || url.pathname.split('/').some(part => part === '..')) {
      throw new Error('invalid');
    }
    pathname = url.pathname;
  } catch {
    throw httpError(`${label} phải là URL file đã tải lên E-PACK.`);
  }
  return /^https?:\/\//i.test(assetUrl) ? assetUrl : pathname;
}

function getRfqRow(db, identifier) {
  return db.prepare(`
    SELECT r.*, v.name AS variant_name, v.min_order_qty, v.material AS variant_material,
      c.id AS category_id, c.name AS category_name, c.slug AS category_slug,
      u.full_name AS buyer_name, d.config_json AS design_config
    FROM rfq_requests r
    LEFT JOIN product_variants v ON v.id = r.variant_id
    LEFT JOIN categories c ON c.id = v.category_id
    JOIN users u ON u.id = r.user_id
    LEFT JOIN saved_designs d ON d.id = r.saved_design_id
    WHERE r.rfq_code = ? OR CAST(r.id AS TEXT) = ?
  `).get(String(identifier), String(identifier));
}

function mapQuote(db, row) {
  let supportedCategories = [];
  try { supportedCategories = JSON.parse(row.supported_categories_json || '[]'); } catch { supportedCategories = []; }
  const paymentInfo = row.bank_name && row.bank_account_holder
    ? { bankName: row.bank_name, accountHolder: row.bank_account_holder }
    : null;
  const products = db.prepare(`
    SELECT p.id, p.workshop_id, p.product_code, p.name, p.material, p.dimensions_json,
      p.min_order_qty, p.description, c.name AS category_name, c.slug AS category_slug
    FROM workshop_products p
    JOIN categories c ON c.id = p.category_id
    WHERE p.workshop_id = ? AND p.is_active = 1
    ORDER BY p.id DESC
  `).all(row.workshop_id).map(product => ({
    id: product.id,
    supplierId: String(product.workshop_id),
    productCode: product.product_code,
    name: product.name,
    material: product.material || '',
    dimensions: JSON.parse(product.dimensions_json || '[]'),
    minOrderQty: product.min_order_qty,
    description: product.description || '',
    categoryName: product.category_name,
    categorySlug: product.category_slug
  }));
  return {
    id: String(row.id),
    supplierId: String(row.workshop_id),
    workshopId: String(row.workshop_id),
    supplierName: row.workshop_name,
    unitPrice: Number(row.unit_price),
    totalPrice: Number(row.total_price),
    leadTimeDays: row.lead_time_days,
    notes: row.notes || '',
    isSelected: Boolean(row.is_selected),
    createdAt: row.created_at,
    workshop: {
      id: row.workshop_id,
      supportedCategories,
      monthlyCapacity: row.monthly_capacity,
      monthlyUsed: row.monthly_used,
      minimumOrderQuantity: row.min_order_qty || 0,
      isVerified: Boolean(row.is_verified),
      region: row.region || '',
      machines: row.machine_specs || '',
      shortDescription: row.short_description || '',
      portfolioFileUrl: row.portfolio_file_url || '',
      portfolioUpdatedAt: row.portfolio_updated_at || '',
      paymentInfo,
      products
    }
  };
}

function mapRfq(db, row, { includeQuotes = false } = {}) {
  const specs = parseJson(row.specs_json, {});
  const config = parseJson(row.design_config, {});
  const dimensions = specs.dimensions || config.dimensions || {};
  const quotes = includeQuotes ? db.prepare(`
    SELECT q.*, w.workshop_name, w.supported_categories_json, w.monthly_capacity,
      w.machine_specs, w.is_verified, w.short_description, w.portfolio_file_url,
      w.portfolio_updated_at, w.bank_name, w.bank_account_holder, v.min_order_qty,
      COALESCE((SELECT SUM(oi.quantity) FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE o.workshop_id = w.id AND o.status IN ('confirmed','in_production','shipping')), 0) AS monthly_used
    FROM rfq_quotes q
    JOIN print_workshops w ON w.id = q.workshop_id
    LEFT JOIN product_variants v ON v.id = ?
    WHERE q.rfq_id = ?
    ORDER BY q.unit_price, q.lead_time_days, q.id
  `).all(row.variant_id, row.id).map(quote => mapQuote(db, quote)) : [];
  const status = {
    open: 'Pending',
    quoted: 'Quoted',
    accepted: 'Accepted',
    cancelled: 'Cancelled',
    expired: 'Expired'
  }[row.status] || row.status;
  return {
    id: row.rfq_code,
    dbId: row.id,
    userId: String(row.user_id),
    buyerName: row.buyer_name,
    productId: row.variant_id ? String(row.variant_id) : '',
    variantId: row.variant_id,
    productName: row.variant_name || specs.productName || 'Sản phẩm bao bì',
    productCategory: row.category_slug || specs.productCategory || '',
    categoryId: row.category_id,
    categoryName: row.category_name,
    minOrderQuantity: row.min_order_qty || 0,
    dimensions,
    material: specs.material || row.variant_material || '',
    finish: specs.finish || '',
    quantity: row.quantity,
    logoUrl: config.logoUrl || '',
    logoFileName: config.logoFileName || '',
    logoThumbnailUrl: config.logoThumbnailUrl || '',
    artworkFileUrl: row.artwork_file_url || '',
    artworkFileName: config.artworkFileName || '',
    artworkThumbnailUrl: config.artworkThumbnailUrl || '',
    logoPlacement: config.logoPlacement || 'FRONT',
    hideEpackMark: config.hideEpackMark === true,
    removeEpackLogo: config.hideEpackMark === true,
    logoRemovalFee: config.hideEpackMark === true ? WHITE_LABEL_FEE : 0,
    neededBy: row.required_delivery_date || '',
    notes: row.notes || '',
    status,
    acceptedBidId: quotes.find(quote => quote.isSelected)?.id || '',
    bids: quotes,
    createdAt: row.created_at,
    specs
  };
}

function createDesign(db, userId, input = {}) {
  const variantId = Number(input.variantId);
  if (!Number.isSafeInteger(variantId) || variantId <= 0) throw httpError('variantId không hợp lệ.');
  const variant = db.prepare(`
    SELECT id FROM product_variants WHERE id = ? AND is_active = 1
  `).get(variantId);
  if (!variant) throw httpError('Không tìm thấy biến thể đang hoạt động.', 404);
  const designName = String(input.name || input.designName || '').trim().slice(0, 120);
  if (!designName) throw httpError('Vui lòng nhập tên thiết kế.');
  const config = input.config && typeof input.config === 'object' && !Array.isArray(input.config)
    ? input.config
    : {};
  if (config.logoPlacement && !['TOP_LID', 'FRONT'].includes(config.logoPlacement)) {
    throw httpError('logoPlacement không hợp lệ.');
  }
  const artworkFileUrl = validateStoredAssetUrl(input.artworkFileUrl || config.artworkFileUrl, 'artworkFileUrl');
  const previewImageUrl = String(input.previewImageUrl || config.artworkThumbnailUrl || '').trim();
  const result = db.prepare(`
    INSERT INTO saved_designs
      (user_id, variant_id, design_name, config_json, artwork_file_url, preview_image_url, status)
    VALUES (?, ?, ?, ?, ?, ?, 'draft')
  `).run(userId, variantId, designName, JSON.stringify({
    ...config,
    logoPlacement: config.logoPlacement || input.logoPlacement || 'FRONT',
    hideEpackMark: input.hideEpackMark === true || config.hideEpackMark === true
  }), artworkFileUrl || null, previewImageUrl || null);
  return getDesign(db, userId, Number(result.lastInsertRowid));
}

function getDesign(db, userId, identifier) {
  const row = db.prepare(`
    SELECT d.*, v.name AS variant_name, c.slug AS category_slug
    FROM saved_designs d
    JOIN product_variants v ON v.id = d.variant_id
    JOIN categories c ON c.id = v.category_id
    WHERE d.user_id = ? AND (d.id = ? OR CAST(d.id AS TEXT) = ?)
  `).get(userId, Number(identifier), String(identifier));
  if (!row) return null;
  const config = parseJson(row.config_json, {});
  return {
    id: String(row.id),
    dbId: row.id,
    userId: String(row.user_id),
    variantId: row.variant_id,
    productId: String(row.variant_id),
    categorySlug: row.category_slug,
    productName: row.variant_name,
    name: row.design_name,
    config,
    logoPlacement: config.logoPlacement || 'FRONT',
    hideEpackMark: config.hideEpackMark === true,
    artworkFileUrl: row.artwork_file_url || '',
    previewImageUrl: row.preview_image_url || '',
    status: row.status,
    preflightStatus: row.preflight_status,
    createdAt: row.created_at
  };
}

function listDesigns(db, userId) {
  return db.prepare('SELECT id FROM saved_designs WHERE user_id = ? ORDER BY updated_at DESC, id DESC')
    .all(userId).map(row => getDesign(db, userId, row.id));
}

function createRfq(db, userId, input = {}) {
  const variantId = Number(input.variantId);
  const quantity = Number(input.quantity);
  if (!Number.isSafeInteger(variantId) || variantId <= 0) throw httpError('variantId không hợp lệ.');
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 1000000) {
    throw httpError('quantity phải là số nguyên từ 1 đến 1.000.000.');
  }
  const variant = db.prepare(`
    SELECT v.id, v.name, v.min_order_qty, v.material, c.id AS category_id, c.name AS category_name
    FROM product_variants v JOIN categories c ON c.id = v.category_id
    WHERE v.id = ? AND v.is_active = 1 AND c.is_active = 1
  `).get(variantId);
  if (!variant) throw httpError('Không tìm thấy biến thể đang hoạt động.', 404);
  if (quantity < variant.min_order_qty) throw httpError(`Số lượng đặt tối thiểu là ${variant.min_order_qty}.`);

  const savedDesignId = input.savedDesignId ? Number(input.savedDesignId) : null;
  let design = null;
  if (savedDesignId) {
    design = db.prepare('SELECT * FROM saved_designs WHERE id = ? AND user_id = ?').get(savedDesignId, userId);
    if (!design || design.variant_id !== variantId) throw httpError('Thiết kế không tồn tại hoặc không thuộc tài khoản của bạn.', 403);
  }
  const dimensions = input.dimensions;
  if (!dimensions || typeof dimensions !== 'object' || Array.isArray(dimensions)) throw httpError('Thông số dimensions không hợp lệ.');
  const dimensionValues = Object.values(dimensions).filter(value => value !== undefined && value !== null && value !== '');
  if (dimensionValues.length < 1 || dimensionValues.length > 3
    || dimensionValues.some(value => !Number.isFinite(Number(value)) || Number(value) <= 0 || Number(value) > 5000)) {
    throw httpError('Kích thước cần từ 1 đến 3 số dương hợp lệ.');
  }
  const config = design ? parseJson(design.config_json, {}) : {};
  const hideEpackMark = input.hideEpackMark === true || input.removeEpackLogo === true || config.hideEpackMark === true;
  const savedSpecs = {
    productName: variant.name,
    productCategory: variant.category_name,
    categoryId: variant.category_id,
    dimensions,
    material: String(input.material || variant.material || '').trim(),
    finish: String(input.finish || '').trim(),
    hideEpackMark,
    logoPlacement: input.logoPlacement || config.logoPlacement || 'FRONT',
    logoUrl: String(input.logoUrl || config.logoUrl || ''),
    logoFileName: String(input.logoFileName || config.logoFileName || ''),
    logoThumbnailUrl: String(input.logoThumbnailUrl || config.logoThumbnailUrl || ''),
    artworkFileName: String(input.artworkFileName || config.artworkFileName || ''),
    artworkThumbnailUrl: String(input.artworkThumbnailUrl || config.artworkThumbnailUrl || ''),
    deliveryRegion: String(input.deliveryRegion || '').trim()
  };
  if (!['TOP_LID', 'FRONT'].includes(savedSpecs.logoPlacement)) throw httpError('logoPlacement không hợp lệ.');
  const requiredDeliveryDate = String(input.neededBy || input.requiredDeliveryDate || '').trim();
  if (requiredDeliveryDate && !/^\d{4}-\d{2}-\d{2}$/.test(requiredDeliveryDate)) {
    throw httpError('requiredDeliveryDate phải theo định dạng YYYY-MM-DD.');
  }
  const targetUnitPrice = input.targetUnitPrice === undefined || input.targetUnitPrice === ''
    ? null
    : Number(input.targetUnitPrice);
  if (targetUnitPrice !== null && (!Number.isFinite(targetUnitPrice) || targetUnitPrice < 0)) {
    throw httpError('targetUnitPrice không hợp lệ.');
  }
  const artworkFileUrl = validateStoredAssetUrl(input.artworkFileUrl || design?.artwork_file_url, 'artworkFileUrl');
  const rfqCode = `RFQ-${new Date().toISOString().slice(0, 7).replace('-', '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const result = db.prepare(`
    INSERT INTO rfq_requests
      (rfq_code, user_id, variant_id, saved_design_id, quantity, target_unit_price,
       specs_json, required_delivery_date, notes, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')
  `).run(
    rfqCode, userId, variantId, savedDesignId, quantity, targetUnitPrice,
    JSON.stringify(savedSpecs), requiredDeliveryDate || null,
    String(input.notes || '').trim().slice(0, 2000) || null
  );
  if (savedDesignId) {
    db.prepare("UPDATE saved_designs SET status = 'submitted', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
      .run(savedDesignId);
  }
  return mapRfq(db, getRfqRow(db, Number(result.lastInsertRowid)), { includeQuotes: true });
}

function listRfqs(db, user) {
  const rows = user.role === 'Customer'
    ? db.prepare(`
      SELECT r.*, v.name AS variant_name, v.min_order_qty, v.material AS variant_material,
        c.id AS category_id, c.name AS category_name, c.slug AS category_slug, u.full_name AS buyer_name,
        d.config_json AS design_config
      FROM rfq_requests r
      LEFT JOIN product_variants v ON v.id = r.variant_id
      LEFT JOIN categories c ON c.id = v.category_id
      JOIN users u ON u.id = r.user_id
      LEFT JOIN saved_designs d ON d.id = r.saved_design_id
      WHERE r.user_id = ? ORDER BY r.created_at DESC, r.id DESC
    `).all(user.id)
    : db.prepare(`
      SELECT r.*, v.name AS variant_name, v.min_order_qty, v.material AS variant_material,
        c.id AS category_id, c.name AS category_name, c.slug AS category_slug, u.full_name AS buyer_name,
        d.config_json AS design_config
      FROM rfq_requests r
      JOIN product_variants v ON v.id = r.variant_id
      JOIN categories c ON c.id = v.category_id
      JOIN users u ON u.id = r.user_id
      LEFT JOIN saved_designs d ON d.id = r.saved_design_id
      WHERE r.status IN ('open', 'quoted')
      ORDER BY r.created_at ASC, r.id ASC
    `).all();

  return rows.flatMap(row => {
    const rfq = mapRfq(db, row, { includeQuotes: user.role === 'Customer' });
    if (user.role === 'Supplier') {
      const matches = getMatchingWorkshops(db, {
        dbId: row.id,
        categoryId: row.category_id,
        categoryName: row.category_name,
        minimumOrderQuantity: row.min_order_qty,
        quantity: row.quantity,
        specs: rfq.specs
      });
      const match = matches.find(workshop => workshop.userId === user.id);
      if (!match) return [];
      return [{ ...rfq, matchScore: match.matchScore, isRecommended: match.isRecommended }];
    }
    return [rfq];
  });
}

function createQuote(db, user, identifier, input = {}) {
  const workshop = db.prepare('SELECT * FROM print_workshops WHERE user_id = ?').get(user.id);
  if (!workshop) throw httpError('Chưa tìm thấy hồ sơ xưởng của tài khoản.', 409);
  const row = getRfqRow(db, identifier);
  if (!row) throw httpError('Không tìm thấy yêu cầu báo giá.', 404);
  if (!['open', 'quoted'].includes(row.status)) throw httpError('Yêu cầu báo giá đã đóng.', 409);
  if (db.prepare('SELECT 1 FROM rfq_quotes WHERE rfq_id = ? AND workshop_id = ?').get(row.id, workshop.id)) {
    throw httpError('Xưởng đã gửi báo giá cho yêu cầu này.', 409);
  }
  const rfq = mapRfq(db, row);
  const matching = getMatchingWorkshops(db, {
    dbId: row.id,
    categoryId: row.category_id,
    categoryName: row.category_name,
    minimumOrderQuantity: row.min_order_qty,
    quantity: row.quantity,
    specs: rfq.specs
  });
  if (!matching.some(candidate => candidate.id === workshop.id)) {
    throw httpError('Yêu cầu này không phù hợp với danh mục, MOQ hoặc công suất xưởng.', 403);
  }
  const unitPrice = Number(input.unitPrice);
  const leadTimeDays = Number(input.leadTimeDays);
  if (!Number.isSafeInteger(unitPrice) || unitPrice <= 0 || unitPrice > 1000000000) {
    throw httpError('unitPrice phải là số nguyên dương hợp lệ.');
  }
  if (!Number.isSafeInteger(leadTimeDays) || leadTimeDays <= 0 || leadTimeDays > 365) {
    throw httpError('leadTimeDays phải là số nguyên từ 1 đến 365.');
  }
  const whiteLabelFee = rfq.hideEpackMark ? WHITE_LABEL_FEE : 0;
  const totalPrice = unitPrice * row.quantity + whiteLabelFee;
  const insertQuote = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO rfq_quotes (rfq_id, workshop_id, unit_price, total_price, lead_time_days, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(row.id, workshop.id, unitPrice, totalPrice, leadTimeDays, String(input.notes || '').trim().slice(0, 2000) || null);
    db.prepare("UPDATE rfq_requests SET status = 'quoted', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
      .run(row.id);
    return result.lastInsertRowid;
  });
  insertQuote();
  return mapRfq(db, getRfqRow(db, row.id), { includeQuotes: true }).bids
    .find(quote => quote.workshopId === String(workshop.id));
}

module.exports = {
  createDesign,
  getDesign,
  listDesigns,
  createRfq,
  listRfqs,
  createQuote,
  getRfqRow,
  mapRfq,
  httpError
};
