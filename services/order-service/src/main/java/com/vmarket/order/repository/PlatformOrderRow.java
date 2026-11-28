package com.vmarket.order.repository;

import java.math.BigDecimal;
import java.time.Instant;

import com.vmarket.order.entity.OrderStatus;

/** Một đơn hàng toàn sàn kèm tổng tiền hàng của các item (không gồm phí giao). */
public interface PlatformOrderRow {

	String getOrderId();

	OrderStatus getStatus();

	Instant getCreatedAt();

	BigDecimal getGoodsTotal();
}
