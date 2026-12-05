package com.vmarket.order.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import com.vmarket.order.entity.Order;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * Một đơn hàng trả ra cho client (FR-ORDER-01/02).
 *
 * <p>Item được nạp EAGER cùng đơn nên {@code from(order)} tự đủ dữ liệu; phương
 * thức nhận {@code items} tách riêng dùng khi service nạp item bằng query riêng.
 */
@Schema(name = "OrderResponse", description = "Đơn hàng")
public record OrderResponse(

		@Schema(example = "01JC4X9Q2W5R8T6V8N0P4S6A2B") String id,

		@Schema(example = "PENDING") String status,

		@Schema(example = "Nguyễn Văn An") String recipientName,

		@Schema(example = "0912345678") String phone,

		@Schema(example = "Đà Nẵng") String province,

		@Schema(example = "Hải Châu") String district,

		@Schema(example = "Thạch Thang") String ward,

		@Schema(example = "54 Nguyễn Lương Bằng") String streetAddress,

		String note,

		@Schema(example = "1250000.00") BigDecimal totalAmount,

		@Schema(example = "01JC4X9Q2W5R8T6V8N0P4S6A2C") Instant createdAt,

		List<OrderItemResponse> items, String paymentMethod, Instant paymentExpiresAt, boolean stockReserved,

		@Schema(description = "Lần đổi trạng thái gần nhất") Instant updatedAt,

		@Schema(description = "Thời điểm giao thành công; hạn trả hàng 7 ngày tính từ đây")
		Instant deliveredAt,

		@Schema(description = "Vĩ độ điểm giao (người mua chọn trên bản đồ); có thể null")
		Double latitude,

		@Schema(description = "Kinh độ điểm giao; có thể null")
		Double longitude,

		@Schema(example = "PAID", allowableValues = {"UNPAID", "PAID", "REFUND_PENDING", "REFUNDED"},
				description = "Trạng thái thanh toán theo đơn. PAID dựa trên PaymentSucceeded với VNPAY"
						+ " hoặc DELIVERED với COD. Payment-service xác nhận thu COD qua COD_COLLECTED."
						+ " REFUND_PENDING nghĩa là đơn đang chờ payment-service xử lý hoàn tiền (kể cả tiền"
						+ " VNPay về sau khi đơn đã hết hạn/huỷ); REFUNDED chỉ khi payment-service báo đã hoàn"
						+ " đủ mọi khoản (PaymentRefunded với fullyRefunded=true)."
						+ " Đơn đã huỷ hoặc hoàn về shop TRƯỚC khi có trục thanh toán (migration V15) giữ"
						+ " UNPAID dù có thể đã thu/hoàn tiền: với các đơn cũ đó field này không đáng tin,"
						+ " xem payment-service.")
		String paymentStatus) {

	public static OrderResponse from(Order order) {
		return new OrderResponse(
				order.getId(),
				order.getStatus().name(),
				order.getRecipientName(),
				order.getPhone(),
				order.getProvince(),
				order.getDistrict(),
				order.getWard(),
				order.getStreetAddress(),
				order.getNote(),
				order.getTotalAmount(),
				order.getCreatedAt(),
				order.getItems().stream().map(OrderItemResponse::from).toList(), order.getPaymentMethod(), order.getPaymentExpiresAt(), order.isStockReserved(),
				order.getUpdatedAt(), order.getDeliveredAt(), order.getLatitude(), order.getLongitude(),
				order.getPaymentStatus().name());
	}
}
