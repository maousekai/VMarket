package com.vmarket.order.service;

import java.math.BigDecimal;
import java.time.Clock;
import java.util.List;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.vmarket.events.EventType;
import com.vmarket.events.OrderPlaced;
import com.vmarket.events.StockItem;
import com.vmarket.order.client.CartServiceClient.CartItemView;
import com.vmarket.order.client.UserServiceClient.AddressView;
import com.vmarket.order.config.OrderPaymentProperties;
import com.vmarket.order.dto.OrderResponse;
import com.vmarket.order.dto.PlaceOrderRequest;
import com.vmarket.order.entity.CheckoutAttempt;
import com.vmarket.order.entity.Order;
import com.vmarket.order.entity.OrderItem;
import com.vmarket.order.entity.OrderStatus;
import com.vmarket.order.event.Outbox;
import com.vmarket.order.exception.ApiException;
import com.vmarket.order.repository.CheckoutAttemptRepository;
import com.vmarket.order.repository.OrderRepository;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * Thực hiện tạo đơn hàng trong transaction độc lập (REQUIRES_NEW).
 *
 * <p>PBL6-52: Tách logic tạo đơn khỏi {@link OrderService#placeOrder} để transaction
 * cơ sở dữ liệu không bị giữ trong suốt thời gian gọi downstream HTTP client (user-service,
 * cart-service), và quan trọng nhất: khi gặp xung đột khoá trùng lặp (UNIQUE constraint
 * violation trên {@code (user_id, idempotency_key)}) do retry đồng thời, transaction này
 * rollback độc lập để caller có thể bắt exception và truy vấn lại đơn đã được tạo thành công
 * bởi request song song thay vì gây 500 INTERNAL_ERROR.
 *
 * <p>Lưu ý: Không thực hiện gọi HTTP (như xoá giỏ qua cart-service) trong transaction hay
 * trong transaction synchronization callback sau commit, nhằm giải phóng kết nối DB ngay
 * lập tức về pool trước khi thực hiện I/O mạng.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class OrderCreator {

    private final Clock clock;
    private final OrderPaymentProperties paymentTiming;
    private final OrderRepository orderRepository;
    private final CheckoutAttemptRepository checkoutAttempts;
    private final Outbox outbox;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public OrderResponse createOrderInTransaction(
            String userId,
            AddressView address,
            List<CartItemView> cartItems,
            String idempotencyKey,
            PlaceOrderRequest request) {
        return createOrder(userId, address, cartItems, idempotencyKey, request);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public OrderResponse createCheckoutOrderInTransaction(
            String userId, AddressView address, List<CartItemView> cartItems,
            String checkoutKey, String shopId, PlaceOrderRequest request) {
        String shopKey = OrderService.shopKey(checkoutKey, shopId);
        if (checkoutKey != null) {
            if (lockCheckoutAttempt(userId, checkoutKey).isVnpayUnavailable()) {
                throw ApiException.unavailable("VNPAY_UNAVAILABLE",
                        "Phiên thanh toán VNPay đã kết thúc. Vui lòng xác nhận lại phương thức thanh toán.");
            }
            var existing = orderRepository.findByUserIdAndIdempotencyKey(userId, shopKey);
            if (existing.isPresent()) return OrderResponse.from(existing.get());
        }
        return createOrder(userId, address, cartItems, shopKey, request);
    }

    /**
     * Đối soát dưới cùng khóa với bước ghi đơn. Nếu chưa có đơn, đóng khóa trước khi
     * cho phép đổi sang COD để request VNPay đang chạy không thể ghi đơn sau đó.
     * Kết thúc transaction trước khi trả lỗi để lưu được trạng thái đã đóng.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public List<Order> reconcileUnavailableCheckout(String userId, String checkoutKey) {
        if (checkoutKey == null) return List.of();
        CheckoutAttempt attempt = lockCheckoutAttempt(userId, checkoutKey);
        List<Order> orders = orderRepository.findCheckoutOrders(userId, checkoutKey);
        if (orders.isEmpty()) attempt.markVnpayUnavailable();
        return orders;
    }

    private CheckoutAttempt lockCheckoutAttempt(String userId, String checkoutKey) {
        checkoutAttempts.ensureExists(userId, checkoutKey);
        return checkoutAttempts.findById(new CheckoutAttempt.Key(userId, checkoutKey)).orElseThrow();
    }

    private OrderResponse createOrder(
            String userId, AddressView address, List<CartItemView> cartItems,
            String idempotencyKey, PlaceOrderRequest request) {
        Order order = new Order();
        order.setUserId(userId);
        order.setPaymentMethod(request.paymentMethod() == null ? "COD" : request.paymentMethod());
        boolean vnpay = "VNPAY".equals(order.getPaymentMethod());
        order.setStatus(vnpay ? OrderStatus.WAITING_PAYMENT : OrderStatus.PENDING);
        if (vnpay) {
            order.setPaymentExpiresAt(clock.instant().plus(paymentTiming.getTtl()));
        }
        order.setRecipientName(address.recipientName());
        order.setPhone(address.phone());
        order.setProvince(address.province());
        order.setDistrict(address.district());
        order.setWard(address.ward());
        order.setStreetAddress(address.streetAddress());
        // Toa do diem giao (nguoi mua chon tren ban do) -> marker tren ban do giao hang.
        order.setLatitude(address.latitude());
        order.setLongitude(address.longitude());
        order.setNote(
                request.note() == null || request.note().isBlank() ? null : request.note().trim());

        // Gán idempotency key (nullable)
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            order.setIdempotencyKey(idempotencyKey.trim());
        }

        BigDecimal total = BigDecimal.ZERO;
        for (CartItemView cartItem : cartItems) {
            OrderItem item = new OrderItem();
            item.setOrder(order);
            item.setProductId(cartItem.productId());
            item.setVariantId(cartItem.variantId());
            item.setShopId(cartItem.shopId());
            item.setQuantity(cartItem.quantity());
            item.setUnitPrice(cartItem.unitPrice());
            item.setLineTotal(
                    cartItem.unitPrice().multiply(BigDecimal.valueOf(cartItem.quantity())));
            if (vnpay && cartItem.updatedAt() != null) {
                item.setCartUpdatedAt(cartItem.updatedAt().toString());
            }
            order.getItems().add(item);
            total = total.add(item.getLineTotal());
        }
        order.setTotalAmount(total);

        // saveAndFlush để INSERT chạy ngay trong transaction, kiểm tra unique index
        Order saved = orderRepository.saveAndFlush(order);
        outbox.add(
                EventType.ORDER_PLACED,
                new OrderPlaced(
                        saved.getId(),
                        saved.getItems().stream()
                                .map(
                                        i ->
                                                new StockItem(
                                                        i.getProductId(),
                                                        i.getVariantId(),
                                                        i.getQuantity()))
                                .toList()));
        log.info(
                "Tạo đơn {} cho userId={}, {} item, tổng {}",
                saved.getId(),
                userId,
                order.getItems().size(),
                total);

        return OrderResponse.from(saved);
    }
}
