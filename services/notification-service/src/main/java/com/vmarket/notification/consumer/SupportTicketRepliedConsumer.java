package com.vmarket.notification.consumer;

import org.springframework.stereotype.Component;

import com.vmarket.events.EventConsumer;
import com.vmarket.events.EventEnvelope;
import com.vmarket.events.EventType;
import com.vmarket.events.SupportTicketReplied;
import com.vmarket.notification.service.NotificationDispatcher;
import com.vmarket.notification.service.NotificationTemplates;

/** SupportTicketReplied (chatbot-service) -> người mua: quản trị viên đã trả lời / đóng phiếu hỗ trợ. */
@Component
public class SupportTicketRepliedConsumer implements EventConsumer<SupportTicketReplied> {

	private final NotificationDispatcher dispatcher;
	private final NotificationTemplates templates;

	public SupportTicketRepliedConsumer(NotificationDispatcher dispatcher, NotificationTemplates templates) {
		this.dispatcher = dispatcher;
		this.templates = templates;
	}

	@Override
	public String eventType() {
		return EventType.SUPPORT_TICKET_REPLIED;
	}

	@Override
	public Class<SupportTicketReplied> payloadType() {
		return SupportTicketReplied.class;
	}

	@Override
	public void handle(SupportTicketReplied event, EventEnvelope envelope) {
		if (event.userId() == null || event.userId().isBlank() || event.ticketId() == null) {
			return;
		}
		dispatcher.deliver(event.userId(),
				templates.supportTicketReplied(event.ticketId(), "CLOSED".equals(event.status()), event.message()),
				envelope);
	}
}
