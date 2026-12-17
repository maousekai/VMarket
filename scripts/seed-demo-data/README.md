# Demo data — Đà Nẵng

Seeds the local stack with demo data that covers **every state** of the main tables, so each
screen (buyer, seller, shipper, admin) has something to show:

- 8 categories (the food category "Ẩm thực ĐN" is gone; "Nhà cửa & Đời sống" replaces it)
- 19 shops, 126 products
- 36 buyers + special accounts, 13 shippers + special accounts
- ~200 orders, their deliveries, returns, payments, reviews, plus open carts

All of it goes through the **real APIs** behind the gateway: register → OTP → open shop →
admin review → products → cart → checkout → delivery → reviews. Events, the outbox,
notifications, product ratings and the search index therefore work exactly as they do when
real users act.

## States covered

| Table | States |
|---|---|
| Shop | `ACTIVE` (12), `PENDING` (3), `REJECTED` (2), rejected then resubmitted → `PENDING` with history (1), `SUSPENDED` (1, its products hidden with the shop) |
| Product | listed `ACTIVE` (102), `DRAFT` (4), `HIDDEN` (4), removed by admin = rejected (6), removed then resubmitted = waiting for review (4), deleted (3), sold out (3) |
| Category | 8 active; the old food category is removed only with `--cleanup-legacy` (see below) |
| Account | active, email not verified (`buyer.chua-xac-thuc`), locked buyer (`buyer.bi-khoa`) |
| Shipper | on shift (2 per district), off shift (`shipper.nghi-ca`), locked (`shipper.bi-khoa`), never activated (Hòa Vang) |
| Cart | 12 buyers keep items in the cart without checking out |
| Order | `WAITING_PAYMENT`, `PENDING` (COD unpaid / VNPay paid), `PROCESSING`, `SHIPPED`, `DELIVERED`, `COMPLETED`, `CANCELLED` (buyer / admin / after VNPay payment), `DELIVERY_FAILED`, `RETURNED_TO_SELLER` |
| Payment | `UNPAID`, `PAID` (COD on delivery, VNPay), `REFUND_PENDING`, `REFUNDED` |
| Delivery | `WAITING_ASSIGNMENT`, `ASSIGNED` (offer pending / accepted / declined by the first shipper), `PICKED_UP`, `IN_TRANSIT`, `FAILED` (waiting for retry), `RETURNING`, `RETURN_DROPPED_OFF`, `RETURNED`, `DELIVERED` |
| Return | `PENDING`, `APPROVED`, `RESOLVED` (by seller / by admin), `REJECTED`, `DISPUTED`, `ADMIN_REJECTED` |
| Review | `VISIBLE` (with and without seller reply), `HIDDEN` by admin, `RETURNED` (order returned) |

The first order of every scenario belongs to `buyer01` and the shop "Shop Thời Trang Minh
Hương", so the 4-role demo account sees every state.

Not covered, because no API reaches them: delivery `WAITING_HANDOFF` (checkout makes one order
per shop, and a one-shop handoff moves straight on) and return `CANCELLED`.

Time-limited states. They change on their own after the run:
- `ASSIGNED` offers that were not accepted expire after 5 minutes and move to the next shipper,
  then back to `WAITING_ASSIGNMENT`.
- `WAITING_PAYMENT` orders are cancelled when the VNPay link expires.
- `DELIVERED` orders become `COMPLETED` after 7 days.

Run the flows script shortly before the demo if these states must be visible.

## Prerequisites

1. The full stack is running (`docker compose --profile search up -d`).
2. auth-service uses the email provider `log` (`AUTH_EMAIL_PROVIDER=log`). The scripts read
   OTP and password-reset codes from `docker compose logs auth-service`.
3. `VNPAY_HASH_SECRET` is set in the root `.env` (sandbox). `seed-flows.mjs` signs a fake IPN
   with it to mark VNPay orders as paid.
4. Node.js 18 or newer.

## Run

Both scripts use one demo password for every account: `SEED_PASSWORD`, or `DEMO_PASSWORD` in
`.env.test` in this folder. The dev admin uses `DEV_ADMIN_PASSWORD` when set; otherwise its
password is reset to the demo password through the real forgot-password flow.

```
node scripts/seed-demo-data/seed.mjs          # categories, shops, products
node scripts/seed-demo-data/seed-flows.mjs    # accounts, orders, deliveries, returns, reviews, carts
```

| Variable | Default | Meaning |
|---|---|---|
| `SEED_PASSWORD` | `DEMO_PASSWORD` from `.env.test` | Password of every demo account (local dev only) |
| `DEV_ADMIN_EMAIL` | `admin@vmarket.local` | ADMIN account (`DevAdminSeeder`) |
| `DEV_ADMIN_PASSWORD` | _(optional)_ | Its password, if it differs from the demo password |
| `SEED_API_URL` | `http://localhost:8080` | API Gateway |
| `VNPAY_HASH_SECRET` | from the root `.env` | Signs the fake VNPay IPN |

Options:
- `seed.mjs --dry-run` checks the dataset (categories, states, locked images) and prints the
  plan without calling the network.
- `seed-flows.mjs --scale=2` multiplies the number of orders in every scenario.
- `seed-flows.mjs --buyers=50` changes the number of buyers (default 36).
- `seed.mjs --cleanup-legacy` removes the food category left by the old seed (see below).
- `seed-flows.mjs --force` adds a new set of orders even if every scenario is already done.
- `--allow-remote` allows a gateway other than localhost. Both scripts refuse by default.

Re-running is safe. Categories, accounts, shops and products that already exist (matched by
name) are skipped and products have a fixed `Idempotency-Key` (`seed-<shop>-<index>`).

`seed-flows.mjs` records each order it finishes in `.state/` in this folder (ignored by git). If
some orders fail, it exits with code 1; run it again to create only the missing ones. A database
that already has orders from a run without this record is left alone (use `--force` to add
more). Refund confirmations only touch payments of orders created in the same run.

On a database seeded by the old version, `seed.mjs --cleanup-legacy` removes the food category:
it deletes the products of the old food shops, suspends those shops and deletes the category.
It does nothing if none of the old seed shops exist (a category with the same name that the seed
did not create), and keeps the category if products of other shops still use it. Without the
flag, `seed.mjs` only prints a warning.

Demo accounts end in `@seed.vmarket.test`. The `.test` domain is reserved and never receives
mail. `seed-flows.mjs` prints the account list at the end.

## Data

`dataset.json` holds the categories, the shops (district, ward, street, phone, `status`, and the
admin `reason` for rejected / suspended shops) and the products in compact form
`[name, price in VND, image keyword, variant set, state]`. The state is optional (default
`active`). `seed.mjs` expands each product into a full `ProductRequest`:
- a description built from the shop
- the SKU
- stock by price, generated deterministically: from 4–12 for items over 2 million VND up to
  60–200 for everyday goods under 300,000 VND (0 for `soldout`)
- variants by clothing size or shoe size

`seed-flows.mjs` lists its order scenarios in `SCENARIOS` (target state, count, payment
method). Every order runs through the real steps up to its target state and stops there.
Delivery districts and failure reasons come from `shared/delivery/delivery-rules.json`.

### Images

The third field of each product (and `cover` of each shop) is an English search query.
`resolve-images.mjs` picks a freely licensed JPEG for it on Wikimedia Commons and records the
choice in `images.lock.json` (file, thumbnail URL, author, licence). `seed.mjs` downloads the
locked file and uploads it through the seller media API, so products point at VMarket's own
MinIO, not at Commons.

```
node scripts/seed-demo-data/resolve-images.mjs                     # queries missing from the lock
node scripts/seed-demo-data/resolve-images.mjs --pick "air fryer=3" # use another candidate
```

Authors and licences of every photo are listed in `images.lock.json`; keep that file with the
data. The photos are illustrations, not product photos from real sellers.

Shop and product names are fictional. Don't add names of real stores or brands.
