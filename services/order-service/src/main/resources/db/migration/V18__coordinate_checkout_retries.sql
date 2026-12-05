CREATE TABLE checkout_attempts (
    user_id VARCHAR(26) NOT NULL,
    checkout_key VARCHAR(37) NOT NULL,
    vnpay_unavailable BOOLEAN NOT NULL,
    PRIMARY KEY (user_id, checkout_key)
);
