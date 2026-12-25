const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_PRODUCT_IMAGE_SIZE = 5 * 1024 * 1024;
const EXTENSIONS_BY_TYPE = {
  logo: new Set(['.png', '.jpg', '.jpeg', '.svg', '.webp']),
  artwork: new Set(['.png', '.jpg', '.jpeg', '.svg', '.webp']),
  portfolio: new Set(['.pdf', '.docx']),
  'product-image': new Set(['.png', '.jpg', '.jpeg', '.webp'])
};
const MIME_TYPES_BY_EXTENSION = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp'
};
const DOCUMENT_THUMBNAIL = (label) => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120" viewBox="0 0 200 120"><rect width="200" height="120" rx="12" fill="#f3f4f6"/><text x="100" y="70" text-anchor="middle" font-family="Arial,sans-serif" font-size="32" font-weight="700" fill="#1b4332">${label}</text></svg>`
)}`;

function getAllowedExtension(assetType, originalName) {
  const allowed = EXTENSIONS_BY_TYPE[assetType];
  if (!allowed) {
    const error = new Error('assetType không được hỗ trợ.');
    error.status = 400;
    throw error;
  }
  const extension = path.extname(originalName).toLowerCase();
  if (!allowed.has(extension)) {
    const error = new Error('Định dạng file không được hỗ trợ cho assetType này.');
    error.status = 400;
    throw error;
  }
  return extension;
}

function hasSignature(buffer, signature) {
  return buffer.length >= signature.length && signature.every((byte, index) => buffer[index] === byte);
}

function validateSvg(buffer) {
  const source = buffer.toString('utf8').replace(/^\uFEFF/, '').trim();
  const unsafePatterns = [
    /<!DOCTYPE|<!ENTITY/i,
    /<\s*(script|foreignObject|iframe|object|embed)\b/i,
    /\bon[a-z]+\s*=/i,
    /javascript\s*:/i,
    /(?:href|src)\s*=\s*["']\s*(?:https?:|\/\/|data:)/i,
    /url\s*\(\s*["']?\s*(?:https?:|\/\/|javascript:|data:)/i,
    /@import/i
  ];
  if (!/<svg(?:\s|>)/i.test(source) || !/<\/svg\s*>$/i.test(source)
      || unsafePatterns.some(pattern => pattern.test(source))) {
    const error = new Error('SVG không hợp lệ hoặc chứa nội dung không an toàn.');
    error.status = 400;
    throw error;
  }
}

function validateFileContent(buffer, extension, maxFileSize = MAX_FILE_SIZE) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > maxFileSize) {
    const error = new Error(`File rỗng hoặc vượt quá giới hạn ${Math.floor(maxFileSize / 1024 / 1024)} MiB.`);
    error.status = 400;
    throw error;
  }

  const valid = {
    '.png': () => hasSignature(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    '.jpg': () => hasSignature(buffer, [0xff, 0xd8, 0xff]),
    '.jpeg': () => hasSignature(buffer, [0xff, 0xd8, 0xff]),
    '.webp': () => buffer.length >= 12
      && buffer.toString('ascii', 0, 4) === 'RIFF'
      && buffer.toString('ascii', 8, 12) === 'WEBP',
    '.pdf': () => buffer.toString('ascii', 0, 5) === '%PDF-',
    '.docx': () => hasSignature(buffer, [0x50, 0x4b, 0x03, 0x04]),
    '.svg': () => {
      validateSvg(buffer);
      return true;
    }
  }[extension];

  if (!valid || !valid()) {
    const error = new Error('Nội dung file không khớp với phần mở rộng.');
    error.status = 400;
    throw error;
  }
}

async function saveFileLocally({ buffer, directory, storedName, publicPath }) {
  const filePath = path.join(directory, storedName);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(filePath, buffer, { flag: 'wx' });
  return { filePath, fileUrl: publicPath };
}

async function saveDesignAsset({ file, assetType, uploadDirectory, publicBaseUrl }) {
  if (!file) {
    const error = new Error('Thiếu file upload.');
    error.status = 400;
    throw error;
  }

  const extension = getAllowedExtension(assetType, file.originalname);
  validateFileContent(file.buffer, extension);

  const storedName = `${randomUUID()}${extension}`;
  await saveFileLocally({
    buffer: file.buffer,
    directory: uploadDirectory,
    storedName,
    publicPath: `/uploads/${storedName}`
  });

  const fileUrl = `${publicBaseUrl.replace(/\/+$/, '')}/${storedName}`;
  const isDocument = assetType === 'portfolio' && ['.pdf', '.docx'].includes(extension);
  return {
    success: true,
    fileUrl,
    thumbnailUrl: isDocument ? DOCUMENT_THUMBNAIL(extension === '.pdf' ? 'PDF' : 'DOCX') : fileUrl,
    fileName: file.originalname.split(/[\\/]/).pop(),
    assetType
  };
}

async function saveProductImage({ file, uploadDirectory }) {
  if (!file) {
    const error = new Error('Thiếu file ảnh sản phẩm.');
    error.status = 400;
    throw error;
  }

  const extension = getAllowedExtension('product-image', file.originalname);
  if (file.mimetype !== MIME_TYPES_BY_EXTENSION[extension]) {
    const error = new Error('Content-Type không khớp với định dạng ảnh.');
    error.status = 400;
    throw error;
  }
  validateFileContent(file.buffer, extension, MAX_PRODUCT_IMAGE_SIZE);

  const storedName = `${randomUUID()}${extension}`;
  const fileUrl = `/uploads/products/${storedName}`;
  await saveFileLocally({
    buffer: file.buffer,
    directory: path.join(uploadDirectory, 'products'),
    storedName,
    publicPath: fileUrl
  });

  return {
    success: true,
    fileUrl,
    fileName: file.originalname.split(/[\\/]/).pop(),
    assetType: 'product-image'
  };
}

function getManagedProductImagePath(fileUrl, uploadDirectory) {
  let pathname;
  try {
    pathname = new URL(fileUrl, 'http://local.invalid').pathname;
  } catch {
    return null;
  }
  if (!pathname.startsWith('/uploads/products/')) return null;

  const fileName = path.posix.basename(pathname);
  if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}\.(?:png|jpe?g|webp)$/i.test(fileName)) {
    return null;
  }
  return path.join(uploadDirectory, 'products', fileName);
}

function isManagedProductImageUrl(fileUrl) {
  return getManagedProductImagePath(fileUrl, '') !== null;
}

async function deleteProductImageFiles(fileUrls, uploadDirectory) {
  for (const fileUrl of fileUrls) {
    const filePath = getManagedProductImagePath(fileUrl, uploadDirectory);
    if (filePath) await fs.rm(filePath, { force: true });
  }
}

module.exports = {
  MAX_FILE_SIZE,
  MAX_PRODUCT_IMAGE_SIZE,
  saveDesignAsset,
  saveProductImage,
  deleteProductImageFiles,
  isManagedProductImageUrl
};
