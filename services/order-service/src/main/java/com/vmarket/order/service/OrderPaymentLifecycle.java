package com.vmarket.order.service;

import com.vmarket.events.*;
import com.vmarket.order.config.OrderPaymentProperties;
import com.vmarket.order.entity.Order;
import com.vmarket.order.entity.OrderStatus;
import com.vmarket.order.entity.PaymentStatus;
import com.vmarket.order.event.Outbox;
import com.vmarket.order.repository.OrderRepository;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class OrderPaymentLifecycle {
    private final OrderRepository repository;
    private final Outbox outbox;
    private final OrderPaymentProperties timing;

    @Transactional
    public void paid(String id) {
        var optional = repository.lock(id);
        if (optional.isEmpty()) return;
        var order = optional.get();
        // PaymentSucceeded giao lại (at-least-once) khi đơn đã PAID/REFUND_PENDING: không thu lần hai,
        // không phát thêm yêu cầu hoàn tiền (PBL6-63).
        if (order.getPaymentStatus() != PaymentStatus.UNPAID) return;
        if (order.getStatus() == OrderStatus.WAITING_PAYMENT
                && "VNPAY".equals(order.getPaymentMethod())) {
            order.markPaid();
            change(order, OrderStatus.PENDING);
            var purchasedItems = order.getItems().stream()
                    .filter(item -> item.getCartUpdatedAt() != null)
                    .map(item -> new CartItemsPurchased.Item(
                            item.getProductId(), item.getVariantId(), item.getCartUpdatedAt()))
                    .toList();
            if (!purchasedItems.isEmpty()) {
                outbox.add(EventType.CART_ITEMS_PURCHASED,
                        new CartItemsPurchased(id, order.getUserId(), purchasedItems));
            }
        } else if (order.getStatus() == OrderStatus.CANCELLED) {
            // Reconcile success racing cancellation, including cancellation consumed before the
            // webhook: tiền đã vào sau khi huỷ nên phải hoàn đúng một lần.
            order.markPaid();
            order.markRefundPending();
            outbox.add(
                    EventType.ORDER_STATUS_CHANGED,
                    new OrderStatusChanged(id, "CANCELLED", "CANCELLED", order.getPaymentMethod()));
        }
    }

    /**
     * PaymentRefunded: một khoản hoàn đã chuyển xong. Đơn có thể có nhiều khoản (trả hàng một phần rồi
     * huỷ...), nên chỉ chốt REFUNDED khi payment-service báo {@code fullyRefunded=true}; không đếm hay
     * cộng dồn theo event vì event có thể giao lại hoặc tới sai thứ tự. Event cũ không có cờ
     * ({@code null}) không được coi là đã hoàn đủ.
     */
    @Transactional
    public void refunded(String id, Boolean fullyRefunded) {
        if (!Boolean.TRUE.equals(fullyRefunded)) {
            log.info("PaymentRefunded cho đơn {} chưa hoàn đủ (fullyRefunded={}); giữ paymentStatus", id,
                    fullyRefunded);
            return;
        }
        repository.lock(id).ifPresent(Order::markFullyRefunded);
    }

    /**
     * LatePaymentReceived: tiền VNPay về sau khi đơn hết hạn/bị huỷ; payment-service đã tạo yêu cầu hoàn
     * và không phát PaymentSucceeded. Chỉ cập nhật trục thanh toán (UNPAID → PAID → REFUND_PENDING),
     * không đổi trạng thái đơn và không phát OrderStatusChanged (payment-service đã tự hoàn). Event giao
     * lại, hoặc tới sau khi đơn đã có trạng thái thanh toán khác, thì bỏ qua.
     */
    @Transactional
    public void latePayment(String id) {
        var optional = repository.lock(id);
        if (optional.isEmpty()) return;
        var order = optional.get();
        if (order.getPaymentStatus() != PaymentStatus.UNPAID) return;
        if (order.getStatus() != OrderStatus.CANCELLED
                && order.getStatus() != OrderStatus.WAITING_PAYMENT) {
            log.warn("LatePaymentReceived cho đơn {} đang ở {}; bỏ qua", id, order.getStatus());
            return;
        }
        // WAITING_PAYMENT: PaymentFailed(EXPIRED) đi cùng sẽ huỷ đơn; transitionTo không chạm
        // REFUND_PENDING nên thứ tự hai event không quan trọng.
        order.markPaid();
        order.markRefundPending();
    }

    @Transactional
    public void fail(String id) {
        var optional = repository.lock(id);
        if (optional.isPresent() && optional.get().getStatus() == OrderStatus.WAITING_PAYMENT)
            change(optional.get(), OrderStatus.CANCELLED);
    }

    @Transactional
    public void expire(String id, java.time.Instant now) {
        var optional = repository.lock(id);
        if (optional.isPresent()
                && optional.get().getStatus() == OrderStatus.WAITING_PAYMENT
                && optional.get().getPaymentExpiresAt() != null
                && !now.isBefore(
                        optional.get().getPaymentExpiresAt().plus(timing.getFallbackDelay())))
            change(optional.get(), OrderStatus.CANCELLED);
    }

    @Transactional
    public void reserved(String id) {
        repository.lock(id).ifPresent(o -> o.setStockReserved(true));
    }

    @Transactional
    public void stockFailed(String id) {
        repository
                .lock(id)
                .ifPresent(
                        o -> {
                            if (o.getStatus() == OrderStatus.PENDING
                                    || o.getStatus() == OrderStatus.WAITING_PAYMENT)
                                change(o, OrderStatus.CANCELLED);
                        });
    }

    private void change(Order order, OrderStatus status) {
        var previous = order.transitionTo(status);
        outbox.add(
                EventType.ORDER_STATUS_CHANGED,
                new OrderStatusChanged(
                        order.getId(), previous.name(), status.name(), order.getPaymentMethod()));
    }
}
