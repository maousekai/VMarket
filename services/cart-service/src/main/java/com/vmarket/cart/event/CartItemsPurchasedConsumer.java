package com.vmarket.cart.event;

import org.springframework.stereotype.Component;

import com.vmarket.cart.service.CartService;
import com.vmarket.events.CartItemsPurchased;
import com.vmarket.events.EventConsumer;
import com.vmarket.events.EventEnvelope;
import com.vmarket.events.EventType;

import lombok.RequiredArgsConstructor;

@Component
@RequiredArgsConstructor
public class CartItemsPurchasedConsumer implements EventConsumer<CartItemsPurchased> {
	private final CartService cartService;

	@Override
	public String eventType() {
		return EventType.CART_ITEMS_PURCHASED;
	}

	@Override
	public Class<CartItemsPurchased> payloadType() {
		return CartItemsPurchased.class;
	}

	@Override
	public void handle(CartItemsPurchased payload, EventEnvelope envelope) {
		cartService.removePurchasedItems(payload);
	}
}
