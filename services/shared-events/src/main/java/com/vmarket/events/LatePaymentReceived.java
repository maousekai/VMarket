package com.vmarket.events;

/**
 * Payment Service phat khi tien VNPay ve SAU khi don da het han/bi huy. Don khong duoc hoi sinh va
 * khong phat {@code PaymentSucceeded} (tranh tru kho/thong bao thanh cong); Payment Service da tao yeu
 * cau hoan {@code amount}. Order Service dung event nay de ghi nhan don da thu tien va dang cho hoan.
 */
public record LatePaymentReceived(String orderId, long amount) {
}
