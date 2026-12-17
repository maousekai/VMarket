#!/usr/bin/env node
// Seed danh muc, gian hang va san pham demo Da Nang qua API that cua VMarket (gateway), de su
// kien/outbox/chi muc chay dung nhu khi nguoi dung thao tac. Chay lai an toan: thu nao da co thi bo qua.
//
//   node scripts/seed-demo-data/seed.mjs            # seed vao http://localhost:8080
//   node scripts/seed-demo-data/seed.mjs --dry-run  # chi kiem tra dataset va in ke hoach
//   node scripts/seed-demo-data/seed.mjs --cleanup-legacy  # them: go danh muc an uong cua ban seed cu
//
// Gian hang di du trang thai: ACTIVE, PENDING (cho duyet), REJECTED, RESUBMITTED (bi tu choi roi
// gui lai = PENDING co lich su), SUSPENDED. San pham: active, draft, hidden, removed (admin go =
// bi tu choi), resubmitted (gui duyet lai = cho duyet), deleted, soldout. Danh muc trong
// dataset.removedCategory (an uong) chi bi go khoi DB cu khi co --cleanup-legacy. Xem README.md.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  Account,
  api,
  adminAccount,
  CITY,
  dataset,
  ensureAccount,
  flags,
  hash,
  here,
  isNotYet,
  NotYet,
  requireLocal,
  sellerEmail,
  sleep,
  until,
} from "./lib.mjs";

const imageLock = JSON.parse(readFileSync(resolve(here, "images.lock.json"), "utf8"));
const USER_AGENT = "VMarketDemoSeed/1.0 (local demo data for a student project)";
const SHOP_STATUSES = ["ACTIVE", "PENDING", "REJECTED", "RESUBMITTED", "SUSPENDED"];
const PRODUCT_STATES = ["active", "draft", "hidden", "removed", "resubmitted", "deleted", "soldout"];
const POLICIES = "Đổi trả trong 7 ngày nếu sản phẩm lỗi hoặc không đúng mô tả.";
// Ly do admin go san pham (bi tu choi kiem duyet).
const REMOVE_REASONS = [
  "Ảnh sản phẩm lấy từ nguồn khác, chưa chứng minh được quyền sử dụng.",
  "Mô tả chưa nêu rõ xuất xứ và chất liệu sản phẩm.",
  "Giá niêm yết chênh lệch bất thường so với thị trường, cần làm rõ.",
  "Tên sản phẩm chứa từ khóa gây hiểu nhầm về thương hiệu.",
];

const summary = { categories: 0, shops: 0, products: 0, statesApplied: 0, skipped: 0 };

const productState = (product) => product[4] ?? "active";

// ---------- anh ----------
const sourceCache = new Map();
async function downloadLocked(query) {
  const item = imageLock[query];
  if (sourceCache.has(item.url)) return sourceCache.get(item.url);
  // Ban thumbnail 960px nhe hon nhieu; Wikimedia chan IP (429) khi tai lien tuc anh goc.
  const original = new URL(item.url);
  original.search = "";
  const name = original.pathname.split("/").pop();
  const thumb = original.href.replace("/commons/", "/commons/thumb/") + `/960px-${name}`;
  const get = async (url) => {
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      if ((response.status !== 429 && response.status < 500) || attempt >= 4)
        throw Object.assign(new Error(`HTTP ${response.status} ${item.file}`), { status: response.status });
      const wait = Math.min(Number(response.headers.get("Retry-After")) || 30, 660);
      console.log(`  … Wikimedia ${response.status}, chờ ${wait}s`);
      await sleep(wait * 1000);
    }
  };
  // Anh goc nho hon 960px thi khong co thumbnail (4xx): dung anh goc.
  const bytes = await get(thumb).catch((error) =>
    error.status >= 400 && error.status < 500 && error.status !== 429 ? get(original.href) : Promise.reject(error),
  );
  sourceCache.set(item.url, bytes);
  return bytes;
}

/** Tai anh da khoa cho `query` va upload len MinIO qua endpoint media cua seller. */
async function uploadImage(query, seller, endpoint) {
  const form = new FormData();
  form.append("file", new Blob([await downloadLocked(query)], { type: "image/jpeg" }), "image.jpg");
  return (await api("POST", endpoint, { token: seller, form })).url;
}

// ---------- kiem tra dataset ----------
function validate() {
  const categoryKeys = new Set(dataset.categories.map((category) => category.key));
  const errors = [];
  for (const shop of dataset.shops) {
    if (!categoryKeys.has(shop.category)) errors.push(`${shop.key}: danh mục ${shop.category} không có`);
    if (!SHOP_STATUSES.includes(shop.status)) errors.push(`${shop.key}: trạng thái ${shop.status} sai`);
    if (["REJECTED", "RESUBMITTED", "SUSPENDED"].includes(shop.status) && !shop.reason)
      errors.push(`${shop.key}: thiếu reason`);
    if (["PENDING", "REJECTED", "RESUBMITTED"].includes(shop.status) && shop.products.length)
      errors.push(`${shop.key}: gian hàng chưa duyệt không đăng được sản phẩm`);
    if (!imageLock[shop.cover]) errors.push(`${shop.key}: thiếu ảnh "${shop.cover}" trong images.lock.json`);
    for (const product of shop.products) {
      if (!PRODUCT_STATES.includes(productState(product)))
        errors.push(`${shop.key}/${product[0]}: trạng thái ${product[4]} sai`);
      if (!imageLock[product[2]]) errors.push(`${shop.key}/${product[0]}: thiếu ảnh "${product[2]}"`);
      if (product[3] && !dataset.variantSets[product[3]])
        errors.push(`${shop.key}/${product[0]}: bộ phân loại ${product[3]} không có`);
    }
  }
  if (errors.length)
    throw new Error(`Dataset lỗi (chạy resolve-images.mjs nếu thiếu ảnh):\n  ${errors.join("\n  ")}`);
}

function printPlan() {
  const count = (by) => {
    const result = {};
    for (const key of by) result[key] = (result[key] || 0) + 1;
    return result;
  };
  const products = dataset.shops.flatMap((shop) => shop.products);
  console.log(`Kế hoạch seed (${dataset.categories.length} danh mục, bỏ "${dataset.removedCategory.name}"):`);
  console.log("  gian hàng:", count(dataset.shops.map((shop) => shop.status)));
  console.log("  sản phẩm :", count(products.map(productState)), `= ${products.length}`);
}

// ---------- danh muc ----------
async function seedCategories(admin) {
  const existing = await api("POST", "/api/products/categories/admin/query", { token: admin });
  const byName = new Map(existing.map((category) => [category.name, category.id]));
  const ids = {};
  for (const category of dataset.categories) {
    if (!byName.has(category.name)) {
      const created = await api("POST", "/api/products/categories", {
        token: admin,
        body: { name: category.name, parentId: null, sortOrder: category.sortOrder, active: true },
      });
      byName.set(category.name, created.id);
      summary.categories++;
      console.log(`+ danh mục ${category.name}`);
    }
    ids[category.key] = byName.get(category.name);
  }
  return ids;
}

/**
 * Chi chay khi co --cleanup-legacy. Go danh muc an uong cua ban seed cu: xoa san pham cua shop seed
 * cu, dinh chi shop, roi xoa danh muc. Chi xoa khi danh muc khong con san pham nao khac; khong tim
 * thay shop seed cu nao (danh muc trung ten nhung khong phai cua seed) thi giu nguyen.
 */
async function dropRemovedCategory(admin) {
  const { name, shops } = dataset.removedCategory;
  const existing = await api("POST", "/api/products/categories/admin/query", { token: admin });
  const category = existing.find((item) => item.name === name);
  if (!category) return;
  if (!flags["cleanup-legacy"]) {
    console.warn(`! có danh mục "${name}" (bản seed cũ?): giữ nguyên; chạy với --cleanup-legacy để gỡ`);
    return;
  }
  console.log(`- gỡ danh mục ${name}`);
  let legacyShops = 0;
  for (const key of shops) {
    const seller = new Account(sellerEmail(key));
    try {
      await seller.token();
    } catch (error) {
      if (error.code === "INVALID_CREDENTIALS") continue; // shop cu khong co tren DB nay
      throw error;
    }
    legacyShops++;
    for (const product of await api("POST", "/api/products/seller/query", { token: seller })) {
      await api("DELETE", `/api/products/${product.id}`, { token: seller }).catch((error) => {
        if (error.status !== 404 && error.status !== 409) throw error;
      });
    }
    const shop = await api("GET", "/api/shops/me", { token: seller });
    if (shop.status === "ACTIVE") {
      await api("POST", `/api/shops/admin/${shop.id}/suspend`, {
        token: admin,
        body: { reason: "VMarket ngừng kinh doanh ngành hàng ăn uống." },
      });
    }
    console.log(`  - ${shop.name}: xoá sản phẩm, đình chỉ gian hàng`);
  }
  if (!legacyShops) {
    console.warn(`! không thấy shop seed cũ nào: "${name}" không phải của seed, giữ nguyên`);
    return;
  }
  try {
    await api("DELETE", `/api/products/categories/${category.id}`, { token: admin });
  } catch (error) {
    if (error.status !== 409) throw error;
    // Con san pham cua shop khac dung danh muc: khong xoa, khong an.
    console.warn(`! "${name}" còn sản phẩm của shop khác: giữ nguyên danh mục`);
  }
}

// ---------- gian hang ----------
function shopBody(shop, seller, coverUrl, street = shop.street) {
  return {
    name: shop.name,
    description: shop.description,
    logoUrl: "",
    coverUrl,
    policies: POLICIES,
    contactEmail: seller.email,
    contactPhone: shop.phone,
    province: CITY,
    district: shop.district,
    ward: shop.ward,
    streetAddress: street,
  };
}

async function seedShop(shop, admin) {
  const seller = await ensureAccount(sellerEmail(shop.key), `seed.${shop.key}`);
  let mine;
  let created = false;
  try {
    mine = await api("GET", "/api/shops/me", { token: seller });
  } catch (error) {
    if (error.status !== 404) throw error;
    const coverUrl = await uploadImage(shop.cover, seller, "/api/shops/me/cover");
    mine = await api("POST", "/api/shops", {
      token: seller,
      body: { ...shopBody(shop, seller, coverUrl), bankCode: "VCB", bankAccountNumber: "0123456789" },
    });
    created = true;
    summary.shops++;
    console.log(`+ gian hàng ${shop.name}`);
  }
  const reason = { token: admin, body: { reason: shop.reason } };
  if (mine.status === "PENDING") {
    if (shop.status === "REJECTED") {
      mine = await api("POST", `/api/shops/admin/${mine.id}/reject`, reason);
    } else if (shop.status === "RESUBMITTED" && created) {
      // Bi tu choi -> sua dia chi -> gui lai: ve PENDING, lich su co lan tu choi.
      await api("POST", `/api/shops/admin/${mine.id}/reject`, reason);
      await api("PUT", "/api/shops/me", {
        token: seller,
        body: shopBody(shop, seller, mine.coverUrl, `${shop.street}, số 12`),
      });
      mine = await api("POST", "/api/shops/me/resubmit", { token: seller });
    } else if (shop.status === "ACTIVE" || shop.status === "SUSPENDED") {
      mine = await api("POST", `/api/shops/admin/${mine.id}/approve`, { token: admin });
    }
  } else if (mine.status === "REJECTED" && shop.status === "RESUBMITTED") {
    mine = await api("POST", "/api/shops/me/resubmit", { token: seller });
  }
  return { seller, shopId: mine.id, status: mine.status };
}

async function sellerWithRole(seller) {
  return until(async () => {
    seller.expire();
    await seller.token();
    if (!seller.roles.includes("SELLER")) throw new NotYet("role not granted yet");
  }, { tries: 20, when: isNotYet });
}

// ---------- san pham ----------
/** Ton kho theo muc gia: hang dat it hang, do tieu dung nhieu hang hon. */
function stockFor(price, key) {
  const spread = hash(key);
  if (price >= 2_000_000) return 4 + (spread % 9); // 4-12
  if (price >= 1_000_000) return 10 + (spread % 21); // 10-30
  if (price >= 300_000) return 25 + (spread % 46); // 25-70
  return 60 + (spread % 141); // 60-200
}

function variantsFor(shop, index, price, setKey, soldOut) {
  const stock = soldOut ? 0 : stockFor(price, `${shop.key}-${index}`);
  const set = setKey && dataset.variantSets[setKey];
  if (!set) return [{ sku: `${shop.key}-${index}`, attributes: { "Phân loại": "Tiêu chuẩn" }, price, stock }];
  return set.values.map((value) => ({
    sku: `${shop.key}-${index}-${value}`.toUpperCase(),
    attributes: { [set.label]: value },
    price,
    stock: soldOut ? 0 : Math.max(2, Math.round(stock / set.values.length)),
  }));
}

const ignoreGone = (error) => {
  if (error.status !== 404 && error.status !== 409) throw error;
};

async function seedProducts(shop, shopId, seller, categoryId, admin) {
  const mine = await api("POST", "/api/products/seller/query", { token: seller });
  const byName = new Map(mine.map((product) => [product.name, product]));
  for (const [index, product] of shop.products.entries()) {
    const [name, price, imageQuery, variantSet] = product;
    const state = productState(product);
    let current = byName.get(name);
    if (!current) {
      const body = {
        shopId,
        name,
        description: `${name} từ ${shop.name} (${shop.district}, ${CITY}). ${shop.description}`,
        imageUrls: [await uploadImage(imageQuery, seller, "/api/products/seller/media")],
        categoryId,
        brandId: null,
        status: state === "draft" ? "DRAFT" : state === "hidden" ? "HIDDEN" : "ACTIVE",
        currency: "VND",
        variants: variantsFor(shop, index, price, variantSet, state === "soldout"),
      };
      // Product Service biet shop da duyet qua su kien ShopApproved: 403 khi projection con tre.
      try {
        current = await until(
          () =>
            api("POST", "/api/products", {
              token: seller,
              body,
              headers: { "Idempotency-Key": `seed-${shop.key}-${index}` },
            }),
          { tries: 10, delay: 2000, when: (error) => error.status === 403 },
        );
      } catch (error) {
        // San pham "deleted" da tao + xoa o lan chay truoc (seller query khong tra hang da xoa).
        if (state === "deleted" && error.code === "IDEMPOTENCY_KEY_REUSED") continue;
        throw error;
      }
      summary.products++;
    } else {
      summary.skipped++;
    }
    if (state === "removed" || state === "resubmitted") {
      if (!current.moderationRemoved) {
        await api("PATCH", `/api/products/${current.id}/moderation`, {
          token: admin,
          body: { removed: true, reason: REMOVE_REASONS[hash(name) % REMOVE_REASONS.length] },
        });
        summary.statesApplied++;
      }
      // Gui lai lan nua khong sao: service tra ve nguyen trang thai.
      if (state === "resubmitted")
        await api("POST", `/api/products/${current.id}/moderation/resubmit`, { token: seller });
    } else if (state === "deleted") {
      await api("DELETE", `/api/products/${current.id}`, { token: seller }).catch(ignoreGone);
      summary.statesApplied++;
    }
  }
}

async function main() {
  validate();
  printPlan();
  if (flags["dry-run"]) return;
  requireLocal();

  const admin = await adminAccount();
  const categoryIds = await seedCategories(admin);
  await dropRemovedCategory(admin);

  for (const shop of dataset.shops) {
    console.log(`• ${shop.name} [${shop.status}]`);
    const { seller, shopId, status } = await seedShop(shop, admin);
    if (!shop.products.length) continue;
    if (status === "ACTIVE") {
      await sellerWithRole(seller);
      await seedProducts(shop, shopId, seller, categoryIds[shop.category], admin);
    }
    // Dinh chi SAU khi dang san pham: san pham bi an theo shop (shopSuspended).
    if (shop.status === "SUSPENDED" && status === "ACTIVE") {
      await api("POST", `/api/shops/admin/${shopId}/suspend`, {
        token: admin,
        body: { reason: shop.reason },
      });
    }
  }
  console.log("\nXong:", summary);
}

main().catch((error) => {
  console.error(`\nSeed thất bại: ${error.message}`);
  process.exitCode = 1;
});
