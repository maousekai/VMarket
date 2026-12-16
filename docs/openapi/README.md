# Tài liệu API VMarket (OpenAPI 3.1)

Mỗi service có một file đặc tả OpenAPI 3.1 (YAML). Mở bằng Swagger Editor, Swagger UI, Redoc,
Postman hoặc Insomnia (Import → OpenAPI).

| File | Service | Cổng | Tiền tố qua gateway | Số endpoint (nội bộ) |
|---|---|---|---|---|
| [auth-service.yaml](auth-service.yaml) | auth-service | 8081 | `/api/auth` | 24 (12) |
| [user-service.yaml](user-service.yaml) | user-service | 8082 | `/api/users` | 18 (1) |
| [shop-service.yaml](shop-service.yaml) | shop-service | 8083 | `/api/shops` | 23 (1) |
| [product-service.yaml](product-service.yaml) | product-service | 8084 | `/api/products` | 29 (6) |
| [product-search-internal.yaml](product-search-internal.yaml) | product-service (snapshot cho AI Search) | 8084 | — | 2 (2) |
| [cart-service.yaml](cart-service.yaml) | cart-service | 8085 | `/api/cart` | 10 (3) |
| [order-service.yaml](order-service.yaml) | order-service | 8086 | `/api/orders` | 36 (6) |
| [payment-service.yaml](payment-service.yaml) | payment-service | 8087 | `/api/payments` | 12 |
| [delivery-service.yaml](delivery-service.yaml) | delivery-service | 8088 | `/api/delivery` | 27 |
| [review-service.yaml](review-service.yaml) | review-service | 8089 | `/api/reviews` | 19 |
| [notification-service.yaml](notification-service.yaml) | notification-service | 8090 | `/api/notifications` | 9 |
| [ai-search-service.yaml](ai-search-service.yaml) | ai-search-service | 8100 | `/api/ai/search` | 4 |
| [recommendation-service.yaml](recommendation-service.yaml) | recommendation-service | 8101 | `/api/ai/recommendations` | 4 |
| [chatbot-service.yaml](chatbot-service.yaml) | chatbot-service | 8102 | `/api/ai/chat` | 10 |

API Gateway (`api-gateway`, cổng 8080) không có API nghiệp vụ riêng; nó chỉ định tuyến theo tiền tố ở
bảng trên (`services/api-gateway/src/main/resources/application.yml`).

## Quy ước chung

- **Server:** mỗi file khai hai server: gateway `http://localhost:8080` (web/mobile gọi qua đây) và cổng
  riêng của service (gọi trực tiếp, dùng cho route nội bộ hoặc debug).
- **Xác thực** (`components.securitySchemes`):
  - `bearerAuth`: access token JWT lấy từ `POST /api/auth/login`. Gateway kiểm token, xoá mọi header
    `X-User-*` client tự gửi rồi ghi lại `X-User-Id`, `X-User-Roles`… cho service đích.
  - `cookieAuth` (auth-service): cookie `refresh_token` cho `/refresh`, `/logout`, `/sessions/**`.
  - `internalApiKey`: header `X-Internal-Api-Key` cho route service-to-service. Gateway **luôn chặn**
    `/internal/**` và `/api/**/internal/**`; các route này đánh dấu `x-internal: true`, tag `Internal - …`.
  - `security: [{}]` = công khai (không cần token).
- **Vai trò:** route cần vai trò cụ thể có `x-roles` (vd `[ADMIN]`) và dòng "Vai trò" trong mô tả.
  Quy ước đường dẫn: `/admin/**` → ADMIN, `/seller/**` → SELLER (order-service cho cả ADMIN),
  `/shipper/**` → SHIPPER; thiếu vai trò trả 403.
- **Lỗi:** mọi operation có response `default` trỏ tới envelope lỗi của service:
  - `ErrorResponse` `{ "error": { "code", "message", "details"? } }` (đa số service);
  - `ErrorEnvelope` `{ timestamp, status, error: { code, message }, path, fields? }` (product, notification).
- **Health:** `GET /api/<service>/health` công khai khi gọi thẳng service; qua gateway chỉ
  `auth`, `products`, `shops`, `ai/search`, `ai/recommendations`, `ai/chat` mở không cần token.

## Nguồn gốc và độ tin cậy

- auth, user, shop, product, order, payment, delivery, review: sinh từ springdoc (`/v3/api-docs`) của
  từng service (image build ngày 11/12/2026), đối chiếu lại danh sách route với mã nguồn hiện tại, rồi bổ
  sung tóm tắt, mã trạng thái thật (201/204), bảo mật, vai trò và schema cho response dạng `Map`.
  `GET /internal/orders/{orderId}/returned-products` gắn `@Hidden` nên được thêm tay.
- cart, notification: chưa có springdoc, viết tay từ controller/DTO.
- ai-search, recommendation, chatbot, product-search-internal: đặc tả viết tay có sẵn của nhóm, đã đối
  chiếu đủ route với `/openapi.json` của FastAPI đang chạy.
- Cả 14 file đã qua `openapi-spec-validator` (OpenAPI 3.1).

Swagger UI trực tiếp khi stack đang chạy: `http://localhost:<cổng>/swagger-ui.html` (8 service Spring có
springdoc) và `http://localhost:<cổng>/docs` (service FastAPI).

Khi thêm/sửa endpoint, cập nhật file tương ứng ở đây cùng commit với code.
