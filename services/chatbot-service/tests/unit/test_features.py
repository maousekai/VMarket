"""Tinh nang bo sung cua tro ly: tra don day du, nut hanh dong, goi y, tim san pham, ngu canh,
huy don, vong doi phieu ho tro, danh gia cau tra loi."""
import unittest

import httpx
import jwt

from test_chatbot import ALICE, BOB, BASE, ORDER, SECRET, Harness, bearer, order

PRODUCTS = {
    "p1": {"id": "p1", "name": "Áo polo nam", "minPrice": 250000, "maxPrice": 250000, "availableStock": 5,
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
        h.backend.payments[ORDER] = {"id": 7, "orderId": ORDER, "method": "VNPAY", "status": "SUCCEEDED"}
        h.backend.refunds[7] = [{"status": "PENDING"}]
        self.assertIn("Thanh toán VNPay: đã thanh toán, đang hoàn tiền",
                      h.ask(f"đơn {ORDER} hoàn tiền chưa", bearer()).json()["reply"])
        h.backend.refunds[7] = [{"status": "COMPLETED"}]
        self.assertIn("đã hoàn tiền", h.ask(f"đơn {ORDER} hoàn tiền chưa", bearer()).json()["reply"])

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
