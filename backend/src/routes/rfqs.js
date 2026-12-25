const express = require('express');
const {
  createDesign, getDesign, listDesigns, createRfq, listRfqs, createQuote, httpError
} = require('../services/rfqService');
const { acceptQuote } = require('../services/orderService');

function createRfqRouter({ db, authMiddleware }) {
  const router = express.Router();
  router.use(authMiddleware.authenticate);

  router.get('/designs', authMiddleware.requireRole('Customer'), (request, response, next) => {
    try { response.json({ designs: listDesigns(db, request.auth.id) }); } catch (error) { next(error); }
  });
  router.post('/designs', authMiddleware.requireRole('Customer'), (request, response, next) => {
    try { response.status(201).json(createDesign(db, request.auth.id, request.body)); } catch (error) { next(error); }
  });

  router.get('/', (request, response, next) => {
    try {
      if (!['Customer', 'Supplier', 'Admin'].includes(request.auth.role)) throw httpError('Vai trò không hợp lệ.', 403);
      response.json({ rfqs: listRfqs(db, request.auth) });
    } catch (error) { next(error); }
  });
  router.post('/', authMiddleware.requireRole('Customer'), (request, response, next) => {
    try { response.status(201).json(createRfq(db, request.auth.id, request.body)); } catch (error) { next(error); }
  });
  router.post('/:id/quotes', authMiddleware.requireRole('Supplier'), (request, response, next) => {
    try { response.status(201).json(createQuote(db, request.auth, request.params.id, request.body)); } catch (error) { next(error); }
  });
  router.post('/:id/accept-quote', authMiddleware.requireRole('Customer'), (request, response, next) => {
    try {
      const quoteId = request.body?.quoteId ?? request.body?.bidId;
      if (quoteId === undefined || quoteId === null || String(quoteId).trim() === '') {
        throw httpError('quoteId là bắt buộc.');
      }
      response.status(201).json(acceptQuote(db, request.auth.id, request.params.id, quoteId, request.body));
    } catch (error) { next(error); }
  });
  return router;
}

module.exports = { createRfqRouter };
