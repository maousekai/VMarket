package com.vmarket.order.entity;

import java.io.Serializable;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

@Entity
@Table(name = "checkout_attempts")
public class CheckoutAttempt {
    @EmbeddedId
    private Key key;

    @Column(name = "vnpay_unavailable", nullable = false)
    private boolean vnpayUnavailable;

    public boolean isVnpayUnavailable() {
        return vnpayUnavailable;
    }

    public void markVnpayUnavailable() {
        vnpayUnavailable = true;
    }

    @Embeddable
    public record Key(
            @Column(name = "user_id", length = 26) String userId,
            @Column(name = "checkout_key", length = 37) String checkoutKey) implements Serializable {
    }
}
