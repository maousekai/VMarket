package com.vmarket.events;

import java.util.List;

/** Những phiên bản dòng giỏ đã được thanh toán qua VNPay. */
public record CartItemsPurchased(String orderId, String userId, List<Item> items) {
	public record Item(String productId, String variantId, String updatedAt) {
	}
}
