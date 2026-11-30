package com.vmarket.order.delivery;

import com.vmarket.events.DeliveryStatusChanged;
import com.vmarket.events.EventType;
import com.vmarket.events.OrderStatusChanged;
import com.vmarket.events.UserBehaviorTracked;
import com.vmarket.order.config.DeliveryIntegrationProperties;
import com.vmarket.order.dto.OrderResponse;
import com.vmarket.order.entity.Order;
import com.vmarket.order.entity.OrderItem;
import com.vmarket.order.entity.OrderStatus;
import com.vmarket.order.event.Outbox;
import com.vmarket.order.exception.ApiException;
import com.vmarket.order.repository.OrderRepository;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;

@Slf4j
@Service
@RequiredArgsConstructor
public class OrderDeliveryBridge {
    private final OrderRepository orders;
    private final DeliveryIntegrationProperties properties;
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final Outbox outbox;
    private final Clock clock;

    public void authorize(String key) {
        if (key == null
                || !MessageDigest.isEqual(
                        properties.getInternalApiKey().getBytes(StandardCharsets.UTF_8),
                        key.getBytes(StandardCharsets.UTF_8))) {
            throw new ApiException("UNAUTHORIZED", HttpStatus.UNAUTHORIZED, "Sai khoá nội bộ");
        }
    }

    @Transactional
    public JsonNode snapshot(String id, boolean claim) {
        // SQL row lock also serializes buyer cancellation against handoff.
        var rows =
                jdbc.queryForList(
                        "select id from orders where id = ? for update", String.class, id);
        if (rows.isEmpty()) throw ApiException.notFound("ORDER_NOT_FOUND", "Không có đơn hàng");
        Order order = orders.findById(id).orElseThrow();
        JsonNode response = internalSnapshot(order);
        if (claim) {
            if (order.getStatus() != OrderStatus.PENDING
                    && order.getStatus() != OrderStatus.PROCESSING) {
                throw ApiException.conflict("ORDER_NOT_READY", "Đơn hàng chưa sẵn sàng bàn giao");
            }
            // Never dispatch before the inventory reservation succeeds.
            if (!order.isStockReserved()) {
                throw ApiException.conflict("STOCK_NOT_RESERVED", "Chưa giữ được tồn kho");
            }
            if (order.getStatus() == OrderStatus.PENDING) {
                boolean allConfirmed = order.getItems().stream().allMatch(com.vmarket.order.entity.OrderItem::isConfirmed);
                if (!allConfirmed) {
                    throw ApiException.conflict("ORDER_NOT_CONFIRMED", "Đơn hàng chưa được tất cả gian hàng xác nhận");
                }
                order.transitionTo(OrderStatus.PROCESSING);
                enqueue(
                        new OrderStatusChanged(
                                id,
                                "PENDING",
                                "PROCESSING",
                                response.path("paymentMethod").asString("COD")));
            }
        }
        return internalSnapshot(order);
    }

    /**
     * Đọc snapshot KHÔNG khoá dòng cho notification-service (PBL6-23). Notification gọi
     * một lần cho mỗi sự kiện; dùng {@link #snapshot} (SELECT ... FOR UPDATE) sẽ tranh
     * chấp row lock với luồng huỷ đơn / bàn giao. Chỉ trả {@link OrderNotificationView}
     * (không có dữ liệu cá nhân của người nhận).
     */
    @Transactional(readOnly = true)
    public OrderNotificationView view(String id) {
        Order order =
                orders.findById(id)
                        .orElseThrow(
                                () -> ApiException.notFound("ORDER_NOT_FOUND", "Không có đơn hàng"));
        return OrderNotificationView.from(order);
    }

    @Transactional
    public void apply(DeliveryStatusChanged event) {
        if (event.version() <= 0) throw ApiException.badRequest("INVALID_VERSION", "Sai version");
        var versions =
                jdbc.queryForList(
                        "select delivery_version from orders where id = ? for update",
                        Long.class,
                        event.orderId());
        if (versions.isEmpty() || versions.get(0) >= event.version()) return;
        Order order = orders.findById(event.orderId()).orElseThrow();
        // Anh xa chuyen giao -> don (review PR 68 lan 2, muc 1.3 / 4.7): hoan hang KHONG con la
        // "huy don" ma la DELIVERY_FAILED -> RETURNED_TO_SELLER.
        OrderStatus next =
                switch (event.status()) {
                    case "PICKED_UP", "IN_TRANSIT", "FAILED" -> OrderStatus.SHIPPED;
                    case "DELIVERED" -> OrderStatus.DELIVERED;
                    case "RETURNING", "RETURN_DROPPED_OFF" -> OrderStatus.DELIVERY_FAILED;
                    case "RETURNED" -> OrderStatus.RETURNED_TO_SELLER;
                    default -> null;
                };
        if (next == null) return;
        if (order.getStatus() == OrderStatus.CANCELLED
                || order.getStatus() == OrderStatus.DELIVERED
                || order.getStatus() == OrderStatus.RETURNED_TO_SELLER) return;
        var before = order.getStatus();
        if (before != next) {
            if (!before.canTransitionTo(next)) {
                // Event giao hàng không khớp vòng đời đơn (vd đơn đã COMPLETED): bỏ qua thay vì
                // làm consumer lỗi rồi rơi vào DLQ.
                log.warn("Bỏ qua DeliveryStatusChanged {} (version={}) cho đơn {} ở trạng thái {}",
                        event.status(), event.version(), order.getId(), before);
                return;
            }
            order.transitionTo(next);
        }
        if (next == OrderStatus.DELIVERED && order.getDeliveredAt() == null) {
            order.setDeliveredAt(clock.instant());
        }
        jdbc.update(
                "update orders set delivery_version = ? where id = ?",
                event.version(),
                event.orderId());
        if (before != next) {
            var snapshot = internalSnapshot(order);
            enqueue(
                    new OrderStatusChanged(
                            order.getId(),
                            before.name(),
                            next.name(),
                            snapshot.path("paymentMethod").asString("COD")));
            if (next == OrderStatus.DELIVERED) trackPurchases(order);
        }
    }

    /**
     * FR-REC-03 (PBL6-37): đơn được tính là "đã mua" khi người mua nhận hàng (DELIVERED),
     * áp dụng chung cho COD và thanh toán trước; đơn huỷ/hoàn trước khi giao không bao giờ
     * tới đây. Ghi qua outbox để sự kiện cùng transaction với trạng thái đơn. Mỗi sản phẩm
     * phát một lần dù đơn có nhiều biến thể của nó.
     */
    private void trackPurchases(Order order) {
        order.getItems().stream()
                .map(OrderItem::getProductId)
                .distinct()
                .forEach(productId -> outbox.add(EventType.USER_BEHAVIOR_TRACKED,
                        new UserBehaviorTracked(order.getUserId(), productId, UserBehaviorTracked.PURCHASE)));
    }

    private JsonNode internalSnapshot(Order order) {
        var node = (ObjectNode) json.valueToTree(OrderResponse.from(order));
        node.put("userId", order.getUserId());
        node.put("stockReserved", order.isStockReserved());
        node.put("paymentMethod", order.getPaymentMethod());
        return node;
    }

    private void enqueue(OrderStatusChanged payload) {
        outbox.add(EventType.ORDER_STATUS_CHANGED, payload);
    }
}
