const express = require('express');
const {
  createCatalogOrder, listOrders, cancelOrder, updatePreflight, updateOrderStatus
} = require('../services/orderService');
const { httpError } = require('../services/rfqService');

function createOrderRouter({ db, authMiddleware }) {
  const router = express.Router();
  router.use(authMiddleware.authenticate);

  router.post('/from-catalog', authMiddleware.requireRole('Customer'), (request, response, next) => {
    try { response.status(201).json(createCatalogOrder(db, request.auth.id, request.body)); } catch (error) { next(error); }
  });
  router.get('/', (request, response, next) => {
    try { response.json(listOrders(db, request.auth)); } catch (error) { next(error); }
  });
  router.patch('/:id/cancel', authMiddleware.requireRole('Customer'), (request, response, next) => {
    try { response.json(cancelOrder(db, request.auth, request.params.id)); } catch (error) { next(error); }
  });
  router.patch('/:id/preflight', (request, response, next) => {
    try {
      if (!['Supplier', 'Admin'].includes(request.auth.role)) throw httpError('Không có quyền duyệt preflight.', 403);
      response.json(updatePreflight(db, request.auth, request.params.id, request.body));
    } catch (error) { next(error); }
  });
  router.patch('/:id/status', authMiddleware.requireRole('Supplier'), (request, response, next) => {
    try { response.json(updateOrderStatus(db, request.auth, request.params.id, request.body)); } catch (error) { next(error); }
  });
  return router;
}

module.exports = { createOrderRouter };
