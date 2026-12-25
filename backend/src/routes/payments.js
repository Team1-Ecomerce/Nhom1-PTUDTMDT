const express = require('express');

function createPaymentRouter({ authMiddleware, paymentService, merchantPaymentProfileService }) {
  const router = express.Router();

  router.get('/profile', (request, response, next) => {
    try {
      response.json({ profile: merchantPaymentProfileService.get() });
    } catch (error) {
      next(error);
    }
  });

  router.get('/ipn', (request, response) => {
    try {
      const result = paymentService.processCallback('VNPAY', request.query);
      response.json({
        RspCode: result.idempotent ? '02' : '00',
        Message: result.idempotent ? 'Order already confirmed' : 'Confirm Success'
      });
    } catch (error) {
      const responseCode = error.status === 401
        ? '97'
        : error.status === 404
          ? '01'
          : error.status === 409 && error.message === 'Số tiền callback không khớp giao dịch.'
            ? '04'
            : '99';
      const message = responseCode === '97'
        ? 'Invalid signature'
        : responseCode === '01'
          ? 'Order not found'
          : responseCode === '04'
            ? 'Invalid amount'
            : 'Unable to process payment notification';
      response.json({ RspCode: responseCode, Message: message });
    }
  });

  router.post('/create', authMiddleware.authenticate, authMiddleware.requireRole('Customer'), async (request, response, next) => {
    try {
      const result = await paymentService.createGatewayRequest(request.auth, request.body, request.ip);
      response.status(201).json(result);
    } catch (error) { next(error); }
  });

  router.post('/resume', authMiddleware.authenticate, authMiddleware.requireRole('Customer'), (request, response, next) => {
    try {
      response.json(paymentService.resumePendingGatewayRequest(request.auth, request.body, request.ip));
    } catch (error) { next(error); }
  });

  router.post('/ipn', (request, response, next) => {
    try {
      response.json(paymentService.processCallback('VNPAY', request.body));
    } catch (error) { next(error); }
  });

  router.post('/verify', (request, response, next) => {
    try {
      response.json(paymentService.processCallback('VNPAY', request.body));
    } catch (error) { next(error); }
  });

  const confirmSandbox = (request, response, next) => {
    try { response.json(paymentService.confirmSandbox(request.auth, request.body)); } catch (error) { next(error); }
  };
  router.post('/sandbox-confirm', authMiddleware.authenticate, authMiddleware.requireRole('Customer'), confirmSandbox);
  router.post('/demo-confirm', authMiddleware.authenticate, authMiddleware.requireRole('Customer'), confirmSandbox);

  router.get('/sandbox', (request, response) => {
    response.status(200).type('text').send('E-PACK local payment simulation. Confirm this transaction in the application window.');
  });

  return router;
}

module.exports = { createPaymentRouter };
