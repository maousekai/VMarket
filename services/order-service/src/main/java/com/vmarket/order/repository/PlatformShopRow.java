package com.vmarket.order.repository;

import java.math.BigDecimal;

/** Doanh thu và số đơn của một gian hàng trong khoảng thống kê toàn sàn. */
public interface PlatformShopRow {

	String getShopId();

	BigDecimal getGmv();

	long getOrders();

	long getCompletedOrders();
}
