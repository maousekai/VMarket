import asyncio
import logging
import re
from contextlib import asynccontextmanager

from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from starlette.exceptions import HTTPException

from auth import identify, require
from chat import ChatService, unavailable
from diagnostics import log_failure
from events import EventPublisher, TicketNotifier, notification
from knowledge import KnowledgeIndex, create_embedder
from llm import Answerer
from manage import ingest_faq
from orders import OrderClient
from schemas import (CONVERSATION_ID, ChatError, ChatRequest, FeedbackRequest, TicketReplyRequest, cursor_of,
                     error_response, iso, parse_cursor,
                     public_conversation, public_message,
                     public_ticket)
from settings import Settings
from store import ChatStore

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)


class UpgradeNoise(logging.Filter):
    """The gateway's HTTP client offers an h2c upgrade on every request. uvicorn serves the request
    over HTTP/1.1 anyway but logs two warnings each time; drop only those."""

    def filter(self, record):
        message = record.getMessage()
        return "Unsupported upgrade request" not in message and "No supported WebSocket library" not in message


logging.getLogger("uvicorn.error").addFilter(UpgradeNoise())

BASE = "/api/ai/chat"
CONVERSATION = re.compile(CONVERSATION_ID)
TICKET_ID = re.compile(r"[0-9A-F]{12}|T\d{1,6}")
MESSAGE_ID = re.compile(r"[0-9a-f]{32}|m[0-9]{1,6}")
TICKET_STATUS = r"^(OPEN|ANSWERED|CLOSED|DUPLICATE)$"


def create_app(settings=None, store=None, embedder=None, answerer=None, orders=None, publisher=None):
    settings = settings or Settings.load()
    store = store or ChatStore(settings)
    embedder = embedder or create_embedder(settings)
    answerer = answerer or Answerer(settings)
    orders = orders or OrderClient(settings)
    publisher = publisher or EventPublisher(settings)

    def prepare():
        store.ensure_indexes()
        if not store.has_chunks(embedder.fingerprint):
            # First start: load the bundled FAQ so the assistant is not empty out of the box.
            ingest_faq(store, embedder)

    index = KnowledgeIndex(store, embedder, settings, prepare)
    service = ChatService(settings, store, index, answerer, orders)
    notifier = TicketNotifier(store, publisher, settings.event_retry_seconds)

    async def retry_notifications():
        while True:
            await asyncio.sleep(settings.event_retry_seconds)
            try:
                await asyncio.to_thread(notifier.retry_due)
            except Exception as error:
                log_failure("chat_event_retry_failed", error)

    @asynccontextmanager
    async def lifespan(app):
        try:
            # MongoDB may start after this service: a failure here is retried by the next request.
            await asyncio.to_thread(index.current)
        except Exception as error:
            log_failure("chat_startup_degraded", error)
        retry = asyncio.create_task(retry_notifications()) if settings.events_enabled else None
        yield
        if retry:
            retry.cancel()
        await answerer.client.aclose()
        await orders.client.aclose()
        embedder.close()
        store.close()

    app = FastAPI(title="VMarket AI Chatbot", version="1.0.0", lifespan=lifespan)
    app.state.index = index
    app.state.notifier = notifier
    app.add_middleware(CORSMiddleware, allow_origins=[s.strip() for s in settings.cors.split(",") if s.strip()],
                       allow_credentials=True, allow_methods=["GET", "POST"],
                       allow_headers=["Content-Type", "Authorization"])

    @app.exception_handler(ChatError)
    async def chat_error(request, error):
        return error_response(error, request.url.path)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request, error):
        return error_response(ChatError(400, "INVALID_REQUEST", "Yêu cầu không hợp lệ"), request.url.path)

    @app.exception_handler(HTTPException)
    async def http_error(request, error):
        return error_response(ChatError(error.status_code, "NOT_FOUND" if error.status_code == 404 else "HTTP_ERROR",
                                        str(error.detail)), request.url.path)

    def identity(request):
        return identify(request.headers.get("authorization"), settings.jwt_secret)

    async def owned(function, *args):
        try:
            return await asyncio.to_thread(function, *args)
        except Exception as error:
            log_failure("chat_store_failed", error)
            raise unavailable() from None

    @app.post(BASE + "/messages")
    async def send_message(request: Request, body: ChatRequest):
        return await service.reply(identity(request), body)

    @app.get(BASE + "/conversations")
    async def conversations(request: Request):
        user = require(identity(request))
        return {"conversations": [public_conversation(c) for c in await owned(store.list_conversations, user.user_id)]}

    @app.get(BASE + "/conversations/{conversation_id}/messages")
    async def messages(request: Request, conversation_id: str, before: str | None = Query(None, max_length=64),
                       limit: int = Query(100, ge=1, le=200)):
        """Newest messages first page, oldest first inside it; `nextCursor` reads further back."""
        user = require(identity(request))
        start = parse_cursor(before) if before is not None else None
        owner = user.user_id
        if not CONVERSATION.fullmatch(conversation_id):
            owner = None
        elif not await owned(store.conversation, owner, conversation_id):
            # An ADMIN following up a support ticket may read the conversation it was raised from,
            # and only that: conversations without a ticket stay private to their owner.
            owner = await owned(store.ticket_owner, conversation_id) if user.admin else None
        if not owner:
            raise ChatError(404, "CONVERSATION_NOT_FOUND", "Không tìm thấy hội thoại")
        found, more = await owned(store.message_page, owner, conversation_id, limit, start)
        return {"conversationId": conversation_id, "messages": [public_message(m) for m in found],
                "hasMore": more, "nextCursor": cursor_of(found[0]) if more else None}

    @app.get(BASE + "/tickets")
    async def tickets(request: Request, status: str | None = Query(None, pattern=TICKET_STATUS)):
        """A buyer sees their own tickets; an ADMIN sees every ticket to follow up."""
        user = require(identity(request))
        found = await owned(store.list_tickets, None if user.admin else user.user_id, 100, status)
        return {"tickets": [public_ticket(t, user.admin) for t in found]}

    async def notify_buyer(ticket):
        """Gui ngay thong bao vua ghi vao outbox. "SENT": broker da xac nhan; "QUEUED": da luu, se gui lai;
        "DISABLED": CHAT_EVENTS_ENABLED tat nen khong bao nguoi mua (chi thay trong muc Phieu ho tro)."""
        if not publisher.enabled:
            return "DISABLED"
        try:
            return await asyncio.to_thread(notifier.deliver, ticket) or "SENT"
        except Exception as error:
            log_failure("chat_event_failed", error)
            return "QUEUED"

    async def visible_ticket(user, ticket_id):
        """Phieu cua chinh nguoi hoi (ADMIN: moi phieu); phieu nguoi khac giong nhu khong ton tai."""
        found = None
        if TICKET_ID.fullmatch(ticket_id):
            found = await owned(store.ticket, ticket_id, None if user.admin else user.user_id)
        if not found:
            raise ChatError(404, "TICKET_NOT_FOUND", "Không tìm thấy phiếu hỗ trợ")
        return found

    @app.get(BASE + "/tickets/{ticket_id}")
    async def ticket(request: Request, ticket_id: str):
        user = require(identity(request))
        return public_ticket(await visible_ticket(user, ticket_id), user.admin)

    @app.post(BASE + "/tickets/{ticket_id}/replies")
    async def reply_ticket(request: Request, ticket_id: str, body: TicketReplyRequest):
        """Muc H: ADMIN tra loi (co the dong luon); nguoi mua duoc bao qua notification-service."""
        user = require(identity(request))
        if not user.admin:
            raise ChatError(403, "FORBIDDEN", "Chỉ quản trị viên được trả lời phiếu hỗ trợ")
        await visible_ticket(user, ticket_id)
        notify = notification("CLOSED" if body.close else "ANSWERED", body.message[:300]) if publisher.enabled else None
        updated = await owned(store.reply_ticket, ticket_id, user.user_id, body.message, body.close, notify)
        if not updated:
            raise ChatError(409, "TICKET_CLOSED", "Phiếu hỗ trợ đã đóng")
        return {**public_ticket(updated, True), "notification": await notify_buyer(updated)}

    @app.post(BASE + "/tickets/{ticket_id}/close")
    async def close_ticket(request: Request, ticket_id: str):
        """Nguoi mua dong phieu cua minh khi da duoc giai quyet; ADMIN dong bat ky phieu nao."""
        user = require(identity(request))
        found = await visible_ticket(user, ticket_id)
        # Admin dong phieu cua nguoi khac: bao nguoi mua nhu khi tra loi kem close=true.
        notify = (notification("CLOSED", None)
                  if publisher.enabled and user.admin and found["userId"] != user.user_id else None)
        updated = await owned(store.close_ticket, ticket_id, None if user.admin else user.user_id, notify)
        if not updated:
            raise ChatError(409, "TICKET_CLOSED", "Phiếu hỗ trợ đã đóng")
        result = public_ticket(updated, user.admin)
        if user.admin:
            # NONE: admin dong phieu cua chinh minh, khong co ai can bao.
            result["notification"] = (await notify_buyer(updated) if notify
                                      else "NONE" if publisher.enabled else "DISABLED")
        return result

    @app.post(BASE + "/messages/{message_id}/feedback")
    async def feedback(request: Request, message_id: str, body: FeedbackRequest):
        """Muc I: 👍 / 👎 cho mot cau tra loi trong hoi thoai cua chinh minh (bam lai thi doi danh gia)."""
        user = require(identity(request))
        if not MESSAGE_ID.fullmatch(message_id) or not await owned(store.rate, user.user_id, message_id, body.rating,
                                                                   body.comment):
            raise ChatError(404, "MESSAGE_NOT_FOUND", "Không tìm thấy câu trả lời")
        return {"messageId": message_id, "rating": body.rating}

    @app.get(BASE + "/admin/insights")
    async def insights(request: Request, limit: int = Query(20, ge=1, le=100)):
        """Muc I: cau hoi bi tu choi nhieu nhat va cau tra loi bi cham 👎, de bo sung kho tri thuc."""
        user = require(identity(request))
        if not user.admin:
            raise ChatError(403, "FORBIDDEN", "Chỉ quản trị viên được xem thống kê trợ lý")
        top, down, counts = await owned(store.insights, limit)
        return {"feedback": counts,
                "unanswered": [{"question": q["question"], "count": q["count"], "lastAskedAt": iso(q["lastAskedAt"])}
                               for q in top],
                "disliked": [{"messageId": m["_id"], "question": m.get("question"), "answer": m["content"],
                              "intent": m.get("intent"), "comment": (m.get("feedback") or {}).get("comment"),
                              "at": iso(m["feedback"]["at"])} for m in down]}

    @app.get(BASE + "/health")
    async def health():
        database = "ready"
        try:
            await asyncio.to_thread(store.ping)
        except Exception as error:
            log_failure("chat_health_degraded", error)
            database = "unavailable"
        return {"status": "UP", "service": "chatbot-service", "database": database,
                "knowledge": "ready" if index.size else "empty", "chunks": index.size,
                "embedding": embedder.fingerprint,
                "llm": "configured" if settings.llm_configured else "extractive"}

    return app


app = create_app()
