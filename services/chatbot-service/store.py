"""MongoDB persistence: Conversation, Message, KnowledgeChunk and SupportTicket.

Every read of a conversation, message or ticket is filtered by its owner's userId here, so a caller
cannot reach another user's history by guessing an id.
"""
import itertools
import time
import uuid

from pymongo import ASCENDING, DESCENDING, MongoClient, ReplaceOne, ReturnDocument
from pymongo.errors import DuplicateKeyError

from privacy import PERSONAL_INTENTS, minimized, redact
from schemas import now

# A turn's question and reply share createdAt and turnId, so two turns saved in the same millisecond
# still read back as question, reply, question, reply instead of interleaving.
MESSAGE_ORDER = [("createdAt", ASCENDING), ("turnId", ASCENDING), ("position", ASCENDING)]
SEQUENCE = itertools.count()


def turn_id():
    """32 hex chars that grow with each write of this process, so turns of the same millisecond keep
    the order they were saved in; the random tail keeps ids of different replicas apart."""
    return f"{time.time_ns():016x}{next(SEQUENCE) & 0xFFFF:04x}{uuid.uuid4().hex[:12]}"


MESSAGE_ORDER_INDEX = [("conversationId", ASCENDING), ("userId", ASCENDING)] + MESSAGE_ORDER


class ChatStore:
    def __init__(self, settings, client=None):
        self.client = client or MongoClient(settings.mongo_uri, serverSelectionTimeoutMS=int(settings.mongo_timeout * 1000),
                                            socketTimeoutMS=int(settings.mongo_timeout * 1000), tz_aware=False)
        self.settings = settings
        db = self.client[settings.db_name]
        self.conversations, self.messages = db["conversations"], db["messages"]
        self.knowledge, self.tickets = db["knowledge_chunks"], db["support_tickets"]
        # Muc I: cau hoi chua tra loi duoc (khong kem userId), gom theo noi dung da chuan hoa.
        self.unanswered = db["unanswered_questions"]

    def ensure_indexes(self):
        self.conversations.create_index([("userId", ASCENDING), ("updatedAt", DESCENDING)])
        self.messages.create_index(MESSAGE_ORDER_INDEX)
        self.knowledge.create_index([("source", ASCENDING)])
        self.knowledge.create_index([("embedder", ASCENDING)])
        self.tickets.create_index([("userId", ASCENDING), ("createdAt", DESCENDING)])
        self.tickets.create_index([("createdAt", DESCENDING)])  # An ADMIN lists every ticket, newest first.
        self.tickets.create_index([("conversationId", ASCENDING)])
        self.tickets.create_index([("status", ASCENDING), ("createdAt", DESCENDING)])
        self.unanswered.create_index([("count", DESCENDING)])
        # Cau hoi bi tu choi chi giu `unanswered_days` ngay ke tu lan hoi cuoi (TTL).
        if "lastAskedAt_-1" in self.unanswered.index_information():
            self.unanswered.drop_index("lastAskedAt_-1")
        self.unanswered.create_index([("lastAskedAt", ASCENDING)], name="unanswered_ttl",
                                     expireAfterSeconds=self.settings.unanswered_days * 86400)
        self.messages.create_index([("feedback.rating", ASCENDING), ("feedback.at", DESCENDING)], sparse=True)
        self.tickets.create_index([("notifications.nextAt", ASCENDING)], sparse=True)
        self.mark_duplicate_tickets()
        # At most one OPEN ticket per conversation, so concurrent hand-off requests cannot open two.
        self.tickets.create_index([("userId", ASCENDING), ("conversationId", ASCENDING)], unique=True,
                                  partialFilterExpression={"status": "OPEN"}, name="one_open_ticket_per_conversation")

    def ping(self):
        self.client.admin.command("ping")

    def close(self):
        self.client.close()

    # ---- KnowledgeChunk ----
    def chunks(self, fingerprint):
        return list(self.knowledge.find({"embedder": fingerprint}))

    def has_chunks(self, fingerprint):
        return self.knowledge.find_one({"embedder": fingerprint}, {"_id": 1}) is not None

    def chunk_hashes(self, source, fingerprint):
        return {c["_id"]: c["contentHash"] for c in
                self.knowledge.find({"source": source, "embedder": fingerprint}, {"contentHash": 1})}

    def replace_source(self, source, changed, keep_ids):
        """Upsert changed chunks, then drop whatever the source no longer contains."""
        if changed:
            self.knowledge.bulk_write([ReplaceOne({"_id": c["_id"]}, c, upsert=True) for c in changed], ordered=False)
        return self.knowledge.delete_many({"source": source, "_id": {"$nin": list(keep_ids)}}).deleted_count

    # ---- Conversation / Message ----
    def conversation(self, user_id, conversation_id):
        return self.conversations.find_one({"_id": conversation_id, "userId": user_id})

    def list_conversations(self, user_id, limit=50):
        return list(self.conversations.find({"userId": user_id}).sort("updatedAt", DESCENDING).limit(limit))

    def message_page(self, user_id, conversation_id, limit, before=None):
        """The newest `limit` messages, oldest first, and whether older ones remain.

        `before` is the (createdAt, turnId, position) of the oldest message already shown; the page
        then holds the messages right before it in MESSAGE_ORDER.
        """
        query = {"conversationId": conversation_id, "userId": user_id}
        if before:
            created, turn, position = before
            query["$or"] = [{"createdAt": {"$lt": created}},
                            {"createdAt": created, "turnId": {"$lt": turn}},
                            {"createdAt": created, "turnId": turn, "position": {"$lt": position}}]
        found = list(self.messages.find(query).sort([(key, DESCENDING) for key, _ in MESSAGE_ORDER]).limit(limit + 1))
        return found[:limit][::-1], len(found) > limit

    def append_exchange(self, user_id, conversation_id, question, answer, create):
        """Store one question/answer pair; `create` opens the conversation on its first message."""
        asked, turn = now(), turn_id()
        base = {"conversationId": conversation_id, "userId": user_id, "turnId": turn, "createdAt": asked}
        if create:
            self.conversations.insert_one({"_id": conversation_id, "userId": user_id, "title": question[:80],
                                           "messageCount": 0, "createdAt": asked, "updatedAt": asked})
        reply = {**base, "_id": uuid.uuid4().hex, "position": 1, "role": "assistant", "content": answer["reply"],
                 "intent": answer["intent"], "sources": answer["sources"]}
        for extra in ("actions", "products", "suggestions"):
            if answer.get(extra):
                reply[extra] = answer[extra]
        self.messages.insert_many([
            {**base, "_id": uuid.uuid4().hex, "position": 0, "role": "user", "content": question}, reply])
        changes = {"updatedAt": asked}
        if answer.get("context"):
            changes.update({"context." + key: value for key, value in answer["context"].items()})
        self.conversations.update_one({"_id": conversation_id, "userId": user_id},
                                      {"$inc": {"messageCount": 2}, "$set": changes})
        return conversation_id, reply["_id"]

    def context(self, user_id, conversation_id):
        """Muc F: don / san pham vua nhac toi trong hoi thoai (chi cua chinh chu)."""
        found = self.conversations.find_one({"_id": conversation_id, "userId": user_id}, {"context": 1})
        return (found or {}).get("context") or {}

    # ---- Feedback (muc I) ----
    def rate(self, user_id, message_id, rating, comment=None):
        """Danh gia mot cau tra loi cua tro ly; chi chu hoi thoai danh gia duoc. True neu tim thay."""
        feedback = {"rating": rating, "at": now()}
        if comment:
            feedback["comment"] = redact(comment)
        result = self.messages.update_one({"_id": message_id, "userId": user_id, "role": "assistant"},
                                          {"$set": {"feedback": feedback}})
        return result.matched_count == 1

    def record_unanswered(self, question):
        question = redact(question)
        key = " ".join(question.lower().split())[:200]
        self.unanswered.update_one({"_id": key}, {"$inc": {"count": 1}, "$set": {"lastAskedAt": now()},
                                                  "$setOnInsert": {"question": question[:300], "firstAskedAt": now()}},
                                   upsert=True)

    def insights(self, limit=20):
        """Admin: cau hoi bi tu choi nhieu nhat va cac cau tra loi bi cham 👎 gan day.

        Toi thieu hoa theo muc dich (bo sung kho tri thuc): luot tra cuu/huy don/chuyen ho tro chua du
        lieu don hang cua mot nguoi cu the (ma don, ten shipper, so tien...) nen KHONG dua noi dung vao
        thong ke, chi duoc dem. Noi dung con lai duoc che lai luc doc, ke ca du lieu luu truoc khi co
        buoc che o luc ghi.
        """
        top = list(self.unanswered.find().sort("count", DESCENDING).limit(limit))
        down = list(self.messages.find({"feedback.rating": "down", "intent": {"$nin": list(PERSONAL_INTENTS)}},
                                       {"content": 1, "intent": 1, "feedback": 1, "turnId": 1})
                    .sort("feedback.at", DESCENDING).limit(limit))
        questions = {}
        turns = [m["turnId"] for m in down if m.get("turnId")]
        if turns:
            for asked in self.messages.find({"turnId": {"$in": turns}, "role": "user"}, {"turnId": 1, "content": 1}):
                questions[asked["turnId"]] = asked["content"]
        counts = {rating: self.messages.count_documents({"feedback.rating": rating}) for rating in ("up", "down")}
        counts["downPersonal"] = self.messages.count_documents(
            {"feedback.rating": "down", "intent": {"$in": list(PERSONAL_INTENTS)}})
        return ([{**q, "question": redact(q.get("question"))} for q in top],
                [minimized(m, questions.get(m.get("turnId"))) for m in down], counts)

    # ---- SupportTicket ----
    def open_ticket(self, user_id, conversation_id, question):
        """Return (ticket, created): the conversation's OPEN ticket, opened now if there was none.

        One atomic upsert guarded by the unique index, so concurrent requests all get the same ticket.
        """
        reopened = self.reopen_ticket(user_id, conversation_id, question)
        if reopened:
            return {**reopened, "reopened": True}, False
        key = {"userId": user_id, "conversationId": conversation_id, "status": "OPEN"}
        fresh = {"_id": uuid.uuid4().hex[:12].upper(), "question": question, "createdAt": now()}
        try:
            existing = self.tickets.find_one_and_update(key, {"$setOnInsert": fresh}, upsert=True,
                                                        return_document=ReturnDocument.BEFORE)
        except DuplicateKeyError:
            # Another request inserted it between this one's match and insert: that ticket is the one.
            existing = self.tickets.find_one(key)
            if existing is None:
                raise
        return (existing, False) if existing else ({**key, **fresh}, True)

    def reopen_ticket(self, user_id, conversation_id, question):
        """Phieu ANSWERED cua hoi thoai ma nguoi mua van can ho tro: them tin nhan cua ho va mo lai (OPEN),
        de admin doc tiep tren cung mot phieu thay vi phieu moi."""
        moment = now()
        try:
            return self.tickets.find_one_and_update(
                {"userId": user_id, "conversationId": conversation_id, "status": "ANSWERED"},
                {"$set": {"status": "OPEN", "updatedAt": moment},
                 "$push": {"replies": {"by": "BUYER", "message": question, "at": moment}}},
                sort=[("createdAt", DESCENDING)], return_document=ReturnDocument.AFTER)
        except DuplicateKeyError:
            return None  # Hoi thoai da co phieu OPEN: open_ticket tra ve phieu do.

    def mark_duplicate_tickets(self):
        """Tickets opened twice before the unique index existed: keep the oldest OPEN one per conversation."""
        groups = self.tickets.aggregate([
            {"$match": {"status": "OPEN"}}, {"$sort": {"createdAt": ASCENDING}},
            {"$group": {"_id": {"userId": "$userId", "conversationId": "$conversationId"}, "ids": {"$push": "$_id"}}},
            {"$match": {"ids.1": {"$exists": True}}}])
        for group in groups:
            self.tickets.update_many({"_id": {"$in": group["ids"][1:]}},
                                     {"$set": {"status": "DUPLICATE", "duplicateOf": group["ids"][0]}})

    def ticket_owner(self, conversation_id):
        """The user who asked for support from this conversation, or None when nobody did."""
        ticket = self.tickets.find_one({"conversationId": conversation_id}, {"userId": 1})
        return ticket["userId"] if ticket else None

    def list_tickets(self, user_id=None, limit=100, status=None):
        query = {} if user_id is None else {"userId": user_id}
        if status:
            query["status"] = status
        return list(self.tickets.find(query).sort("createdAt", DESCENDING).limit(limit))

    def ticket(self, ticket_id, user_id=None):
        query = {"_id": ticket_id}
        if user_id is not None:
            query["userId"] = user_id
        return self.tickets.find_one(query)

    def reply_ticket(self, ticket_id, admin_id, message, close, notify=None):
        """Admin tra loi (va co the dong) phieu. Phieu da dong / trung thi khong sua duoc: tra ve None.

        `notify` (muc outbox) duoc ghi trong CUNG lenh cap nhat, nen khong co luc phieu da doi ma thong
        bao chua duoc ghi nhan.
        """
        reply = {"by": "ADMIN", "adminId": admin_id, "message": message, "at": now()}
        push = {"replies": reply, **({"notifications": notify} if notify else {})}
        changes = {"$push": push, "$set": {"updatedAt": reply["at"], "status": "CLOSED" if close else "ANSWERED"}}
        if close:
            changes["$set"]["closedAt"] = reply["at"]
        # ANSWERED van cho phep tra loi tiep; chi OPEN / ANSWERED moi doi duoc.
        return self.tickets.find_one_and_update({"_id": ticket_id, "status": {"$in": ["OPEN", "ANSWERED"]}}, changes,
                                                return_document=ReturnDocument.AFTER)

    def close_ticket(self, ticket_id, user_id=None, notify=None):
        """Nguoi mua (chi phieu cua minh) hoac admin dong phieu; `notify` nhu reply_ticket."""
        query = {"_id": ticket_id, "status": {"$in": ["OPEN", "ANSWERED"]}}
        if user_id is not None:
            query["userId"] = user_id
        moment = now()
        changes = {"$set": {"status": "CLOSED", "closedAt": moment, "updatedAt": moment}}
        if notify:
            changes["$push"] = {"notifications": notify}
        return self.tickets.find_one_and_update(query, changes, return_document=ReturnDocument.AFTER)

    # ---- Outbox thong bao phieu ho tro ----
    def due_notifications(self, moment, limit=50):
        return list(self.tickets.find({"notifications.nextAt": {"$lte": moment}},
                                      {"userId": 1, "conversationId": 1, "notifications": 1}).limit(limit))

    def notification_sent(self, ticket_id, event_id):
        self.tickets.update_one({"_id": ticket_id}, {"$pull": {"notifications": {"eventId": event_id}}})

    def notification_failed(self, ticket_id, event_id, next_at):
        self.tickets.update_one({"_id": ticket_id, "notifications.eventId": event_id},
                                {"$inc": {"notifications.$.attempts": 1}, "$set": {"notifications.$.nextAt": next_at}})
