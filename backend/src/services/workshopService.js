const crypto = require('node:crypto');
const { httpError } = require('./rfqService');

function getWorkshop(db, user) {
  if (!['Supplier', 'Admin'].includes(user.role)) throw httpError('Không có quyền truy cập hồ sơ xưởng.', 403);
  const workshop = user.role === 'Admin'
    ? db.prepare('SELECT * FROM print_workshops WHERE id = ?').get(Number(user.workshopId))
    : db.prepare('SELECT * FROM print_workshops WHERE user_id = ?').get(user.id);
  if (!workshop) throw httpError('Không tìm thấy hồ sơ xưởng.', 404);
  return workshop;
}

function paymentInfoFromRow(workshop) {
  return {
    bankName: workshop.bank_name || '',
    accountHolder: workshop.bank_account_holder || '',
    accountNumber: workshop.bank_account_number || '',
    branch: workshop.bank_branch || ''
  };
}

function updatePaymentInfo(db, user, input = {}) {
  const workshop = getWorkshop(db, user);
  if (user.role !== 'Supplier') throw httpError('Chỉ nhà cung cấp mới có thể cập nhật thông tin thanh toán.', 403);
  const bankName = String(input.bankName || '').trim();
  const accountHolder = String(input.accountHolder || '').trim().toUpperCase();
  const accountNumber = String(input.accountNumber || '').replace(/[\s-]/g, '');
  const branch = String(input.branch || '').trim();
  if (bankName.length > 120 || accountHolder.length > 120 || branch.length > 120) {
    throw httpError('Thông tin ngân hàng vượt quá độ dài cho phép.');
  }
  if (accountNumber && !/^\d{6,32}$/.test(accountNumber)) {
    throw httpError('Số tài khoản cần có từ 6 đến 32 chữ số.');
  }
  const hasAnyField = bankName || accountHolder || accountNumber || branch;
  if (hasAnyField && (!bankName || !accountHolder || !accountNumber)) {
    throw httpError('Vui lòng nhập đủ tên ngân hàng, chủ tài khoản và số tài khoản.');
  }
  db.prepare(`
    UPDATE print_workshops
    SET bank_name = ?, bank_account_holder = ?, bank_account_number = ?, bank_branch = ?
    WHERE id = ?
  `).run(bankName, accountHolder, accountNumber, branch, workshop.id);
  return { workshopId: String(workshop.id), ...paymentInfoFromRow({
    bank_name: bankName,
    bank_account_holder: accountHolder,
    bank_account_number: accountNumber,
    bank_branch: branch
  }) };
}

function mapSupplierProduct(row) {
  return {
    id: row.id,
    supplierId: String(row.workshop_id),
    workshopId: String(row.workshop_id),
    productCode: row.product_code,
    categoryId: row.category_id,
    categorySlug: row.category_slug,
    categoryName: row.category_name,
    name: row.name,
    material: row.material || '',
    dimensions: JSON.parse(row.dimensions_json || '[]'),
    minOrderQty: row.min_order_qty,
    description: row.description || '',
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function selectSupplierProducts(db, workshopId, includeInactive) {
  return db.prepare(`
    SELECT p.*, c.slug AS category_slug, c.name AS category_name
    FROM workshop_products p
    JOIN categories c ON c.id = p.category_id
    WHERE p.workshop_id = ? ${includeInactive ? '' : 'AND p.is_active = 1'}
    ORDER BY p.id DESC
  `).all(workshopId).map(mapSupplierProduct);
}

function listSupplierProducts(db, user) {
  const workshop = getWorkshop(db, user);
  if (user.role !== 'Supplier') throw httpError('Chỉ nhà cung cấp mới có thể quản lý sản phẩm.', 403);
  return {
    workshopId: String(workshop.id),
    categories: db.prepare('SELECT id, slug, name FROM categories WHERE is_active = 1 ORDER BY sort_order, id').all(),
    products: selectSupplierProducts(db, workshop.id, true)
  };
}

function normalizeSupplierProduct(db, input = {}) {
  const name = String(input.name || '').trim();
  const categorySlug = String(input.categorySlug || '').trim();
  const material = String(input.material || '').trim();
  const description = String(input.description || '').trim();
  const category = db.prepare('SELECT id FROM categories WHERE slug = ? AND is_active = 1').get(categorySlug);
  const dimensions = Array.isArray(input.dimensions) ? input.dimensions.map(Number) : [];
  const minOrderQty = Number(input.minOrderQty);
  if (!name || name.length > 160) throw httpError('Tên sản phẩm là bắt buộc và tối đa 160 ký tự.');
  if (!category) throw httpError('Danh mục sản phẩm không hợp lệ.');
  if (material.length > 100) throw httpError('Chất liệu không được vượt quá 100 ký tự.');
  if (dimensions.length < 1 || dimensions.length > 3
    || dimensions.some(value => !Number.isFinite(value) || value <= 0 || value > 100000)) {
    throw httpError('Kích thước cần có từ 1 đến 3 số dương hợp lệ.');
  }
  if (!Number.isSafeInteger(minOrderQty) || minOrderQty <= 0 || minOrderQty > 1000000000) {
    throw httpError('Số lượng đặt tối thiểu phải là số nguyên dương hợp lệ.');
  }
  if (description.length > 1000) throw httpError('Mô tả sản phẩm không được vượt quá 1000 ký tự.');
  if (input.isActive !== undefined && typeof input.isActive !== 'boolean') {
    throw httpError('Trạng thái sản phẩm không hợp lệ.');
  }
  return {
    categoryId: category.id,
    name,
    material,
    dimensionsJson: JSON.stringify(dimensions),
    minOrderQty,
    description,
    isActive: input.isActive === false ? 0 : 1
  };
}

function createSupplierProduct(db, user, input = {}) {
  const workshop = getWorkshop(db, user);
  if (user.role !== 'Supplier') throw httpError('Chỉ nhà cung cấp mới có thể tạo sản phẩm.', 403);
  const product = normalizeSupplierProduct(db, input);
  const productCode = `SUP-${workshop.id}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const result = db.prepare(`
    INSERT INTO workshop_products
      (workshop_id, product_code, category_id, name, material, dimensions_json,
       min_order_qty, description, is_active)
    VALUES (@workshopId, @productCode, @categoryId, @name, @material, @dimensionsJson,
      @minOrderQty, @description, @isActive)
  `).run({ ...product, workshopId: workshop.id, productCode });
  return selectSupplierProducts(db, workshop.id, true)
    .find(item => item.id === Number(result.lastInsertRowid));
}

function updateSupplierProduct(db, user, productId, input = {}) {
  const workshop = getWorkshop(db, user);
  if (user.role !== 'Supplier') throw httpError('Chỉ nhà cung cấp mới có thể cập nhật sản phẩm.', 403);
  const id = Number(productId);
  if (!Number.isSafeInteger(id) || id <= 0) throw httpError('ID sản phẩm không hợp lệ.');
  const existing = db.prepare('SELECT id FROM workshop_products WHERE id = ? AND workshop_id = ?')
    .get(id, workshop.id);
  if (!existing) throw httpError('Không tìm thấy sản phẩm thuộc xưởng của bạn.', 404);
  const product = normalizeSupplierProduct(db, input);
  db.prepare(`
    UPDATE workshop_products
    SET category_id = @categoryId, name = @name, material = @material,
      dimensions_json = @dimensionsJson, min_order_qty = @minOrderQty,
      description = @description, is_active = @isActive, updated_at = CURRENT_TIMESTAMP
    WHERE id = @productId AND workshop_id = @workshopId
  `).run({ ...product, productId: id, workshopId: workshop.id });
  return selectSupplierProducts(db, workshop.id, true).find(item => item.id === id);
}

function listPublicSupplierProducts(db, workshopId) {
  return selectSupplierProducts(db, Number(workshopId), false);
}

function getPublicPaymentInfo(db, workshopId) {
  const workshop = db.prepare('SELECT bank_name, bank_account_holder FROM print_workshops WHERE id = ?')
    .get(Number(workshopId));
  if (!workshop || !workshop.bank_name || !workshop.bank_account_holder) return null;
  return { bankName: workshop.bank_name, accountHolder: workshop.bank_account_holder };
}

function getAdminPaymentInfo(db, workshopId) {
  const workshop = getWorkshop(db, { role: 'Admin', workshopId });
  return { workshopId: String(workshop.id), ...paymentInfoFromRow(workshop) };
}

module.exports = {
  getWorkshop,
  paymentInfoFromRow,
  updatePaymentInfo,
  listSupplierProducts,
  createSupplierProduct,
  updateSupplierProduct,
  listPublicSupplierProducts,
  getPublicPaymentInfo,
  getAdminPaymentInfo
};
