const { createHash } = require('node:crypto');

const LEGACY_TERMS_PLACEHOLDER = 'Nội dung điều khoản dịch vụ đang được chuẩn bị và sẽ được cập nhật tại đây.';

const CONTENT_DEFAULTS = {
  'privacy-policy': {
    title: 'Chính sách bảo mật thông tin khách hàng & Đối tác xưởng',
    content: [
      '1. Mục đích và phạm vi thu thập thông tin',
      '[Nội dung chính sách về thông tin doanh nghiệp, file thiết kế và logo thương hiệu sẽ được cập nhật tại đây.]',
      '',
      '2. Bảo mật bản quyền file thiết kế & Khuôn bế bao bì',
      '[Nội dung cam kết bảo vệ bản quyền thiết kế và thỏa thuận NDA với các xưởng đối tác sẽ được cập nhật tại đây.]',
      '',
      '3. Thời gian lưu trữ và chia sẻ dữ liệu báo giá (RFQ)',
      '[Thời hạn lưu trữ, mục đích sử dụng và phạm vi chia sẻ dữ liệu RFQ sẽ được cập nhật tại đây.]',
      '',
      '4. Thông tin liên hệ bộ phận quản lý dữ liệu E-PACK',
      '[Thông tin liên hệ bộ phận phụ trách tiếp nhận và xử lý yêu cầu về dữ liệu sẽ được cập nhật tại đây.]'
    ].join('\n')
  },
  'terms-of-service': {
    title: 'Điều khoản dịch vụ',
    content: [
      '1. Phạm vi dịch vụ',
      'E-PACK cung cấp nền tảng kết nối khách hàng có nhu cầu sản xuất bao bì với các xưởng cung ứng, hỗ trợ trao đổi yêu cầu, nhận báo giá và theo dõi đơn hàng. E-PACK không phải là đơn vị sản xuất, trừ khi có thỏa thuận riêng được xác nhận bằng văn bản.',
      '',
      '2. Tài khoản và thông tin cung cấp',
      'Người dùng cần cung cấp thông tin chính xác, cập nhật thông tin khi có thay đổi và tự bảo vệ thông tin đăng nhập. Người dùng chịu trách nhiệm đối với hoạt động được thực hiện qua tài khoản của mình và cần thông báo sớm cho E-PACK khi nghi ngờ tài khoản bị truy cập trái phép.',
      '',
      '3. Yêu cầu báo giá và xác nhận đơn hàng',
      'Khách hàng chịu trách nhiệm về tính chính xác của số lượng, kích thước, vật liệu, nội dung in và thời hạn yêu cầu. Báo giá, thời gian sản xuất và các điều kiện giao hàng chỉ có hiệu lực theo nội dung được các bên xác nhận cho từng đơn hàng.',
      '',
      '4. Thanh toán và xử lý đơn hàng',
      'Người dùng cần kiểm tra kỹ thông tin đơn hàng và điều kiện thanh toán trước khi xác nhận. Nếu nền tảng cung cấp chức năng thanh toán hoặc giữ tiền, giao dịch còn tuân theo thông tin và quy trình hiển thị tại bước thanh toán. Mọi thay đổi hoặc tranh chấp đơn hàng cần được trao đổi qua kênh hỗ trợ của E-PACK và các bên liên quan.',
      '',
      '5. Quyền đối với nội dung và thiết kế',
      'Người dùng cam kết có quyền sử dụng hình ảnh, logo, nội dung và tệp thiết kế gửi lên nền tảng. Người dùng vẫn giữ quyền đối với nội dung của mình và cho phép E-PACK cùng xưởng liên quan sử dụng nội dung đó trong phạm vi cần thiết để báo giá, chuẩn bị mẫu và thực hiện đơn hàng.',
      '',
      '6. Sử dụng nền tảng',
      'Không sử dụng dịch vụ để cung cấp thông tin giả mạo, vi phạm pháp luật hoặc quyền của bên thứ ba, phát tán mã độc hay gây cản trở hoạt động của nền tảng. E-PACK có thể giới hạn quyền truy cập khi phát hiện dấu hiệu lạm dụng hoặc rủi ro an toàn.',
      '',
      '7. Dữ liệu cá nhân và thay đổi điều khoản',
      'Việc thu thập, sử dụng và bảo vệ dữ liệu được thực hiện theo Chính sách bảo mật được công bố trên nền tảng. E-PACK có thể cập nhật Điều khoản dịch vụ; phiên bản mới sẽ được công bố tại trang này và người dùng sẽ được yêu cầu xác nhận lại khi đăng ký nếu nội dung thay đổi.'
    ].join('\n')
  }
};

function contentError(message, status) {
  return Object.assign(new Error(message), { status });
}

function normalizeContentKey(key) {
  if (!Object.hasOwn(CONTENT_DEFAULTS, key)) {
    throw contentError('Không tìm thấy loại nội dung pháp lý.', 404);
  }
  return key;
}

function contentVersion(content) {
  return createHash('sha256').update(content).digest('hex');
}

function createSiteContentService(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS site_content (
      content_key TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content_text TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  const insertDefault = db.prepare(`
    INSERT OR IGNORE INTO site_content (content_key, title, content_text)
    VALUES (?, ?, ?)
  `);
  for (const [key, content] of Object.entries(CONTENT_DEFAULTS)) {
    insertDefault.run(key, content.title, content.content);
  }
  db.prepare(`
    UPDATE site_content
    SET content_text = ?, updated_at = CURRENT_TIMESTAMP
    WHERE content_key = 'terms-of-service' AND content_text = ?
  `).run(CONTENT_DEFAULTS['terms-of-service'].content, LEGACY_TERMS_PLACEHOLDER);

  const selectByKey = db.prepare(`
    SELECT content_key AS key, title, content_text AS content, updated_at AS updatedAt
    FROM site_content WHERE content_key = ?
  `);
  const selectAll = db.prepare(`
    SELECT content_key AS key, title, content_text AS content, updated_at AS updatedAt
    FROM site_content ORDER BY content_key
  `);
  const updateContent = db.prepare(`
    UPDATE site_content
    SET content_text = ?, updated_at = CURRENT_TIMESTAMP
    WHERE content_key = ?
  `);

  return {
    get(key) {
      const content = selectByKey.get(normalizeContentKey(key));
      return { ...content, version: contentVersion(content.content) };
    },
    getAll() {
      return selectAll.all().map(content => ({
        ...content,
        version: contentVersion(content.content)
      }));
    },
    update(key, input = {}) {
      const normalizedKey = normalizeContentKey(key);
      if (typeof input.content !== 'string') {
        throw contentError('Nội dung cần là văn bản.', 400);
      }
      const content = input.content.trim();
      if (!content) throw contentError('Nội dung không được để trống.', 400);
      if (content.length > 50000) {
        throw contentError('Nội dung không được vượt quá 50.000 ký tự.', 400);
      }
      updateContent.run(content, normalizedKey);
      const updated = selectByKey.get(normalizedKey);
      return { ...updated, version: contentVersion(updated.content) };
    }
  };
}

module.exports = {
  createSiteContentService,
  CONTENT_DEFAULTS,
  LEGACY_TERMS_PLACEHOLDER,
  contentVersion
};
