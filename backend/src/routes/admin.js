const express = require('express');
const bcrypt = require('bcryptjs');
const { publicUser, BCRYPT_ROUNDS } = require('../services/authService');
const {
  getAdminCatalog,
  createProduct,
  updateProduct,
  deleteProduct,
  removeObsoleteImages
} = require('../services/productService');

function createAdminRouter({
  db, authMiddleware, uploadDirectory, siteContentService, merchantPaymentProfileService
}) {
  const router = express.Router();
  router.use(authMiddleware.authenticate, authMiddleware.requireRole('Admin'));

  function forwardProductError(error, next) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      error.status = 409;
      error.message = 'SKU này đã được sử dụng.';
    } else if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
      error.status = 409;
      error.message = 'Không thể xóa sản phẩm đang được tham chiếu bởi dữ liệu đơn hàng hoặc thiết kế.';
    }
    next(error);
  }

  function reportCleanupFailure(error, operation) {
    console.error(`E-PACK product image cleanup failed (${operation}):`, error.message);
    return true;
  }

  router.get('/products', (request, response, next) => {
    try {
      response.json(getAdminCatalog(db));
    } catch (error) {
      next(error);
    }
  });

  router.post('/products', (request, response, next) => {
    try {
      response.status(201).json({ product: createProduct(db, request.body) });
    } catch (error) {
      forwardProductError(error, next);
    }
  });

  router.put('/products/:id', async (request, response, next) => {
    try {
      const productId = Number(request.params.id);
      if (!Number.isSafeInteger(productId) || productId <= 0) {
        return response.status(400).json({ error: 'ID sản phẩm không hợp lệ.' });
      }
      const result = updateProduct(db, productId, request.body);
      let cleanupWarning = false;
      try {
        await removeObsoleteImages(result.obsoleteImageUrls, uploadDirectory);
      } catch (error) {
        cleanupWarning = reportCleanupFailure(error, `update ${productId}`);
      }
      response.json({ product: result.product, cleanupWarning });
    } catch (error) {
      forwardProductError(error, next);
    }
  });

  router.delete('/products/:id', async (request, response, next) => {
    try {
      const productId = Number(request.params.id);
      if (!Number.isSafeInteger(productId) || productId <= 0) {
        return response.status(400).json({ error: 'ID sản phẩm không hợp lệ.' });
      }
      const imageUrls = deleteProduct(db, productId);
      let cleanupWarning = false;
      try {
        await removeObsoleteImages(imageUrls, uploadDirectory);
      } catch (error) {
        cleanupWarning = reportCleanupFailure(error, `delete ${productId}`);
      }
      response.json({ success: true, cleanupWarning });
    } catch (error) {
      forwardProductError(error, next);
    }
  });

  router.get('/site-content', (request, response, next) => {
    try {
      response.json({ contents: siteContentService.getAll() });
    } catch (error) {
      next(error);
    }
  });

  router.put('/site-content/:key', (request, response, next) => {
    try {
      response.json({ content: siteContentService.update(request.params.key, request.body) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/payment-profile', (request, response, next) => {
    try {
      response.json({ profile: merchantPaymentProfileService.get() });
    } catch (error) {
      next(error);
    }
  });

  router.put('/payment-profile', (request, response, next) => {
    try {
      response.json({ profile: merchantPaymentProfileService.update(request.body) });
    } catch (error) {
      next(error);
    }
  });

  router.get('/users', (request, response, next) => {
    try {
      const users = db.prepare(`
        SELECT u.*, w.id AS workshop_id, w.short_description AS workshop_strengths,
          w.monthly_capacity AS workshop_capacity, w.machine_specs AS workshop_machines,
          w.is_verified AS workshop_verified, w.portfolio_file_url, w.portfolio_updated_at
        FROM users u LEFT JOIN print_workshops w ON w.user_id = u.id
        ORDER BY u.id
      `).all().map(row => {
        const workshop = row.workshop_id ? {
          id: row.workshop_id,
          short_description: row.workshop_strengths,
          monthly_capacity: row.workshop_capacity,
          machine_specs: row.workshop_machines,
          is_verified: row.workshop_verified,
          portfolio_file_url: row.portfolio_file_url,
          portfolio_updated_at: row.portfolio_updated_at
        } : null;
        return publicUser(row, workshop);
      });
      response.json({ users });
    } catch (error) {
      next(error);
    }
  });

  router.put('/users/:id/reset-password', async (request, response, next) => {
    try {
      const userId = Number(request.params.id);
      if (!Number.isSafeInteger(userId) || userId <= 0) {
        return response.status(400).json({ error: 'ID tài khoản không hợp lệ.' });
      }
      const existing = db.prepare('SELECT id, role FROM users WHERE id = ?').get(userId);
      if (!existing) return response.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      if (existing.role === 'ADMIN') return response.status(403).json({ error: 'Không thể reset mật khẩu tài khoản Admin.' });
      const passwordHash = await bcrypt.hash('123456', BCRYPT_ROUNDS);
      db.prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
        .run(passwordHash, userId);
      response.json({ success: true, userId, temporaryPassword: '123456' });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/users/:id/deactivate', (request, response, next) => {
    try {
      const userId = Number(request.params.id);
      if (!Number.isSafeInteger(userId) || userId <= 0) {
        return response.status(400).json({ error: 'ID tài khoản không hợp lệ.' });
      }
      if (userId === request.auth.id) {
        return response.status(400).json({ error: 'Không thể vô hiệu hóa tài khoản Admin đang đăng nhập.' });
      }
      const user = db.prepare('SELECT id, role, status FROM users WHERE id = ?').get(userId);
      if (!user) return response.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      if (user.role === 'ADMIN') return response.status(403).json({ error: 'Không thể vô hiệu hóa tài khoản Admin.' });
      if (user.status === 'inactive') return response.status(409).json({ error: 'Tài khoản này đã bị vô hiệu hóa.' });
      db.prepare("UPDATE users SET status = 'inactive', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .run(userId);
      response.json({ success: true, userId, status: 'inactive' });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = { createAdminRouter };
