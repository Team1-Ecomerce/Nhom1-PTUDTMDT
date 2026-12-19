(function () {
  const RECOMMENDATION_LABEL = '⭐ Xưởng đề xuất phù hợp nhất';
  const CATEGORY_IDS = { '1': 'box', '2': 'bag', '3': 'tube', '4': 'label' };
  const CATEGORY_NAMES = {
    'hop giay': 'box',
    'tui giay': 'bag',
    'tube giay': 'tube',
    'ong giay': 'tube',
    'nhan in': 'label'
  };

  function normalizeText(value) {
    return String(value || '').trim().toLocaleLowerCase('vi')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd');
  }

  function normalizeCategory(value) {
    const category = String(value ?? '').trim();
    if (!category) return '';
    if (CATEGORY_IDS[category]) return CATEGORY_IDS[category];
    const normalized = normalizeText(category);
    if (CATEGORY_NAMES[normalized]) return CATEGORY_NAMES[normalized];
    if (/^hop(?:\s|$)/.test(normalized)) return 'box';
    if (/^tui(?:\s|$)/.test(normalized)) return 'bag';
    if (/^ong(?:\s|$)/.test(normalized)) return 'tube';
    if (/^nhan(?:\s|$)/.test(normalized)) return 'label';
    if (/\bbox\b/.test(normalized)) return 'box';
    if (/\bbag\b/.test(normalized)) return 'bag';
    if (/\btube\b/.test(normalized)) return 'tube';
    if (/\blabel\b|\bdecal\b/.test(normalized)) return 'label';
    return normalized;
  }

  function asList(value) {
    if (Array.isArray(value)) return value;
    if (typeof value !== 'string' || !value.trim()) return [];
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return value.split(/[,;|]/).map(item => item.trim()).filter(Boolean);
    }
    return [];
  }

  function requiredCategories(rfqSpecs) {
    const list = asList(rfqSpecs.requiredCategories || rfqSpecs.supportedCategories);
    const values = list.length ? list : [
      rfqSpecs.categoryId,
      rfqSpecs.category,
      rfqSpecs.categoryName,
      rfqSpecs.productCategory
    ];
    return [...new Set(values.map(normalizeCategory).filter(Boolean))];
  }

  function workshopCategories(workshop) {
    const categories = asList(
      workshop.supportedCategories ??
      workshop.supported_categories_json ??
      workshop.businessInfo?.strengths
    );
    return new Set(categories.map(normalizeCategory).filter(Boolean));
  }

  function sameRegion(rfqSpecs, workshop) {
    const destination = normalizeText(
      rfqSpecs.deliveryRegion || rfqSpecs.deliveryProvince || rfqSpecs.deliveryArea
      || rfqSpecs.deliveryLocation || rfqSpecs.region || rfqSpecs.provinceCity
    );
    const regions = asList(
      workshop.serviceAreas || workshop.coverageAreas || workshop.region || workshop.provinceCity
    )
      .map(normalizeText)
      .filter(Boolean);
    return Boolean(destination && regions.includes(destination));
  }

  function findMatchingWorkshops(rfqSpecs, workshops) {
    if (!rfqSpecs || !Array.isArray(workshops)) return [];
    const categories = requiredCategories(rfqSpecs);
    const quantity = Number(rfqSpecs.quantity);
    const minimumOrderQuantity = Math.max(0, Number(
      rfqSpecs.minOrderQuantity ?? rfqSpecs.minOrderQty ?? rfqSpecs.moq ?? 0
    ));
    if (!categories.length || !Number.isFinite(quantity) || quantity <= 0 || quantity < minimumOrderQuantity) {
      return [];
    }

    return workshops.flatMap((workshop, sourceIndex) => {
      if (!workshop || typeof workshop !== 'object') return [];
      const supported = workshopCategories(workshop);
      if (!categories.every(category => supported.has(category))) return [];

      const monthlyCapacity = Number(workshop.monthlyCapacity ?? workshop.monthly_capacity);
      const monthlyUsed = Number(
        workshop.monthlyUsed ?? workshop.currentMonthlyLoad ?? workshop.committedThisMonth ?? 0
      );
      const workshopMinimum = Number(workshop.minimumOrderQuantity ?? workshop.moq ?? 0);
      if (!Number.isFinite(monthlyCapacity) || monthlyCapacity <= 0
        || !Number.isFinite(monthlyUsed) || monthlyUsed < 0
        || !Number.isFinite(workshopMinimum) || quantity < workshopMinimum
        || monthlyCapacity - monthlyUsed < quantity) {
        return [];
      }

      const verified = workshop.isVerified === true;
      const local = sameRegion(rfqSpecs, workshop);
      const matchScore = (verified ? 2 : 0) + (local ? 1 : 0);
      return [{
        ...workshop,
        matchScore,
        isRecommended: false,
        recommendationLabel: '',
        remainingMonthlyCapacity: monthlyCapacity - monthlyUsed,
        _sourceIndex: sourceIndex
      }];
    })
      .sort((left, right) => right.matchScore - left.matchScore || left._sourceIndex - right._sourceIndex)
      .map((workshop, index) => {
        const { _sourceIndex, ...result } = workshop;
        if (index === 0) {
          result.isRecommended = true;
          result.recommendationLabel = RECOMMENDATION_LABEL;
        }
        return result;
      });
  }

  window.EPackMatchingRules = { findMatchingWorkshops, RECOMMENDATION_LABEL };
})();
