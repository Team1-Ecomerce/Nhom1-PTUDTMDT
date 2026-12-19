(function () {
  function getCampaigns() {
    return Array.isArray(window.VOUCHER_CAMPAIGNS) ? window.VOUCHER_CAMPAIGNS : [];
  }

  function findCampaign(code) {
    const normalizedCode = String(code || '').trim().toUpperCase();
    const campaign = getCampaigns().find(item => item.code.toUpperCase() === normalizedCode);
    if (campaign) return campaign;

    const legacyVoucher = window.EPackStore?.getVouchers()
      .find(item => item.code.toUpperCase() === normalizedCode);
    if (!legacyVoucher) return null;
    return {
      id: normalizedCode.toLowerCase(),
      code: legacyVoucher.code,
      title: legacyVoucher.title || legacyVoucher.code,
      description: legacyVoucher.description || `Ưu đãi ${legacyVoucher.code}`,
      discountType: legacyVoucher.type,
      discountValue: legacyVoucher.value,
      maxDiscount: null,
      minOrderValue: 0,
      minProductLines: 0,
      validDays: 365000,
      totalQuantity: Number.MAX_SAFE_INTEGER,
      remainingQuantity: Number.MAX_SAFE_INTEGER,
      maxPerUser: Number.MAX_SAFE_INTEGER,
      allowStackWithFactoryPromo: true,
      isActive: legacyVoucher.active === true,
      startsAt: '1970-01-01T00:00:00.000Z'
    };
  }

  function getRemainingQuantity(campaign) {
    return window.EPackMockDb
      ? window.EPackMockDb.getVoucherRemaining(campaign.code, campaign.remainingQuantity)
      : Number(campaign.remainingQuantity) || 0;
  }

  function isWithinValidity(campaign, now = Date.now()) {
    const startsAt = Date.parse(campaign.startsAt);
    const validDays = Number(campaign.validDays);
    return Number.isFinite(startsAt)
      && Number.isFinite(validDays)
      && validDays > 0
      && now >= startsAt
      && now < startsAt + validDays * 24 * 60 * 60 * 1000;
  }

  function getRandomActiveVouchers(limit = 3) {
    const maxItems = Math.min(3, Math.max(0, Math.floor(Number(limit) || 0)));
    const available = getCampaigns()
      .filter(campaign => campaign.isActive === true && isWithinValidity(campaign) && getRemainingQuantity(campaign) > 0)
      .map(campaign => ({ ...campaign, remainingQuantity: getRemainingQuantity(campaign) }));

    for (let index = available.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [available[index], available[swapIndex]] = [available[swapIndex], available[index]];
    }
    return available.slice(0, maxItems);
  }

  function invalid(message, total) {
    return { valid: false, discount: 0, total, message };
  }

  function validateAndApplyVoucher(code, orderContext = {}, userContext = {}) {
    const normalizedCode = String(code || '').trim().toUpperCase();
    const campaign = findCampaign(normalizedCode);
    const total = Math.max(0, Number(orderContext.total ?? orderContext.amount) || 0);
    if (!campaign) return invalid('Không tìm thấy mã voucher này.', total);
    if (campaign.isActive !== true) return invalid('Chương trình voucher hiện không hoạt động.', total);
    if (!isWithinValidity(campaign)) return invalid('Voucher đã hết hạn hoặc chưa đến thời gian áp dụng.', total);

    const remainingQuantity = getRemainingQuantity(campaign);
    if (remainingQuantity <= 0) return invalid('Voucher đã hết lượt phát hành.', total);

    const userId = String(userContext.userId || userContext.id || 'guest');
    const usageCount = window.EPackMockDb ? window.EPackMockDb.getVoucherUsage(campaign.code, userId) : 0;
    if (usageCount >= Number(campaign.maxPerUser)) return invalid('Bạn đã sử dụng hết số lượt của voucher này.', total);

    const appliedCodes = [
      ...(Array.isArray(orderContext.appliedVoucherCodes) ? orderContext.appliedVoucherCodes : []),
      orderContext.appliedVoucherCode,
      orderContext.voucherCode
    ].filter(Boolean).map(value => String(value).trim().toUpperCase());
    if (appliedCodes.some(value => value !== normalizedCode)) {
      return invalid('Mỗi đơn hàng chỉ được áp dụng một mã voucher E-PACK.', total);
    }
    if ((orderContext.factoryPromoApplied || orderContext.factoryPromoCode)
      && campaign.allowStackWithFactoryPromo !== true) {
      return invalid('Voucher này không áp dụng đồng thời với ưu đãi riêng của xưởng.', total);
    }

    const orderValue = Math.max(0, Number(orderContext.orderValue ?? total) || 0);
    if (orderValue < Number(campaign.minOrderValue || 0)) {
      return invalid(`Đơn hàng cần đạt tối thiểu ${Number(campaign.minOrderValue).toLocaleString('vi-VN')}đ.`, total);
    }
    if (Number(orderContext.productLines || 0) < Number(campaign.minProductLines || 0)) {
      return invalid(`Voucher yêu cầu tối thiểu ${campaign.minProductLines} dòng sản phẩm bao bì.`, total);
    }
    if (campaign.newCustomerOnly && userContext.isNewCustomer !== true) {
      return invalid('Voucher chỉ dành cho khách hàng mới.', total);
    }
    if (campaign.reorderOnly && userContext.isReorder !== true && userContext.hasPreviousOrders !== true) {
      return invalid('Voucher chỉ áp dụng khi bạn đặt lại đơn hàng cũ.', total);
    }
    if (campaign.referralSuccess && userContext.referralSuccess !== true
      && Number(userContext.successfulReferrals || 0) < 1) {
      return invalid('Voucher yêu cầu bạn có ít nhất một lượt giới thiệu thành công.', total);
    }

    let discount = campaign.discountType === 'percent'
      ? Math.round(total * Number(campaign.discountValue) / 100)
      : Math.min(total, Number(campaign.discountValue) || 0);
    if (Number.isFinite(Number(campaign.maxDiscount)) && campaign.maxDiscount !== null) {
      discount = Math.min(discount, Number(campaign.maxDiscount));
    }
    discount = Math.max(0, Math.min(total, discount));
    return {
      valid: true,
      discount,
      total: Math.max(0, total - discount),
      message: campaign.description,
      voucher: campaign
    };
  }

  function consumeVoucherUsage(code, userId) {
    const campaign = findCampaign(code);
    if (!campaign) throw new Error('Không thể ghi nhận lượt dùng: không tìm thấy voucher.');
    if (campaign.isActive !== true || !isWithinValidity(campaign)) {
      throw new Error('Không thể ghi nhận lượt dùng: voucher không còn hiệu lực.');
    }
    if (!window.EPackMockDb) throw new Error('Mock DB chưa sẵn sàng để ghi nhận lượt dùng voucher.');
    const remainingQuantity = window.EPackMockDb.consumeVoucherUsage(
      campaign.code,
      String(userId || 'guest'),
      campaign.remainingQuantity,
      campaign.maxPerUser
    );
    campaign.remainingQuantity = remainingQuantity;
    return { success: true, remainingQuantity };
  }

  window.EPackVoucherRules = { getRandomActiveVouchers, validateAndApplyVoucher, consumeVoucherUsage };
})();
