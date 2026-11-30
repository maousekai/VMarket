package com.vmarket.order.stats;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * Tổng quan toàn sàn cho trang admin (UC-18).
 *
 * <p>{@code current} là kỳ đang xem, {@code previous} là kỳ liền trước cùng độ dài để tính
 * % tăng giảm. {@code daily} luôn là 30 ngày gần nhất, không phụ thuộc kỳ đang xem.
 */
public record AdminPlatformStatsResponse(
		String range,
		Instant from,
		Instant to,
		Summary current,
		Summary previous,
		List<StatusCount> byStatus,
		List<DailyPoint> daily,
		List<TopShop> topShops,
		Disputes disputes) {

	/** GMV = tổng tiền hàng của đơn, trừ đơn huỷ, giao thất bại hoặc đã hoàn về shop. */
	public record Summary(BigDecimal gmv, long orders, long completedOrders) {
	}

	public record StatusCount(String status, long count) {
	}

	public record DailyPoint(LocalDate date, BigDecimal gmv, long completedOrders) {
	}

	/** {@code share} là tỉ trọng GMV của gian hàng trong GMV toàn sàn của kỳ, từ 0 đến 1. */
	public record TopShop(String shopId, BigDecimal gmv, long orders, long completedOrders, double share) {
	}

	/**
	 * Khiếu nại: buyer khiếu nại lên admin sau khi seller từ chối trả hàng.
	 *
	 * @param open khiếu nại đang chờ admin phân xử
	 * @param overdue khiếu nại chờ quá 48 giờ
	 * @param handled khiếu nại admin đã phân xử
	 * @param resolutionRate handled / (handled + open), null khi chưa có khiếu nại nào
	 */
	public record Disputes(long open, long overdue, long handled, Double resolutionRate) {
	}
}
