function parseJson(value, fallback = []) {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function normalizeCategory(value) {
  const normalized = String(value ?? '').trim().toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  if (/^(1|hop|hop giay|box)/.test(normalized)) return 'box';
  if (/^(2|tui|tui giay|bag)/.test(normalized)) return 'bag';
  if (/^(3|tube|ong giay)/.test(normalized)) return 'tube';
  if (/^(4|nhan|nhan in|label|decal)/.test(normalized)) return 'label';
  return normalized;
}

function getMatchingWorkshops(db, rfq, { excludeQuoted = true } = {}) {
  const categoryId = Number(rfq.categoryId);
  const categoryName = rfq.categoryName || '';
  const quantity = Number(rfq.quantity);
  const minimumOrderQuantity = Number(rfq.minimumOrderQuantity) || 0;
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity < minimumOrderQuantity) return [];

  const workshops = db.prepare(`
    SELECT w.*, u.full_name AS contact_name
    FROM print_workshops w
    JOIN users u ON u.id = w.user_id
    WHERE u.status = 'active'
    ORDER BY w.id
  `).all();
  return workshops.flatMap(workshop => {
    const supported = parseJson(workshop.supported_categories_json, [])
      .map(normalizeCategory);
    if (!supported.includes(normalizeCategory(categoryId))
      && !supported.includes(normalizeCategory(categoryName))) return [];

    if (excludeQuoted && db.prepare(
      'SELECT 1 FROM rfq_quotes WHERE rfq_id = ? AND workshop_id = ?'
    ).get(rfq.dbId, workshop.id)) return [];

    const monthlyUsed = Number(db.prepare(`
      SELECT COALESCE(SUM(oi.quantity), 0) AS quantity
      FROM orders o JOIN order_items oi ON oi.order_id = o.id
      WHERE o.workshop_id = ?
        AND o.created_at >= strftime('%Y-%m-01 00:00:00', 'now')
        AND o.status IN ('confirmed', 'in_production', 'shipping')
    `).get(workshop.id).quantity);
    const capacity = Number(workshop.monthly_capacity);
    const workshopMinimum = Number(workshop.minimum_order_qty || minimumOrderQuantity);
    if (!Number.isFinite(capacity) || capacity <= 0 || quantity < workshopMinimum
      || capacity - monthlyUsed < quantity) return [];

    const specs = rfq.specs || {};
    const destination = String(specs.deliveryRegion || specs.deliveryProvince || specs.deliveryArea || '')
      .trim().toLocaleLowerCase('vi');
    const region = String(workshop.region || '').trim().toLocaleLowerCase('vi');
    const local = Boolean(destination && region && destination === region);
    const verified = workshop.is_verified === 1;
    const matchScore = (verified ? 2 : 0) + (local ? 1 : 0);
    return [{
      id: workshop.id,
      userId: workshop.user_id,
      name: workshop.workshop_name,
      supportedCategories: parseJson(workshop.supported_categories_json, []),
      monthlyCapacity: capacity,
      monthlyUsed,
      remainingMonthlyCapacity: capacity - monthlyUsed,
      minimumOrderQuantity: workshopMinimum,
      isVerified: verified,
      region: workshop.region || '',
      machines: workshop.machine_specs || '',
      shortDescription: workshop.short_description || '',
      portfolioFileUrl: workshop.portfolio_file_url || '',
      portfolioUpdatedAt: workshop.portfolio_updated_at || '',
      matchScore,
      isRecommended: false,
      recommendationLabel: ''
    }];
  }).sort((left, right) => right.matchScore - left.matchScore || left.id - right.id)
    .map((workshop, index) => index === 0
      ? { ...workshop, isRecommended: true, recommendationLabel: '⭐ Xưởng đề xuất phù hợp nhất' }
      : workshop);
}

module.exports = { getMatchingWorkshops, normalizeCategory, parseJson };
