"""Muc H: bao nguoi mua khi phieu ho tro duoc tra loi / dong, qua Event Bus (notification-service).

Cung envelope voi shared-events ({eventId, eventType, timestamp, payload}), topic exchange
`vmarket.events`, routing key = eventType. Gui that bai chi ghi log: phieu van duoc luu, nguoi mua
van thay tra loi trong muc Phieu ho tro.
"""
import json
import time
import uuid

from diagnostics import log_failure

SUPPORT_TICKET_REPLIED = "SupportTicketReplied"


def envelope(event_type, payload):
    return {"eventId": str(uuid.uuid4()), "eventType": event_type, "timestamp": int(time.time() * 1000),
            "payload": payload}


class EventPublisher:
    def __init__(self, settings):
        self.settings = settings

    def publish(self, event_type, payload):
        """Blocking; goi qua asyncio.to_thread. Tra ve True neu da gui."""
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
                channel.basic_publish(exchange=s.exchange, routing_key=event_type,
                                      body=json.dumps(envelope(event_type, payload)).encode(),
                                      properties=pika.BasicProperties(content_type="application/json",
                                                                      delivery_mode=2))
            finally:
                connection.close()
            return True
        except Exception as error:
            log_failure("chat_event_failed", error)
            return False


class NullPublisher:
    def __init__(self):
        self.sent = []

    def publish(self, event_type, payload):
        self.sent.append((event_type, payload))
        return True
