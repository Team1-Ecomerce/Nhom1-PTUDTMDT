const express = require('express');
const {
  getWorkshop,
  paymentInfoFromRow,
  updatePaymentInfo,
  listSupplierProducts,
  createSupplierProduct,
  updateSupplierProduct,
  getAdminPaymentInfo
} = require('../services/workshopService');
const { httpError } = require('../services/rfqService');

function createWorkshopRouter({ db, authMiddleware }) {
  const router = express.Router();
  router.use(authMiddleware.authenticate);

  router.get('/me/payment', authMiddleware.requireRole('Supplier'), (request, response, next) => {
    try {
      const workshop = getWorkshop(db, request.auth);
      response.json({ workshopId: String(workshop.id), ...paymentInfoFromRow(workshop) });
    } catch (error) {
      next(error);
    }
  });
  router.put('/me/payment', authMiddleware.requireRole('Supplier'), (request, response, next) => {
    try {
      response.json(updatePaymentInfo(db, request.auth, request.body));
    } catch (error) {
      next(error);
    }
  });
  router.get('/me/products', authMiddleware.requireRole('Supplier'), (request, response, next) => {
    try {
      response.json(listSupplierProducts(db, request.auth));
    } catch (error) {
      next(error);
    }
  });
  router.post('/me/products', authMiddleware.requireRole('Supplier'), (request, response, next) => {
    try {
      response.status(201).json({ product: createSupplierProduct(db, request.auth, request.body) });
    } catch (error) {
      next(error);
    }
  });
  router.put('/me/products/:id', authMiddleware.requireRole('Supplier'), (request, response, next) => {
    try {
      response.json({ product: updateSupplierProduct(db, request.auth, request.params.id, request.body) });
    } catch (error) {
      next(error);
    }
  });
  router.get('/:id/payment', authMiddleware.requireRole('Admin'), (request, response, next) => {
    try {
      if (!Number.isSafeInteger(Number(request.params.id)) || Number(request.params.id) <= 0) {
        throw httpError('ID xưởng không hợp lệ.');
      }
      response.json(getAdminPaymentInfo(db, request.params.id));
    } catch (error) {
      next(error);
    }
  });
  return router;
}

module.exports = { createWorkshopRouter };
