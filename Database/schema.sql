-- =====================================================================
-- E-PACK - Nền tảng bao bì B2B
-- PHẦN 1: schema.sql  (SQLite 3.35+; 16 bảng + index)
-- Chạy:  sqlite3 epack.db < schema.sql
-- Quy ước:
--   * Khóa chính : INTEGER PRIMARY KEY AUTOINCREMENT
--   * ENUM       : TEXT + CHECK (col IN (...))
--   * JSON       : TEXT + CHECK (json_valid(col))
--   * Tiền tệ    : NUMERIC (đơn vị VND)
--   * Boolean    : INTEGER 0/1
--   * Ngày giờ   : TEXT 'YYYY-MM-DD HH:MM:SS' (UTC) - EF Core đọc thành DateTime
--   * Role user  : CUSTOMER / WORKSHOP / ADMIN (uppercase)
-- =====================================================================
PRAGMA foreign_keys = ON;

-- Xóa theo thứ tự bảng con -> bảng cha để chạy lại file nhiều lần không lỗi
DROP TABLE IF EXISTS blog_posts;
DROP TABLE IF EXISTS voucher_usages;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS vouchers;
DROP TABLE IF EXISTS rfq_quotes;
DROP TABLE IF EXISTS rfq_requests;
DROP TABLE IF EXISTS print_workshops;
DROP TABLE IF EXISTS saved_designs;
DROP TABLE IF EXISTS pricing_tiers;
DROP TABLE IF EXISTS variant_images;
DROP TABLE IF EXISTS product_variants;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS user_addresses;
DROP TABLE IF EXISTS users;

-- ---------------------------------------------------------------------
-- 1. users - Tài khoản (admin / khách hàng B2B / xưởng in)
-- ---------------------------------------------------------------------
CREATE TABLE users (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    username        TEXT    NOT NULL UNIQUE,
    email           TEXT    NOT NULL UNIQUE,
    password_hash   TEXT    NOT NULL,
    full_name       TEXT    NOT NULL,
    phone           TEXT,
    company_name    TEXT,
    tax_code        TEXT,
    company_address TEXT,
    member_tier     TEXT    NOT NULL DEFAULT 'STANDARD',
    role            TEXT    NOT NULL DEFAULT 'CUSTOMER'
                    CHECK (role IN ('CUSTOMER', 'WORKSHOP', 'ADMIN')),
    status          TEXT    NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active', 'inactive', 'banned')),
    created_at      TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------
-- 2. user_addresses - Sổ địa chỉ nhận hàng (đã sửa lỗi lặp cột của users)
-- ---------------------------------------------------------------------
CREATE TABLE user_addresses (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id        INTEGER NOT NULL,
    recipient_name TEXT    NOT NULL,
    phone          TEXT    NOT NULL,
    province_city  TEXT    NOT NULL,
    district       TEXT    NOT NULL,
    address_detail TEXT    NOT NULL,
    is_default     INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- 3. categories - Nhóm bao bì
-- ---------------------------------------------------------------------
CREATE TABLE categories (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id   INTEGER,
    name        TEXT    NOT NULL,
    slug        TEXT    NOT NULL UNIQUE,
    description TEXT,
    image_url   TEXT,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at  TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (parent_id) REFERENCES categories (id) ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- 4. product_variants - Biến thể sản phẩm (quy cách cụ thể)
-- ---------------------------------------------------------------------
CREATE TABLE product_variants (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id     INTEGER NOT NULL,
    sku             TEXT    NOT NULL UNIQUE,
    name            TEXT    NOT NULL,
    material        TEXT,
    dimensions_json TEXT    CHECK (dimensions_json IS NULL OR json_valid(dimensions_json)),
    print_spec      TEXT,
    min_order_qty   INTEGER NOT NULL DEFAULT 100 CHECK (min_order_qty > 0),
    base_price      NUMERIC NOT NULL CHECK (base_price >= 0),
    lead_time_days  INTEGER NOT NULL DEFAULT 7 CHECK (lead_time_days > 0),
    is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at      TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------
-- 5. variant_images - Ảnh của biến thể
-- ---------------------------------------------------------------------
CREATE TABLE variant_images (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    variant_id INTEGER NOT NULL,
    image_url  TEXT    NOT NULL,
    alt_text   TEXT,
    is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- 6. pricing_tiers - Bậc giá theo số lượng (max_qty NULL = không giới hạn)
-- ---------------------------------------------------------------------
CREATE TABLE pricing_tiers (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    variant_id INTEGER NOT NULL,
    min_qty    INTEGER NOT NULL CHECK (min_qty > 0),
    max_qty    INTEGER,
    unit_price NUMERIC NOT NULL CHECK (unit_price >= 0),
    CHECK (max_qty IS NULL OR max_qty >= min_qty),
    UNIQUE (variant_id, min_qty),
    FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- 7. saved_designs - Thiết kế khách đã lưu
-- ---------------------------------------------------------------------
CREATE TABLE saved_designs (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id           INTEGER NOT NULL,
    variant_id        INTEGER NOT NULL,
    design_name       TEXT    NOT NULL,
    config_json       TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(config_json)),
    artwork_file_url  TEXT,
    preview_image_url TEXT,
    status            TEXT    NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft', 'submitted', 'approved', 'archived')),
    preflight_status  TEXT    NOT NULL DEFAULT 'pending'
                      CHECK (preflight_status IN ('pending', 'passed', 'failed', 'review_required')),
    created_at        TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id)    REFERENCES users (id)            ON DELETE CASCADE,
    FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------
-- 8. print_workshops - Hồ sơ năng lực xưởng in (1 user xưởng = 1 hồ sơ)
-- ---------------------------------------------------------------------
CREATE TABLE print_workshops (
    id                        INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id                   INTEGER NOT NULL UNIQUE,
    workshop_name             TEXT    NOT NULL,
    contact_email             TEXT    NOT NULL,
    hotline                   TEXT    NOT NULL,
    supported_categories_json TEXT    NOT NULL DEFAULT '[]'
                              CHECK (json_valid(supported_categories_json)),
    monthly_capacity          INTEGER NOT NULL DEFAULT 0 CHECK (monthly_capacity >= 0),
    machine_specs             TEXT,
    is_verified               INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1)),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- 9. rfq_requests - Yêu cầu báo giá của khách
-- ---------------------------------------------------------------------
CREATE TABLE rfq_requests (
    id                     INTEGER PRIMARY KEY AUTOINCREMENT,
    rfq_code               TEXT    NOT NULL UNIQUE,
    user_id                INTEGER NOT NULL,
    variant_id             INTEGER,
    saved_design_id        INTEGER,
    quantity               INTEGER NOT NULL CHECK (quantity > 0),
    target_unit_price      NUMERIC CHECK (target_unit_price IS NULL OR target_unit_price >= 0),
    specs_json             TEXT    CHECK (specs_json IS NULL OR json_valid(specs_json)),
    required_delivery_date TEXT,
    notes                  TEXT,
    status                 TEXT    NOT NULL DEFAULT 'open'
                           CHECK (status IN ('open', 'quoted', 'accepted', 'cancelled', 'expired')),
    created_at             TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at             TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id)         REFERENCES users (id)            ON DELETE CASCADE,
    FOREIGN KEY (variant_id)      REFERENCES product_variants (id) ON DELETE SET NULL,
    FOREIGN KEY (saved_design_id) REFERENCES saved_designs (id)    ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- 10. rfq_quotes - Báo giá cạnh tranh của các xưởng cho 1 RFQ
-- ---------------------------------------------------------------------
CREATE TABLE rfq_quotes (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    rfq_id         INTEGER NOT NULL,
    workshop_id    INTEGER NOT NULL,
    unit_price     NUMERIC NOT NULL CHECK (unit_price >= 0),
    total_price    NUMERIC NOT NULL CHECK (total_price >= 0),
    lead_time_days INTEGER NOT NULL CHECK (lead_time_days > 0),
    notes          TEXT,
    is_selected    INTEGER NOT NULL DEFAULT 0 CHECK (is_selected IN (0, 1)),
    created_at     TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (rfq_id, workshop_id),               -- mỗi xưởng 1 báo giá cho 1 RFQ
    FOREIGN KEY (rfq_id)      REFERENCES rfq_requests (id)    ON DELETE CASCADE,
    FOREIGN KEY (workshop_id) REFERENCES print_workshops (id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- 11. vouchers - Chương trình khuyến mãi
--     Campaign fields use snake_case equivalents of the frontend camelCase contract.
-- ---------------------------------------------------------------------
CREATE TABLE vouchers (
    id                             INTEGER PRIMARY KEY AUTOINCREMENT,
    code                           TEXT    NOT NULL UNIQUE,
    title                          TEXT    NOT NULL,
    description                    TEXT    NOT NULL,
    discount_type                  TEXT    NOT NULL DEFAULT 'percent'
                                   CHECK (discount_type IN ('percent', 'fixed')),
    discount_value                 NUMERIC NOT NULL CHECK (discount_value > 0),
    max_discount                   NUMERIC CHECK (max_discount IS NULL OR max_discount >= 0),
    min_order_value                NUMERIC NOT NULL DEFAULT 0 CHECK (min_order_value >= 0),
    min_product_lines              INTEGER NOT NULL DEFAULT 0 CHECK (min_product_lines >= 0),
    valid_days                     INTEGER NOT NULL DEFAULT 30 CHECK (valid_days > 0),
    total_quantity                 INTEGER CHECK (total_quantity IS NULL OR total_quantity >= 0),
    remaining_quantity             INTEGER CHECK (remaining_quantity IS NULL OR remaining_quantity >= 0),
    max_per_user                   INTEGER NOT NULL DEFAULT 1 CHECK (max_per_user >= 1),
    allow_stack_with_factory_promo INTEGER NOT NULL DEFAULT 1
                                   CHECK (allow_stack_with_factory_promo IN (0, 1)),
    new_customer_only              INTEGER NOT NULL DEFAULT 0 CHECK (new_customer_only IN (0, 1)),
    reorder_only                   INTEGER NOT NULL DEFAULT 0 CHECK (reorder_only IN (0, 1)),
    referral_success               INTEGER NOT NULL DEFAULT 0 CHECK (referral_success IN (0, 1)),
    starts_at                      TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    is_active                      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    CHECK (discount_type <> 'percent' OR discount_value <= 100),
    CHECK (total_quantity IS NULL OR remaining_quantity IS NULL
           OR remaining_quantity <= total_quantity)
);

-- ---------------------------------------------------------------------
-- 12. orders - Đơn hàng (đã chọn xưởng sản xuất)
-- ---------------------------------------------------------------------
CREATE TABLE orders (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    order_code          TEXT    NOT NULL UNIQUE,
    user_id             INTEGER NOT NULL,
    workshop_id         INTEGER,
    rfq_id              INTEGER,
    rfq_quote_id        INTEGER,
    shipping_address_id INTEGER,
    voucher_id          INTEGER,
    subtotal            NUMERIC NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
    discount_amount     NUMERIC NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    shipping_fee        NUMERIC NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
    total_amount        NUMERIC NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    deposit_amount      NUMERIC NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
    status              TEXT    NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'confirmed', 'in_production',
                                          'shipping', 'completed', 'cancelled')),
    payment_status      TEXT    NOT NULL DEFAULT 'unpaid'
                        CHECK (payment_status IN ('unpaid', 'deposit_paid', 'paid', 'refunded')),
    notes               TEXT,
    created_at          TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (total_amount = subtotal - discount_amount + shipping_fee),
    CHECK (deposit_amount <= total_amount),
    FOREIGN KEY (user_id)             REFERENCES users (id)           ON DELETE RESTRICT,
    FOREIGN KEY (workshop_id)         REFERENCES print_workshops (id) ON DELETE SET NULL,
    FOREIGN KEY (rfq_id)              REFERENCES rfq_requests (id)    ON DELETE SET NULL,
    FOREIGN KEY (rfq_quote_id)        REFERENCES rfq_quotes (id)      ON DELETE SET NULL,
    FOREIGN KEY (shipping_address_id) REFERENCES user_addresses (id)  ON DELETE SET NULL,
    FOREIGN KEY (voucher_id)          REFERENCES vouchers (id)        ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- 13. order_items - Dòng sản phẩm trong đơn
-- ---------------------------------------------------------------------
CREATE TABLE order_items (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id        INTEGER NOT NULL,
    variant_id      INTEGER NOT NULL,
    saved_design_id INTEGER,
    quantity        INTEGER NOT NULL CHECK (quantity > 0),
    unit_price      NUMERIC NOT NULL CHECK (unit_price >= 0),
    line_total      NUMERIC NOT NULL CHECK (line_total >= 0),
    CHECK (line_total = quantity * unit_price),
    FOREIGN KEY (order_id)        REFERENCES orders (id)           ON DELETE CASCADE,
    FOREIGN KEY (variant_id)      REFERENCES product_variants (id) ON DELETE RESTRICT,
    FOREIGN KEY (saved_design_id) REFERENCES saved_designs (id)    ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- 14. payments - Thanh toán (đặt cọc / thanh toán nốt / hoàn tiền)
-- ---------------------------------------------------------------------
CREATE TABLE payments (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id        INTEGER NOT NULL,
    payment_code    TEXT    NOT NULL UNIQUE,
    method          TEXT    NOT NULL DEFAULT 'bank_transfer'
                    CHECK (method IN ('bank_transfer', 'vnpay', 'momo', 'cod')),
    payment_type    TEXT    NOT NULL DEFAULT 'deposit'
                    CHECK (payment_type IN ('deposit', 'balance', 'full', 'refund')),
    amount          NUMERIC NOT NULL CHECK (amount > 0),
    status          TEXT    NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'success', 'failed', 'refunded')),
    transaction_ref TEXT,
    vnpay_txn_ref   TEXT,
    paid_at         TEXT,
    created_at      TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- 15. voucher_usages - Lượt dùng voucher của từng user (1 đơn = 1 voucher)
-- ---------------------------------------------------------------------
CREATE TABLE voucher_usages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    voucher_id INTEGER NOT NULL,
    user_id    INTEGER NOT NULL,
    order_id   INTEGER NOT NULL UNIQUE,
    used_at    TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (voucher_id) REFERENCES vouchers (id) ON DELETE CASCADE,
    FOREIGN KEY (user_id)    REFERENCES users (id)    ON DELETE CASCADE,
    FOREIGN KEY (order_id)   REFERENCES orders (id)   ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- 16. blog_posts - Cẩm nang kỹ thuật in ấn & file khuôn bế mẫu
-- ---------------------------------------------------------------------
CREATE TABLE blog_posts (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    author_id          INTEGER NOT NULL,
    title              TEXT    NOT NULL,
    slug               TEXT    NOT NULL UNIQUE,
    topic_tag          TEXT,
    content_html       TEXT    NOT NULL,
    dieline_sample_url TEXT,
    view_count         INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
    created_at         TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (author_id) REFERENCES users (id) ON DELETE RESTRICT
);

-- =====================================================================
-- INDEX (khóa ngoại + cột hay lọc/sắp xếp)
-- =====================================================================
CREATE INDEX idx_users_role                 ON users (role);
CREATE INDEX idx_user_addresses_user        ON user_addresses (user_id);
-- Mỗi user chỉ có tối đa 1 địa chỉ mặc định
CREATE UNIQUE INDEX uq_user_addresses_default ON user_addresses (user_id) WHERE is_default = 1;

CREATE INDEX idx_categories_parent          ON categories (parent_id);
CREATE INDEX idx_variants_category          ON product_variants (category_id);
CREATE INDEX idx_variant_images_variant     ON variant_images (variant_id);
CREATE INDEX idx_pricing_tiers_variant      ON pricing_tiers (variant_id, min_qty);

CREATE INDEX idx_saved_designs_user         ON saved_designs (user_id);
CREATE INDEX idx_saved_designs_variant      ON saved_designs (variant_id);

CREATE INDEX idx_rfq_requests_user          ON rfq_requests (user_id);
CREATE INDEX idx_rfq_requests_status        ON rfq_requests (status);
CREATE INDEX idx_rfq_requests_variant       ON rfq_requests (variant_id);
CREATE INDEX idx_rfq_requests_design        ON rfq_requests (saved_design_id);

CREATE INDEX idx_rfq_quotes_rfq             ON rfq_quotes (rfq_id);
CREATE INDEX idx_rfq_quotes_workshop        ON rfq_quotes (workshop_id);
-- Mỗi RFQ chỉ có tối đa 1 báo giá được chọn
CREATE UNIQUE INDEX uq_rfq_quotes_selected  ON rfq_quotes (rfq_id) WHERE is_selected = 1;

CREATE INDEX idx_orders_user                ON orders (user_id);
CREATE INDEX idx_orders_workshop            ON orders (workshop_id);
CREATE INDEX idx_orders_rfq                 ON orders (rfq_id);
CREATE INDEX idx_orders_voucher             ON orders (voucher_id);
CREATE INDEX idx_orders_status_created      ON orders (status, created_at);
CREATE INDEX idx_orders_created             ON orders (created_at);

CREATE INDEX idx_order_items_order          ON order_items (order_id);
CREATE INDEX idx_order_items_variant        ON order_items (variant_id);

CREATE INDEX idx_payments_order             ON payments (order_id);
CREATE INDEX idx_payments_status            ON payments (status);

CREATE INDEX idx_voucher_usages_voucher_user ON voucher_usages (voucher_id, user_id);
CREATE INDEX idx_voucher_usages_user        ON voucher_usages (user_id);

CREATE INDEX idx_blog_posts_author          ON blog_posts (author_id);
CREATE INDEX idx_blog_posts_topic           ON blog_posts (topic_tag);
CREATE INDEX idx_blog_posts_created         ON blog_posts (created_at);
