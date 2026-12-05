"""Muc H: bao nguoi mua khi phieu ho tro duoc tra loi / dong, qua Event Bus (notification-service).

Cung envelope voi shared-events ({eventId, eventType, timestamp, payload}), topic exchange
`vmarket.events`, routing key = eventType.

Outbox nam ngay trong phieu: cung lenh cap nhat ghi tra loi/dong phieu them mot muc `notifications`
(nguyen tu voi thay doi cua phieu). Muc chi bi xoa sau khi RabbitMQ xac nhan (publisher confirm); gui
loi thi giu lai va thu lai theo backoff. eventId co dinh qua moi lan thu, notification-service khu
trung theo eventId nen gui lai khong tao thong bao thu hai.
"""
import json
import time
import uuid
from datetime import timedelta

from diagnostics import log_failure
from schemas import now

SUPPORT_TICKET_REPLIED = "SupportTicketReplied"
MAX_BACKOFF_SECONDS = 3600


def envelope(event_type, payload, event_id=None):
    return {"eventId": event_id or str(uuid.uuid4()), "eventType": event_type,
            "timestamp": int(time.time() * 1000), "payload": payload}


def notification(status, message):
    """Muc outbox ghi cung luc voi tra loi/dong phieu."""
    return {"eventId": str(uuid.uuid4()), "status": status, "message": message, "attempts": 0, "nextAt": now()}


def ticket_payload(ticket, entry):
    return {"ticketId": ticket["_id"], "userId": ticket["userId"], "conversationId": ticket.get("conversationId"),
            "status": entry["status"], "message": entry["message"]}


class TicketNotifier:
    """Gui cac muc outbox cua phieu; loi thi hen thu lai (30s, 60s, 120s... toi da 1 gio)."""

    def __init__(self, store, publisher, retry_seconds):
        self.store, self.publisher, self.retry_seconds = store, publisher, retry_seconds

    def deliver(self, ticket, due_only=False):
        """Blocking. Tra ve "SENT" khi moi thong bao cua phieu da duoc broker xac nhan, "QUEUED" neu con
        thong bao cho gui lai, None neu phieu khong co thong bao nao."""
        entries = ticket.get("notifications") or []
        if due_only:
            moment = now()
            entries = [e for e in entries if e["nextAt"] <= moment]
        if not entries:
            return None
        sent = True
        for entry in entries:
            if self.publisher.publish(SUPPORT_TICKET_REPLIED, ticket_payload(ticket, entry), entry["eventId"]):
                self.store.notification_sent(ticket["_id"], entry["eventId"])
                continue
            sent = False
            delay = min(self.retry_seconds * 2 ** entry.get("attempts", 0), MAX_BACKOFF_SECONDS)
            self.store.notification_failed(ticket["_id"], entry["eventId"], now() + timedelta(seconds=delay))
        return "SENT" if sent else "QUEUED"

    def retry_due(self):
        """Blocking; vong nen goi dinh ky. Tra ve so phieu da xu ly."""
        tickets = self.store.due_notifications(now())
        for ticket in tickets:
            self.deliver(ticket, due_only=True)
        return len(tickets)


class EventPublisher:
    def __init__(self, settings):
        self.settings = settings
        self.enabled = settings.events_enabled

    def publish(self, event_type, payload, event_id=None):
        """Blocking; goi qua asyncio.to_thread. Tra ve True chi khi broker da xac nhan (confirm)."""
        s = self.settings
        if not s.events_enabled:
            return False
        try:
            import pika
            parameters = pika.ConnectionParameters(
                host=s.rabbit_host, port=s.rabbit_port, connection_attempts=1, socket_timeout=3,
                blocked_connection_timeout=3, credentials=pika.PlainCredentials(s.rabbit_user, s.rabbit_password))
            connection = pika.BlockingConnection(parameters)
            try:
                channel = connection.channel()
                channel.exchange_declare(exchange=s.exchange, exchange_type="topic", durable=True)
                # Publisher confirm: basic_publish nem loi neu broker tu choi (nack) thay vi am tham mat.
                channel.confirm_delivery()
                channel.basic_publish(exchange=s.exchange, routing_key=event_type,
                                      body=json.dumps(envelope(event_type, payload, event_id)).encode(),
                                      properties=pika.BasicProperties(content_type="application/json",
                                                                      delivery_mode=2))
            finally:
                connection.close()
            return True
        except Exception as error:
            log_failure("chat_event_failed", error)
            return False


class NullPublisher:
    """Test stand-in. `failing=True` gia lap broker loi de kiem tra outbox giu va gui lai."""

    def __init__(self, failing=False):
        self.sent, self.ids, self.failing, self.enabled = [], [], failing, True

    def publish(self, event_type, payload, event_id=None):
        if self.failing:
            return False
        self.sent.append((event_type, payload))
        self.ids.append(event_id)
        return True
