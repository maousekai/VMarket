-- Đơn tạo trước migration đã dọn giỏ lúc đặt. Các dòng cũ giữ giá trị NULL.
ALTER TABLE order_items ADD COLUMN cart_updated_at VARCHAR(40);
