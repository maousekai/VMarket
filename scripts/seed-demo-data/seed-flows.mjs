#!/usr/bin/env node
// Seed tai khoan moi vai tro + don hang / giao hang / doi tra / danh gia / gio hang qua API that
// (chay SAU seed.mjs: can san gian hang + san pham). Moi buoc di qua gateway nen outbox, su kien,
// thong bao, chi muc chay that.
//
//   node scripts/seed-demo-data/seed-flows.mjs              # ~200 don phu moi trang thai
//   node scripts/seed-demo-data/seed-flows.mjs --scale=2    # nhan doi so don moi kich ban
//   node scripts/seed-demo-data/seed-flows.mjs --force      # tao them mot bo don du da seed du
//
// Don nao xong duoc ghi vao .state/ (gitignore): chay lai chi tao tiep cac don con thieu; con don
// loi thi thoat ma 1.
//
// Kich ban don (SCENARIOS) dung lai o moi trang thai cua Order / Delivery / Return / Payment.
// Don VNPay duoc "tra tien" bang IPN gia lap ky bang VNPAY_HASH_SECRET trong .env goc (sandbox
// local). Mat khau chung: SEED_PASSWORD hoac DEMO_PASSWORD trong .env.test. Chi chay voi localhost.
import { createHmac } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  Account,
  API,
  api,
  adminAccount,
  CITY,
  counters,
  dataset,
  ensureAccount,
  envValue,
  flags,
  NotYet,
  PASSWORD,
  pick,
  rand,
  repoRoot,
  requireLocal,
  rows,
  sellerEmail,
  until,
  weighted,
} from "./lib.mjs";

const rules = JSON.parse(readFileSync(resolve(repoRoot, "shared/delivery/delivery-rules.json"), "utf8"));
const BUYER_COUNT = Number(flags.buyers ?? 36);
const SCALE = Number(flags.scale ?? 1);
const HASH_SECRET =
  process.env.VNPAY_HASH_SECRET || envValue(resolve(repoRoot, ".env"), "VNPAY_HASH_SECRET");

// ---------- du lieu mau ----------
const AT = {
  "Hải Châu": [16.0544, 108.2022],
  "Thanh Khê": [16.064, 108.188],
  "Sơn Trà": [16.086, 108.238],
  "Ngũ Hành Sơn": [16.0, 108.25],
  "Liên Chiểu": [16.07, 108.15],
  "Cẩm Lệ": [16.015, 108.19],
  "Hòa Vang": [15.99, 108.08],
};
const slug = (text) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-");
const ZONES = rules.zones.list.map((zone) => ({ ...zone, slug: slug(zone.name), at: AT[zone.name] }));
// Khu khong co shipper hoat dong: don giao toi day nam o "Cho phan cong".
const UNSTAFFED = "Hòa Vang";

const LAST = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Võ", "Đặng", "Bùi", "Đỗ", "Ngô"];
const MIDDLE = ["Văn", "Thị", "Minh", "Ngọc", "Thanh", "Quốc", "Thu", "Gia", "Hoài", "Đức"];
const FIRST = ["An", "Bình", "Châu", "Dũng", "Giang", "Hà", "Hải", "Hùng", "Khánh", "Lan", "Linh", "Long",
  "Mai", "Nam", "Nga", "Phúc", "Quân", "Quỳnh", "Sơn", "Tâm", "Thảo", "Trang", "Trung", "Tuấn", "Vy", "Yến"];
const STREETS = ["Nguyễn Văn Linh", "Lê Duẩn", "Hùng Vương", "Điện Biên Phủ", "Ngô Quyền", "Võ Nguyên Giáp",
  "Nguyễn Tất Thành", "Tôn Đức Thắng", "Ông Ích Khiêm", "Trần Phú", "Phan Châu Trinh", "Hoàng Diệu"];
const COMMENTS = {
  5: ["Hàng đẹp, đúng mô tả, giao nhanh. Sẽ ủng hộ shop tiếp!", "Chất lượng tốt hơn mong đợi, đóng gói cẩn thận.",
    "Rất hài lòng, shop tư vấn nhiệt tình.", "Mua lần thứ hai rồi, vẫn chất lượng như lần đầu."],
  4: ["Sản phẩm ổn, giao hơi chậm một chút.", "Hàng tốt, giá hợp lý. Đóng gói có thể kỹ hơn.", "Dùng tốt, đúng như hình."],
  3: ["Tạm được, chất lượng trung bình so với giá.", "Hàng đúng mẫu nhưng màu hơi khác ảnh."],
  2: ["Không như mong đợi, chất liệu hơi mỏng.", "Giao thiếu phụ kiện, shop đã hứa gửi bù."],
  1: ["Sản phẩm bị lỗi khi nhận, rất thất vọng.", "Hàng kém, shop lừa đảo, đừng mua!!!"],
};
const REPLIES = ["Cảm ơn bạn đã tin tưởng ủng hộ shop!", "Shop cảm ơn góp ý của bạn, lần sau sẽ cải thiện ạ.",
  "Rất vui vì bạn hài lòng, hẹn gặp lại bạn!"];
const RETURN_REASONS = ["Sản phẩm bị lỗi đường may / trầy xước khi nhận.", "Giao sai mẫu so với đơn đặt.",
  "Kích thước không đúng như mô tả.", "Sản phẩm không hoạt động sau khi mở hộp."];

/**
 * [trang thai dich, so don, thanh toan]. Moi don chay toi trang thai dich roi dung (xem play()).
 * VNPAY = tra tien qua IPN gia lap (tru WAITING_PAYMENT). Don huy da tra tien -> cho hoan tien;
 * cuoi lan chay admin xac nhan mot nua yeu cau hoan tien (REFUNDED).
 * OFFERED va WAITING_PAYMENT chay cuoi: loi moi shipper het han sau 5 phut, link VNPay het han
 * theo cau hinh -> sau do don tu chuyen trang thai.
 */
const SCENARIOS = [
  ["PENDING", 14, "COD"],
  ["PENDING", 6, "VNPAY"],
  ["CANCELLED", 10, "COD"],
  ["CANCELLED", 6, "VNPAY"],
  ["CANCELLED_BY_ADMIN", 3, "COD"],
  ["PROCESSING", 12, "COD"],
  ["WAITING_ASSIGNMENT", 5, "COD"],
  ["ACCEPTED", 8, "COD"],
  ["PICKED_UP", 6, "COD"],
  ["IN_TRANSIT", 8, "COD"],
  ["DECLINED_IN_TRANSIT", 3, "COD"],
  ["FAILED", 5, "COD"],
  ["RETURNING", 4, "COD"],
  ["RETURN_DROPPED_OFF", 3, "COD"],
  ["RETURNED", 4, "COD"],
  ["DELIVERED", 10, "COD"],
  ["DELIVERED", 3, "VNPAY"],
  ["COMPLETED", 52, "COD"],
  ["COMPLETED", 8, "VNPAY"],
  ["RETURN_PENDING", 4, "COD"],
  ["RETURN_APPROVED", 3, "COD"],
  ["RETURN_RESOLVED", 3, "COD"],
  ["RETURN_REJECTED", 3, "COD"],
  ["RETURN_DISPUTED", 2, "COD"],
  ["RETURN_ADMIN_REJECTED", 2, "COD"],
  ["RETURN_ADMIN_RESOLVED", 2, "VNPAY"],
  ["OFFERED", 4, "COD"],
  ["WAITING_PAYMENT", 5, "VNPAY"],
];
// Dung truoc khi ban giao cho van chuyen: nguoi mua o khu nao cung duoc.
const NO_DELIVERY = new Set(["PENDING", "CANCELLED", "CANCELLED_BY_ADMIN", "PROCESSING", "WAITING_PAYMENT"]);
const COMPLETES = (target) => target === "COMPLETED" || (target.startsWith("RETURN_") && !["RETURN_PENDING", "RETURN_APPROVED"].includes(target));
const phone = (n) => `09${String(10000000 + n * 7919).slice(-8)}`;
const fullName = () => `${pick(LAST)} ${pick(MIDDLE)} ${pick(FIRST)}`;

const stats = { orders: 0, failed: 0, skipped: 0, reviews: 0, replies: 0, hidden: 0, refunds: 0, carts: 0, byTarget: {} };
const reviewsMade = [];
const placedOrders = []; // { orderId, buyer } cua lan chay nay: chi xac nhan hoan tien cho cac don nay

// ---------- tien do (chay tiep phan con thieu) ----------
const STATE_DIR = resolve(repoRoot, "scripts/seed-demo-data/.state");
const STATE_FILE = resolve(STATE_DIR, `seed-flows-${new URL(API).host.replace(/[^a-z0-9]+/gi, "_")}.json`);
const RUN = Date.now().toString(36); // khoa idempotency moi moi lan chay

function loadState() {
  return existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : { done: [] };
}

function saveState(state) {
  if (!existsSync(STATE_DIR)) {
    mkdirSync(STATE_DIR, { recursive: true });
    writeFileSync(resolve(STATE_DIR, ".gitignore"), "*\n");
  }
  writeFileSync(STATE_FILE, `${JSON.stringify(state)}\n`);
}

// ---------- tai khoan ----------
async function sellers() {
  const result = [];
  for (const shop of dataset.shops.filter((item) => item.status === "ACTIVE")) {
    const seller = new Account(sellerEmail(shop.key));
    const mine = await api("GET", "/api/shops/me", { token: seller });
    if (mine.status === "ACTIVE") result.push({ seller, shopId: mine.id, name: mine.name, key: shop.key });
  }
  if (!result.length) throw new Error("Chưa có gian hàng ACTIVE — chạy seed.mjs trước");
  return result;
}

async function provisionShipper(admin, email, district, n) {
  await api("POST", "/api/delivery/admin/shippers", {
    token: admin,
    headers: { "Idempotency-Key": `seed-${email.split("@")[0].replace(/\./g, "-")}` },
    body: {
      account: { email, username: `seed.${email.split("@")[0]}`.slice(0, 50), password: PASSWORD },
      name: fullName(),
      phone: phone(500 + n),
      province: CITY,
      district,
    },
  }).catch((error) => {
    if (error.code !== "PROVISION_KEY_REUSED") throw error; // da tao o lan chay truoc
  });
  return new Account(email);
}

/** 2 shipper dang ca moi khu (tru khu UNSTAFFED: 1 shipper chua kich hoat). */
async function shippers(admin) {
  const byZone = new Map();
  let n = 0;
  for (const zone of ZONES) {
    if (zone.name === UNSTAFFED) {
      const email = `shipper.${zone.slug}@seed.vmarket.test`;
      await provisionShipper(admin, email, zone.name, n++);
      // DB cu co the da kich hoat va cho shipper nay vao ca: cho nghi ca de khu nay khong co ai.
      const s = await api("POST", "/api/auth/login", { body: { email, password: PASSWORD } });
      if (s.status === "ACTIVE")
        await api("POST", "/api/delivery/shipper/shift/end", { token: s.accessToken, body: { releaseUnpicked: true } });
      continue;
    }
    const list = [];
    for (const prefix of ["shipper", "shipper2"]) {
      const shipper = await provisionShipper(admin, `${prefix}.${zone.slug}@seed.vmarket.test`, zone.name, n++);
      await api("POST", "/api/delivery/shipper/shift/start", { token: shipper });
      list.push(shipper);
    }
    byZone.set(zone.name, list);
  }
  return byZone;
}

/** Shipper nghi ca va shipper bi khoa (chi tao o lan chay dau). */
async function specialShippers(admin) {
  const offShift = await provisionShipper(admin, "shipper.nghi-ca@seed.vmarket.test", "Hải Châu", 90);
  await api("POST", "/api/delivery/shipper/shift/start", { token: offShift });
  await api("POST", "/api/delivery/shipper/shift/end", { token: offShift, body: { releaseUnpicked: true } });
  const locked = await provisionShipper(admin, "shipper.bi-khoa@seed.vmarket.test", "Sơn Trà", 91);
  await api("PUT", `/api/delivery/admin/shippers/${await locked.id()}/lock`, {
    token: admin,
    body: { locked: true },
  });
}

async function buyerProfile(buyer, n, zone, name) {
  await api("PUT", "/api/users/me", {
    token: buyer,
    body: {
      fullName: name,
      avatarUrl: "",
      phone: phone(n),
      dateOfBirth: `${1985 + (n % 20)}-0${1 + (n % 9)}-1${n % 9}`,
      gender: name.includes(" Thị ") ? "FEMALE" : "MALE",
    },
  });
  let addresses = await api("GET", "/api/users/me/addresses", { token: buyer });
  if (!addresses.length) {
    const [lat, lng] = zone.at;
    await api("POST", "/api/users/me/addresses", {
      token: buyer,
      body: {
        recipientName: name,
        phone: phone(n),
        province: CITY,
        ward: pick(zone.wards),
        streetAddress: `${10 + n * 3} ${pick(STREETS)}`,
        note: n % 3 ? null : "Gọi trước khi giao",
        latitude: +(lat + (rand() - 0.5) * 0.01).toFixed(5),
        longitude: +(lng + (rand() - 0.5) * 0.01).toFixed(5),
      },
    });
    addresses = await api("GET", "/api/users/me/addresses", { token: buyer });
  }
  return addresses[0].id;
}

async function buyers() {
  const list = [];
  for (let n = 1; n <= BUYER_COUNT; n++) {
    const id = String(n).padStart(2, "0");
    const account = await ensureAccount(`buyer${id}@seed.vmarket.test`, `seed.buyer${id}`);
    const zone = ZONES[(n - 1) % ZONES.length];
    const name = rand() < 0.5 ? `${pick(LAST)} Thị ${pick(FIRST)}` : fullName();
    const addressId = await buyerProfile(account, n, zone, name);
    list.push({ account, name, addressId, zone: zone.name });
  }
  return list;
}

/** Nguoi mua chua xac thuc email + nguoi mua bi khoa (chi tao o lan chay dau). */
async function specialBuyers(admin) {
  await ensureAccount("buyer.chua-xac-thuc@seed.vmarket.test", "seed.buyer.chua-xac-thuc", { verify: false });
  const locked = await ensureAccount("buyer.bi-khoa@seed.vmarket.test", "seed.buyer.bi-khoa");
  await buyerProfile(locked, 99, ZONES[0], "Trần Văn Khoá");
  await api("PUT", `/api/users/${await locked.id()}/lock`, {
    token: admin,
    body: { reason: "Bom hàng nhiều lần, đánh giá spam sản phẩm." },
  });
}

async function catalog() {
  const all = [];
  for (let page = 0; ; page++) {
    const result = await api("GET", `/api/products?size=100&page=${page}`);
    all.push(...result.content);
    if (page + 1 >= result.totalPages) break;
  }
  return all.filter((product) => product.status === "ACTIVE" && product.availableStock > 3);
}

// ---------- thanh toan VNPay (IPN gia lap) ----------
const vnTime = () => new Date(Date.now() + 7 * 3600e3).toISOString().replace(/\D/g, "").slice(0, 14);

async function createPayment(buyer, orderId) {
  // Payment can don da giu ton kho (su kien bat dong bo).
  return until(() => api("POST", "/api/payments", { token: buyer, body: { orderId } }), {
    tries: 25,
    when: (error) => [404, 409, 503].includes(error.status),
  });
}

async function payVnpay(buyer, orderId) {
  const payment = await createPayment(buyer, orderId);
  const link = new URL(payment.checkoutUrl);
  const params = {
    vnp_Amount: link.searchParams.get("vnp_Amount"),
    vnp_BankCode: "NCB",
    vnp_PayDate: vnTime(),
    vnp_ResponseCode: "00",
    vnp_TmnCode: link.searchParams.get("vnp_TmnCode"),
    vnp_TransactionNo: String(14000000 + payment.id),
    vnp_TransactionStatus: "00",
    vnp_TxnRef: link.searchParams.get("vnp_TxnRef"),
  };
  // VNPay 2.1.0: khoa sap xep, URL-encode (gia tri o day chi co chu/so), HMAC-SHA512 hex.
  const query = Object.keys(params).sort().map((key) => `${key}=${encodeURIComponent(params[key])}`).join("&");
  const signature = createHmac("sha512", HASH_SECRET).update(query).digest("hex");
  const reply = await api("GET", `/api/payments/webhooks/vnpay?${query}&vnp_SecureHash=${signature}`);
  if (!["00", "02"].includes(reply?.RspCode)) throw new Error(`IPN VNPay bị từ chối: ${JSON.stringify(reply)}`);
  await orderWhere(buyer, orderId, (order) => order.paymentStatus === "PAID");
}

// ---------- don hang ----------
async function orderWhere(buyer, orderId, test) {
  return until(async () => {
    const order = await api("GET", `/api/orders/${orderId}`, { token: buyer });
    if (!test(order)) throw new NotYet(`order ${order.status}/${order.paymentStatus}`);
    return order;
  }, { tries: 30 });
}

/** Chuyen giao dang moi / thuoc mot trong cac shipper, nhin tu phia shipper. */
async function offered(orderId, candidates) {
  return until(async () => {
    for (const shipper of candidates) {
      const list = await api("GET", "/api/delivery/shipper/assignments?scope=active&size=100", { token: shipper });
      const found = list.find((a) => a.orderId === orderId);
      if (found) return { shipper, a: found };
    }
    throw new NotYet("offer not visible yet");
  });
}

async function review(buyer, seller, orderId, productId) {
  const rating = weighted([[5, 55], [4, 28], [3, 10], [2, 5], [1, 2]]);
  const created = await until(
    () =>
      api("POST", "/api/reviews", {
        token: buyer,
        body: { orderId, productId, rating, comment: pick(COMMENTS[rating]), imageUrls: [] },
      }),
    { when: (error) => error.code === "ORDER_NOT_COMPLETED" || error.code === "ORDER_NOT_FOUND", tries: 15 },
  );
  stats.reviews++;
  reviewsMade.push({ id: created.id, rating });
  if (rand() < 0.4) {
    await api("PUT", `/api/reviews/seller/${created.id}/reply`, { token: seller, body: { content: pick(REPLIES) } });
    stats.replies++;
  }
}

async function requestReturn(buyer, seller, admin, order, target) {
  const created = await api("POST", `/api/orders/${order.id}/returns`, {
    token: buyer,
    body: {
      reason: pick(RETURN_REASONS),
      evidenceUrls: [],
      items: order.items.map((item) => ({
        orderItemId: item.id,
        productId: item.productId,
        variantId: item.variantId,
        quantity: item.quantity,
      })),
    },
  });
  const path = `/api/orders/seller/returns/${created.id}`;
  if (target === "RETURN_PENDING") return;
  if (target === "RETURN_APPROVED" || target === "RETURN_RESOLVED") {
    await api("POST", `${path}/accept`, { token: seller });
    if (target === "RETURN_RESOLVED") await api("POST", `${path}/confirm-receipt`, { token: seller });
    return;
  }
  await api("POST", `${path}/reject`, {
    token: seller,
    body: { reason: "Ảnh chụp cho thấy sản phẩm đã qua sử dụng, không đủ điều kiện đổi trả." },
  });
  if (target === "RETURN_REJECTED") return;
  await api("POST", `/api/orders/returns/${created.id}/dispute`, {
    token: buyer,
    body: { reason: "Sản phẩm lỗi từ lúc nhận, tôi có video mở hộp." },
  });
  if (target === "RETURN_DISPUTED") return;
  const approved = target === "RETURN_ADMIN_RESOLVED";
  await api("POST", `/api/orders/admin/returns/${created.id}/resolve`, {
    token: admin,
    body: {
      approved,
      restock: approved,
      note: approved ? "Video mở hộp cho thấy lỗi từ nhà sản xuất." : "Không đủ bằng chứng sản phẩm bị lỗi.",
    },
  });
}

async function play({ n, target, pay, buyer, shop, shippersByZone, products, admin }) {
  const { seller, shopId } = shop;
  const shopProducts = products.filter((product) => product.shopId === shopId);
  if (!shopProducts.length) throw new Error(`${shop.name} không có sản phẩm còn hàng`);
  const lines = [...new Set(Array.from({ length: 1 + Math.floor(rand() * 3) }, () => pick(shopProducts)))]
    .map((product) => ({ product, variant: pick(product.variants.filter((v) => v.availableStock > 2)) }))
    .filter((line) => line.variant);
  if (!lines.length) throw new Error(`${shop.name} hết hàng`);

  for (const { product, variant } of lines) {
    await api("POST", "/api/cart/items", {
      token: buyer.account,
      body: { productId: product.id, variantId: variant.id, shopId, quantity: rand() < 0.8 ? 1 : 2 },
    });
  }
  const [placed] = await api("POST", "/api/orders/checkout", {
    token: buyer.account,
    headers: { "Idempotency-Key": `seed-order-${RUN}-${n}` },
    body: {
      addressId: buyer.addressId,
      note: rand() < 0.2 ? "Giao giờ hành chính" : null,
      paymentMethod: pay,
      items: lines.map(({ product, variant }) => ({ productId: product.id, variantId: variant.id })),
    },
  });
  const orderId = placed.id;
  placedOrders.push({ orderId, buyer: buyer.account });

  if (pay === "VNPAY") {
    if (target === "WAITING_PAYMENT") {
      await createPayment(buyer.account, orderId); // co link thanh toan nhung chua tra
      return;
    }
    await payVnpay(buyer.account, orderId);
  }
  if (target === "PENDING") return;
  if (target === "CANCELLED") {
    await api("PUT", `/api/orders/${orderId}/cancel`, { token: buyer.account });
    return;
  }
  if (target === "CANCELLED_BY_ADMIN") {
    await api("POST", `/api/orders/admin/${orderId}/cancel`, {
      token: admin,
      body: { reason: "Người mua báo đặt nhầm địa chỉ, CSKH huỷ theo yêu cầu." },
    });
    return;
  }

  await until(() => api("POST", `/api/orders/seller/${orderId}/confirm`, { token: seller }), {
    when: (error) => error.status === 409,
    tries: 15,
  });
  if (target === "PROCESSING") return;

  // Ban giao cho van chuyen: cho Product giu ton kho xong (su kien bat dong bo).
  await until(() => api("POST", `/api/delivery/seller/orders/${orderId}/handoff`, { token: seller }), {
    when: (error) => error.status === 409 || error.status === 503,
    tries: 25,
  });
  if (target === "WAITING_ASSIGNMENT") return;

  const zoneShippers = shippersByZone.get(buyer.zone);
  let { shipper, a } = await offered(orderId, zoneShippers);
  if (target === "OFFERED") return;
  if (target === "DECLINED_IN_TRANSIT") {
    await api("POST", `/api/delivery/shipper/assignments/${a.id}/decline`, {
      token: shipper,
      body: { expectedVersion: a.version },
    });
    ({ shipper, a } = await offered(orderId, zoneShippers.filter((other) => other !== shipper)));
  }
  const act = (path, body = {}) =>
    api("POST", `/api/delivery/shipper/assignments/${a.id}/${path}`, {
      token: shipper,
      body: { ...body, expectedVersion: a.version },
    });
  a = await act("accept");
  if (target === "ACCEPTED") return;

  for (const pickup of a.pickups) a = await act(`pickups/${pickup.shop_id}`);
  if (target === "PICKED_UP") return;

  const status = (body) =>
    api("PUT", `/api/delivery/shipper/assignments/${a.id}/status`, {
      token: shipper,
      body: { ...body, expectedVersion: a.version },
    });
  a = await status({ status: "IN_TRANSIT" });
  const [lat, lng] = AT[buyer.zone];
  a = await api("POST", `/api/delivery/shipper/assignments/${a.id}/location`, {
    token: shipper,
    body: { latitude: lat + 0.004, longitude: lng - 0.003, source: "MOBILE" },
  });
  if (target === "IN_TRANSIT" || target === "DECLINED_IN_TRANSIT") return;

  if (target === "FAILED") {
    await status({ status: "FAILED", reasonCode: "CUSTOMER_UNREACHABLE", reason: "Gọi 3 lần không nghe máy" });
    return;
  }
  if (["RETURNING", "RETURN_DROPPED_OFF", "RETURNED"].includes(target)) {
    // Khach tu choi / sai dia chi: hoan hang ngay (FAILED -> RETURNING).
    a = await status(
      rand() < 0.5
        ? { status: "FAILED", reasonCode: "CUSTOMER_REFUSED", reason: "Khách đổi ý, không nhận hàng" }
        : { status: "FAILED", reasonCode: "WRONG_ADDRESS", reason: "Không tìm thấy số nhà" },
    );
    if (target === "RETURNING") return;
    for (const pickup of a.pickups) a = await act(`returns/${pickup.shop_id}`);
    if (target === "RETURN_DROPPED_OFF") return;
    await api("POST", `/api/delivery/seller/orders/${orderId}/return-received`, { token: seller });
    return;
  }

  a = await status({ status: "DELIVERED", codCollected: a.codAmount });
  let order = await orderWhere(buyer.account, orderId, (o) => ["DELIVERED", "COMPLETED"].includes(o.status));
  if (target === "DELIVERED") return;

  if (COMPLETES(target)) {
    await api("POST", `/api/orders/${orderId}/complete`, { token: buyer.account });
    for (const { product } of lines) {
      if (rand() < 0.15) continue; // khong phai ai cung danh gia
      await review(buyer.account, seller, orderId, product.id);
    }
    order = await api("GET", `/api/orders/${orderId}`, { token: buyer.account });
  }
  if (target.startsWith("RETURN_")) await requestReturn(buyer.account, seller, admin, order, target);
}

// ---------- buoc cuoi ----------
/** Admin an mot so danh gia xau (ngon tu khong phu hop). */
async function hideReviews(admin) {
  const worstFirst = [...reviewsMade].sort((x, y) => x.rating - y.rating);
  for (const { id } of worstFirst) {
    if (stats.hidden >= 3) break;
    try {
      await api("POST", `/api/reviews/admin/${id}/hide`, {
        token: admin,
        body: { reason: "Ngôn từ không phù hợp tiêu chuẩn cộng đồng." },
      });
      stats.hidden++;
    } catch (error) {
      if (error.status !== 409) throw error; // danh gia cua don da tra hang (RETURNED): bo qua
    }
  }
}

/**
 * Yeu cau hoan tien (don VNPay huy, doi tra da chap thuan): admin xac nhan da chuyen mot nua.
 * Chi xet giao dich cua cac don lan chay nay tao, khong dung toi yeu cau hoan tien khac.
 */
async function confirmRefunds(admin) {
  await new Promise((done) => setTimeout(done, 5000)); // cho su kien huy/doi tra toi payment-service
  const ours = new Set();
  for (const { orderId, buyer } of placedOrders) {
    try {
      ours.add((await api("GET", `/api/payments/orders/${orderId}`, { token: buyer })).id);
    } catch (error) {
      if (error.status !== 404) throw error; // don chua co giao dich
    }
  }
  const pending = (await api("GET", "/api/payments/admin/refunds?size=100", { token: admin })).filter((refund) =>
    ours.has(refund.paymentId),
  );
  for (const [i, refund] of pending.entries()) {
    if (i % 2) continue;
    await api("PUT", `/api/payments/admin/refunds/${refund.id}/confirm`, {
      token: admin,
      body: { transferReference: `SEED-FT${String(26120900 + i)}` },
    });
    stats.refunds++;
  }
}

/** Gio hang dang do (them vao gio nhung chua dat). */
async function fillCarts(buyerList, products) {
  for (const buyer of buyerList.slice(0, 12)) {
    for (const product of new Set(Array.from({ length: 1 + Math.floor(rand() * 3) }, () => pick(products)))) {
      const variant = product.variants.find((v) => v.availableStock > 2);
      if (!variant) continue;
      await api("POST", "/api/cart/items", {
        token: buyer.account,
        body: { productId: product.id, variantId: variant.id, shopId: product.shopId, quantity: 1 },
      });
    }
    stats.carts++;
  }
}

async function main() {
  requireLocal();
  if (!HASH_SECRET) throw new Error("Thiếu VNPAY_HASH_SECRET trong .env gốc (cần để giả lập thanh toán VNPay)");

  console.log("• Admin");
  const admin = await adminAccount();
  console.log("• Người bán");
  const shops = await sellers();
  console.log("• Shipper (2 người mỗi khu, khu Hòa Vang không có ai nhận đơn)");
  const shippersByZone = await shippers(admin);
  console.log(`• ${BUYER_COUNT} người mua`);
  const buyerList = await buyers();

  const existing = rows(await api("GET", "/api/orders", { token: buyerList[0].account }));
  // DB trong: bat dau tien do moi (tien do cu, neu con, khong con dung). DB da co don ma khong co
  // tien do: seed bang ban cu, giu nguyen.
  const state = existing.length ? loadState() : { done: [] };
  if (!existing.length) saveState(state);
  if (existing.length && !existsSync(STATE_FILE) && !flags.force) {
    console.log(`\nĐã có đơn seed (${buyerList[0].account.email} có đơn) — bỏ qua (thêm --force để tạo thêm).`);
    return;
  }
  const done = new Set(flags.force ? [] : state.done);
  if (!existing.length) {
    console.log("• Tài khoản đặc biệt: shipper nghỉ ca / bị khoá, người mua chưa xác thực / bị khoá");
    await specialShippers(admin);
    await specialBuyers(admin);
  }

  const products = await catalog();
  const demoShop = shops.find((shop) => shop.key === "minh-huong-fashion") ?? shops[0];
  const staffed = buyerList.filter((buyer) => buyer.zone !== UNSTAFFED);
  const unstaffed = buyerList.filter((buyer) => buyer.zone === UNSTAFFED);
  const total = SCENARIOS.reduce((sum, [, count]) => sum + count * SCALE, 0);
  console.log(`• ${total} đơn hàng từ ${products.length} sản phẩm còn hàng`);
  let n = 0;
  for (const [target, count, pay] of SCENARIOS) {
    for (let i = 0; i < count * SCALE; i++) {
      n++;
      const pool = target === "WAITING_ASSIGNMENT" ? unstaffed : NO_DELIVERY.has(target) ? buyerList : staffed;
      // Don dau moi kich ban: shop demo + buyer01 (neu dung khu) de demo thay du trang thai.
      const buyer = i === 0 && pool.includes(buyerList[0]) ? buyerList[0] : pool[(n * 7) % pool.length];
      const shop = i === 0 ? demoShop : shops[n % shops.length];
      const label = `${target}/${pay}`;
      if (done.has(n)) {
        stats.skipped++;
        continue;
      }
      try {
        await play({ n, target, pay, buyer, shop, shippersByZone, products, admin });
        stats.orders++;
        stats.byTarget[label] = (stats.byTarget[label] || 0) + 1;
        if (!flags.force) {
          state.done.push(n);
          saveState(state);
        }
      } catch (error) {
        stats.failed++;
        console.warn(`  ! đơn #${n} (${label}): ${error.message}`);
      }
      if (n % 10 === 0) console.log(`  ${n}/${total} đơn · ${counters.requests} request`);
    }
  }

  if (placedOrders.length) {
    console.log("• Ẩn đánh giá vi phạm, xác nhận hoàn tiền, giỏ hàng đang dở");
    await hideReviews(admin);
    await confirmRefunds(admin);
    await fillCarts(buyerList, products);
  } else {
    console.log("• Mọi kịch bản đã đủ đơn: không tạo gì thêm (thêm --force để tạo một bộ đơn mới).");
  }

  console.log("\nTài khoản demo (cùng mật khẩu demo, xem .env.test):");
  console.log(`  ADMIN    ${admin.email}`);
  for (const shop of shops) console.log(`  SELLER   ${shop.seller.email}  (${shop.name})`);
  for (const [zone, list] of shippersByZone)
    for (const shipper of list) console.log(`  SHIPPER  ${shipper.email}  (khu ${zone})`);
  console.log("  SHIPPER  shipper.nghi-ca@seed.vmarket.test (nghỉ ca) · shipper.bi-khoa@seed.vmarket.test (bị khoá)");
  for (const buyer of buyerList) console.log(`  BUYER    ${buyer.account.email}  (${buyer.name}, ${buyer.zone})`);
  console.log("  BUYER    buyer.chua-xac-thuc@seed.vmarket.test (chưa xác thực) · buyer.bi-khoa@seed.vmarket.test (bị khoá)");
  console.log("\nXong:", { ...stats, requests: counters.requests });
  if (stats.failed) {
    console.error(`\n${stats.failed} đơn lỗi: chạy lại script để tạo tiếp các đơn còn thiếu.`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`\nSeed thất bại: ${error.message}`);
  process.exitCode = 1;
});
