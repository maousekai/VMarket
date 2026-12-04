package com.vmarket.order.event;

import com.vmarket.events.*;
import com.vmarket.order.service.OrderPaymentLifecycle;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Component;

/** Payment-service hoàn tiền xong: đơn chuyển REFUND_PENDING → REFUNDED (PBL6-63). */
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
        lifecycle.refunded(payload.orderId());
    }
}
