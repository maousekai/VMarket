"""Che du lieu ca nhan truoc khi luu nhung van ban admin doc duoc (cau hoi bi tu choi, gop y 👎).

Cac doan nay khong gan voi nguoi hoi nhung van co the chua so dien thoai, email, ma don hay so tai
khoan. Chi giu phan cau hoi chung de admin bo sung kho tri thuc.
"""
import re

EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
# Ma don day du (ULID 26 ky tu) va ma ngan #XXXXXXXX nhu app hien thi.
ORDER_ID = re.compile(r"\b[0-9A-HJKMNP-TV-Z]{26}\b", re.IGNORECASE)
SHORT_ORDER = re.compile(r"#\s?[0-9A-Z]{6,12}\b", re.IGNORECASE)
# So dien thoai Viet Nam (0xx / +84xx, co the co dau cach, cham, gach) va day so dai (tai khoan, the).
PHONE = re.compile(r"(?<![\w])(?:\+?84|0)(?:[\s.-]?\d){8,10}(?![\w])")
LONG_NUMBER = re.compile(r"\d(?:[\s.-]?\d){7,}")
# "so nha 12 duong ...": dia chi chi che duoc phan so nha + ten duong theo sau.
STREET = re.compile(r"\b(?:số nhà|so nha|sn|kiệt|kiet|hẻm|hem|ngõ|ngo)\s*\d+[\w/]*", re.IGNORECASE)

PATTERNS = ((EMAIL, "[email]"), (ORDER_ID, "[mã đơn]"), (SHORT_ORDER, "[mã đơn]"), (PHONE, "[số điện thoại]"),
            (STREET, "[địa chỉ]"), (LONG_NUMBER, "[số]"))


def redact(text):
    """Thay cac mau nhay cam bang nhan; giu nguyen phan con lai."""
    if not text:
        return text
    for pattern, label in PATTERNS:
        text = pattern.sub(label, text)
    return text


# Y dinh ma cau tra loi chua du lieu don hang cua mot nguoi cu the (ma don, ten/so shipper, so tien,
# trang thai hoan tien...). Thong ke cho admin chi dem cac luot nay, khong hien noi dung.
PERSONAL_INTENTS = frozenset({"order_lookup", "cancel_order", "handoff"})


def minimized(message, question):
    """Luot bi cham 👎 dua vao thong ke: cau hoi, cau tra loi va gop y deu da che (ke ca du lieu cu)."""
    feedback = dict(message.get("feedback") or {})
    if feedback.get("comment"):
        feedback["comment"] = redact(feedback["comment"])
    return {**message, "content": redact(message.get("content")), "question": redact(question), "feedback": feedback}
