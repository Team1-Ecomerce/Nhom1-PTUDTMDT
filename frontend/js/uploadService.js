(function () {
  const MAX_FILE_SIZE = 10 * 1024 * 1024;
  const DESIGN_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.svg', '.webp']);
  const PORTFOLIO_EXTENSIONS = new Set([...DESIGN_EXTENSIONS, '.pdf', '.docx']);
  const DEFAULT_CONFIG = {
    BACKEND_TYPE: 'mock',
    API_BASE_URL: 'http://localhost:5000/api',
    FEATURE_FLAGS: { USE_REAL_UPLOAD_API: false }
  };
  const MOCK_ASSET_DB = 'epack.mock.upload-assets';
  const MOCK_ASSET_STORE = 'files';
  let configPromise;

  async function getConfig() {
    if (!configPromise) {
      configPromise = (async () => {
        const configUrl = new URL('js/config.js', document.baseURI);
        const probe = await fetch(configUrl, { method: 'HEAD', cache: 'no-store' });
        if (probe.status === 404) return DEFAULT_CONFIG;
        if (!probe.ok && probe.status !== 405) {
          throw new Error(`Không thể đọc js/config.js (HTTP ${probe.status}).`);
        }
        const module = await import(configUrl.href);
        const appConfig = module.APP_CONFIG || {};
        return {
          ...DEFAULT_CONFIG,
          ...appConfig,
          FEATURE_FLAGS: { ...DEFAULT_CONFIG.FEATURE_FLAGS, ...(appConfig.FEATURE_FLAGS || {}) }
        };
      })().catch(error => {
        console.info('E-PACK: js/config.js chưa khả dụng; dùng upload mock.', error);
        return DEFAULT_CONFIG;
      });
    }
    return configPromise;
  }

  function validateFile(file, assetType) {
    if (!file || typeof file.name !== 'string' || !Number.isFinite(Number(file.size))) {
      throw new Error('Vui lòng chọn một tệp đồ họa hợp lệ.');
    }
    if (!['logo', 'artwork', 'portfolio'].includes(assetType)) {
      throw new Error('Loại đồ họa không được hỗ trợ.');
    }
    const extension = file.name.match(/\.[^.]+$/)?.[0].toLowerCase() || '';
    const allowedExtensions = assetType === 'portfolio' ? PORTFOLIO_EXTENSIONS : DESIGN_EXTENSIONS;
    if (!allowedExtensions.has(extension)) {
      throw new Error(assetType === 'portfolio'
        ? 'Hồ sơ chỉ nhận PDF, DOCX, PNG, JPG, JPEG, SVG hoặc WebP.'
        : 'Chỉ nhận file PNG, JPG, JPEG, SVG hoặc WebP.');
    }
    if (Number(file.size) <= 0 || Number(file.size) > MAX_FILE_SIZE) {
      throw new Error('Dung lượng file phải lớn hơn 0 và không vượt quá 10 MB.');
    }
  }

  function createThumbnail(file, objectUrl, assetType) {
    const extension = file.name.match(/\.[^.]+$/)?.[0].toLowerCase() || '';
    if (assetType === 'portfolio' && ['.pdf', '.docx'].includes(extension)) {
      const label = extension === '.pdf' ? 'PDF' : 'DOCX';
      return Promise.resolve(`data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120" viewBox="0 0 200 120"><rect width="200" height="120" rx="12" fill="#f3f4f6"/><text x="100" y="70" text-anchor="middle" font-family="Arial,sans-serif" font-size="32" font-weight="700" fill="#1b4332">${label}</text></svg>`)}`);
    }
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        try {
          if (!image.naturalWidth || !image.naturalHeight) throw new Error('Ảnh không có kích thước hợp lệ.');
          const scale = Math.min(1, 200 / image.naturalWidth, 200 / image.naturalHeight);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Không thể tạo thumbnail trong trình duyệt.');
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const webpThumbnail = canvas.toDataURL('image/webp', .78);
          resolve(webpThumbnail.startsWith('data:image/webp')
            ? webpThumbnail
            : canvas.toDataURL('image/png'));
        } catch (error) {
          reject(error);
        }
      };
      image.onerror = () => reject(new Error(`Không thể đọc ảnh "${file.name}".`));
      image.src = objectUrl;
    });
  }

  function validateUploadResponse(result, file, assetType) {
    if (!result || result.success !== true || typeof result.fileUrl !== 'string' || !result.fileUrl.trim()
      || typeof result.thumbnailUrl !== 'string' || !result.thumbnailUrl.trim()) {
      throw new Error('Upload API trả về dữ liệu không hợp lệ.');
    }
    return {
      success: true,
      fileUrl: result.fileUrl,
      storedFileUrl: result.fileUrl,
      thumbnailUrl: result.thumbnailUrl,
      fileName: typeof result.fileName === 'string' && result.fileName.trim() ? result.fileName : file.name,
      assetType
    };
  }

  function openMockAssetDatabase() {
    if (!window.indexedDB) return Promise.reject(new Error('Trình duyệt không hỗ trợ lưu hồ sơ năng lực mock.'));
    return new Promise((resolve, reject) => {
      const request = window.indexedDB.open(MOCK_ASSET_DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(MOCK_ASSET_STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Không thể mở kho file mock.'));
    });
  }

  async function savePortfolioFile(file) {
    const database = await openMockAssetDatabase();
    const id = typeof window.crypto?.randomUUID === 'function'
      ? window.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(MOCK_ASSET_STORE, 'readwrite');
      transaction.objectStore(MOCK_ASSET_STORE).put({ file, fileName: file.name }, id);
      transaction.oncomplete = () => {
        database.close();
        resolve(`mock-asset:${id}`);
      };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error || new Error('Không thể lưu file hồ sơ mock.'));
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error || new Error('Đã hủy lưu file hồ sơ mock.'));
      };
    });
  }

  async function openPortfolioAsset(fileUrl) {
    if (!String(fileUrl || '').startsWith('mock-asset:')) {
      const url = new URL(String(fileUrl || ''), document.baseURI);
      if (!['https:', 'http:', 'blob:'].includes(url.protocol)) throw new Error('Đường dẫn hồ sơ không an toàn.');
      window.open(url.href, '_blank', 'noopener,noreferrer');
      return;
    }
    const id = fileUrl.slice('mock-asset:'.length);
    if (!id) throw new Error('Mã file hồ sơ không hợp lệ.');
    const popup = window.open('about:blank', '_blank');
    if (!popup) throw new Error('Trình duyệt đã chặn cửa sổ xem hồ sơ.');
    popup.opener = null;
    let objectUrl = '';
    try {
      const database = await openMockAssetDatabase();
      const record = await new Promise((resolve, reject) => {
        const transaction = database.transaction(MOCK_ASSET_STORE, 'readonly');
        const request = transaction.objectStore(MOCK_ASSET_STORE).get(id);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('Không thể đọc file hồ sơ mock.'));
        transaction.oncomplete = () => database.close();
        transaction.onerror = () => {
          database.close();
          reject(transaction.error || new Error('Không thể đọc file hồ sơ mock.'));
        };
      });
      if (!record?.file) throw new Error('Không tìm thấy file hồ sơ trong kho mock.');
      objectUrl = URL.createObjectURL(record.file);
      popup.location.replace(objectUrl);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    } catch (error) {
      popup.close();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      throw error;
    }
  }

  async function uploadDesignAsset(file, assetType) {
    validateFile(file, assetType);
    const config = await getConfig();
    if (config.FEATURE_FLAGS?.USE_REAL_UPLOAD_API === true) {
      if (!config.API_BASE_URL) throw new Error('API_BASE_URL chưa được cấu hình.');
      const formData = new FormData();
      formData.append('file', file, file.name);
      formData.append('assetType', assetType);
      const response = await fetch(`${config.API_BASE_URL.replace(/\/+$/, '')}/uploads/design-asset`, {
        method: 'POST',
        body: formData
      });
      if (!response.ok) throw new Error(`Upload API trả về HTTP ${response.status}.`);
      return validateUploadResponse(await response.json(), file, assetType);
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const thumbnailUrl = await createThumbnail(file, objectUrl, assetType);
      const storedFileUrl = assetType === 'portfolio' ? await savePortfolioFile(file) : '';
      return { success: true, fileUrl: objectUrl, storedFileUrl, thumbnailUrl, fileName: file.name, assetType };
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      throw error;
    }
  }

  window.EPackUploadService = { uploadDesignAsset, openPortfolioAsset };
})();
