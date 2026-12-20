-- =====================================================================
-- E-PACK - PHẦN 3: test_queries.sql  (chạy SAU schema.sql và seed_data.sql)
-- Chạy:  sqlite3 -header -column epack.db < test_queries.sql
-- Tham số đầu vào nằm trong CTE "params" ở đầu mỗi câu -> khi đưa vào
-- ASP.NET Core chỉ cần thay bằng tham số (@rfqId, @userId, ...).
-- =====================================================================
PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------
-- Q1. Bảng so sánh báo giá của các xưởng cho 1 RFQ
-- Kỳ vọng (seed): 2 dòng; Đồng Nai hạng 1 (5.900đ, 15 ngày, ĐÃ CHỌN),
--                 Tân Bình hạng 2 (6.200đ, 12 ngày, chênh +1.500.000đ).
-- ---------------------------------------------------------------------
WITH params AS (SELECT 1 AS rfq_id)
SELECT
    r.rfq_code,
    r.quantity,
    r.target_unit_price                                   AS gia_muc_tieu,
    w.workshop_name                                       AS xuong,
    w.is_verified                                         AS da_xac_minh,
    q.unit_price                                          AS don_gia,
    q.total_price                                         AS tong_gia,
    q.lead_time_days                                      AS so_ngay_san_xuat,
    RANK() OVER (ORDER BY q.total_price)                  AS hang_gia,
    RANK() OVER (ORDER BY q.lead_time_days)               AS hang_thoi_gian,
    q.total_price - MIN(q.total_price) OVER ()            AS chenh_so_voi_re_nhat,
    CASE WHEN q.unit_price <= r.target_unit_price
         THEN 'Đạt' ELSE 'Vượt' END                       AS so_voi_gia_muc_tieu,
    CASE q.is_selected WHEN 1 THEN 'ĐÃ CHỌN' ELSE '' END  AS trang_thai
FROM rfq_quotes q
JOIN rfq_requests    r ON r.id = q.rfq_id
JOIN print_workshops w ON w.id = q.workshop_id
JOIN params          p ON p.rfq_id = q.rfq_id
ORDER BY q.total_price, q.lead_time_days;

-- ---------------------------------------------------------------------
-- Q2. Admin Dashboard - Doanh thu theo tháng (không tính đơn đã hủy)
-- Kỳ vọng (seed): 2026-12 | 1 đơn | doanh thu 29.300.000 | giảm giá 500.000
--                 | đã thu 14.650.000 | còn phải thu 14.650.000.
-- ---------------------------------------------------------------------
WITH paid AS (
    SELECT order_id,
           SUM(CASE WHEN payment_type = 'refund' THEN -amount ELSE amount END) AS paid_amount
    FROM payments
    WHERE status = 'success'
    GROUP BY order_id
)
SELECT
    strftime('%Y-%m', o.created_at)                    AS thang,
    COUNT(*)                                           AS so_don,
    SUM(o.subtotal)                                    AS tien_hang,
    SUM(o.discount_amount)                             AS tong_giam_gia,
    SUM(o.total_amount)                                AS doanh_thu,
    SUM(COALESCE(p.paid_amount, 0))                    AS da_thu,
    SUM(o.total_amount - COALESCE(p.paid_amount, 0))   AS con_phai_thu
FROM orders o
LEFT JOIN paid p ON p.order_id = o.id
WHERE o.status <> 'cancelled'
GROUP BY strftime('%Y-%m', o.created_at)
ORDER BY thang DESC;

-- ---------------------------------------------------------------------
-- Q3. Admin Dashboard - Top 5 sản phẩm bán chạy trong 1 tháng
-- Kỳ vọng (seed): 1 dòng - Hộp giấy nắp gài 15x10x5 cm | 5.000 cái | 29.500.000.
-- ---------------------------------------------------------------------
WITH params AS (SELECT '2026-12' AS thang)
SELECT
    c.name               AS nhom_bao_bi,
    v.sku,
    v.name               AS san_pham,
    COUNT(DISTINCT o.id) AS so_don,
    SUM(oi.quantity)     AS tong_so_luong,
    SUM(oi.line_total)   AS doanh_thu
FROM order_items oi
JOIN orders           o ON o.id = oi.order_id
JOIN product_variants v ON v.id = oi.variant_id
JOIN categories       c ON c.id = v.category_id
JOIN params           p ON strftime('%Y-%m', o.created_at) = p.thang
WHERE o.status <> 'cancelled'
GROUP BY v.id
ORDER BY doanh_thu DESC, tong_so_luong DESC
LIMIT 5;

-- ---------------------------------------------------------------------
-- Q4. Số lượt voucher còn lại của một user (và voucher nào còn dùng được)
-- Kỳ vọng (seed, user_id = 2): WELCOME đã dùng 1/1 -> còn 0 lượt, 'Hết lượt
--   của user'; 5 voucher còn lại 'Dùng được' với số lượng hữu hạn.
-- ---------------------------------------------------------------------
WITH params AS (SELECT 2 AS user_id)
SELECT
    v.code,
    v.title,
    v.max_per_user                                         AS toi_da_moi_user,
    COUNT(vu.id)                                           AS user_da_dung,
    MAX(v.max_per_user - COUNT(vu.id), 0)                  AS user_con_lai,
    v.remaining_quantity                                   AS he_thong_con_lai,
    CASE
        WHEN v.is_active = 0                               THEN 'Ngừng áp dụng'
        WHEN v.remaining_quantity = 0                      THEN 'Hết voucher'
        WHEN COUNT(vu.id) >= v.max_per_user                THEN 'Hết lượt của user'
        ELSE 'Dùng được'
    END                                                    AS trang_thai
FROM vouchers v
CROSS JOIN params p
LEFT JOIN voucher_usages vu
       ON vu.voucher_id = v.id AND vu.user_id = p.user_id
GROUP BY v.id
ORDER BY v.id;

-- ---------------------------------------------------------------------
-- Q5. Truy vết luồng thiết kế -> RFQ -> báo giá được chọn -> đơn hàng -> cọc,
--     đồng thời đối soát các quy tắc nghiệp vụ của đơn.
-- Kỳ vọng (seed): 1 dòng EP-202612-0001; da_thu 14.650.000; ty_le_da_thu 50.0;
--   cả 4 cột kiểm tra đều = 'OK'.
-- ---------------------------------------------------------------------
WITH params AS (SELECT 'EP-202612-0001' AS order_code),
paid AS (
    SELECT order_id,
           SUM(CASE WHEN payment_type = 'refund' THEN -amount ELSE amount END) AS paid_amount
    FROM payments
    WHERE status = 'success'
    GROUP BY order_id
),
items AS (
    SELECT order_id, SUM(line_total) AS items_total, COUNT(*) AS so_dong_san_pham
    FROM order_items
    GROUP BY order_id
)
SELECT
    o.order_code,
    u.company_name                                        AS khach_hang,
    d.design_name                                         AS thiet_ke,
    r.rfq_code,
    w.workshop_name                                       AS xuong_san_xuat,
    vc.code                                               AS voucher,
    o.subtotal,
    o.discount_amount,
    o.shipping_fee,
    o.total_amount,
    o.deposit_amount,
    COALESCE(p.paid_amount, 0)                            AS da_thu,
    o.total_amount - COALESCE(p.paid_amount, 0)           AS con_no,
    ROUND(100.0 * COALESCE(p.paid_amount, 0) / o.total_amount, 1) AS ty_le_da_thu,
    o.status,
    o.payment_status,
    CASE WHEN i.items_total = o.subtotal
         THEN 'OK' ELSE 'SAI' END                         AS kt_tien_hang_khop_dong_sp,
    CASE WHEN q.is_selected = 1 AND q.workshop_id = o.workshop_id
              AND q.total_price = o.subtotal
         THEN 'OK' ELSE 'SAI' END                         AS kt_khop_bao_gia_da_chon,
    CASE WHEN o.deposit_amount = o.total_amount * 0.5
              AND COALESCE(p.paid_amount, 0) >= o.deposit_amount
         THEN 'OK' ELSE 'SAI' END                         AS kt_da_coc_du_50pt,
    CASE WHEN vc.id IS NULL THEN 'OK'
         WHEN o.subtotal >= vc.min_order_value
              AND i.so_dong_san_pham >= vc.min_product_lines
              AND o.discount_amount = CASE vc.discount_type
                    WHEN 'fixed' THEN vc.discount_value
                    ELSE MIN(o.subtotal * vc.discount_value / 100.0,
                             COALESCE(vc.max_discount, o.subtotal))
                  END
         THEN 'OK' ELSE 'SAI' END                         AS kt_voucher_dung_dieu_kien
FROM orders o
JOIN params               pr ON pr.order_code = o.order_code
JOIN users                u  ON u.id  = o.user_id
LEFT JOIN items           i  ON i.order_id = o.id
LEFT JOIN paid            p  ON p.order_id = o.id
LEFT JOIN rfq_requests    r  ON r.id  = o.rfq_id
LEFT JOIN saved_designs   d  ON d.id  = r.saved_design_id
LEFT JOIN rfq_quotes      q  ON q.id  = o.rfq_quote_id
LEFT JOIN print_workshops w  ON w.id  = o.workshop_id
LEFT JOIN vouchers        vc ON vc.id = o.voucher_id;
