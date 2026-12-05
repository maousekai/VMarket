"""Tinh nang bo sung cua tro ly: tra don day du, nut hanh dong, goi y, tim san pham, ngu canh,
huy don, vong doi phieu ho tro, danh gia cau tra loi."""
import unittest

import httpx
import jwt

from products import product_query
from schemas import now
from test_chatbot import ALICE, BOB, BASE, ORDER, SECRET, Harness, bearer, order

PRODUCTS = {
    "p1": {"id": "p1", "shopId": "s1", "name": "Áo polo nam", "minPrice": 250000, "maxPrice": 250000, "availableStock": 5,
           "imageUrls": ["https://img.test/p1.jpg"], "ratingAverage": 4.5, "ratingCount": 8,
           "variants": [{"sku": "P-M", "attributes": {"size": "M"}, "availableStock": 3},
                        {"sku": "P-L", "attributes": {"size": "L"}, "availableStock": 0}]},
    "p2": {"id": "p2", "name": "Gốm Hội An", "minPrice": 180000, "maxPrice": 220000, "availableStock": 0,
           "imageUrls": [], "ratingAverage": 0, "ratingCount": 0, "variants": []},
}


class Backend:
    """order + delivery + payment + product: chu so huu lay tu token chuyen tiep, nhu service that."""

    def __init__(self, base):
        self.base, self.deliveries, self.payments, self.refunds, self.searches = base, {}, {}, {}, []

    def __call__(self, request):
        path = request.url.path
        if path.startswith("/api/products"):
            if path == "/api/products":
                self.searches.append(dict(request.url.params))
                found = list(PRODUCTS.values())
                if request.url.params.get("maxPrice"):
                    found = [p for p in found if p["minPrice"] <= int(request.url.params["maxPrice"])]
                return httpx.Response(200, json={"content": found})
            product = PRODUCTS.get(path.rsplit("/", 1)[-1])
            return httpx.Response(200, json={"product": product}) if product else httpx.Response(404)
        try:
            user = jwt.decode(request.headers["authorization"][7:], SECRET, algorithms=["HS256"])["sub"]
        except (KeyError, jwt.PyJWTError):
            return httpx.Response(401)
        mine = {o["id"]: o for o in self.base.orders.get(user, [])}
        if path.startswith("/api/delivery/orders/"):
            view = self.deliveries.get(path.rsplit("/", 1)[-1])
            return httpx.Response(200, json=view) if view and path.rsplit("/", 1)[-1] in mine else httpx.Response(404)
        if path.startswith("/api/payments/orders/"):
            payment = self.payments.get(path.rsplit("/", 1)[-1])
            return httpx.Response(200, json=payment) if payment and payment["orderId"] in mine else httpx.Response(404)
        if path.startswith("/api/payments/") and path.endswith("/refunds"):
            return httpx.Response(200, json=self.refunds.get(int(path.split("/")[3]), []))
        return self.base(request)


class Features(Harness):
    def handler(self):
        self.backend = Backend(self.orders)
        return self.backend


class OrderDetails(unittest.TestCase):
    def test_every_order_status_has_a_vietnamese_label(self):
        h = Features()
        for status, label in (("WAITING_PAYMENT", "Chờ thanh toán"), ("COMPLETED", "Hoàn thành"),
                              ("DELIVERY_FAILED", "Giao không thành công"),
                              ("RETURNED_TO_SELLER", "Đã hoàn trả cho shop")):
            h.orders.orders[ALICE] = [order(status=status)]
            body = h.ask(f"kiểm tra đơn {ORDER}", bearer()).json()
            self.assertIn(label, body["reply"], status)
            self.assertNotIn(status, body["reply"])

    def test_failed_delivery_shows_reason_shipper_and_retry_time(self):
        h = Features()
        h.backend.deliveries[ORDER] = {
            "assignment": {"status": "FAILED", "earliestRetryAt": "2026-10-02T07:00:00Z",
                           "shipper": {"name": "Trần Bình", "phone": "0905000111"}},
            "history": [{"status": "FAILED", "public_reason": "Không liên lạc được khách"}]}
        body = h.ask(f"đơn {ORDER} sao giao thất bại", bearer()).json()
        self.assertEqual(body["intent"], "order_lookup")
        for part in ("giao chưa thành công", "Trần Bình", "Không liên lạc được khách", "14:00 02/10",
                     "Áo polo nam × 2"):
            self.assertIn(part, body["reply"])
        self.assertEqual([a["type"] for a in body["actions"]], ["open_order", "track_delivery"])
        self.assertTrue(body["suggestions"])
        self.assertEqual(h.provider.bodies, [])

    def test_refund_and_payment_state_of_a_cancelled_order(self):
        h = Features()
        h.orders.orders[ALICE] = [{**order(status="CANCELLED"), "paymentMethod": "VNPAY"}]
        h.backend.payments[ORDER] = {"id": 7, "orderId": ORDER, "method": "VNPAY", "status": "SUCCEEDED",
                                     "amount": 300000}
        h.backend.refunds[7] = [{"status": "PENDING", "amount": 300000}]
        self.assertIn("Thanh toán VNPay: đã thanh toán, đang hoàn 300.000 ₫.",
                      h.ask(f"đơn {ORDER} hoàn tiền chưa", bearer()).json()["reply"])
        h.backend.refunds[7] = [{"status": "COMPLETED", "amount": 300000}]
        self.assertIn("đã hoàn toàn bộ 300.000 ₫.", h.ask(f"đơn {ORDER} hoàn tiền chưa", bearer()).json()["reply"])

    def test_one_finished_refund_out_of_several_is_not_a_full_refund(self):
        h = Features()
        h.orders.orders[ALICE] = [{**order(status="CANCELLED"), "paymentMethod": "VNPAY"}]
        h.backend.payments[ORDER] = {"id": 7, "orderId": ORDER, "method": "VNPAY", "status": "SUCCEEDED",
                                     "amount": 300000}
        # Tra hang mot phan da hoan xong, khoan huy don (phan con lai) van cho.
        h.backend.refunds[7] = [{"status": "COMPLETED", "amount": 100000}, {"status": "PENDING", "amount": 200000}]
        reply = h.ask(f"đơn {ORDER} hoàn tiền chưa", bearer()).json()["reply"]
        self.assertIn("đã hoàn 100.000 ₫, còn 200.000 ₫ đang chờ hoàn.", reply)
        self.assertNotIn("toàn bộ", reply)
        h.backend.refunds[7] = [{"status": "COMPLETED", "amount": 100000}, {"status": "COMPLETED", "amount": 200000}]
        self.assertIn("đã hoàn toàn bộ 300.000 ₫.", h.ask(f"đơn {ORDER} hoàn tiền chưa", bearer()).json()["reply"])

    def test_partial_return_of_a_delivered_order_is_reported_as_partial(self):
        h = Features()
        h.orders.orders[ALICE] = [{**order(status="COMPLETED"), "paymentMethod": "VNPAY"}]
        h.backend.payments[ORDER] = {"id": 7, "orderId": ORDER, "method": "VNPAY", "status": "SUCCEEDED",
                                     "amount": 300000}
        h.backend.refunds[7] = [{"status": "COMPLETED", "amount": 100000}]
        reply = h.ask(f"đơn {ORDER} hoàn tiền chưa", bearer()).json()["reply"]
        self.assertIn("đã hoàn một phần 100.000 ₫ trên 300.000 ₫.", reply)
        # Khong biet so tien: khong duoc khang dinh da hoan du.
        h.backend.refunds[7] = [{"status": "COMPLETED"}]
        reply = h.ask(f"đơn {ORDER} hoàn tiền chưa", bearer()).json()["reply"]
        self.assertIn("đã hoàn một khoản (chưa rõ số tiền)", reply)

    def test_short_code_from_the_app_finds_the_order(self):
        h = Features()
        body = h.ask(f"#{ORDER[-8:]} đến đâu rồi", bearer()).json()
        self.assertEqual(body["intent"], "order_lookup")
        self.assertIn(f"Đơn {ORDER}: Đang giao", body["reply"])
        missing = h.ask("#ZZZZZZZZ đến đâu rồi", bearer()).json()
        self.assertIn("không tìm thấy đơn #ZZZZZZZZ", missing["reply"])

    def test_actions_offer_payment_and_cancellation_only_when_allowed(self):
        h = Features()
        h.orders.orders[ALICE] = [{**order(status="WAITING_PAYMENT"), "paymentMethod": "VNPAY"}]
        types = [a["type"] for a in h.ask(f"kiểm tra đơn {ORDER}", bearer()).json()["actions"]]
        self.assertEqual(types, ["open_order", "pay_order", "cancel_order"])
        h.orders.orders[ALICE] = [order(status="SHIPPED")]
        types = [a["type"] for a in h.ask(f"kiểm tra đơn {ORDER}", bearer()).json()["actions"]]
        self.assertNotIn("cancel_order", types)

    def test_guest_gets_a_login_action(self):
        body = Features().ask("đơn hàng của tôi tới đâu rồi").json()
        self.assertEqual(body["actions"][0]["type"], "login")

    def test_detail_survives_delivery_and_payment_outages(self):
        h = Features()
        h.backend.deliveries[ORDER] = "broken"
        body = h.ask(f"kiểm tra đơn {ORDER}", bearer(user=BOB)).json()
        self.assertIn("không tìm thấy", body["reply"])
        self.assertIn(f"Đơn {ORDER}: Đang giao", h.ask(f"kiểm tra đơn {ORDER}", bearer()).json()["reply"])


class ProductSearch(unittest.TestCase):
    def test_price_and_keyword_filters_are_parsed(self):
        cases = {
            "tìm áo polo dưới 300k": {"q": "ao polo", "maxPrice": 300000},
            "có bán gốm từ 100 nghìn đến 1 triệu không": {"q": "gom", "minPrice": 100000, "maxPrice": 1000000},
            "tim tai nghe re nhat": {"q": "tai nghe", "sort": "PRICE_ASC"},
            "gợi ý quà tặng bán chạy": {"q": "qua tang", "sort": "BEST_SELLING"},
        }
        for question, expected in cases.items():
            wanted, params = product_query(question)
            self.assertTrue(wanted, question)
            for key, value in expected.items():
                self.assertEqual(params.get(key), value, question)
        for faq in ("tìm sản phẩm bằng hình ảnh", "làm sao để tìm sản phẩm", "tư vấn giúp tôi"):
            self.assertFalse(product_query(faq)[0], faq)

    def test_search_returns_live_product_cards_and_actions(self):
        h = Features()
        body = h.ask("tìm áo polo dưới 300k").json()
        self.assertEqual(body["intent"], "product_search")
        self.assertEqual([p["id"] for p in body["products"]], ["p1", "p2"])
        self.assertEqual(body["products"][0]["image"], "https://img.test/p1.jpg")
        self.assertEqual(body["products"][0]["shopId"], "s1")
        self.assertIn("Áo polo nam – 250.000 ₫ (còn hàng, 4.5★)", body["reply"])
        self.assertIn("tạm hết hàng", body["reply"])
        self.assertEqual(h.backend.searches[0]["maxPrice"], "300000")
        self.assertEqual(h.provider.bodies, [])

    def test_explicit_search_without_results_says_so(self):
        h = Features()
        body = h.ask("tìm gốm dưới 10k").json()
        self.assertEqual((body["intent"], body["products"]), ("product_search", []))
        self.assertIn("chưa tìm thấy", body["reply"])

    def test_product_service_outage_falls_back_to_the_knowledge_base(self):
        h = Harness()  # backend nay khong co product-service: tim kiem loi -> FAQ / tu choi
        body = h.ask("tư vấn mua cổ phiếu nào").json()
        self.assertEqual(body["intent"], "out_of_scope")


class FollowUps(unittest.TestCase):
    def test_follow_up_about_a_listed_product(self):
        h = Features()
        first = h.ask("tìm áo polo dưới 300k", bearer()).json()
        conversation = first["conversationId"]
        body = h.ask("sản phẩm 1 còn size L không", bearer(), conversationId=conversation).json()
        self.assertEqual(body["intent"], "product")
        self.assertIn("Áo polo nam", body["reply"])
        self.assertIn("L: hết hàng", body["reply"])
        self.assertNotIn("M: còn", body["reply"])
        second = h.ask("cái thứ hai giá bao nhiêu", bearer(), conversationId=conversation).json()
        self.assertIn("Gốm Hội An: 180.000 ₫ – 220.000 ₫", second["reply"])

    def test_follow_up_about_a_listed_order(self):
        h = Features()
        other = "01JC4X9Q2W5R8T6V8N0P4S6A2C"
        h.orders.orders[ALICE] = [order(), order(other, "PENDING")]
        first = h.ask("đơn hàng của tôi tới đâu rồi", bearer()).json()
        conversation = first["conversationId"]
        second = h.ask("còn đơn thứ 2 thì sao", bearer(), conversationId=conversation).json()
        self.assertEqual(second["intent"], "order_lookup")
        self.assertIn(f"Đơn {other}: Chờ xác nhận", second["reply"])
        third = h.ask("đơn kia thì sao", bearer(), conversationId=conversation).json()
        self.assertIn(f"Đơn {ORDER}: Đang giao", third["reply"])

    def test_context_belongs_to_one_conversation(self):
        h = Features()
        h.ask("tìm áo polo dưới 300k", bearer())
        fresh = h.ask("sản phẩm 1 còn hàng không", bearer()).json()
        self.assertNotEqual(fresh["intent"], "product")


class CancelOrder(unittest.TestCase):
    def test_cancel_asks_for_confirmation_and_never_cancels_itself(self):
        h = Features()
        h.orders.orders[ALICE] = [order(status="PENDING")]
        body = h.ask(f"hủy giúp tôi đơn #{ORDER[-8:]}", bearer()).json()
        self.assertEqual(body["intent"], "cancel_order")
        self.assertIn(f"Bạn chắc chắn muốn hủy đơn {ORDER}: Chờ xác nhận", body["reply"])
        self.assertEqual(body["actions"][0], {"type": "cancel_order", "label": "Hủy đơn", "orderId": ORDER,
                                              "confirm": True})
        self.assertTrue(all(r.method == "GET" for r in h.orders.requests))

    def test_order_past_confirmation_cannot_be_cancelled_here(self):
        h = Features()
        body = h.ask(f"hủy đơn {ORDER}", bearer()).json()
        self.assertIn("không hủy được nữa", body["reply"])
        self.assertNotIn("cancel_order", [a["type"] for a in body["actions"]])
        self.assertTrue(body["handoff"]["suggested"])

    def test_without_a_code_lists_cancellable_orders(self):
        h = Features()
        other = "01JC4X9Q2W5R8T6V8N0P4S6A2C"
        h.orders.orders[ALICE] = [order(status="PENDING"), order(other, "WAITING_PAYMENT"), order("01JC4X9Q2W5R8T6V8N0P4S6A2D")]
        body = h.ask("tôi muốn hủy đơn", bearer()).json()
        self.assertEqual([a["orderId"] for a in body["actions"]], [ORDER, other])
        h.orders.orders[ALICE] = [order(status="PENDING")]
        single = h.ask("hủy đơn của tôi", bearer()).json()
        self.assertIn("Bạn chắc chắn muốn hủy", single["reply"])

    def test_how_to_cancel_stays_a_policy_answer(self):
        h = Features()
        self.assertEqual(h.ask("làm sao để hủy đơn hàng", bearer()).json()["intent"], "answer")
        self.assertTrue(h.ask("hủy đơn").json()["loginRequired"])


ADMIN = bearer(user="01JRX8Z0M0P8QF3W9K2T7Y6ADM", roles=("ADMIN",))


class SupportTickets(unittest.TestCase):
    def open(self, h, user=ALICE):
        body = h.ask("Tôi muốn gặp nhân viên hỗ trợ", bearer(user=user)).json()
        self.assertEqual(body["actions"][0]["type"], "open_tickets")
        return body["handoff"]["ticketId"]

    def test_admin_reply_notifies_the_buyer_and_shows_in_their_ticket(self):
        h = Features()
        ticket = self.open(h)
        response = h.client.post(f"{BASE}/tickets/{ticket}/replies", headers=ADMIN,
                                 json={"message": "Shop sẽ gửi bù hàng cho bạn trong hôm nay."})
        self.assertEqual((response.status_code, response.json()["status"]), (200, "ANSWERED"))
        self.assertEqual(h.events.sent[0][0], "SupportTicketReplied")
        self.assertEqual(h.events.sent[0][1]["userId"], ALICE)
        mine = h.client.get(f"{BASE}/tickets/{ticket}", headers=bearer()).json()
        self.assertEqual(mine["replies"][0]["message"], "Shop sẽ gửi bù hàng cho bạn trong hôm nay.")
        self.assertNotIn("userId", mine)
        answered = h.client.get(f"{BASE}/tickets?status=ANSWERED", headers=ADMIN).json()["tickets"]
        self.assertEqual([t["id"] for t in answered], [ticket])

    def test_only_admins_reply_and_tickets_stay_private(self):
        h = Features()
        ticket = self.open(h)
        self.assertEqual(h.client.post(f"{BASE}/tickets/{ticket}/replies", headers=bearer(),
                                       json={"message": "x"}).status_code, 403)
        self.assertEqual(h.client.get(f"{BASE}/tickets/{ticket}", headers=bearer(user=BOB)).status_code, 404)
        self.assertEqual(h.client.post(f"{BASE}/tickets/{ticket}/close", headers=bearer(user=BOB)).status_code, 404)
        self.assertEqual(h.events.sent, [])

    def test_buyer_closes_and_a_closed_ticket_is_final(self):
        h = Features()
        ticket = self.open(h)
        closed = h.client.post(f"{BASE}/tickets/{ticket}/close", headers=bearer()).json()
        self.assertEqual(closed["status"], "CLOSED")
        self.assertIsNotNone(closed["closedAt"])
        again = h.client.post(f"{BASE}/tickets/{ticket}/replies", headers=ADMIN, json={"message": "Muộn rồi"})
        self.assertEqual(again.status_code, 409)
        # Phieu cu da dong: hoi lai thi mo phieu moi.
        self.assertNotEqual(self.open(h), ticket)


    def test_asking_again_after_an_answer_reopens_the_same_ticket(self):
        h = Features()
        ticket = self.open(h)
        h.client.post(f"{BASE}/tickets/{ticket}/replies", headers=ADMIN, json={"message": "Đã báo shop."})
        conversation = h.client.get(f"{BASE}/tickets/{ticket}", headers=bearer()).json()["conversationId"]
        again = h.ask("Vẫn chưa nhận được, tôi muốn gặp nhân viên hỗ trợ", bearer(),
                      conversationId=conversation).json()
        self.assertEqual(again["handoff"]["ticketId"], ticket)
        self.assertIn("mở lại", again["reply"])
        mine = h.client.get(f"{BASE}/tickets/{ticket}", headers=bearer()).json()
        self.assertEqual(mine["status"], "OPEN")
        self.assertEqual([r["by"] for r in mine["replies"]], ["ADMIN", "BUYER"])
        self.assertEqual(len(h.client.get(f"{BASE}/tickets", headers=bearer()).json()["tickets"]), 1)

    def test_admin_closing_a_ticket_notifies_the_buyer_but_the_buyer_closing_does_not(self):
        h = Features()
        first = self.open(h)
        h.client.post(f"{BASE}/tickets/{first}/close", headers=bearer())
        self.assertEqual(h.events.sent, [])
        second = self.open(h)
        self.assertEqual(h.client.post(f"{BASE}/tickets/{second}/close", headers=ADMIN).status_code, 200)
        self.assertEqual(h.events.sent[0][1], {"ticketId": second, "userId": ALICE, "status": "CLOSED",
                                               "conversationId": h.events.sent[0][1]["conversationId"],
                                               "message": None})


    def test_a_notification_the_broker_did_not_confirm_is_kept_and_sent_again_once(self):
        h = Features()
        ticket = self.open(h)
        h.events.failing = True
        reply = h.client.post(f"{BASE}/tickets/{ticket}/replies", headers=ADMIN, json={"message": "Đã báo shop."})
        self.assertEqual((reply.status_code, reply.json()["status"], reply.json()["notification"]),
                         (200, "ANSWERED", "QUEUED"))
        self.assertNotIn("notifications", reply.json())
        stored = h.store.ticket(ticket)["notifications"]
        self.assertEqual((len(stored), stored[0]["attempts"]), (1, 1))
        self.assertGreater(stored[0]["nextAt"], now())
        notifier = h.app.state.notifier
        h.events.failing = False
        self.assertEqual(notifier.retry_due(), 0, "chưa tới lượt thử lại (backoff)")
        stored[0]["nextAt"] = now()
        self.assertEqual(notifier.retry_due(), 1)
        self.assertEqual(h.events.ids, [stored[0]["eventId"]], "cùng eventId để notification-service khử trùng")
        self.assertEqual(h.events.sent[0][1]["message"], "Đã báo shop.")
        self.assertEqual(h.store.ticket(ticket)["notifications"], [])
        self.assertEqual(notifier.retry_due(), 0)
        self.assertEqual(len(h.events.sent), 1)

    def test_reply_says_whether_the_buyer_was_notified(self):
        h = Features()
        ticket = self.open(h)
        sent = h.client.post(f"{BASE}/tickets/{ticket}/replies", headers=ADMIN, json={"message": "Xong."}).json()
        self.assertEqual(sent["notification"], "SENT")
        self.assertEqual(h.store.ticket(ticket)["notifications"], [])
        h.events.enabled = False
        second = self.open(h)
        disabled = h.client.post(f"{BASE}/tickets/{second}/close", headers=ADMIN).json()
        self.assertEqual(disabled["notification"], "DISABLED")
        self.assertNotIn("notifications", h.store.ticket(second))
        self.assertEqual(len(h.events.sent), 1)


class Feedback(unittest.TestCase):
    def test_personal_data_is_masked_before_admins_can_read_it(self):
        h = Features()
        h.ask("Gọi 0905 123 456 hoặc a.b@gmail.com hỏi thủ đô của Pháp", bearer())
        body = h.ask("Chính sách đổi trả như thế nào?", bearer()).json()
        h.client.post(f"{BASE}/messages/{body['messageId']}/feedback", headers=bearer(),
                      json={"rating": "down", "comment": "Đơn #0P4S6A2B, stk 1234567890123"})
        insights = h.client.get(f"{BASE}/admin/insights", headers=ADMIN).json()
        self.assertEqual(insights["unanswered"][0]["question"],
                         "Gọi [số điện thoại] hoặc [email] hỏi thủ đô của Pháp")
        self.assertEqual(insights["disliked"][0]["comment"], "Đơn [mã đơn], stk [số]")

    def test_disliked_order_answers_are_counted_but_never_shown_in_insights(self):
        h = Features()
        h.orders.orders[ALICE] = [{**order(status="CANCELLED"), "paymentMethod": "VNPAY"}]
        h.backend.payments[ORDER] = {"id": 7, "orderId": ORDER, "method": "VNPAY", "status": "SUCCEEDED",
                                     "amount": 300000}
        h.backend.refunds[7] = [{"status": "PENDING", "amount": 300000}]
        lookup = h.ask(f"đơn {ORDER} hoàn tiền chưa, gọi tôi 0905123456", bearer()).json()
        self.assertEqual(lookup["intent"], "order_lookup")
        h.client.post(f"{BASE}/messages/{lookup['messageId']}/feedback", headers=bearer(),
                      json={"rating": "down", "comment": "shipper Trần Bình chưa gọi"})
        general = h.ask("Chính sách đổi trả như thế nào?", bearer()).json()
        h.client.post(f"{BASE}/messages/{general['messageId']}/feedback", headers=bearer(), json={"rating": "down"})
        insights = h.client.get(f"{BASE}/admin/insights", headers=ADMIN).json()
        self.assertEqual(insights["feedback"], {"up": 0, "down": 2, "downPersonal": 1})
        self.assertEqual([d["messageId"] for d in insights["disliked"]], [general["messageId"]])
        text = str(insights)
        for secret in (ORDER, "0905123456", "300.000", "Trần Bình"):
            self.assertNotIn(secret, text)

    def test_data_saved_before_masking_is_masked_when_admins_read_it(self):
        h = Features()
        body = h.ask("Chính sách đổi trả như thế nào?", bearer()).json()
        # Ban ghi cu (truoc khi co buoc che luc ghi): noi dung nguyen van trong kho.
        asked = next(m for m in h.store.messages if m["role"] == "user" and m["turnId"] == next(
            x for x in h.store.messages if x["_id"] == body["messageId"])["turnId"])
        asked["content"] = "Đổi trả đơn 01JBQ9YDX7K3M8N5P2R4T6V8W5 gửi về a.b@gmail.com"
        answer = next(m for m in h.store.messages if m["_id"] == body["messageId"])
        answer["content"] += " Liên hệ 0905 123 456."
        answer["feedback"] = {"rating": "down", "at": answer["createdAt"], "comment": "stk 1234567890123"}
        h.store.unanswered["x"] = {"question": "hẻm 12 Lê Duẩn, gọi +84 905 123 456", "count": 9,
                                   "lastAskedAt": answer["createdAt"]}
        insights = h.client.get(f"{BASE}/admin/insights", headers=ADMIN).json()
        self.assertEqual(insights["unanswered"][0]["question"], "[địa chỉ] Lê Duẩn, gọi [số điện thoại]")
        disliked = insights["disliked"][0]
        self.assertEqual(disliked["question"], "Đổi trả đơn [mã đơn] gửi về [email]")
        self.assertTrue(disliked["answer"].endswith("Liên hệ [số điện thoại]."))
        self.assertEqual(disliked["comment"], "stk [số]")

    def test_owner_rates_an_answer_and_admin_sees_the_disliked_ones(self):
        h = Features()
        body = h.ask("Chính sách đổi trả như thế nào?", bearer()).json()
        url = f"{BASE}/messages/{body['messageId']}/feedback"
        self.assertEqual(h.client.post(url, headers=bearer(), json={"rating": "up"}).status_code, 200)
        changed = h.client.post(url, headers=bearer(), json={"rating": "down", "comment": "Thiếu phí ship"})
        self.assertEqual(changed.json(), {"messageId": body["messageId"], "rating": "down"})
        self.assertEqual(h.client.post(url, headers=bearer(user=BOB), json={"rating": "up"}).status_code, 404)
        self.assertEqual(h.client.post(url, json={"rating": "up"}).status_code, 401)
        self.assertEqual(h.client.post(url, headers=bearer(), json={"rating": "meh"}).status_code, 400)
        page = h.client.get(f"{BASE}/conversations/{body['conversationId']}/messages", headers=bearer()).json()
        self.assertEqual(page["messages"][-1]["feedback"], "down")
        insights = h.client.get(f"{BASE}/admin/insights", headers=ADMIN).json()
        self.assertEqual(insights["feedback"], {"up": 0, "down": 1, "downPersonal": 0})
        self.assertEqual(insights["disliked"][0]["question"], "Chính sách đổi trả như thế nào?")
        self.assertEqual(insights["disliked"][0]["comment"], "Thiếu phí ship")

    def test_refused_questions_are_counted_without_who_asked(self):
        h = Features()
        for _ in range(2):
            h.ask("Thủ đô của nước Pháp là gì?", bearer())
        h.ask("thời tiết Đà Nẵng ngày mai")
        insights = h.client.get(f"{BASE}/admin/insights", headers=ADMIN).json()
        self.assertEqual(insights["unanswered"][0]["question"], "Thủ đô của nước Pháp là gì?")
        self.assertEqual(insights["unanswered"][0]["count"], 2)
        self.assertNotIn("userId", insights["unanswered"][0])
        self.assertEqual(h.client.get(f"{BASE}/admin/insights", headers=bearer()).status_code, 403)

    def test_a_storage_hiccup_while_counting_does_not_break_the_reply(self):
        h = Features()
        h.store.record_unanswered = lambda question: (_ for _ in ()).throw(ConnectionError("down"))
        self.assertEqual(h.ask("Thủ đô của nước Pháp là gì?").json()["intent"], "out_of_scope")


class Suggestions(unittest.TestCase):
    def test_answers_carry_follow_up_suggestions(self):
        h = Features()
        for question in ("Chính sách đổi trả như thế nào?", "xin chào", "Thủ đô của nước Pháp là gì?"):
            self.assertTrue(h.ask(question).json()["suggestions"], question)

    def test_history_keeps_actions_and_suggestions(self):
        h = Features()
        first = h.ask(f"kiểm tra đơn {ORDER}", bearer()).json()
        page = h.client.get(f"{BASE}/conversations/{first['conversationId']}/messages", headers=bearer()).json()
        reply = page["messages"][-1]
        self.assertEqual(reply["actions"], first["actions"])
        self.assertEqual(reply["suggestions"], first["suggestions"])
        self.assertNotIn("context", first)


if __name__ == "__main__":
    unittest.main()
