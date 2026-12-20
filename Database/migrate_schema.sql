-- One-time migration for the existing 16-table Database/epack.db.
-- Back up the database before running:
--   sqlite3 Database/epack.db < Database/migrate_schema.sql
PRAGMA foreign_keys = OFF;
BEGIN TRANSACTION;

CREATE TABLE users_new (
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

INSERT INTO users_new (
    id, username, email, password_hash, full_name, phone, company_name,
    tax_code, company_address, member_tier, role, status, created_at, updated_at
)
SELECT
    id,
    CASE id
        WHEN 2 THEN 'brand.demo@epack.vn'
        WHEN 3 THEN 'linh@example.vn'
        WHEN 4 THEN 'xuongin.saigon@epack.vn'
        WHEN 5 THEN 'xuong.dongnai@example.vn'
        ELSE username
    END,
    CASE id
        WHEN 2 THEN 'brand.demo@epack.vn'
        WHEN 3 THEN 'linh@example.vn'
        WHEN 4 THEN 'xuongin.saigon@epack.vn'
        WHEN 5 THEN 'xuong.dongnai@example.vn'
        ELSE email
    END,
    CASE id
        WHEN 2 THEN 'AQAAAAEAACcQAAAAEHCzfQLc1fwBFQz6C9XgF+KTvvBDzqFINoQkSxL+J31kGzYsUqPAII9s6AZlAbCMdg=='
        WHEN 3 THEN 'AQAAAAEAACcQAAAAEOvtt2cXKV+6VVSvkbDIOfSd5NT9BVsMsJb410taOQQ/ysJRTOMcaMu4Y7CgPdu1JA=='
        WHEN 4 THEN 'AQAAAAEAACcQAAAAEA32dauk6Zu/eRgS12S7j9diq42hFG7W1oQfxhIJ3iezZRVfANR5wYwY2tndSUqKwA=='
        WHEN 5 THEN 'AQAAAAEAACcQAAAAEMISrPo68/yIM9x0GW1ywfV5V30bWZEv98eN01sJHtjQqC2GJNjQG3dLE7VKXHO0ww=='
        ELSE password_hash
    END,
    CASE id
        WHEN 2 THEN 'Cà Phê Mộc'
        WHEN 3 THEN 'Linh Nguyễn'
        WHEN 4 THEN 'Xưởng In Tân Bình'
        WHEN 5 THEN 'Bao Bì Đồng Nai'
        ELSE full_name
    END,
    CASE id
        WHEN 2 THEN '0901234567'
        WHEN 3 THEN '0912345678'
        WHEN 4 THEN '0907654321'
        WHEN 5 THEN '0987654321'
        ELSE phone
    END,
    CASE id
        WHEN 2 THEN 'Cà Phê Mộc'
        WHEN 3 THEN NULL
        WHEN 4 THEN 'Xưởng In Tân Bình'
        WHEN 5 THEN 'Bao Bì Đồng Nai'
        ELSE company_name
    END,
    CASE WHEN id IN (2, 3, 4, 5) THEN NULL ELSE tax_code END,
    NULL,
    'STANDARD',
    CASE
        WHEN id IN (4, 5) THEN 'WORKSHOP'
        WHEN id = 1 THEN 'ADMIN'
        ELSE 'CUSTOMER'
    END,
    status, created_at, updated_at
FROM users;

DROP TABLE users;
ALTER TABLE users_new RENAME TO users;
CREATE INDEX idx_users_role ON users (role);

ALTER TABLE print_workshops ADD COLUMN contact_email TEXT NOT NULL DEFAULT '';
ALTER TABLE print_workshops ADD COLUMN hotline TEXT NOT NULL DEFAULT '';
UPDATE print_workshops
SET contact_email = (SELECT email FROM users WHERE users.id = print_workshops.user_id),
    hotline = (SELECT phone FROM users WHERE users.id = print_workshops.user_id);

ALTER TABLE saved_designs
    ADD COLUMN preflight_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (preflight_status IN ('pending', 'passed', 'failed', 'review_required'));

ALTER TABLE payments ADD COLUMN vnpay_txn_ref TEXT;

CREATE TABLE vouchers_new (
    id                         INTEGER PRIMARY KEY AUTOINCREMENT,
    code                       TEXT    NOT NULL UNIQUE,
    title                      TEXT    NOT NULL,
    description                TEXT    NOT NULL,
    discount_type              TEXT    NOT NULL DEFAULT 'percent'
                               CHECK (discount_type IN ('percent', 'fixed')),
    discount_value             NUMERIC NOT NULL CHECK (discount_value > 0),
    max_discount               NUMERIC CHECK (max_discount IS NULL OR max_discount >= 0),
    min_order_value            NUMERIC NOT NULL DEFAULT 0 CHECK (min_order_value >= 0),
    min_product_lines          INTEGER NOT NULL DEFAULT 0 CHECK (min_product_lines >= 0),
    valid_days                 INTEGER NOT NULL DEFAULT 30 CHECK (valid_days > 0),
    total_quantity             INTEGER CHECK (total_quantity IS NULL OR total_quantity >= 0),
    remaining_quantity         INTEGER CHECK (remaining_quantity IS NULL OR remaining_quantity >= 0),
    max_per_user               INTEGER NOT NULL DEFAULT 1 CHECK (max_per_user >= 1),
    allow_stack_with_factory_promo INTEGER NOT NULL DEFAULT 1
                               CHECK (allow_stack_with_factory_promo IN (0, 1)),
    new_customer_only          INTEGER NOT NULL DEFAULT 0 CHECK (new_customer_only IN (0, 1)),
    reorder_only               INTEGER NOT NULL DEFAULT 0 CHECK (reorder_only IN (0, 1)),
    referral_success           INTEGER NOT NULL DEFAULT 0 CHECK (referral_success IN (0, 1)),
    starts_at                  TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    is_active                  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    CHECK (discount_type <> 'percent' OR discount_value <= 100),
    CHECK (total_quantity IS NULL OR remaining_quantity IS NULL
           OR remaining_quantity <= total_quantity)
);

INSERT INTO vouchers_new (
    id, code, title, description, discount_type, discount_value, max_discount,
    min_order_value, min_product_lines, valid_days, total_quantity,
    remaining_quantity, max_per_user, allow_stack_with_factory_promo,
    new_customer_only, reorder_only, referral_success, starts_at, is_active
) VALUES
(1, 'WELCOME', 'WELCOME E-PACK',
 'Khách hàng mới giảm 5% cho đơn hàng đầu tiên, tối đa 500.000đ.',
 'percent', 5, 500000, 0, 0, 30, 100, 99, 1, 1, 1, 0, 0, CURRENT_TIMESTAMP, 1),
(2, 'BULK3', 'BULK ORDER',
 'Giảm 3% cho đơn hàng bao bì từ 10.000.000đ.',
 'percent', 3, NULL, 10000000, 0, 30, 80, 80, 2, 1, 0, 0, 0, CURRENT_TIMESTAMP, 1),
(3, 'COMBO5', 'COMBO PACKAGING',
 'Giảm 5% khi đặt từ 2 dòng sản phẩm bao bì trở lên.',
 'percent', 5, NULL, 0, 2, 30, 80, 80, 2, 1, 0, 0, 0, CURRENT_TIMESTAMP, 1),
(4, 'REORDER3', 'REORDER BONUS',
 'Giảm 3% dành cho khách hàng đặt lại đơn bao bì.',
 'percent', 3, NULL, 0, 0, 60, 100, 100, 2, 1, 0, 1, 0, CURRENT_TIMESTAMP, 1),
(5, 'REFER100K', 'REFER & EARN',
 'Giảm 100.000đ khi bạn có lượt giới thiệu thành công.',
 'fixed', 100000, NULL, 0, 0, 30, 50, 50, 1, 1, 0, 0, 1, CURRENT_TIMESTAMP, 1),
(6, 'SEASONAL', 'SEASONAL PROMOTION',
 'Ưu đãi mùa lễ hội và Tết: giảm 5%, tối đa 500.000đ.',
 'percent', 5, 500000, 0, 0, 15, 100, 100, 1, 1, 0, 0, 0, CURRENT_TIMESTAMP, 1);

DROP TABLE vouchers;
ALTER TABLE vouchers_new RENAME TO vouchers;

UPDATE print_workshops
SET workshop_name = CASE id
        WHEN 1 THEN 'Xưởng In Tân Bình'
        WHEN 2 THEN 'Bao Bì Đồng Nai'
        ELSE workshop_name
    END,
    monthly_capacity = CASE id WHEN 1 THEN 50000 WHEN 2 THEN 30000 ELSE monthly_capacity END;

UPDATE orders
SET discount_amount = 500000,
    total_amount = subtotal - 500000 + shipping_fee,
    deposit_amount = (subtotal - 500000 + shipping_fee) / 2
WHERE voucher_id = 1;
UPDATE payments
SET amount = (SELECT deposit_amount FROM orders WHERE orders.id = payments.order_id)
WHERE order_id IN (SELECT id FROM orders WHERE voucher_id = 1)
  AND payment_type = 'deposit'
  AND status = 'success';

COMMIT;
PRAGMA foreign_keys = ON;
