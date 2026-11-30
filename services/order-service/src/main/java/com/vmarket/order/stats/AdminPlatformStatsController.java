package com.vmarket.order.stats;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/** Tổng quan toàn sàn cho admin; quyền ADMIN do SecurityConfig áp cho /api/orders/admin/**. */
@Tag(name = "Admin Orders", description = "Giám sát đơn hàng toàn sàn và phân xử tranh chấp (FR-ORD-05, FR-ORD-07)")
@SecurityRequirement(name = "bearerAuth")
@RestController
@RequestMapping("/api/orders/admin/stats")
@RequiredArgsConstructor
public class AdminPlatformStatsController {

	private final AdminPlatformStatsService service;

	@Operation(summary = "Số liệu tổng quan toàn sàn (UC-18)",
			description = "GMV, số đơn và % so với kỳ trước, đơn theo trạng thái, xu hướng 30 ngày, "
					+ "top 5 gian hàng theo doanh thu và khiếu nại đang mở.")
	@GetMapping
	public AdminPlatformStatsResponse stats(
			@Parameter(description = "today, 7d hoặc 30d") @RequestParam(defaultValue = "7d") String range) {
		return service.stats(range);
	}
}
