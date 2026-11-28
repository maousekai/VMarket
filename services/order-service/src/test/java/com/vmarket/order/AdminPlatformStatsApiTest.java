package com.vmarket.order;

import static org.hamcrest.Matchers.closeTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import com.vmarket.order.entity.Order;
import com.vmarket.order.entity.OrderItem;
import com.vmarket.order.entity.OrderReturn;
import com.vmarket.order.entity.OrderStatus;
import com.vmarket.order.entity.ReturnStatus;
import com.vmarket.order.repository.OrderRepository;
import com.vmarket.order.repository.OrderReturnRepository;

/** Tổng quan toàn sàn cho admin (UC-18): GET /api/orders/admin/stats. */
@SpringBootTest(properties =
		"spring.datasource.url=jdbc:h2:mem:order_admin_stats;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
@AutoConfigureMockMvc
class AdminPlatformStatsApiTest {

	private static final String SECRET = "test-only-secret-0123456789-0123456789-0123456789";
	private static final String SHOP_A = "01JBQ9SHOP000000000STATSA1";
	private static final String SHOP_B = "01JBQ9SHOP000000000STATSB1";
	/** 12:00 ngày 06/11/2026 giờ Việt Nam. */
	private static final Instant NOW = Instant.parse("2026-11-06T05:00:00Z");

	@Autowired MockMvc mvc;
	@Autowired OrderRepository orders;
	@Autowired OrderReturnRepository returns;
	@Autowired JdbcTemplate jdbc;

	@MockitoBean Clock clock;

	@BeforeEach
	void fixClock() {
		when(clock.instant()).thenReturn(NOW);
	}

	@AfterEach
	void cleanUp() {
		returns.deleteAll();
		orders.deleteAll();
	}

	private static String token(String role) {
		return TestTokens.bearer(TestTokens.accessToken(SECRET, "01JBQ9USER0000000000STATS1", List.of(role)));
	}

	private Order order(OrderStatus status, String createdAt, Object... shopAndAmount) {
		Order order = new Order();
		order.setUserId("buyer-1");
		order.setStatus(status);
		order.setRecipientName("Người mua");
		order.setPhone("0901234567");
		order.setProvince("Đà Nẵng");
		order.setWard("Thạch Thang");
		order.setStreetAddress("54 Nguyễn Lương Bằng");
		BigDecimal total = BigDecimal.ZERO;
		for (int index = 0; index < shopAndAmount.length; index += 2) {
			BigDecimal amount = new BigDecimal(shopAndAmount[index + 1].toString());
			OrderItem item = new OrderItem();
			item.setOrder(order);
			item.setProductId("product-" + index);
			item.setShopId((String) shopAndAmount[index]);
			item.setQuantity(1);
			item.setUnitPrice(amount);
			item.setLineTotal(amount);
			order.getItems().add(item);
			total = total.add(amount);
		}
		order.setTotalAmount(total);
		orders.saveAndFlush(order);
		jdbc.update("update orders set created_at = ? where id = ?",
				Timestamp.from(Instant.parse(createdAt)), order.getId());
		return order;
	}

	private void dispute(Order order, ReturnStatus status, String adminNote, Instant updatedAt) {
		OrderReturn item = new OrderReturn();
		item.setOrderId(order.getId());
		item.setUserId("buyer-1");
		item.setShopId(SHOP_A);
		item.setStatus(status);
		item.setReason("Hàng vỡ");
		item.setAdminNote(adminNote);
		returns.saveAndFlush(item);
		if (updatedAt != null) {
			jdbc.update("update order_returns set updated_at = ? where id = ?",
					Timestamp.from(updatedAt), item.getId());
		}
	}

	@Test
	void summarisesTheSelectedPeriodAgainstThePreviousOne() throws Exception {
		Order delivered = order(OrderStatus.DELIVERED, "2026-11-05T03:00:00Z", SHOP_A, 300000);
		order(OrderStatus.PROCESSING, "2026-11-01T03:00:00Z", SHOP_A, 300000, SHOP_B, 100000);
		order(OrderStatus.CANCELLED, "2026-11-02T03:00:00Z", SHOP_B, 500000);
		// Kỳ trước (24/10 → 30/10 12:00 giờ VN).
		order(OrderStatus.COMPLETED, "2026-10-28T03:00:00Z", SHOP_A, 200000);
		// 30/10 13:00 giờ VN: sau mốc cắt của kỳ trước, trước kỳ này — chỉ vào biểu đồ 30 ngày.
		order(OrderStatus.DELIVERED, "2026-10-30T06:00:00Z", SHOP_B, 999000);

		dispute(delivered, ReturnStatus.DISPUTED, null, Instant.parse("2026-11-01T00:00:00Z"));
		dispute(delivered, ReturnStatus.DISPUTED, null, null);
		dispute(delivered, ReturnStatus.RESOLVED, "Admin chấp thuận khiếu nại", null);
		dispute(delivered, ReturnStatus.RESOLVED, null, null); // seller tự đồng ý, không qua admin

		mvc.perform(get("/api/orders/admin/stats").param("range", "7d")
						.header("Authorization", token("ADMIN")))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.range").value("7d"))
				.andExpect(jsonPath("$.from").value("2026-10-30T17:00:00Z"))
				.andExpect(jsonPath("$.current.gmv").value(700000.0))
				.andExpect(jsonPath("$.current.orders").value(3))
				.andExpect(jsonPath("$.current.completedOrders").value(1))
				.andExpect(jsonPath("$.previous.gmv").value(200000.0))
				.andExpect(jsonPath("$.previous.orders").value(1))
				.andExpect(jsonPath("$.byStatus[?(@.status=='DELIVERED')].count").value(1))
				.andExpect(jsonPath("$.byStatus[?(@.status=='PROCESSING')].count").value(1))
				.andExpect(jsonPath("$.byStatus[?(@.status=='CANCELLED')].count").value(1))
				.andExpect(jsonPath("$.byStatus[?(@.status=='COMPLETED')].count").value(0))
				.andExpect(jsonPath("$.daily", hasSize(30)))
				.andExpect(jsonPath("$.daily[29].date").value("2026-11-06"))
				.andExpect(jsonPath("$.daily[?(@.date=='2026-11-05')].gmv").value(300000.0))
				.andExpect(jsonPath("$.daily[?(@.date=='2026-11-05')].completedOrders").value(1))
				.andExpect(jsonPath("$.daily[?(@.date=='2026-10-30')].gmv").value(999000.0))
				.andExpect(jsonPath("$.daily[?(@.date=='2026-11-02')].gmv").value(0))
				.andExpect(jsonPath("$.topShops", hasSize(2)))
				.andExpect(jsonPath("$.topShops[0].shopId").value(SHOP_A))
				.andExpect(jsonPath("$.topShops[0].gmv").value(600000.0))
				.andExpect(jsonPath("$.topShops[0].orders").value(2))
				.andExpect(jsonPath("$.topShops[0].completedOrders").value(1))
				.andExpect(jsonPath("$.topShops[0].share", closeTo(0.8571, 0.0001)))
				.andExpect(jsonPath("$.topShops[1].shopId").value(SHOP_B))
				.andExpect(jsonPath("$.topShops[1].orders").value(1))
				.andExpect(jsonPath("$.disputes.open").value(2))
				.andExpect(jsonPath("$.disputes.overdue").value(1))
				.andExpect(jsonPath("$.disputes.handled").value(1))
				.andExpect(jsonPath("$.disputes.resolutionRate", closeTo(1.0 / 3, 0.0001)));
	}

	@Test
	void todayStartsAtMidnightInVietnam() throws Exception {
		order(OrderStatus.PENDING, "2026-11-05T18:00:00Z", SHOP_A, 50000); // 06/11 01:00 giờ VN
		order(OrderStatus.PENDING, "2026-11-05T01:00:00Z", SHOP_A, 70000); // 05/11 08:00 giờ VN

		mvc.perform(get("/api/orders/admin/stats").param("range", "today")
						.header("Authorization", token("ADMIN")))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.current.orders").value(1))
				.andExpect(jsonPath("$.current.gmv").value(50000.0))
				.andExpect(jsonPath("$.previous.orders").value(1))
				.andExpect(jsonPath("$.disputes.resolutionRate").value(nullValue()));
	}

	@Test
	void rejectsAnUnknownRange() throws Exception {
		mvc.perform(get("/api/orders/admin/stats").param("range", "90d")
						.header("Authorization", token("ADMIN")))
				.andExpect(status().isBadRequest());
	}

	@Test
	void isOnlyForAdmins() throws Exception {
		mvc.perform(get("/api/orders/admin/stats").header("Authorization", token("BUYER")))
				.andExpect(status().isForbidden());
	}
}
