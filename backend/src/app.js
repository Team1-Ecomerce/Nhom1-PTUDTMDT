const path = require('node:path');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { createDatabase, resolveDatabasePath } = require('./db');
const { createChatService } = require('./services/chatService');
const { createChatRouter } = require('./routes/chat');
const { createUploadRouter } = require('./routes/uploads');
const { createAuthRouter } = require('./routes/auth');
const { createAdminRouter } = require('./routes/admin');
const { createContentRouter } = require('./routes/content');
const { createPricingRouter } = require('./routes/pricing');
const { createVoucherRouter } = require('./routes/vouchers');
const { createRfqRouter } = require('./routes/rfqs');
const { createOrderRouter } = require('./routes/orders');
const { createPaymentRouter } = require('./routes/payments');
const { createWorkshopRouter } = require('./routes/workshops');
const { createAuthService } = require('./services/authService');
const { createAuthMiddleware } = require('./middleware/auth');
const { createPaymentService } = require('./services/paymentService');
const { createSiteContentService } = require('./services/siteContentService');
const { createMerchantPaymentProfileService } = require('./services/merchantPaymentProfileService');

const BACKEND_ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

const allowedLocalOrigin = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i;

function createApp({
  db = createDatabase(resolveDatabasePath()),
  uploadsDirectory = process.env.UPLOADS_DIRECTORY
    ? path.resolve(BACKEND_ROOT, process.env.UPLOADS_DIRECTORY)
    : path.join(BACKEND_ROOT, 'uploads'),
  uploadsPublicBaseUrl = process.env.UPLOADS_PUBLIC_BASE_URL
    || `http://127.0.0.1:${process.env.PORT || 5000}/uploads`,
  geminiApiKey = process.env.GEMINI_API_KEY,
  jwtSecret = process.env.JWT_SECRET,
  generateReply,
  paymentConfig = process.env,
  sandboxPaymentSecret,
  allowedOrigins = process.env.CORS_ORIGINS
} = {}) {
  const app = express();
  const configuredOrigins = new Set(
    String(allowedOrigins || '').split(',').map(origin => origin.trim()).filter(Boolean)
  );
  const replyToChat = createChatService({ apiKey: geminiApiKey, generateReply });
  const siteContentService = createSiteContentService(db);
  const merchantPaymentProfileService = createMerchantPaymentProfileService(db);
  const authService = createAuthService({ db, jwtSecret, siteContentService });
  const authMiddleware = createAuthMiddleware({ db, jwtSecret });
  const paymentService = createPaymentService({
    db,
    config: paymentConfig,
    sandboxSecret: sandboxPaymentSecret
  });

  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedLocalOrigin.test(origin) || configuredOrigins.has(origin)) return callback(null, true);
      const error = new Error('CORS origin is not allowed.');
      error.status = 403;
      return callback(error);
    }
  }));
  app.use(express.json({ limit: '64kb' }));
  app.use('/uploads', express.static(uploadsDirectory, {
    dotfiles: 'deny',
    fallthrough: false,
    setHeaders(response, filePath) {
      response.setHeader('X-Content-Type-Options', 'nosniff');
      response.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
      if (path.extname(filePath).toLowerCase() === '.svg') {
        response.setHeader('Content-Disposition', 'attachment');
      }
    }
  }));

  app.get('/api/health', (request, response, next) => {
    try {
      db.prepare('SELECT 1').get();
      response.json({ status: 'ok', database: 'ok' });
    } catch (error) {
      next(error);
    }
  });
  app.use('/api/auth', createAuthRouter({ authService }));
  app.use('/api/admin', createAdminRouter({
    db,
    authMiddleware,
    uploadDirectory: uploadsDirectory,
    siteContentService,
    merchantPaymentProfileService
  }));
  app.use('/api/content', createContentRouter({ siteContentService }));
  app.use('/api/pricing', createPricingRouter({ db }));
  app.use('/api/vouchers', createVoucherRouter({ db, authMiddleware }));
  app.use('/api/rfqs', createRfqRouter({ db, authMiddleware }));
  app.use('/api/orders', createOrderRouter({ db, authMiddleware }));
  app.use('/api/workshops', createWorkshopRouter({ db, authMiddleware }));
  app.use('/api/payments', createPaymentRouter({
    authMiddleware, paymentService, merchantPaymentProfileService
  }));
  app.use('/api/uploads', createUploadRouter({
    uploadDirectory: uploadsDirectory,
    publicBaseUrl: uploadsPublicBaseUrl,
    db,
    authMiddleware
  }));
  app.use('/api/chat', createChatRouter({ replyToChat }));

  app.use((error, request, response, next) => {
    if (response.headersSent) return next(error);
    const status = error.status
      || (error instanceof require('multer').MulterError
        ? (error.code === 'LIMIT_FILE_SIZE' ? 413 : 400)
        : 500);
    if (status >= 500) console.error('E-PACK API request failed:', error.message);
    response.status(status).json({
      error: status >= 500 ? 'Đã xảy ra lỗi máy chủ.' : error.message
    });
  });

  return app;
}

module.exports = { createApp };
