package com.vmarket.order.entity;

import com.vmarket.order.exception.IllegalOrderTransitionException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Một đơn hàng (FR-ORDER-01).
 *
 * <p><b>Địa chỉ giao hàng là snapshot</b> — các cột {@code recipientName}...
 * {@code streetAddress} được chép từ sổ địa chỉ của user-service tại thời điểm đặt
 * hàng, KHÔNG tham chiếu lại bảng {@code addresses}: người dùng sửa/xoá địa chỉ
 * sau đó không được làm đổi thông tin của đơn đã đặt.
 *
 * <p>Tham chiếu liên hệ với service khác chỉ là id trần (không FK): {@code userId}
 * thuộc CSDL của auth-service, {@code productId}/{@code shopId} thuộc CSDL của
 * product-service — SRS mục 5 quy định database-per-service.
 */
@Entity
@Table(
		name = "orders",
		uniqueConstraints = {
			@UniqueConstraint(
					name = "idx_orders_user_idempotency",
					columnNames = {"user_id", "idempotency_key"})
		})
@Getter
@Setter
@NoArgsConstructor
public class Order extends BaseEntity {

	@Column(name = "user_id", nullable = false, length = ID_LENGTH)
	private String userId;

	/** Chỉ đổi qua {@link #transitionTo(OrderStatus)}; setter chỉ dùng để gán trạng thái ban đầu. */
	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	@Setter(AccessLevel.NONE)
	private OrderStatus status;

	/** Trục thanh toán (PBL6-63); chỉ đổi qua {@link #markPaid()} / {@link #transitionTo}. */
	@Enumerated(EnumType.STRING)
	@Column(name = "payment_status", nullable = false, length = 20)
	@Setter(AccessLevel.NONE)
	private PaymentStatus paymentStatus = PaymentStatus.UNPAID;
    @Column(name = "payment_method", nullable = false, length = 10) private String paymentMethod = "COD";
    @Column(name = "payment_expires_at") private Instant paymentExpiresAt;
    @Column(name = "stock_reserved", nullable = false) private boolean stockReserved;


	@Column(name = "recipient_name", nullable = false, length = 100)
	private String recipientName;

	@Column(nullable = false, length = 20)
	private String phone;

	@Column(nullable = false, length = 100)
	private String province;

	/** Quận/huyện — nullable vì Đà Nẵng bỏ cấp này từ 01/07/2025. */
	@Column(length = 100)
	private String district;

	@Column(nullable = false, length = 100)
	private String ward;

	@Column(name = "street_address", nullable = false, length = 255)
	private String streetAddress;

	/** Ghi chú cho người bán / shipper. */
	@Column(length = 255)
	private String note;

	/**
	 * Khoá chống tạo đơn trùng khi retry hoặc gửi đồng thời. Mỗi cặp
	 * {@code (userId, idempotencyKey)} là duy nhất: client gửi lại cùng key
	 * thì nhận lại đơn đã tạo. {@code null} nếu client không gửi header
	 * {@code Idempotency-Key} — NULL không vi phạm UNIQUE.
	 */
	@Column(name = "idempotency_key", length = 64)
	private String idempotencyKey;

	/**
	 * Tổng tiền = tổng {@code lineTotal} của các item.
	 *
	 * <p>Được tính một lần lúc tạo đơn và không bao giờ đổi theo giá hiện tại của
	 * sản phẩm: đơn hàng là một giao dịch đã chốt, giá đổi sau chỉ ảnh hưởng đơn mới.
	 */
	@Column(name = "total_amount", nullable = false, precision = 12, scale = 2)
	private BigDecimal totalAmount;

	@CreationTimestamp
	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	@UpdateTimestamp
	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	@Column(name = "delivered_at")
	private Instant deliveredAt;

	/** Toa do diem giao chep tu dia chi luc dat hang (review PR 68, muc 4.10); co the null. */
	@Column(name = "latitude")
	private Double latitude;

	@Column(name = "longitude")
	private Double longitude;

	/**
	 * Lớp phòng thủ bổ sung cho các đường ghi không đi qua khoá dòng (PBL6-53).
	 * Các luồng hiện tại đều tuần tự hoá bằng {@code PESSIMISTIC_WRITE} /
	 * {@code SELECT ... FOR UPDATE}. Lưu ý: chỉ sửa {@link OrderItem} thì version
	 * của đơn không tăng, nên ghi item vẫn phải giữ khoá dòng của đơn.
	 */
	@Version
	@Column(name = "version", nullable = false)
	private Long version;

	/**
	 * Item của đơn. {@code mappedBy} + {@code cascade ALL} để lưu đơn là lưu trọn
	 * bộ item trong cùng transaction (một đơn không item là đơn hỏng). items được
	 * gán từ bên trong service nên khởi tạo danh sách rỗng thay vì null.
	 *
	 * <p>{@code @OrderBy("id")} — ULID sắp theo thời gian nên item hiện theo đúng
	 * thứ tự thêm vào, ổn định giữa các lần đọc.
	 */
	@OneToMany(mappedBy = "order", fetch = FetchType.EAGER, cascade = CascadeType.ALL, orphanRemoval = true)
	@OrderBy("id ASC")
	private List<OrderItem> items = new ArrayList<>();

	/**
	 * Gán trạng thái ban đầu cho đơn mới. Đơn đã có trạng thái thì phải đi qua
	 * {@link #transitionTo(OrderStatus)}.
	 */
	public void setStatus(OrderStatus initial) {
		if (status != null) {
			throw new IllegalStateException("Đơn " + getId() + " đã có trạng thái " + status
					+ "; dùng transitionTo()");
		}
		this.status = initial;
	}

	/**
	 * Điểm DUY NHẤT đổi trạng thái đơn đã tồn tại (PBL6-63). Cạnh không có trong bảng của
	 * {@link OrderStatus} → {@link IllegalOrderTransitionException} (409).
	 *
	 * <p>Hệ quả trên trục thanh toán đi cùng: COD giao thành công thì coi như đã thu tiền
	 * (UNPAID → PAID); đơn đã thu tiền chuyển sang chờ hoàn tiền (PAID → REFUND_PENDING) khi bị huỷ
	 * hoặc hàng đã hoàn về shop. Payment-service xử lý hoàn tiền khi nhận sự kiện đổi trạng thái.
	 *
	 * @return trạng thái trước khi chuyển
	 */
	public OrderStatus transitionTo(OrderStatus next) {
		OrderStatus previous = status;
		if (previous == null || !previous.canTransitionTo(next)) {
			throw new IllegalOrderTransitionException(getId(), previous, next);
		}
		status = next;
		if (next == OrderStatus.DELIVERED && "COD".equals(paymentMethod)
				&& paymentStatus == PaymentStatus.UNPAID) {
			paymentStatus = PaymentStatus.PAID;
		} else if ((next == OrderStatus.CANCELLED || next == OrderStatus.RETURNED_TO_SELLER)
				&& paymentStatus == PaymentStatus.PAID) {
			markRefundPending();
		}
		return previous;
	}

	/** Ghi nhận đã thu tiền; thu lần hai / thu sau khi đã hoàn → 409. */
	public void markPaid() {
		movePayment(PaymentStatus.PAID);
	}

	/** Đánh dấu đang chờ hoàn tiền. Mỗi khoản đã thu chỉ chuyển sang chờ hoàn một lần. */
	public void markRefundPending() {
		movePayment(PaymentStatus.REFUND_PENDING);
	}

	/** Payment-service đã hoàn xong khoản tiền đang chờ hoàn (PaymentRefunded). */
	public void markRefunded() {
		movePayment(PaymentStatus.REFUNDED);
	}

	/**
	 * Payment-service xác nhận đã hoàn đủ số tiền đã thu. Nếu order-service chưa kịp ghi nhận các bước
	 * trước (event tới sai thứ tự, hoặc đơn cũ trước V15 vẫn UNPAID) thì đi lần lượt qua từng cạnh hợp
	 * lệ của trục thanh toán thay vì nhảy thẳng.
	 */
	public void markFullyRefunded() {
		if (paymentStatus == PaymentStatus.UNPAID) markPaid();
		if (paymentStatus == PaymentStatus.PAID) markRefundPending();
		if (paymentStatus == PaymentStatus.REFUND_PENDING) markRefunded();
	}

	private void movePayment(PaymentStatus next) {
		if (!paymentStatus.canTransitionTo(next)) {
			throw new IllegalOrderTransitionException(getId(), paymentStatus, next);
		}
		paymentStatus = next;
	}
}
