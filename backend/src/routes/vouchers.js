const express = require('express');
const { calculatePrice, WHITE_LABEL_FEE } = require('../services/pricingService');
const { getActiveVouchers, validateVoucher } = require('../services/voucherService');

function createVoucherRouter({ db, authMiddleware }) {
  const router = express.Router();
  const optionalAuth = (request, response, next) => {
    if (!request.headers.authorization) return next();
    return authMiddleware.authenticate(request, response, next);
  };

  router.get('/active', (request, response, next) => {
    try {
      let limit;
      if (request.query.limit !== undefined) {
        limit = Number(request.query.limit);
        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
          return response.status(400).json({ error: 'limit phải là số nguyên từ 1 đến 100.' });
        }
      }
      response.json({
        vouchers: getActiveVouchers(db, {
          limit,
          random: request.query.random === 'true'
        })
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/validate', optionalAuth, (request, response, next) => {
    try {
      const items = request.body?.items;
      if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
        return response.status(400).json({ error: 'items phải chứa từ 1 đến 50 dòng sản phẩm.' });
      }
      const prices = items.map(item => calculatePrice(db, item));
      const hasWhiteLabel = items.some(item => item.hideEpackMark === true);
      const total = prices.reduce((sum, price) => sum + price.subtotal, 0)
        + (hasWhiteLabel ? WHITE_LABEL_FEE : 0);
      response.json(validateVoucher(db, {
        code: request.body?.code,
        orderContext: {
          total,
          productLines: items.length,
          appliedVoucherCodes: request.body?.appliedVoucherCodes,
          appliedVoucherCode: request.body?.appliedVoucherCode,
          factoryPromoApplied: request.body?.factoryPromoApplied,
          factoryPromoCode: request.body?.factoryPromoCode
        },
        userId: request.auth?.id ?? null,
      }));
    } catch (error) {
      next(error);
    }
  });
  return router;
}

module.exports = { createVoucherRouter };
