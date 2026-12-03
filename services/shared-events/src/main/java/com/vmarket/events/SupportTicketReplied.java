package com.vmarket.events;

/**
 * Chatbot Service phát khi quản trị viên trả lời phiếu hỗ trợ (có thể kèm đóng phiếu).
 * Notification Service báo cho người mua đã mở phiếu.
 *
 * @param ticketId       mã phiếu
 * @param userId         người mua mở phiếu (người nhận thông báo)
 * @param conversationId hội thoại trợ lý đã tạo phiếu, có thể null
 * @param status         {@code ANSWERED} hoặc {@code CLOSED}
 * @param message        nội dung trả lời (cắt tối đa 300 ký tự)
 */
public record SupportTicketReplied(
		String ticketId,
		String userId,
		String conversationId,
		String status,
		String message) {
}
