-- =============================================================================
-- Shipper nhan / tu choi don: tu dong phan cong chi gui LOI MOI cho mot shipper.
-- Chuyen van o trang thai ASSIGNED; accepted_at NULL = dang cho shipper nhan.
-- Tu choi hoac het han thi ghi vao delivery_offer_declines de khong moi lai nguoi do.
-- Cu phap chay duoc tren PostgreSQL va H2.
-- =============================================================================
ALTER TABLE delivery_assignments ADD COLUMN offered_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE delivery_assignments ADD COLUMN accepted_at TIMESTAMP WITH TIME ZONE;

-- Chuyen da co shipper truoc khi co buoc nhan don: coi nhu shipper da nhan.
UPDATE delivery_assignments SET offered_at = updated_at, accepted_at = updated_at
WHERE shipper_id IS NOT NULL;

CREATE TABLE delivery_offer_declines (
    assignment_id VARCHAR(36) NOT NULL REFERENCES delivery_assignments(id),
    shipper_id VARCHAR(26) NOT NULL,
    reason VARCHAR(20) NOT NULL,
    declined_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (assignment_id, shipper_id),
    CHECK (reason IN ('DECLINED', 'EXPIRED'))
);

CREATE INDEX idx_delivery_offer_pending ON delivery_assignments(status, accepted_at, offered_at);
