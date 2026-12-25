const {
  deleteProductImageFiles
} = require('./uploadService');

function httpError(message, status) {
  return Object.assign(new Error(message), { status });
}

function parseJson(value, fallback) {
  try {
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function productFromRow(row, images) {
  return {
    id: row.id,
    categoryId: row.category_id,
    categorySlug: row.category_slug,
    categoryName: row.category_name,
    sku: row.sku,
    name: row.name,
    material: row.material || '',
    dimensions: parseJson(row.dimensions_json, []),
    printSpec: row.print_spec || '',
    minOrderQty: row.min_order_qty,
    basePrice: Number(row.base_price),
    leadTimeDays: row.lead_time_days,
    isActive: Boolean(row.is_active),
    images
  };
}

function getProductImages(db, productId) {
  return db.prepare(`
    SELECT id, image_url, alt_text, is_primary, sort_order
    FROM variant_images WHERE variant_id = ? ORDER BY sort_order, id
  `).all(productId).map(row => ({
    id: row.id,
    imageUrl: row.image_url,
    altText: row.alt_text || '',
    isPrimary: Boolean(row.is_primary),
    sortOrder: row.sort_order
  }));
}

function getAdminCatalog(db) {
  const categories = db.prepare(`
    SELECT id, name, slug
    FROM categories WHERE is_active = 1 ORDER BY sort_order, id
  `).all();
  const products = db.prepare(`
    SELECT v.*, c.slug AS category_slug, c.name AS category_name
    FROM product_variants v JOIN categories c ON c.id = v.category_id
    ORDER BY v.id
  `).all().map(row => productFromRow(row, getProductImages(db, row.id)));
  return { categories, products };
}

function normalizeImages(images) {
  if (images === undefined) return [];
  if (!Array.isArray(images) || images.length > 10) {
    throw httpError('Danh sách ảnh không hợp lệ (tối đa 10 ảnh).', 400);
  }

  const normalized = images.map((image, index) => {
    const imageUrl = String(image?.imageUrl || '').trim();
    const altText = String(image?.altText || '').trim();
    if (!imageUrl || imageUrl.length > 2048 || /^data:|^blob:/i.test(imageUrl)) {
      throw httpError('URL ảnh không hợp lệ; không chấp nhận Base64 hoặc blob URL.', 400);
    }
    const relativeImagePath = /^(?:\/(?:uploads\/products|images)\/|img\/)[\w./-]+$/i.test(imageUrl)
      && !imageUrl.split('/').includes('..');
    let remoteImageUrl = false;
    if (/^https?:\/\//i.test(imageUrl)) {
      try {
        const parsedUrl = new URL(imageUrl);
        remoteImageUrl = ['http:', 'https:'].includes(parsedUrl.protocol)
          && Boolean(parsedUrl.hostname)
          && !parsedUrl.username
          && !parsedUrl.password;
      } catch {
        remoteImageUrl = false;
      }
    }
    if (!relativeImagePath && !remoteImageUrl) {
      throw httpError('URL ảnh cần là HTTP(S) hoặc đường dẫn ảnh tương đối được hỗ trợ.', 400);
    }
    if (altText.length > 500) throw httpError('Mô tả ảnh không được vượt quá 500 ký tự.', 400);
    return {
      imageUrl,
      altText,
      isPrimary: image?.isPrimary === true,
      sortOrder: index
    };
  });

  if (normalized.filter(image => image.isPrimary).length > 1) {
    throw httpError('Chỉ được chọn một ảnh chính.', 400);
  }
  if (normalized.length && !normalized.some(image => image.isPrimary)) {
    normalized[0].isPrimary = true;
  }
  return normalized;
}

function normalizeProductInput(db, input = {}) {
  const categoryId = Number(input.categoryId);
  if (!Number.isSafeInteger(categoryId) || categoryId <= 0
      || !db.prepare('SELECT id FROM categories WHERE id = ? AND is_active = 1').get(categoryId)) {
    throw httpError('Danh mục không hợp lệ hoặc đã bị ẩn.', 400);
  }

  const sku = String(input.sku || '').trim();
  const name = String(input.name || '').trim();
  const material = String(input.material || '').trim();
  const printSpec = String(input.printSpec || '').trim();
  if (!sku || sku.length > 100) throw httpError('SKU là bắt buộc và tối đa 100 ký tự.', 400);
  if (!name || name.length > 200) throw httpError('Tên sản phẩm là bắt buộc và tối đa 200 ký tự.', 400);
  if (material.length > 100) throw httpError('Chất liệu không được vượt quá 100 ký tự.', 400);
  if (printSpec.length > 1000) throw httpError('Thông số in không được vượt quá 1000 ký tự.', 400);

  const dimensions = Array.isArray(input.dimensions)
    ? input.dimensions.map(Number)
    : [];
  if (dimensions.length < 1 || dimensions.length > 3
      || dimensions.some(value => !Number.isFinite(value) || value <= 0)) {
    throw httpError('Kích thước cần có từ 1 đến 3 số lớn hơn 0.', 400);
  }

  const minOrderQty = Number(input.minOrderQty);
  const basePrice = Number(input.basePrice);
  const leadTimeDays = Number(input.leadTimeDays);
  if (!Number.isSafeInteger(minOrderQty) || minOrderQty <= 0) {
    throw httpError('Số lượng đặt tối thiểu phải là số nguyên dương.', 400);
  }
  if (!Number.isFinite(basePrice) || basePrice < 0) {
    throw httpError('Giá cơ bản phải là số không âm.', 400);
  }
  if (!Number.isSafeInteger(leadTimeDays) || leadTimeDays <= 0) {
    throw httpError('Thời gian sản xuất phải là số nguyên dương.', 400);
  }
  if (input.isActive !== undefined && typeof input.isActive !== 'boolean') {
    throw httpError('Trạng thái sản phẩm không hợp lệ.', 400);
  }

  return {
    categoryId,
    sku,
    name,
    material: material || null,
    dimensionsJson: JSON.stringify(dimensions),
    printSpec: printSpec || null,
    minOrderQty,
    basePrice,
    leadTimeDays,
    isActive: input.isActive === false ? 0 : 1,
    images: normalizeImages(input.images)
  };
}

function insertProductImages(db, productId, images) {
  const insertImage = db.prepare(`
    INSERT INTO variant_images (variant_id, image_url, alt_text, is_primary, sort_order)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const image of images) {
    insertImage.run(productId, image.imageUrl, image.altText || null, Number(image.isPrimary), image.sortOrder);
  }
}

function selectAdminProduct(db, productId) {
  const row = db.prepare(`
    SELECT v.*, c.slug AS category_slug, c.name AS category_name
    FROM product_variants v JOIN categories c ON c.id = v.category_id
    WHERE v.id = ?
  `).get(productId);
  return row ? productFromRow(row, getProductImages(db, productId)) : null;
}

function createProduct(db, input) {
  const product = normalizeProductInput(db, input);
  const transaction = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO product_variants
        (category_id, sku, name, material, dimensions_json, print_spec, min_order_qty,
         base_price, lead_time_days, is_active)
      VALUES
        (@categoryId, @sku, @name, @material, @dimensionsJson, @printSpec, @minOrderQty,
         @basePrice, @leadTimeDays, @isActive)
    `).run(product);
    const productId = Number(result.lastInsertRowid);
    insertProductImages(db, productId, product.images);
    return selectAdminProduct(db, productId);
  });
  return transaction();
}

function updateProduct(db, productId, input) {
  const product = normalizeProductInput(db, input);
  const transaction = db.transaction(() => {
    const existing = db.prepare('SELECT id FROM product_variants WHERE id = ?').get(productId);
    if (!existing) throw httpError('Không tìm thấy sản phẩm.', 404);
    const oldImageUrls = getProductImages(db, productId).map(image => image.imageUrl);
    db.prepare(`
      UPDATE product_variants
      SET category_id = @categoryId, sku = @sku, name = @name, material = @material,
          dimensions_json = @dimensionsJson, print_spec = @printSpec,
          min_order_qty = @minOrderQty, base_price = @basePrice,
          lead_time_days = @leadTimeDays, is_active = @isActive
      WHERE id = @productId
    `).run({ ...product, productId });
    db.prepare('DELETE FROM variant_images WHERE variant_id = ?').run(productId);
    insertProductImages(db, productId, product.images);
    const retainedUrls = new Set(product.images.map(image => image.imageUrl));
    return {
      product: selectAdminProduct(db, productId),
      obsoleteImageUrls: [...new Set(oldImageUrls.filter(url => !retainedUrls.has(url)))]
    };
  });
  return transaction();
}

function deleteProduct(db, productId) {
  const transaction = db.transaction(() => {
    const existing = db.prepare('SELECT id FROM product_variants WHERE id = ?').get(productId);
    if (!existing) throw httpError('Không tìm thấy sản phẩm.', 404);
    const imageUrls = getProductImages(db, productId).map(image => image.imageUrl);
    db.prepare('DELETE FROM product_variants WHERE id = ?').run(productId);
    return imageUrls;
  });
  return transaction();
}

async function removeObsoleteImages(imageUrls, uploadDirectory) {
  await deleteProductImageFiles(imageUrls, uploadDirectory);
}

module.exports = {
  getAdminCatalog,
  createProduct,
  updateProduct,
  deleteProduct,
  removeObsoleteImages
};
