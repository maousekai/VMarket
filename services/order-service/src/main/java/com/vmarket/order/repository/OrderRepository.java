package com.vmarket.order.repository;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.vmarket.order.entity.Order;
import com.vmarket.order.entity.OrderStatus;
import com.vmarket.order.stats.ShopOrderRow;

import jakarta.persistence.LockModeType;

public interface OrderRepository extends JpaRepository<Order, String> {

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select o from Order o where o.id = :id")
	Optional<Order> lock(@Param("id") String id);

	List<Order> findByStatusAndPaymentExpiresAtLessThanEqual(OrderStatus status, Instant time, Pageable page);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select o from Order o where o.id = :id and o.userId = :userId")
	Optional<Order> findOwnForDeliveryUpdate(@Param("id") String id, @Param("userId") String userId);

	/** "Đơn hàng của tôi" — mới nhất trước (FR-ORDER-02). */
	List<Order> findByUserIdOrderByCreatedAtDesc(String userId);

	/**
	 * Luôn tra cứu kèm {@code userId} thay vì {@code findById} thuần: người dùng A
	 * đoán được id đơn của B cũng không đọc/huỷ được (IDOR — FR-ORDER-02).
	 */
	Optional<Order> findByIdAndUserId(String id, String userId);

	/**
	 * Tra cứu đơn đã tạo bởi idempotency key: nếu tồn tại → trả lại đơn cũ
	 * thay vì tạo đơn mới (chống retry / gửi đồng thời — P1 review PR #25).
	 */
	Optional<Order> findByUserIdAndIdempotencyKey(String userId, String idempotencyKey);

	List<Order> findByUserIdAndIdempotencyKeyStartingWith(String userId, String keyPrefix);

	default List<Order> findCheckoutOrders(String userId, String checkoutKey) {
		if (checkoutKey == null) return List.of();
		return findByUserIdAndIdempotencyKeyStartingWith(userId, checkoutKey + ":").stream()
				.filter(order -> order.getIdempotencyKey().lastIndexOf(':') == checkoutKey.length())
				.sorted(Comparator.comparing(Order::getCreatedAt,
						Comparator.nullsLast(Comparator.naturalOrder())))
				.toList();
	}

	/** Dòng item của một gian hàng trong khoảng thời gian — nguồn cho thống kê seller. */
	@Query("""
			select o.id as orderId, o.status as status, o.createdAt as createdAt,
			       i.productId as productId, i.quantity as quantity, i.lineTotal as lineTotal
			from Order o join o.items i
			where i.shopId = :shopId and o.createdAt >= :from and o.createdAt < :to
			""")
	List<ShopOrderRow> findShopOrderRows(
			@Param("shopId") String shopId,
			@Param("from") Instant from,
			@Param("to") Instant to);

	/** Đơn gần đây có ít nhất một item thuộc gian hàng (distinct theo đơn). */
	@Query("""
			select distinct o from Order o join o.items i
			where i.shopId = :shopId
			order by o.createdAt desc
			""")
	List<Order> findRecentForShop(@Param("shopId") String shopId, Pageable pageable);

	// --- [Seller] FR-ORD-04 ---
	@Query("select distinct o from Order o join o.items i where i.shopId = :shopId order by o.createdAt desc")
	Page<Order> findByShopId(@Param("shopId") String shopId, Pageable pageable);

	@Query("select distinct o from Order o join o.items i where i.shopId = :shopId and o.status = :status order by o.createdAt desc")
	Page<Order> findByShopIdAndStatus(@Param("shopId") String shopId, @Param("status") OrderStatus status, Pageable pageable);

	@Query("select distinct o from Order o join o.items i where o.id = :id and i.shopId = :shopId")
	Optional<Order> findByIdAndShopId(@Param("id") String id, @Param("shopId") String shopId);

	// --- [Admin] FR-ORD-05 ---
	Page<Order> findAllByOrderByCreatedAtDesc(Pageable pageable);

	Page<Order> findByStatusOrderByCreatedAtDesc(OrderStatus status, Pageable pageable);

	Page<Order> findByUserIdOrderByCreatedAtDesc(String userId, Pageable pageable);

	Page<Order> findByUserIdAndStatusOrderByCreatedAtDesc(String userId, OrderStatus status, Pageable pageable);

	// --- [Tự động hoàn tất đơn] FR-ORD-02 ---
	List<Order> findByStatusAndUpdatedAtLessThanEqual(OrderStatus status, Instant cutoff);

	List<Order> findByStatusAndDeliveredAtLessThanEqual(OrderStatus status, Instant cutoff);

	// --- Tổng quan admin (UC-18) ---

	/** Mỗi đơn trong khoảng thời gian kèm tổng tiền hàng của các item. */
	@Query("""
			select o.id as orderId, o.status as status, o.createdAt as createdAt,
			       sum(i.lineTotal) as goodsTotal
			from Order o join o.items i
			where o.createdAt >= :from and o.createdAt < :to
			group by o.id, o.status, o.createdAt
			""")
	List<PlatformOrderRow> findPlatformOrderRows(@Param("from") Instant from, @Param("to") Instant to);

	/** Doanh thu theo gian hàng, cao nhất trước, bỏ các đơn không tính doanh thu. */
	@Query("""
			select i.shopId as shopId, sum(i.lineTotal) as gmv, count(distinct o.id) as orders,
			       count(distinct case when o.status in :completed then o.id end) as completedOrders
			from Order o join o.items i
			where o.createdAt >= :from and o.createdAt < :to and o.status not in :excluded
			group by i.shopId
			order by sum(i.lineTotal) desc, i.shopId
			""")
	List<PlatformShopRow> findTopShops(
			@Param("from") Instant from,
			@Param("to") Instant to,
			@Param("excluded") java.util.Collection<OrderStatus> excluded,
			@Param("completed") java.util.Collection<OrderStatus> completed,
			Pageable pageable);
}
