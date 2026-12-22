(function () {
  const campaigns = Array.isArray(window.VOUCHER_CAMPAIGNS) ? window.VOUCHER_CAMPAIGNS : [];
  const campaignsByCode = new Map(campaigns.map(campaign => [campaign.code.toUpperCase(), campaign]));

  window.MOCK_PROMOTIONS = campaigns.map(campaign => ({
    id: `promo_${campaign.id}`,
    badge: campaign.title,
    code: campaign.code,
    description: campaign.description,
    remaining: Number(campaign.remainingQuantity) || 0,
    status: campaign.isActive === true ? 'active' : 'inactive'
  }));

  function fetchMockPromotions() {
    const now = Date.now();
    return window.MOCK_PROMOTIONS.map(promotion => {
      const campaign = campaignsByCode.get(promotion.code.toUpperCase());
      const remaining = window.EPackMockDb
        ? window.EPackMockDb.getVoucherRemaining(promotion.code, promotion.remaining)
        : promotion.remaining;
      const startTime = Date.parse(campaign.startsAt);
      const validDays = Number(campaign.validDays);
      const isWithinValidity = Number.isFinite(startTime)
        && Number.isFinite(validDays)
        && validDays > 0
        && now >= startTime
        && now < startTime + validDays * 24 * 60 * 60 * 1000;

      return {
        ...promotion,
        remaining: Math.max(0, Number(remaining) || 0),
        status: promotion.status === 'active' && campaign.isActive === true && remaining > 0 && isWithinValidity
          ? 'active'
          : 'inactive'
      };
    });
  }

  window.fetchMockPromotions = fetchMockPromotions;
})();
