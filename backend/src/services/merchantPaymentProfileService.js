const DEFAULT_PROFILE = {
  businessName: 'Công ty TNHH Thương mại E-PACK Việt Nam',
  representativeName: 'Nguyễn Văn A',
  contactEmail: 'contact@epack.vn',
  contactPhone: '19006868',
  bankName: 'Ngân hàng DEMO',
  accountHolder: 'E-PACK VIET NAM',
  accountNumber: '000000000000'
};

function profileError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function normalizeProfile(input = {}) {
  const profile = {
    businessName: String(input.businessName || '').trim(),
    representativeName: String(input.representativeName || '').trim(),
    contactEmail: String(input.contactEmail || '').trim(),
    contactPhone: String(input.contactPhone || '').trim(),
    bankName: String(input.bankName || '').trim(),
    accountHolder: String(input.accountHolder || '').trim().toUpperCase(),
    accountNumber: String(input.accountNumber || '').replace(/[\s-]/g, '')
  };
  if (Object.values(profile).some(value => !value)) {
    throw profileError('Vui lòng nhập đầy đủ hồ sơ E-PACK mẫu.');
  }
  if (profile.businessName.length > 160 || profile.representativeName.length > 120
    || profile.contactEmail.length > 254 || profile.contactPhone.length > 32
    || profile.bankName.length > 120 || profile.accountHolder.length > 120) {
    throw profileError('Thông tin hồ sơ E-PACK vượt quá độ dài cho phép.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.contactEmail)) {
    throw profileError('Email liên hệ của E-PACK không hợp lệ.');
  }
  if (!/^[0-9+(). -]{7,32}$/.test(profile.contactPhone)) {
    throw profileError('Số điện thoại liên hệ của E-PACK không hợp lệ.');
  }
  if (!/^\d{6,32}$/.test(profile.accountNumber)) {
    throw profileError('Số tài khoản mẫu cần có từ 6 đến 32 chữ số.');
  }
  return profile;
}

function createMerchantPaymentProfileService(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS merchant_payment_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      business_name TEXT NOT NULL,
      representative_name TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      bank_name TEXT NOT NULL,
      account_holder TEXT NOT NULL,
      account_number TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  db.prepare(`
    INSERT OR IGNORE INTO merchant_payment_profile
      (id, business_name, representative_name, contact_email, contact_phone,
       bank_name, account_holder, account_number)
    VALUES (1, @businessName, @representativeName, @contactEmail, @contactPhone,
      @bankName, @accountHolder, @accountNumber)
  `).run(DEFAULT_PROFILE);

  const selectProfile = db.prepare(`
    SELECT business_name AS businessName, representative_name AS representativeName,
      contact_email AS contactEmail, contact_phone AS contactPhone,
      bank_name AS bankName, account_holder AS accountHolder,
      account_number AS accountNumber, updated_at AS updatedAt
    FROM merchant_payment_profile WHERE id = 1
  `);

  return {
    get() {
      return selectProfile.get();
    },
    update(input) {
      const profile = normalizeProfile(input);
      db.prepare(`
        UPDATE merchant_payment_profile
        SET business_name = @businessName, representative_name = @representativeName,
          contact_email = @contactEmail, contact_phone = @contactPhone,
          bank_name = @bankName, account_holder = @accountHolder,
          account_number = @accountNumber, updated_at = CURRENT_TIMESTAMP
        WHERE id = 1
      `).run(profile);
      return selectProfile.get();
    }
  };
}

module.exports = { createMerchantPaymentProfileService, DEFAULT_PROFILE, normalizeProfile };
