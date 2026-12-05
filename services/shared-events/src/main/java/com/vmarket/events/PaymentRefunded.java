package com.vmarket.events;

/**
 * Payment Service phat khi mot khoan hoan tien cho don da duoc xac nhan chuyen tra.
 *
 * <p>Mot don co the co nhieu khoan hoan (tra hang mot phan, huy don...). {@code fullyRefunded} do
 * Payment Service tinh ngay khi xac nhan: {@code true} khi khong con khoan hoan nao PENDING va tong
 * cac khoan COMPLETED da bang so tien da thu. Event cu (truoc khi co field) mang {@code null}: nguoi
 * nhan khong duoc suy ra la da hoan du.
 */
public record PaymentRefunded(String orderId, long amount, String reason, Boolean fullyRefunded) {

	public PaymentRefunded(String orderId, long amount, String reason) {
		this(orderId, amount, reason, null);
	}
}
