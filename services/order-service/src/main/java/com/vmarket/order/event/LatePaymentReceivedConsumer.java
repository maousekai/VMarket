package com.vmarket.order.event;

import com.vmarket.events.*;
import com.vmarket.order.service.OrderPaymentLifecycle;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Component;

/** Tiền về sau khi đơn hết hạn/huỷ: ghi nhận đã thu và đang chờ hoàn, không hồi sinh đơn (PBL6-63). */
@Component
@RequiredArgsConstructor
public class LatePaymentReceivedConsumer implements EventConsumer<LatePaymentReceived> {
    private final OrderPaymentLifecycle lifecycle;

    public String eventType() {
        return EventType.LATE_PAYMENT_RECEIVED;
    }

    public Class<LatePaymentReceived> payloadType() {
        return LatePaymentReceived.class;
    }

    public void handle(LatePaymentReceived payload, EventEnvelope envelope) {
        lifecycle.latePayment(payload.orderId());
    }
}
