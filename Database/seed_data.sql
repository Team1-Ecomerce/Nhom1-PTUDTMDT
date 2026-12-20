-- =====================================================================
-- E-PACK - PHẦN 2: seed_data.sql  (chạy SAU schema.sql)
-- Chạy:  sqlite3 epack.db < seed_data.sql
--
-- MẬT KHẨU DEMO: admin=1; brand.demo@epack.vn=Epack@2026;
-- linh@example.vn=123456; xuongin.saigon@epack.vn=Supplier@2026;
-- xuong.dongnai@example.vn=123456.
-- password_hash theo định dạng ASP.NET Core Identity PasswordHasher V3
-- (PBKDF2-HMAC-SHA256, 10.000 vòng, salt 16 byte) -> xác thực được bằng
-- PasswordHasher<TUser>.VerifyHashedPassword(...). Nếu dự án dùng BCrypt
-- hoặc cách băm khác, hãy thay giá trị cột này bằng hash tương ứng.
-- Số điện thoại, email, mã số thuế, địa chỉ là dữ liệu giả để kiểm thử.
-- =====================================================================
PRAGMA foreign_keys = ON;
BEGIN TRANSACTION;

-- ---------- 1. users: 1 admin, 2 khách B2B, 2 xưởng ----------
INSERT INTO users (id, username, email, password_hash, full_name, phone, company_name, tax_code, company_address, member_tier, role, status, created_at, updated_at) VALUES
(1, 'admin', 'admin@epack.example', 'AQAAAAEAACcQAAAAECGS0utMRAVKxWyMb78r+brq4kzggG4hz9d8y/KMMw0k59FXuRQb6EyeGDCJP/0ong==', 'Quản trị viên E-PACK', '0900000001', 'E-PACK', NULL, NULL, 'STANDARD', 'ADMIN', 'active', '2026-11-01 02:00:00', '2026-11-01 02:00:00'),
(2, 'brand.demo@epack.vn', 'brand.demo@epack.vn', 'AQAAAAEAACcQAAAAEHCzfQLc1fwBFQz6C9XgF+KTvvBDzqFINoQkSxL+J31kGzYsUqPAII9s6AZlAbCMdg==', 'Cà Phê Mộc', '0901234567', 'Cà Phê Mộc', NULL, NULL, 'STANDARD', 'CUSTOMER', 'active', '2026-12-01 09:00:00', '2026-12-01 09:00:00'),
(3, 'linh@example.vn', 'linh@example.vn', 'AQAAAAEAACcQAAAAEOvtt2cXKV+6VVSvkbDIOfSd5NT9BVsMsJb410taOQQ/ysJRTOMcaMu4Y7CgPdu1JA==', 'Linh Nguyễn', '0912345678', NULL, NULL, NULL, 'STANDARD', 'CUSTOMER', 'active', '2026-12-03 09:00:00', '2026-12-03 09:00:00'),
(4, 'xuongin.saigon@epack.vn', 'xuongin.saigon@epack.vn', 'AQAAAAEAACcQAAAAEA32dauk6Zu/eRgS12S7j9diq42hFG7W1oQfxhIJ3iezZRVfANR5wYwY2tndSUqKwA==', 'Xưởng In Tân Bình', '0907654321', 'Xưởng In Tân Bình', NULL, NULL, 'STANDARD', 'WORKSHOP', 'active', '2026-12-02 09:00:00', '2026-12-02 09:00:00'),
(5, 'xuong.dongnai@example.vn', 'xuong.dongnai@example.vn', 'AQAAAAEAACcQAAAAEMISrPo68/yIM9x0GW1ywfV5V30bWZEv98eN01sJHtjQqC2GJNjQG3dLE7VKXHO0ww==', 'Bao Bì Đồng Nai', '0987654321', 'Bao Bì Đồng Nai', NULL, NULL, 'STANDARD', 'WORKSHOP', 'active', '2026-12-04 09:00:00', '2026-12-04 09:00:00');

-- ---------- 2. user_addresses ----------
INSERT INTO user_addresses (id, user_id, recipient_name, phone, province_city, district, address_detail, is_default) VALUES
(1, 2, 'Cà Phê Mộc', '0901234567', 'TP. Hồ Chí Minh', 'Quận 7',         'Số 12 Đường Số 1, Phường Tân Phong (địa chỉ mẫu)', 1),
(2, 2, 'Cửa hàng Trà Mộc Thủ Đức',     '0900000012', 'TP. Hồ Chí Minh', 'TP. Thủ Đức',    'Số 45 Đường Số 2, Phường Linh Trung (địa chỉ mẫu)', 0),
(3, 3, 'Linh Nguyễn',                  '0912345678', 'Hà Nội',          'Quận Cầu Giấy',  'Số 8 Đường Số 3, Phường Dịch Vọng (địa chỉ mẫu)',   1);

-- ---------- 3. categories: 4 nhóm bao bì ----------
INSERT INTO categories (id, parent_id, name, slug, description, image_url, sort_order, is_active, created_at) VALUES
(1, NULL, 'Hộp giấy',  'hop-giay',  'Hộp carton, hộp cứng, hộp nắp gài in offset cho mỹ phẩm, thực phẩm, quà tặng.', '/images/categories/hop-giay.jpg',  1, 1, '2026-11-01 02:10:00'),
(2, NULL, 'Túi giấy',  'tui-giay',  'Túi giấy kraft, túi couche có quai cho thời trang, F&B, sự kiện.',              '/images/categories/tui-giay.jpg',  2, 1, '2026-11-01 02:10:00'),
(3, NULL, 'Tube giấy', 'tube-giay', 'Ống giấy tròn đựng trà, cà phê, mỹ phẩm, nến thơm.',                            '/images/categories/tube-giay.jpg', 3, 1, '2026-11-01 02:10:00'),
(4, NULL, 'Nhãn in',   'nhan-in',   'Nhãn decal giấy, decal nhựa, tem bảo hành dạng cuộn hoặc tờ.',                  '/images/categories/nhan-in.jpg',   4, 1, '2026-11-01 02:10:00');

-- ---------- 4. product_variants: 4 biến thể đại diện ----------
INSERT INTO product_variants (id, category_id, sku, name, material, dimensions_json, print_spec, min_order_qty, base_price, lead_time_days, is_active, created_at) VALUES
(1, 1, 'HG-NG-150x100x50', 'Hộp giấy nắp gài 15x10x5 cm',      'Ivory 350gsm',            '{"length_mm":150,"width_mm":100,"height_mm":50}',  'In offset 4 màu, cán màng mờ',        500,  7500, 10, 1, '2026-11-02 03:00:00'),
(2, 2, 'TG-KR-250x100x320','Túi giấy kraft quai xoắn 25x10x32 cm','Kraft nâu 150gsm',     '{"width_mm":250,"gusset_mm":100,"height_mm":320}', 'In flexo 2 màu',                      500,  6800, 8,  1, '2026-11-02 03:00:00'),
(3, 3, 'TB-D75-H150',      'Tube giấy tròn D7.5 x H15 cm',     'Lõi giấy 1.5mm bồi couche','{"diameter_mm":75,"height_mm":150}',              'In offset 4 màu, ép kim logo',        300, 14500, 14, 1, '2026-11-02 03:00:00'),
(4, 4, 'NI-DC-50x50',      'Nhãn decal giấy 5x5 cm (cuộn)',    'Decal giấy bóng',         '{"width_mm":50,"height_mm":50,"shape":"square"}',  'In kỹ thuật số 4 màu, bế demi',      1000,   450, 5,  1, '2026-11-02 03:00:00');

-- ---------- 5. variant_images ----------
INSERT INTO variant_images (id, variant_id, image_url, alt_text, is_primary, sort_order) VALUES
(1, 1, '/images/variants/hg-ng-150x100x50-1.jpg', 'Hộp giấy nắp gài - mặt trước',  1, 1),
(2, 1, '/images/variants/hg-ng-150x100x50-2.jpg', 'Hộp giấy nắp gài - trải phẳng', 0, 2),
(3, 2, '/images/variants/tg-kr-250x100x320-1.jpg','Túi giấy kraft quai xoắn',      1, 1),
(4, 3, '/images/variants/tb-d75-h150-1.jpg',      'Tube giấy tròn đựng trà',       1, 1),
(5, 4, '/images/variants/ni-dc-50x50-1.jpg',      'Nhãn decal giấy dạng cuộn',     1, 1);

-- ---------- 6. pricing_tiers: bậc giá theo số lượng ----------
INSERT INTO pricing_tiers (id, variant_id, min_qty, max_qty, unit_price) VALUES
-- Hộp giấy nắp gài
(1,  1,   500,   999,  7500),
(2,  1,  1000,  4999,  6800),
(3,  1,  5000,  9999,  6200),
(4,  1, 10000,  NULL,  5600),
-- Túi giấy kraft
(5,  2,   500,   999,  6800),
(6,  2,  1000,  4999,  6000),
(7,  2,  5000,  NULL,  5200),
-- Tube giấy
(8,  3,   300,   999, 14500),
(9,  3,  1000,  2999, 12800),
(10, 3,  3000,  NULL, 11500),
-- Nhãn in
(11, 4,  1000,  4999,   450),
(12, 4,  5000, 19999,   320),
(13, 4, 20000,  NULL,   220);

-- ---------- 7. print_workshops: 2 xưởng đối tác ----------
INSERT INTO print_workshops (id, user_id, workshop_name, contact_email, hotline, supported_categories_json, monthly_capacity, machine_specs, is_verified) VALUES
(1, 4, 'Xưởng In Tân Bình', 'xuongin.saigon@epack.vn', '0907654321', '[1,2,4]', 50000, 'Heidelberg Speedmaster CD 102 (4 màu); máy bế tự động Bobst; máy cán màng; máy dán hộp 3 điểm', 1),
(2, 5, 'Bao Bì Đồng Nai', 'xuong.dongnai@example.vn', '0987654321', '[1,2,3]', 30000, 'Komori Lithrone G40 (6 màu + UV); máy bế Eterna; dây chuyền cuộn tube giấy; máy ép kim tự động', 1);

-- ---------- 8. vouchers: 6 chương trình ----------
INSERT INTO vouchers (
    id, code, title, description, discount_type, discount_value, max_discount,
    min_order_value, min_product_lines, valid_days, total_quantity,
    remaining_quantity, max_per_user, allow_stack_with_factory_promo,
    new_customer_only, reorder_only, referral_success, starts_at, is_active
) VALUES
(1, 'WELCOME', 'WELCOME E-PACK', 'Khách hàng mới giảm 5% cho đơn hàng đầu tiên, tối đa 500.000đ.',
 'percent', 5, 500000, 0, 0, 30, 100, 99, 1, 1, 1, 0, 0, CURRENT_TIMESTAMP, 1),
(2, 'BULK3', 'BULK ORDER', 'Giảm 3% cho đơn hàng bao bì từ 10.000.000đ.',
 'percent', 3, NULL, 10000000, 0, 30, 80, 80, 2, 1, 0, 0, 0, CURRENT_TIMESTAMP, 1),
(3, 'COMBO5', 'COMBO PACKAGING', 'Giảm 5% khi đặt từ 2 dòng sản phẩm bao bì trở lên.',
 'percent', 5, NULL, 0, 2, 30, 80, 80, 2, 1, 0, 0, 0, CURRENT_TIMESTAMP, 1),
(4, 'REORDER3', 'REORDER BONUS', 'Giảm 3% dành cho khách hàng đặt lại đơn bao bì.',
 'percent', 3, NULL, 0, 0, 60, 100, 100, 2, 1, 0, 1, 0, CURRENT_TIMESTAMP, 1),
(5, 'REFER100K', 'REFER & EARN', 'Giảm 100.000đ khi bạn có lượt giới thiệu thành công.',
 'fixed', 100000, NULL, 0, 0, 30, 50, 50, 1, 1, 0, 0, 1, CURRENT_TIMESTAMP, 1),
(6, 'SEASONAL', 'SEASONAL PROMOTION', 'Ưu đãi mùa lễ hội và Tết: giảm 5%, tối đa 500.000đ.',
 'percent', 5, 500000, 0, 0, 15, 100, 100, 1, 1, 0, 0, 0, CURRENT_TIMESTAMP, 1);

-- =====================================================================
-- LUỒNG MẪU XUYÊN SUỐT (khách: Trà Mộc - user_id = 2)
-- saved_designs -> rfq_requests -> 2 rfq_quotes -> orders -> payments
-- =====================================================================

-- ---------- 9. saved_designs ----------
INSERT INTO saved_designs (id, user_id, variant_id, design_name, config_json, artwork_file_url, preview_image_url, status, created_at, updated_at) VALUES
(1, 2, 1, 'Hộp trà Ô Long Tết 2027',
 '{"size_mm":{"length":150,"width":100,"height":50},"material":"Ivory 350gsm","print":"offset 4 màu","finish":["cán màng mờ","ép kim vàng logo"],"colors":["#7A1F1F","#D4AF37"]}',
 '/uploads/designs/2/hop-tra-olong-tet-2027.pdf',
 '/uploads/designs/2/hop-tra-olong-tet-2027-preview.png',
 'submitted', '2026-12-01 02:30:00', '2026-12-02 01:45:00');

-- ---------- 10. rfq_requests ----------
INSERT INTO rfq_requests (id, rfq_code, user_id, variant_id, saved_design_id, quantity, target_unit_price, specs_json, required_delivery_date, notes, status, created_at, updated_at) VALUES
(1, 'RFQ-202612-0001', 2, 1, 1, 5000, 6000,
 '{"material":"Ivory 350gsm","print":"offset 4 màu","finish":["cán màng mờ","ép kim vàng logo"],"packing":"100 hộp/thùng"}',
 '2026-12-28',
 'Cần giao trước Tết dương lịch, ưu tiên xưởng có máy ép kim.',
 'accepted', '2026-12-02 02:00:00', '2026-12-05 03:00:00');

-- ---------- 11. rfq_quotes: 2 xưởng cùng báo giá, chọn xưởng Bình Dương ----------
INSERT INTO rfq_quotes (id, rfq_id, workshop_id, unit_price, total_price, lead_time_days, notes, is_selected, created_at) VALUES
(1, 1, 1, 6200, 31000000, 12, 'Giá đã gồm ép kim vàng. Ép kim gia công ngoài nên thời gian 12 ngày.', 0, '2026-12-03 03:10:00'),
(2, 1, 2, 5900, 29500000, 15, 'Ép kim làm tại xưởng. Miễn phí bản in mẫu trước khi chạy hàng loạt.',  1, '2026-12-03 08:25:00');

-- ---------- 12. orders: đơn theo báo giá đã chọn, dùng voucher WELCOME ----------
-- subtotal 29.500.000 - giảm 500.000 (5%, trần 500.000) + ship 300.000 = 29.300.000
-- đặt cọc 50% = 14.650.000
INSERT INTO orders (id, order_code, user_id, workshop_id, rfq_id, rfq_quote_id, shipping_address_id, voucher_id, subtotal, discount_amount, shipping_fee, total_amount, deposit_amount, status, payment_status, notes, created_at, updated_at) VALUES
(1, 'EP-202612-0001', 2, 2, 1, 2, 1, 1, 29500000, 500000, 300000, 29300000, 14650000,
 'in_production', 'deposit_paid', 'Đơn tạo từ RFQ-202612-0001, xưởng Đồng Nai sản xuất.',
 '2026-12-05 03:00:00', '2026-12-05 04:20:00');

-- ---------- 13. order_items ----------
INSERT INTO order_items (id, order_id, variant_id, saved_design_id, quantity, unit_price, line_total) VALUES
(1, 1, 1, 1, 5000, 5900, 29500000);

-- ---------- 14. payments: đặt cọc 50% ----------
INSERT INTO payments (id, order_id, payment_code, method, payment_type, amount, status, transaction_ref, vnpay_txn_ref, paid_at, created_at) VALUES
(1, 1, 'PAY-202612-0001', 'bank_transfer', 'deposit', 14650000, 'success', 'FT26339000001', NULL, '2026-12-05 04:15:00', '2026-12-05 03:05:00');

-- ---------- 15. voucher_usages (khớp với remaining_quantity = 99 của WELCOME) ----------
INSERT INTO voucher_usages (id, voucher_id, user_id, order_id, used_at) VALUES
(1, 1, 2, 1, '2026-12-05 03:00:00');

-- ---------- 16. blog_posts ----------
INSERT INTO blog_posts (id, author_id, title, slug, topic_tag, content_html, dieline_sample_url, view_count, created_at) VALUES
(1, 1, 'Hướng dẫn chuẩn bị file in hộp giấy: bleed, vùng an toàn và hệ màu CMYK',
 'huong-dan-chuan-bi-file-in-hop-giay', 'file-in',
 '<h2>1. Chừa bleed 3mm</h2><p>Mọi mép cắt cần chừa tràn lề tối thiểu 3mm để tránh hở trắng sau khi bế.</p><h2>2. Vùng an toàn</h2><p>Chữ và logo đặt cách đường bế ít nhất 4mm.</p><h2>3. Hệ màu</h2><p>Xuất file CMYK, ảnh 300dpi, chữ chuyển outline.</p>',
 '/downloads/dielines/hop-nap-gai-150x100x50.pdf', 1240, '2026-11-15 02:00:00'),
(2, 1, 'Chọn định lượng giấy kraft cho túi giấy: 120, 150 hay 180gsm?',
 'chon-dinh-luong-giay-kraft-cho-tui-giay', 'chat-lieu',
 '<p>Túi đựng dưới 2kg nên dùng kraft 120-150gsm; trên 2kg nên chọn 180gsm và gia cố đáy bằng carton.</p>',
 '/downloads/dielines/tui-kraft-250x100x320.pdf', 860, '2026-11-22 02:00:00'),
(3, 1, 'Khuôn bế mẫu cho tube giấy tròn và cách tính chu vi nhãn bọc',
 'khuon-be-mau-tube-giay-tron', 'khuon-be',
 '<p>Chiều dài nhãn bọc = π × đường kính ngoài + 5mm phần chồng mí. Tải file khuôn bế mẫu bên dưới.</p>',
 '/downloads/dielines/tube-d75-h150.pdf', 415, '2026-12-01 02:00:00');

COMMIT;
