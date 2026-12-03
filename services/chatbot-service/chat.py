"""One chat turn: decide the intent, answer inside the knowledge base, keep the caller's history."""
import asyncio
import re
import uuid

import httpx

from diagnostics import log_failure
from knowledge import normalize
from orders import HOW_TO, order_intent, short_code
from products import (MAX_CARDS, card, describe_product, describe_results, explicit, ordinal, product_query,
                      product_reference)
from schemas import ChatError

HANDOFF = re.compile(r"nhan vien|tu van vien|ho tro vien|nguoi that|gap nguoi|noi chuyen voi nguoi|tao phieu"
                     r"|phieu ho tro|gap admin|cskh|cham soc khach hang|ho tro truc tiep")
GREETING = frozenset("xin chao hello hi hey alo ban shop ad admin oi a em anh chi bot vmarket".split())
THANKS = re.compile(r"\b(cam on|thanks|thank you)\b")
SELLER_HINT = "liên hệ người bán qua trang gian hàng"


def unavailable():
    return ChatError(503, "CHAT_UNAVAILABLE", "Trợ lý đang tạm gián đoạn, bạn vui lòng thử lại sau ít phút.")


def small_talk(message):
    words = normalize(message)
    if len(words) <= 5 and set(words) <= GREETING and set(words) & {"chao", "hello", "hi", "hey", "alo"}:
        return ("Xin chào! Mình là trợ lý VMarket. Mình có thể giải đáp về sản phẩm, chính sách mua hàng – đổi trả "
                "và tra cứu đơn hàng của bạn.")
    if len(words) <= 6 and THANKS.search(" ".join(words)):
        return "Rất vui được hỗ trợ bạn. Bạn cần gì thêm cứ nhắn mình nhé!"
    return None


# Muc D: goi y cau hoi tiep theo theo y dinh vua tra loi.
SUGGESTIONS = {
    "order_lookup": ["Đơn gần nhất giao đến đâu rồi?", "Đơn đã thanh toán bị hủy thì hoàn tiền thế nào?",
                     "Gặp nhân viên hỗ trợ"],
    "answer": ["Phí ship bao nhiêu?", "Chính sách đổi trả thế nào?", "Đơn hàng của tôi đâu rồi?"],
    "small_talk": ["Đơn hàng của tôi đâu rồi?", "Phí ship bao nhiêu?", "Tìm áo thun dưới 200k"],
    "out_of_scope": ["Trợ lý VMarket làm được gì?", "Chính sách đổi trả thế nào?", "Gặp nhân viên hỗ trợ"],
    "handoff": ["Đơn hàng của tôi đâu rồi?", "Chính sách đổi trả thế nào?"],
}


PRODUCT_FOLLOW_UPS = ["Sản phẩm 1 còn hàng không?", "Có loại nào rẻ hơn không?", "Phí ship bao nhiêu?"]
SEARCH_RETRIES = ["Tìm bằng hình ảnh thế nào?", "Sản phẩm bán chạy", "Gặp nhân viên hỗ trợ"]
ORDER_NOUN = re.compile(r"\bdon\b")
OTHER = re.compile(r"\b(kia|con lai|khac)\b")
THAT = re.compile(r"\b(do|nay|ay|vua roi|vua xem|tren)\b")


def order_from_context(message, context):
    """Muc F: "don thu 2", "don do", "con don kia" -> ma don day du tu lan tra loi truoc, hoac None."""
    ids = context.get("orderIds") or []
    current = context.get("orderId")
    text = " ".join(normalize(message))
    if not ORDER_NOUN.search(text) or not (ids or current) or HOW_TO.search(text):
        return None
    index = ordinal(text, len(ids)) if ids else None
    if index is not None:
        return ids[index] if 0 <= index < len(ids) else None
    if OTHER.search(text):
        others = [i for i in ids if i != current]
        return others[0] if len(others) == 1 or (others and current) else None
    if THAT.search(text):
        return current
    return None


def product_actions(item):
    actions = [{"type": "view_product", "label": "Xem sản phẩm", "productId": item["id"]}]
    if item.get("variantId"):
        actions.append({"type": "add_to_cart", "label": "Thêm vào giỏ", "productId": item["id"],
                        "variantId": item["variantId"]})
    return actions


def source_of(chunk):
    return {"id": chunk["_id"], "title": chunk["title"], "source": chunk["source"], "docId": chunk["docId"]}


class ChatService:
    def __init__(self, settings, store, index, answerer, orders):
        self.settings, self.store, self.index, self.answerer, self.orders = settings, store, index, answerer, orders

    async def call(self, function, *args):
        try:
            return await asyncio.to_thread(function, *args)
        except Exception as error:
            log_failure("chat_dependency_failed", error)
            raise unavailable() from None

    async def reply(self, identity, request):
        conversation_id, created = request.conversationId, False
        if conversation_id is not None:
            # A guest, or someone else's conversation id, looks exactly like an unknown id.
            if identity is None or not await self.call(self.store.conversation, identity.user_id, conversation_id):
                raise ChatError(404, "CONVERSATION_NOT_FOUND", "Không tìm thấy hội thoại")
        elif identity is not None:
            conversation_id, created = uuid.uuid4().hex, True
        answer = await self.answer(identity, request.message, conversation_id, created)
        message_id = None
        if identity is not None:
            try:
                _, message_id = await asyncio.to_thread(self.store.append_exchange, identity.user_id, conversation_id,
                                                        request.message, answer, created)
            except Exception as error:
                # The answer is already computed; losing one history entry beats failing the turn.
                log_failure("chat_history_failed", error)
                conversation_id = None if created else conversation_id
        answer.pop("context", None)
        return {"conversationId": conversation_id, "messageId": message_id, **answer}

    async def answer(self, identity, message, conversation_id, created):
        if HANDOFF.search(" ".join(normalize(message))):
            return await self.handoff(identity, message, conversation_id)
        # Muc F: don / san pham vua nhac toi trong hoi thoai nay (chi nguoi da dang nhap moi co hoi thoai).
        context = {}
        if identity is not None and not created:
            context = await self.call(self.store.context, identity.user_id, conversation_id)
        asks_order, order_id = order_intent(message)
        code = None if order_id else short_code(message)
        if not (order_id or code):
            order_id = order_from_context(message, context)
        if asks_order or code or order_id:
            if identity is None:
                return result("order_lookup", "Bạn vui lòng đăng nhập để mình tra cứu đơn hàng của bạn nhé.",
                              login_required=True)
            text, actions, found = await self.orders.lookup(identity, order_id, code)
            return result("order_lookup", text, actions=actions, context=found)
        product = await self.product_answer(message, context)
        if product:
            return product
        greeting = small_talk(message)
        if greeting:
            return result("small_talk", greeting)
        hits = await self.call(self.index.search, message)
        if not hits:
            return self.refusal()
        if not self.settings.llm_configured:
            # No LLM configured: quote the best matching chunk instead of generating.
            return result("answer", hits[0][0]["text"], sources=[source_of(hits[0][0])])
        history = [] if created or identity is None else await self.history(identity.user_id, conversation_id)
        try:
            reply = await self.answerer.answer(message, hits, history)
        except Exception as error:
            log_failure("llm_answer_failed", error)
            raise unavailable() from None
        if reply is None:
            return self.refusal()
        return result("answer", reply, sources=[source_of(chunk) for chunk, _ in hits])

    async def product_answer(self, message, context):
        """Muc E + F: cau hoi tiep ve san pham vua hien, hoac tim san pham moi tu product-service."""
        referenced = product_reference(message, context.get("productIds") or [])
        if referenced:
            product = await self.orders.product(referenced)
            if product:
                item = card(product)
                return result("product", describe_product(product, message), products=[item],
                              actions=product_actions(item), suggestions=PRODUCT_FOLLOW_UPS)
        wanted, params = product_query(message)
        if not wanted:
            return None
        try:
            found = await self.orders.search_products(params)
        except (httpx.HTTPError, ValueError) as error:
            # product-service loi: de FAQ / tu choi tra loi nhu truoc, khong lam hong luot chat.
            log_failure("product_search_failed", error)
            return None
        cards = [card(p) for p in found if isinstance(p, dict) and p.get("id")][:MAX_CARDS]
        if not cards and not explicit(message):
            return None
        actions = [action for item in cards[:1] for action in product_actions(item)] if len(cards) == 1 else []
        return result("product_search", describe_results(params, cards), products=cards, actions=actions,
                      suggestions=PRODUCT_FOLLOW_UPS if cards else SEARCH_RETRIES,
                      context={"productIds": [c["id"] for c in cards]} if cards else None)

    async def history(self, user_id, conversation_id):
        """Earlier answered turns as context. Order lookups stay out: they never reach the LLM provider."""
        turns = self.settings.history_turns
        if not turns:
            return []
        messages, _ = await self.call(self.store.message_page, user_id, conversation_id, turns * 4)
        # Pair by turnId, never by neighbouring rows: concurrent turns can be stored side by side.
        by_turn = {}
        for message in messages:
            if message.get("turnId"):
                by_turn.setdefault(message["turnId"], {})[message["role"]] = message
        pairs = [(turn["user"], turn["assistant"]) for turn in by_turn.values()
                 if "user" in turn and turn.get("assistant", {}).get("intent") == "answer"]
        return [m for pair in pairs[-turns:] for m in pair]

    def refusal(self):
        return result("out_of_scope",
                      "Xin lỗi, mình chỉ hỗ trợ các câu hỏi về sản phẩm, chính sách mua hàng – đổi trả và đơn hàng "
                      f"trên VMarket nên chưa trả lời được câu này. Nếu cần hỗ trợ thêm, bạn có thể {SELLER_HINT} "
                      f"hoặc gửi yêu cầu tới quản trị viên qua {self.settings.support_contact}.", handoff=True)

    async def handoff(self, identity, message, conversation_id):
        """FR-BOT-03: a signed-in user gets a support ticket; a guest gets contact guidance."""
        contact = self.settings.support_contact
        if identity is None:
            return result("handoff", f"Bạn vui lòng đăng nhập để mình tạo phiếu hỗ trợ. Bạn cũng có thể {SELLER_HINT} "
                                     f"hoặc liên hệ quản trị viên qua {contact}.", handoff=True, login_required=True)
        # Asking again in the same conversation points back to the ticket that is already waiting.
        ticket, created = await self.call(self.store.open_ticket, identity.user_id, conversation_id, message)
        if not created:
            return result("handoff", f"Phiếu hỗ trợ #{ticket['_id']} của bạn đang chờ quản trị viên VMarket xử lý, "
                                     f"bạn không cần gửi lại. Nếu cần gấp, bạn có thể liên hệ qua {contact}.",
                          handoff=True, ticket_id=ticket["_id"])
        return result("handoff", f"Mình đã tạo phiếu hỗ trợ #{ticket['_id']} để quản trị viên VMarket xem xét. "
                                 f"Với vấn đề về một sản phẩm hoặc đơn hàng cụ thể, bạn cũng có thể {SELLER_HINT}.",
                      handoff=True, ticket_id=ticket["_id"])


def result(intent, reply, sources=(), handoff=False, ticket_id=None, login_required=False, actions=(),
           products=(), suggestions=None, context=None):
    """`actions`: nut bam (muc C); `products`: the san pham (muc E); `suggestions`: cau hoi tiep (muc D);
    `context`: luu vao hoi thoai cho cau hoi tiep theo (muc F), khong tra ve client."""
    answer = {"reply": reply, "intent": intent, "sources": list(sources),
              "handoff": {"suggested": handoff, "ticketId": ticket_id}, "loginRequired": login_required,
              "actions": list(actions), "products": list(products),
              "suggestions": SUGGESTIONS.get(intent, []) if suggestions is None else list(suggestions)}
    if login_required:
        answer["actions"] = [{"type": "login", "label": "Đăng nhập"}] + answer["actions"]
    if context:
        answer["context"] = context
    return answer
