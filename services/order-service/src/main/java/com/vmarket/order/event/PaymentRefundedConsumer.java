package com.vmarket.order.event;

import com.vmarket.events.*;
import com.vmarket.order.service.OrderPaymentLifecycle;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Component;

/** Payment-service hoàn xong một khoản; đơn chỉ chuyển REFUNDED khi đã hoàn đủ (PBL6-63). */
@Component
@RequiredArgsConstructor
public class PaymentRefundedConsumer implements EventConsumer<PaymentRefunded> {
    private final OrderPaymentLifecycle lifecycle;

    public String eventType() {
        return EventType.PAYMENT_REFUNDED;
    }

    public Class<PaymentRefunded> payloadType() {
        return PaymentRefunded.class;
    }

    public void handle(PaymentRefunded payload, EventEnvelope envelope) {
        lifecycle.refunded(payload.orderId(), payload.fullyRefunded());
    }
}
