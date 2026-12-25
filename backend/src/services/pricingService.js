const MATERIAL_RATES = {
  kraft: 0.95,
  ivory: 1.12,
  couche: 1.08,
  'carton sóng': 1.18,
  'decal nhựa': 1.25
};
const WHITE_LABEL_FEE = 200000;

function parseJson(value, fallback) {
  try {
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function finitePositive(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    throw Object.assign(new Error(`${label} phải là số lớn hơn 0.`), { status: 400 });
  }
  return number;
}

function getCatalog(db) {
  const categories = db.prepare(`
    SELECT id, parent_id, name, slug, description, image_url, sort_order, is_active, created_at
    FROM categories WHERE is_active = 1 ORDER BY sort_order, id
  `).all().map(row => ({
    id: row.id,
    parentId: row.parent_id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    imageUrl: row.image_url,
    sortOrder: row.sort_order,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at
  }));
  const variants = db.prepare(`
    SELECT v.*, c.slug AS category_slug, c.name AS category_name
    FROM product_variants v JOIN categories c ON c.id = v.category_id
    WHERE v.is_active = 1 AND c.is_active = 1 ORDER BY v.id
  `).all().map(row => ({
    id: row.id,
    categoryId: row.category_id,
    categorySlug: row.category_slug,
    categoryName: row.category_name,
    sku: row.sku,
    name: row.name,
    material: row.material,
    dimensions: parseJson(row.dimensions_json, {}),
    printSpec: row.print_spec,
    minOrderQty: row.min_order_qty,
    basePrice: row.base_price,
    leadTimeDays: row.lead_time_days,
    isActive: Boolean(row.is_active),
    images: db.prepare(`
      SELECT image_url, alt_text, is_primary, sort_order
      FROM variant_images WHERE variant_id = ? ORDER BY sort_order, id
    `).all(row.id).map(image => ({
      imageUrl: image.image_url,
      altText: image.alt_text,
      isPrimary: Boolean(image.is_primary),
      sortOrder: image.sort_order
    })),
    pricingTiers: db.prepare(`
      SELECT min_qty, max_qty, unit_price FROM pricing_tiers
      WHERE variant_id = ? ORDER BY min_qty
    `).all(row.id).map(tier => ({
      minQty: tier.min_qty,
      maxQty: tier.max_qty,
      unitPrice: Number(tier.unit_price)
    }))
  }));
  return { categories, variants };
}

function dimensionValues(dimensions) {
  const values = Array.isArray(dimensions)
    ? dimensions
    : dimensions && typeof dimensions === 'object'
      ? Object.values(dimensions).filter(value => typeof value === 'number' || /^\d+(?:\.\d+)?$/.test(String(value)))
      : [];
  if (values.length < 1 || values.length > 3) {
    throw Object.assign(new Error('dimensions cần từ 1 đến 3 kích thước hợp lệ.'), { status: 400 });
  }
  return values.map((value, index) => finitePositive(value, `Kích thước ${index + 1}`));
}

function normalizeMaterial(value) {
  const material = String(value || '').trim().toLocaleLowerCase('vi');
  const match = Object.keys(MATERIAL_RATES).find(key => material.includes(key));
  return match ? { key: match, rate: MATERIAL_RATES[match] } : { key: material, rate: 1 };
}

function calculatePrice(db, input = {}) {
  const variantId = Number(input.variantId);
  const quantity = Number(input.quantity);
  if (!Number.isSafeInteger(variantId) || variantId <= 0) {
    throw Object.assign(new Error('variantId không hợp lệ.'), { status: 400 });
  }
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 1000000) {
    throw Object.assign(new Error('quantity phải là số nguyên từ 1 đến 1.000.000.'), { status: 400 });
  }
  const variant = db.prepare(`
    SELECT v.id, v.dimensions_json, v.min_order_qty, v.base_price, v.material
    FROM product_variants v JOIN categories c ON c.id = v.category_id
    WHERE v.id = ? AND v.is_active = 1 AND c.is_active = 1
  `).get(variantId);
  if (!variant) throw Object.assign(new Error('Không tìm thấy biến thể sản phẩm đang hoạt động.'), { status: 404 });
  if (quantity < variant.min_order_qty) {
    throw Object.assign(new Error(`Số lượng đặt tối thiểu là ${variant.min_order_qty}.`), { status: 400 });
  }
  const tier = db.prepare(`
    SELECT unit_price FROM pricing_tiers
    WHERE variant_id = ? AND min_qty <= ? AND (max_qty IS NULL OR max_qty >= ?)
    ORDER BY min_qty DESC LIMIT 1
  `).get(variantId, quantity, quantity);
  const configuredDimensions = dimensionValues(input.dimensions);
  const baseDimensions = dimensionValues(parseJson(variant.dimensions_json, {}));
  if (configuredDimensions.length !== baseDimensions.length) {
    throw Object.assign(new Error('Số chiều kích thước không khớp với biến thể.'), { status: 400 });
  }
  const baseVolume = baseDimensions.reduce((total, value) => total * value, 1);
  const configuredVolume = configuredDimensions.reduce((total, value) => total * value, 1);
  const sizeRate = Math.min(2.2, Math.max(0.55, Math.sqrt(configuredVolume / baseVolume)));
  const material = normalizeMaterial(input.material || variant.material);
  const finish = String(input.finish || '').trim();
  const finishRate = finish === 'Ép kim' ? 1.12 : finish === 'Phủ UV' ? 1.08 : 1;
  const tierPrice = tier ? Number(tier.unit_price) : Number(variant.base_price);
  const unitPrice = Math.round(tierPrice * sizeRate * material.rate * finishRate);
  const subtotal = unitPrice * quantity;
  const whiteLabelFee = input.hideEpackMark === true ? WHITE_LABEL_FEE : 0;
  return {
    variantId,
    quantity,
    unitPrice,
    subtotal,
    whiteLabelFee,
    total: subtotal + whiteLabelFee,
    materialRate: material.rate,
    sizeRate,
    finishRate
  };
}

module.exports = { getCatalog, calculatePrice, WHITE_LABEL_FEE };
