const path = require('node:path');
const express = require('express');
const multer = require('multer');
const {
  MAX_FILE_SIZE,
  MAX_PRODUCT_IMAGE_SIZE,
  saveDesignAsset,
  saveProductImage,
  deleteProductImageFiles,
  isManagedProductImageUrl
} = require('../services/uploadService');

function createUploadRouter({ uploadDirectory, publicBaseUrl, db, authMiddleware }) {
  const router = express.Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_SIZE, files: 1, fields: 1, parts: 2 }
  });
  const productImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PRODUCT_IMAGE_SIZE, files: 1, fields: 0, parts: 1 }
  });

  router.post(
    '/product-image',
    authMiddleware.authenticate,
    authMiddleware.requireRole('Admin'),
    productImageUpload.single('file'),
    async (request, response, next) => {
      try {
        response.status(201).json(await saveProductImage({
          file: request.file,
          uploadDirectory
        }));
      } catch (error) {
        next(error);
      }
    }
  );

  router.delete('/product-image', authMiddleware.authenticate, authMiddleware.requireRole('Admin'), async (request, response, next) => {
    try {
      const fileUrl = String(request.body?.fileUrl || '').trim();
      if (!fileUrl.startsWith('/uploads/products/') || !isManagedProductImageUrl(fileUrl)) {
        const error = new Error('URL ảnh sản phẩm không hợp lệ.');
        error.status = 400;
        throw error;
      }
      if (db.prepare('SELECT 1 FROM variant_images WHERE image_url = ?').get(fileUrl)) {
        const error = new Error('Không thể xóa ảnh đang được sản phẩm sử dụng.');
        error.status = 409;
        throw error;
      }
      await deleteProductImageFiles([fileUrl], uploadDirectory);
      response.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  router.post('/design-asset', authMiddleware.authenticate, upload.single('file'), async (request, response, next) => {
    try {
      if (request.body?.assetType === 'portfolio') {
        if (request.auth.role !== 'Supplier') {
          const error = new Error('Chỉ tài khoản Supplier mới được tải hồ sơ năng lực.');
          error.status = 403;
          throw error;
        }
        const workshop = db.prepare('SELECT id FROM print_workshops WHERE user_id = ?').get(request.auth.id);
        if (!workshop) {
          const error = new Error('Tài khoản Supplier chưa có hồ sơ xưởng.');
          error.status = 409;
          throw error;
        }
      }
      const result = await saveDesignAsset({
        file: request.file,
        assetType: request.body?.assetType,
        uploadDirectory,
        publicBaseUrl
      });
      if (result.assetType === 'portfolio') {
        db.prepare(`
          UPDATE print_workshops
          SET portfolio_file_url = ?, portfolio_updated_at = CURRENT_TIMESTAMP
          WHERE user_id = ?
        `).run(result.fileUrl, request.auth.id);
      }
      response.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

module.exports = { createUploadRouter };
