package com.vmarket.order.service;

import com.vmarket.events.EventType;
import com.vmarket.events.OrderStatusChanged;
import com.vmarket.order.client.CartServiceClient;
import com.vmarket.order.client.CartServiceClient.CartItemView;
import com.vmarket.order.client.CartServiceClient.CartView;
import com.vmarket.order.client.PaymentServiceClient;
import com.vmarket.order.client.UserServiceClient;
import com.vmarket.order.client.UserServiceClient.AddressView;
import com.vmarket.order.dto.CheckoutRequest;
import com.vmarket.order.dto.OrderResponse;
import com.vmarket.order.dto.PlaceOrderRequest;
import com.vmarket.order.entity.Order;
import com.vmarket.order.entity.OrderStatus;
import com.vmarket.order.entity.ReturnStatus;
import com.vmarket.order.exception.ApiException;
import com.vmarket.order.repository.OrderRepository;
import com.vmarket.order.repository.OrderReturnRepository;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.Optional;

/**
 * FR-ORDER-01/02/03 — đặt hàng từ giỏ, xem đơn của tôi, huỷ đơn.
 *
 * <p><b>Luồng đặt hàng</b> (mỗi bước đều có mã lỗi riêng để client biết mình sai gì):
 *
 * <ol>
 *   <li>Kiểm tra Idempotency-Key: nếu đã có đơn với cùng key → trả lại đơn cũ, không tạo đơn mới
 *       (chống retry / gửi đồng thời).
 *   <li>Đọc địa chỉ từ user-service bằng token của người dùng — snapshot vào đơn. Endpoint {@code
 *       /me/addresses/{id}} đã kiểm tra ownership bằng JWT, nên nếu trả OK thì địa chỉ chắc chắn
 *       thuộc người đang gọi.
 *   <li>Đọc giỏ từ cart-service bằng {@code X-User-Id} đã xác thực.
 *   <li>Kiểm tra giỏ không rỗng.
 *   <li>Định giá lại từng dòng bằng giá hiện tại của product-service ({@link OrderPricing},
 *       PBL6-48). Giá trong giỏ khác giá hiện tại → 409 {@code PRICE_CHANGED}, không tạo đơn;
 *       người mua xem giá mới (cart cập nhật khi validate) rồi đặt lại.
 *   <li>Chụp từng item thành {@link OrderItem} với giá vừa định lại.
 *   <li>Lưu đơn + item trong MỘT transaction. <b>Sau khi commit</b>, xoá từng item đã checkout khỏi
 *       giỏ (không xoá toàn bộ, tránh mất item thêm trong lúc checkout). Xoá hỏng chỉ log cảnh báo,
 *       không làm hỏng đơn đã tạo.
 * </ol>
 *
 * <p><b>Tổng tiền</b> được tính lại ở đây từ {@code unitPrice * quantity} thay vì tin {@code
 * lineTotal}/{@code totalAmount} của cart-service: đơn hàng là con số pháp lý nên phải tự nhân lại
 * từ hai thừa số gốc. Cộng theo {@code BigDecimal} hết, không đi qua {@code double}.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OrderService {
    private final OrderRepository orderRepository;
    private final OrderReturnRepository returnRepository;
    private final UserServiceClient userServiceClient;
    private final CartServiceClient cartServiceClient;
    private final PaymentServiceClient paymentServiceClient;
    private final com.vmarket.order.event.Outbox outbox;
    private final OrderCreator orderCreator;
    private final OrderPricing orderPricing;

    /**
     * Đặt hàng từ giỏ hiện có (FR-ORDER-01, PBL6-52).
     *
     * <p>Không giữ transaction cơ sở dữ liệu trong suốt thời gian gọi user-service và cart-service.
     * Transaction tạo đơn chỉ mở trong {@link OrderCreator#createOrderInTransaction}. Khi xảy ra
     * xung đột khoá duy nhất (UNIQUE constraint) do retry đồng thời cùng {@code Idempotency-Key},
     * phương thức này bắt {@link DataIntegrityViolationException} và truy vấn lại đơn đã được commit
     * bởi request song song để trả về thay vì làm sập request với lỗi 500.
     *
     * @param bearerToken header {@code Authorization} gốc, forward nguyên vẹn cho user-service khi
     *     đọc địa chỉ
     * @param idempotencyKey khoá chống trùng (header {@code Idempotency-Key}), có thể {@code null}
     *     nếu client không gửi
     */
    public OrderResponse placeOrder(
            String userId, String bearerToken, String idempotencyKey, PlaceOrderRequest request) {
        String trimmedKey =
                (idempotencyKey != null && !idempotencyKey.isBlank())
                        ? idempotencyKey.trim()
                        : null;

        // 1. Kiểm tra nhanh trước: nếu đã có đơn với key này thì trả lại ngay
        if (trimmedKey != null) {
            Optional<Order> existing =
                    orderRepository.findByUserIdAndIdempotencyKey(userId, trimmedKey);
            if (existing.isPresent()) {
                log.info(
                        "Idempotency-Key '{}' đã dùng → trả lại đơn {} cho userId={}",
                        trimmedKey,
                        existing.get().getId(),
                        userId);
                return OrderResponse.from(existing.get());
            }
        }

        if ("VNPAY".equals(request.paymentMethod())) {
            paymentServiceClient.requireVnpayEnabled(bearerToken);
        }

        // user-service endpoint /me/addresses/{id} đã kiểm tra ownership bằng JWT:
        // nếu trả OK thì địa chỉ chắc chắn thuộc người đang gọi, không cần so userId.
        AddressView address = userServiceClient.getAddress(bearerToken, request.addressId());

        CartView cart = cartServiceClient.getCart(userId);
        List<CartItemView> cartItems =
                cart.groups().stream().flatMap(group -> group.items().stream()).toList();

        // 2. Nếu giỏ rỗng: kiểm tra xem có phải do request song song cùng Idempotency-Key đã
        // hoàn tất checkout và xoá giỏ trước hay không (PBL6-52).
        if (cartItems.isEmpty()) {
            if (trimmedKey != null) {
                Optional<Order> existing =
                        orderRepository.findByUserIdAndIdempotencyKey(userId, trimmedKey);
                if (existing.isPresent()) {
                    log.info(
                            "Idempotency-Key '{}' đã dùng (giỏ đã xoá bởi request song song) → trả lại đơn {}",
                            trimmedKey,
                            existing.get().getId());
                    return OrderResponse.from(existing.get());
                }
            }
            throw ApiException.badRequest("CART_EMPTY", "Giỏ hàng đang trống, không thể đặt hàng");
        }

        // 3. Định giá lại từng dòng từ product-service (PBL6-48): giá trong giỏ chỉ là snapshot.
        // Lệch giá → 409 PRICE_CHANGED, không tạo đơn.
        List<CartItemView> pricedItems = OrderPricing.apply(cartItems, orderPricing.reprice(cartItems));

        // 4. Thực hiện tạo đơn trong transaction độc lập (REQUIRES_NEW)
        OrderResponse response;
        try {
            response = orderCreator.createOrderInTransaction(
                    userId, address, pricedItems, trimmedKey, request);
        } catch (DataIntegrityViolationException ex) {
            return recoverIdempotentOrderOrThrow(userId, trimmedKey, ex);
        }

        if ("COD".equals(response.paymentMethod())) {
            removeCheckoutItemsFromCart(userId, response.id(), cartItems);
        }

        return response;
    }

    /**
     * Đặt hàng các dòng đã chọn trong giỏ, mỗi gian hàng một đơn (PBL6-29/30).
     *
     * <p>Mỗi đơn tạo trong transaction riêng ({@link OrderCreator}) với khoá chống trùng suy ra
     * từ {@code Idempotency-Key} + {@code shopId}: gửi lại cùng khoá thì đơn đã tạo được trả lại,
     * đơn còn thiếu (vd lần trước hỏng giữa chừng) mới được tạo. Dòng COD được xoá sau khi tạo
     * đơn. Với VNPay, Cart Service nhận sự kiện dọn giỏ khi đơn đã xác nhận thanh toán.
     */
    public List<OrderResponse> checkout(
            String userId, String bearerToken, String idempotencyKey, CheckoutRequest request) {
        String checkoutKey =
                checkoutKey(
                        (idempotencyKey != null && !idempotencyKey.isBlank())
                                ? idempotencyKey.trim()
                                : null);
        AddressView address = userServiceClient.getAddress(bearerToken, request.addressId());
        CartView cart = cartServiceClient.getCart(userId);
        List<CartItemView> cartItems =
                cart.groups().stream().flatMap(group -> group.items().stream()).toList();

        Set<String> wanted = request.items() == null ? Set.of() : request.items().stream()
                .map(item -> lineKey(item.productId(), item.variantId()))
                .collect(Collectors.toSet());
        Map<String, OrderResponse> orders = new LinkedHashMap<>();
        Map<String, OrderResponse> previousByKey = new HashMap<>();
        for (Order previous : orderRepository.findCheckoutOrders(userId, checkoutKey)) {
            OrderResponse response = OrderResponse.from(previous);
            orders.put(response.id(), response);
            previousByKey.put(previous.getIdempotencyKey(), response);
        }

        Set<String> orderedLines = orderedLineKeys(orders.values());
        Map<String, List<CartItemView>> byShop = new LinkedHashMap<>();
        for (CartItemView item : cartItems) {
            String line = lineKey(item.productId(), item.variantId());
            if (!wanted.isEmpty() && !wanted.contains(line)) continue;
            // Dòng đã nằm trong đơn cũ không được đặt thêm nếu nó đã chuyển sang shop khác.
            if (orderedLines.contains(line) && !previousByKey.containsKey(shopKey(checkoutKey, item.shopId()))) {
                continue;
            }
            byShop.computeIfAbsent(item.shopId(), ignored -> new ArrayList<>()).add(item);
        }

        List<CartItemView> toCreate = new ArrayList<>();
        for (Map.Entry<String, List<CartItemView>> group : byShop.entrySet()) {
            if (!previousByKey.containsKey(shopKey(checkoutKey, group.getKey()))) {
                toCreate.addAll(group.getValue());
            }
        }
        Set<String> coveredLines = new HashSet<>(orderedLines);
        toCreate.forEach(item -> coveredLines.add(lineKey(item.productId(), item.variantId())));
        requireSelectedLines(wanted, coveredLines, !orders.isEmpty());
        if (byShop.isEmpty() && orders.isEmpty()) {
            throw ApiException.badRequest(
                    "CART_EMPTY", "Không có sản phẩm nào được chọn trong giỏ để đặt hàng");
        }

        if ("VNPAY".equals(request.paymentMethod()) && !toCreate.isEmpty()) {
            try {
                paymentServiceClient.requireVnpayEnabled(bearerToken);
            } catch (ApiException failure) {
                List<OrderResponse> committed = orderCreator.reconcileUnavailableCheckout(userId, checkoutKey)
                        .stream().map(OrderResponse::from).toList();
                if (committed.isEmpty()) throw failure;
                Set<String> committedLines = orderedLineKeys(committed);
                if (committedLines.containsAll(coveredLines)) return committed;
                throw ApiException.unavailable(
                        "VNPAY_CHECKOUT_PARTIALLY_CREATED",
                        "VNPay hiện không khả dụng. Một số đơn đã được tạo. Vui lòng kiểm tra các đơn đó trước khi đặt lại.");
            }
        }
        // Định giá lại toàn bộ các dòng sắp tạo, trước khi commit bất kỳ đơn nào.
        Map<String, CartItemView> priced = orderPricing.reprice(toCreate);

        for (Map.Entry<String, List<CartItemView>> group : byShop.entrySet()) {
            String key = shopKey(checkoutKey, group.getKey());
            OrderResponse response = previousByKey.get(key);
            if (response == null) {
                try {
                    response =
                            orderCreator.createCheckoutOrderInTransaction(
                                    userId, address, OrderPricing.apply(group.getValue(), priced),
                                    checkoutKey, group.getKey(),
                                    request.toPlaceOrder());
                } catch (DataIntegrityViolationException ex) {
                    response = recoverIdempotentOrderOrThrow(userId, key, ex);
                }
            }
            if ("COD".equals(response.paymentMethod())) {
                Set<String> purchased = orderedLineKeys(List.of(response));
                List<CartItemView> purchasedInCart = group.getValue().stream()
                        .filter(item -> purchased.contains(lineKey(item.productId(), item.variantId())))
                        .toList();
                if (!purchasedInCart.isEmpty()) removeCheckoutItemsFromCart(userId, response.id(), purchasedInCart);
            }
            orders.put(response.id(), response);
        }
        requireSelectedLines(wanted, orderedLineKeys(orders.values()), !orders.isEmpty());
        return List.copyOf(orders.values());
    }

    private static Set<String> orderedLineKeys(Collection<OrderResponse> orders) {
        return orders.stream().flatMap(order -> order.items().stream())
                .map(item -> lineKey(item.productId(), item.variantId()))
                .collect(Collectors.toSet());
    }

    private static void requireSelectedLines(Set<String> wanted, Set<String> covered, boolean hasOrders) {
        if (covered.containsAll(wanted)) return;
        if (hasOrders) {
            throw ApiException.conflict("CHECKOUT_PARTIALLY_CREATED",
                    "Giỏ hàng đã thay đổi và một số đơn đã được tạo. Vui lòng kiểm tra đơn hàng trước khi đặt lại.");
        }
        throw ApiException.conflict("CART_CHANGED",
                "Giỏ hàng đã thay đổi. Vui lòng chọn lại sản phẩm trước khi đặt hàng.");
    }

    private static String lineKey(String productId, String variantId) {
        return productId + "::" + Objects.toString(variantId, "");
    }

    /** Cột {@code idempotency_key} là VARCHAR(64); shopId là ULID 26 ký tự. */
    private static final int KEY_COLUMN_LENGTH = 64;
    private static final int SHOP_ID_LENGTH = 26;
    public static final int MAX_RAW_CHECKOUT_KEY = KEY_COLUMN_LENGTH - 1 - SHOP_ID_LENGTH;

    /**
     * Định danh của một lần checkout, dùng chung cho tạo đơn và tra cứu khi gửi lại. Khoá đủ ngắn
     * (UUID của web) giữ nguyên; khoá dài hơn được băm SHA-256 thay vì cắt bớt, để hai khoá khác
     * nhau không bao giờ trùng tiền tố.
     */
    public static String checkoutKey(String idempotencyKey) {
        if (idempotencyKey == null) return null;
        if (idempotencyKey.length() <= MAX_RAW_CHECKOUT_KEY) return idempotencyKey;
        try {
            byte[] digest =
                    MessageDigest.getInstance("SHA-256")
                            .digest(idempotencyKey.getBytes(StandardCharsets.UTF_8));
            return "#" + HexFormat.of().formatHex(digest).substring(0, MAX_RAW_CHECKOUT_KEY - 1);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 không khả dụng", ex);
        }
    }

    /** Khoá chống trùng của đơn thuộc {@code shopId} trong lần checkout {@code checkoutKey}. */
    static String shopKey(String checkoutKey, String shopId) {
        return checkoutKey == null ? null : checkoutKey + ":" + shopId;
    }

    private OrderResponse recoverIdempotentOrderOrThrow(
            String userId, String trimmedKey, DataIntegrityViolationException ex) {
        if (trimmedKey != null) {
            // Trường hợp xung đột UNIQUE constraint trên (user_id, idempotency_key) do request retry đồng thời.
            // Do transaction thắng đã commit nên transaction này mới nhận unique violation, query ngay đơn đã commit.
            Optional<Order> existing =
                    orderRepository.findByUserIdAndIdempotencyKey(userId, trimmedKey);
            if (existing.isPresent()) {
                log.info(
                        "Xung đột UNIQUE Idempotency-Key '{}' cho userId={} (concurrent retry) -> trả lại đơn đã commit {}",
                        trimmedKey,
                        userId,
                        existing.get().getId());
                return OrderResponse.from(existing.get());
            }

            // Thử lại 1 lần sau 10ms phòng trường hợp trễ đọc/replication
            try {
                Thread.sleep(10);
            } catch (InterruptedException ie) {
                Thread.currentThread().interrupt();
            }
            existing = orderRepository.findByUserIdAndIdempotencyKey(userId, trimmedKey);
            if (existing.isPresent()) {
                log.info(
                        "Xung đột UNIQUE Idempotency-Key '{}' cho userId={} (concurrent retry) sau retry -> trả lại đơn đã commit {}",
                        trimmedKey,
                        userId,
                        existing.get().getId());
                return OrderResponse.from(existing.get());
            }
        }

        // Nếu không tìm thấy đơn theo idempotencyKey, lỗi vi phạm ràng buộc không phải do retry hợp lệ
        // (ví dụ lỗi NOT NULL, Foreign Key, hoặc dữ liệu bất thường khác). Log cảnh báo cụ thể và rethrow nguyên vẹn.
        log.error(
                "DataIntegrityViolationException không phải do concurrent retry Idempotency-Key cho userId={}: {}",
                userId,
                ex.getMessage(),
                ex);
        throw ex;
    }

    private void removeCheckoutItemsFromCart(
            String userId, String orderId, List<CartItemView> snapshot) {
        int success = 0;
        int failed = 0;
        for (CartItemView item : snapshot) {
            boolean ok =
                    cartServiceClient.removeCartItem(userId, item.productId(), item.variantId());
            if (ok) {
                success++;
            } else {
                failed++;
            }
        }
        if (failed == 0) {
            log.info(
                    "Đã xoá {}/{} item khỏi giỏ cho userId={} (đơn {})",
                    success,
                    snapshot.size(),
                    userId,
                    orderId);
        } else {
            log.warn(
                    "Xoá giỏ một phần cho userId={} (đơn {}): {} thành công, {} thất bại (người dùng có thể tự xoá hoặc đã thay đổi giỏ)",
                    userId,
                    orderId,
                    success,
                    failed);
        }
    }

    /** Danh sách đơn của người đang đăng nhập, mới nhất trước (FR-ORDER-02). */
    @Transactional(readOnly = true)
    public List<OrderResponse> listMyOrders(String userId) {
        return orderRepository.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(OrderResponse::from)
                .toList();
    }

    /** Chi tiết một đơn — chỉ trong phạm vi của chính người dùng (FR-ORDER-02). */
    @Transactional(readOnly = true)
    public OrderResponse getMyOrder(String userId, String orderId) {
        return OrderResponse.from(mustFindOwn(userId, orderId));
    }

    /**
     * Huỷ đơn do người mua tự huỷ (FR-ORDER-03).
     *
     * <p>Chỉ cho huỷ khi còn {@code PENDING}: đã sang {@code PROCESSING} nghĩa là người bán đang
     * chuẩn bị hàng, huỷ lúc đó phải qua luồng đồng thuận với người bán (ticket sau), không phải
     * quyền đơn phương của người mua.
     */
    @Transactional
    public OrderResponse cancelMyOrder(String userId, String orderId) {
        Order order =
                orderRepository
                        .lock(orderId)
                        .filter(o -> userId.equals(o.getUserId()))
                        .orElseThrow(
                                () ->
                                        ApiException.notFound(
                                                "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng"));
        if (order.getStatus() != OrderStatus.PENDING
                && order.getStatus() != OrderStatus.WAITING_PAYMENT) {
            throw ApiException.conflict(
                    "ORDER_NOT_CANCELLABLE",
                    "Đơn hàng đang được xử lý, không thể huỷ. Vui lòng liên hệ người bán.");
        }
        var previous = order.getStatus();
        order.setStatus(OrderStatus.CANCELLED);
        outbox.add(
                EventType.ORDER_STATUS_CHANGED,
                new OrderStatusChanged(
                        orderId, previous.name(), "CANCELLED", order.getPaymentMethod()));
        log.info("Huỷ đơn {} bởi userId={}", orderId, userId);
        return OrderResponse.from(orderRepository.save(order));
    }

    /**
     * Người mua xác nhận đã nhận hàng và hoàn tất đơn sớm (FR-ORDER-02).
     */
    @Transactional
    public OrderResponse completeMyOrder(String userId, String orderId) {
        Order order =
                orderRepository
                        .lock(orderId)
                        .filter(o -> userId.equals(o.getUserId()))
                        .orElseThrow(
                                () ->
                                        ApiException.notFound(
                                                "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng"));
        if (order.getStatus() != OrderStatus.DELIVERED) {
            throw ApiException.conflict(
                    "ORDER_NOT_COMPLETABLE",
                    "Chỉ có thể hoàn tất đơn khi đã nhận hàng (DELIVERED). Trạng thái hiện tại: "
                            + order.getStatus());
        }
        if (returnRepository.existsByOrderIdAndStatusIn(
                orderId,
                List.of(
                        ReturnStatus.PENDING,
                        ReturnStatus.APPROVED,
                        ReturnStatus.DISPUTED))) {
            throw ApiException.conflict(
                    "ORDER_HAS_ACTIVE_RETURN",
                    "Đơn hàng đang có yêu cầu trả hàng chưa giải quyết, không thể hoàn tất đơn.");
        }
        order.setStatus(OrderStatus.COMPLETED);
        outbox.add(
                EventType.ORDER_STATUS_CHANGED,
                new OrderStatusChanged(
                        orderId, "DELIVERED", "COMPLETED", order.getPaymentMethod()));
        log.info("Người mua userId={} xác nhận hoàn tất đơn {}", userId, orderId);
        return OrderResponse.from(orderRepository.save(order));
    }

    private Order mustFindOwn(String userId, String orderId) {
        return orderRepository
                .findByIdAndUserId(orderId, userId)
                .orElseThrow(
                        () -> ApiException.notFound("ORDER_NOT_FOUND", "Không tìm thấy đơn hàng"));
    }
}
