"""FR-BOT-02: order status for the person asking, and nobody else.

The chatbot never tells order-service whose orders to read. It forwards the caller's own access
token, and order-service derives the owner from that token (`/api/orders` is "my orders" only).
An order id that belongs to someone else therefore answers 404, exactly like one that does not
exist. delivery-service and payment-service are asked the same way (the caller's token), so they
apply their own owner checks. Order data is formatted here and never sent to the LLM provider.
"""
import re
from datetime import datetime, timedelta, timezone

import httpx

from diagnostics import log_failure
from knowledge import money, normalize
from schemas import ChatError

ORDER_ID = re.compile(r"(?<![0-9A-Za-z])[0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{26}(?![0-9A-Za-z])")  # ULID
# Ma ngan app / web hien cho nguoi mua: "#" + 8 ky tu cuoi cua ULID.
SHORT_ID = re.compile(r"#\s?([0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{8})(?![0-9A-Za-z])")
ORDER_WORD = re.compile(r"\b(don(?! gian)|kien hang|order)\b")
STATUS_CUE = re.compile(
    r"cua (toi|minh|em|anh|chi|tui)|(toi|minh|em|tui) (da |vua |moi )?(dat|mua)|trang thai|tinh trang|toi dau|den dau"
    r"|o dau|tra cuu|kiem tra|theo doi|giao chua|da giao|chua (nhan|toi|den|giao)|(bao gio|khi nao) (toi|den|giao|nhan)"
    r"|xem (cac |tat ca |nhung |lai )?don|don nao|danh sach|lich su|shipper|giao lai|that bai|hoan tien|thanh toan chua"
    r"|sao (roi|chua)|the nao roi")
HOW_TO = re.compile(r"lam sao|lam the nao|cach |huong dan|chinh sach|quy dinh|dieu kien")
# Mọi trạng thái hiện có của order-service (kể cả hoàn hàng, review PR 68).
STATUS_LABELS = {
    "WAITING_PAYMENT": "Chờ thanh toán", "PENDING": "Chờ xác nhận", "PROCESSING": "Đang chuẩn bị hàng",
    "SHIPPED": "Đang giao", "DELIVERED": "Đã giao", "COMPLETED": "Hoàn thành", "CANCELLED": "Đã hủy",
    "DELIVERY_FAILED": "Giao không thành công, đang hoàn về shop", "RETURNED_TO_SELLER": "Đã hoàn trả cho shop",
}
DELIVERY_LABELS = {
    "WAITING_HANDOFF": "chờ gian hàng bàn giao", "WAITING_ASSIGNMENT": "đang tìm shipper",
    "ASSIGNED": "đã có shipper, chờ lấy hàng", "PICKED_UP": "shipper đã lấy hàng", "IN_TRANSIT": "shipper đang giao tới bạn",
    "DELIVERED": "đã giao thành công", "FAILED": "giao chưa thành công", "RETURNING": "đang hoàn hàng về shop",
    "RETURN_DROPPED_OFF": "hàng đã về shop, chờ shop xác nhận", "RETURNED": "đã hoàn về shop",
}
PAYMENT_LABELS = {
    "SUCCEEDED": "đã thanh toán", "PENDING": "chờ thanh toán", "CREATED": "chờ thanh toán",
    "CREATING": "chờ thanh toán", "AWAITING_WEBHOOK": "đang chờ VNPay xác nhận", "RECONCILING": "đang đối soát",
    "EXPIRED": "hết hạn thanh toán", "FAILED": "thanh toán thất bại", "COD_PENDING": "trả tiền mặt khi nhận hàng",
    "CANCELLED": "đã hủy giao dịch",
}
CANCELLABLE = {"WAITING_PAYMENT", "PENDING"}
TRACKABLE = {"PROCESSING", "SHIPPED", "DELIVERED", "DELIVERY_FAILED", "RETURNED_TO_SELLER"}
VIETNAM = timezone(timedelta(hours=7))
MAX_LISTED = 5


def order_intent(message):
    """Return (is_order_question, order_id). Deterministic so no prompt can steer the lookup."""
    match = ORDER_ID.search(message)
    text = " ".join(normalize(message)) + " "
    named, cue = ORDER_WORD.search(text), STATUS_CUE.search(text)
    if match and (named or cue):
        return True, match.group().upper()
    return bool(named and cue) and not HOW_TO.search(text), None


def short_code(message):
    """Ma ngan "#XXXXXXXX" trong cau hoi (in hoa), hoac None."""
    match = SHORT_ID.search(message)
    return match.group(1).upper() if match else None


def short_id(order_id):
    return "#" + order_id[-8:].upper()


def when(value):
    if not isinstance(value, str):
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(VIETNAM)
    except ValueError:
        return None


def describe(order):
    """Status, time, size and total only: the delivery address and phone are not repeated in chat."""
    status = STATUS_LABELS.get(order["status"], order["status"])
    parts = [f"Đơn {order['id']}: {status}"]
    created = when(order.get("createdAt"))
    if created:
        parts.append(f"đặt lúc {created:%H:%M %d/%m/%Y}")
    items = order.get("items")
    if isinstance(items, list) and items:
        parts.append(f"{sum(i.get('quantity', 0) for i in items)} sản phẩm")
    if isinstance(order.get("totalAmount"), (int, float)):
        parts.append(f"tổng {money(order['totalAmount'])}")
    return ", ".join(parts) + "."


def order_actions(order, payment=None):
    """Nut bam kem cau tra loi (muc C): client tu goi API cua chinh no, chatbot khong doi trang thai."""
    order_id, status = order["id"], order["status"]
    actions = [{"type": "open_order", "label": "Xem đơn", "orderId": order_id}]
    if status in TRACKABLE:
        actions.append({"type": "track_delivery", "label": "Theo dõi giao hàng", "orderId": order_id})
    if status == "WAITING_PAYMENT" and order.get("paymentMethod") == "VNPAY" and not (payment or {}).get("paidAt"):
        actions.append({"type": "pay_order", "label": "Thanh toán", "orderId": order_id})
    if status in CANCELLABLE:
        actions.append({"type": "cancel_order", "label": "Hủy đơn", "orderId": order_id, "confirm": True})
    return actions


def delivery_line(view):
    if not isinstance(view, dict) or not isinstance(view.get("assignment"), dict):
        return None
    assignment = view["assignment"]
    status = assignment.get("status")
    if not status:
        return None
    parts = [f"Giao hàng: {DELIVERY_LABELS.get(status, status)}"]
    shipper = assignment.get("shipper") or {}
    if shipper.get("name") and status in {"ASSIGNED", "PICKED_UP", "IN_TRANSIT", "FAILED"}:
        parts.append(f"shipper {shipper['name']}" + (f" ({shipper['phone']})" if shipper.get("phone") else ""))
    failures = [h for h in (view.get("history") or []) if isinstance(h, dict) and h.get("public_reason")]
    if status in {"FAILED", "RETURNING", "RETURN_DROPPED_OFF", "RETURNED"} and failures:
        parts.append(f"lý do: {failures[-1]['public_reason']}")
    retry = when(assignment.get("earliestRetryAt"))
    if status == "FAILED" and retry:
        parts.append(f"dự kiến giao lại từ {retry:%H:%M %d/%m}")
    return ", ".join(parts) + "."


def amount_of(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0 else None


def refund_state(payment, refunds):
    """Tinh trang hoan tien theo SO TIEN thuc te cua tung khoan (tra hang mot phan, huy don...).

    Mot khoan da xong khong co nghia la da hoan du: chi noi "hoan toan bo" khi khong con khoan nao cho
    va tong da hoan bang so tien da thanh toan.
    """
    pending = [r for r in refunds if r.get("status") == "PENDING"]
    completed = [r for r in refunds if r.get("status") == "COMPLETED"]
    done = sum(amount_of(r.get("amount")) or 0 for r in completed)
    waiting = sum(amount_of(r.get("amount")) or 0 for r in pending)
    paid = amount_of(payment.get("amount"))
    if pending:
        if completed:
            already = f"đã hoàn {money(done)}" if done else "đã hoàn một phần"
            return already + (f", còn {money(waiting)} đang chờ hoàn" if waiting else ", phần còn lại đang chờ hoàn")
        return f"đang hoàn {money(waiting)}" if waiting else "đang hoàn tiền"
    if not completed:
        return None
    if not done:
        return "đã hoàn một khoản (chưa rõ số tiền)"
    if paid is not None and done >= paid:
        return f"đã hoàn toàn bộ {money(done)}"
    if paid is not None:
        return f"đã hoàn một phần {money(done)} trên {money(paid)}"
    return f"đã hoàn {money(done)}"


def payment_line(order, payment, refunds):
    if not payment:
        return "Thanh toán: trả tiền mặt khi nhận hàng (COD)." if order.get("paymentMethod") == "COD" else None
    method = "VNPay" if payment.get("method") == "VNPAY" else "COD"
    status = PAYMENT_LABELS.get(payment.get("status"), payment.get("status") or "")
    line = f"Thanh toán {method}: {status}"
    refund = refund_state(payment, [r for r in refunds or [] if isinstance(r, dict)])
    if refund:
        line += ", " + refund
    return line + "."


def valid(order):
    return isinstance(order, dict) and isinstance(order.get("id"), str) and isinstance(order.get("status"), str)


class OrderClient:
    """Order / delivery / payment of the caller (their own token) and the public catalog."""

    def __init__(self, settings, transport=None):
        self.url = settings.order_url.rstrip("/") + "/api/orders"
        self.delivery_url = settings.delivery_url.rstrip("/") + "/api/delivery/orders"
        self.payment_url = settings.payment_url.rstrip("/") + "/api/payments"
        self.product_url = settings.product_url.rstrip("/") + "/api/products"
        self.client = httpx.AsyncClient(trust_env=False, follow_redirects=False, transport=transport,
                                        timeout=settings.order_timeout)

    # ---- raw calls ----
    async def fetch(self, url, identity=None, params=None):
        headers = {"Authorization": identity.authorization} if identity else {}
        response = await self.client.get(url, headers=headers, params=params)
        if response.status_code == 401 and identity:
            raise ChatError(401, "UNAUTHORIZED", "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại")
        if response.status_code == 404:
            return None
        response.raise_for_status()
        return response.json()

    async def optional(self, url, identity=None, params=None):
        """Phan bo sung (giao hang, thanh toan, ten san pham): loi thi bo qua, khong lam hong cau tra loi."""
        try:
            return await self.fetch(url, identity, params)
        except ChatError:
            raise
        except (httpx.HTTPError, ValueError) as error:
            log_failure("order_detail_partial", error)
            return None

    async def orders(self, identity):
        data = await self.fetch(self.url, identity)
        if not isinstance(data, list) or not all(valid(order) for order in data):
            raise ValueError("Unexpected order list")
        return data

    async def order(self, identity, order_id):
        data = await self.fetch(f"{self.url}/{order_id}", identity)
        if data is not None and (not valid(data) or data["id"].upper() != order_id.upper()):
            raise ValueError("Unexpected order response")
        return data

    async def product(self, product_id):
        data = await self.optional(f"{self.product_url}/{product_id}")
        return (data or {}).get("product") if isinstance(data, dict) else None

    async def search_products(self, params):
        data = await self.fetch(self.product_url, params=params)
        return (data or {}).get("content") or [] if isinstance(data, dict) else []

    # ---- answers ----
    async def resolve(self, identity, order_id=None, code=None):
        """Ma day du, ma ngan "#XXXXXXXX" hoac None (= danh sach)."""
        if order_id:
            return await self.order(identity, order_id), None
        listed = await self.orders(identity)
        if code:
            found = [o for o in listed if o["id"].upper().endswith(code)]
            return (found[0] if found else None), listed
        return None, listed

    async def detail(self, identity, order):
        """Mot don: trang thai, san pham, giao hang, thanh toan / hoan tien, nut hanh dong."""
        order_id = order["id"]
        lines = [describe(order)]
        names = []
        for item in (order.get("items") or [])[:4]:
            product = await self.product(item.get("productId")) if item.get("productId") else None
            if product and product.get("name"):
                names.append(f"{product['name']} × {item.get('quantity', 1)}")
        if names:
            lines.append("Sản phẩm: " + "; ".join(names) + ".")
        if order["status"] in TRACKABLE:
            line = delivery_line(await self.optional(f"{self.delivery_url}/{order_id}", identity))
            if line:
                lines.append(line)
        payment = await self.optional(f"{self.payment_url}/orders/{order_id}", identity)
        refunds = None
        # Moi don da thanh toan deu co the co khoan hoan (ke ca tra hang mot phan sau khi giao xong).
        if isinstance(payment, dict) and payment.get("id") is not None:
            refunds = await self.optional(f"{self.payment_url}/{payment['id']}/refunds", identity)
        line = payment_line(order, payment if isinstance(payment, dict) else None,
                            refunds if isinstance(refunds, list) else None)
        if line:
            lines.append(line)
        return "\n".join(lines), order_actions(order, payment if isinstance(payment, dict) else None)

    async def lookup(self, identity, order_id=None, code=None):
        """(text, actions, context) cho cau hoi ve don hang."""
        try:
            found, listed = await self.resolve(identity, order_id, code)
            if order_id or code:
                if found is None:
                    shown = order_id or f"#{code}"
                    return (f"Mình không tìm thấy đơn {shown} trong tài khoản của bạn. "
                            "Bạn kiểm tra lại mã đơn trong mục Đơn hàng của tôi nhé.",
                            [{"type": "open_orders", "label": "Đơn hàng của tôi"}], {})
                text, actions = await self.detail(identity, found)
                return text, actions, {"orderId": found["id"]}
        except ChatError:
            raise
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
            log_failure("order_lookup_failed", error)
            return ("Hiện mình chưa tra cứu được đơn hàng. Bạn vui lòng thử lại sau ít phút hoặc xem trong mục "
                    "Đơn hàng của tôi.", [{"type": "open_orders", "label": "Đơn hàng của tôi"}], {})
        if not listed:
            return "Tài khoản của bạn chưa có đơn hàng nào.", [], {}
        shown = listed[:MAX_LISTED]
        lines = [f"{index}. {describe(order)}" for index, order in enumerate(shown, 1)]
        head = (f"Bạn có {len(listed)} đơn hàng, đây là {MAX_LISTED} đơn gần nhất:" if len(listed) > MAX_LISTED
                else "Đơn hàng của bạn:")
        text = "\n".join([head] + lines + ["Hỏi \"đơn thứ 2 giao đến đâu rồi\" hoặc gửi mã đơn để xem chi tiết."])
        actions = [{"type": "open_order", "label": f"Xem đơn {short_id(o['id'])}", "orderId": o["id"]} for o in shown[:3]]
        context = {"orderIds": [o["id"] for o in shown]}
        if len(shown) == 1:
            context["orderId"] = shown[0]["id"]
        return text, actions, context

    async def answer(self, identity, order_id):
        """Backwards compatible: text only."""
        text, _, _ = await self.lookup(identity, order_id)
        return text

    async def cancellable(self, identity, order_id=None, code=None):
        """(order | None, listed) de xac nhan huy don (muc G)."""
        return await self.resolve(identity, order_id, code)
