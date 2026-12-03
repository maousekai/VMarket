import re
from datetime import datetime, timedelta, timezone

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from starlette.responses import JSONResponse

MAX_MESSAGE = 1000
CONVERSATION_ID = r"^[0-9a-f]{32}$"
# Opaque to clients: milliseconds since the epoch, turnId and position of a message.
CURSOR = re.compile(r"(\d{1,14})-([0-9a-f]{0,32})-([01])")
EPOCH = datetime(1970, 1, 1)


class ChatError(Exception):
    def __init__(self, status, code, message):
        self.status, self.code, self.message = status, code, message


def now():
    return datetime.now(timezone.utc)


def iso(value):
    # MongoDB returns naive UTC datetimes; the API always answers UTC ISO 8601.
    return value.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")


def error_response(error, path):
    return JSONResponse({"timestamp": iso(now()), "status": error.status,
                         "error": {"code": error.code, "message": error.message}, "path": path},
                        status_code=error.status)


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(min_length=1, max_length=MAX_MESSAGE)
    conversationId: str | None = Field(default=None, pattern=CONVERSATION_ID)

    @field_validator("message")
    @classmethod
    def printable(cls, value):
        # Browsers submit <textarea> line breaks as CRLF; keep one kind of line break.
        value = value.replace("\r\n", "\n").replace("\r", "\n").strip()
        if not value or any(ord(c) < 32 and c not in "\n\t" for c in value):
            raise ValueError("Invalid message")
        return value


def clean_text(value):
    value = value.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not value or any(ord(c) < 32 and c not in "\n\t" for c in value):
        raise ValueError("Invalid text")
    return value


class FeedbackRequest(BaseModel):
    """Muc I: 👍 / 👎 cho mot cau tra loi."""
    model_config = ConfigDict(extra="forbid")
    rating: Literal["up", "down"]
    comment: str | None = Field(default=None, max_length=500)

    @field_validator("comment")
    @classmethod
    def printable(cls, value):
        return None if value is None or not value.strip() else clean_text(value)


class TicketReplyRequest(BaseModel):
    """Muc H: admin tra loi phieu ho tro, co the dong luon."""
    model_config = ConfigDict(extra="forbid")
    message: str = Field(min_length=1, max_length=MAX_MESSAGE)
    close: bool = False

    @field_validator("message")
    @classmethod
    def printable(cls, value):
        return clean_text(value)


def cursor_of(message):
    """Page cursor pointing just before `message` (MongoDB keeps datetimes to the millisecond)."""
    created = message["createdAt"].replace(tzinfo=None)
    return f"{(created - EPOCH) // timedelta(milliseconds=1)}-{message.get('turnId') or ''}-{message.get('position', 0)}"


def parse_cursor(value):
    match = CURSOR.fullmatch(value)
    if not match:
        raise ChatError(400, "INVALID_REQUEST", "Yêu cầu không hợp lệ")
    return EPOCH + timedelta(milliseconds=int(match[1])), match[2], int(match[3])


def public_message(message):
    return {"id": message["_id"], "turnId": message.get("turnId"), "role": message["role"], "content": message["content"],
            "intent": message.get("intent"), "sources": message.get("sources", []),
            "actions": message.get("actions", []), "products": message.get("products", []),
            "suggestions": message.get("suggestions", []),
            "feedback": (message.get("feedback") or {}).get("rating"),
            "createdAt": iso(message["createdAt"])}


def public_conversation(conversation):
    return {"id": conversation["_id"], "title": conversation["title"],
            "messageCount": conversation["messageCount"], "createdAt": iso(conversation["createdAt"]),
            "updatedAt": iso(conversation["updatedAt"])}


def public_ticket(ticket, admin=False):
    result = {"id": ticket["_id"], "status": ticket["status"], "question": ticket["question"],
              "conversationId": ticket.get("conversationId"), "createdAt": iso(ticket["createdAt"]),
              "updatedAt": iso(ticket.get("updatedAt") or ticket["createdAt"]),
              "closedAt": iso(ticket["closedAt"]) if ticket.get("closedAt") else None,
              "replies": [{"by": r.get("by", "ADMIN"), "message": r["message"], "at": iso(r["at"])}
                          for r in ticket.get("replies", [])]}
    if admin:
        result["userId"] = ticket["userId"]
    return result
