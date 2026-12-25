const express = require('express');
const { getCatalog, calculatePrice } = require('../services/pricingService');

function createPricingRouter({ db }) {
  const router = express.Router();
  router.get('/catalog', (request, response, next) => {
    try {
      response.json(getCatalog(db));
    } catch (error) {
      next(error);
    }
  });
  router.post('/calculate', (request, response, next) => {
    try {
      response.json(calculatePrice(db, request.body));
    } catch (error) {
      next(error);
    }
  });
  return router;
}

module.exports = { createPricingRouter };
