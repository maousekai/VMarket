"""Muc E: tim san pham truc tiep tu product-service (gia / ton kho luon moi, khong can ingest tay).

Y dinh va bo loc (tu khoa, khoang gia, sap xep) duoc tach bang luat co dinh. Ket qua la the san pham
cho client hien thi; khong gui gi cho nha cung cap LLM.
"""
import re

from knowledge import money, normalize

SEARCH_CUE = re.compile(
    r"\b(tim|kiem|co ban|ban (co|khong)|co (mau|loai|san pham|hang)|muon mua|can mua|goi y|de xuat|tu van"
    r"|re nhat|dat nhat|ban chay|danh gia cao|duoi|tren|tu \d|khoang \d|gia re)\b")
# Tu chi y dinh / don vi gia, bo khoi tu khoa tim kiem.
FILLER = frozenset(
    "tim kiem cho minh toi em giup voi co ban khong ko k nao loai mau san pham hang muon mua can goi y de xuat "
    "tu van gia duoi tren tu den khoang re nhat dat ban chay danh cao nghin ngan k tr trieu dong vnd d nhe a "
    "nhung cac mot vai cai chiec con size di ah shop vmarket xem them".split())
NUMBER = r"(\d+(?:[.,]\d+)?)\s*(trieu|nghin|ngan|tr|cu|k)?\b"
BETWEEN = re.compile(rf"tu {NUMBER} (?:den|toi) {NUMBER}")
UNDER = re.compile(rf"(?:duoi|nho hon|khong qua|toi da|re hon) {NUMBER}")
OVER = re.compile(rf"(?:tren|lon hon|it nhat|tu) {NUMBER}")
AROUND = re.compile(rf"(?:khoang|tam|gia) {NUMBER}")
MAX_CARDS = 4
# Cau hoi "cach tim" / chinh sach la FAQ, khong phai lenh tim san pham.
NOT_SEARCH = re.compile(r"bang (hinh )?anh|lam sao|lam the nao|cach |huong dan|chinh sach|quy dinh|ma giam gia")
EXPLICIT = re.compile(r"\b(tim|kiem|co ban|muon mua|can mua)\b")
ORDINALS = {"dau tien": 1, "thu nhat": 1, "thu hai": 2, "thu ba": 3, "thu tu": 4, "cuoi": -1, "cuoi cung": -1}
PRODUCT_REF = re.compile(r"\b(san pham|sp|mon|cai|mau|chiec|no)\b")
PRODUCT_CUE = re.compile(r"\b(gia|bao nhieu|con hang|het hang|con khong|size|co mau|kich co|danh gia|mua)\b")


def amount(value, unit):
    number = float(value.replace(",", "."))
    if unit in {"k", "nghin", "ngan"}:
        number *= 1_000
    elif unit in {"tr", "trieu", "cu"}:
        number *= 1_000_000
    elif number < 1000:
        number *= 1_000  # "duoi 300" hieu la 300 nghin dong
    return int(number)


def product_query(message):
    """(is_product_search, params) cho GET /api/products, hoac (False, None)."""
    text = " ".join(normalize(message))
    if not SEARCH_CUE.search(text) or NOT_SEARCH.search(text):
        return False, None
    params = {"size": MAX_CARDS}
    if (match := BETWEEN.search(text)):
        params["minPrice"], params["maxPrice"] = amount(*match.groups()[:2]), amount(*match.groups()[2:])
    elif (match := UNDER.search(text)):
        params["maxPrice"] = amount(*match.groups())
    elif (match := OVER.search(text)):
        params["minPrice"] = amount(*match.groups())
    elif (match := AROUND.search(text)):
        middle = amount(*match.groups())
        params["minPrice"], params["maxPrice"] = int(middle * 0.8), int(middle * 1.2)
    if "re nhat" in text or "gia re" in text:
        params["sort"] = "PRICE_ASC"
    elif "dat nhat" in text:
        params["sort"] = "PRICE_DESC"
    elif "ban chay" in text:
        params["sort"] = "BEST_SELLING"
    elif "danh gia cao" in text:
        params["minRating"] = 4  # product-service khong co sort theo danh gia: loc tu 4 sao
    stripped = re.sub(rf"{NUMBER}", " ", text)
    words = [w for w in stripped.split() if w not in FILLER and not w.isdigit()]
    if words:
        params["q"] = " ".join(words[:6])
    if "q" not in params and len(params) == 1:
        return False, None  # "tu van giup toi" khong co gi de tim: de RAG / FAQ tra loi
    return True, params


def explicit(message):
    """Nguoi dung ro rang muon tim hang ("tim", "co ban"): khong thay thi bao khong co, khong chuyen sang FAQ."""
    return bool(EXPLICIT.search(" ".join(normalize(message))))


def ordinal(text, count):
    """"san pham 2", "thu hai", "cuoi cung" -> chi so 0-based trong danh sach vua hien, hoac None."""
    for word, number in ORDINALS.items():
        if word in text:
            return count - 1 if number == -1 else number - 1
    match = re.search(r"\b(?:thu|so|sp|san pham|don|mon)\s?(\d)\b", text)
    return int(match.group(1)) - 1 if match else None


def product_reference(message, product_ids):
    """Muc F: cau hoi tiep ve san pham vua tim ("san pham 2 con hang khong", "cai do gia bao nhieu")."""
    if not product_ids:
        return None
    text = " ".join(normalize(message))
    if not PRODUCT_CUE.search(text) or not (PRODUCT_REF.search(text) or re.search(r"\b(do|nay|kia)\b", text)):
        return None
    index = ordinal(text, len(product_ids))
    if index is None:
        return product_ids[0]
    return product_ids[index] if 0 <= index < len(product_ids) else None


def card(product):
    images = product.get("imageUrls") or []
    variants = [v for v in product.get("variants") or [] if isinstance(v, dict)]
    single = variants[0] if len(variants) == 1 and (variants[0].get("availableStock") or 0) > 0 else None
    return {"id": product["id"], "shopId": product.get("shopId"), "name": product.get("name") or "Sản phẩm",
            "variantId": (single or {}).get("id"),
            "price": product.get("minPrice"), "maxPrice": product.get("maxPrice"),
            "image": images[0] if images else None, "inStock": (product.get("availableStock") or 0) > 0,
            "rating": product.get("ratingAverage") or 0, "ratingCount": product.get("ratingCount") or 0}


def price_text(item):
    low, high = item.get("price"), item.get("maxPrice")
    if low is None:
        return "chưa có giá"
    return money(low) if not high or high == low else f"{money(low)} – {money(high)}"


def describe_results(params, cards):
    if not cards:
        what = f" \"{params['q']}\"" if params.get("q") else ""
        return ("Mình chưa tìm thấy sản phẩm" + what + " phù hợp. Bạn thử từ khóa khác, nới khoảng giá "
                "hoặc dùng tìm kiếm bằng hình ảnh nhé.")
    lines = [f"Mình tìm được {len(cards)} sản phẩm phù hợp:"]
    for index, item in enumerate(cards, 1):
        stock = "còn hàng" if item["inStock"] else "tạm hết hàng"
        rating = f", {item['rating']:.1f}★" if item["ratingCount"] else ""
        lines.append(f"{index}. {item['name']} – {price_text(item)} ({stock}{rating})")
    lines.append("Bấm vào thẻ để xem chi tiết, hoặc hỏi \"sản phẩm 1 còn hàng không\".")
    return "\n".join(lines)


def describe_product(product, question=""):
    """Tra loi cau hoi tiep theo ve mot san pham da nhac toi (gia, ton kho, size)."""
    item = card(product)
    text = " ".join(normalize(question))
    variants = product.get("variants") or []
    parts = [f"{item['name']}: {price_text(item)}"]
    parts.append("còn hàng" if item["inStock"] else "tạm hết hàng")
    if item["ratingCount"]:
        parts.append(f"đánh giá {item['rating']:.1f}★ ({item['ratingCount']} lượt)")
    lines = [", ".join(parts) + "."]
    asked = [w for w in text.split() if len(w) <= 4 and w.upper() in {"S", "M", "L", "XL", "XXL", "XS"}]
    if variants:
        options = []
        for variant in variants[:6]:
            label = " / ".join(str(v) for v in (variant.get("attributes") or {}).values()) or variant.get("sku") or ""
            available = variant.get("availableStock") or 0
            options.append(f"{label}: {'còn ' + str(available) if available > 0 else 'hết hàng'}")
        if asked:
            wanted = {w.upper() for w in asked}
            options = [o for o in options if any(part.strip().upper() in wanted for part in o.split(":")[0].split("/"))] \
                or [f"Không có phân loại {', '.join(sorted(wanted))}"]
        lines.append("Phân loại: " + "; ".join(options) + ".")
    return "\n".join(lines)
