package com.vmarket.order.stats;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.vmarket.order.entity.OrderStatus;
import com.vmarket.order.entity.ReturnStatus;
import com.vmarket.order.exception.ApiException;
import com.vmarket.order.repository.OrderRepository;
import com.vmarket.order.repository.OrderReturnRepository;
import com.vmarket.order.repository.PlatformOrderRow;

import lombok.RequiredArgsConstructor;

/**
 * Số liệu toàn sàn cho trang tổng quan admin (UC-18).
 *
 * <p>Cùng quy tắc doanh thu với thống kê gian hàng ({@link OrderStatsService}): đơn huỷ, giao thất
 * bại hoặc đã hoàn về shop không tính GMV. Ngày chia theo giờ Việt Nam, tính bằng Java để cùng
 * truy vấn chạy được trên PostgreSQL và H2.
 */
@Service
@RequiredArgsConstructor
public class AdminPlatformStatsService {

	static final Set<OrderStatus> NO_REVENUE =
			EnumSet.of(OrderStatus.CANCELLED, OrderStatus.DELIVERY_FAILED, OrderStatus.RETURNED_TO_SELLER);
	static final Set<OrderStatus> COMPLETED = EnumSet.of(OrderStatus.DELIVERED, OrderStatus.COMPLETED);
	static final int TREND_DAYS = 30;
	static final int TOP_SHOPS = 5;
	static final Duration DISPUTE_SLA = Duration.ofHours(48);

	private final OrderRepository orders;
	private final OrderReturnRepository returns;
	private final Clock clock;

	@Transactional(readOnly = true)
	public AdminPlatformStatsResponse stats(String range) {
		int days = switch (range == null ? "" : range) {
			case "today" -> 1;
			case "7d" -> 7;
			case "30d" -> 30;
			default -> throw ApiException.badRequest("INVALID_RANGE", "range phải là today, 7d hoặc 30d");
		};

		Instant now = clock.instant();
		LocalDate today = now.atZone(OrderStatsService.VN).toLocalDate();
		Instant from = startOf(today.minusDays(days - 1L));
		// Kỳ trước lùi đúng số ngày và cắt ở cùng giờ, để so sánh công bằng khi kỳ này chưa hết.
		Instant previousFrom = startOf(today.minusDays(2L * days - 1));
		Instant previousTo = now.atZone(OrderStatsService.VN).minusDays(days).toInstant();
		Instant trendFrom = startOf(today.minusDays(TREND_DAYS - 1L));

		List<PlatformOrderRow> rows = orders.findPlatformOrderRows(
				previousFrom.isBefore(trendFrom) ? previousFrom : trendFrom, now);

		Totals current = new Totals();
		Totals previous = new Totals();
		long[] statusCounts = new long[OrderStatus.values().length];
		Map<LocalDate, BigDecimal> gmvByDay = new HashMap<>();
		Map<LocalDate, Long> completedByDay = new HashMap<>();

		for (PlatformOrderRow row : rows) {
			Instant createdAt = row.getCreatedAt();
			BigDecimal gmv = NO_REVENUE.contains(row.getStatus()) || row.getGoodsTotal() == null
					? BigDecimal.ZERO
					: row.getGoodsTotal();
			boolean completed = COMPLETED.contains(row.getStatus());

			if (!createdAt.isBefore(from)) {
				current.add(gmv, completed);
				statusCounts[row.getStatus().ordinal()]++;
			} else if (!createdAt.isBefore(previousFrom) && createdAt.isBefore(previousTo)) {
				previous.add(gmv, completed);
			}
			if (!createdAt.isBefore(trendFrom)) {
				LocalDate date = createdAt.atZone(OrderStatsService.VN).toLocalDate();
				gmvByDay.merge(date, gmv, BigDecimal::add);
				if (completed) {
					completedByDay.merge(date, 1L, Long::sum);
				}
			}
		}

		List<AdminPlatformStatsResponse.StatusCount> byStatus = new ArrayList<>();
		for (OrderStatus status : OrderStatus.values()) {
			byStatus.add(new AdminPlatformStatsResponse.StatusCount(
					status.name(), statusCounts[status.ordinal()]));
		}

		List<AdminPlatformStatsResponse.DailyPoint> daily = new ArrayList<>();
		for (LocalDate date = today.minusDays(TREND_DAYS - 1L); !date.isAfter(today); date = date.plusDays(1)) {
			daily.add(new AdminPlatformStatsResponse.DailyPoint(
					date,
					gmvByDay.getOrDefault(date, BigDecimal.ZERO),
					completedByDay.getOrDefault(date, 0L)));
		}

		List<AdminPlatformStatsResponse.TopShop> topShops = orders
				.findTopShops(from, now, NO_REVENUE, COMPLETED, PageRequest.of(0, TOP_SHOPS))
				.stream()
				.map(shop -> new AdminPlatformStatsResponse.TopShop(
						shop.getShopId(),
						shop.getGmv(),
						shop.getOrders(),
						shop.getCompletedOrders(),
						share(shop.getGmv(), current.gmv)))
				.toList();

		return new AdminPlatformStatsResponse(
				range,
				from,
				now,
				current.summary(),
				previous.summary(),
				byStatus,
				daily,
				topShops,
				disputes(now));
	}

	private AdminPlatformStatsResponse.Disputes disputes(Instant now) {
		long open = returns.countByStatus(ReturnStatus.DISPUTED);
		// Khiếu nại không đổi gì khi chờ admin, nên updatedAt là lúc buyer gửi khiếu nại.
		long overdue = returns.countByStatusAndUpdatedAtBefore(ReturnStatus.DISPUTED, now.minus(DISPUTE_SLA));
		long handled = returns.countByStatusInAndAdminNoteIsNotNull(
				List.of(ReturnStatus.RESOLVED, ReturnStatus.ADMIN_REJECTED));
		Double rate = open + handled == 0 ? null : (double) handled / (open + handled);
		return new AdminPlatformStatsResponse.Disputes(open, overdue, handled, rate);
	}

	private static Instant startOf(LocalDate date) {
		return date.atStartOfDay(OrderStatsService.VN).toInstant();
	}

	private static double share(BigDecimal part, BigDecimal total) {
		if (part == null || total.signum() == 0) {
			return 0;
		}
		return part.divide(total, 4, RoundingMode.HALF_UP).doubleValue();
	}

	private static final class Totals {
		private BigDecimal gmv = BigDecimal.ZERO;
		private long orders;
		private long completed;

		void add(BigDecimal value, boolean isCompleted) {
			gmv = gmv.add(value);
			orders++;
			if (isCompleted) {
				completed++;
			}
		}

		AdminPlatformStatsResponse.Summary summary() {
			return new AdminPlatformStatsResponse.Summary(gmv, orders, completed);
		}
	}
}
