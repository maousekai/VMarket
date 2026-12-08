package com.vmarket.events;

/**
 * Danh mục tên sự kiện DÙNG CHUNG trên Event Bus.
 *
 * <p>Quy ước (PBL6-39): mỗi sự kiện có một tên duy nhất dạng PascalCase (khớp
 * danh mục SRS §8.1 Phụ lục A), tên này ĐỒNG THỜI là routing key khi publish
 * lên topic exchange {@code vmarket.events}. Các hằng số dưới đây KHÔNG liệt kê
 * hết — service có thể thêm nhưng phải cập nhật vào tài liệu {@code docs/event-bus.md}.
 */
public final class EventType {

	/** Product Catalog phát khi tạo sản phẩm mới → AI Search / Recommendation đồng bộ chỉ mục. */
	public static final String PRODUCT_CREATED = "ProductCreated";
	/** Product Catalog phát khi cập nhật sản phẩm. */
	public static final String PRODUCT_UPDATED = "ProductUpdated";
	/** Product Catalog phát khi xoá / gỡ sản phẩm. */
	public static final String PRODUCT_DELETED = "ProductDeleted";

	/** Shop Service phát khi duyệt gian hàng thành công. */
	public static final String SHOP_APPROVED = "ShopApproved";
	/** Shop Service phát khi đình chỉ gian hàng. */
	public static final String SHOP_SUSPENDED = "ShopSuspended";

	/** Order Service phát khi tạo đơn hàng. */
	public static final String ORDER_PLACED = "OrderPlaced";
	/** Order Service phát khi trạng thái đơn thay đổi. */
	public static final String ORDER_STATUS_CHANGED = "OrderStatusChanged";
	/** Order Service phát để dọn các dòng giỏ đã thanh toán qua VNPay. */
	public static final String CART_ITEMS_PURCHASED = "CartItemsPurchased";

	/** Product Catalog phát khi tạm giữ / giải phóng tồn kho theo đơn. */
	public static final String STOCK_RESERVED = "StockReserved";
	public static final String STOCK_RELEASED = "StockReleased";
	public static final String STOCK_RESERVATION_FAILED = "StockReservationFailed";
	/** Product Catalog phát sau khi Admin gỡ/khôi phục sản phẩm. */
	public static final String PRODUCT_MODERATED = "ProductModerated";
	/** Product Catalog phát khi Seller đã sửa và gửi lại sản phẩm bị gỡ. */
	public static final String PRODUCT_MODERATION_REQUESTED = "ProductModerationRequested";

	/** Payment Service phát theo kết quả giao dịch (IPN/return của VNPay). */
	public static final String PAYMENT_SUCCEEDED = "PaymentSucceeded";
	public static final String PAYMENT_FAILED = "PaymentFailed";
	/** Payment Service phat khi hoan tien da duoc xac nhan. */
	public static final String PAYMENT_REFUNDED = "PaymentRefunded";
	/** Payment Service phat khi tien ve sau khi don het han/huy va da tao yeu cau hoan. */
	public static final String LATE_PAYMENT_RECEIVED = "LatePaymentReceived";

	/** Delivery Service phát khi phân công shipper. */
	public static final String DELIVERY_ASSIGNED = "DeliveryAssigned";
	public static final String COD_COLLECTED = "CodCollected";
	public static final String DELIVERY_STATUS_CHANGED = "DeliveryStatusChanged";
	/** Delivery Service phat khi tu dong phan cong that bai -> bao admin. */
	public static final String DELIVERY_ASSIGNMENT_FAILED = "DeliveryAssignmentFailed";

	/** Review Service phát khi có đánh giá mới. */
	public static final String REVIEW_CREATED = "ReviewCreated";

	/** Order Service phát khi có yêu cầu trả hàng / hoàn tất trả hàng. */
	public static final String RETURN_REQUESTED = "ReturnRequested";
	public static final String RETURN_RESOLVED = "ReturnResolved";

	/** Chatbot Service (Python) phát khi quản trị viên trả lời / đóng phiếu hỗ trợ. Xem {@link SupportTicketReplied}. */
	public static final String SUPPORT_TICKET_REPLIED = "SupportTicketReplied";

	/** Hành vi xem (Recommendation), thêm giỏ (Cart), mua (Order) → Recommendation huấn luyện gợi ý. Xem {@link UserBehaviorTracked}. */
	public static final String USER_BEHAVIOR_TRACKED = "UserBehaviorTracked";

	private EventType() {
	}
}
